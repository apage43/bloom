#!/usr/bin/env python3
"""Build Bloom's layered effects. Needs numpy and ffmpeg (libvorbis).

    python3 audio/effects.py            # everything
    python3 audio/effects.py rush kill  # only these

Everything here is either synthesised below, an effect already in audio/, or a
trimmed take in audio/takes/. No music and nothing downloaded. EFFECTS.md says
in words what each file is made of.
"""
import os, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
R = 48000

# ---- tools -------------------------------------------------------------
def load(name):
    p = os.path.join(HERE, name)
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ar', str(R), '-ac', '1', '-'],
                         capture_output=True, check=True).stdout
    return np.frombuffer(raw, '<f4').astype(float)

def take(name, at=0.0, end=None, speed=1.0, lead=None):
    """A slice of a recording, resampled by speed. lead trims to just before the attack."""
    a = load(name)
    if lead is not None:
        w = 96
        e = np.sqrt(np.mean(a[:len(a)//w*w].reshape(-1, w)**2, 1))
        at = max(0, np.argmax(e > e.max()*lead)*w/R - 0.002)
    a = a[int(at*R):None if end is None else int(end*R)].copy()
    n = min(len(a), 72); a[:n] *= np.linspace(0, 1, n)
    m = min(len(a), 960); a[-m:] *= np.linspace(1, 0, m)
    if speed != 1.0:
        a = np.interp(np.arange(0, len(a)-1, speed), np.arange(len(a)), a)
    return a

def zero(sec): return np.zeros(int(sec*R))
def put(out, a, at=0.0, db=0.0):
    i = int(at*R); n = min(len(a), len(out)-i)
    if n > 0: out[i:i+n] += a[:n]*10**(db/20)
    return out
def unit(a, ms=30):
    """Scale to 1.0 in the loudest window of ms."""
    w = max(1, int(ms*R/1000)); c = np.cumsum(np.concatenate([[0], a*a]))
    if len(a) <= w: return a/max(1e-9, np.sqrt(np.mean(a*a)))
    return a/max(1e-9, np.sqrt((c[w:]-c[:-w]).max()/w))
def env(sec, *pts):
    t = np.arange(int(sec*R))/R
    return np.interp(t, [p[0] for p in pts], [p[1] for p in pts])
def band(a, lo, hi, slope=0.35):
    """Zero-phase band pass with soft log-frequency skirts."""
    n = len(a); m = n+R//5
    F = np.fft.rfft(a, m); f = np.maximum(np.fft.rfftfreq(m, 1/R), 1.0)
    g = 1/(1+np.exp(-(np.log2(f/lo))/slope*2.2))/(1+np.exp((np.log2(f/hi))/slope*2.2))
    return np.fft.irfft(F*g, m)[:n]
def noise(sec, rng, lo=20, hi=20000): return unit(band(rng.standard_normal(int(sec*R)), lo, hi), 100)
def glide(sec, rng, *pts, width=0.7):
    """Noise whose centre frequency follows (time, hz) points."""
    n = int(sec*R); out = np.zeros(n); t = np.arange(n)/R
    centre = np.interp(t, [p[0] for p in pts], [np.log2(p[1]) for p in pts])
    lo, hi = centre.min()-width, centre.max()+width
    for c in np.arange(lo, hi, 0.4):
        g = np.exp(-((c-centre)/width)**2*2)
        out += band(rng.standard_normal(n), 2**(c-.25), 2**(c+.25), .25)*g*2**(-(c-9)*.25)
    return unit(out, 100)
def thump(f0, f1, sec, decay, bend=0.03):
    t = np.arange(int(sec*R))/R
    f = f1+(f0-f1)*np.exp(-t/bend)
    return np.sin(2*np.pi*np.cumsum(f)/R)*np.exp(-t/decay)*np.minimum(1, t/0.0015)
def crack(rng, sec=0.05, lo=900, hi=9000, decay=0.006):
    t = np.arange(int(sec*R))/R
    a = noise(sec, rng, lo, hi)*np.exp(-t/decay)
    return a/np.abs(a).max()
def grains(sec, rng, rate, lo, hi, decay=0.004, jitter=0.7, shape=None):
    """Grit: many small unequal clicks. rate is per second, or (t0, t1)."""
    out = zero(sec); t = 0.0; r0, r1 = rate if isinstance(rate, tuple) else (rate, rate)
    while t < sec-0.02:
        r = r0+(r1-r0)*t/sec
        t += (1/r)*(1+jitter*rng.uniform(-1, 1))
        c = 2**rng.uniform(np.log2(lo), np.log2(hi))
        g = crack(rng, 0.03, c*0.7, c*1.5, decay*rng.uniform(.5, 1.8))*rng.uniform(.25, 1)**1.5
        put(out, g, t)
    return unit(out if shape is None else out*shape, 60)
def body(a, rng, modes, mix=0.5):
    """Ring a dull inharmonic object: (hz, decay s, gain). Detuned, never a chord."""
    n = len(a)+int(0.3*R); wet = np.zeros(n); t = np.arange(int(0.6*R))/R
    F = np.fft.rfft(a, n+len(t))
    for hz, d, g in modes:
        hz *= rng.uniform(.97, 1.03)
        ir = np.sin(2*np.pi*hz*t+rng.uniform(0, 6))*np.exp(-t/d)*g
        wet += np.fft.irfft(F*np.fft.rfft(ir, n+len(t)), n+len(t))[:n]
    return a*(1-mix)+unit(wet, 60)[:len(a)]*mix*max(1e-9, np.sqrt(np.max(np.convolve(a*a, np.ones(1440)/1440, 'same'))))
def drive(a, k=1.5): return np.tanh(a*k)/np.tanh(k)
def master(a, loud=-12.0, peak=-1.0, ms=60, out=0.012):
    """Set the loudest ms window to loud dBFS, round the peaks, never clip."""
    a = band(a, 28, 19000, .2)
    a = unit(a, ms)*10**(loud/20)
    top = 10**(peak/20); knee = 0.7*top
    over = np.abs(a) > knee
    a[over] = np.sign(a[over])*(knee+(top-knee)*np.tanh((np.abs(a[over])-knee)/(top-knee)))
    n = min(48, len(a)); a[:n] *= np.linspace(0, 1, n)
    m = min(int(out*R), len(a)); a[-m:] *= np.linspace(1, 0, m)
    return a
def save(name, a):
    p = os.path.join(HERE, name+'.ogg')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(R), '-ac', '1', '-i', '-',
                    '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact',
                    '-c:a', 'libvorbis', '-q:a', '6', p], input=a.astype('<f4').tobytes(), check=True)

def slip(sec, g, rate, lo, hi, decay, rough=.35):
    # Stick and slip: something heavy held by friction, letting go in small jerks.
    # rate is a list of (time, jerks per second).
    o = zero(sec); tt = 0.0; ts, rs = zip(*rate)
    while tt < sec-.02:
        a = noise(.05, g, lo, hi); n = np.arange(len(a))/R
        put(o, a*np.exp(-n/decay)*g.uniform(1-rough, 1), tt)
        tt += g.uniform(1-rough, 1+rough)/np.interp(tt, ts, rs)
    return unit(o, 60)

# ---- warnings: each starts within a few ms and lasts as long as its tell -
def hit(name, g, at, end, db=0.0, speed=1.0, lo=30, hi=16000, fall=None):
    """A slice of a recording from its own attack, filtered, with a shorter tail."""
    a = take('takes/'+name+'.ogg', at=at, end=end, speed=speed)
    if lo > 30 or hi < 16000: a = band(a, lo, hi, .3)
    if fall: a = a*np.exp(-np.arange(len(a))/R/fall)
    return unit(a, 25)*10**(db/20)
def grunt(g, sec, f0, f1, mouth=1.0):
    """Air forced through a heavy closed throat: uneven pulses, never a held pitch."""
    n = int(sec*R); src = np.zeros(n+R//10); t = 0.0
    while t < sec-.01:
        k = t/sec; T = 1/np.interp(k, (0, .3, 1), (f0*.9, f0, f1))*g.uniform(.8, 1.22)
        i = int(t*R); m = int(T*R*.75); pulse = g.standard_normal(m)*np.exp(-np.arange(m)/(m*.22))
        src[i:i+m] += (pulse*.55+np.exp(-np.arange(m)/60)*2.2)*g.uniform(.55, 1)
        t += T
    src = src[:n]; air = g.standard_normal(n)
    out = zero(sec)
    for lo, hi, a, b in ((90, 230, 1.0, .12), (330, 560, .9, .25), (820, 1250, .42, .3), (2100, 3000, .1*mouth, .16*mouth)):
        out += unit(band(src, lo, hi, .3), 60)*a+unit(band(air, lo, hi, .3), 60)*b
    return unit(out*env(sec, (0, 0), (.018, .8), (sec*.35, 1), (sec*.7, .55), (sec, 0)), 60)
def clicks(o, g, times, db, speed=.62):
    # Joints under load. The recording is dry bone; slowed, it is a big one.
    marks = [.0, .15, .20, .28]
    for i, (t, d) in enumerate(zip(times, db)):
        m = marks[i%4]; put(o, hit('bone', g, m, m+.05, 0, speed*g.uniform(.86, 1.14), 180, 7000, .03), t, d)
    return o

# ---- warnings: each starts within a few ms and lasts as long as its tell -
def rush(v, g):
    # In the order of the pose, over a 0.66 s tell: claws set, both fists drag
    # off the floor, ribs open one by one as it rears, and it holds its breath.
    # The fall is another cue, FX_DROP, given when the forelimbs land.
    L = .62; o = zero(L); sp = [1, .94, 1.06][v]
    put(o, hit('A3-claws-paving-2', g, .315, .46, 0, .9*sp, 120, 9000), .0, 2)
    put(o, thump(118, 52, .14, .04), .0, -2)
    put(o, hit('A8-cord-stone-drag-2', g, .1, .37, 0, .8*sp, 90, 4200)*1.0, .03, -3)       # knuckles over stone
    for i, (at, t, d) in enumerate(((.49, .1, 0), (.63, .155, 1), (.685, .2, -1), (.795, .235, 2), (.89, .275, 0))):
        put(o, hit('A4-ribcage-joint-strain-1', g, at, at+.07, 0, .72*sp*g.uniform(.94, 1.06), 90, 6500, .035), t+g.uniform(-.008, .008), d)
    put(o, hit('E1-closed-mouth-grunt-'+['2', '5', '4'][v], g, [.06, .11, .16][v], [.5, .5, .55][v], 0, .8*sp, 60, 3200), [.13, .17, .1][v], -2)
    put(o, hit('leg-sweep-3', g, .05, .34, 0, .8*sp, 90, 1300), .06, -8)                    # the hide going tight
    return master(o, -10.5, out=.04)
def jab(v, g):
    # The same animal with no room to rear: claws set, the hide jerks tight,
    # two joints close together, and it holds its breath. No voice at all.
    L = .56; o = zero(L); sp = [1, .93, 1.08][v]
    put(o, hit('A3-claws-paving-2', g, .315, .46, 0, 1.0*sp, 140, 9000), .0, 2); put(o, thump(122, 54, .14, .04), .0, -1)
    a = hit('N3-A7-1', g, [.3, .55, .42][v], .95, 0, 1.0*sp, 120, 3000); put(o, a*env(1.0, (0, .3), (.2, 1), (.38, .2), (.42, 0), (1, 0))[:len(a)], .05, -4)
    for at, t, d in (((.63, .19, 2), (.795, .255, 0)), ((.49, .16, 0), (.685, .3, 2)), ((.795, .22, 1), (.89, .27, 1)))[v]: put(o, hit('A4-ribcage-joint-strain-1', g, at, at+.07, 0, .78*sp, 90, 6500, .035), t, d)
    put(o, hit('A8-cord-stone-drag-2', g, .1, .24, 0, .95*sp, 90, 4200, .06), .36, -4)
    return master(o, -11, out=.04)
def heave(v, g):
    # A long run at you. Both fists are dragged in under it over the stone,
    # one after the other, then the whole front is hauled up on one breath.
    L = .64; o = zero(L); sp = [1, .94, 1.06][v]
    put(o, hit('A3-claws-paving-2', g, .315, .46, 0, .84*sp, 120, 9000), .0, 2); put(o, thump(112, 48, .15, .045), .0, -1)
    for t, at, d in (((.03, .1, 1), (.2, .16, -1)), ((.04, .16, 0), (.25, .1, 1)), ((.02, .12, -1), (.17, .18, 1)))[v]: put(o, hit('A8-cord-stone-drag-2', g, at, at+.18, 0, .68*sp, 70, 3400), t, d)
    a = hit('N3-E3-2', g, [.06, .16, .1][v], .5, 0, .72*sp, 90, 2200); put(o, a*env(1.0, (0, .2), (.3, 1), (.55, .2), (.6, 0), (1, 0))[:len(a)], .05, -4)
    for i, (at, t, d) in enumerate(((.49, .3, 0), (.685, .39, 1), (.89, .46, 2))): put(o, hit('A4-ribcage-joint-strain-1', g, at, at+.07, 0, .64*sp*g.uniform(.94, 1.06), 80, 6000, .04), t, d)
    n, at = [('A5-effort-breath-1', .64), ('E1-closed-mouth-grunt-5', .11), ('A5-effort-breath-1', .64)][v]
    put(o, hit(n, g, at, at+.3, 0, .7*sp, 60, 2600), .27, -3)
    return master(o, -10.5, out=.04)
# Isolated blows, pulls, latch releases and short pneumatic exhausts.
# Markers are in seconds in the original 48 kHz reels, before the transient.
OAK = [.488, 1.803, 2.918, 4.938, 5.953, 7.048, 7.993]
HEMP = [1.715, 2.482, 3.183, 4.488, 6.051, 7.358]
BLOWS = [.775, 2.805, 4.715, 6.411, 8.221]
PULLS = [3.45, 4.275, 5.34, 6.226, 7.10, 8.446]
PAWLS = [.496, 2.69, 4.852, 6.71]
VENTS = [.148, 3.04, 7.685]

def foley(reel, at, length, speed=1, ms=20):
    return unit(take('takes/foley-'+reel+'.wav', at, at+length*speed, speed), ms)

def drop(v, g):
    # The planted palm and fingers take the load together. Dry skin on a
    # hard floor, distinct from the low blow that can follow at the ear.
    o = zero(.142)
    piece(o, 0, 'field-palmstone', HANDS[v]-.003, .122, [1.09,1.02,1.12][v], 1, 205, 8500)
    piece(o, .005, 'field-pavers', FLAGS[v], .105, .92, -3, 320, 3900)
    piece(o, .026, 'field-palmstone', HANDS[(v+1)%3], .092, 1.23, -6, 530)
    return master(o, -9.6, peak=-4.7, ms=43, out=.049)

def palm(v, g):
    # One hand of a heavy runner: pad, then a nail slipping on the paving.
    if v >= 3:
        o = zero(.26)
        piece(o, 0, 'field-palmstone', HANDS[v-3], .24, [.73, .69, .8][v-3], 1, 51, 2600)
        piece(o, .013, 'field-pavers', FLAGS[v], .19, .67, -1, 43, 390)
        piece(o, .063, 'field-litter', [.694, 1.436, 3.617][v-3], .113, .72, -16, 680, 4500)
        return master(o, -13.4, ms=40, out=.073)
    L = .26; o = zero(L); sp = [1, .9, 1.1][v]; n = ['1', '3', '1'][v]; at = [.19, .13, .19][v]
    put(o, hit('A1-palm-stone-'+n, g, at, at+.15, 0, .84*sp, 70, 5200, .06), 0, 2)
    put(o, thump(112, 48, .16, .045), 0, 0)
    put(o, hit('A3-claws-paving-2', g, .39, .47, 0, 1.05*sp, 700, 8000, .02), .055+.012*v, -8)
    return master(o, -12.5, ms=40)
def fan(v, g):
    # A sack filling. An uneven breath in, two gulps going down a throat, a
    # third half swallowed, then the skin creaks because it is full. 0.89 s
    # tell; the throw is FX_COUGH, given on the frame the mouth opens.
    L = .76; o = zero(L); sp = [1, .93, 1.07][v]
    n = .3; sh = env(n, (0, .2), (.03, 1), (.09, .45), (.14, 1), (.22, .6), (n, 0))
    for lo, hi, d in ((210, 520, -2), (700, 1200, -4), (1700, 2500, -13)): put(o, noise(n, g, lo, hi)*sh, 0, d)
    # Keep the same opening through the catch of air, then leave
    # each set of ribs a different amount of air to pull through.
    a = hit('E6-level-wet-inhale-2', g, .26, .52, 0, .66*sp, 120, 3600)
    stop = [.34,.229,.268][v]
    put(o, a*env(.5, (0,1), (.167,1), (stop,0))[:len(a)], .02, -2)
    if v == 1: put(o, hit('E6-level-wet-inhale-4', g, .33, .57, 0, .59, 210, 2400), .198, -6)
    if v == 2: put(o, hit('A5-effort-breath-1', g, .68, .91, 0, 1.19, 270, 5600), .238, -5)
    for t, f, d in ((.17, 1, 1), (.3, 1.2, -4), (.38, .84, 2)):                             # swallowed, the middle one only half
        put(o, hit('kill-rupture', g, 0, .11, 0, .62*sp*f, 70, 1500, .045), t, d); put(o, thump(108*f, 58, .14, .04), t+.004, d-3)
        put(o, hit('A10-hot-liquid-stone-2', g, .12, .22, 0, .5*sp*f, 90, 1900, .04), t+.035, d-7)
    # Each ending has a different breath length and catch in the throat.
    at, dur, rate = [(.25,.28,.91),(.49,.225,.77),(.63,.19,1.11)][v]
    put(o, hit('A5-effort-breath-1', g, at, at+dur, 0, rate, 180, 6900), [.41,.45,.50][v])
    put(o, hit('A7-hide-stretch-2', g, .14+.14*v, .27+.14*v, 0, .72*sp, 120, 5200), .52+.034*v, -4)
    return master(o, -10.5, out=.05)
def cough(v, g):
    # The throat lets go, strings tear, and the first three gobs land unevenly.
    L = .62; o = zero(L); sp = [1, .92, 1.08][v]; n, at = [('3', .14), ('1', .105), ('2', .05)][v]
    put(o, hit('A6-wet-cough-'+n, g, at, at+.36, 0, .78*sp, 60, 9000), 0, 3)
    put(o, thump(140, 58, .16, .045), .0, 0)
    put(o, hit('kill-rupture', g, .02, .2, 0, 1.1*sp, 300, 5200, .05), .05, -6)
    for t, d in ((.13, -6), (.19, -9), (.27, -8)):
        put(o, hit('flesh', g, 0, .1, 0, g.uniform(.95, 1.4), 260, 5200, .03), t+g.uniform(-.015, .015), d)
    return master(o, -10)
def trip(v, g):
    # Two animals and the tendon between them: feet dig apart, and the cord
    # takes the strain in three uneven pulls with silence between. 0.69 s tell;
    # it locks and slaps the stone on FX_LASH.
    L = .6; o = zero(L); sp = [1, .92, 1.07][v]
    for t, d in ((0, 2), (.052+.02*v, 0)): put(o, hit('A3-claws-paving-2', g, .32, .43, 0, 1.12*sp*(1+t), 200, 9000, .05), t, d)
    pulls = (((.14, .09, -2), (.31, .06, 1), (.45, .12, 3)), ((.17, .13, 0), (.4, .05, -1), (.49, .1, 3)), ((.12, .05, -1), (.23, .11, 0), (.47, .11, 3)))[v]
    for i, (t, n, d) in enumerate(pulls):
        a, at = (('1', .25), ('3', .39), ('2', .3))[(i+v)%3]
        put(o, hit('E7-taut-tendon-squeak-'+a, g, at, at+n, 0, .55*sp*g.uniform(.92, 1.08), 120, 3800), t, d-2)
        put(o, hit('A8-cord-stone-drag-2', g, .19+.09*i, .19+.09*i+n, 0, .8*sp, 90, 3000), t, d)
        put(o, noise(n, g, 90, 340)*env(n, (0, .3), (n*.8, 1), (n, 0)), t, d-7)
    return master(o, -10.5, out=.03)
def lash(v, g):
    # One continuous loaded creak, ending without a release.
    o = zero(.304)
    put(o, foley('hemp', [1.659, 3.114, 5.936][v], .29, [.70,.87,.94][v]))
    piece(o, .01, 'world-cinch1', [.21,.53,.1][v], .245, .69, -4)
    put(o, foley('cord', PULLS[v], .251, .69), 0, -8)
    return master(o, -10.1, ms=69, out=.076)

def drag(v, g):
    # The two backs still share the load during the whole pass. A single
    # sustained scuff here keeps the dry double release exclusive to snap().
    o = zero(.72)
    sp = [1, .93, 1.07][v]
    put(o, hit('A3-claws-paving-2', g, .3, .5, 0, .9*sp, 160, 8000), 0, -3)
    a = take('takes/A8-cord-stone-drag-2.ogg', at=.065, end=.75, speed=1.03*sp)
    put(o, unit(a, 60)*env(len(a)/R, (0, .55), (.15, 1), (.46, .75), (len(a)/R, 0))[:len(a)], .03)
    put(o, foley('hemp', [5.175, 6.61, 3.865][v], .52, .71*sp), .135, -3)
    return master(o, -13.0, out=.115)

def reach(v, g):
    # An arm coming off a wall, joint by joint: a nail catches, the elbow
    # knocks over, sinew takes the length of it, a knuckle clicks, and it hangs
    # there. Dry, with holes in it. 0.68 s tell.
    L = .68; o = zero(L); sp = [1, 1.07, .93][v]
    put(o, catch(v, g, sp), 0, 2)
    put(o, slip(.09, g, [(0, 190), (.09, 90)], 1200, 6000, .0035)*env(.09, (0, 1), (.09, .1)), .03, -7)
    put(o, hit('A9-knuckle-elbow-cracks-1', g, .22, .32, 0, .66*sp, 110, 8000, .05), .21, 4)
    put(o, thump(170, 90, .1, .025), .21, -3)
    put(o, hit('A8-tendon-lock-1', g, .45, .68, 0, 1.45*sp, 350, 7500), .34, -2)
    put(o, hit('A9-knuckle-elbow-cracks-3', g, .72, .8, 0, .85*sp, 200, 9500, .04), .55, 4)
    return master(o, -11, out=.02)
def catch(v, g, sp=1.0):
    # Claws taking iron: two points, then the rest, and a short scrape. The
    # same three-part catch wherever the wall animal takes hold.
    o = zero(.24)
    for t, d in ((0, 0), (.03, -3), (.052, 1)): put(o, hit('A9-claws-iron-grip-1', g, [.2, .36, .3][v], [.29, .44, .38][v], 0, .85*sp*g.uniform(.96, 1.04), 180, 7000, .03), t, d); put(o, crack(g, .03, 700, 4600, .003), t, d-2)
    put(o, thump(135, 66, .1, .025), .052, -1); put(o, slip(.1, g, [(0, 210), (.1, 80)], 700, 3800, .004)*env(.1, (0, 1), (.1, 0)), .08, -6)
    return unit(o, 25)
def grab(v, g):
    # The swing. The hit itself is another cue; this is the arm around it:
    # joint, loose skin, then the tendon hauling it back and claws finding wall.
    L = .62; o = zero(L); sp = [1, .92, 1.08][v]
    put(o, hit('A9-knuckle-elbow-cracks-1', g, .4, .5, 0, .72*sp, 120, 8000, .05), 0, 4)
    put(o, thump(150, 70, .12, .03), 0, 0)
    for i in range(4): put(o, hit('leg-sweep-3', g, .08+.03*i, .13+.03*i, 0, 1.2*sp, 180, 2600, .02), .055+.024*i, -4-i)
    put(o, hit('A8-tendon-lock-1', g, .6, .75, 0, 1.2*sp, 200, 6000), .31, -5)
    put(o, catch(v, g, sp), .43, -3)
    return master(o, -13)
def crawl(v, g):
    L = .27; o = noise(L, g, 45, 210)*env(L, (0, 0), (.02, 1), (.16, .8), (L, 0))
    put(o, grains(L, g, 150, 250, 2100, .006, shape=env(L, (0, .2), (.03, 1), (.18, .7), (L, 0))), 0, -3)
    put(o, crack(g, .08, 160, 1500, .017), .03+.02*v, 5)
    return master(o, -13)

# ---- answers to a shot -------------------------------------------------
def meat(v, g):
    # Below the muzzle, a puncture and a short pad of flesh. Alternate
    # a wetter and a duller contact. Only a kill pulls the hide apart.
    o = zero(.116)
    sp = [.86, 1.12, .76, .91, 1.05, .81][v]
    n, t = [('1', .045), ('4', .054), ('3', .341)][v%3]
    put(o, hit('N3-C2-'+n, g, t, t+.095, 0, sp, 125, 3400, .042), .026)
    piece(o, .028, 'field-palmstone', HANDS[(v+1)%3], .082, sp, -2, 140, 2200)
    if v%2 == 0:
        put(o, hit('flesh', g, 0, .061, 0, sp, 370, 5600, .023), .031, -3)
    else:
        put(o, hit('A11-hide-perforation-'+('3' if v == 3 else '1'), g, .107, .146, 0, sp, 380, 5000, .016), .024, -5)
    return master(o, -10.0, peak=-3.6, ms=43, out=.047)

def stagger(v, g):
    # Something structural gives. Gristle buckles, air is knocked out of it, a
    # foot skids, and it catches itself. 0.54 s, the length of the stagger.
    L = .6; o = zero(L); sp = [1, .92, 1.08][v]
    put(o, thump(128, 56, .26, .065, .035), .02, 2)
    put(o, crack(g, .07, 350, 3600, .01), .02, 6)
    for at, t, d in ((.22, .03, 4), (.265, .068, 2), (.445, .118, 1)): put(o, hit('A11-cartilage-buckle-1', g, at, at+.09, 0, .72*sp, 80, 6500, .05), t, d)
    put(o, hit('E1-closed-mouth-grunt-2', g, .06, .4, 0, .84*sp, 60, 3600), .13, 1)
    put(o, hit('A8-cord-stone-drag-1', g, .2, .38, 0, 1.0*sp, 200, 5000), .26, -5)
    put(o, hit('A1-palm-stone-2', g, .19, .35, 0, .85*sp, 70, 5000, .07), .385, -1)
    return master(o, -10, ms=60)
def kill(v, g):
    # The wet tear ends before touchdown. The contact has its own
    # position and can be on a different material from the shot.
    o = zero(.202); sp = [1, .94, 1.06][v]
    a = take('takes/wall-tear.ogg', speed=sp)
    start = int(.545/sp*R)
    put(o, unit(a[start:], 60), 0, 3)
    put(o, unit(a[:start], 60), .052, -3)
    piece(o, 0, 'field-clod', [.162,2.158,4.044][v], .12, [.93,.87,.77][v], 1)
    put(o, band(foley('strike', BLOWS[v], .181, .86), 45, 680), 0, -3)
    return master(o, -10, peak=-3.1, ms=70, out=.064)

def touchdown(v, g):
    # The body goes over on its shoulder, then the arm scuffs the floor.
    o = zero(.241)
    put(o, foley('strike', BLOWS[v+2], .192, [.63,.55,.60][v]))
    piece(o, .003, 'field-pavers', FLAGS[v+3], .203, .72, -2, 43, 780)
    piece(o, .025, 'field-palmstone', HANDS[v], .212, .61, -5, 115, 2700)
    return master(o, -12, peak=-4.1, ms=67, out=.079)

def iron(v, g):
    o = zero(.42); a = crack(g, .05, 1500, 11000, .003)
    put(o, unit(take('takes/pellets-iron-1.ogg', speed=[1, .93, 1.07][v]), 30), 0, 1)
    put(o, body(a, g, [(1130, .05, 1), (1777, .04, .8), (2917, .03, .7), (613, .04, .6)], .6), 0, 3)
    return master(o, -15, ms=30)
def seed(v, g):
    # Picking a shell off a flower: stem, dry husk, one seed rattling home.
    L = .34; o = zero(L); sp = [1, .92, 1.09][v]
    put(o, crack(g, .03, 420, 2600, .005), 0, 4); put(o, slip(.04, g, [(0, 300), (.04, 200)], 900, 4200, .003), 0, -3)
    for k in range(5): put(o, crack(g, .02, 1300*sp, 6500, .0022), .05+.008*k+g.uniform(0, .004), 3-1.5*k)
    for i, t in enumerate((.12, .148, .185, .205)): put(o, body(crack(g, .03, 500, 4200, .003), g, [(620*sp, .012, 1), (1370*sp, .008, .6)], .6), t+g.uniform(-.004, .004), 2-2.2*i)
    return master(o, -15, ms=30)
def gun(v, g):
    # The old report, moved forward: a hard edge and a chest thump inside the
    # first 30 ms, then 4 dB less of the long boom so the next pull is clear.
    a = take(['takes/gun.ogg', 'takes/gun2.ogg', 'takes/gun3.ogg'][v]); L = len(a)/R
    o = a*env(L, (0, .9), (.05, .9), (.16, .62), (.5, .4), (L, 0))*[1, 1, .9][v]
    k = np.abs(o).max(); o /= k
    # The edge is short and stops at 6 kHz: eight in two seconds must not sting.
    o -= .55*band(o, 4200, 20000, .4)
    put(o, crack(g, .06, 1000, 6000, .005), 0, -2); put(o, crack(g, .12, 280, 2100, .018), .001, 1)
    put(o, thump(172, 50, .22, .05, .022), 0, 3)
    put(o, unit(band(take('takes/shotgun-sub-1.ogg', speed=[1, .94, 1.05][v]), 30, 210, .2)), 0, -10)
    return master(drive(o, 1.4), -7.2, -.6, ms=60, out=.05)
def last(v, g):
    # Over the gun on the eighth shell: the action stays open and rattles.
    o = zero(.55)
    put(o, body(crack(g, .06, 600, 9000, .005), g, [(733, .06, 1), (1321, .05, .9), (2203, .04, .6)], .65), .03, 3)
    for i, s in enumerate([.11, .165, .235, .325]):
        put(o, body(crack(g, .04, 1500, 9000, .003), g, [(1430, .03, 1), (2570, .02, .8)], .6), s+g.uniform(-.006, .006), -4-2.5*i)
    put(o, unit(take('takes/last-shell-1.ogg', at=.03, speed=[1, 1.06, .95][v])), .0, -6)
    return master(o, -13, ms=40)

# ---- what hit you ------------------------------------------------------
def strike(v, layer):
    # The hand and bag land as one. No second thump or voice.
    o = zero(.154)
    put(o, foley('strike', BLOWS[v%5], .152, [.94,1.08,.96][layer]))
    piece(o, 0, 'field-palmstone', HANDS[v%3]-.003, .074, 1.25, -3, 390)
    if layer == 2: put(o, foley('cord', PULLS[v%6], .066, 1.34), 0, -6)
    return master(o, -9.3, peak=-5.9, ms=53, out=.05)
def blunt(v, g):
    # A close bag blow with the body of a second, heavier take underneath.
    # Keep the contact in the midrange too, for small speakers.
    o = zero(.154)
    speed = [.82,.75,.84,.85,.79,.74][v]
    put(o, band(foley('strike', BLOWS[v%5], .154, speed), 48, 2300))
    put(o, unit(band(foley('strike', BLOWS[(v+2)%5], .15, .62), 43, 205), 46), .003, -2)
    piece(o, 0, 'field-palmstone', HANDS[v%3], .084, .74, -6, 280, 2500)
    return master(o, -9.4, peak=-5.8, ms=53, out=.055)

def unlatch(v, g):
    # The ordinary return takes 250 ms. One pawl, then the bars sliding
    # off the gold. Reserve the double catch for a fully sprung wound.
    o = zero(.25)
    put(o, foley('pawl', PAWLS[v], .178, [1.12,1.04,1.09][v]))
    piece(o, .012, 'field-pawl', [.897,4.474,4.841][v], .21, .71, -4, 180, 5000)
    piece(o, .046, 'field-shunt', [.343,1.226,3.169][v], .192, .92, -7, 140, 3400)
    return master(o, -11.7, peak=-4.2, ms=68, out=.048)

def heal(v, g):
    # A single unfolding leaf. The tip parts at contact, the blade opens
    # behind the gun attack and the whole gesture fits between two heals.
    o = zero(.157)
    piece(o, 0, 'world-leaf'+str(v+1), [.018,.225,.147][v], .156,
          [1.03,1.18,1.25][v], 0, 990, 12100, [(0,.23),(.041,1),(.103,.95),(.156,0)])
    piece(o, .042, 'world-petal'+str(1+v%2), [.17,.28,.29][v], .109, 1.19, -4, 520, 9900)
    tip = master(o, -12.4, peak=-5.0, ms=58, out=.035)
    # The two middle leaves of gift. Let just their narrow, bright
    # resonances carry after the tips have brushed past. No extra attack.
    o = zero(.244)
    put(o, tip)
    for name, start, hz, db in [('world-petal2', .31, 1640, -15.7), ('world-leaf3', .24, 2460, -19.7)]:
        a = take('takes/'+name+'.ogg', start, start+.20, [.91, 1.0, .82][v])
        # A Gaussian passband keeps out the rest of the leaf rustle.
        f = np.fft.rfftfreq(len(a), 1/R)
        a = np.fft.irfft(np.fft.rfft(a)*np.exp(-.5*((f-hz)/28)**2), len(a))
        a *= env(.26, (0,0), (.032,.44), (.067,1), (.115,.81), (.17,0))[:len(a)]
        put(o, unit(a, 62), .069, db)
    return o

def burn(v, g): return strike(v+1, 1)
def whip(v, g): return strike(v+2, 2)

def passing(v, g):
    o = zero(.168)
    put(o, foley('vent', VENTS[v], .16, 1.55))
    piece(o, .013, 'field-bucket', .53+.08*v, .142, 1.3, -6)
    return master(o, -15.4, ms=70, out=.075)

def spring(v, iron):
    # 0–50 ms initial travel, 130–210 ms final opening (Game.work_lid).
    o = zero(.49)
    put(o, foley('pawl', PAWLS[v], .098, .93))
    put(o, foley('pawl', PAWLS[(v+2)%4], .196, .76), .131, 1)
    name = ('iron' if iron else 'bone')+('2' if v==1 else '')
    put(o, unit(take('takes/teeth-spring-'+name+'.flac', 0, .45, 1 if v!=2 else .92)), 0, -6)
    put(o, unit(take('takes/teeth-spring-fire.flac', .04, .34)), .155, -14)
    return master(o, -12, ms=62, out=.18)
def spring_iron(v, g): return spring(v, True)
def spring_bone(v, g): return spring(v, False)


# ---- the dam -----------------------------------------------------------
def dam_breath(v, g):
    # Kilometres of throat: air drawn in through water, held, let go. 3.6 s.
    L = 3.6; e = env(L, (0, 0), (.25, .35), (1.35, 1), (1.5, .12), (1.72, .08), (1.95, 1), (2.5, .6), (L, 0))
    o = glide(L, g, (0, 70), (1.4, 190), (1.7, 150), (2.0, 105), (L, 48), width=.8)*e
    put(o, glide(L, g, (0, 300), (1.4, 950), (1.9, 560), (L, 160), width=.7)*e, 0, -9)
    t = np.arange(int(L*R))/R
    put(o, noise(L, g, 34, 72)*e*(.6+.4*np.sin(2*np.pi*(7+2*t)*t)), 0, -1)
    put(o, grains(L, g, 26, 180, 900, .014, shape=e), 0, -8)
    put(o, unit(take('takes/dam-first-breath-3.ogg', at=.1, speed=[1, .93, 1.06][v]), 300), 0, -8)
    put(o, unit(take('takes/dam-first-breath-2.ogg', at=.2, speed=[1, .94, 1.05][v]), 300), 0, -4)
    return master(o, -9.5, ms=300, out=.2)
# ---- the weight of the world -------------------------------------------

def dash(v, g):
    # The old whoosh without its 120 ms of run-up, and a scuff to start it.
    a = unit(take('takes/dash.ogg', lead=.35), 60)[:int(.62*R)]; o = zero(.62); put(o, a*env(len(a)/R, (0, 1), (.3, .8), (len(a)/R, 0)))
    put(o, crack(g, .06, 500, 5000, .012), 0, 2); return master(o, -11.5, out=.15)
def surge(v, g):
    L = 1.6; e = env(L, (0, .3), (.03, .7), (.5, 1), (1.0, .5), (L, 0)); o = noise(L, g, 38, 150)*e; put(o, glide(L, g, (0, 180), (.55, 760), (L, 210), width=.9)*e, 0, 0)
    put(o, crack(g, .3, 80, 1500, .045), 0, 9); put(o, grains(L, g, 70, 200, 1700, .012, shape=e), 0, -6)
    put(o, unit(take('takes/sluice-break-1.ogg', at=.0, end=1.6), 100), 0, 0); put(o, unit(take('takes/thick-wave-2.ogg', at=.1), 100), 0, -3)
    return master(o, -9.5, ms=120, out=.25)
# ---- arrivals ----------------------------------------------------------
# The opening first, then the body. The beats are in arrivals.blood.
def _break(v, g):
    L = .8; o = zero(L); sp = [1, .92, 1.1][v]
    put(o, hit('pellets-stone-1', g, 0, .22, 0, .5*sp, 150, 7000, .07), 0, 0)
    put(o, thump(150, 46, .3, .09), 0, 1)
    n, at = [('4', .305), ('5', .025), ('4', .33)][v]
    put(o, hit('E3-masonry-burst-'+n, g, at, at+.5, 0, .92*sp, 45, 9000, .2), .0, 3)
    put(o, hit('E3-slab-grind-crack-3', g, .22, .6, 0, .9*sp, 45, 8000), .01, 0)
    # All of it is down before the body behind it puts its weight on anything.
    for i in range(3): put(o, hit('pellets-stone-2', g, 0, .12, 0, g.uniform(.4, .95), 220, 5200, .035), .15+.05*i+g.uniform(0, .03), -8-3*i)
    put(o, grains(.26, g, (190, 14), 700, 5200, .004, shape=env(.26, (0, 1), (.26, .03))), .06, -11)
    return master(o*env(.8, (0, 1), (.26, 1), (.44, 0), (.8, 0))[:len(o)], -11.5, out=.08)
def slam_stone(v, g):
    # A fist the size of a head, flat on stone: weight, skin, grit.
    L = .55; o = zero(L); sp = [1, .9, 1.1][v]
    put(o, thump(135, 41, .28, .085), 0, 2)
    n, at = [('3', .13), ('1', .19), ('3', .13)][v]
    put(o, hit('A1-palm-stone-'+n, g, at, at+.28, 0, .68*sp, 45, 9000), 0, 2)
    put(o, hit('N3-A2-2', g, .075, .3, 0, .95*sp, 160, 4200, .05), .001, -1)
    put(o, hit('pellets-stone-2', g, 0, .12, 0, .6*sp, 300, 6000, .04), .004, -5)
    put(o, grains(.36, g, (170, 20), 1100, 5600, .003, shape=env(.36, (0, 1), (.36, .05))), .03, -14)
    return master(o, -10.5)
def haul_body(v, g):
    # Its own weight over a broken edge: hide dragged on grit, a held grunt,
    # belts of muscle tightening, a joint. Nothing in it is wet.
    L = 1.0; o = zero(L); sp = [1, .92, 1.08][v]
    a = hit('N3-E3-2', g, .06, .68, 0, .78*sp, 90, 2600); put(o, a*env(1.2, (0, .4), (.3, 1), (.7, .3), (1.2, 0))[:len(a)], 0, 1)
    put(o, slip(.62, g, [(0, 34), (.25, 62), (.62, 22)], 110, 1100, .02)*env(.62, (0, .3), (.2, 1), (.62, .1)), .0, -4)
    put(o, hit('E1-closed-mouth-grunt-'+['2', '5', '4'][v], g, [.06, .11, .16][v], [.5, .5, .55][v], 0, .76*sp, 55, 2400), [.06, .15, .02][v], 1)
    a = hit('N3-A7-1', g, [.3, .5, .4][v], 1.1, 0, .9*sp, 120, 3200); put(o, a, [.2, .1, .3][v], -5)
    for t, d in ((.24+.05*v, -7), (.6-.04*v, -6)): put(o, hit('N3-A4-1', g, .34, .5, 0, .7*sp, 90, 4600, .05), t, d)
    return master(o, -11.5, out=.05)
def grit(v, g):
    L = .7; o = zero(L)
    sh = env(L, (0, .4), (.05, 1), (.14, .4), (.2, .95), (.28, .3), (.34, .7), (L, .02))
    put(o, grains(L, g, (260, 40), 700, 5200, .004, shape=sh), 0, 0)
    put(o, noise(L, g, 160, 700)*sh**2, 0, -11)
    for i in range(6): put(o, hit('pellets-stone-2', g, 0, .1, 0, g.uniform(.6, 1.2), 300, 6000, .02), .12+.08*i+g.uniform(0, .05), -8-i)
    return master(o, -16)
def scrabble(v, g):
    # Knuckles hunting for a hold on the far side of an edge.
    L = .8; o = zero(L)
    for t in np.cumsum(g.uniform(.055, .15, 7)):
        if t > .7: break
        put(o, hit('wall-ambush-3', g, 0, .09, 0, g.uniform(.55, .8), 140, 3200, .035), t, g.uniform(-6, 0))
        put(o, slip(.07, g, [(0, 260), (.07, 120)], 500, 3600, .004), t+.03, -11)
    put(o, noise(L, g, 90, 330)*env(L, (0, .3), (.4, 1), (L, .2)), 0, -13)
    return master(o, -14)
def knock(g, f, sp=1.0):
    # Something heavy bumping the inside of a pipe a body wide: the blow is
    # dull, and it is the pipe that sounds, short and hollow.
    a = zero(.34); k = hit('E4-grate-drop-stone-2', g, .25, .42, 0, .8*sp, 90, 2600, .035)
    put(a, k, 0, -3); put(a, thump(104*sp, 58, .16, .05), 0, 0)
    ex = zero(.34); put(ex, crack(g, .06, 120, 2200, .006), 0, 0); put(ex, k, 0, -8)
    put(a, body(ex, g, [(f, .075, 1), (f*1.93, .055, .9), (f*2.87, .036, .6), (f*4.6, .018, .3)], .92), 0, 5)
    return unit(a, 40)
def spit(v, g):
    # The second outlet: two hollow knocks, closer and lower, a held moment,
    # and the pipe clears its throat once. One mouthful, then nothing.
    L = .72; o = zero(L); sp = [1, .93, 1.07][v]
    for t, f, d in (((.0, 152, 0), (.17, 131, 3)), ((.0, 137, 1), (.21, 146, 2)), ((.0, 158, -1), (.14, 128, 3)))[v]: put(o, knock(g, f*sp, sp*.95), t, d)
    n, at = [('N3-C2-1', .045), ('N3-C2-4', .054), ('N3-C2-3', .341)][v]
    put(o, hit(n, g, at, at+.24, 0, .9*sp, 160, 5200, .07), .37, 0); put(o, hit('kill-rupture', g, 0, .2, 0, .62*sp, 90, 2200, .06), .365, 0)
    return master(o, -11.5, ms=40, out=.06)
def grate_over(v, g):
    # Torn up, over, and flat on the stone with its own weight.
    L = 1.1; o = zero(L); sp = [1, .92, 1.08][v]; n, at = [('3', .19), ('1', .22), ('3', .19)][v]
    put(o, hit('E4-iron-grate-rattle-3', g, .25, .4, 0, .7*sp, 180, 5200, .06), 0, -3)
    put(o, hit('E4-grate-drop-stone-'+n, g, at, at+.62, 0, .84*sp, 50, 7000), .42, 2)
    put(o, thump(112, 48, .22, .065), .42, 0)
    return master(o, -12.5, out=.06)
def splat(v, g):
    # Forty kilos of wet folded hide, face down on stone: one broad wet smack
    # with the weight in it. Louder than anything the feet do afterwards.
    L = .7; o = zero(L); sp = [1, .9, 1.1][v]; n, at = [('3', .12), ('1', .165), ('3', .12)][v]
    put(o, thump(112, 40, .34, .1), 0, 4)
    put(o, hit('E5-folded-hide-drop-'+n, g, at, at+.4, 0, .9*sp, 35, 5000), 0, 3)
    put(o, hit('kill-rupture', g, 0, .4, 0, .7*sp, 60, 5200, .12), 0, 3)
    put(o, hit('flesh', g, 0, .14, 0, .7*sp, 250, 6500, .05), .001, 3); put(o, crack(g, .06, 260, 3000, .009), 0, 3)
    put(o, hit('kill-2', g, .03, .34, 0, .8*sp, 60, 3000), .012, -2)
    for i in range(5): put(o, hit('flesh', g, 0, .08, 0, g.uniform(.9, 1.7), 400, 5000, .02), .2+.07*i+g.uniform(0, .05), -12-1.8*i)
    return master(o, -9.5, out=.05)
def ribs(v, g):
    # Four ribs let go, unevenly, then one enormous breath in through a wet
    # throat. It fills and stops; it does not climb.
    L = 1.05; o = zero(L); sp = [1, .92, 1.08][v]; put(o, hit('E7-tendon-snap-3', g, .16, .3, 0, .62*sp, 60, 2600, .05), .012, 0)
    for i, (t, d) in enumerate(((.012, 2), (.085, -1), (.14, 1), (.195, 0))):
        a = '3132'[(i+v)%4]; at = {'1': .225, '2': .115, '3': .075}[a]
        put(o, hit('E2-single-rib-crack-'+a, g, at, at+.12, 0, .56*sp*g.uniform(.92, 1.08), 70, 7000, .05), t, d+1)
    put(o, hit('leg-sweep-3', g, .05, .4, 0, .8*sp, 90, 1500), .02, -6)
    if v == 1:
        # No breath at all this time: the cage stretching, belt by belt.
        put(o, hit('N3-A7-1', g, .3, 1.1, 0, 1.05, 110, 3600), .16, -1); put(o, hit('N3-A4-1', g, .34, .7, 0, .8, 110, 4200, .1), .3, -5)
        return master(o, -12.5, out=.06)
    e = ['4', '', '2'][v]
    put(o, hit('E6-level-wet-inhale-'+e, g, .24, .72, 0, [.8, .84, .68][v], 120, [3800, 0, 3000][v]), [.16, .22, .14][v], -3)
    a = take('takes/dam-first-breath-1.ogg', at=2.3+.35*v, end=3.7+.35*v, speed=1.75*sp); w = env(len(a)/R, (0, 0), (.16, .7), (.42, 1), (.56, .85), (len(a)/R, 0))
    put(o, unit(a, 60)*w[:len(a)], .15, -9)
    n = .62; sh = env(n, (0, 0), (.07, .8), (.4, 1), (.52, .6), (n, 0)); flap = .7+.3*np.interp(np.arange(int(n*R))/R, np.linspace(0, n, 40), g.uniform(-1, 1, 40))
    for lo, hi, d in ((180, 420, 0), (600, 1050, -2), (1500, 2300, -10)): put(o, noise(n, g, lo, hi)*sh*flap, .16, d-9)
    return master(o, -11.5, out=.06)
def boil(v, g):
    # Thick water lifted from below: a heave, and slow large bubbles.
    L = .9; o = zero(L); sp = [1, .92, 1.08][v]
    a = hit('E8-water-sheet-drain-3', g, [.2, .3, .24][v], 1.2, 0, .62*sp, 30, 1500); put(o, a*env(2.0, (0, .15), (.35, 1), (.9, .4), (2, 0))[:len(a)], 0, 0)
    put(o, thump(74, 38, .5, .16, .05), .06, 1); put(o, hit('E8-thick-water-heave-5', g, .3, 1.0, 0, .7*sp, 60, 1200), .1, -4)
    a = unit(take('takes/channel-1.ogg', at=1.2+2*v, end=2.1+2*v, speed=.8), 200); put(o, a*env(len(a)/R, (0, .2), (.35, 1), (.9, .1), (2, 0))[:len(a)], 0, -4)
    for t in np.cumsum(g.uniform(.05, .13, 9)): put(o, hit('kill-rupture', g, 0, .12, 0, g.uniform(.5, .85), 80, 1100, .05), t, g.uniform(-9, -4))
    return master(o, -13, ms=100, out=.08)
def shed(v, g):
    # Water coming off a back in sheets, thinning to strings.
    L = 1.3; o = zero(L)
    a = unit(take('takes/sluice-break-2.ogg', at=.08+.2*v, end=1.5+.2*v, speed=1.1), 200); put(o, a*env(len(a)/R, (0, .3), (.08, 1), (.4, .7), (1.25, 0))[:len(a)], 0, 0)
    a = unit(take('takes/channel-2.ogg', at=3+v, end=4.3+v), 200); put(o, a*env(len(a)/R, (0, 0), (.3, .8), (1.2, 0), (2, 0))[:len(a)], 0, -3)
    n = '312'[v]; a = hit('E8-water-sheet-drain-'+n, g, .22, 1.4, 0, .92, 90, 7000); put(o, a, 0, 0)
    put(o, thump(80, 45, .2, .06), .0, -5)
    for t in np.cumsum(g.uniform(.04, .12, 9))+.4: put(o, hit('flesh', g, 0, .07, 0, g.uniform(1.1, 2), 500, 5000, .015), t, g.uniform(-17, -11))
    return master(o, -14, ms=100, out=.1)

def snap(v, g):
    # One clean parting at the knot. Leave the sustained rasp to fray.
    o = zero(.046)
    piece(o, 0, 'world-pluck'+str(v+1), [.089,.098,.108][v], .045, 1.27, 1, 460, 11800)
    piece(o, .002, 'field-roots', STEMS[v], .041, 1.33, -2, 660, 8900)
    return master(o, -11.5, peak=-5.4, ms=26, out=.019)

def bolt(v, g):
    # A bolt head shears off under load. One dead knock; it does not chatter.
    L = .4; o = zero(L); sp = [1, .92, 1.1][v]
    put(o, slip(.09, g, [(0, 40), (.09, 90)], 300, 1900, .007)*env(.09, (0, .4), (.09, 1)), 0, -6)
    put(o, body(hit('E4-grate-drop-stone-2', g, .25, .42, 0, .95*sp, 120, 5200, .04), g, [(211, .035, 1), (497, .025, .7)], .4), .08, 2)
    put(o, thump(132, 56, .16, .045), .08, 0)
    return master(o, -13.5, out=.05)
def claw(v, g):
    # The elbow goes over, then a hand takes the wall with that catch.
    L = .5; o = zero(L); sp = [1, .92, 1.08][v]
    put(o, hit('A9-knuckle-elbow-cracks-1', g, .22, .32, 0, .62*sp, 100, 8000, .05), 0, 0)
    put(o, hit('leg-sweep-3', g, .05, .25, 0, .95*sp, 120, 1700), .02, -8)
    put(o, catch(v, g, sp), .17, 3); put(o, hit('flesh', g, 0, .1, 0, .7*sp, 180, 4200, .04), .17, 0)
    return master(o, -13.5, out=.04)

def pad(v, g):
    # A long soft foot: toe, then the pad rolling down behind it.
    L = .24; o = zero(L); sp = [1, .9, 1.1][v]
    put(o, hit('A3-claws-paving-2', g, .32, .37, 0, 1.2*sp, 400, 6000, .015), 0, -5)
    put(o, hit('A1-palm-stone-1', g, .19, .32, 0, .9*sp, 70, 1900, .05), .065, 0); put(o, hit('flesh', g, 0, .1, 0, .6*sp, 120, 2200, .04), .07, -4)
    return master(o, -15, ms=40)
def rack(v, g):
    # The reload up to the seat: palm on the grip, the rails, shells knocking
    # about in the open block, and its nose finding the guides.
    L = .74; o = zero(L); a = 'rack-pull'
    put(o, noise(.05, g, 260, 1500)*env(.05, (0, .3), (.01, 1), (.05, 0)), 0, -5); put(o, slip(.06, g, [(0, 140), (.06, 90)], 500, 2600, .005), .01, -10)
    put(o, hit(a, g, .11, .275, 0, 1, 120, 11000), .14, 3); put(o, slip(.15, g, [(0, 260), (.15, 420)], 1100, 5200, .002)*env(.15, (0, .5), (.12, 1), (.15, 0)), .15, -9)
    for i, t in enumerate((.36, .397, .43, .478)): put(o, body(crack(g, .03, 500, 4600, .003), g, [(690, .012, 1), (1510, .009, .7)], .55), t+g.uniform(-.005, .005), -3-2*(i%3))
    put(o, hit(a, g, .4, .52, 0, .95, 150, 9000, .05), .56, 0); put(o, crack(g, .04, 450, 4600, .004), .56, 3)
    return master(o, -12.5, ms=40)

# ---- fittings the animals come out of ----------------------------------
def plank(v, g):
    # Boards with a shoulder against them: the grain takes it, they knock in
    # their frame twice, and one nail starts to draw.
    L = .62; o = zero(L); sp = [1, .9, 1.1][v]; n, at = [('1', .13), ('2', .2), ('1', .3)][v]
    a = hit('B3-loaded-wood-settle-'+n, g, at, at+.5, 0, .82*sp, 90, 6500); put(o, a*env(1.0, (0, .6), (.3, 1), (.75, .3))[:len(a)], 0, 1)
    for t, d in ((.06, 0), (.27, 2)):
        put(o, hit('B3-thorn-hits-6', g, .64, .8, 0, 1.25*sp, 60, 2600, .05), t, d); put(o, body(crack(g, .04, 200, 2200, .006), g, [(207*sp, .03, 1), (463*sp, .022, .8), (890*sp, .012, .5)], .7), t, d)
    put(o, slip(.13, g, [(0, 95), (.13, 210)], 700, 3600, .003)*env(.13, (0, .4), (.1, 1), (.13, 0)), .37, -5)
    return master(o, -13)
def splinter(v, g):
    # Five boards go at once: long dry cracks, the weight behind them, and the
    # lengths clattering down flat, each its own size.
    L = 1.0; o = zero(L); sp = [1, .91, 1.1][v]; n, at = [('1', .23), ('2', .2), ('3', .23)][v]
    put(o, thump(155, 52, .26, .07), 0, 1)
    for i, (t, d) in enumerate(((0, 4), (.028, 1), (.066, 2), (.12, -3))):
        put(o, hit('B4-flower-stem-snap-'+'123'[(v+i)%3], g, [.23, .2, .23][(v+i)%3], .42, 0, .36*sp*g.uniform(.85, 1.15), 160, 7500, .05), t, d)
        put(o, crack(g, .06, 320, 4200, .008), t, d-1)
    put(o, hit('B3-loaded-wood-settle-1', g, .3, .8, 0, 1.15*sp, 200, 6000, .16), .02, -1)
    put(o, hit('E3-masonry-burst-1', g, .16, .5, 0, 1.0*sp, 45, 900, .1), 0, -1)
    for i, t in enumerate((.33, .385, .47, .56, .69)):
        t += g.uniform(-.02, .02); f = g.uniform(.85, 1.2)
        put(o, body(crack(g, .05, 180, 2600, .007), g, [(243*f, .035, 1), (571*f, .028, .8), (1090*f, .014, .5)], .75), t, 0-1.6*i); put(o, hit('B3-thorn-hits-7', g, .58, .7, 0, 1.5*f, 90, 2400, .035), t, -3-1.6*i)
    return master(o, -11.5, out=.06)
def door(v, g):
    # A plank door with iron straps, flat on the deck: one broad slap, the air
    # under it, and the far edge bouncing once.
    L = .75; o = zero(L); sp = [1, .92, 1.08][v]
    for t, d, f in ((0, 0, 1), (.165+.015*v, -7, 1.12)):
        put(o, thump(118*f, 44, .3, .08), t, d+1)
        put(o, body(crack(g, .07, 120, 2400, .012), g, [(131*f, .05, 1), (287*f, .04, .9), (613*f, .02, .5)], .7), t, d+2)
        put(o, hit('E4-grate-drop-stone-3', g, .19, .42, 0, .62*sp*f, 200, 4200, .07), t, d-3)
        put(o, hit('B3-thorn-hits-6', g, .64, .86, 0, .8*sp*f, 40, 1500, .09), t, d)
    put(o, noise(.22, g, 90, 520)*env(.22, (0, 1), (.05, .7), (.22, 0)), .005, -5)
    return master(o, -11, out=.05)
def ladder(v, g):
    # A heavy thing coming up iron rungs out of sight: three knocks, uneven,
    # each nearer than the last, and the bolts shifting in their holes.
    L = .8; o = zero(L); sp = [1, .92, 1.07][v]
    for i, (t, d) in enumerate(((0, -5), (.2+.03*v, -2), (.44, 1))):
        a, at = (('2', .235), ('3', .255), ('3', .4))[(i+v)%3]
        put(o, body(hit('E4-iron-grate-rattle-'+a, g, at, at+.16, 0, .55*sp*g.uniform(.94, 1.06), 140, 3800, .05), g, [(173, .05, 1), (391, .04, .7), (806, .02, .4)], .45), t, d)
        put(o, thump(104, 58, .12, .035), t, d-2)
        put(o, hit('N3-A2-1', g, .179, .4, 0, .85*sp, 60, 1500, .05), t+.002, d-3)
    put(o, hit('E4-iron-grate-rattle-3', g, .3, .52, 0, .8*sp, 300, 5200, .08), .5, -9)
    return master(o, -13, out=.05)
def tile(v, g):
    # The last big slab: a dry stone knock and one smaller bounce. No rubble.
    L = .42; o = zero(L); sp = [1, .9, 1.1][v]
    for t, d, f in ((0, 0, 1), (.15+.012*v, -5, 1.18)):
        put(o, hit('E3-masonry-burst-5', g, .025, .13, 0, 1.3*sp*f, 60, 2600, .045), t, d)
        put(o, body(crack(g, .05, 260, 3400, .005), g, [(311*sp*f, .022, 1), (742*sp*f, .016, .8), (1380*sp*f, .009, .5)], .7), t, d+2)
        put(o, thump(122*f, 60, .12, .035), t, d)
    return master(o, -12, ms=40, out=.04)
def bend(v, g):
    # One iron strap pulled until it gives: it resists in slow jerks, the
    # metal folds, then lets go once, hard and dead.
    L = .78; o = zero(L); sp = [1, .9, 1.1][v]
    a = hit('E3-slab-grind-crack-1', g, .05, .4, 0, .7*sp, 80, 2600); put(o, a*env(1.0, (0, .3), (.38, 1), (.52, .5))[:len(a)], 0, 0)
    put(o, slip(.4, g, [(0, 11), (.2, 19), (.4, 34)], 140, 1500, .017, .5)*env(.4, (0, .4), (.3, 1), (.4, .6)), .02, 1)
    put(o, body(hit('E4-grate-drop-stone-2', g, .25, .45, 0, .72*sp, 90, 4200, .05), g, [(149, .045, 1), (347, .035, .7), (760, .02, .4)], .5), .43, 5)
    put(o, hit('B5-steel-block-slide-3', g, .05, .4, 0, .74*sp, 60, 3000, .1), .43, 1)
    put(o, thump(140, 52, .2, .05), .43, 3)
    return master(o, -12, out=.05)
def crumble(v, g):
    # A breach further off, behind a nearer one: the crack and a handful of
    # stone. Nothing low and no tail.
    L = .42; o = zero(L); sp = [1, .92, 1.1][v]
    put(o, hit('pellets-stone-1', g, 0, .16, 0, .6*sp, 260, 6500, .045), 0, 2)
    put(o, crack(g, .06, 340, 4200, .009), 0, 3)
    put(o, hit('E3-slab-grind-crack-3', g, .22, .42, 0, 1.0*sp, 200, 6000, .07), .005, -1)
    for i in range(4): put(o, hit('pellets-stone-2', g, 0, .1, 0, g.uniform(.6, 1.1), 320, 5200, .02), .13+.05*i+g.uniform(0, .03), -8-2*i)
    return master(o, -13.5, out=.05)

# ---- weight: a body on the frame it is loaded --------------------------
def load_dry(v, g):
    # A hand the size of a head with the body coming down on it, on dry
    # stone: one low thud, a gritty edge, nothing after it. No liquid.
    L = .42; o = zero(L); sp = [1, .92, 1.07][v]
    put(o, thump(116*sp, 43, .3, .095, .022), 0, 5)
    n, at, e = [('N3-A2-1', .179, .5), ('N3-A2-1', .179, .5), ('N3-A2-2', .075, .37)][v]
    put(o, hit(n, g, at, e, 0, .72*sp, 40, 3600, .11), 0, 4)
    n, at = [('N3-B3-1', .242), ('N3-B3-4', .227), ('N3-B3-1', .242)][v]
    put(o, hit(n, g, at, at+.2, 0, .8*sp, 60, 5200, .06), .002, 1)
    put(o, grains(.12, g, (300, 60), 700, 4200, .003, shape=env(.12, (0, 1), (.12, .1))), .012, -13)
    return master(o, -8.5, ms=50, out=.05)
def load_fall(v, g):
    # Chest and face down flat, dry side: padded, broad, then the ribs of it
    # settling once. Lower and longer than any hand.
    L = .55; o = zero(L); sp = [1, .92, 1.08][v]
    put(o, thump(96*sp, 36, .38, .12, .03), 0, 5)
    n, at = [('N3-B3-1', .242), ('N3-B3-2', .093), ('N3-B3-4', .227)][v]
    put(o, hit(n, g, at, at+.24, 0, .62*sp, 40, 3800, .1), 0, 3)
    n, at = [('3', .12), ('1', .165), ('3', .12)][v]
    put(o, hit('E5-folded-hide-drop-'+n, g, at, at+.3, 0, .78*sp, 40, 1500, .1), .002, 1)
    put(o, hit('N3-A4-1', g, .34, .6, 0, .8*sp, 120, 3800, .08), .13, -9)
    return master(o, -8.5, ms=60, out=.06)
def grip_iron(v, g):
    # A hand shuts on a yellow rail loop and pulls it out of true: a dull
    # clamp, the skid of nails, the bar folding in two short complaints.
    L = .62; o = zero(L); sp = [1, .92, 1.08][v]
    put(o, body(hit('N3-A9-2', g, .3, .5, 0, .74*sp, 110, 4600, .06), g, [(188, .05, 1), (437, .03, .7)], .35), 0, 2)
    put(o, hit('N3-A2-1', g, .179, .44, 0, .9*sp, 50, 1900, .07), 0, 1)
    a = hit('N3-A9-1', g, [.1, .2, .3][v], .7, 0, .62*sp, 200, 4200); put(o, a*env(1.2, (0, .2), (.12, 1), (.3, .5), (.5, 0), (1.2, 0))[:len(a)], .07, -3)
    for t, f, d in ((.12, 163, 1), (.27+.03*v, 141, -2)):
        put(o, body(slip(.12, g, [(0, 60), (.12, 26)], 130, 1500, .01), g, [(f*sp, .05, 1), (f*2.7*sp, .03, .6), (f*4.9*sp, .015, .3)], .6)*env(.12, (0, .4), (.03, 1), (.12, .1)), t, d)
    return master(o, -12, ms=60, out=.06)
def bow(v, g):
    # One board taking a fist from behind: fibres give a few at a time, the
    # nails talk, and it goes at 0.34 s with one dry crack.
    L = .72; o = zero(L); sp = [1, .92, 1.07][v]
    a = hit('N3-D7-3', g, [.4, .5, .3][v], [.95, 1.05, .85][v], 0, 1.3*sp, 260, 6000); put(o, a*env(1.0, (0, .3), (.3, 1), (.36, 0), (1, 0))[:len(a)], 0, -3)
    n, at = [('1', .13), ('2', .2), ('1', .3)][v]
    a = hit('B3-loaded-wood-settle-'+n, g, at, at+.4, 0, .8*sp, 90, 5200); put(o, a*env(1.0, (0, .4), (.3, 1), (.4, 0), (1, 0))[:len(a)], 0, 1)
    put(o, slip(.3, g, [(0, 24), (.3, 70)], 220, 2400, .008)*env(.3, (0, .3), (.27, 1), (.3, .2)), .03, -3)
    put(o, hit('B4-flower-stem-snap-'+'132'[v], g, [.23, .23, .2][v], .42, 0, .4*sp, 160, 7000, .05), .34, 5)
    put(o, body(crack(g, .06, 220, 4000, .008), g, [(229*sp, .03, 1), (547*sp, .02, .7)], .6), .34, 5); put(o, thump(140, 58, .16, .045), .34, 2)
    return master(o, -11.5, ms=40, out=.05)
def strip(v, g):
    # The last strip of wood kicked loose: scuff, then end, flat, and a short
    # rocking rattle on stone. Dry all through.
    L = .95; o = zero(L); sp = [1, .92, 1.08][v]
    put(o, hit('B4-flower-stem-snap-1', g, .23, .4, 0, .55*sp, 260, 6500, .03), 0, -2)
    for t, d, f in ((.36, 2, 1.22), (.47, 4, 1), (.6, -3, 1.1), (.675, -7, 1.14), (.725, -11, 1.17)):
        put(o, body(crack(g, .06, 180, 3200, .006), g, [(271*f*sp, .035, 1), (683*f*sp, .024, .8), (1310*f*sp, .012, .5)], .75), t, d)
        put(o, hit('B3-thorn-hits-7', g, .58, .7, 0, 1.5*f*sp, 90, 2200, .035), t, d-4)
    return master(o, -12.5, ms=40, out=.05)
def wade(v, g):
    # One hand or foot put down through a hand's depth of water.
    L = .8; o = zero(L); sp = [1, .95, 1.05][v]
    n, at, e = [('N3-C2-4', .054, .7), ('N3-C2-3', .341, 1.05), ('N3-C2-1', .045, .7)][v]
    put(o, hit(n, g, at, e, 0, .82*sp, 60, 7000), 0, 2)
    put(o, thump(104, 48, .2, .06), .004, -1)
    return master(o, -12, ms=50, out=.12)
def basin(v, g):
    # The whole body's weight landing in standing water: floor and water in
    # the same instant, then runoff.
    L = 1.0; o = zero(L); sp = [1, .92, 1.07][v]
    put(o, hit('N3-D6-1', g, .338, 1.3, 0, .84*sp, 40, 6500, .4), 0, 3)
    put(o, thump(92, 38, .34, .11), .004, 3)
    put(o, hit('N3-B3-2', g, .093, .3, 0, .7*sp, 40, 1600, .08), .002, 0)
    return master(o, -9.5, ms=60, out=.12)
def sputter(v, g):
    # Jets losing their pressure: spits with gaps that get longer, each
    # shorter and duller than the one before.
    L = 1.5; o = zero(L); t = 0.0; k = 0
    while t < 1.25:
        n = .17*(1-t/1.9)*g.uniform(.7, 1.2); at = .12+.05*(k%5)
        a = band(take('takes/pressure-vent-1.ogg', at=at, end=at+n, speed=.95), 260, 5200-2600*t, .3); a = unit(a, 25)*env(len(a)/R, (0, .5), (.012, 1), (len(a)/R, .05))[:len(a)]
        put(o, a, t, -8.5*t+g.uniform(-2, 1)); t += n+.02+.16*t*g.uniform(.6, 1.3); k += 1
    return master(o, -15.5, ms=80, out=.08)

# ---- The walking dam ---------------------------------------------------
# All layers here are cuts of recorded effects. Source times are in the raw
# reels, gain in dB relative to the strongest 40 ms of the filtered cut.
# The two sides of the lake are independent water, placed by the game.
def piece(out, at, reel, start, length, speed, db, lo=35, hi=15500, shape=()):
    if reel.startswith('world-'): file = reel+'.ogg'
    elif reel.startswith('field-'): file = reel+'.flac'
    else: file = 'dam-'+reel+'.flac'
    a = take('takes/'+file, start, start+length*speed, speed)
    a = unit(band(a, lo, hi), 40)
    if shape:
        x, y = zip(*shape)
        a *= np.interp(np.arange(len(a))/R, x, y)
    put(out, a, at, db)

# The first two columns give the material and the cut just before contact.
BLOCK = [('boulder', .091), ('mason', 1.412), ('sink', .332)]
STONE = [('world-burst1', .018), ('world-burst5', .035), ('world-burst4', .028)]
FAULT = [('fault', .117), ('fault', 1.649), ('fault', 3.279), ('fault', 5.223),
         ('fault', 6.159), ('crush', .377), ('crush', 3.661)]
MUD = [.348, 1.968, 3.652, 5.308]

def wrist(v, g):
    o = zero(.73)
    piece(o, 0, *FAULT[2*v], .19, .63, 0)
    piece(o, .007, *STONE[v], .42, .78, 1)
    piece(o, .06, 'slip', [1.09, 2.33, 3.29][v], .62, .9, -5, 95)
    # The load bottoms out a quarter second after the break (lurch).
    piece(o, .26, *BLOCK[v], .45, [.79, .87, .84][v], 3, 28, 2700)
    piece(o, .278, 'boulder', [.80, 1.61, 1.95][v], .43, .84, -2, 180)
    return master(o, -10, ms=80, out=.12)

def shoulder_tear(v, g):
    o = zero(.94)
    piece(o, .10, 'world-tear1', .155, .42, .58, 0, 120)
    piece(o, .13, 'slip', 2.94, .61, 1.13, -2, 52)
    piece(o, .32, 'world-grind3', .18, .22, .64, -4, 65)
    piece(o, .53, 'sink', 2.33, .4, .72, 4, 27, 1500)
    piece(o, .54, 'slap', .4, .35, .68, 1, 38, 3400)
    return master(o, -9.4, ms=80, out=.14)

def bars(v, g):
    # Centre, inner pair, outer pair. Slightly separate the two sockets
    # of each pair inside the same frame. The bowing metal stops at .69.
    o = zero(.25)
    piece(o, 0, 'plate', 1.91, .23, 1.18, 0, 70, 3800)
    for at, reel, start, speed, level in [
            (0, 'rivet', .852, .64, 1), (.032, 'bars', .247, .72, -1),
            (.043, 'plate', 3.776, .78, -1), (.070, 'rivet', 3.783, .59, 0),
            (.078, 'bars', 4.843, .54, 2)]:
        piece(o, at, reel, start, .13, speed, level, 140)
    piece(o, .086, 'plate', 2.50, .15, 1.2, 0, 48, 1600)
    return master(o, -9.0, ms=77, out=.04)

def floor_split(v, g):
    o = zero(1.42)
    # First the load, then the visible splits (wind .13), then plate
    # edges shudder as crush takes over at .71. Keep a little air at impact.
    piece(o, 0, *STONE[v], .34, .55, -2, 45, 1700)
    piece(o, .05, 'slip', [1.51, 2.23, .98][v], 1.32, .74, -2, 55, 2500,
          ((0, 0), (.32, .58), (.91, 1), (1.3, 0)))
    piece(o, .201, 'slip', [4.32, 3.45, 4.84][v], 1.16, 1.08, -3, 310, 7500,
          ((0, .35), (.28, 1), (.76, .85), (1.16, 0)))
    for i, t in enumerate([.19, .516, .77, .966, 1.113, 1.222, 1.297]):
        piece(o, t, *FAULT[(i+2*v)%7], min(.19, 1.38-t), g.uniform(.56, .78), i*.35-1, 220, 7900)
        piece(o, t+.013, 'slip', g.uniform(1.3, 4.12), min(.176, 1.38-t), .93, -3, 140, 4200)
        piece(o, t+.004, *STONE[(v+i)%3], min(.215, 1.38-t), g.uniform(.67, .99), -1, 53, 1250)
    return master(o, -10.2, ms=85, out=.07)

def hammer(v, g):
    o = zero(1.25)
    piece(o, 0, *BLOCK[(v+1)%3], .75, .74, 3, 29, 4800)
    piece(o, .005, 'crush', [.378, 3.66, .565][v], .38, .69, 0, 190)
    piece(o, .015, 'puddle', MUD[(v+1)%4], .69, .57, 1)
    piece(o, .087, 'pool', [.722, 9.22, .992][v], 1.06, .76, -1, 65)
    piece(o, .146, 'raft', [.53, 1.47, 2.35][v], 1.1, .85, -5, 220)
    piece(o, .093, 'world-foot1', .034, .86, .89, 1, 135)
    piece(o, .036, 'quarry', .569, .31, [.76, .8, .71][v], 1, 32, 225)
    return master(o, -8.3, ms=125, out=.49)

def strand(v, stage):
    # A bundle frays into fewer, tauter strands. Shorten the actual pull
    # and move the parting fibre closer to it. No second end recoiling.
    speed = [.77, 1.02, 1.31][stage]*[.98, 1.04, 1][v]
    length = [.172, .137, .106][stage]
    o = zero(length)
    put(o, band(foley('cord', [3.458, 4.319, 5.34][v], length, speed, 24), 450, 5900), 0, -3)
    put(o, foley('hemp', [1.709, 2.503, 3.143][v], length, speed, 20), 0, -1)
    piece(o, .011, 'field-fibre', [.267,.821,.272][v], length, speed*.73, -1, 310, 4600)
    piece(o, [.078, .052, .024][stage], 'field-fibre', [.249, .884, .687][v], .08, speed, [-7, -5, -3][stage], 340, 6300)
    return master(o, -10.8, peak=-2.8, ms=43, out=.03)

def fray(v, g): return strand(v, 0)
def fray_taut(v, g): return strand(v, 1)
def fray_last(v, g): return strand(v, 2)

def second_ring(v, g):
    # On the upward effort, ribs take the load and the wet belly comes
    # clear of the pool. At the top the weight hangs before the feet stamp.
    o = zero(.54)
    piece(o, 0, 'world-ribs'+str(v+1), [.042,.08,.032][v], .37, [.58,.66,.55][v], -2, 65, 2800)
    piece(o, .009, 'world-hide2', .19, .46, [.67,.78,.72][v], -3, 48, 1450)
    piece(o, .025, 'world-grunt5', .108, .46, [.69,.74,.65][v], 4, 52, 1700)
    piece(o, .068, 'world-drain'+str(v+1), [.13,.16,.23][v], .46, .70, -2, 220, 5400)
    piece(o, .202, 'world-joint', [.16,.19,.13][v], .27, .62, -2, 110, 3200)
    return master(o, -10.4, peak=-2.6, ms=120, out=.105)

def root_wash(v, g):
    # Water shearing into many trickles down the roots below the deck.
    # No body impact or foot transients.
    o = zero(.61)
    piece(o, 0, 'world-churn4', [.24,.85,1.38][v], .56, 1.16, 0, 420, 12500)
    piece(o, .034, 'raft', [1.62,2.58,3.7][v], .54, .97, -4, 230, 7200)
    piece(o, .081, 'world-drain'+str(v+1), [.21,.29,.42][v], .53, 1.16, -5, 750, 11500)
    o *= env(.61, (0,0), (.059,1), (.17,.93), (.46,.4), (.61,0))
    return master(o, -14, peak=-5, ms=110, out=.09)

def wet_slap(v, g):
    o = zero(.94)
    piece(o, 0, 'slap', [.401, 2.92, 5.638][v], .4, .62, 2)
    piece(o, .003, 'puddle', MUD[v], .64, .72, 0)
    piece(o, .049, 'puddle', MUD[v+1], .58, .53, -1)
    piece(o, .062, 'raft', [1.6, 2.86, 3.68][v], .88, .62, -5, 95)
    return master(o, -10.6, ms=66, out=.34)

def dam_fall(v, g):
    # The last shot. Iron peels back in .07 s, pressure follows the split.
    o = zero(.39)
    piece(o, 0, 'bars', 4.843, .24, .48, 0)
    piece(o, .008, 'plate', 2.85, .245, .78, 1, 125)
    piece(o, .042, 'rivet', 3.783, .2, .43, 1)
    piece(o, .052, 'pipe', .412, .31, .71, 3)
    piece(o, .068, 'sink', .334, .31, .81, 4, 28, 620)
    piece(o, .08, 'flume', .206, .27, .84, 2, 35, 1500)
    piece(o, .122, 'breakwater', 1.58, .26, .68, 1, 28, 165)
    return master(o, -7.3, ms=125, out=.12)

def head_jet(v, g):
    o = zero(2.7)
    # The bore opens, then the column loses its core before the spray dies.
    piece(o, .02, 'jet', .04, 2.62, .86, 0, 82, 6600,
          ((0, 0), (.116, 1), (.45, .98), (1.65, .68), (2.38, 0)))
    piece(o, .079, 'flume', .855, 2.62, .98, -2, 260, 13500,
          ((0, 1), (.6, .75), (1.72, .9), (2.61, 0)))
    piece(o, 1.46, 'jet', 5.08, 1.24, 1.39, -5, 520, 9600,
          ((0, 0), (.34, 1), (1.24, 0)))
    return master(o, -10.1, ms=130, out=.13)

def root_ride(v, g):
    o = zero(2.42)
    piece(o, .03, 'raft', .12, 2.39, 1.35, 1, 85, 10500,
          ((0, .17), (.32, 1), (.87, .92), (1.42, .62), (2.39, 0)))
    piece(o, .12, 'surf', 4.89, 2.22, .94, 0, 32, 315,
          ((0, 0), (.32, .92), (.7, 1), (1.56, .35), (2.22, 0)))
    piece(o, .17, 'world-tear3', .10, .68, .83, -7, 170, 5600)
    piece(o, 1.2, 'raft', 4.13, 1.22, 1.55, -6, 250)
    return master(o, -9.2, ms=180, out=.43)

def main_burst(v, g):
    o = zero(1.08)
    piece(o, 0, 'pipe', [.413, 4.304, .413][v], .55, [.92, .85, 1.17][v], 2)
    piece(o, .003, *FAULT[5-v], .2, [.83, .96, .62][v], -1)
    piece(o, .028, 'jet', [3.52, 4.7, 2.57][v], 1.04, [.96, .82, 1.27][v], -3, 145, 9600,
          ((0, .3), (.08, 1), (.25, .72), (.58, .48), (1.04, 0)))
    return master(o, -10.0, ms=76, out=.28)

def legs(v, g):
    o = zero(.78)
    piece(o, 0, 'world-ribs'+str(v+1), [.193, .2, .047][v], .57, .56, 0)
    piece(o, .027, *STONE[(v+2)%3], .56, .61, 1)
    piece(o, .09, 'slip', [2.52, 3.3, 1.06][v], .69, .73, -1, 43, 2400)
    piece(o, .21, 'world-tear'+str(v+1), [.152, .255, .43][v], .48, .58, -3, 110)
    piece(o, .15, 'slip', [1.4, 2.3, 3.42][v], .63, .49, 0, 30, 135)
    return master(o, -8.4, ms=160, out=.11)

def left_fall(v, g):
    o = zero(1.05)
    piece(o, 0, 'boulder', .091, .79, .65, 3, 28, 3000)
    piece(o, .008, 'world-burst4', .03, .88, .8, 1)
    piece(o, .047, 'pool', .496, .99, .73, 0)
    piece(o, .14, 'slip', 3.52, .89, .79, -4, 95)
    piece(o, .104, 'mason', 4.36, .68, .71, 1, 31, 1300)
    piece(o, .04, 'sink', .335, .85, .72, 2, 28, 118)
    piece(o, .238, 'quarry', 6.174, .52, .61, -1, 260)
    return master(o, -7.4, peak=-1.8, ms=178, out=.36)

def right_fall(v, g):
    o = zero(1.12)
    piece(o, 0, 'sink', .333, 1.1, .69, 4, 27, 5300)
    piece(o, .012, 'crush', .377, .53, .53, -1, 180)
    piece(o, .05, 'mason', 1.413, .87, .66, 2, 32, 1250)
    piece(o, .083, 'world-burst5', .034, .76, .57, 0)
    piece(o, .138, 'pool', 9.052, .96, .73, -1, 70)
    piece(o, .22, 'slip', 1.9, .9, .93, -3)
    piece(o, .163, 'sink', 2.332, .61, .73, 2, 31, 900)
    piece(o, .222, 'boulder', .797, .84, .8, -1, 125, 4600)
    piece(o, .083, 'slip', 2.1, .85, .61, 1, 30, 145)
    return master(o, -6.6, ms=205, out=.43)

# The sill at 1.62, two independent fronts at 2.7–3.3. A pocket for
# daylight at 3.9. The last water leaves the lip at 4.95.
def lake_left(v, g):
    o = zero(3.85)
    piece(o, 0, 'sill', .37, 3.84, .75, 0, 42, 7300)
    piece(o, .21, 'white', .36, 3.63, .89, 1, 75, 11500)
    return master(o*env(3.85, (0, 0), (.52, .38), (1.1, .9), (1.64, 1),
                  (2.21, .34), (2.6, .27), (3.27, .51), (3.85, 0)), -12.2, ms=200)

def lake_right(v, g):
    o = zero(3.85)
    piece(o, 0, 'surf', 4.78, 3.84, .86, 0, 38, 5400)
    piece(o, .35, 'sill', 4.05, 3.49, 1.08, -1, 270, 12500)
    piece(o, 1.1, 'jet', 3.2, 2.64, .91, -6, 150)
    return master(o*env(3.85, (0, 0), (.74, .4), (1.35, 1), (1.73, .96),
                  (2.19, .3), (2.59, .24), (3.22, .54), (3.85, 0)), -12.2, ms=200)

def lake_drop(v, g):
    o = zero(2.46)
    piece(o, 0, 'breakwater', 1.53, 2.45, .89, 2, 32, 9900)
    piece(o, .068, 'pool', .495, 2.39, 1.04, 0, 45, 2400)
    piece(o, .09, 'surf', 5.09, 1.88, .69, 0, 28, 160,
          ((0, 0), (.14, 1), (.56, .84), (1.88, 0)))
    piece(o, .19, 'white', 1.99, 2.27, 1.05, -3, 110, 8400)
    piece(o, .48, 'raft', 2.96, 1.9, .71, -6, 220)
    return master(o, -9.0, ms=230, out=1.07)

# growth, breech, gate, wheel, sluice, coil, launch, fluid, erupt, bind, solar and the
# dam's step and furnace warning are built by world_effects.py.
# ---- Planting, openings, moving iron and the flooded room --------------
# field-* keeps the timebase of the original sessions, as does dam-*.
HANDS = [.130, 2.546, 4.128]
FEET = [.440, .992, 2.362, 2.980, 4.334, 4.832]
FLAGS = [.179, 1.104, 1.663, 3.45, 3.85, 4.77]
STEMS = [.249, .884, 1.68, 2.016, 3.32, 3.616]

def thorn_tear(v, g):
    # A dry flex in the stem while the tip travels, even on short casts
    # where it reaches the ankle before a single slab can lift.
    o = zero(.213)
    put(o, foley('hemp', HEMP[v]-.042, .185, [.87,.82,.91][v]), .018)
    piece(o, .026, 'field-fibre', [.249,.886,.247][v], .139, .79, -4, 500, 7600)
    put(o, foley('oak', OAK[v], .056, .86), .095, -5)
    return master(o, -11.8, peak=-4.5, ms=61, out=.04)

def thorn_rip(v, g):
    # The stones rock once under the moving stem.
    o = zero(.081)
    put(o, foley('oak', OAK[v+2], .066, .69))
    piece(o, 0, 'field-pavers', FLAGS[v], .08, .76, -4)
    return master(o, -14, ms=49, out=.032)

def thorn_splint(v, g):
    # Each bite stretches and catches. No pitch sequence. The time
    # between bites comes from the path of the live root.
    o = zero(.084)
    piece(o, 0, 'world-cinch1', [.12,.27,.44,.13,.39,.51][v], .078, .8, 1, 415, 9900)
    piece(o, .004, 'field-fibre', [.247,.882,.39,.245,.886,.252][v], .079,
          [.81,.86,1.03,.89,1.1,.74][v], 2, 510, 8150)
    piece(o, .009, 'field-roots', STEMS[v], .074, .79, 0, 145, 4500)
    return master(o, -10.8, peak=-2.0, ms=38, out=.039)

def root_under_grille(o, v):
    piece(o, 0, 'field-trench', [1.51, 3.58, 4.27][v], .168, 1.31, -1, 100)
    piece(o, .004, 'field-roots', [1.657, 2.005, 3.578][v], .103, .9, 0, 240)
    piece(o, .059, 'field-shunt', [.352, 1.265, 3.191][v], .123, .9, -3, 180, 7100)

def locker(v, g):
    o = zero(.46)
    piece(o, 0, 'field-hatch', [1.264, 4.12, 1.264][v], .45, [.73, .91, .55][v], 1, 60, 8800)
    piece(o, .02, 'field-pavers', FLAGS[v+3], .32, .74, -2)
    piece(o, [.155, .121, .19][v], 'field-shunt', [.352, 1.26, 3.191][v], .25, .58, -4, 260)
    return master(o, -11.4, ms=85, out=.11)

def stir(v, g):
    o = zero(.48)
    piece(o, 0, 'field-pavers', FLAGS[v+3], .27, [.55, .69, .61][v], 2)
    piece(o, .023, 'field-trench', [1.03, 3.31, 4.18][v], .33, .77, -2, 72)
    piece(o, .087, *FAULT[v], .34, .72, 0, 90, 4900)
    piece(o, .114, 'field-litter', [.368, 1.234, 3.422][v], .36, .72, -5, 710)
    return master(o, -11.8, ms=80, out=.19)

def rattle(v, g):
    o = zero(.55)
    piece(o, 0, 'field-choke', [1.187, 2.37, 3.667][v], .43, [.76, .87, .69][v], 2)
    piece(o, .006, 'field-drive', [.374, 2.652, 4.916][v], .29, .55, 0, 35, 1950)
    piece(o, .061, 'field-bucket', [.76, 3.265, 4.45][v], .467, .95, -4, 135)
    piece(o, .117, 'field-choke', [4.367, 4.56, 4.78][v], .42, .87, -6, 530, 6700)
    return master(o, -10.5, ms=95, out=.16)

def pipe_flop(v, g):
    o = zero(.69)
    piece(o, 0, 'slap', [.4, 2.92, 5.638][v], .41, .82, 2, 48)
    piece(o, .002, 'field-strides', FEET[1+v*2], .46, .74, 1, 230)
    piece(o, .025, 'puddle', MUD[v], .53, .78, 0, 120, 5200)
    piece(o, .081, 'field-bucket', [1.33, 3.42, 4.56][v], .6, .9, -5, 350)
    return master(o, -10.9, ms=87, out=.25)

def span_tear(v, g):
    o = zero(1.68)
    piece(o, 0, 'world-hinge3', .2, .74, .8, 4)
    piece(o, 1.045, 'field-shunt', 1.24, .391, .66, 5)
    piece(o, 1.051, 'mason', 1.412, .46, .88, 3)
    # Chains go taut. Leave the floor at .18 to the game's original slam.
    piece(o, 0, 'field-chainstrain', .685, .48, 1.06, 1, 110)
    piece(o, 0, 'plate', 1.862, .34, .86, 2, 70, 4700)
    piece(o, .128, 'rivet', .851, .27, .58, 0)
    piece(o, .252, 'field-shunt', 1.253, .42, .63, -3, 210)
    piece(o, .357, 'field-litter', 1.233, 1.17, .52, -4, 240)
    piece(o, .565, 'quarry', 6.174, .86, .66, 0, 62)
    piece(o, .623, 'mason', 1.41, .82, .62, -2, 40, 2200)
    piece(o, .786, 'field-litter', 3.421, .89, .64, -6, 440)
    return master(o, -11.4, ms=129, out=.24)

def clutch(v, g):
    o = zero(1.61)
    piece(o, 0, 'field-pawl', .897, .29, 1.13, 3)
    piece(o, .006, 'field-shunt', .347, .23, .72, 0)
    piece(o, .107, 'field-chainstrain', 2.27, .35, 1.34, -3, 100, 4600)
    piece(o, .417, 'field-hatch', 1.264, .74, .53, 2, 36, 4100)
    piece(o, .422, 'world-slam1', .21, .98, .7, 3, 35, 2300)
    piece(o, .658, 'field-brake', 3.716, .65, .98, -1, 70)
    piece(o, 1.012, 'field-pawl', 4.845, .48, .58, -3)
    return master(o, -9.5, ms=103, out=.23)

def bucket_spill(v, g):
    # Cued at the foot of the falling water, just as it reaches the flume.
    o = zero(3.0)
    piece(o, 0, 'field-bucket', .739, 2.35, .87, 0, 95, 6300)
    piece(o, .104, 'raft', 1.45, 2.84, .77, -2, 72, 4800,
          ((0, .28), (.39, .83), (1.51, 1), (2.84, 0)))
    piece(o, .57, 'field-bucket', 3.23, 2.41, 1.06, -2, 220)
    return master(o, -13.0, ms=175, out=1.1)

def bearing(v, g):
    o = zero(1.35)
    piece(o, 0, 'field-drive', [.373, 2.651, 4.915][v], 1.31, [.77, .81, .74][v], 1)
    piece(o, .008, 'field-hatch', [4.118, 1.26, 4.12][v], .72, [.58, .47, .5][v], -2, 34, 1240)
    piece(o, .023, 'field-pawl', [.897, 4.474, 4.841][v], .303, .65, -4, 220, 6200)
    piece(o, .064, 'field-brake', [1.53, 3.584, 1.66][v], .86, .73, -4, 56, 2800)
    piece(o, .081, 'world-grind'+str(v+1), [.28, .32, .21][v], .79, .62, -5, 93, 2200)
    # Same ram hitting its stop on either side, under the loose fittings.
    piece(o, 0, 'field-shunt', [.35,1.26,3.19][v], .39, .58, 3, 50, 1800)
    piece(o, .017, 'sink', .334, .46, .93, 2, 38, 158)
    return master(o, -10.0, ms=149, out=.34)

def valve(v, g):
    o = zero(.83)
    piece(o, 0, 'field-drive', [1.012, 3.301, 5.551][v], .81, .94, 0, 110)
    piece(o, .047, 'field-choke', [4.37, 4.63, 4.79][v], .74, .76, 0, 275, 6900)
    piece(o, .012, 'field-pawl', [1.225, 4.485, 4.848][v], .21, .86, -5, 130)
    return master(o, -14, ms=137, out=.38)

def plunge(v, g):
    o = zero(1.48)
    piece(o, 0, 'field-belly', .447, 1.44, [.98, .8, 1.14][v], 2, 33, 3400)
    piece(o, .006, 'field-strides', FEET[v*2], .57, .61, 0, 95)
    piece(o, .026, 'pool', [.49, 9.208, .977][v], 1.38, .83, 1, 62)
    piece(o, .11, 'puddle', MUD[v], .98, .68, -1, 235)
    piece(o, .235, 'field-bucket', [1.27, 3.31, 4.25][v], 1.2, .96, -4, 160)
    return master(o, -9.5, ms=133, out=.68)

def shallow_step(v):
    o = zero(.54)
    piece(o, 0, 'field-strides', FEET[2*v+1], .46, [1.12, 1.07, 1.16][v], 0, 88, 7400)
    piece(o, .048, 'field-bucket', [1.32, 3.77, 4.47][v], .42, 1.18, -6, 348)
    piece(o, .167, 'world-ankle12', .28, .23, .97, -8, 270)
    return master(o, -13.7, ms=50, out=.21)

def ford(v, g):
    o = zero(.55)
    piece(o, 0, 'field-strides', FEET[v], .51, [.8, .82, .73, .92, .9, .75][v], 2, 58)
    piece(o, .004, 'field-palmstone', HANDS[v%3], .168, [.66, .6, .56, .71, .59, .64][v], -1, 35, 920)
    piece(o, .014, 'puddle', MUD[v%4], .52, [.66, .72, .86, .77, .98, .82][v], -3, 145)
    return master(o, -12.9, ms=64, out=.235)

def return_end(v, short):
    # Just the first flex of the rubber. The tall strap recoils low,
    # the shorter band higher, both below the little leaves.
    duration = .065 if short else .091
    rate = [1.3,1.21,1.26][v] if short else [.64,.68,.6][v]
    o = zero(duration)
    a = foley('twang', [.297,2.312,4.232][v], duration, rate)
    b = foley('elastic', [1.962,3.642,5.84][v], duration, 1.56 if short else .96)
    put(o, unit(band(a, 180, 1130), 32), 0)
    put(o, unit(band(b, 105, 2950), 28), .003, -2)
    return master(o, -11.5, peak=-4.7, ms=36, out=.033 if short else .05)

def twitch(v, g): return return_end(v, True)
def recoil(v, g): return return_end(v, False)

def clinker(v, g):
    # The brittle shell knocked loose from one piece of moving slag.
    o = zero(.102)
    piece(o, 0, 'field-pavers', FLAGS[v], .085, [1.66,1.38,1.8,1.23,1.57,1.49][v], 0, 330, 7600)
    piece(o, .007, *FAULT[v], .074, 1.27+.07*v, -4, 840, 7200)
    name, at = [('2',.112),('3',.258),('2',.33),('2',.525),('3',.519),('2',.32)][v]
    put(o, hit('E4-iron-grate-rattle-'+name, g, at, at+.091, 0, .91+.037*v, 560, 6200, .025), .002, -4)
    return master(o, -11.7, peak=-4.4, ms=38, out=.056)

def flare(v, g):
    # A tongue of sheet fire bursting through crust. The next lane
    # opens 51 ms later, so leave each crack short and its flame longer.
    o = zero(.212)
    name = 'world-flame' if v%2 == 0 else 'world-flame2'
    t = [.3,.08,.474,.53,.714,.74][v]
    piece(o, 0, name, t, .21, [1.03,.91,1.17,1.07,.94,1.23][v], 0, 140, 10500,
          [(0,.4),(.018,1),(.081,.91),(.208,0)])
    piece(o, .001, *FAULT[v], .043, 1.42, -11, 770, 7900)
    a = take('takes/teeth-spring-fire.flac', .042+.009*v, .19, .75+.039*v)
    put(o, unit(band(a, 65, 750)), 0, -6)
    return master(o, -12.2, peak=-4.5, ms=65, out=.086)

def ledge(v, g):
    # The first grip, claws slipping under load, then one last scrape
    # as the haunches push off. All three cracks still match the debris.
    o = zero(.95)
    a = foley('claws', [.153,2.774,4.828][v], .85, [.98,.87,.82][v])
    put(o, unit(band(a, 620, 8100), 54), 0, -1)
    for k in range(3):
        at = [.072,.38,.673][k]
        piece(o, at, *FAULT[(v+2*k)%7], .129, [.88,1.15,1.28][k], -3-k, 210, 7400)
        piece(o, at+.01, 'field-litter', [.355,1.227,3.41][(v+k)%3], .15, 1.06, -7-k, 740)
        t = [1.928,2.757,3.778,4.452,5.273,5.862][(v+2*k)%6]
        a = foley('scour', t, [.261,.24,.29][k], [.85,.78,.92][v])
        put(o, unit(band(a, 1210, 7650), 56), at-.026, [0,-3,1][k])
    return master(o, -10.6, peak=-3.8, ms=66, out=.047)

def chips(v, wet):
    # One handful. Three such groups come away from the edge.
    o = zero(.268)
    for k, at in enumerate([0,.037+.006*v,.089+.011*v]):
        if wet:
            piece(o, at, 'puddle', MUD[(v+k)%4], .16, 1.1+.23*k, -3*k, 280, 9800)
        else:
            piece(o, at, 'field-pavers', FLAGS[(v+2*k)%6], .14, 1.27+.29*k, -3*k, 245, 7400)
    piece(o, .024, 'field-litter', [.355,1.227,3.41][v], .19, 1.3, -12 if wet else -4, 870)
    return master(o, -12.2, peak=-4, ms=53, out=.11)

def chips_wet(v, g): return chips(v, True)
def chips_dry(v, g): return chips(v, False)

def gate_stop(v, g):
    o = zero(.49)
    piece(o, 0, 'field-shunt', 1.263, .43, .54, -1, 70, 3200)
    piece(o, .008, 'sink', .334, .46, .78, 1, 40, 230)
    piece(o, .059, 'field-pawl', .895, .27, .61, -6, 185, 3750)
    return master(o, -10.4, peak=-3.8, ms=108, out=.22)

VARIANTS = dict(twitch=3, clinker=6, recoil=3, flare=6, ledge=3, chips_wet=3, chips_dry=3, gate_stop=1,
    touchdown=3, unlatch=3, heal=3, fray=3, fray_taut=3, fray_last=3, second_ring=3, root_wash=3,
    spring_bone=3, spring_iron=3, passing=3, bearing=3, valve=3, plunge=3, ford=6, span_tear=1, locker=3, pipe_flop=3, bucket_spill=1,
    dam_fall=1, wrist=3, shoulder_tear=1, bars=1, floor_split=3, hammer=3, wet_slap=3,
    head_jet=1, root_ride=1, main_burst=3, legs=3, left_fall=1, right_fall=1, lake_left=1, lake_right=1, lake_drop=1,
    load_dry=3, load_fall=3, grip_iron=3, bow=3, strip=3, wade=3, basin=3, sputter=1, spit=3, jab=3, heave=3, plank=3, splinter=3, door=3, ladder=3, tile=3, bend=3, crumble=3, pad=3, rack=1, drop=3, palm=6, cough=3, lash=3, drag=3, grab=3, seed=3, snap=3, bolt=3, claw=3, rush=3, fan=3, trip=3, reach=3, crawl=3, meat=6, stagger=3, kill=3, iron=3, gun=3, last=3,
    blunt=6, burn=3, whip=3, dam_breath=3, 
    dash=1, surge=1, stir=3, slam_stone=3, haul_body=3, grit=3,
    scrabble=3, rattle=3, grate_over=3, splat=3, ribs=3, boil=3, shed=3, **{'break': 3})

def make(job):
    name, v = job
    rng = np.random.default_rng(sum(map(ord, name))*101+v*7919)
    a = globals()['_break' if name == 'break' else name](v, rng)
    assert np.isfinite(a).all() and np.abs(a).max() < .97, name
    save(name.replace('_', '-')+(str(v+1) if v else ''), a)

if __name__ == '__main__':
    want = [w.replace('-', '_') for w in sys.argv[1:]] or list(VARIANTS)
    from multiprocessing import Pool
    with Pool(24) as p: p.map(make, [(n, v) for n in want for v in range(VARIANTS[n])], 1)
