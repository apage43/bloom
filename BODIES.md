# Building a body

For whoever builds the next animal, the new dam first of all. The four small
animals are the working examples: `bellows_flesh.blood` is the clearest. For
the dam's own parts (turning head, slab, iron ring, corded wound) there is a
small tested body: `captures/bodies/sample_body.blood.txt`, pictured in
`captures/bodies/sample_body.jpg`.

## What a body is

One ordered list of `Tissue` (a `Carcass`, `flesh.blood`). The same list takes
the pellets, wears the skin and is what a wound shows, so a hit volume cannot
differ from what is drawn. There is no mesh and no skeleton: a pose function
works out joints, a flesh function lays tissue over them, every frame.

| | |
|---|---|
| `lump(p, radii, turn, k, blood, taut)` | ellipsoid: trunk, belly, joint |
| `band(a, b, c, r, tip, k, blood, taut)` | bent limb, `b` is the control point it bends towards |
| `strap(a, m, c, r, tip, k, blood, taut)` | the same, but passes through `m` |
| `seat(p, turn, scale).at(x, y, z)` | places on a part, in that part's own axes |

- `c.limb(group)` starts a limb. Group 1 is the trunk.
- `c.lay(t)` adds a **main member**. Its address (group, running number) is what
  scars remember, so keep those numbers the same in every pose.
- `c.dress(t)` adds **dressing**: it stops a pellet, but the wound belongs to
  the member under it. Dressing under a pixel wide is left out by itself.
- `turn` is (roll, pitch, yaw). **`Draw.push` takes yaw, pitch, roll**, in that
  other order. Mixing them up looks right until the part turns.
- `.of(GROOVE | BONE | RAW | HORN)`, `.pleated(fold)`, `.boned(core)`,
  `.tarred(tar)`, `.packed_with(FROTH | CORDED | BEADED)` (what a wound shows),
  `.hidden()` (takes pellets, gets no skin), `vital(t, part)` (weak point).
- `.of(BERTH)` is only ever met by a pellet: a place that counts, with nothing to
  see in it and nothing melting into it. The hand's nail counts over one.
- A `GROOVE` with `.hidden()` is the other way about: carved into the skin, and a
  pellet is not let in by it.
- A `GROOVE` with `.boned()` over 1 is a **burning split**: fire at the bottom, char
  at the lips. It burns only on a coat with `fire` above 0. At 2 it is white at 26 cm,
  at 2.7 at 15 cm. Carve long ones as a `band`: a very thin `lump` ends in a
  straight cut. Not deeper than 15 cm in a thin plate, or the skin has holes there.
- `HORN` with `.pleated(2.0)` is a claw: ridged along its own y, worn pale at the +y end.

**Order matters.** Big masses, then muscle over them, then grooves, then the
hard things that stand in the grooves. `k` is how far a tissue melts into what
was laid before it, in metres of the animal: large for muscle on muscle, near
zero for a tooth or a claw.

**Joints.** Solve them in the pose (`Leg`, `Fist` and `HookArm` do it with
fixed bone lengths), then lay the two bones, a lump over the joint, and one
strap across it to take up the slack. Skin over a joint is that strap's
`pleated`, not extra geometry.

**Folds.** `fold` makes the material wrinkle, and lets the flesh swing. Real
geometry is only worth it for rolls you could put an arm into. Cut those
between two masses with a `GROOVE`, or leave the masses apart with a small `k`.

**Colour** is a `Coat` (`Mob.coat`): `pale`, `bruise`, `deep`, `hide` (0 wet
skin, 1 thick dry hide), `unit` (metres per body unit: the dam is 8.5), `fire` (0 to 1,
what burns in its splits; not on hide, which keeps its `eaves` in the same place).

**Sag and wobble** come free from `Carcass.swing`: low `taut` and high `fold`
swing, bone and horn do not, nothing near the ground does.

## Limits

- **The list must be the same length and order in every pose**, and in
  `Mob.resting`. The skin texture is tied to the resting body. An assert stops
  the game otherwise. To make a part vanish, shrink it or pull it inside.
- About 65,000 tissues in one frame, over all animals (16-bit names).
- 30 tissues that matter to one 16-pixel square of the screen. More still draws
  correctly but searches the whole body there, which is slow.
