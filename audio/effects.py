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
def rush(v, g):
    # One growl from a big chest that pulls up into a tearing, sucking hiss,
    # then the foot goes down at 0.56 s of the 0.66 s tell. One voice, one
    # line upward: two separate barks read as a gun answering.
    L = .8; o = zero(L); sp = [1, .95, 1.06][v]
    t = np.arange(int(L*R))/R; sh = env(L, (0, .75), (.03, .95), (.36, .85), (.58, 1), (.64, 0), (L, 0))
    rough = .45+.55*np.abs(np.sin(np.pi*np.cumsum(np.interp(t, (0, .6), (31, 52)))/R))**.7
    put(o, glide(L, g, (0, 340), (.6, 1700), width=.6)*sh*rough, 0, 1)
    put(o, glide(L, g, (0, 900), (.6, 3500), width=.5)*sh*(.6+.4*rough), 0, 0)
    put(o, noise(L, g, 95, 260)*sh*rough, 0, -4)
    put(o, unit(take('takes/spit-gulp.ogg', speed=1.12*sp), 60), .30, -2)
    put(o, unit(take('takes/rush-plant.ogg', at=.17, speed=sp)[:int(.24*R)], 40), .55, -2)
    return master(o, -10.5)
def fan(v, g):
    # Spit coming up a long throat: thick glugs, each higher and closer than
    # the last, under a wet strained breath, thrown out at 0.83 s.
    L = 1.0; o = zero(L); sp = [1, .94, 1.05][v]
    t = np.arange(int(L*R))/R; sh = env(L, (0, .45), (.04, .7), (.6, .85), (.79, 1), (.83, 0), (L, 0))
    glug = take('takes/kill-rupture.ogg', speed=1)[:int(.15*R)]
    for i, s in enumerate([.0, .22, .40, .55, .67, .76]):
        k = (.62+.09*i)*sp; n = np.arange(0, len(glug)-1, k); a = np.interp(n, np.arange(len(glug)), glug)
        put(o, unit(band(a, 90, 1500, .4), 40)*np.linspace(1, .2, len(a)), s, -4+i*.9)
    gargle = .4+.6*np.abs(np.sin(np.pi*np.cumsum(np.interp(t, (0, .8), (17, 34)))/R))
    put(o, glide(L, g, (0, 240), (.8, 720), width=.6)*sh*gargle, 0, 1)
    put(o, glide(L, g, (0, 700), (.8, 2100), width=.55)*sh*gargle, 0, -1)
    put(o, crack(g, .12, 350, 3200, .022), .83, 9)
    put(o, grains(.16, g, (260, 60), 900, 4200, .004, shape=env(.16, (0, 1), (.16, 0))), .835, 0)
    return master(o, -11)
def trip(v, g):
    # A heavy wet cord dragged sideways over stone and hauled taut. Low,
    # continuous, no tick or ring in it: small metal belongs to the gun.
    L = .85; o = zero(L); sp = [1, 1.06, .94][v]
    sh = env(L, (0, .7), (.04, .9), (.5, 1), (.62, 1), (.66, 0), (L, 0))
    put(o, noise(L, g, 130, 620)*sh*(.7+.3*np.sin(2*np.pi*(9*sp)*np.arange(int(L*R))/R)), 0, 0)
    put(o, slip(.64, g, [(0, 34*sp), (.64, 120*sp)], 220, 1500, .007), 0, 1)
    put(o, slip(.64, g, [(0, 24*sp), (.64, 88*sp)], 380, 900, .013, .2)*env(.64, (0, .3), (.64, 1)), 0, 1)
    a = unit(band(take('takes/dam-vines-bind-3.ogg', at=.98, end=1.62, speed=sp), 120, 1900, .3), 80); put(o, a, 0, -4)
    # The slack goes out of it: one dull, wide thud of fibre.
    put(o, unit(thump(190, 92, .16, .035, .03)), .62, 3); put(o, noise(.12, g, 180, 1300)*env(.12, (0, 1), (.12, 0))**2, .62, 3)
    return master(band(o, 90, 2400, .35), -10.5)
