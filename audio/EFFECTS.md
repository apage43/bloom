# How the effects were made

`python3 audio/effects.py` rebuilds the first table and the walking dam (numpy and ffmpeg; `python3 audio/effects.py kill` rebuilds one). Output is mono 48 kHz Ogg Vorbis, highest peak -0.3 dBFS. Names and routes are in `sound.blood`, `cues.blood` and `world_sound.blood`. Numbered files are variants. Running hands, ordinary hits, short root splits, wet strides and the two busiest boot surfaces have six each.

Three kinds of material go in:

- **Synthesis**: filtered noise, gliding bands, decaying thumps, short cracks, grains and small resonant bodies, all written in `effects.py`. No melodic or tonal material.
- **Bloom's own effects**: the originals that were reworked are kept unchanged in `takes/` (`gun`, `gun2`, `gun3`, `rack2`, `dash`, `meat`, `bone`, `sprout`). `slam`, `haul`, `cable`, `vine` and `sun` are read from this folder.
- **Generated takes**: the other files in `takes/`, made with Codex's sound plugin for effects only. The first set was chosen from `bloom-sfx/review/`, whose `index.md` holds its prompt and edits. No Codex or GPT model was used for music.

| File | Take (number in bloom-sfx) | What was done |
|---|---|---|
| rush | A3-claws-paving-2, A8-cord-stone-drag-2, A4-ribcage-joint-strain-1, E1-closed-mouth-grunt-2, -4, -5, leg-sweep-3 | claws set, fists drag off the floor, ribs open 0.10 to 0.28 s, held grunt, kept 3 dB lower than it was. No landing: that is `drop`. For an attack from 5.2 to 8.6 m (`shoulder_tell` in cues.blood) |
| jab | A3-claws-paving-2, N3-A7-1, A4-ribcage-joint-strain-1, A8-cord-stone-drag-2 | the same attack from under 5.2 m: claws set, the hide jerks tight, two joints. No voice |
| heave | A3-claws-paving-2, A8-cord-stone-drag-2, N3-E3-2, A4-ribcage-joint-strain-1, A5-effort-breath-1, E1-closed-mouth-grunt-5 | the same attack from over 8.6 m: two fists dragged in, three slow joints, one breath |
| drop | field-palmstone, field-pavers | Dry palm and fingers together on the loaded crouch at LANDS or on the ledge. The gun tail, reflections, breech and steps yield through the 142 ms contact. |
| palm, pad | A1-palm-stone, A3-claws-paving-2, field-palmstone, field-pavers, field-litter | Running hands have six contacts including three with slipping grit. The soft pad still has three. |
| fan | E6-level-wet-inhale-2 and -4, A10-hot-liquid-stone-2, A7-hide-stretch-2, kill-rupture, A5-effort-breath-1 | Same intake through 187 ms, then a full, choked or short breath. Swallows stay at 0.17, 0.30 and 0.38 s. |
| cough | A6-wet-cough-1..3, kill-rupture, flesh | the throw, cued when the mouth opens; three splats behind it |
| trip | A3-claws-paving-2, A8-cord-stone-drag-2, E7-taut-tendon-squeak-1..3 | feet dig, then three uneven pulls on the cord with silence between |
| lash | foley-hemp, world-cinch1, foley-cord | One loaded creak from 52% of wind-up. Quieter pulls at arrival, with no release. |
| drag | A3-claws-paving-2, A8-cord-stone-drag-2, foley-hemp | A continuous scuff during the sweep. No second attack while the cord is intact. |
| reach | A9-claws-iron-grip-1, A9-knuckle-elbow-cracks-1, -3, A8-tendon-lock-1 | nail 0, elbow 0.21, sinew 0.34, knuckle 0.55 s |
| grab | A9-knuckle-elbow-cracks-1, leg-sweep-3, A8-tendon-lock-1, A9-claws-iron-grip-1 | the swing: joint 0, skin 0.06, tendon 0.31, claws 0.43 s |
| crawl | none | rumble, grit and one knock |
| meat | A11-hide-perforation-1, -3, flesh, field-palmstone, N3-C2 | Six brief punctures, alternating a soft pad and a wetter slap. Contact follows the trigger by 24–31 ms. Before victory, a live hit fades by 114 ms. Repeated hits fade by 84 ms. Only the kill tears and lands. |
| stagger | A11-cartilage-buckle-1, E1-closed-mouth-grunt-2, A8-cord-stone-drag-1, A1-palm-stone-2 | Gristle buckles. In combat the mixer keeps the first 160 ms, shortened to 118 ms for a flurry. |
| kill | wall-tear (02-projectile-fan-2), field-clod, foley-strike | A single wet tear at the wound. Weight hitting the floor is a separate cue at the fallen body. |
| iron | pellets-iron-1 (08) | Full plate resonance on metal. |
| seed | none | shell off a flower: stem, husk, one seed rattling |
| gun | shotgun-sub-1 (10) | own `gun`, long boom 4 dB down, new edge and thump in the first 30 ms |
| rack | rack-pull (own old `rack`) | grip, rails 0.14, shells 0.36, guides 0.56 s |
| last | last-shell-1 (12) | open action rattling; layered over the gun |
| blunt | foley-strike, field-palmstone | Two close bag blows layered into one low contact, with enough palm for small speakers. Six variants. On health loss, hold the impact on the side struck for 154 ms and lower competing effects for 111 ms. |
| burn | foley-strike, field-palmstone | Three faster contacts when struck by spit. |
| whip | foley-strike, field-palmstone, foley-cord | Three dry impacts with a short fibre edge at the shins. |
| passing (17) | foley-vent, field-bucket | A spit clump passes within 3.4 m of the ear. Three short hisses, at most one per 120 ms. |
| dam-breath | dam-first-breath-2, -3 (13) | two takes under synthesised throat noise |
| dash | none | own `dash` without its 120 ms run-up |
| surge | sluice-break-1 (20), thick-wave-2 (23) | the rush behind an animal's spit; the flood uses `front` |
| stir | field-pavers, field-trench, dam-fault, field-litter | Loose paving knocks against its neighbour before the slab breaks through. |
| break | E3-masonry-burst-4, -5, E3-slab-grind-crack-3, pellets-stone | stone giving way. Everything has fallen by 0.44 s, before the body behind it lands. Only the nearest breach uses it |
| slam-stone | A1-palm-stone-, N3-A2-2 | a fist on stone |
| haul-body | N3-E3-2, E1-closed-mouth-grunt-, N3-A7-1, N3-A4-1 | its weight over an edge |
| grit, scrabble | pellets-stone-2; wall-ambush-3 | shaken off a back; knuckles hunting for a hold |
| rattle | field-choke, field-drive, field-bucket | The first pipe coughs against a closed mouth, spits and vents under the bolt. |
| spit | E4-grate-drop-stone-2, N3-C2-1, -3, -4, kill-rupture | the next pipe of the line: two closer, lower knocks, a held moment, one mouthful spat |
| grate-over | E4-grate-drop-stone-1, -3, E4-iron-grate-rattle-3 | a floor grate torn up, over, and flat at 0.42 s |
| splat | E5-folded-hide-drop-1, -3, kill-rupture, kill-2, flesh | a folded wet body landing face down |
| ribs | dam-first-breath-1, E7-tendon-snap-3, E2-single-rib-crack-, N3-A7-1, N3-A4-1, E6-level-wet-inhale- | four ribs let go, one breath in |
| boil | E8-water-sheet-drain-3 slowed, E8-thick-water-heave-5, channel-1, kill-rupture | thick water lifted from below |
| shed | sluice-break-2, channel-2, E8-water-sheet-drain-1..3 | water running off a back |
| snap | world-pluck1–3, field-roots | One 46 ms break at the knot, cued 42 ms after severance. Only damage to a surviving cord rasps. |
| bolt | E4-grate-drop-stone-2 | one bolt head shears; a single dead knock |
| claw | A9-knuckle-elbow-cracks-1, A9-claws-iron-grip-1, leg-sweep-3 | elbow goes over, claws take the wall |
| plank | B3-loaded-wood-settle-1, -2, B3-thorn-hits-6 | boards shouldered twice from behind, a nail starts to draw |
| splinter | B4-flower-stem-snap-1..3 slowed, B3-loaded-wood-settle-1, B3-thorn-hits-7, E3-masonry-burst-1 | five boards go, then come down one by one from 0.33 s |
| door | B3-thorn-hits-6, E4-grate-drop-stone-3 | a locker door flat on the deck, its far edge bouncing once |
| ladder | E4-iron-grate-rattle-, N3-A2-1, E4-iron-grate-rattle-3 | three uneven knocks on rungs below an edge, before a hand shows |
| tile | E3-masonry-burst-5 | the last big slab: a dry knock and one bounce |
| bend | E3-slab-grind-crack-1, E4-grate-drop-stone-2, B5-steel-block-slide-3 | an iron strap resists, folds, lets go at 0.43 s |
| crumble | pellets-stone, E3-slab-grind-crack-3 | a breach further off, behind a nearer one: no low end, no tail |
| load-dry | N3-A2-1, N3-A2-2, N3-B3-1, N3-B3-4 | a palm with the body coming down on it, dry stone; the nearest arrival only, on the frame of the pose |
| load-fall | N3-B3-1, N3-B3-2, N3-B3-4, E5-folded-hide-drop-, N3-A4-1 | chest and face down flat, dry |
| basin | N3-D6-1, N3-B3-2 | the same into standing water |
| wade | N3-C2-4, N3-C2-3, N3-C2-1 | one hand or foot through a hand's depth of water |
| grip-iron | N3-A9-2, N3-A2-1, N3-A9-1 | a hand shuts on the yellow loop and pulls it out of true |
| bow | N3-D7-3, B3-loaded-wood-settle-, B4-flower-stem-snap- | one board bends under a fist and breaks at 0.34 s |
| strip | B4-flower-stem-snap-1, B3-thorn-hits-7 | the last board kicked loose; lands at 0.36 and 0.47 s |
| sputter | pressure-vent-1 | jets running out of pressure, spits further and further apart |

