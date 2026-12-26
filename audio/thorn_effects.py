#!/usr/bin/env python3
"""Build the eleven sounds of the thorn cast. Needs numpy and ffmpeg.

    python3 audio/thorn_effects.py             # everything
    python3 audio/thorn_effects.py thorn_burst # only this

Tools and takes come from effects.py and takes/. One rule: every sound here is
something breaking, dragging, creaking or landing on screen at that moment.
No sweeps, no air, nothing pitched, no bubbling bodies.

The eruption is the only explosion. Everything before it is small, dry and
separate, and the last 45 ms before it are empty. After it the flesh, the first
ring, the rubble and the leaves each get their own moment. Times are seconds from the cue;
thorns.blood and thorns_hand.blood hold the same moments for the picture.
"""
import sys
import numpy as np
from effects import OAK, foley, piece, STEMS, thorn_tear, thorn_rip, thorn_splint, root_under_grille
from effects import R, zero, put, unit, env, noise, crack, grains, slip, thump, take, band, master, save, drive

def cut(name, at, end, speed=1.0, ms=20):
    return unit(take(f'takes/thorn-{name}.ogg', at, end, speed), ms)
def fade(a, *pts):
    return a*np.interp(np.arange(len(a))/R, *zip(*pts))
def wood(g, hz, sec=.12, hard=1.0):
    # A cane going through: fibres parting over a dead thud. No ring.
    a = zero(sec); put(a, crack(g, min(.06, sec), hz*.7, hz*9*hard, .006))
    put(a, crack(g, .03, hz*3, hz*20, .0025), .004+.004*g.random(), -3)
    put(a, unit(grains(sec, g, (900, 160), 1200, 5200, .002, shape=env(sec, (0, 1), (sec, 0))), 20), .004, -15)
    return unit(a, 20)
HITS = [('hits-1', .236, .42), ('hits-2', .214, .40)]
EDGE = [(.336, .39), (.396, .45), (.338, .372)]
def hit(i, speed=1.0, sec=.15):
    # A stake through a crust of dry floor.
    # The hit alone is a blunt thud, so a branch breaking rides on its edge.
    n, a, b = HITS[i % 2]; x = cut(n, a, b, speed, 30)[:int(sec*R)]; o = zero(sec)
    put(o, fade(x, (0, 1), (sec*.55, .8), (sec, 0)), 0)
    a, b = EDGE[i % 3]; put(o, cut('cracks', a, b, speed*1.05, 10), .002, 1)
    return o
def lump(g, low, sec=.16):
    # A piece of floor landing flat: one thud, then the crumbs under it.
    a = zero(sec); put(a, crack(g, .08, low, low*9, .011)); put(a, unit(thump(low*1.5, low*.8, .09, .02, .008), 20), 0, -3)
    put(a, unit(grains(sec, g, (500, 60), 700, 4600, .003, shape=env(sec, (0, 1), (sec, 0))), 20), .008, -13)
    return unit(a, 25)

def thorn_grille(v, g):
    # One deck panel: it bows and jumps, then rattles back into its frame at
    # .062, .108, .140 and .162. panel_lift in thorns_art.blood draws the same.
    L = .26; o = zero(L)
    put(o, fade(cut('flex', .16, .30, [1.0, .93, 1.07][v], 30), (0, .7), (.03, 1), (.09, 0)), 0, 0)
    put(o, crack(g, .03, 260, 3200, .005), 0, 1)
    n, a = [('grate-1', .205), ('grate-2', .31), ('grate-1', .235)][v]
    for i, s in enumerate([.062, .108, .140, .162]):
        d = [3, -1, -5, -9][i]; sp = [1.0, 1.06, 1.1, 1.13][i]
        put(o, fade(cut(n, a+.012*i, a+.012*i+.075, sp, 20), (0, 1), (.02, .55), (.065, 0)), s, d)
        put(o, fade(unit(band(cut(n, a+.012*i, a+.012*i+.06, sp*1.12, 20), 1300, 9000, .3), 15), (0, 1), (.012, .5), (.045, 0)), s, d-1)
        put(o, crack(g, .02, 900, 6000, .0024), s, d-1)
    root_under_grille(o, v)
    return master(o, -11.2, ms=68, out=.07)