def reach(v, g):
    # Claws on a wall overhead: two short digs for a hold, then one long dry
    # scrape as the arm comes away at 0.6 s. Stone dust, nothing wet.
    L = .82; o = zero(L); sp = [1, 1.07, .94][v]
    def rake(sec, a, b, r0, r1):
        s = slip(sec, g, [(0, r0), (sec, r1)], 1500*sp, 7000, .0035, .3)
        return s*.8+.55*glide(sec, g, (0, a*sp), (sec, b*sp), width=.35)
    for s, d in ((0, .085), (.13, .1)):
        put(o, crack(g, .05, 700, 5200, .005), s, 6)
        put(o, rake(d, 2600, 3300, 150, 190)*env(d, (0, .7), (.02, 1), (d, 0)), s+.006, 0)
    put(o, crack(g, .05, 600, 4800, .006), .265, 6)
    for k in range(3):   # three claws, not quite together
        put(o, rake(.36-.02*k, 1900+500*k, 4300+500*k, 105+22*k, 210+30*k)*env(.36-.02*k, (0, .6), (.05, .9), (.31, 1), (.36-.02*k, 0)), .27+.013*k, 0)
    put(o, noise(.4, g, 380, 1100)*env(.4, (0, .5), (.3, 1), (.4, 0)), .26, -6)
    put(o, crack(g, .06, 900, 6500, .006), .61, 5)
    return master(band(o, 330, 9500, .3), -11)
def crawl(v, g):
    L = .27; o = noise(L, g, 45, 210)*env(L, (0, 0), (.02, 1), (.16, .8), (L, 0))
    put(o, grains(L, g, 150, 250, 2100, .006, shape=env(L, (0, .2), (.03, 1), (.18, .7), (L, 0))), 0, -3)
    put(o, crack(g, .08, 160, 1500, .017), .03+.02*v, 5)
    return master(o, -13)

# ---- answers to a shot -------------------------------------------------
def meat(v, g):
    # The ordinary hit: ONE wet slap, over in 170 ms. No ring, no low end. It
    # waits 34 ms, about two frames, so it lands behind the gun's crack
    # instead of inside it, and holds for 90 ms so the ear can name it.
    o = zero(.24); sp = [1, .92, 1.09][v]; at = .034
    put(o, unit(take('takes/flesh.ogg', speed=sp), 15), at, 0)
    a = unit(take('takes/meat.ogg', lead=.15, speed=sp)[:int(.17*R)], 20)
    put(o, a*env(len(a)/R+.001, (0, 1), (.08, .8), (.17, 0))[:len(a)], at, 0)
    put(o, crack(g, .04, 700, 4200, .007), at, 4)
    sq = noise(.17, g, 900, 3400)*env(.17, (0, .4), (.012, 1), (.07, .55), (.17, 0))**1.4
    put(o, sq*(.6+.4*np.sin(2*np.pi*(31+5*v)*np.arange(len(sq))/R)), at, 0)
    return master(band(o, 210, 9000, .3), -8.2, ms=60)
def stagger(v, g):
    # One deep recoil, not several hits: the weight is thrown back under a
    # single wet crack, and a groan of loaded joint sags away behind it.
    L = .62; o = zero(L); sp = [1, .93, 1.07][v]
    put(o, unit(thump(128, 58, .3, .075, .035)), 0, 4)
    put(o, unit(take('takes/recoil-low.ogg', at=.145, speed=sp)[:int(.3*R)], 60), 0, 1)
    put(o, crack(g, .08, 350, 3600, .012), 0, 9)
    a = unit(take('takes/stagger-crack.ogg', at=.1, speed=.8*sp)[:int(.16*R)], 30); put(o, a*np.linspace(1, 0, len(a))**1.5, .004, -5)
    put(o, glide(.5, g, (0, 620), (.45, 150), width=.45)*env(.5, (0, 0), (.05, 1), (.2, .7), (.5, 0)), .07, 0)
    return master(o, -10.5, ms=60)