Takes named A, B or E and a number come from bloom-sfx-2/review. They follow the
listening grades given to that folder: nothing graded C is used, and a take
graded B is only cut from inside the window the listener named. The body's beats
are cued one at a time from body_beats.blood and arrivals*.blood, on the frame
the pose reaches them. A stagger or a kill stops whatever that animal was
saying (`from_a_body` in cues.blood).

Takes named N3 come from bloom-sfx-3/review, under the same rule. `slam-stone`,
`haul-body`, `ladder` and `ribs` were rebuilt from them so that dry places sound
dry; one `ribs` in three has no breath. While `load-dry`, `load-fall` or `basin` sounds, loose rubble within
9.5 m drops to 0.3 of its level (`Mixer.accept`), and rubble that starts within
0.25 s after it to 0.45. The nearest of those contacts, within 15 m, also has the
music lean back 3.5 dB for 0.16 s, recovering over about 0.3 s, at most once in
2.2 s (`LANDING_REACH`, `LEAN`). Contrast makes the weight; the hits are not louder.

The visual beats these times match are constants in `reckoning.blood`, `breach_fall.blood` and `weapon.blood`. Change both sides together.

## The thorn cast

`python3 audio/thorn_effects.py` builds these using the planting and runner layers in `effects.py`, `takes/field-*`, `takes/thorn-*` (cut from `bloom-sfx-2/review`, and from `bloom-sfx-3/review`, marked N), our own `meat`, and synthesised cracks, wood and stone. Ids 96–106 are named in `thorns.blood`. Every sound is something seen breaking, dragging, creaking or landing at that moment: no sweeps, no air, nothing pitched. The picture's times are the constants at the top of `thorns.blood` and in `thorns_hand.blood`.