- 4 open wounds per animal, 24 lamps per frame.
- Now in use, tissues / of which skinned: shoulder 178/160, bellows 144/114,
  trip 182/153, hinge 281/275, present dam 373/362.

## The four parts of the new dam

All four are in the sample, about 75 tissues together.

**A neck and a head that turns.** Give the head one `seat` and hang everything
on it: skull, muzzle, socket, eye. The neck takes a third of the turn, the skull
all of it. The neck is one `strap` from deep in the chest to deep in the skull.
Two cords run from shoulder to skull; the outer one gets high `taut`, the inner
one high `fold`. Put the middle of each cord on the neck with `neck.flush(...)`,
or it lifts off like a handle when the head turns. Tried to 0.85 rad of yaw and
0.22 of pitch.

**Hard pieces.** Concrete and iron are ordinary meshes (`block`, `Draw.rod`,
materials 0 and 1), not tissue. To seat one:

1. Cut its bed with a `GROOVE` lump a little larger than its footprint.
2. Lay swollen lips round the edge, as straps whose ends are `flush` in the host.
3. Draw the mesh inside `Draw.push(host.a, yaw, pitch, roll)`, and place bed and
   lips with `seat(host.a, host.c, 1.0)`. All three then ride together.
4. Sink the mesh until its lower corners are under the skin.

The host must not wobble under it: give it `taut` 1.05 or more, or read the
host back from `e.body()` with `find(group, id)`, which includes the wobble.
Meshes stop no pellets. If a slab should, put a `.hidden()` tissue inside it.

**The iron ring** is the same thing on the head's seat: a `GROOVE` socket, a
`RAW` lump deep inside it marked `vital`, a swollen rim, then ring and bars as
rods. A small red `Draw.light` in the socket makes it a furnace.

**A wound held shut by cords.** A flat `GROOVE` slit, a `RAW` `vital` lump behind
it, and two lips as straps that bow apart with one `open` value. Each cord is
**two halves that meet in the middle**, of `HORN`, `k` 0.002, rooted inside its
lip. To cut one, draw both free ends back to their lips. The list keeps its
length, which the renderer needs.

## Cost

Count per pixel, not per tissue. All at 1920x1080 on the RTX 2080 Super, with
no other game running:

| Skin passes, graphics card | ms |
|---|---|
| present dam, filling the frame (373 tissues) | 5.1 |
| sample body at the dam's scale, over about half the frame (75 tissues) | 2.1 |
| what the old renderer spent on the dam, estimated | about 2 |

| Whole frame, typical / 95th percentile | before | now |
|---|---|---|
| `arrival` | 8.6 / 9.1 | 12.1 / 12.8 |
| `last` | 8.5 / 9.3 | 11.8 / 12.9 |

So the new dam has to cost well under half of the present one to match the old
frame. What costs most, dearest first:

1. **Many tissues within reach of one pixel.** Reach is thickness plus `k`. A
   big `k` on a big mass drags it into every square around it. The present trunk
   uses `k` 4.6; stay near 1 to 2 at that scale. Aim for 100 to 150 tissues.
2. **The skin itself**, about 2 ms for a full frame whatever is under it. The
   slab is the best saving there is: flesh behind a mesh skips the two dearest
   passes, so let the concrete cover as much as the design allows.
3. **Layers under other layers.** Do not stack rolls over a mass nobody sees.
4. **Hollows and outlines**, where the search is longest.

`BLOOM_PROFILE=1` with `BLOOM_REPLAY=bench` prints the time of each pass.
`BLOOM_PROFILE=frame` prints one line a frame instead (processor, submitting,
graphics card) and costs nothing itself. With other programs on the card a
single run means little: take the best of several, the builds in turn.

## Not merging, not cutting through

Skin melts parts together wherever they touch. That is how a shoulder works,
and also how a hand gets welded to a belly.

- **Leave air in the resting pose** between parts that should look separate, at
  least the sum of their `k`. Where two must lie close, give the later one a
  small `k` (0.02 of the body or less) or lay a groove between them.
- **Root both ends of every strap inside its host.** An end that merely touches
  comes off when the host moves. `flush` in `flesh_past.blood` draws a point in.
- **Let a connecting sheet widen with the pose.** `back_web` in
  `bellows_flesh.blood` grows as the lungs swing apart; before that, the spine
  came loose at full breath.
- **Give each foot its own track.** The shoulder's hind feet walk between the
  tracks of its fists. Fixing this in the stance removed most of its clipping.