def kill(v, g):
    # The crunch is the shot; it opens into one long wet tear, and the pieces
    # come down with the body at 0.21 s. TOUCHDOWN in reckoning.blood is the
    # same 0.21.
    o = zero(1.25); sp = [1, .94, 1.06][v]
    a = take('takes/wall-tear.ogg', speed=sp); s = int(.545/sp*R)
    put(o, unit(a[s:], 60), 0, 4)
    put(o, crack(g, .1, 240, 2600, .016), 0, 8); put(o, crack(g, .05, 700, 7000, .007), .002, 4)
    put(o, unit(thump(150, 41, .2, .05, .045)), .0, 1)
    b = a[:s]; put(o, unit(b, 60)*np.linspace(1, .12, len(b))**1.2, .07, -1)
    put(o, unit(thump(88, 34, .5, .13, .03)), .21, 4); put(o, noise(.2, g, 60, 420)*env(.2, (0, 0), (.004, 1), (.2, 0))**1.5, .21, 1)
    put(o, grains(.95, g, (150, 14), 600, 4200, .006, shape=env(.95, (0, 1), (.4, .55), (.95, 0))), .21, -3)
    put(o, grains(.8, g, (44, 6), 250, 1500, .012, shape=env(.8, (0, 1), (.8, 0))), .23, -5)
    return master(o, -9, ms=80)
def iron(v, g):
    o = zero(.42); a = crack(g, .05, 1500, 11000, .003)
    put(o, unit(take('takes/pellets-iron-1.ogg', speed=[1, .93, 1.07][v]), 30), 0, 1)
    put(o, body(a, g, [(1130, .05, 1), (1777, .04, .8), (2917, .03, .7), (613, .04, .6)], .6), 0, 3)
    return master(o, -15, ms=30)
def growth(v, g):
    # Stems popping up one after another, each with a leaf shaken open behind
    # it, higher and quicker as they go. Dry, light, full of gaps.
    L = 1.0; o = zero(L); sp = [1, 1.07, .93][v]; tt = 0.0
    for i in range(8):
        f = (520+175*i)*sp; k = g.uniform(.8, 1)
        put(o, crack(g, .03, f, f*2.6, .0045)*k, tt, 6)
        n = .085; t = np.arange(int(n*R))/R
        leaf = noise(n, g, 2600+260*i, 9500)*env(n, (0, 0), (.012, 1), (n, 0))*(.35+.65*np.abs(np.sin(np.pi*(58+9*i)*t)))
        put(o, leaf*k, tt+.016, -3)
        tt += (.135-.0085*i)*g.uniform(.82, 1.18)
    put(o, unit(take('takes/sprout.ogg', at=.05, speed=1.45*sp)), .02, -9)
    return master(band(o, 420, 14000, .3), -13, ms=40, out=.05)
# ---- the gun -----------------------------------------------------------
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
def breech(v, g):
    # Timed to the reload: 0 ms the block seats, 160 ms the fore-end starts back,
    # 255 ms it stops dead. The last blow is the heaviest thing in the reload.
    o = zero(.5)
    put(o, body(crack(g, .07, 320, 5200, .006), g, [(311, .035, 1), (787, .025, .8), (1613, .015, .5)], .6), 0, 0)
    put(o, unit(take('takes/rack2.ogg', lead=.3, speed=[.8, .85, .76][v])[:int(.12*R)], 20), .0, -9)
    put(o, grains(.095, g, 420, 1200, 5000, .002), .16, -10)
    put(o, body(crack(g, .09, 260, 5200, .008), g, [(203, .045, 1), (467, .035, .9), (1213, .02, .6), (2371, .012, .4)], .6), .255, 6)
    put(o, unit(thump(140, 74, .13, .03)), .255, 3)
    put(o, unit(take('takes/breech-lock-1.ogg', at=.05, speed=[1, .95, 1.06][v])), .255-.07/[1, .95, 1.06][v], -7)
    return master(o, -11, ms=40)