The eruption is the only explosion. The tip crosses the floor in up to three bites. The tip flexes once. The two moving splints stay light and stop as soon as the grip closes. Outer canes keep their original route. On a cast with room to run, the plant and first break each lower the score for about 140 ms. The mixer briefly lowers the report during the moving tip and fixed grip. After it the flesh, the first ring, the rubble and the leaves each have their own moment. A sound with a moment of its own later in the hedge's life goes through `Thicket.later`.

| Cue | Takes | What is seen |
|---|---|---|
| thorn-tear | foley-hemp, field-fibre, foley-oak | The travelling strain starts at 18 ms and the wood catches at 95 ms. Even the shortest cast has the strain. |
| thorn-rip | foley-oak, field-pavers | One stone rocks under the tip. |
| thorn-splint | world-cinch1, field-fibre, field-roots | Six dry 84 ms splits for the second and third bites and the outer canes. |
| thorn-grille | C1 grating, field-trench, field-roots, field-shunt | Roots lift the grille. It rattles back in the frame at 0.062, 0.108, 0.140 and 0.162 s. |
| thorn-hold | foley-oak, foley-hemp, thorn-cracks, world-cinch1 | Wood catches at 0, hemp and wood at 120 ms, bare hemp at 240 ms. The gun tail stays low through the last 45 ms of quiet before the unchanged floor crack at 360 ms. Three variants with identical timing. |
| thorn-burst | E3 burst 1, 4, 5; N B3 1, 4 with N A4 1 on the edge | the floor breaking: low and short, clear of the flesh at 0.034 and of the ring at 0.12 |
| thorn-pierce | N D7 wet strands 3; E7 snap 1, 3; own `meat` | 0.034 s after the stone, three catches, then the wood stops in it; nothing under 150 Hz. Neighbours are run through 0.052 s after the first and are heard then, three at most |
| thorn-lodge | N B3 1, 4 with N A4 1 | the same beyond 16 m: a stake going in, nothing wet |
| thorn-roll | N B3 1, 4 with N A4 1; B2 stems; E7 snaps | the first ring, 0.12 s: five dry canes and their chips, once from each end of the ring, 0.034 s apart |
| thorn-settle | synthesised | from the second ring, 0.34 s: three heavy lumps at 0.14, 0.24, 0.34 and their crumbs, then nothing |
| thorn-leaf | B2 petals 1, 3, leaves 2; N D9 cinch 1 | up to five flower heads in front of the player, each at the moment it is half open (`Spine.opens`) |