def thorn_hold(v, g):
    # Wood catches the ankle. The two pulls put the same strand under
    # tension, ending in bare hemp with a clear 45 ms before the break.
    # Keep the quiet gap inside the cue so the gun tail stays down.
    o = zero(.36)
    put(o, foley('oak', OAK[v], .065, .74, 17))
    put(o, cut('cracks', .336, .387, [.84,.92,.79][v], 12), 0, -4)
    for j, at in enumerate([.120,.240]):
        a = zero(.075)
        put(a, foley('hemp', [1.732,2.55,3.197,4.525,6.067,7.438][v+3*j], .075, [.76,.82,.71][v], 25))
        if j == 0:
            put(a, foley('oak', OAK[v+3], .058, .64, 16), 0, -4)
        else:
            piece(a, .002, 'world-cinch1', [.46,.16,.32][v], .071, .69, -2, 320, 7000)
        put(o, unit(fade(a, (0,1), (.053,1), (.075,0)), 32), at, [-1,1][j])
    return master(o, -9.6, peak=-3.8, ms=45, out=.01)

def thorn_burst(v, g):
    # 0 the floor breaks: low, short and dry. It is over its own attack by
    # .030, where the flesh comes, and out of the way by .1, where the ring
    # answers. Then what was thrown up starts to land.
    L = 1.05; o = zero(L)
    put(o, crack(g, .3, 48, 2200, .034), 0, 15); put(o, crack(g, .05, 260, 7000, .0055), 0, 14)
    put(o, unit(thump(88, 33, .8, .2, .045), 110)*env(.8, (0, 1), (.035, 1), (.09, .42), (.3, .34), (.8, .1)), 0, 12)
    a = [('stone-1', .300), ('stone-2', .076), ('stone-1', .300)][v]
    main = unit(take(f'takes/thorn-{a[0]}.ogg', a[1], a[1]+.9, [.94, .9, .86][v]), 80)
    put(o, fade(main, (0, 1.2), (.03, 1), (.08, .3), (.17, .35), (.32, 1.2), (.6, .9), (1.0, .05)), 0, 9)
    put(o, fade(cut('stone-3', .158, .42, .9, 40), (0, 1), (.03, .8), (.075, 0)), .002, 8)
    # The stakes going up through it, under the stone and not after it.
    for i, (s, sp) in enumerate([(0, .74), (.014, .84)]): put(o, fade(hit(i+v, sp, .1), (0, 1), (.05, .4), (.09, 0)), .008+s, 5-2*i)
    put(o, unit(grains(.75, g, (60, 40), 420, 3600, .004, shape=env(.75, (0, .1), (.14, .3), (.25, 1), (.75, 0))), 60), .06, -10)
    return master(drive(o/np.abs(o).max(), 2.4), -5.4, ms=80, out=.25)
def thorn_pierce(v, g):
    # Hide holds, then parts strand by strand, wet, and the wood stops in it.
    # Nothing in it below 150 Hz: the floor has that. Three catches, so that it
    # resists: each strand group goes harder than the last.
    L = .25; o = zero(L)
    t = [(.955, .872, 1.06), (1.055, .90, .965), (.875, 1.10, .985)][v]
    for i, s in enumerate([0, .030, .058]):
        put(o, fade(cut('tear', t[i], t[i]+.06, 1.0, 15), (0, 1), (.02, .8), (.05, 0)), s, 1+1.6*i)
        put(o, crack(g, .02, 500, 4600, .0028), s, 0+i)
    f = [cut('fibre-1', .186, .30, 1.0), cut('fibre-2', .19, .30, .92), cut('fibre-1', .235, .35, .9)][v]
    put(o, fade(f, (0, 1), (.05, .7), (.1, 0)), 0, 1)
    put(o, fade(unit(take('takes/meat.ogg', lead=.3, speed=[.92, .85, 1.0][v]), 30), (0, 1), (.05, .8), (.12, 0), (9, 0)), .052, 5)
    put(o, wood(g, 190, .07, .4), .088, 1); put(o, unit(thump(150, 96, .08, .02, .012), 30), .088, -2)
    return master(drive(band(o, 150, 15000, .3)/np.abs(o).max(), 1.7), -7.5, ms=50, out=.04)