def last(v, g):
    # Over the gun on the eighth shell: the action stays open and rattles.
    o = zero(.55)
    put(o, body(crack(g, .06, 600, 9000, .005), g, [(733, .06, 1), (1321, .05, .9), (2203, .04, .6)], .65), .03, 3)
    for i, s in enumerate([.11, .165, .235, .325]):
        put(o, body(crack(g, .04, 1500, 9000, .003), g, [(1430, .03, 1), (2570, .02, .8)], .6), s+g.uniform(-.006, .006), -4-2.5*i)
    put(o, unit(take('takes/last-shell-1.ogg', at=.03, speed=[1, 1.06, .95][v])), .0, -6)
    return master(o, -13, ms=40)

# ---- what hit you ------------------------------------------------------
def blunt(v, g):
    o = zero(.4); put(o, unit(thump(120, 44, .3, .07, .025))); put(o, noise(.12, g, 90, 700)*env(.12, (0, 1), (.12, 0))**2, 0, -2)
    put(o, crack(g, .05, 300, 2400, .01), 0, 3); return master(o, -10)
def burn(v, g):
    L = .6; o = noise(L, g, 1400, 9000)*env(L, (0, 0), (.004, 1), (.09, .5), (L, 0))
    put(o, grains(L, g, (260, 60), 1500, 7000, .003, shape=env(L, (0, 1), (L, .1))), 0, -3); put(o, unit(thump(160, 70, .15, .03)), 0, -2)
    return master(o, -13)
def whip(v, g):
    o = zero(.35); put(o, crack(g, .05, 1400, 12000, .004), .002, 6); put(o, glide(.16, g, (0, 2600), (.16, 420), width=.6)*env(.16, (0, 1), (.16, 0)), 0, -3)
    put(o, unit(take('takes/meat.ogg', lead=.15, speed=1.15)[:int(.2*R)], 20), .006, -4); return master(o, -12, ms=40)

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
def dam_step(v, g):
    L = 1.9; o = zero(L)
    put(o, unit(thump(74, 27, 1.1, .3, .05), 100), 0, 2); put(o, crack(g, .3, 70, 900, .05), 0, 10)
    put(o, unit(take('slam.ogg', lead=.2, speed=[.62, .58, .66][v]), 100), 0, -2)
    put(o, grains(1.3, g, (240, 14), 160, 2200, .009, shape=env(1.3, (0, 1), (1.3, 0))), .06, -7)
    put(o, unit(take('takes/dam-footfall-1.ogg', at=.11, speed=[1, .93, 1.08][v]), 100), 0, 0)
    return master(o, -8, ms=120, out=.2)
def dam_wind(v, g):
    # Load going into cable and plate: groans that climb, 1.25 s, cut dead.
    L = 1.3; o = zero(L); tt = 0
    while tt < 1.15:
        f = 24+62*(tt/1.15)**1.6
        put(o, crack(g, .07, 130, 1500+900*tt, .012)*(.35+.65*tt)*g.uniform(.6, 1), tt); tt += g.uniform(.7, 1.3)/f
    o = unit(body(o, g, [(61, .1, 1), (97, .09, 1), (163, .07, .9), (277, .05, .7), (461, .03, .5)], .75), 200)
    put(o, noise(L, g, 60, 240)*env(L, (0, .5), (.03, .6), (1.1, 1), (1.17, 0), (L, 0)), 0, -4)
    put(o, crack(g, .1, 200, 3000, .02), 0, 5)
    put(o, unit(take('takes/dam-final-windup-2.ogg', at=.05, end=1.27, speed=[1, .97, 1.03][v]), 200), 0, 1)
    return master(o, -9.5, ms=150)