For a quarter of a second after the burst a gunshot gives up what it has below about 190 Hz (`heave_at` in `audio_mixer.blood`), so the floor owns the low end without being louder.


## The ground, the machines, the water and the dam

`python3 audio/world_effects.py` builds all of these in about ten seconds. The `CUTS` table at its top names the recording behind every `takes/world-*.ogg` and the seconds of it that were graded fit to use; `--cut DIR` recuts them. The recipes hold the moments inside each sound, and `world_sound.blood` decides when they are heard. If nothing on screen would make a sound, there is no cue.

Every sound is a row of the table in `sound/sound_list.blood`; its number is its row, looked up by name while the game is built, so the ids in brackets below are only where each one stood when this was written. A cue can have up to six takes (`PER`, `takes_of`); footsteps on stone and grating use all six, and a take never follows itself. A new row can go anywhere in it.

| Cue (id) | Takes | What is seen |
|---|---|---|
| step (4), grate (5) | own old steps; C1 grating 1, 2, 5 | heel then ball, never the same distance apart, one leg heavier. Bright grit or a bright bar is on one take of six |
| scuff (160), flex (161) | own steps; C1 grating 5, 2, B3 settle | the sole twisting when the heading turned since the last step; a loose panel of a span going down on its beam as it is stepped onto, always the same ones |
| plate (108), film (109), ankle (110) | N D3 plate 2, 3 with C1, N C3 film 3–5, N C2 ankle 1, 3, 4, 12, field-strides, field-bucket | Solid deck, a red film underfoot and six slaps of a boot through water. |
| drip (133) | N C3 film 3, N C2 ankle 1 | under two ordinary steps after leaving water |
| brush (111) | C5 shins 1–3, B2 | over any step taken inside a planted bed |
| push, land and -iron, land-wet (128–132) | C4 landings 1–3, own steps, N C2 | leaving the ground and meeting it; loudness follows the speed of the fall |
| breech (45), breech-soft (166), pluck (107) | world-stop1, foley-pawl, B4 stem 1–3, D9 husks, B4 seeds | Bolt seats, catch at 34 ms. Softer over remaining shells. Flower still gives stem at 0, husk at 50 ms, seeds at 120 ms. |
| growth (44), growth-small (139), sprout (13), topple (157) | B2 stems, leaves, petals; D9 husks | the first stem standing, 0.47 s after the body lands: dry fibre, then leaves and petals flicking open further and further apart; nothing wet, nothing under 260 Hz. Only the largest of a cluster gets the long one (`stand_up`). A shot pod; a bed whose floor went |
| ding (134) | E4 drop 1, rattle 3; D3 latch 3 | a target struck; what it moves answers from where that is |
| gate (56), grille (137) | D3 latches, D2 slams, D1 chains, N D9 cinch, field-shunt | The lift ends with a hard stop at 0.724 s. Gates 1 and 5 are held by plants, the rest hang on chains. |
| slab-run (135), slab-stop (136) | D2 hinge, cable, slams; B5 bolt | the pump's slab: pressure, piston 0.18, hinge 0.40, cables 0.75; its stop is its own cue |
| clutch (138), wheel (57) | field-pawl, field-shunt, field-chainstrain, field-hatch, world-slam1, field-brake, world-stop3, D4 paddles | The weight checks at 0.42 s and axle catches at 0.66 s. A knock at the wheel’s lowest point, stronger for the eight full buckets. |
| sluice (58), drain (140), seal (12) | E8, D4, N D7 rope 3 | a board out of a race; a floor of water going down once; a plug off a pipe |
| coil (59), launch (60) | N D3 plate 2, 3, D3 spring, latch 1; pressure-vent-1, E4 rattle 3 | the plate going down under the boots; from 0.045 s the pressure under it let go, only ever getting duller. It stays at the grate while the body leaves |
| gust (141) | N D5 wind 1 and noise | in flight above the works, on the open crest, and twice at 0.70 and 1.58 s after a vent, once its petals are going by |
| front (142) | D4 paddle 2, D6, E8 | the flood's head at the seven places something stands in its way (`flood_stop`), and a ring of the dam's breaking round the player |
| dam-step (51), wall-back (162), wash (163) | N D6 1, D6 1; E3 burst 5; N D4 beds, E8 drain | the displaced pool; the far wall answering 0.15–0.25 s later, without its edge; the water climbing the far side from 0.6 s (`great_step`) |
| dam-wind (52), spike (144) | E7, D7 ribs, E1; N B3 1, 2, 4 | the furnace loading before the rake, then separately the hammer’s stakes in 0.85 s |
| throat (147), spines (164) | N D4 beds, E8 drain, N A7, D7; D7 ribs, E3 grind, N A4 | before a ring: water drawn in and hide stretched, three different mouthfuls, no voice. Before a salvo: dry plates standing up. Both lower when it is behind the player (`regard`) |
| ring (143), rake (145), steam (165), bind (54) | E3, N D6, foley-vent, dam-first-breath-2/3, world-jet3, field-choke, world-grate1/2/5, A10 hot liquid, N D9, N A7, B2 | Each moving crest keeps its spray through the wrist break. Furnace exhaust follows the first warning threads at LETS_AIR. The lip keeps its first splash and recedes as it passes the player, faster under the open gate. Nearest slag gets flow-burn until the pool puts it out. Vines tighten until 1.05 s. |
| outlet (35) | field-choke, foley-vent, world-jet3 | Three low 136 ms bursts from the side mains. A short tail leaves the opposite furnace clear without moving the attack. |
| fluid (63), solar (55), erupt (62), poppy (146) | D4 jets; D9, B2; E3, B1; B4 stem 2 | other outlets, the giant sunflower's dry husks fanning out, the plant through the dam, one stem let go and two folds of paper |
| paddle (167) | D2 hinge, E3, E4 | the salt wheel on the skyline putting a board into the crust every three seconds; only between fights |