def thorn_lodge(v, g):
    # The same from across the yard: a stake going into something solid.
    L = .16; o = zero(L)
    put(o, hit(v, .8, .12), 0, 2); put(o, crack(g, .03, 260, 2600, .006), 0, 0)
    put(o, unit(thump(140, 78, .11, .024, .012), 30), .006, 1); put(o, wood(g, 170, .08, .3), .05, -5)
    return master(band(o, 90, 6500, .4), -11.0, ms=50, out=.03)
def thorn_roll(v, g):
    # One side of the first ring: five dry canes in seventy milliseconds and
    # the chips they knock loose. No floor in it and no low end.
    L = .30; o = zero(L); s = 0
    for i in range(5):
        n, a, b = [('split-1', .238, .32), ('fibre-2', .188, .28), ('split-2', .376, .46), ('fibre-1', .236, .32)][(i+v) % 4]
        put(o, hit(i+v, g.uniform(.9, 1.2), .12), s, 2-.8*i); put(o, cut(n, a, b, g.uniform(.85, 1.05)), s+.002, -1-.8*i)
        s += [.011, .021, .013, .024, 0][(i+v) % 5]+.002
    put(o, crack(g, .06, 210, 3200, .009), 0, 4)
    for i, s in enumerate(np.sort(g.uniform(.09, .22, 7))): put(o, crack(g, .02, 1200, 5600, .0028), s, -7-1.3*i)
    put(o, unit(grains(.2, g, (260, 40), 800, 4600, .003, shape=env(.2, (0, 1), (.2, 0))), 40), .06, -13)
    return master(band(drive(o/np.abs(o).max(), 1.4), 170, 16000, .3), -8.5, ms=60, out=.08)
def thorn_settle(v, g):
    # Three heavy lumps on the frames they land, each smaller, and the crumbs
    # that roll off the last. Nothing after that: the leaves have their own cue.
    L = .74; o = zero(L)
    for s, d, hz in [(.14, 3, 74), (.235, 1, 88), (.335, -1, 100)]:
        put(o, unit(band(lump(g, hz, .2), 40, 5200, .4), 25), s, d); put(o, crack(g, .05, 130, 1500, .008), s, d-1)
    put(o, unit(grains(.5, g, (170, 18), 700, 3600, .003, shape=env(.5, (0, .8), (.2, 1), (.5, 0))), 60), .17, -12)
    return master(o, -15.0, ms=80, out=.2)
def thorn_leaf(v, g):
    # One head letting go of its folds: dry, uneven, over in a fifth of a
    # second. Two or three rubs and a tick, never the same spacing.
    L = .26; o = zero(L)
    a, b, sp = [('petal-1', .355, 1.0), ('petal-2', .295, .95), ('leaves', .33, 1.25), ('petal-2', .40, 1.1)][v]
    put(o, fade(cut(a, b, b+.12, sp, 30), (0, .7), (.02, 1), (.06, .5), (.11, 0)), 0, 0)
    at = [(.052, .131), (.083, .118), (.041, .149), (.096, .16)][v]
    leaf = [.43, .24, .50, .36][v]
    put(o, fade(cut('leaves', leaf, leaf+.09, [1.2, 1.05, 1.35, 1.15][v], 30), (0, .3), (.025, 1), (.075, 0)), at[0], -3)
    put(o, fade(cut('vine', .40, .46, 1.1, 20), (0, 1), (.05, 0)), at[1], -9)
    return master(band(o, 420, 12000, .3), -18.0, ms=50, out=.06)
VARIANTS = dict(thorn_tear=3, thorn_rip=3, thorn_splint=6, thorn_grille=3, thorn_hold=3, thorn_burst=3, thorn_pierce=3, thorn_lodge=3, thorn_roll=3, thorn_settle=2, thorn_leaf=3)
def make(job):
    name, v = job
    g = np.random.default_rng(sum(map(ord, name))*101+v*7919)
    a = globals()[name](v, g)
    assert np.isfinite(a).all() and np.abs(a).max() < .97, name
    save(name.replace('_', '-')+(str(v+1) if v else ''), a)
if __name__ == '__main__':
    want = [w.replace('-', '_') for w in sys.argv[1:]] or list(VARIANTS)
    from multiprocessing import Pool
    with Pool(8) as p: p.map(make, [(n, v) for n in want for v in range(VARIANTS[n])], 1)
