# The music, as source

The scores behind `audio/bud*.ogg`, written in `.mz`, the language of [muz](https://github.com/apage43/muz). Notes, playing, instruments, amps and mix are all text. Nothing here is generated audio.

Each folder is one file of the game's score, by the same name:

| Folder | What it is |
|---|---|
| `bud` | the fight |
| `bud-low` | the fight on the aqueduct, with the lead resting |
| `bud-quiet` | everywhere else |
| `bud-in-a`, `bud-in-b` | into a fight |
| `bud-out`, `bud-out-b` | out of one |
| `bud-dam`, `bud-dam-gate` | the dam |
| `bud-turn`, `bud-turn-low` | after the dam (the game plays the low one) |

What they share lies beside them. `bud.mz` is the score as data: the tune, the riff and the chords. `bud-voice.mz` is how the lead is played. `tones.mz` and `bud-tones.mz` are the instruments and amps. [SCORE.md](../audio/SCORE.md) says when the game plays what.

## Render it

With `mz` built from the muz repository, in this folder:

```sh
mz check bud-dam
mz render bud-dam -o /tmp/bud-dam.wav
```

You also need the instruments, which are not included. muz's [notes on packs](https://github.com/apage43/muz/blob/HEAD/packs/README.md) say where they go.

- **Recordings:** Virtuosity Drums, Karoryfer's basses, VSCO 2 Community Edition and Meatbass, all CC0, and METAL-GTX by Unreal Instruments, which is free to use but not to pass on.
- **Plugins:** OrbitCab for the amps, Surge XT for the lead, and Pianoteq 9 for the nylon guitar in `bud-turn` and `bud-turn-low`.
- **One preset you must save yourself:** `state/nylon-gentle.state`, from Pianoteq's "Classical Guitar Gentle". It is Modartt's, so it isn't here.

A render never matches the game's file sample for sample, because the lead synth starts at a different point every time. The loops (`bud`, `bud-low`, `bud-quiet`, `bud-dam`, `bud-dam-gate`) then had their ends folded over with a 20 ms crossfade, and all were saved as Ogg Vorbis at quality 7. The loop points are in [audio_score.blood](../sound/audio_score.blood).

## Licence

MIT, like the rest of the game, except `state/surge-theremin.state`: that is a changed copy of "Butter", a patch by Claes that comes with [Surge XT](https://github.com/surge-synthesizer/surge), under the GPL, version 3.