### The walking dam

Run `python3 audio/effects.py dam-fall wrist shoulder-tear bars floor-split hammer wet-slap head-jet root-ride main-burst legs left-fall right-fall lake-left lake-right lake-drop` to rebuild this group. The mono 48 kHz `takes/dam-*.flac` reels preserve the original time offsets. The stereo WAVs and prompt index live in `bloom-archive/sound-takes/boss/`. Names prefixed with `world-` refer to existing cuts from the table in `world_effects.py`. All layers below are cuts of Sound effects, with no generated tones or looping beds.

| Cue (id) | Takes | Timing and source |
|---|---|---|
| wrist (168), 3 variants | fault, crush, world-burst1/4/5, slip, boulder, mason, sink | Wrist gives, the load catches at 0.27 s, then loose stone bounces out to 0.73 s. |
| shoulder-tear (169) | world-tear1, slip, world-grind3, sink, slap | The right shoulder tears from 0.10 s after the second break. Flesh catches it at 0.54 s. |
| bars (170) | plate, rivet, bars | The centre bar and two pairs shear in the first 80 ms, starting 0.46 s into the second cast. A short iron groan ends as the gate opens. |
| floor-split (171), 3 variants | world-burst1/4/5, slip, fault, crush | The floor at the hammer target takes the load. Seven splits from 0.19 to 1.30 s with shorter gaps. Priority 6 through all 1.42 s. |
| hammer (172), 3 variants | boulder, mason, sink, crush, puddle, pool, raft, world-foot1, quarry | Concrete and shallow water at contact, then a second crown at 0.09 s. The old stakes play underneath. |
| wet-slap (173), 3 variants | slap, puddle, raft | Wet weight under the first ring. The two rows of feet land 50 ms apart. The echo ring has no feet. Water under the bridge uses root-wash. |
| dam-fall (53) | bars, plate, rivet, pipe, sink, flume, breakwater | The mouth at the last shot. Iron curls in 70 ms. Water punches through it and the short attack clears. |
| head-jet (174) | jet, flume | Spray builds through 0.14 s. The core breaks up before the last spray at 2.70 s. |
| root-ride (175) | raft, surf, world-tear3 | Local only when carried. Roots part, then foaming water underfoot peaks in the first second and runs out by 2.42 s. |
| main-burst (176), 3 variants | pipe, fault, crush, jet | Five pipe mouths at the times and positions in `burst_plan`. A pop, then a short broken stream on each side. |
| legs (177), 3 variants | world-ribs1/2/3, world-burst1/4/5, slip, world-tear1/2/3 | Legs buckle left at 0.72 s and right at 1.92 s. Grit rolls off the moving load. |
| left-fall (178) | boulder, world-burst4, pool, slip, mason, sink, quarry | First landing at 1.50 s. The chips fall 238 ms later, leaving the fifth main at 1.60 s clear of their attack. |
| right-fall (179) | sink, crush, mason, world-burst5, pool, slip, boulder | The rest of the load lands at 2.75 s, then grinds to a stop before daylight. |
| lake-left (180) | sill, white | Water reaches the sill at 1.62 s, opens out at 2.70 s, draws back in the mix around daylight at 3.90 s. |
| lake-right (181) | surf, sill, jet | Independent breaker and spray on the opposite bank. Both banks recede into the last plunge. |
| lake-drop (182) | breakwater, pool, surf, white, raft | From 4.95 s, one broad collapse into the pool with a short wash after the sheet disappears. |

