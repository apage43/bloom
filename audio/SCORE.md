# The score

Its source, and how to render it: [music/](../music/README.md).

One piece of music, Bud, in eleven files. A fight plays `bud.ogg`; everything else plays `bud-quiet.ogg`, which is its own arrangement. The aqueduct and the dam have arrangements of their own. Short composed files lead from one to the other. Blade is the high lead. The two walks below use passages where it already rests.

| File | Part in `audio_score.blood` | Used for |
|---|---|---|
| `bud` | `FIGHT` | fights, looping |
| `bud-quiet` | `CALM` | everywhere else, looping |
| `bud-in-a` | `IN_A` | into a fight, then `bud` from bar 1 |
| `bud-in-b` | `IN_B` | into a fight within 6 s of the last (`SOON`), then `bud` from bar 27 |
| `bud-out`, `bud-out-b` | `OUT_A`, `OUT_B` | out of a fight, in turn, then `bud-quiet` |
| `bud-turn` | `TURN` | not played: in the garden it sounds like another fight. It stands in if the low one is missing |
| `bud-turn-low` | `TURN_LOW` | victory, the first time and every repeat on the walk home |
| `bud-low` | `LOW` | fights on the aqueduct (`stage` 1): `bud` sample for sample, with the lead resting. `Director.trade` swaps them on a bar line |
| `bud-dam` | `DAM` | the dam, both wrists: from its first sample under the first blow, looping |
| `bud-dam-gate` | `GATE` | the dam with the gate torn open, to the last shot, looping |

## Swapping the music

1. Replace the files here, keeping the names. 48 kHz.
2. Copy the new positions and gains into the table at the top of `audio_score.blood`: `score_part`, `score_exits`, `calm_start`, `BEAT_LENGTH`, `FIGHT_TOP`, `FIGHT_CROWN`. Positions are samples; `loop_out` is exclusive. `over` is where the next file starts under a door.
3. Update `part_frames` in `audio_tests.blood`, then run the tests and the game. The game prints a warning if a loop or a handover lies outside its file.

`SCORE_TRIM` is the one knob for music against effects.

A missing file never stops the game. Each door stands in for its twin; with neither, the change is a crossfade. The two turns stand in for each other. Without `bud-low`, `bud-dam` or `bud-dam-gate` the fight plays `bud` there. A missing `bud-quiet` becomes `bud` well turned down, and a missing `bud` becomes `bud-quiet`.

## When it changes

- **Into a fight:** on the next beat, 0.476 s at most. The door's first sample is on the beat.
- **Out:** on a bar line. A strong exit if one is within three bars, else a marked exit within two, else the next bar.
- **A fight during the way out:** if the door hasn't sounded yet, `bud` just carries on. If it has, straight back in on the next beat.

`Game.judge_fight` in `fight.blood` says what a fight is. It reads the world and changes nothing.

- **Starts:** a staged bout with three or more animals to come and one within 25 m; any two within 25 m; one animal that has traded blows for 2.6 s; the flood run; the dam.
- **Ends:** nobody within 36 m for 3 s. It waits 5.5 s if the next bout's ground is just ahead, 7 s if this bout still owes animals.
- **Lull:** animals near but no attack or hit for 14 s also ends it. The same animals must then fight for 2 s to restart it.

## Two walks within the action

`Game.score_walk` in `sound.blood` lets the score hear two gaps the encounter counter would otherwise bridge. It leaves the actual fight state alone. The gallery starts on the approach to the ramp while the slab is still locked. The dam walk starts on the exit from the drained chamber and includes the flood, up to engagement. A pack, a sustained duel or an animal already winding up or lunging cancels the request.

From the fight, `Director.leave` goes straight to the quiet piece on the next bar. The gallery prefers bar 9 and the road prefers bar 27. `quiet_entry` skips the last quiet start actually heard, including on retries. A transition cancelled before its first sample spends no entry. The quiet piece runs on its own loop if the player waits.

`resume_band` counts the elapsed samples from the original bar line and rejoins the fight on the next bar at the playhead it would have reached. Arrival at the dam still cuts to the original held silence. No score file, gain, filter or attack time changes for either walk.

## The silences

| Slot | Name | Silence |
|---|---|---|
| 5 | `CROSSING` | up to 60 s of wind. A real fight breaks it, and the silence returns afterwards. |
| 8 | `ARRIVAL` | 4.7 s: the dam's breath and two footfalls. `bud-dam` starts under the first blow. |
| 9 | `HOLE` | 3.5 s from the second cast: about 3 s from the gate opening |
| 10 | `HOME` | 19.1 s of failure and flood, then the low turn. It repeats after 50 s of water and birds. |

`Game.music_cut` picks the slot and `score_slot` says what it does. The last three can't be broken by a fight. Death stops the music; a retry brings it back at another start point. Pausing holds everything in place.

## Checking it

`BLOOM_PROFILE=1` prints every change at exit: when, why, how long it waited and the bar. With `BLOOM_REPLAY=sound`, `BLOOM_SFX=0` leaves only music and `BLOOM_MUSIC=0` only effects. `BLOOM_TRACK=bud-quiet` plays one file from end to end without its loop points.