def dam_fall(v, g):
    # Timed to the picture: 0 the hide splits, 0.96 one side lands, 1.78 the
    # other, water all the way, and it swells into the daylight at 2.4 s.
    L = 2.75; o = zero(L)
    for i, s in enumerate([0, .13, .24, .42, .6, 1.2, 1.42]): put(o, crack(g, .4, 150, 6000, .03+.009*i), s, 5+i*.3)
    put(o, glide(2.4, g, (0, 900), (1.2, 330), (2.4, 120), width=.9)*env(2.4, (0, .1), (.4, 1), (1.6, .8), (2.4, 0)), .1, -1)
    for s, d in ((.96, 4), (1.78, 7)): put(o, unit(thump(62, 24, .95, .4, .06), 120), s, d); put(o, crack(g, .6, 60, 900, .1), s, 11)
    put(o, grains(1.8, g, (60, 30), 90, 1500, .02, shape=env(1.8, (0, .3), (.8, 1), (1.8, .6))), .8, -1)
    put(o, noise(2.2, g, 70, 1500)*env(2.2, (0, 0), (1.3, .7), (2.0, 1), (2.2, 0)), .5, -4)
    put(o, noise(2.2, g, 30, 90)*env(2.2, (0, 0), (.5, .7), (2.0, 1), (2.2, 0)), .5, -1)
    put(o, unit(take('takes/dam-collapse-2.ogg', at=.02, end=2.75), 200), 0, 2)
    return master(o, -8.5, ms=300, out=.3)
def bind(v, g):
    # Runners along stone, tightening, ending in one hard cinch at 1.05 s.
    L = 1.8; o = zero(L); sh = env(L, (0, .6), (.06, 1), (.9, .9), (1.05, 0), (L, 0))
    put(o, grains(L, g, (60, 420), 350, 3200, .005, shape=sh), 0, 0); put(o, glide(L, g, (0, 160), (1.0, 620), width=.7)*sh, 0, -3)
    put(o, unit(take('vine.ogg', lead=.2), 100)[:int(1.05*R)], 0, -3)
    put(o, crack(g, .15, 200, 5000, .022), 1.05, 9); put(o, unit(thump(110, 45, .4, .1)), 1.05, 3)
    put(o, unit(take('takes/dam-vines-bind-3.ogg', at=.0, end=1.25), 100), 0, 0)
    return master(o, -10.5, ms=100, out=.1)
def solar(v, g):
    # Opposite shape: a hush, one bright bloom of air upward, then falling seed.
    L = 1.9; o = zero(L)
    put(o, glide(L, g, (0, 900), (.33, 5200), (L, 2600), width=.9)*env(L, (0, .02), (.3, .5), (.335, 1), (.6, .5), (L, 0)), 0, 0)
    put(o, noise(1.2, g, 90, 520)*env(1.2, (0, 1), (.2, .5), (1.2, 0)), .335, -1); put(o, unit(thump(130, 58, .3, .08)), .335, 0)
    put(o, unit(take('sun.ogg', lead=.2), 100), .2, -5)
    put(o, grains(1.3, g, (120, 18), 2600, 9500, .002, shape=env(1.3, (0, .8), (1.3, 0))), .5, -9)
    put(o, unit(take('takes/giant-sunflower-1.ogg', at=.06), 100), .02, -3)
    put(o, unit(band(take('takes/giant-sunflower-3.ogg', at=.1, end=1.4), 40, 400), 100), .1, -12)
    return master(o, -11, ms=100, out=.2)