## The working hall and the water underfoot

Sound generated 17 effects reels for this pass. The stereo originals, prompts and listening notes are in `bloom-archive/sound-takes/round-2/`. Each `takes/field-*.flac` is the full mono 48 kHz working copy of the matching WAV. The three builders share layers in `effects.py`. Rebuild this pass with

```sh
python3 audio/effects.py stir rattle locker pipe-flop span-tear bucket-spill bearing valve plunge ford palm meat left-fall
python3 audio/thorn_effects.py thorn-tear thorn-rip thorn-splint thorn-grille
python3 audio/world_effects.py clutch ankle
```

| Cue | Takes | What is seen |
|---|---|---|
| span-tear (183) | world-hinge3, field-chainstrain, dam-plate, dam-rivet, field-shunt, field-litter, dam-quarry, dam-mason | Hinge and chain take the load. The smaller slam follows at 0.18 s, then a hard stop at 1.045 s. |
| bucket-spill (184) | field-bucket, dam-raft | The first load reaches the channel at 0.52 s. The two steady streams take over as the middle sheet runs out. |
| bearing (185) | field-drive, field-hatch, field-pawl, field-brake, world-grind, field-shunt, dam-sink | Each opposed slide reverses at its own end of the stroke. The stop gets stronger between 61 and 16 m. The same seal travel as in `lantern_motion` advances the crank. |
| valve (186) | field-drive, field-choke, field-pawl | Each barrel exhales as its vent opens, 0.62 radians before the slide reverses. Only heard inside the visible steam range. |
| plunge (187) | field-belly, field-strides, dam-pool, dam-puddle, field-bucket | A fall into the sump. Landing speed brings up the player’s splash. A nearby plunge gets 200 ms clear of the full gun report. An animal leaving a ledge scrapes while crouching and splashes on pool contact. |
| ford (188) | field-strides, field-palmstone, dam-puddle | Six separate wet contacts as weight passes from side to side, only inside the shrinking footprint in `basin_water`. |
| locker (189) | field-hatch, field-pavers, field-shunt | The boxed frame jumps against its brackets before the boards break. A wall panel still answers in wood. |
| pipe-flop (190) | dam-slap, field-strides, dam-puddle, field-bucket | Wet hide hits the ramp on the slap frame. The load behind it is a separate cue. |

### The dam's teeth and the thorns

Finished takes from `bloom-archive/sound-takes/dam-round-2`; their recipe and prompts are there. Times are from the start of the cue.

A fist that misses uses the same spring, 0.3 s after its landing. The nail catch sounds at the hand and the moving teeth answer at the wrist.

