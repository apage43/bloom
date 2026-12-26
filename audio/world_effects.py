#!/usr/bin/env python3
"""Build the sounds of the ground, the machines, the water and the dam.

    python3 audio/world_effects.py              # everything
    python3 audio/world_effects.py gate land    # only these
    python3 audio/world_effects.py --cut DIR    # recut takes/world-*.ogg from the graded WAVs in DIR/<batch>/review

Tools come from effects.py. CUTS says which recording every take is, and
which seconds of it were graded fit to use; times in the recipes are seconds in
that recording. Times inside a recipe are seconds from the cue, and
world_sound.blood, passage.blood and breach_fall.blood hold the same moments for
the picture. Nothing here sweeps, rings or bubbles, and nothing is louder in the
middle than at the event that causes it.
"""
import os, sys
import numpy as np
from effects import PAWLS, VENTS, foley, piece, clutch, shallow_step, HERE, R, zero, put, unit, env, noise, crack, grains, slip, thump, band, master, save, drive, load, take as whole

# name: (batch, recording, from, to). Batch 2 and 3 are the two graded sets.
CUTS = {
 'grate1': (2, 'C1-boot-grating-1', .15, .70), 'grate2': (2, 'C1-boot-grating-2', .20, .75), 'grate5': (2, 'C1-boot-grating-5', .32, .90),
 'gear3': (2, 'C1-boot-grating-3', .02, .78), 'gear4': (2, 'C1-boot-grating-4', .14, .77),
 'film3': (3, 'C3-single-tacky-film-step-3', .03, .22), 'film4': (3, 'C3-single-tacky-film-step-4', .12, .52), 'film5': (3, 'C3-single-tacky-film-step-5', .13, .34),
 'filmb': (2, 'C3-boot-thick-film-4', .14, .77), 'filmc': (2, 'C3-boot-thick-film-1', .14, .64),
 'ankle1': (3, 'C2-single-ankle-water-step-1', 0, .85), 'ankle3': (3, 'C2-single-ankle-water-step-3', .30, 1.05), 'ankle4': (3, 'C2-single-ankle-water-step-4', 0, .85),
 'ankle13': (2, 'C2-boot-ankle-water-13', .10, .61), 'ankle12': (2, 'C2-boot-ankle-water-12', .14, .61),
 'iland1': (2, 'C4-geared-landing-grating-1', .14, .96), 'iland2': (2, 'C4-geared-landing-grating-2', .15, .95), 'iland3': (2, 'C4-geared-landing-grating-3', .17, .96),
 'sland1': (2, 'C4-geared-landing-stone-1', .18, .85), 'sland2': (2, 'C4-geared-landing-stone-2', .26, .75), 'sland3': (2, 'C4-geared-landing-stone-3', .14, .90),
 'brush1': (2, 'C5-shins-through-leaves-1', .08, .85), 'brush2': (2, 'C5-shins-through-leaves-2', .18, .70), 'brush3': (2, 'C5-shins-through-leaves-3', .2, .75),
 'chain1': (3, 'D1-chain-guide-haul-1', .30, 1.62), 'chain2': (3, 'D1-chain-guide-haul-2', .15, 1.46), 'chaina': (2, 'D1-chain-haul-1', .26, 1.22), 'chainb': (2, 'D1-chain-haul-2', .25, 1.43),
 'slam1': (2, 'D2-deck-slams-stops-1', .18, 1.1), 'slam2': (2, 'D2-deck-slams-stops-2', .07, .9), 'slam3': (2, 'D2-deck-slams-stops-3', .22, 1.0),
 'hinge1': (2, 'D2-deck-hinge-1', .27, 1.40), 'hinge3': (2, 'D2-deck-hinge-3', .05, 1.6), 'cable1': (2, 'D2-deck-cable-strain-1', .02, 1.22), 'cable3': (2, 'D2-deck-cable-strain-3', 0, 1.55),
 'latch1': (2, 'D3-latch-kicked-free-1', .2, .62), 'latch3': (2, 'D3-latch-kicked-free-3', .16, .55), 'latch2': (2, 'D3-latch-kicked-free-2', .18, .72),
 'ratch': (2, 'D3-spring-plate-1', .2, .76), 'spring': (2, 'D3-spring-plate-3', .05, .92), 'plate2': (3, 'D3-spring-plate-seating-2', .14, .57), 'plate3': (3, 'D3-spring-plate-seating-3', .08, .69),
 'churn': (2, 'D4-basin-churn-2', .10, 3.55), 'churn1': (3, 'D4-basin-churn-bed-1', 2.45, 5.30), 'churn2': (3, 'D4-basin-churn-bed-2', .10, 5.45), 'churn4': (3, 'D4-basin-churn-bed-4', 1.48, 3.95),
 'jet': (2, 'D4-water-jet-3', 2.40, 5.80), 'jet3': (3, 'D4-water-jet-bed-3', 1.25, 3.94),
 'paddle1': (2, 'D4-iron-paddle-water-1', .14, .57), 'paddle2': (2, 'D4-iron-paddle-water-2', .05, 1.2), 'paddle3': (2, 'D4-iron-paddle-water-3', .37, .75),
 'gust': (3, 'D5-wind-pressure-1', .15, 3.9),
 'foot1': (3, 'D6-shallow-basin-weight-1', .30, 1.9), 'foot2': (3, 'D6-shallow-basin-weight-2', .76, 2.6), 'foota': (2, 'D6-flooded-basin-footfall-1', .33, 1.59),
 'ribs1': (2, 'D7-rib-chain-cracks-1', .2, 1.2), 'ribs2': (2, 'D7-rib-chain-cracks-2', .26, 1.5), 'ribs3': (2, 'D7-rib-chain-cracks-3', .40, 1.1),
 'slabs2': (2, 'D7-slabs-tumble-water-2', .6, 3.0), 'slabs3': (2, 'D7-slabs-tumble-water-3', .30, 1.74),
 'tear1': (2, 'D7-wet-cables-tear-1', .32, 1.3), 'tear2': (2, 'D7-wet-cables-tear-2', .22, 1.3), 'tear3': (2, 'D7-wet-cables-tear-3', .3, 1.3), 'rope3': (3, 'D7-soaked-rope-tear-3', .4, 1.75),
 'flame': (3, 'D8-sheet-flame-1', .1, 2.1), 'flame2': (3, 'D8-sheet-flame-2', .54, 2.28),
 'husk1': (2, 'D9-flower-head-split-1', .34, .75), 'husk2': (2, 'D9-flower-head-split-2', .18, .7), 'husk3': (2, 'D9-flower-head-split-3', .2, .8),
 'rain2': (2, 'D9-seed-rain-2', .32, 2.2), 'rain3': (2, 'D9-seed-rain-3', .04, 2.45), 'cinch1': (3, 'D9-live-vine-cinch-1', .12, 1.0), 'cinch2': (3, 'D9-live-vine-cinch-2', .28, .56),
 'roots1': (2, 'B1-roots-break-paving-1', .25, .95), 'roots2': (2, 'B1-roots-break-paving-2', .26, .6), 'roots3': (2, 'B1-roots-break-paving-3', .13, 1.05),
 'leaf1': (2, 'B2-leaves-brushing-out-1', .3, .7), 'leaf2': (2, 'B2-leaves-brushing-out-2', .12, .95), 'leaf3': (2, 'B2-leaves-brushing-out-3', .22, .86),
 'petal1': (2, 'B2-petals-unfolding-1', .2, .6), 'petal2': (2, 'B2-petals-unfolding-2', 0, 1.11), 'petal3': (2, 'B2-petals-unfolding-3', .02, 1.15),
 'stems1': (2, 'B2-stems-splitting-1', .05, .95), 'stems2': (2, 'B2-stems-splitting-2', .26, 1.0), 'stems3': (2, 'B2-stems-splitting-3', .32, 1.1),
 'pluck1': (2, 'B4-flower-stem-snap-1', .22, .55), 'pluck2': (2, 'B4-flower-stem-snap-2', .14, .5), 'pluck3': (2, 'B4-flower-stem-snap-3', .22, .56),
 'seeds1': (2, 'B4-seeds-metal-chamber-1', .27, .86), 'seeds2': (2, 'B4-seeds-metal-chamber-2', .18, .8), 'seeds3': (2, 'B4-seeds-metal-chamber-3', .36, .61),
 'stop1': (2, 'B5-steel-stop-spring-1', .2, .65), 'stop3': (2, 'B5-steel-stop-spring-3', .13, .5), 'bolt3': (2, 'B5-steel-block-slide-3', .06, .6), 'bolt2': (2, 'B5-steel-block-slide-2', .22, .89),
 'burst1': (2, 'E3-masonry-burst-1', .15, 1.2), 'burst4': (2, 'E3-masonry-burst-4', .28, 1.5), 'burst5': (2, 'E3-masonry-burst-5', .02, 1.1),
 'grind1': (2, 'E3-slab-grind-crack-1', .1, .87), 'grind2': (2, 'E3-slab-grind-crack-2', .05, .75), 'grind3': (2, 'E3-slab-grind-crack-3', .05, .71),
 'drop1': (2, 'E4-grate-drop-stone-1', .2, .7), 'drop3': (2, 'E4-grate-drop-stone-3', .1, .8), 'rattle3': (2, 'E4-iron-grate-rattle-3', .24, .8), 'rattle2': (2, 'E4-iron-grate-rattle-2', .1, 1.0),
 'heave1': (3, 'E8-water-heave-1', .18, .79), 'heave2': (3, 'E8-water-heave-2', .21, 1.11), 'heave5': (2, 'E8-thick-water-heave-5', .26, 1.07),
 'drain3': (2, 'E8-water-sheet-drain-3', .22, 1.65), 'drain1': (2, 'E8-water-sheet-drain-1', .22, 1.47), 'drain2': (2, 'E8-water-sheet-drain-2', .11, 1.53),
 'spike1': (3, 'B3-thorn-penetration-1', .19, .53), 'spike2': (3, 'B3-thorn-penetration-2', .05, .34), 'spike4': (3, 'B3-thorn-penetration-4', .17, .52),
 'rib3': (2, 'E2-single-rib-crack-3', .01, .3), 'joint': (3, 'A4-loaded-joint-cracks-1', .16, .85), 'belt': (3, 'A7-damp-belt-tension-1', .30, 1.28),
 'hide2': (2, 'A7-hide-stretch-2', .02, 1.07), 'grunt5': (2, 'E1-closed-mouth-grunt-5', 0, .8), 'cough2': (2, 'A6-wet-cough-2', 0, .9),
 'squeak2': (2, 'E7-taut-tendon-squeak-2', 0, .9), 'settle': (2, 'B3-loaded-wood-settle-1', .1, 1.0),
}
def cut(name, at=None, end=None, speed=1.0, ms=20, lo=30, hi=18000):
    a, b = CUTS[name][2:]; at = a if at is None else at; end = b if end is None else end
    assert at >= a-1e-6 and end <= b+1e-6, (name, at, end)
    x = whole(f'takes/world-{name}.ogg', at-a, end-a, speed)
    if lo > 30 or hi < 18000: x = band(x, lo, hi, .3)
    return unit(x, ms)