# ---- the weight of the world -------------------------------------------
def gate(v, g):
    # door_lift runs 0 to 1 in 0.73 s: growth tears, ratchet climbs, the stop.
    L = 1.6; o = zero(L); put(o, body(crack(g, .2, 120, 2600, .03), g, [(83, .12, 1), (149, .1, .9), (263, .07, .7)], .7), 0, 7)
    for i in range(6): put(o, body(crack(g, .06, 400, 4200, .006), g, [(331, .03, 1), (691, .02, .8), (1093, .02, .5)], .6), .09+.105*i+g.uniform(-.008, .008), -3)
    sh = env(L, (0, 0), (.06, 1), (.68, .8), (.73, 0), (L, 0)); put(o, grains(L, g, 220, 180, 1500, .008, shape=sh), 0, -4); put(o, noise(L, g, 50, 170)*sh, 0, -3)
    put(o, unit(take('takes/vine-portcullis-1.ogg', at=.25, end=.98), 100), .0, 0); put(o, unit(take('takes/dam-vines-bind-1.ogg', at=.38, end=1.1), 100), .0, -4)
    put(o, unit(take('slam.ogg', lead=.2, speed=.85), 100), .715, 4); return master(o, -10, ms=120, out=.1)
def wheel(v, g):
    # One lurch: a tooth lets go, the rim falls into the next, timber complains.
    L = 1.9; o = zero(L); put(o, crack(g, .15, 180, 3200, .02), 0, 6)
    put(o, glide(.5, g, (0, 260), (.42, 110), width=.8)*env(.5, (0, .2), (.38, 1), (.5, 0)), .03, -2)
    put(o, unit(thump(70, 29, .9, .22, .05), 100), .42+.03*v, 4); put(o, body(crack(g, .3, 80, 1300, .05), g, [(57, .16, 1), (91, .14, 1), (157, .1, .7)], .7), .42+.03*v, 8)
    put(o, unit(take('haul.ogg', at=.2+.5*v, end=1.4+.5*v, speed=.8), 100)*1.0, .5, -5)
    put(o, unit(take('takes/waterwheel-2.ogg', at=.2+.6*v, end=1.9+.6*v), 100), .05, -1); put(o, unit(take('takes/channel-1.ogg', at=1.0+2*v, end=2.6+2*v), 100), .3, -9)
    return master(o, -9.5, ms=120, out=.25)
def sluice(v, g):
    L = 2.2; o = zero(L); put(o, body(crack(g, .15, 150, 2000, .02), g, [(127, .08, 1), (229, .06, .8)], .6), 0, 5)
    e = env(L, (0, 0), (.05, .1), (.32, 1), (1.2, .7), (L, 0)); put(o, glide(L, g, (0, 260), (.35, 900), (L, 420), width=1.1)*e, 0, 0); put(o, noise(L, g, 40, 150)*e, 0, 1)
    put(o, unit(take('takes/sluice-break-2.ogg', at=.03, end=2.2), 100), 0, 2)
    return master(o, -10.5, ms=150, out=.3)
def coil(v, g):
    L = .45; o = zero(L); sh = env(L, (0, .3), (.05, .8), (.36, 1), (L, 0)); put(o, glide(L, g, (0, 240), (.4, 640), width=.5)*sh); put(o, grains(L, g, (60, 260), 500, 2400, .004, shape=sh), 0, -4)
    put(o, noise(L, g, 60, 160)*sh, 0, -4); return master(o, -14)
def launch(v, g):
    L = 1.0; o = zero(L); put(o, crack(g, .1, 200, 5000, .016), 0, 6); put(o, unit(thump(190, 52, .35, .08, .04)), 0, 1)
    put(o, glide(L, g, (0, 1500), (.12, 1900), (L, 330), width=.9)*env(L, (0, 1), (.1, .8), (.45, .28), (L, 0)), 0, -1)
    put(o, unit(take('takes/dash.ogg', lead=.35, speed=[.85, .9, .8][v])), 0, -4)
    put(o, unit(take('takes/pressure-vent-1.ogg', at=.05, speed=[1, .94, 1.05][v]), 60), 0, -5)
    return master(o, -9.5, out=.15)
def dash(v, g):
    # The old whoosh without its 120 ms of run-up, and a scuff to start it.
    a = unit(take('takes/dash.ogg', lead=.35), 60)[:int(.62*R)]; o = zero(.62); put(o, a*env(len(a)/R, (0, 1), (.3, .8), (len(a)/R, 0)))
    put(o, crack(g, .06, 500, 5000, .012), 0, 2); return master(o, -11.5, out=.15)
