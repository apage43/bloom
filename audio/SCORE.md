# The score

**PLACEHOLDERS IN USE:** `bud.ogg`, `bud-low.ogg` and `bud-turn.ogg` were cut from the audition MP3 (`direction-a-bud.mp3`). `bud-low.ogg` is only the full version through a 420 Hz low-pass, 4 dB down. None of the three is a master.

## Swapping in the bud-v2 files

1. Copy the three files over the ones here, keeping the names.
2. In `audio_rooms.blood`, `score_tune`: copy `gain`, `loop_in`, `loop_out` and the exits from `cues.json`. `t.bars(38,4.0,126.0)` fills bar lines from a steady tempo starting at sample 0. For any other set, assign `t.exits[i]` and `t.count` (64 at most, ascending). `loop_out` is exclusive: the sample after `loop_out-1` is `loop_in`.
3. In `score_slot`, ARRIVAL and HOLE both have `start:365714`, a copy of Bud's `loop_in`. Change both.
4. Run the game once. It prints a warning if the table and the files disagree on length.

If `bud-turn` has loop points, set them and drop `rest`.

## Adding a cue for an area

1. Put `name.ogg` and optionally `name-low.ogg` (same length, sample-aligned) here. 48 kHz.
2. `sound.blood`: append the names to `names`, add constants after `BUD_TURN`, and raise the 64 and 192 (three per name) array sizes and `EFFECTS` in `cues.blood`. `audio_mixer.blood`: raise `bank` to match. Ids 36 to 63 are the named effects in `cues.blood`.
3. `audio_rooms.blood`: add a `TUNE_` constant, raise `TUNES` and the size of `Director.tunes`, and add a row to `score_tune`.
4. Point that area's row in `score_slot` at it. If the file is missing, the area keeps Bud.

`start` is where a slot enters the first time. Later returns use a bar line after the place the tune left off.

## The silences

| Slot | Name | Silence |
|---|---|---|
| 5 | CROSSING | up to 60 s |
| 8 | ARRIVAL | 4.7 s: the dam's breath and two footfalls, then Bud returns under its first blow |
| 9 | HOLE | up to 25 s after both casts |
| 10 | HOME | 17.6 s: 2.4 s of failure, then the flood, as before |

Adding a slot means raising `CUES` and the size of `Director.slots`.
