# The trailer

25 seconds, 1080p60, cut on the beat of the score (126 to the minute) in [bloodshot](https://github.com/anomalyco/bloodshot). The owner asked for it short, with no word in it but the title, and without the idea given away at the start: it plays as a grim shooter until beat 16, where the first field goes up, and the garden waits for the dam to fall. The finished film is `captures/trailer/`, not in git.

Everything is made in `~/.cache/bloom-trailer` (W below), never in the project.

1. **Shoot**, from the project, after `blood build`: `mkdir -p W/shots`, then for each line of `shots.txt` run `tools/trailer/shoot.sh NAME START:END`; names ending in `_L` also need `BLOOM_ROUTE=lower`. Each is drawn at 4K with no HUD and only the effects, at 60 pictures a second (`BLOOM_FPS=60`). The times are seconds of the built-in replay: when the replay changes, find the moments again. Three at a time fit the graphics card.
2. **Bloodshot.** Its ready-made program plans a cut but cannot draw one on Linux; that takes the source. In W: `bs/bloodshot` is release 0.1.1, `bloodshot/` a clone with `./scripts/bloodshot setup` run in it, `ff8/` a shared build of FFmpeg 8.1, `wgpu/` wgpu-native 29.0.1.1, `wrap/clang` a two-line script that calls clang with `-I` for the headers of both, and `env.sh` sets `W`, `WGPU_HOME`, `PKG_CONFIG_PATH`, `LD_LIBRARY_PATH`, `LIBRARY_PATH` to them, `BLOOD_CC` and `BLOOD_RELEASE_CC` to the wrapper, and `BLOOD_DAEMON=0`. It brings its own Blood; the global one is not touched.
3. **Cut**, in `W/edit`: run `letters.sh`, then `cut.py`, which writes `edit.json`. The list of shots at its top is the edit: first beat, shot, seconds into it, dB.
4. **Render**: `render.sh edit NAME` makes `W/edit/NAME.mp4` in three parts at once, with the sound mastered to -13 LUFS and peaks under -1 dB. For the web, make it once more with x264 at crf 17.