| Cue | Id | Level, reach | On the picture |
|---|---|---|---|
| shut-bone, shut-iron | 94, 95 | 0.89, 45 m; 0.85, 49 m | starts as the teeth or bars move; the last one seats at 0.20 s |
| stop-bone, stop-iron | 123, 124 | 0.98, 36 m | a shot into a shut wound, once a shot, instead of the flesh hit. Three takes, never the same twice running |
| spring-bone, spring-iron | 125, 126 | 1.16, 64 m | Two foley-pawl contacts at 0 and 131 ms over teeth-spring-bone or teeth-spring-iron. Keep teeth-spring-fire at −14 dB behind the opening. Three variants per material. |
| fist-catch, fist-hold | 127, 191 | 0.88, 49 and 37 m | together, on the hammer's landing |
| fist-free | 85 | 0.94, 48 m | the fist tearing loose; it ends the hold |

All sit below the hammer's warning. The spring is not made louder to get through rapid fire. For its two cracks and the burst the tune gives 5 dB and the gun and lesser effects 6 (`SPRING_LEAN`, `spring_at` in `audio_mixer.blood`). When thorns catch the fist the spring comes 0.35 s after the catch, so the two are heard one after the other.

A warning's first 0.12 s take 5 dB off the gun, gone by 0.22 s: one that begins on the tick of a shot is let through it. As the crossing palm lands it scrapes (`FX_DRAG`), and air (`FX_GUST`) follows it past the runner.

### The checkpoint and the sluice

| Cue | Takes | Source |
|---|---|---|
| gift (34) | world-leaf2/3, petal1/2 | Four leaves overlap in one soft rustle, with three variants. Beds and large gifts share one rustle across contacts within 200 ms. Small recoveries use heal. |
| flow-stone (22) | dam-puddle, field-bucket | Two red jets striking the paving at the feet of their arcs. Each runs through a different part of a 13.32 s bed of irregular contacts instead of the usual close spray. |

Rebuild the changed effects from the existing takes with

```sh
python3 audio/effects.py drop bearing
python3 audio/thorn_effects.py thorn-rip thorn-splint
python3 audio/world_effects.py gift flow-stone
```

### Water

The twin jets and the two sides of the wheel curtain keep more of their level in combat. The chute stays audible from the sump below it until the drain cuts it off. At the dam, both lake crests play across the change to daylight. Two independent falls stay at x = 159 and 201. Their weight follows range and the view back towards the lip. Turning away leaves the softer water under the garden.

`hear_water` in `world_sound.blood` looks fifteen times a second for the nearest water of six kinds (jets, falls, brooks, the pool, the flood's head, a ring of the dam's) and says where it is, how strong, and whether a wall stands between. `audio_water.blood` plays each as two beds of different lengths, 11 to 19 s, whose levels wander separately, so the pair does not line up again for minutes. Within a few metres a third layer of near spray comes in. Loudness falls faster with distance than a voice's: water is something you walk into and out of. The beds are `flow-*.ogg` (ids 148–156), cut into short grains with every recognisable splash thrown away. The old water slot now holds flow-stone. Two fires use the same voices with their own beds (158, 159): the slag in the air, and the split bell over the first road.

### Room in the music

A landing close by takes 3.5 dB off the tune for 0.16 s. A gate, the pump's slab or the wheel's clutch takes 2.5 dB until its first load is over (`machine_hold` in `audio_mixer.blood`). They share one wait, so there are never two dips in a row.

### Contact and direction

Sound supplied six effects reels in `takes/`. The full recordings preserve the offsets in `effects.py`. `foley-strike` has the bag blows, `foley-pawl` the steel catches, `foley-cord` the fibre pulls and releases, `foley-vent` the pressure outlets, `foley-oak` the hollow strikes and `foley-hemp` the rope under load. Rebuild these changes with

```sh
python3 audio/effects.py blunt burn whip drop fan lash drag snap passing spring-bone spring-iron span-tear
python3 audio/world_effects.py gift rake outlet breech breech-soft gate grille wheel
python3 audio/thorn_effects.py thorn-tear thorn-rip thorn-hold
```

Rapid shots and room returns keep their first 78 ms and lose 67% of the tail by 219 ms. Simultaneous kills share one tear within 71 ms. The moving water uses the nearest point on the ring with 36 ms smoothing and a separate splash at each crossing. Each red stream has its own impact on stone.

