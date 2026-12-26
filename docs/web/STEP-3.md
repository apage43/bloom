# The browser version, step 3: letters, sound, loading, settings

25 December 2026, branch `web`. Animals (step 2) come after this. Nothing has been uploaded anywhere.

**The browser version now has the game's letters and all its sound. The title and first room start after 1.8 MB; the whole game is 23.3 MB. Any plain web host will do.** Nobody has listened to it or played it yet: every check below was made by programs, in headless Chrome on this Linux machine.

## What is new

| | |
|---|---|
| **Letters** | Baked once into `letters/letters.png` by the game's own drawing code (`tools/letters.c`) |
| **Sound** | All of it, mixed by the same Blood code as native |
| **Loading** | Four packs, with a plain progress line. The game starts after the first |
| **Settings** | Kept between visits, in the text native writes |
| **Menu** | The game's own arrow. The game pauses when the tab loses focus |
| **Resolution** | New in the settings menu, native too: 50 to 100 percent. Letters stay at full size |
| **Lost graphics card** | The page starts over by itself. If Chrome refuses it a card, it reloads once and then asks |
| **Folders** | `web/build.py` finds `.blood` files in subfolders. After `move.sh` in a throwaway copy the game and shaders came out byte for byte the same |

## Download

| | MB |
|---|---|
| Game, page, decoder (compressed) | 1.2 |
| First pack: shaders, letters, list of sounds | 0.6 |
| **Before play** | **1.8** |
| Sound of the start | 10.4 |
| Other effects | 4.0 |
| Rest of the score | 7.0 |
| **All** | **23.3** |

- At 10 Mbit a second: ready to play after 5.1 s, of which 3.9 s is the browser preparing shaders. All sound there after 19.3 s. A sound that has not arrived yet is silent.
- The stone and noise pictures are not in the packs. The game makes them from a formula in about 0.1 s; shipping them would add more than 1 MB. The format can hold them.
- 14 sound files that the game never plays are left out (`tools/packs.txt` lists them).
- `tools/pack.py` makes the packs and describes the format. Nothing in them is only for browsers except the converted shaders. Native loading is unchanged.

## Hosting

- **No shared memory, so no COOP/COEP headers.** The sound thread has its own copy of the game's code and gets a small message per picture. It costs memory: all sound unpacked is 305 MB, the same as native. While loading, the two largest Chrome processes held 579 and 570 MB.
- The server should compress `.wasm`, `.js` and `.html`. Without that the game file is 3.9 MB instead of 1.2.
- Every file but `index.html` has a hash of its contents in its name and can be cached for good. `index.html` must be asked for each time.
- The largest file is 10.4 MB.

## Letters and licences

| Font | Used for | Licence |
|---|---|---|
| Liberation Sans Bold | menu, numbers | SIL Open Font License 1.1 |
| Noto Sans Light | large titles | SIL Open Font License 1.1 |
| TeX Gyre Heros Cn Bold | narrow headings | GUST Font License (LaTeX Project Public License) |

All three allow this. The notices are in `letters/LICENSES.txt` and travel in the first pack.

The third is a replacement. Native uses Nimbus Sans Narrow Bold there, whose licence is AGPL with an exception only for PostScript and PDF files; I would not ship it in a web page without advice. The replacement has the same design and the same width for every letter. Only `< > + = $` look different. **Native still uses Nimbus.** If the native game is ever given to others with its fonts, it should switch to the baked letters.

## Sound

- **Decoder:** `stb_vorbis` (public domain), built in, 55 KB. I chose it over the browser's own because it gives the same samples everywhere and can be tested here; Safari's support for these files is recent. All 500 files have the right length and differ from the usual library by at most 0.0000005 of full scale (about 126 dB down).
- **Against native:** both routes from start to end, 5 minutes each: 99.95% of samples are the same, the rest differ by one step in 32768.
- **Start:** only after the player's first key or click.
- **Gaps:** none in 19 s of the most crowded fight, aloud into a pretend sound card, while the other sounds were still being unpacked. The worst block took 1 ms of the 2.7 ms it has. With stalls forced on purpose the counter did find them (24), so it works. The machine is fast; a weak one is untested.

## Resolution

At 100 percent, 35 pictures on each route are byte for byte what native drew before. Below that, the finished picture is enlarged smoothly and the letters are drawn on top at full size. I have not timed how much it saves, since the card was in use.

## `wasm-opt`: left out

The game's own work per picture in the crowded fight, without the card, median of 120 pictures, three rounds in turn:

| | ms |
|---|---|
| As now | 5.8, 5.0, 5.1 |
| `-O2` | 5.3, 5.5, 5.5 |
| `-O3` | 6.0, 5.0, 5.0 |
| `-O4` | 5.4, 5.2, 5.6 |

The differences are smaller than the noise. `-O3` would save 0.09 MB of download and cost minutes per build. The machine was not fully quiet, so a gain of a few percent could be hidden.

## Not right yet

1. **NVIDIA's Linux driver still breaks now and then while preparing shaders** (see [step 1](STEP-1.md)). One loss heals by itself in about 5 s. After three losses in quick succession Chrome refuses a card even after the page's own reload; waiting 40 s did not help. A reload by the person did.
2. **Processor time in crowded fights** is as it was in step 1.
3. `docs/reviews/2026-12-25-architecture/move.tsv` is out of date. It lists `bascule.blood` and `filter_bed.blood`, which are gone, and lacks `arms_length`, `close_fight_tests`, `matched_tests` and `splash`.

## Checked

- `blood check`; 433 of 433 tests; the six audit runs finish, and their logs are line for line the same as before the new setting.
- Browser against native at 1280x720, 26 different moments from both routes: a pixel is on average 0.4 to 1.9 steps of 255 away. The 1.9 is a missing animal; the rest is up to 1.2, mostly the soft glow described in step 1.
- By sent key presses at 3440x1440: title, menu, walking, shooting, resizing, pause on losing focus, Resolution at 50 percent, settings still there after a reload.

## What a person must still try

`python3 web/build.py`, then `python3 -m http.server -d web/dist -b 127.0.0.1 8000`, then open `http://127.0.0.1:8000`.

1. **Listen.** Real speakers or headphones, a whole crowded fight. Any crackle? Does a shot sound as prompt as in native?
2. **Bluetooth or unplugged headphones** in the middle of play. Does the sound come back?
3. **Mouse:** capture on click, Escape to let go, back in again. The arrow in the menu: right size, right point?
4. **Switch tabs and windows** during a fight. It should pause and fall silent, and go on cleanly.
5. **Resolution at 50 and 75 percent** on a real screen, in both versions. Is it good enough to offer?
6. **Other browsers and machines:** Edge, Safari, Firefox, Windows, Mac, a weak laptop. None of them has been tried.
