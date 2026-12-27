# Bloom: High Water

[![A red poppy beside the title, Bloom: High Water](web/card.jpg)](https://bloom.plausiblyreliable.com)

A short first-person shooter. One shotgun, one level, one way: upstream.

**[Play it in your browser](https://bloom.plausiblyreliable.com)**, with a mouse and keyboard and a real graphics card. It needs WebGPU: Chrome or Edge 137, Firefox 153, Safari 27, or newer. It's better played before you read the code, which gives everything away.

| | |
|---|---|
| Move, look | WASD, mouse |
| Fire, reload | left click, R |
| Jump (twice), dash | Space, Shift |
| Thorns | right click or E |
| Show the way | hold Tab |
| Pause | Esc |

It keeps your last checkpoint when you leave: Continue on the title goes on from there, and New game clears it.

## Build it

The game is written in [Blood](https://github.com/anomalyco/blood), with a small host in C and shaders in GLSL. The desktop version is for Linux. It needs Blood 0.0.24, a C compiler, OpenGL 4.3, SDL3, SDL3_ttf, Fontconfig, libepoxy and libsndfile.

```sh
blood build --release -o bloom
./bloom            # from this folder: it reads audio/ and shaders/
```

The browser version is the same Blood code compiled to WebAssembly, drawn with WebGPU. `python3 web/build.py` puts it in `web/dist/`; the head of that file lists what it needs.

## Test it

```sh
export SDL_VIDEO_DRIVER=offscreen SDL_AUDIO_DRIVER=dummy
blood check
python3 tools/split-tests.py /tmp/bloom-tests 24   # every test, in 24 parts side by side
bash tools/audit.sh runs                           # six whole runs, played by the computer
bash tools/audit.sh drawn                          # both roads again, with every picture drawn
```

## Find your way

- `app` starts the game and holds the main loop, `game` has the rules, the player and the fights
- `animals` and `dam` are what you fight; [BODIES.md](BODIES.md) says how a body is built
- `level` is the ground, a folder for each stretch in the order you walk them
- `garden`, `thorns`, `render`, `sound` and `ui` are what they say
- `native` is the C host, `web` the browser one, `shaders` serves both
- `audio` holds the sounds and the score: [SCORE.md](audio/SCORE.md), [EFFECTS.md](audio/EFFECTS.md)
- `music` is the score's source, written for [muz](https://github.com/apage43/muz): [music/README.md](music/README.md)
- `lab` and `tools` are for testing, filming and releases

## Licence

[MIT](LICENSE), for everything made for this game: code, shaders, pictures, sound effects and music. Three things here come from others and keep their own terms:

- [stb_vorbis](web/decoder/stb_vorbis.c), by Sean Barrett: public domain or MIT, as you choose
- the letters in `letters/`, drawn from free fonts: [their licences](letters/LICENSES.txt)
- one synth patch in `music/`, changed from Surge XT's: [GPL 3](music/README.md#licence)

The notices for what gets compiled into the browser version are in [web/LICENSES.txt](web/LICENSES.txt).