### The knot, the second stamp and the bridge

Each cue has three variants. Rebuild them and both recoiling ends with `python3 audio/effects.py fray fray-taut fray-last snap twitch recoil second-ring root-wash`.

| Cue | Takes | Source |
|---|---|---|
| fray (192) | foley-cord, foley-hemp, field-fibre | A surviving hit increases fraying to less than 34%. A 172 ms pull starts 38 ms behind the shot. |
| fray-taut (193) | foley-cord, foley-hemp, field-fibre | From 34% to below 67%, the pull shortens to 137 ms and the strand parts 52 ms into it. |
| fray-last (194) | foley-cord, foley-hemp, field-fibre | From 67%, one 106 ms dry pull with the break just 24 ms in. |
| second-ring (195) | world-ribs1–3, world-hide2, world-grunt5, world-drain1–3, world-joint | A 540 ms heave at the chest starts with the second lift, 140 ms after the first ring. The feet hang for 120 ms before stamping. Death cuts the effort short. |
| root-wash (196) | world-churn4, dam-raft, world-drain1–3 | A soft-edged 610 ms spray breaks below the bridge at the roots. No footfall or body contact. |

### Close contact and the furnace

Rebuild the contact, grip and gate changes from the existing takes with

```sh
python3 audio/effects.py drop blunt kill touchdown heal unlatch
python3 audio/thorn_effects.py thorn-tear thorn-rip thorn-hold
```

| Cue | Takes | Source |
|---|---|---|
| heal (197) | world-leaf1–3, world-petal1/2 | The same 157 ms leaf, with narrow bands of the two middle leaves of gift trailing to 239 ms. Each recovery starts another leaf, including the tail. Three variants. |
| unlatch (198) | foley-pawl, field-pawl, field-shunt | One catch as the iron starts to open normally, then the slide of the bars for the rest of the 250 ms. Only a wide opening earns the existing double catch. |
| touchdown (199) | foley-strike, field-pavers, field-palmstone | At TOUCHDOWN (210 ms), a grounded body rolls onto its shoulder where it fell. Water uses ford. Suspended bodies have no floor hit. |

### Severed cords, fire over the deck, the ledge and distant iron

The Sound recordings in `takes/foley-twang.wav` and `takes/foley-elastic.wav` are rubber bands and straps. `foley-claws.wav` and `foley-scour.wav` are claws and rake teeth on concrete. The full reels preserve the cut points. Rebuild the contacts and furnace with

```sh
python3 audio/effects.py heal fan meat fray fray-taut fray-last snap twitch recoil flare clinker ledge chips-wet chips-dry gate-stop
python3 audio/world_effects.py rake
```

| Cue | Takes | Source |
|---|---|---|
| twitch | foley-twang, foley-elastic | The short return, 65 ms. The right end is whipping up at 92 ms of the fall. Three variants. |
| recoil | foley-twang, foley-elastic | The lower return, 91 ms. The long end comes home at the left haunch at 158 ms. Both use the moving pose even when the bodies are lifted by thorns. Three variants. |
| clinker | field-pavers, dam-fault, dam-crush, E4-iron-grate-rattle-2/3 | Dry shell shedding once 1.65 m along each clot’s flight, including the first fan. Six variants. |
| flare | world-flame, world-flame2, teeth-spring-fire, dam-fault, dam-crush | Six tongues of fire. The crust breaks as each clot leaves the mouth. Its flame sounds at the lip of the deck. The first fan, the safe lane and lanes past the edge have no front. |
| ledge | foley-claws, foley-scour, dam-fault, dam-crush, field-litter | The claws grip, slip and scrape as the edge cracks in three places over the 950 ms crouch. Three variants. |
| chips-wet | dam-puddle, field-litter | Three handfuls hit water 300 ms apart. The first falls from the ledge starting 105 ms into the crouch. |
| chips-dry | field-pavers, field-litter | Same flight onto solid ground. Both materials have three variants. |
| gate-stop | field-shunt, dam-sink, field-pawl | A low stop at the red gate when the lift finishes. The metal strike carries through the intervening wall. |

The close rush call opens a gap in the reload and gun decay. The hand plant renews it for 290 ms. The iron shutter clears both the trailing splash and the moving crest under its catch. The outlet keeps the first 140 ms of its warning.

### Reading a run

The log's `t=` starts after the title: add 1.47 s to find the same moment in the film or the captured sound.