def surge(v, g):
    L = 1.6; e = env(L, (0, .3), (.03, .7), (.5, 1), (1.0, .5), (L, 0)); o = noise(L, g, 38, 150)*e; put(o, glide(L, g, (0, 180), (.55, 760), (L, 210), width=.9)*e, 0, 0)
    put(o, crack(g, .3, 80, 1500, .045), 0, 9); put(o, grains(L, g, 70, 200, 1700, .012, shape=e), 0, -6)
    put(o, unit(take('takes/sluice-break-1.ogg', at=.0, end=1.6), 100), 0, 0); put(o, unit(take('takes/thick-wave-2.ogg', at=.1), 100), 0, -3)
    return master(o, -9.5, ms=120, out=.25)
def erupt(v, g):
    # Pressure under slabs, slabs go, and what comes up is green.
    L = 3.2; o = zero(L); put(o, noise(1.0, g, 32, 110)*env(1.0, (0, .2), (.8, 1), (1.0, .4)), 0, 0)
    for i, s in enumerate([.0, .3, .52, .7, .84]): put(o, crack(g, .2, 120, 3500, .02), s, 1+i*1.2)
    put(o, unit(thump(80, 28, 1.1, .3, .06), 100), .9, 5); put(o, crack(g, .5, 90, 2500, .07), .9, 10)
    put(o, grains(2.2, g, (300, 24), 350, 6000, .005, shape=env(2.2, (0, 1), (2.2, 0))), .92, -3)
    put(o, glide(2.2, g, (0, 500), (.4, 2100), (2.2, 900), width=1.0)*env(2.2, (0, 1), (.3, .8), (2.2, 0)), .92, -4)
    for i in range(3): put(o, unit(take('takes/sprout.ogg', lead=.2, speed=.6+.17*i), 60), 1.15+.4*i, -5)
    put(o, unit(take('takes/channel-meadow-2.ogg', at=.35, end=2.6), 200), .92, -2)
    return master(o, -9, ms=150, out=.4)
def fluid(v, g):
    L = 1.7; t = np.arange(int(L*R))/R; w = np.sin(np.pi*np.clip(t/L, 0, 1))**.5
    o = noise(L, g, 60, 330)*w*(.7+.3*np.sin(2*np.pi*(2.3+.4*v)*t+v)); put(o, grains(L, g, 40, 240, 1100, .018, shape=w), 0, -2); put(o, noise(L, g, 700, 2600)*w, 0, -15)
    a = unit(take('takes/channel-2.ogg', at=.6+2.5*v, end=2.3+2.5*v), 300)[:len(w)]; put(o, a*w[:len(a)], 0, 2)
    return master(o, -15, ms=300, out=.2)

VARIANTS = dict(rush=3, fan=3, trip=3, reach=3, crawl=3, meat=3, stagger=3, kill=3, iron=3, growth=3, gun=3, breech=3, last=3,
    blunt=3, burn=3, whip=3, dam_breath=3, dam_step=3, dam_wind=3, dam_fall=1, bind=1, solar=1, gate=1, wheel=3, sluice=1,
    coil=1, launch=3, dash=1, surge=1, erupt=1, fluid=3)

def make(job):
    name, v = job
    rng = np.random.default_rng(sum(map(ord, name))*101+v*7919)
    a = globals()[name](v, rng)
    assert np.isfinite(a).all() and np.abs(a).max() < .97, name
    save(name.replace('_', '-')+(str(v+1) if v else ''), a)

if __name__ == '__main__':
    want = [w.replace('-', '_') for w in sys.argv[1:]] or list(VARIANTS)
    from multiprocessing import Pool
    with Pool(24) as p: p.map(make, [(n, v) for n in want for v in range(VARIANTS[n])], 1)