def own(name, at=0.0, end=None, speed=1.0, ms=20): return unit(whole(f'takes/{name}.ogg', at, end, speed), ms)
def fade(a, *pts): return a*np.interp(np.arange(len(a))/R, *zip(*pts))
def iron(g, sec, lo, hi=6500, decay=.0045):
    # A dead plate: a burst of edges and a short thud. No modes, so no note.
    o = zero(sec); put(o, crack(g, sec, lo, hi, decay)); put(o, crack(g, sec, lo*.45, lo*2.2, decay*1.8), 0, 1); return unit(o, 15)
def knock(g, lo, hi, sec=.06, decay=.012):
    n = int(sec*R); return unit(band(g.standard_normal(n), lo, hi)*np.exp(-np.arange(n)/R/decay), 20)
def drops(g, sec, n, lo=1400, hi=5200, db=0, step=-1.0, first=0.0):
    # Water falling off something, a drop at a time, slower and quieter.
    o = zero(sec); t = first
    for i in range(n):
        put(o, crack(g, .02, lo*g.uniform(.8, 1.3), hi*g.uniform(.7, 1.2), .0016+.0012*g.random()), t, db+step*i+g.uniform(-3, 0)); t += g.uniform(.5, 1.5)*(sec-first)/(n+1)
    return o

# ---- under the boots ---------------------------------------------------
def step(v, g):
    # Stone. The heel, then the ball of the foot, duller and never at the same
    # distance. Grit is bright under one of the six, a buckle under another.
    L = .36; o = zero(L); src, at = [('step-stone-1', 0), ('step-stone-2', .02), ('step-stone-3', .02), ('step-stone-1', 0), ('step-stone-2', .02), ('step-stone-3', .02)][v]
    sp = [1.0, .92, 1.04, .87, 1.0, .82][v]; top = [2600, 2100, 7500, 1800, 3000, 2300][v]
    put(o, fade(band(own(src, at, at+.17, sp), 40, top, .5), (0, 1), (.05, .75), (.15, 0)), 0, 0)
    ball = [.062, .083, .055, .09, .068, .076][v]
    put(o, fade(band(own(['step-stone-3', 'step-stone-1', 'step-stone-2', 'step-stone-2', 'step-stone-3', 'step-stone-1'][v], [.02, 0, .02, .02, .02, 0][v], .13, sp*.94), 90, 1900, .5), (0, 1), (.03, .6), (.1, 0)), ball, [-5, -8, -6, -4, -9, -6][v])
    put(o, knock(g, 75, 340, .07, .014), 0, [-3, -2, -5, -1, -4, -2][v])
    put(o, unit(grains(.12, g, (380, 80), 1500 if v == 2 else 600, 6500 if v == 2 else 2400, .002, shape=env(.12, (0, 1), (.12, 0))), 30), .01, -17 if v == 2 else -20)
    if v == 4: put(o, cut('gear3', .06, .2, 1.0, lo=500, hi=4200), .15, -20)
    return master(band(o, 58, 9000, .3), -13.5, ms=40, out=.08)
def scuff(v, g):
    # The sole twists under a turning body before it holds: grit dragged round,
    # then it bites.
    L = .3; o = zero(L); d = [.115, .09, .14][v]
    put(o, unit(grains(d, g, (260, 620), 380, 3000, .003, shape=env(d, (0, .5), (d*.6, 1), (d, .1))), 40), 0, 0)
    put(o, slip(d, g, [(0, 90), (d, 50)], 240, 1500, .008)*env(d, (0, .6), (d*.5, 1), (d, .2)), 0, -2)
    put(o, fade(band(own(f'step-stone-{v+1}', .02 if v else 0, .13, .9), 70, 1800, .4), (0, 1), (.1, 0)), d-.012, -2)
    return master(band(o, 80, 5200, .35), -14.5, ms=50, out=.07)
def grate(v, g):
    # 0 the pad of the boot, .025 the bars take it. The span itself is another
    # cue, when a new one is stepped on. One of the six is bright.
    L = .36; o = zero(L); sp = [1, .93, .97, .86, 1.04, .9][v]; top = [2600, 2100, 7000, 1900, 3200, 2300][v]
    n, a, b = [('grate1', .185, .44), ('grate2', .225, .50), ('grate5', .355, .53), ('grate2', .225, .46), ('grate1', .185, .42), ('grate5', .355, .53)][v]
    put(o, fade(cut(n, a, b, sp, lo=65, hi=top), (0, 1), (.09, .7), (.24, 0)), 0, 0)
    put(o, fade(cut(['gear4', 'gear4', 'gear3', 'gear3', 'gear4', 'gear3'][v], *[(.17, .27), (.28, .37), (.06, .16), (.22, .32), (.17, .25), (.06, .14)][v], speed=[.8, .95, .85, .8, .9, .95][v], lo=200, hi=top*1.2), (0, 1), (.03, .55), (.09, 0)), [.022, .028, .019, .03, .024, .026][v], [-6, -10, -5, -12, -8, -9][v])
    put(o, knock(g, 80, 400, .06, .012), 0, [-4, -3, -7, -2, -5, -3][v])
    if v == 2: put(o, knock(g, 900, 4200, .03, .004), .002, -13)
    return master(band(o, 60, 7000, .35), -13.5, ms=40, out=.1)
def flex(v, g):
    # A panel nobody was standing on takes a body: it goes down on its beam,
    # low, and comes up once. Shorter than a stride.
    L = .4; o = zero(L); sp = [.62, .55, .68][v]
    put(o, fade(cut('grate5', .53, .74, sp, lo=48, hi=820), (0, .5), (.02, 1), (.12, .4), (.3, 0)), .03, 0)
    put(o, fade(cut('grate2', .225, .42, .6*sp/.62, lo=50, hi=620), (0, 1), (.1, .4), (.24, 0)), .012, -2)
    put(o, fade(cut('settle', [.14, .4, .24][v], [.3, .56, .4][v], .7, lo=120, hi=1500), (0, .4), (.05, 1), (.2, 0)), .11, -9)
    return master(band(o, 46, 1500, .35), -13.5, ms=60, out=.1)
def plate(v, g):
    # A sheet of iron on beams: one dull closed thud and a seat, no bars.
    L = .3; o = zero(L); sp = [1, .94, 1.07][v]
    put(o, fade(cut('grate2', .225, .43, .9*sp, lo=60, hi=1300), (0, 1), (.08, .6), (.2, 0)), 0, 0)
    put(o, fade(cut('plate3', .265, .45, sp, lo=55, hi=2600), (0, 1), (.05, .6), (.16, 0)), .004, -4); put(o, knock(g, 380, 2600, .04, .007), 0, -5)
    put(o, fade(cut('plate2', .2, .34, 1.1*sp, lo=300, hi=4200), (0, .7), (.03, .5), (.12, 0)), [.056, .07, .063][v], -13)
    return master(band(o, 58, 5200, .35), -13.5, ms=40, out=.08)
def film(v, g):
    # 0 the toe cuts the film, .06 small drops, .16 the sole lets go of it.
    L = .4; o = zero(L); sp = [1, .94, 1.07][v]
    put(o, fade(cut('film4', .165, .5, sp, lo=70), (0, 1), (.1, .6), (.3, 0)), .008, -5)
    put(o, fade(cut('film5', .165, .34, sp), (0, 1), (.08, .7), (.17, 0)), 0, 0)
    put(o, fade(cut('film3', .055, .22, .95*sp, lo=300), (0, .8), (.05, .7), (.16, 0)), [.15, .165, .142][v], -7)
    if v == 1: put(o, fade(cut('filmb', .25, .42, 1.1, lo=250), (0, 1), (.15, 0)), .0, -7)
    if v == 2: put(o, fade(cut('filmc', .2, .33, 1.0, lo=250), (0, 1), (.12, 0)), .0, -7)
    put(o, drops(g, .16, 4, 1800, 6000, 0), .05, -16)
    return master(o, -14, ms=40, out=.1)
def ankle(v, g):
    if v >= 3: return shallow_step(v-3)
    # 0 slap, .08 water pushed aside, .19 the foot pulls free.
    L = .62; o = zero(L); sp = [1, .95, 1.06][v]
    n, a, b = [('ankle4', .08, .62), ('ankle3', .345, .92), ('ankle1', .035, .6)][v]
    put(o, fade(cut(n, a, b, sp, lo=75), (0, 1), (.2, .8), (.55, 0)), 0, 0)
    put(o, fade(cut(['drain3', 'ankle13', 'drain3'][v], *[(.62, .9), (.2, .45), (.4, .66)][v], speed=1.1*sp, lo=250, hi=7000), (0, .3), (.04, 1), (.2, 0)), .075, -7)
    put(o, fade(cut('ankle12', .28, .5, 1.15*sp, lo=260, hi=6000), (0, .2), (.03, 1), (.18, 0)), .19, -8)
    put(o, drops(g, .3, 5, 1500, 5200), .27, -15)
    return master(o, -13, ms=50, out=.15)