- **Send lifted limbs round, not through.** `p.outside_all(r, masses, way)` in
  `body_apart.blood` pushes a hand or knee out of the trunk and does nothing
  until they meet. Use it only on what is off the ground, or feet will slide.
- **On death, decide where each limb goes.** Limbs that just go limp end up
  inside the body. See the bellows, which sits down with its legs in front.

## The self-clipping check

`body_clash.blood` compares each pose with the resting body. It reports
**clashes** (two parts apart at rest and inside each other now) and **loose**
parts (touching nothing).

```
SDL_VIDEO_DRIVER=offscreen BLOOM_REPLAY=sound BLOOM_CLASH=1 \
  BLOOM_SCENE=arrival BLOOM_RANGE=0:8 ./bloom >/dev/null
```

A line reads: kind, the two parts (`group/number#place in list`; number -1 is
dressing), `deep` in metres, `share` of the thinner part swallowed, how many
frames, when, and the wind-up, lunge and death at that moment.

What it cannot see: parts already overlapping in the resting pose, meshes (the
slab and the iron), the floor and the walls, and the dam while `rise` is under 1. It says nothing about looks,
so watch the scene as well.

The four small animals are held to it by `body_tests.blood` ("no animal cuts
through itself or comes apart in a whole fight"): nothing loose, and nothing
more than half swallowed deeper than 0.4 m. **Add the dam's scenes there** with
a limit scaled by its 8.5 m unit.

**The present dam, for comparison** (`last`, `vines`, `sun`, `arrival`, 8 s
each): nothing loose, but 102 to 238 clashing pairs per scene. The worst,
with no attack under way: the roots of the legs in groups 4 and 5 up to 7.4 m
inside the trunk, two leg roots (groups 3 and 5) 7.7 m inside each other, and
the legs of groups 2 and 3 about 4 m inside 4 and 5. In attacks, dressing of the trunk cuts 1 to 1.4 m into itself.

## Room between animals

`body_clash.blood` is blind to a second animal and to parts that already cross
at rest. `body_meet.blood` is the other half. It runs with the same
`BLOOM_CLASH=1` and prints `meet self` and `meet pair` lines: the two parts,
`deep` in metres, `frames` at 60 a second, `longest` unbroken stretch, `over`
the frames deeper than 5 cm. `went` lines count each animal's strikes and hits.
Look at those too: room that costs attacks makes the game easier.

`clip_lab.blood` crowds animals on purpose, `BLOOM_SCENE=clip:<what>:<seed>`:
`climb reach pair trio maim drop floor mix pack heap watch side front duel`.

What keeps them apart:

- **On a wall**, `Game.wall_berth` (`body_room.blood`) gives each hinge its own
  place, 1.52 m times the sum of their sizes, shared evenly round the player.
  `Game.crowded_out` gives back the few centimetres of reach that costs.
- **On the floor**, each animal is a few upright drums (`Mob.drum`), limbs and
  long arm included. `Game.room_for` lets nobody walk further in, and whoever
  is not attacking steps aside, also out of a charge that is being wound up.
  Give a new animal its drums there. The dam has none. A shoulder has two for
  the fists ahead of it, and one moves round with the fist it strikes with.
  A body held up on the thorns is in the way as well.
- **A hinge's own arms** (`hinge_clear.blood`): elbows and free hands go round
  its face, trunk, other arms and neighbours, kept from tick to tick. Another
  hinge is met bone by bone (`Game.bones_beside`), thumbs included. The head
  leans out of its own hands' way at once (`face_aside`). A hand on the wall is
  never moved, but on the floor one is set down beside a neighbour's. New holds are taken clear of the other hands.
- **An animal's own feet**: `feet_apart` (`creature_hide.blood`) lets no foot land
  on another. In `charge_pose` and `charge_leg` a foot or fist skids out when the
  body is thrown down on it.
- **At an edge**, `Game.off_the_edge` leans the body in and `Mob.feet_in` brings
  in a foot with no floor under it. Never hold the body back there: some ways
  are narrower than the animal, and it wedges at its own doorway.

`body_room_tests.blood` holds all of this, two whole heads above all.

## The dam as it is now

Since round 2 the dam is no longer the 373-tissue animal the tables above call
"present". Its parts, in the order they were laid down:

| File | What |
|---|---|
| `dam_stone.blood` | the four slabs, brow and iron: corners, cracks, chipped edges |
| `dam_frame.blood` | how slabs, back and head hang together, and where it looks |
| `dam_flesh.blood` | hide, legs, fists, neck |
| `dam_core.blood` | the heart: in the furnace when it is thrust out, in either wrist when that is sprung, and the ember of it at rest |
| `grip_drawing.blood` | the torn thumbnail of the hand that crosses the floor (`nail_flesh`) |
| `dam_break.blood` | what a lost wrist costs it, as numbers: how far each slab slips, how it stands |
| `dam_wreck.blood` | what shows there: rope ends, poppies, the hole in the back, rubble, the leak |
| `dam_gate.blood` | the gate: square bent bars, how they tear, the stumps left in their sockets, the five pieces that fly |
| `dam_fall.blood`, `dam_flood.blood` | the collapse, and the lake that comes over with it |
| `dam_lake.blood` | that lake as one joined sheet over slabs, shoulders and head |
| `dam_burst.blood` | the head breaking open at the kill, and the front of the flood at daylight |
| `dam_ride.blood` | how the outrush carries the player back to where the fall can be seen |
| `dam_ground.blood` | the floor ripping before a hammer blow, and its pieces after |
| `dam_splash.blood` | blood thrown by a blow, and the swells before the ground slam |
| `safe_road.blood` | the raking fire's floor: the road of roots and leaves where it will not reach, and the poured iron beside it |

**The heart is one animal of its own**, a `Heart` drawn by `Draw.pelt` in its own
frame: two chambers, two crumpled ears, a point, six burning splits that open at each
beat, and vessels that end in the iron or in the meat of the socket. `heart_flesh`
takes the same list at any beat and size. The wrists show its side through the cut
(`banked_core`).

**The crossing hand is the forefoot, opened.** `toe_rake` says where each finger goes
on the floor and `toe_reach` where it is thrown open, high up (`DamStep.aloft`);
`dam_rake` lays what a foot does not have: cords, knuckles, claws, webs, a wrist. On
every other pose they are laid too, but smaller than a pixel. In the pose the skin was
painted in (`DamStep.painted`, `Grip.age` under 0) they have their full size, or
their texture would be one flat colour.

**Damage has a clock.** `Mob.gave[k]` is the seconds since wrist `k` broke. Every
break, slip and stream is worked out from it, never stored, so any moment can be
filmed or tested by setting two numbers. Only the picture reads it.

**Its own clearance check** is `dam_clash.blood`, stricter than `body_clash`:
daylight between limbs, head and stone, and nothing below the floor. Poses come
from `dam_tour.blood` in five parts: hammer, rakes, thrown head, breaks,
collapse. `body_tests.blood` runs all five.

**The kill has a clock too.** `FAILING` (3.9 s) is the time from the last shot to
daylight, and `g.victory` counts it up from below zero. The legs land at
`FIRST_LEG` and `SECOND_LEG`, both held by the same clock. Change one and look at
all of them, and at cue 10 of `score_slot` (`audio_score.blood`), which holds the
music back until the garden is in.

**The ride** is worked out once, at the kill, and never again: `plan_ride` tries
swells, waits and turns, walks each whole way against crates, ramps and walls, and
keeps the gentlest clear one. Whoever already stands far enough back is not moved.
`ride_tests.blood` holds speed, jerk, stopping and clearance from stands all over
the floor. The view starts on the dam, and the mouse takes it back at once.

**Wounds are solved only where they are.** Before any skin is coloured,
`cover()` (`native/flesh.c`) finds the depth of the skin with its holes in it:

1. Squares of skin no wound can reach are laid down as they are
   (`flesh_veil.frag`). `flesh_cell.comp` sorts out the others, the loose ones.
2. For each pixel the nearest loose square is found without solving it. Those
   pixels are gathered into a list and solved together (`flesh_solve.comp`).
3. Where that square turned out to be a hole, every other loose square on the
   pixel is solved side by side and the nearest one that holds is kept.
4. The answers are laid down as depth (`flesh_lay.frag`).

`muster` (`flesh_cut.glsl`) keeps it cheap: a short list of the tissues near the
ray, taken again when the ray leaves its reach. The rule for what is cut away
stands once, in `flesh_rule.glsl`. Once the dam is dying its head wounds are not
drawn, since the burst covers them.

**Colours that are switches** (`shaders/lit.frag`, all on `web` patches):

| Material, colour | Draws |
|---|---|
| 24, `0xffffff` | falling water; `0xffff90` is its torn leading end |
| 24, blue from `0xc8` with green under `0xff` | the joined lake. Blue is `0xc8` plus the column, green is 13 times the row plus how full it is, so the fall runs down the sheet however it is turned. Red `0xff` is the sheet, `0xfe` the torn skin over it |
| 24, blue 0 | the jet out of the head; red is the lane from 1, green the place along it and how clean it is |
| 44 (`GROWN`) | the road of leaves: red is how far out a piece starts, green how lit it is, blue what it is (`0xff` leaf, `0x80` root, `0x40` petal) |
| 45 (`MOLTEN`) | iron on the floor: red is the lane, green which length of it, blue how hot |
| 40 (`STEEL`), blue `0xff` | iron with the fire in it: red is how hot one end of the piece is, green the other (`forged` in `dam_gate.blood`) |
| 27, `MIST_TINT` (`0x9db0b8`) | spray as thin wisps instead of round puffs (`shaders/steam.frag`) |
| 17, blue 0, green under `0x80` | a sheet of blood in the air; green is how torn |
| 17, blue 0, green from `0x80` | froth; the `a`-`b` edge is the crest, green above `0x80` is how much has gone |
| 17, blue 0, red under `0x33` | thin blood drawn along a floor (`dam_ground.blood`) |

**The lake covers all of it.** From 3.5 s `dam_lake` leaves 2.2 m of room round
everything it runs over, because its lengths are metres apart and a corner between
two of them would stand out of the water. Its last row always goes into the pool.
The flowers on the wreck go under as it comes, and at `LAKE_COVERS` the wreck is no
longer drawn at all.

**The wood stands up in order** (`tree_growth.blood`): trunk, boughs, twigs, then
leaves, each part from where it joins and none of them stretched. While the garden
is baked each part gets the metres of wood between the root and itself, packed in
front of its taper in tenths; `mesh.vert` compares them with how far the front has
got. Read a garden part's taper with `Instance.thinning`. A tree where the lake
comes down waits until the water has passed its foot (`under_lake`): change the
lake's fall in `dam_lake` and change it there too.

**The hide** is bare skin over muscle, never strands: anything long, thin and
parallel on it reads as hair at 30 m. Folds carry the shape. On them sits one
layer of pebbles (`pebble` in `shaders/flesh.frag`), each tilted its own way, so
the light breaks into small separate glints. Cords show only where a limb
strains. Take screen derivatives before a `?:`, never inside one.

## Standing in water

`water_contact.blood`. Each footfall that is heard in water leaves a `Ripple`, by
the weight of that step; each limb in the water now is a dent that pushes water
ahead of it. Both go to `lit.frag` as `stirs`, 24 at most and none beyond 42 m,
where `disturbed` bends the skin of the water itself, mirror included. Only the
torn collar, the drops and the mist are drawn as things. `Game.water_at` says how
deep it is anywhere; `Game.lands_at(p, load)` is the call for a weight put down:
rings in the wet, dust in the dry. Only the picture reads any of it. The fast race
is too broken for its rings to show.

## Looking at it

`BLOOM_SCENE=ford_<kinds>` puts animals `0`, `1`, `2` in the pool under the winding
house. Add `bare` (no gun), `near`, `walk` (the player wades), `kill`, `dry`, or another
place: `river`, `race`, `dam`.
`BLOOM_SCENE=look:3:<x>,<z>[,<pitch>[,<yaw>[,<height>]]]:<what>` stands you that far from the dam,
with `rise0`..`rise9`, `hammer`, `crush`, `spread` or `cast`, `hammeraside` for a blow on someone else,
`lefty`, `righty` or `both` for lost wrists, `...breaks` to lose the last one now, `bothgate` and `castbothdying`. The other animals
use `look:<kinds>:<set>:<what>`, described at the top of `look_lab.blood`.
`BLOOM_SCENE=kill:<x>,<z>[:left|right|bridge|jump|dash|look|down]` puts you that far from the dam and
kills it at second 3.0, with the ride, the collapse and the garden after it.
Shaders are read from `./shaders` at start, so material changes need no build.
Always set `SDL_VIDEO_DRIVER=offscreen`.