def drip(v, g):
    # A soaked sole on dry ground: the ordinary step sounds under this.
    L = .3; o = zero(L); put(o, fade(cut('film3', .055, .2, [1.1, .98, 1.2][v], lo=500), (0, 1), (.04, .5), (.12, 0)), 0, 0)
    put(o, fade(cut('ankle1', .45, .75, [1.1, 1.25, 1][v], lo=700), (0, 0), (.02, 1), (.2, 0)), .05, -7); put(o, drops(g, .22, 4, 1600, 5600), .06, -5)
    return master(o, -17, ms=40, out=.08)
def brush(v, g):
    # Shins through a plant: leaves drag, one stalk bends, the leaves let go.
    L = .46; o = zero(L); n, a, b = [('brush1', .17, .55), ('brush2', .2, .62), ('brush3', .24, .66)][v]
    put(o, fade(cut(n, a, b, [1, .95, 1.05][v], 50, lo=260), (0, .6), (.06, 1), (.24, .5), (.4, 0)), 0, 0)
    put(o, fade(cut(['stems1', 'stems2', 'stems3'][v], *[(.25, .34), (.36, .43), (.44, .5)][v], speed=1.1, lo=500), (0, 1), (.06, 0)), .072+.01*v, -9)
    put(o, fade(cut('leaf2', .33, .55, 1.2, 40, lo=500), (0, .2), (.03, 1), (.18, 0)), .185+.012*v, -8)
    return master(o, -17, ms=60, out=.1)
def push(v, g):
    # 0 the sole loads, .07 it scuffs away, .15 the sling settles.
    L = .26; o = zero(L); put(o, fade(own(f'step-stone-{v+1}', .02 if v else 0, .1, .9), (0, .7), (.03, .6), (.08, 0)), 0, -4)
    put(o, unit(grains(.07, g, (300, 900), 700, 5200, .0024, shape=env(.07, (0, .3), (.045, 1), (.07, 0))), 30), .03, 0); put(o, knock(g, 120, 900, .05, .01), .068, 0)
    put(o, cut('gear3', .22, .32, [1, 1.1, .92][v], lo=600, hi=5200), .15, -13)
    return master(o, -16, ms=40, out=.06)
def push_iron(v, g):
    # The bars give up what they were holding.
    L = .32; o = zero(L); sp = [1, 1.06, .94][v]
    put(o, fade(cut('grate2', .225, .36, 1.15*sp, lo=90), (0, .8), (.1, 0)), 0, -4); put(o, fade(cut('gear4', .17, .32, sp, lo=220, hi=5200), (0, 1), (.12, 0)), .062, 0)
    put(o, fade(cut('grate5', .53, .74, .8*sp, lo=70, hi=1700), (0, .4), (.02, 1), (.2, 0)), .09, -5)
    return master(o, -16, ms=40, out=.08)
def land(v, g):
    # 0 both soles, .055 knees and gear, .12 the gun settles.
    L = .58; o = zero(L); n, a, b = [('sland1', .215, .7), ('sland3', .215, .75), ('sland2', .31, .72)][v]
    put(o, fade(cut(n, a, b, [1, 1, 1.05][v], lo=45), (0, 1), (.2, .7), (.48, 0)), 0, 0); put(o, knock(g, 300, 3200, .05, .008), 0, -5)
    put(o, fade(cut('hide2', .22, .42, 1.2, lo=200, hi=3400), (0, 1), (.16, 0)), .052, -10); put(o, cut('stop3', .15, .33, 1.05, lo=250, hi=5000), .118+.01*v, -12)
    put(o, unit(grains(.3, g, (260, 30), 900, 5200, .0025, shape=env(.3, (0, 1), (.3, 0))), 50), .03, -15)
    return master(o, -12, ms=60, out=.15)
def land_iron(v, g):
    # The same body on a span: the grate rings down for a fifth of a second.
    L = .78; o = zero(L); n, a, b = [('iland2', .228, .8), ('iland3', .24, .9), ('iland1', .225, .85)][v]
    put(o, fade(cut(n, a, b, 1.0, lo=48), (0, 1), (.2, .8), (.62, 0)), 0, 0); put(o, fade(cut('grate2', .225, .5, .85, lo=55, hi=2200), (0, 1), (.25, 0)), 0, -3 if v < 2 else 1)
    put(o, fade(cut('rattle3', .26, .62, [.8, .74, .86][v], lo=180, hi=3600), (0, .4), (.05, 1), (.4, 0)), .16, -13)
    return master(band(o, 45, 7500, .3), -12, ms=60, out=.2)
def land_wet(v, g):
    # A sheet of water thrown clear, then what it threw comes back down.
    L = .95; o = zero(L); sp = [1, .94, 1.06][v]
    put(o, fade(cut('sland2', .31, .6, .95*sp, lo=45, hi=2400), (0, 1), (.25, 0)), 0, -1); put(o, fade(cut('ankle3', .33, 1.0, .85*sp, 40), (0, 1), (.3, .8), (.75, 0)), 0, 0)
    put(o, fade(cut('drain3', .6, 1.4, 1.05*sp, 50, lo=160), (0, .1), (.05, 1), (.3, .6), (.75, 0)), .055, -2); put(o, drops(g, .5, 9, 1300, 5200), .32, -12)
    return master(o, -12, ms=80, out=.25)

# ---- the gun's seat, and what a flower gives --------------------------
def breech(v, g, soft=False):
    # The bolt seats immediately. One compact catch follows the block.
    # Everything is shut off by the hand holding it: nothing is left ringing.
    # Soft is the same block over shells still in it: the hand guides the bolt
    # the rest of the way, and it only touches.
    L = .4; o = zero(L); sp = [1, .96, 1.04][v]
    put(o, fade(cut('stop1', .235, .4, 1.12*sp, lo=110, hi=5200), (0, 1), (.03, .7), (.07, .1), (.1, 0)), 0, 2); put(o, iron(g, .05, 520, 5200, .005), 0, 0); put(o, knock(g, 150, 620, .05, .011), 0, 1)
    put(o, foley('pawl', PAWLS[v], .116, 1.37), .034, 2 if soft else 4)
    return master(o[:int(.163*R)], -10.4 if soft else -9.4, ms=43, out=.019)
def breech_soft(v, g): return breech(v, g, True)
def pluck(v, g):
    # 0 the stem breaks, .05 the husk opens, .12 the seeds go into the gun.
    L = .42; o = zero(L); n, a, b = [('pluck1', .305, .44), ('pluck3', .285, .5), ('pluck2', .225, .4)][v]
    put(o, fade(cut(n, a, b, [1, .95, .92][v], 15, lo=300), (0, 1), (.04, .6), (.12, 0)), 0, 2); put(o, knock(g, 260, 1500, .035, .006), 0, -3)
    put(o, fade(cut(['husk2', 'husk3', 'husk1'][v], *[(.27, .39), (.36, .48), (.43, .54)][v], speed=1.1, lo=400), (0, 1), (.03, .6), (.1, 0)), .048, -4)
    s, a, b = [('seeds1', .28, .66), ('seeds1', .5, .72), ('seeds2', .2, .5)][v]
    put(o, fade(cut(s, a, b, .86, lo=500, hi=9000), (0, 1), (.12, .7), (.3, 0)), .118, -5 if v < 2 else -8); put(o, iron(g, .03, 700, 5000, .003), .122, -9)
    return master(band(o, 200, 10500, .3), -14.5, ms=40, out=.08)
def sprout(v, g):
    # A dry pod lets go: two seams and the seed it throws. No water in it.
    L = .5; o = zero(L); n, a, b = [('husk3', .295, .62), ('husk2', .21, .5), ('husk1', .42, .7)][v]
    put(o, fade(cut(n, a, b, [1, .95, 1][v], lo=260), (0, 1), (.12, .8), (.28, 0)), 0, 0); put(o, crack(g, .03, 420, 3600, .004), 0, -1)
    put(o, fade(cut(['stems2', 'stems1', 'stems3'][v], *[(.37, .53), (.38, .55), (.55, .7)][v], speed=1.05, lo=350), (0, 1), (.14, 0)), [.09, .115, .075][v], -4)
    put(o, fade(cut('rain3', .17, .5, 1.15, 40, lo=1200), (0, 1), (.28, 0)), .14, -9)
    return master(o, -14, ms=40, out=.12)

# ---- growth: a small one is a stem and two leaves, a big one is a bed --
def flicks(name, n, gap=.05):
    # Where single leaves let go in a recording: its n sharpest rises above
    # 1 kHz, in seconds of that recording.
    a, b = CUTS[name][2:]; x = band(cut(name), 1000, 12000, .3); w = 144; e = np.sqrt(np.mean(x[:len(x)//w*w].reshape(-1, w)**2, 1))
    r = e[3:]-e[:-3]; got = []
    for i in np.argsort(-r):
        t = i*w/R+.004
        if t < b-a-.09 and all(abs(t-u) > gap for u in got): got.append(t)
        if len(got) == n: break
    return sorted(a+t for t in got)
def bloom(v, g, big):
    # The first stem is already up: dry fibre, nothing under 300 Hz and nothing
    # wet. .0 to .34 stems part at uneven intervals, and from .2 on leaves and
    # then petals flick open one at a time, further and further apart.
    L = 1.75 if big else .74; o = zero(L); sp = [1, 1.07, .94][v]
    st = [('stems3', [(.38, .5), (.54, .62), (.67, .78), (.93, 1.05)]), ('stems1', [(.24, .33), (.38, .45), (.46, .52), (.53, .64)]), ('stems2', [(.29, .36), (.37, .43), (.49, .58), (.78, .9)])][v]
    at = [(0, .071, .178, .29), (0, .108, .162, .271), (0, .058, .205, .335)][v]
    for i in range(4 if big else 2):
        a, b = st[1][i]; put(o, fade(cut(st[0], a, b, sp*(1.05 if big else 1.2), 12, lo=320), (0, 1), (b-a, .1)), at[i], [0, -3, -1, -5][i])
        put(o, crack(g, .015, 900, 5200, .0022), at[i], -8)
    src = [('leaf2', 'petal2', 'leaf3'), ('leaf3', 'petal3', 'leaf2'), ('leaf2', 'petal3', 'leaf3')][v]; pool = [(n, t) for n in src for t in flicks(n, 6)]
    order = g.permutation(len(pool)); t = .20+.03*v; n = 13 if big else 4
    for i in range(n):
        name, a = pool[order[i % len(pool)]]; k = i/n; long = .085 if name[0] == 'l' else .11
        put(o, fade(cut(name, max(CUTS[name][2], a-.004), min(CUTS[name][3], a+long), sp*g.uniform(.88, 1.14), 14, lo=420), (0, 1), (.03, .55), (long, 0)), t, 0-12*k-(4 if g.random() < .35 else 0)+g.uniform(-1.5, 1))
        t += g.uniform(.035, .10)*(1+1.5*k)
    lf = [('leaf2', .26, .8), ('leaf3', .45, .84), ('leaf2', .14, .6)][v]
    put(o, fade(cut(*lf, .95*sp, 60, lo=420), (0, .2), (.08, 1), (.35, .4), (.5, 0)), .24, -11 if big else -14)
    if big: put(o, fade(cut('leaf3', .3, .84, .56, 80, lo=420, hi=7000), (0, .2), (.15, 1), (.5, .5), (.95, 0)), .62, -15)
    return master(band(o, 260, 13000, .3), -14.5 if big else -16, ms=50, out=.12)
def growth(v, g): return bloom(v, g, True)
def growth_small(v, g): return bloom(v, g, False)
def topple(v, g):
    # A plant whose floor went away lands beside you, in its own leaves.
    L = .5; o = zero(L); put(o, fade(cut(['leaf3', 'leaf2', 'brush1'][v], *[(.6, .84), (.33, .6), (.42, .7)][v], speed=.95, ms=40, lo=180), (0, 1), (.24, 0)), 0, 0)
    put(o, knock(g, 90, 700, .09, .02), 0, -2); put(o, fade(cut('stems2', .29, .36, 1.1, lo=400), (0, 1), (.07, 0)), .04, -7); put(o, fade(cut('petal2', .24, .5, 1), (0, .3), (.05, 1), (.24, 0)), .14, -11)
    return master(o, -15, ms=50, out=.12)

# ---- machines ----------------------------------------------------------
def ding(v, g):
    # 0 the shot lands on an iron target, .05 its spindle, .13 the detent.
    L = .5; o = zero(L); sp = [1, .95, 1.05][v]
    put(o, fade(cut('drop1', .222, .5, 1.1*sp, 15, lo=260, hi=7000), (0, 1), (.05, .5), (.2, .08), (.26, 0)), 0, 0); put(o, iron(g, .05, 900, 8000, .004), 0, 0)
    put(o, fade(cut('rattle3', .43, .6, 1.2*sp, lo=400), (0, 1), (.13, 0)), .05, -9); put(o, fade(cut('latch3', .18, .36, 1.05*sp, lo=180), (0, 1), (.1, .4), (.17, 0)), .13, -3)
    return master(band(o, 150, 8000, .3), -12.5, ms=40, out=.1)
def lift(g, L, haul, seat):
    # One gate: the lock drops, the bars run up the rail quicker and quicker,
    # and the bottom rail hits the lintel at .73 s. What comes after is dust.
    o = zero(L); put(o, fade(cut('latch2', .228, .5, .85, lo=55), (0, 1), (.28, 0)), 0, 0); put(o, cut('latch1', .23, .45, .8, lo=160, hi=6500), .0, -2)
    piece(o, .724, 'field-shunt', 1.244, .42, .67, 6)
    haul(o); put(o, fade(cut('slam3', .235, .95, .92, 40), (0, 1), (.2, .7), (.7, 0)), .725, 5); put(o, fade(cut('slam1', .21, .7, .85, 40, hi=1500), (0, 1), (.5, 0)), .73, 1)
    put(o, fade(cut('rattle3', .26, .72, .7, lo=130, hi=3200), (0, 1), (.6, 0)), .80, -9); seat(o)
    put(o, unit(grains(.6, g, (200, 20), 700, 4200, .003, shape=env(.6, (0, .3), (.12, 1), (.6, 0))), 60), .95, -17)
    return master(o, -10.5, ms=100, out=.25)
def rail(o, g, speeds, db):
    for s, (n, a, b), d in zip((.2, .33, .44, .53, .6, .665), [('grind2', .19, .35), ('bolt2', .25, .42), ('grind2', .36, .5), ('grind1', .36, .5), ('bolt2', .36, .5), ('grind3', .23, .36)], (-8, -7, -6, -5, -4, -3)): put(o, fade(cut(n, a, b, speeds*g.uniform(.92, 1.08), lo=120, hi=5200), (0, 1), (.12, 0)), s+g.uniform(-.008, .008), d+db)
def gate(v, g):
    # The grille the roses hold: they tear off it from .12 s on.
    def haul(o):
        rail(o, g, .9, 0); put(o, fade(cut('cinch1', .2, .82, 1.0, lo=200), (0, .7), (.3, 1), (.55, .7), (.62, 0)), .11, -4)
        for t, n, a, b in ((.13, 'tear1', .5, .66), (.36, 'tear3', .73, .9), (.55, 'stems3', .55, .75)): put(o, fade(cut(n, a, b, .95, lo=220), (0, 1), (.15, 0)), t, -4)
    def seat(o): put(o, fade(cut('leaf2', .3, .9, .85, 60, lo=300), (0, 1), (.6, 0)), .76, -12)
    return lift(g, 1.75, haul, seat)
def grille(v, g):
    # The bare ones hang on a chain: the pawl lifts, links run over a wheel,
    # stop with the gate and hang slack.
    def haul(o):
        put(o, cut('ratch', .24, .5, 1.0, lo=300), .06, -7); rail(o, g, 1.0, -2)
        put(o, fade(cut('chain1', .40, .98, 1.0, lo=140, hi=7500), (0, .3), (.15, .8), (.5, 1), (.58, 0)), .13, -3); put(o, fade(cut('chainb', .5, .85, 1.1, lo=140, hi=6500), (0, .4), (.25, 1), (.31, 0)), .40, -4)
    def seat(o): put(o, fade(cut('chain2', 1.12, 1.44, .85, lo=250, hi=6000), (0, 1), (.36, 0)), .86, -10); put(o, fade(cut('chain1', 1.34, 1.6, .8, lo=250), (0, 1), (.3, 0)), 1.16, -17)
    return lift(g, 1.75, haul, seat)
def slab_run(v, g):
    # The pump's slab. 0 pressure coughs, .18 the piston takes it, .40 the
    # hinge grinds, .75 the cables; it stops at 1.36 and that is another cue.
    L = 1.5; o = zero(L); put(o, fade(cut('cough2', .2, .7, .62, hi=2600), (0, 1), (.2, .7), (.6, 0)), 0, -4); put(o, fade(cut('jet3', 1.4, 2.4, .9, 80, lo=300, hi=6500), (0, 1), (.12, .5), (.6, 0)), 0, -3)
    put(o, knock(g, 60, 420, .14, .03), 0, -2); put(o, fade(cut('bolt3', .09, .5, .7, lo=45, hi=2600), (0, 1), (.5, 0)), .18, 1)
    for t, n, a, b, d in ((.40, 'hinge1', .3, .62, 0), (.56, 'grind1', .3, .75, -2), (.78, 'hinge1', .98, 1.3, -1), (.90, 'grind2', .18, .6, -2), (1.12, 'grind3', .22, .5, -1)): put(o, fade(cut(n, a, b, .82, lo=70, hi=5500), (0, .8), (.05, 1), (.35, .4), (.55, 0)), t, d)
    put(o, fade(cut('cable1', .06, .8, 1.05, lo=80, hi=5000), (0, .7), (.3, 1), (.65, 0)), .74, -2); put(o, fade(cut('drain3', .3, 1.5, 1, 80, lo=200), (0, 0), (.15, 1), (.9, .4), (1.2, 0)), .1, -10)
    return master(o, -11.5, ms=100, out=.12)
def slab_stop(v, g):
    # Onto its stops, .2 the rail answers.
    L = 1.5; o = zero(L); put(o, fade(cut('slam2', .09, .85, .82, 50), (0, 1), (.3, .6), (.9, 0)), 0, 2); put(o, fade(cut('slam3', .24, .95, .9, 40), (0, 1), (.75, 0)), .012, 0)
    put(o, fade(cut('rattle2', .24, .95, .72, lo=120, hi=3800), (0, 1), (.4, .5), (.95, 0)), .2, -8); put(o, fade(cut('hinge3', .5, 1.45, .8, lo=90), (0, .6), (.3, .8), (1.0, 0)), .34, -13)
    put(o, unit(grains(.8, g, (170, 14), 500, 3600, .004, shape=env(.8, (0, 1), (.8, 0))), 60), .06, -13)
    return master(o, -9, ms=80, out=.4)
def wheel(v, g):
    # One bucket going by the jamb: its lip slaps, it pours, the axle turns on.
    L = 1.1; o = zero(L); n, a, b = [('paddle2', .215, .95), ('paddle1', .172, .56), ('paddle3', .403, .74)][v]
    put(o, fade(cut(n, a, b, [.85, .8, .78][v], 40, lo=80, hi=5200), (0, 1), (.3, .6), (.85, 0)), 0, 0); put(o, fade(cut('drain3', [.3, .62, .45][v], 1.35, .9, 80, lo=180, hi=6500), (0, 0), (.08, 1), (.3, .5), (.8, 0)), .05, -5)
    put(o, fade(cut(['settle', 'hinge1', 'settle'][v], *[(.4, .75), (.42, .75), (.12, .4)][v], speed=.62, lo=90, hi=2600), (0, .4), (.1, 1), (.5, 0)), .3+.05*v, -11)
    piece(o, 0, 'field-shunt', 1.244, .28, [.94,.84,1.05][v], 3)
    put(o, cut('stop3', .136, .39, .68), .012)
    return master(o, -11, ms=80, out=.25)
def sluice(v, g):
    # 0 the board is knocked out, .1 its seal tears, .26 the head of water hits
    # masonry, and from .5 it is only spray and what runs off.
    L = 2.5; o = zero(L); put(o, fade(cut('latch2', .21, .6, .75, lo=50), (0, 1), (.4, 0)), 0, 2); put(o, fade(cut('burst1', .165, .5, .9, lo=120), (0, 1), (.25, 0)), 0, -5)
    put(o, fade(cut('rope3', .86, 1.2, .8, lo=160), (0, .7), (.1, 1), (.3, 0)), .1, -2); put(o, fade(cut('heave1', .2, .78, .8), (0, .4), (.06, 1), (.65, 0)), .235, 2)
    put(o, fade(cut('burst4', .3, 1.0, .85, 40, hi=2400), (0, 1), (.25, .5), (.7, 0)), .26, 1); put(o, fade(cut('foota', .355, 1.4, .9), (0, 1), (.9, 0)), .26, 0)
    put(o, fade(cut('jet', 2.5, 4.9, 1.05, 150), (0, .2), (.06, 1), (.5, .7), (2.1, 0)), .25, -1); put(o, fade(cut('churn1', 2.5, 4.7, 1, 150, lo=80), (0, 0), (.2, 1), (1.0, .6), (2.0, 0)), .4, -4)
    return master(o, -10.5, ms=120, out=.4)
def coil(v, g):
    # A body on the vent's plate. 0 it takes the boots, .03 to .11 it goes down
    # on its spring, .12 it is home and the latch lets go. Low and iron.
    L = .36; o = zero(L); put(o, fade(cut('plate3', .265, .55, .92, lo=48, hi=3000), (0, 1), (.1, .7), (.28, 0)), 0, 2); put(o, knock(g, 90, 700, .07, .014), 0, 1)
    put(o, fade(cut('spring', .33, .52, .95, lo=220, hi=4800), (0, .5), (.05, 1), (.12, .4), (.18, 0)), .028, -2); put(o, slip(.09, g, [(0, 60), (.09, 170)], 160, 1500, .006), .03, -5)
    put(o, fade(cut('latch1', .235, .42, .86, lo=130, hi=4600), (0, 1), (.18, 0)), .12, 1); put(o, knock(g, 70, 380, .07, .016), .12, 0)
    return master(o, -11, ms=50, out=.08)
def launch(v, g):
    # .045, so that the plate is heard going down first: it is thrown up
    # against its stop and what was under it gets out.
    # It is loudest and brightest in the next 20 ms; after that every band
    # dies in turn from the top down, so it only ever gets duller. The body
    # leaves it: this stays at the grate.
    L = 1.15; o = zero(L); sp = [1, .94, 1.05][v]; t = np.arange(int(L*R))/R
    put(o, fade(cut('plate2', .2, .5, 1.05*sp, lo=120, hi=3800), (0, 1), (.05, .5), (.2, 0)), 0, -1); put(o, unit(thump(120, 44, .3, .07, .03)), .006, 3); put(o, knock(g, 110, 900, .06, .012), .006, 1)
    for lo, hi, tau, db in ((55, 190, .40, 1), (190, 520, .31, 1), (520, 1300, .20, 1), (1300, 3000, .11, -1), (3000, 6500, .05, -4)):
        rough = 1+.35*np.interp(t, np.arange(0, L+.03, .023), g.uniform(-1, 1, len(np.arange(0, L+.03, .023))))
        put(o, noise(L, g, lo, hi)*np.exp(-t/(tau*sp))*rough*np.minimum(1, t/.004), .012, db)
    put(o, fade(own('pressure-vent-1', .05, .6, .8*sp, 60), (0, 1), (.12, .5), (.5, 0)), .012, -8)
    put(o, fade(cut('rattle3', .26, .62, .8*sp, lo=150, hi=2600), (0, .3), (.04, 1), (.4, 0)), .16, -12)
    return np.concatenate([zero(.045), master(band(o, 40, 7500, .3), -9.5, out=.2)])
def drain(v, g):
    # A floor of water going down a grate: it rattles once, the current pulls,
    # and as the level falls it goes over from weight to trickle to drops.
    L = 2.6; o = zero(L); put(o, fade(cut('rattle2', .24, .8, .85, lo=160, hi=5000), (0, 1), (.5, 0)), .02, -6)
    put(o, fade(cut('churn4', 1.5, 3.9, 1.1, 150, lo=70, hi=5200), (0, .2), (.15, 1), (.9, .7), (1.7, .1), (2.1, 0)), .08, 0); put(o, fade(cut('heave2', .22, 1.05, .8, lo=60, hi=2200), (0, .3), (.2, 1), (1.0, 0)), .12, -3)
    put(o, fade(cut('drain3', .24, 1.6, .9, 80, lo=200), (0, 0), (.3, 1), (1.5, 0)), .75, -4); put(o, fade(cut('drain2', .3, 1.5, .9, 80, lo=500), (0, 0), (.4, 1), (1.3, 0)), 1.2, -10); put(o, drops(g, .8, 9), 1.75, -13)
    return master(o, -12, ms=150, out=.4)
def seal(v, g):
    # A plug of growth let go of a pipe: a knock, one tear, and the water
    # behind it comes out all at once and runs down. It starts at its loudest.
    L = 2.1; o = zero(L); put(o, fade(cut('burst5', .085, .7, .9, 40, hi=3000), (0, 1), (.5, 0)), 0, 2); put(o, fade(cut('tear1', .49, .75, .85, lo=140), (0, 1), (.28, 0)), 0, 2); put(o, crack(g, .05, 260, 3600, .008), 0, 0)
    put(o, fade(cut('foota', .355, 1.5, .95), (0, 1), (.3, .6), (1.1, 0)), .035, 0); put(o, fade(cut('jet3', 1.35, 3.3, 1, 150, lo=140), (0, .6), (.05, 1), (.45, .5), (1.8, 0)), .03, -2)
    put(o, fade(cut('drain3', .3, 1.6, .95, 80, lo=150), (0, .3), (.2, 1), (1.3, 0)), .3, -5); put(o, drops(g, .7, 8), 1.3, -15)
    return master(o, -10.5, ms=100, out=.4)
def vine(v, g):
    # Runners going across stone: crust, stems catching and slipping, leaves
    # opening behind them. It is already moving when you hear it.
    L = 1.7; o = zero(L); put(o, fade(cut('roots1', .287, .9, .85, lo=80), (0, 1), (.6, 0)), 0, 2); put(o, fade(cut('roots3', .38, 1.0, .9, lo=90), (0, 1), (.65, 0)), .3, -2)
    put(o, fade(cut('cinch1', .18, .98, .85, 60, lo=160), (0, .7), (.4, 1), (.9, 0)), .06, -3); put(o, fade(cut('stems3', .38, 1.08, .8, lo=160), (0, 1), (.85, 0)), .5, -4)
    put(o, fade(cut('leaf2', .16, .9, .72, 60, lo=250), (0, .2), (.2, 1), (1.0, 0)), .55, -5); put(o, fade(cut('leaf3', .3, .84, .75, 60, lo=250), (0, .2), (.2, 1), (.7, 0)), .85, -7)
    return master(o, -12.5, ms=100, out=.4)

# ---- air and moving water ----------------------------------------------
def gust(v, g):
    # Wind on a body high up: a push you feel, a sleeve that snaps in it at no
    # rhythm, petals going past. It leans on you and lets go; it never whistles.
    L = 1.9; o = zero(L); a = [.3, 1.2, 2.1][v]; e = env(L, (0, .1), (.16, 1), (.5, .6), (.8, .9), (1.3, .4), (L, 0))
    put(o, cut('gust', a, a+1.75, [1, .95, 1.05][v], 200, lo=38, hi=420), 0, 0); put(o, unit(band(g.standard_normal(int(L*R)), 170, 900, .5), 200)*e, 0, -6)
    t = .05
    while t < 1.35:                                         # the sleeve
        n = g.uniform(.03, .06); put(o, unit(noise(n, g, 180, 1500)*env(n, (0, 0), (.006, 1), (n, 0)), 20), t, -7+4*np.interp(t, [0, .2, .5, .8, 1.35], [-1, 1, -.5, .8, -2])+g.uniform(-3, 0)); t += g.uniform(.045, .16)
    for t0, n, a, b in ((.18, 'petal2', .14, .45), (.52, 'petal1', .24, .5), (.9, 'petal2', .36, .7)): put(o, fade(cut(n, a, b, g.uniform(.9, 1.15), 50, lo=600), (0, 0), (.06, 1), (.3, 0)), t0+g.uniform(0, .05), -15)
    return master(o*env(L, (0, 0), (.05, 1), (1.4, 1), (L, 0)), -15, ms=200, out=.4)
def front(v, g):
    # The head of the flood meeting a post: .0 it slaps, .2 the sheet behind
    # it goes round, .6 it runs on.
    L = 1.5; o = zero(L); n, a, b = [('paddle2', .215, 1.1), ('foota', .355, 1.4), ('ankle3', .33, 1.0)][v]
    put(o, fade(cut(n, a, b, [.7, .95, .62][v], 50), (0, 1), (.4, .6), (1.2, 0)), 0, 1); put(o, fade(cut('drain3', .3, 1.6, [1, .92, 1.06][v], 80, lo=130), (0, .4), (.1, 1), (.5, .5), (1.3, 0)), .06, -2)
    put(o, fade(cut('heave1', .2, .75, .85), (0, .5), (.07, 1), (.6, 0)), .0, -3); put(o, fade(cut('leaf2', .2, .8, .8, 60, lo=300), (0, .1), (.15, 1), (.7, 0)), .35, -9); put(o, drops(g, .6, 7), .8, -14)
    return master(o, -12, ms=100, out=.35)
def ring(v, g):
    # 0 the throat lets go, .09 the pool parts round it. The ring itself is a
    # moving source and rolls on by itself, so this ends early.
    L = 1.3; o = zero(L); put(o, fade(cut('burst5', .085, .9, .72, 50), (0, 1), (.8, 0)), 0, 2); put(o, fade(cut('burst1', .165, .6, .7, lo=60, hi=2600), (0, 1), (.4, 0)), 0, -2)
    put(o, fade(cut('foot1', .335, 1.5, .85, 60), (0, 1), (.4, .7), (1.15, 0)), .085, 2); put(o, fade(cut('drain3', .3, 1.4, .8, 80, lo=130), (0, .3), (.1, 1), (1.15, 0)), .12, -4)
    return master(o, -9.5, ms=120, out=.35)
def fluid(v, g):
    # A main in the dam's body bursting: a crack in the shell, a hard jet, and
    # its fall. At its loudest in the first 60 ms.
    L = 1.5; o = zero(L); put(o, fade(cut(['ribs3', 'ribs1', 'ribs3'][v], *[(.44, .7), (.385, .6), (.54, .8)][v], speed=[.8, .75, .9][v], hi=7000), (0, 1), (.28, 0)), 0, -2)
    put(o, fade(cut('jet3', [1.3, 2.0, 1.7][v], [2.7, 3.4, 3.1][v], [1, .92, 1.08][v], 100, lo=110), (0, 1), (.2, .8), (.7, .5), (1.4, 0)), .01, 1); put(o, fade(cut('jet', [2.5, 3.4, 4.2][v], [3.8, 4.7, 5.5][v], .8, 100, hi=2600), (0, 1), (1.4, 0)), .02, 0)
    put(o, fade(cut('slabs3', .33, 1.5, .95), (0, .3), (.2, 1), (1.1, 0)), .3, -5)
    return master(o, -12, ms=100, out=.4)

# ---- the dam -----------------------------------------------------------
def dam_step(v, g):
    # 0 the bed takes it, .06 a wide sheet of water goes out, .45 what it
    # loosened. The room answers by itself, later: wall_back and wash.
    L = 2.0; o = zero(L); sp = [1, .94, 1.05][v]
    put(o, unit(thump(66, 30, .9, .2, .04), 100), 0, 3); put(o, fade(cut('foot1', .335, 1.85, .92*sp, 80), (0, 1), (.45, .7), (1.2, 0)), 0, 4); put(o, fade(cut('burst5', .085, .9, .7*sp, 50, hi=1800), (0, 1), (.7, 0)), 0, 0)
    put(o, fade(cut('foota', .355, 1.55, .82*sp, 80, lo=90), (0, .4), (.06, 1), (.9, 0)), .055, 1)
    put(o, fade(cut('slabs3', .33, 1.7, .8*sp, 60), (0, .6), (.4, 1), (1.4, 0)), .45, -9)
    return master(o, -8.5, ms=120, out=.5)
def wall_back(v, g):
    # The far wall of the basin says the blow again: no edge left on it, only
    # its weight, smeared over a few courses of stone.
    L = 1.1; o = zero(L); sp = [.86, .8, .92][v]
    for t, d in ((0, 0), ([.041, .053, .035][v], -3), ([.097, .083, .112][v], -6), (.19, -11)):
        put(o, fade(cut('burst5', .085, .7, sp, 50, lo=60, hi=700), (0, 1), (.5, 0)), t, d); put(o, fade(cut('foot1', .335, 1.0, sp, 80, lo=70, hi=1000), (0, .7), (.04, 1), (.7, 0)), t, d-2)
    n = int(.012*R); a = np.concatenate([np.linspace(0, 1, n), np.ones(len(o)-n)])
    return master(band(o*a, 55, 900, .4), -12.5, ms=100, out=.3)
def wash(v, g):
    # The sheet it sent out reaches the far edge, climbs it and slides back:
    # four seconds, all of it broad and low, breaking up as it thins.
    L = 4.0; o = zero(L)
    put(o, fade(cut('churn2', .2, 4.6, 1.15, 200, lo=70, hi=2400), (0, .3), (.3, 1), (1.0, .7), (2.2, .3), (3.7, 0)), 0, 0); put(o, fade(cut('foot1', .335, 1.85, .62, 100, lo=60, hi=1500), (0, .5), (.15, 1), (2.3, 0)), .05, 0)
    put(o, fade(cut('drain3', .24, 1.6, .62, 100, lo=130, hi=3000), (0, 0), (.4, 1), (2.1, 0)), .9, -5); put(o, fade(cut('drain1', .3, 1.45, .7, 100, lo=200, hi=3200), (0, 0), (.3, 1), (1.6, 0)), 1.9, -10)
    return master(o, -14, ms=300, out=.8)
def dam_wind(v, g):
    # An arm the size of a crane going up. 0 a wet seal opens, .22 the spine
    # takes load joint by joint, .5 the throat strains, .8 it holds its breath,
    # and there is nothing before the blow. Nothing in it repeats evenly.
    L = 1.25; o = zero(L); sp = [1, .95, 1.05][v]
    put(o, fade(cut('squeak2', .1, .6, .5*sp, 60, lo=60, hi=3000), (0, .8), (.2, 1), (.6, 0)), 0, 0); put(o, fade(cut('tear1', .49, .8, .5*sp, lo=60, hi=2600), (0, 1), (.5, 0)), 0, 1); put(o, knock(g, 45, 260, .2, .05), 0, 3)
    for i, t in enumerate([(.22, .335, .40, .53, .60, .74), (.20, .29, .43, .50, .65, .71), (.24, .31, .45, .56, .61, .76)][v]):
        n, a, b = [('ribs1', .23, .38), ('joint', .28, .5), ('ribs2', .5, .68), ('joint', .44, .6), ('ribs1', .84, 1.0), ('ribs3', .54, .7)][(i+v) % 6]
        put(o, fade(cut(n, a, b, .48*sp*g.uniform(.94, 1.06), 40, lo=45, hi=3400), (0, 1), (.3, 0)), t, [2, -2, 1, -3, 2, -1][i])
    put(o, fade(cut('cable3', .3, 1.0, .55*sp, 60, lo=55, hi=1800), (0, .3), (.3, 1), (.62, .8), (.7, 0)), .2, 0)
    put(o, fade(cut('grunt5', .1, .7, .48*sp, 80, lo=40, hi=1500), (0, .3), (.25, 1), (.42, .7), (.55, 0)), .48, 3); put(o, fade(cut('hide2', .1, .9, .6*sp, 60, lo=70, hi=2600), (0, .3), (.5, 1), (.6, 0)), .42, -2)
    put(o, fade(cut('cough2', .1, .6, .45, 80, lo=60, hi=900), (0, .6), (.1, 1), (.3, 0)), .82, -11)
    return master(fade(o, (0, 1), (.86, 1), (1.02, .3), (1.22, 0), (1.25, 0)), -9.5, ms=150, out=.03)
def throat(v, g):
    # Before a ring: the pool is drawn in under it, over a sill, and the hide
    # over the mouth is stretched by what comes. Three different mouthfuls and
    # no voice in any of them. 1.0 s, then it holds.
    L = 1.02; o = zero(L)
    if v == 0:
        put(o, fade(cut('churn4', 1.6, 2.8, .8, 150, lo=60, hi=1500), (0, .4), (.6, 1), (.92, .7), (1.0, 0)), 0, 2); put(o, fade(cut('belt', .34, 1.0, .68, 60, lo=60, hi=2600), (0, .4), (.6, 1), (.9, 0)), .06, 0)
        put(o, fade(cut('ribs3', .54, .7, .5, 40, lo=60, hi=2600), (0, 1), (.28, 0)), 0, 0)
    elif v == 1:
        put(o, fade(cut('drain1', .3, 1.2, .85, 100, lo=90, hi=2600), (0, .4), (.4, 1), (.9, .7), (1.0, 0)), 0, 1); put(o, fade(cut('cable3', .3, .95, .62, 60, lo=60, hi=1900), (0, .4), (.6, 1), (.95, 0)), .04, 1)
        for t, d in ((.0, 0), (.31, -3), (.52, -1), (.78, -5)): put(o, fade(cut('joint', .28, .5, g.uniform(.44, .56), 40, lo=60, hi=2600), (0, 1), (.3, 0)), t, d)
    else:
        put(o, fade(cut('slabs2', 1.4, 2.4, .9, 100, lo=60, hi=1700), (0, .5), (.5, 1), (.9, .7), (1.0, 0)), 0, 0); put(o, fade(cut('hide2', .1, .9, .74, 60, lo=70, hi=2800), (0, .4), (.7, 1), (.98, 0)), 0, 1)
        put(o, fade(cut('hinge3', .5, 1.2, .74, 60, lo=70, hi=1600), (0, .5), (.5, 1), (.92, 0)), .05, -1); put(o, knock(g, 50, 300, .16, .04), 0, 1)
    return master(fade(o, (0, 1), (.8, 1), (.93, .35), (1.02, 0)), -10.5, ms=150, out=.03)
def spines(v, g):
    # Before a salvo: dry plates stood on end down its back, one row after
    # another, quicker as they go. No water in it.
    L = 1.02; o = zero(L); at = [(0, .19, .33, .45, .55, .64, .72, .79), (0, .14, .31, .41, .54, .61, .71, .77), (0, .22, .30, .47, .53, .66, .70, .80)][v]
    for i, t in enumerate(at):
        n, a, b = [('ribs1', .23, .38), ('ribs2', .5, .68), ('grind3', .24, .44), ('joint', .44, .6), ('ribs3', .54, .7), ('grind1', .3, .48), ('ribs1', .84, 1.0), ('rib3', .085, .25)][(i*3+v) % 8]
        put(o, fade(cut(n, a, b, g.uniform(.52, .66)+.02*i, 30, lo=70, hi=4200), (0, 1), (.05, .5), (.26, 0)), t, g.uniform(-3, 0)); put(o, knock(g, 90, 700, .08, .016), t, -5)
    put(o, fade(cut('grind2', .05, .6, .6, 60, lo=80, hi=1800), (0, .5), (.6, 1), (.9, 0)), .03, -6)
    return master(fade(o, (0, 1), (.88, 1), (.97, .3), (1.02, 0)), -11, ms=120, out=.03)
def outlet(v, g):
    # A diaphragm opens with a short low cough of pressurised water.
    # The furnace has its own longer exhalation.
    o = zero(.136)
    piece(o, 0, 'field-choke', [.49,1.35,2.18][v], .13, .89, -2)
    put(o, foley('vent', VENTS[v], .133, [.54,.61,.55][v]), 0)
    put(o, cut('jet3', [1.3, 2.0, 1.7][v], [1.46, 2.16, 1.86][v], .82), .006, -1)
    return master(o, -10.6, ms=70, out=.058)

def rake(v, g):
    # Keep the vent opening exactly where it was. A throat inside
    # the furnace breathes out through the vibrating iron screen.
    o = zero(.483)
    a = foley('vent', VENTS[v], .461, [.84,.92,.81][v])
    put(o, fade(unit(band(a, 350, 6150), 82), (0,1),(.072,.97),(.22,.69),(.46,0)), 0)
    name, t = [('2', .89), ('2', 1.78), ('3', .415)][v]
    breath = whole('takes/dam-first-breath-'+name+'.ogg', t, t+.49, [.8,.86,.89][v])
    put(o, fade(unit(band(breath, 111, 1580), 82), (0,.48),(.09,1),(.24,.84),(.43,0)), .016, -1)
    piece(o, .058, 'world-jet3', [.41,.95,1.42][v], .39, .83, -6, 410, 4950,
          [(0,0),(.048,.63),(.12,1),(.34,0)])
    piece(o, .004, 'field-choke', [.345,1.175,2.38][v], .35, .77, -7, 235, 3600)
    piece(o, .047, 'world-grate'+['1','2','5'][v], .018, .35, .62, -8, 210, 2350)
    return master(o, -11.8, ms=112, out=.18)

def steam(v, g):
    # Slag going out in shallow water: it lands, spits, and is quiet in a second.
    L = 1.35; o = zero(L); sp = [.8, .72, .88][v]
    put(o, fade(own('A10-hot-liquid-stone-2', 0, 1.0, sp, 30), (0, 1), (.2, .7), (.9, 0)), 0, 0); put(o, fade(own('A10-hot-liquid-stone-1', .28, 1.1, sp, 40), (0, .5), (.1, 1), (.9, 0)), .16, -6)
    put(o, fade(own('A10-hot-liquid-stone-1', 0, .9, sp*.9, 30), (0, 1), (.8, 0)), [.09, .13, .07][v], -4); put(o, fade(cut('ankle3', .33, .8, .6, 40, lo=70, hi=1800), (0, 1), (.6, 0)), 0, 0)
    return master(band(o, 60, 6000, .4), -12.5, ms=80, out=.4)
def paddle(v, g):
    # Heard from the far road: one board of the great wheel goes into the crust
    # and its frame takes the weight. All the edges have gone on the way here.
    L = 1.7; o = zero(L); sp = [.62, .55, .68][v]
    put(o, fade(cut(['drop1', 'grind1', 'drop3'][v], *[(.222, .6), (.36, .8), (.12, .6)][v], speed=sp, ms=40, lo=60, hi=1300), (0, 1), (.2, .5), (.7, 0)), 0, 0); put(o, knock(g, 55, 260, .2, .05), 0, 1)
    put(o, fade(cut('hinge1', [.3, .42, .98][v], [.75, .9, 1.38][v], .5, 60, lo=70, hi=900), (0, .2), (.3, 1), (.85, 0)), .22, -3); put(o, fade(cut('settle', .14, .7, .5, 60, lo=70, hi=800), (0, .3), (.4, 1), (1.05, 0)), .35, -5)
    return master(band(o, 55, 1100, .5), -14, ms=100, out=.5)
def spike(v, g):
    # The hammer drives a ring of stakes of old shell up through the floor, out
    # from the blow for .85 s. Nine you can count, each its own wood and stone;
    # then the chips.
    L = 1.15; o = zero(L); t = 0.0; n = 9
    for i in range(n):
        a, b, c = [('spike1', .23, .5), ('spike4', .22, .5), ('spike2', .085, .33)][(i+v) % 3]; k = i/n
        put(o, fade(cut(a, b, c, g.uniform(.82, 1.12), 25, lo=70), (0, 1), (.06, .6), (.24, 0)), t, 3-5*k+g.uniform(-1.5, 1))
        x = [('rib3', .085, .2), ('joint', .34, .5), ('grind3', .24, .4)][(i*2+v) % 3]; put(o, fade(cut(*x, g.uniform(.8, 1.2), 15, lo=250), (0, 1), (.12, 0)), t+.003, 0-5*k+g.uniform(-3, 0))
        t += [.034, .061, .047, .088, .052, .094, .071, .108, 0][(i+2*v) % 9]+.008
    put(o, unit(grains(.8, g, (240, 24), 700, 4600, .003, shape=env(.8, (0, .4), (.2, 1), (.8, 0))), 60), .3, -10)
    return master(o, -9.5, ms=60, out=.25)
def bind(v, g):
    # Vines and nothing else. 0 the first runners go over the hide, then loop
    # after loop takes up slack, each tighter and higher in the stalk than the
    # last, 1.05 the braid shuts; after it only petals.
    L = 1.9; o = zero(L); put(o, fade(cut('cinch1', .16, .98, .92, 60, lo=110), (0, .5), (.5, 1), (.88, 0)), 0, -3)
    for i, (t, n, a, b, s) in enumerate(((0, 'cinch1', .2, .42, .7), (.24, 'belt', .34, .6, .72), (.44, 'cinch1', .5, .72, .8), (.60, 'belt', .7, .95, .85), (.74, 'cinch2', .35, .5, .85), (.85, 'belt', .95, 1.2, .95), (.94, 'cinch1', .7, .9, 1.0))):
        put(o, fade(cut(n, a, b, s, 30, lo=100, hi=6500), (0, .7), (.05, 1), (.26, 0)), t, -4+.8*i); put(o, slip(.12, g, [(0, 70), (.12, 130+12*i)], 260, 2400, .005), t, -11+.6*i)
    put(o, fade(cut('settle', .14, .9, .85, 60, lo=80, hi=2600), (0, .3), (.7, 1), (.86, 0)), .18, -4)
    put(o, fade(cut('cinch2', .35, .55, .7, 20, lo=60), (0, 1), (.27, 0)), 1.05, 6); put(o, fade(cut('stems3', .54, .78, .6, 20, lo=90, hi=4200), (0, 1), (.35, 0)), 1.052, 3); put(o, unit(thump(92, 44, .3, .08), 60), 1.05, 3)
    for t, n, k, d in ((1.24, 'leaf2', 1, -6), (1.33, 'petal2', 0, -4), (1.42, 'petal1', 1, -6), (1.55, 'petal3', 2, -7), (1.69, 'petal2', 3, -10)): a = flicks(n, 4)[k]; put(o, fade(cut(n, max(CUTS[n][2], a-.004), min(CUTS[n][3], a+.13), .92, 20, lo=350), (0, 1), (.05, .5), (.13, 0)), t, d)
    return master(o, -10.5, ms=100, out=.12)
def solar(v, g):
    # 0 the stalk bows, .18 the head opens, and from .33 dry husks fan out from
    # the middle, each a little further off than the one before, until .95.
    # Then the seed comes down. Paper and chaff: no water anywhere in it.
    L = 2.2; o = zero(L); put(o, fade(cut('hinge3', .2, .62, .9, lo=80), (0, .5), (.2, 1), (.42, 0)), 0, -5); put(o, fade(cut('settle', .14, .34, .7, lo=70), (0, 1), (.28, 0)), 0, -3)
    put(o, fade(cut('stems2', .37, .6, .9, lo=200), (0, 1), (.24, 0)), .18, 0); put(o, fade(cut('husk3', .295, .5, .95, lo=180), (0, 1), (.2, 0)), .185, 0)
    put(o, knock(g, 60, 330, .18, .04), .33, 3); put(o, fade(cut('husk1', .43, .72, .8, 30, lo=100), (0, 1), (.34, 0)), .33, 4); put(o, fade(cut('leaf1', .44, .66, .6, 40, lo=120), (0, 1), (.35, 0)), .335, 1)
    for i, t in enumerate((.40, .455, .52, .575, .65, .72, .81, .92)):
        n, a, b = [('husk3', .355, .6), ('husk1', .43, .68), ('husk3', .5, .75), ('husk1', .36, .6)][i % 4]
        put(o, fade(cut(n, a, b, g.uniform(.9, 1.12), 25, lo=240-10*i, hi=9000-650*i), (0, 1), (.05, .6), (.2, 0)), t, 2-1.1*i+g.uniform(-1, .5))
    put(o, fade(cut('rain2', .34, 1.95, 1.1, 100, lo=250), (0, .3), (.4, 1), (.9, .8), (1.45, 0)), .6, -3); put(o, unit(grains(1.4, g, (170, 20), 900, 4800, .003, shape=env(1.4, (0, .4), (.3, 1), (1.4, 0))), 80), .6, -7)
    return master(o, -11, ms=100, out=.4)
def erupt(v, g):
    # Under the last blast, which is another cue: .23 slabs go over into the
    # water and are down by .8. Roots at .6, one stalk after another from .85,
    # leaves from 1.15; by then nothing else is falling, and the last thing
    # before the poppy is a few petals.
    L = 3.0; o = zero(L); put(o, fade(cut('slabs2', .66, 1.6, 1.0, 80), (0, .8), (.3, 1), (.72, 0)), .22, 2); put(o, fade(cut('burst4', .3, 1.0, .8, 60), (0, 1), (.25, .5), (.7, 0)), .23, 0)
    for t, n, a, b, s, d in ((.6, 'roots1', .27, .7, .7, 1), (.76, 'roots3', .38, .8, .7, -1)): put(o, fade(cut(n, a, b, s, 40, lo=70), (0, 1), (.45, 0)), t, d)
    for t, n, a, b, s, d in ((.85, 'stems3', .38, 1.08, .75, 2), (1.10, 'stems1', .22, .9, .78, 0), (1.38, 'stems2', .28, .98, .72, -2)): put(o, fade(cut(n, a, b, s, 40, lo=160), (0, 1), (.8, 0)), t, d)
    for t, n, a, b, s, d in ((1.15, 'leaf3', .3, .84, .7, 0), (1.42, 'leaf2', .16, .92, .65, 1), (1.85, 'petal2', .1, 1.05, .9, -4)): put(o, fade(cut(n, a, b, s, 80, lo=260), (0, .2), (.2, 1), (1.0, 0)), t, d)
    return master(o, -10.5, ms=200, out=.6)
def poppy(v, g):
    # 0 a bead breaks the still water. .17 the stem lets go of the bed: one soft
    # release with nothing else near it. .5 and .85 two folds of paper, 1.05 one
    # drop falls off the lip.
    L = 1.6; o = zero(L); put(o, fade(cut('ankle1', .03, .3, 1.15, lo=350), (0, 1), (.06, .3), (.15, 0)), 0, -4)
    put(o, fade(cut('pluck2', .225, .4, .72, 15, lo=180, hi=3600), (0, 1), (.05, .5), (.22, 0)), .17, 3); put(o, knock(g, 120, 520, .07, .016), .17, 0); put(o, fade(cut('stems1', .38, .45, .8, lo=300, hi=3800), (0, .8), (.09, 0)), .185, -5)
    put(o, fade(cut('petal1', .26, .56, .8, 40, lo=350), (0, .2), (.12, 1), (.36, 0)), .5, 0); put(o, fade(cut('petal2', .3, .75, .8, 40, lo=350), (0, .2), (.12, 1), (.5, 0)), .85, -1); put(o, fade(cut('ankle1', .035, .12, 1.7, 15, lo=700), (0, 1), (.05, 0)), 1.05, -5)
    return master(o, -14, ms=60, out=.3)
# ---- running water -----------------------------------------------------
def bed(g, sec, parts, tilt=None):
    """Water with nowhere to recognise. Grains of 0.35 to 0.9 s from the graded
    stretches, any order, a few per cent of speed either way. A grain with an
    event in it (6 dB over its own middle) is thrown away, and so is any grain
    whose neighbour came from the same half second."""
    n = int(sec*R); out = np.zeros(n+2*R); pool = []
    for name, sp, db in parts:
        x = cut(name, speed=sp, ms=400); pool.append((x, 10**(db/20)))
    for _ in range(3):
        t, last = 0.0, (None, 0)
        while t < sec+1:
            for _try in range(60):
                k = int(g.integers(len(pool))); x, amp = pool[k]; d = int(g.uniform(.35, .9)*R)
                if len(x) <= d+10: d = len(x)-10
                i = int(g.integers(len(x)-d)); s = x[i:i+d]
                e = np.sqrt(np.mean(s[:d//480*480].reshape(-1, 480)**2, 1)); mid = np.median(e)
                if e.max() < 2.0*mid and e.min() > .4*mid and not (last[0] == k and abs(last[1]-i) < R//2): break
            last = (k, i); s = s/np.sqrt(np.mean(s*s)); w = np.sin(np.pi*(np.arange(d)+.5)/d)
            put(out, s*w*amp, t); t += d/R*.5
    out = out[R//2:R//2+n]
    if tilt: out = band(out, *tilt, .5)
    # Take out what is left of any swell slower than half a second.
    c = np.cumsum(np.concatenate([[0], np.pad(out*out, R//4, 'reflect')])); lv = np.sqrt((c[R//2:]-c[:-(R//2)])[:n]/(R//2)); out = out/np.maximum(lv, 1e-6)
    return drive(out/np.sqrt(np.mean(out*out))*.25, 1.0)
def lay(a, loud=-21.0): return np.clip(a/np.sqrt(np.mean(a*a))*10**(loud/20), -.89, .89)
def gift(v, g):
    # Overlapping leaves with the hard tips taken out by hand.
    o = zero(.74)
    for i, (at, name, start) in enumerate([
            (0, 'leaf2', .205), (.053, 'petal2', .31),
            (.132, 'leaf3', .24), (.253, 'petal1', .205)]):
        a = cut(name, start, start+.37, [.91,1.0,.82][v], 55)
        put(o, fade(a, (0,0), (.082,1), (.2,.7), (.34,0)), at, -i)
    return master(o, -17.8, ms=108, out=.21)

def flow_stone(v, g):
    # Water hammering paving. Keep the irregular hard splashes that the
    # distant beds deliberately throw away. Each jet has its own phase.
    from effects import piece, MUD
    o = zero(13.32)
    t = .08
    while t < 13.12:
        i = int(g.integers(4))
        piece(o, t, 'puddle', MUD[i]+.023, .245, g.uniform(.83,1.28), g.uniform(-5,1), 270, 10500)
        piece(o, t+.024, 'field-bucket', g.uniform(1.2,4.5), .158, g.uniform(.85,1.22), -4, 610)
        t += g.uniform(.082,.281)
    return master(o, -13.2, ms=120, out=.18)

def flow_jet(v, g): return lay(bed(g, 17.3, [('jet3', 1, 0), ('jet', .9, -1)], (110, 7000)))
def flow_jet_b(v, g): return lay(bed(g, 12.7, [('jet', .62, 0), ('churn2', .8, -2)], (60, 2200)))
def flow_fall(v, g): return lay(bed(g, 19.1, [('churn1', .8, 0), ('churn2', .85, 0), ('jet', .8, -2)], (55, 4200)))
def flow_fall_b(v, g): return lay(bed(g, 13.9, [('churn4', .55, 0), ('churn1', .5, 0)], (38, 900)))
def flow_brook(v, g): return lay(bed(g, 16.1, [('churn2', 1.1, 0), ('churn', 1.0, 0), ('drain2', .9, -4)], (170, 6000)))
def flow_brook_b(v, g): return lay(bed(g, 11.3, [('churn1', .9, 0), ('churn4', .9, 0)], (90, 1700)))
def flow_basin(v, g): return lay(bed(g, 18.7, [('churn4', .6, 0), ('churn2', .55, 0)], (45, 1300)))
def flow_front(v, g): return lay(bed(g, 11.9, [('jet', .55, 0), ('churn1', .62, 0), ('churn2', .7, 0)], (48, 3200)))
def flow_burn(v, g): return lay(bed(g, 13.1, [('flame', .95, 0), ('flame2', .85, -8)], (90, 4600)))
def flow_burn_b(v, g): return lay(bed(g, 9.7, [('flame', .58, 0)], (45, 800)))
def flow_spray(v, g): return lay(bed(g, 14.3, [('jet3', 1.15, 0), ('drain1', 1, -2), ('drain2', 1, -2)], (1600, 13000)), -24.0)

VARIANTS = dict(step=6, grate=6, plate=3, film=3, ankle=6, drip=3, brush=3, push=3, push_iron=3, land=3, land_iron=3, land_wet=3,
    breech=3, pluck=3, sprout=3, growth=3, growth_small=3, topple=3, ding=3, gate=1, grille=1, slab_run=1, slab_stop=1, clutch=1, wheel=3,
    sluice=1, coil=1, launch=3, scuff=3, flex=3, breech_soft=3, wall_back=3, wash=1, spines=3, steam=3, paddle=3, flow_burn=1, flow_burn_b=1, drain=1, seal=1, vine=1, gust=3, front=3, ring=2, fluid=3, dam_step=3, dam_wind=3, throat=3, rake=3, outlet=3, spike=3,
    bind=1, solar=1, erupt=1, poppy=1, gift=3, flow_stone=1, flow_jet=1, flow_jet_b=1, flow_fall=1, flow_fall_b=1, flow_brook=1, flow_brook_b=1, flow_basin=1, flow_front=1, flow_spray=1)
def make(job):
    name, v = job
    g = np.random.default_rng(sum(map(ord, name))*103+v*7907)
    a = globals()[name](v, g)
    assert np.isfinite(a).all() and np.abs(a).max() < .97, name
    save(name.replace('_', '-')+(str(v+1) if v else ''), a)
def recut(job):
    import subprocess
    root, name, (batch, src, a, b) = job
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(a), '-to', str(b), '-i', f'{root}/bloom-sfx-{batch}/review/{src}.wav', '-map_metadata', '-1', '-fflags', '+bitexact',
        '-flags:a', '+bitexact', '-ac', '1', '-ar', str(R), '-c:a', 'libvorbis', '-q:a', '6', f'{HERE}/takes/world-{name}.ogg'], check=True)
if __name__ == '__main__':
    from multiprocessing import Pool
    with Pool(8) as p:
        if sys.argv[1:2] == ['--cut']: p.map(recut, [(sys.argv[2], n, c) for n, c in CUTS.items()], 1)
        else:
            want = [w.replace('-', '_') for w in sys.argv[1:]] or list(VARIANTS)
            p.map(make, [(n, v) for n in want for v in range(VARIANTS[n])], 1)
