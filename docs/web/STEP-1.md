# The browser version, step 1: the rooms

25 December 2026, branch `web`. Animals, sound and the real letters are stand-ins, as planned.

**The plan holds.** The whole game runs in Chrome with its code unchanged. The rooms look the same as native, and the graphics card needs 0.4 to 2 ms more per frame. Two things need attention: a fault in NVIDIA's Linux driver that disturbs about one first visit in twenty, and processor time in crowded fights.

## What works

- Both routes play to the end by replay. The browser ends at native's clock and position to the last digit, with the same kills and petals.
- Shadows, depth, the three kinds of room, sky, indirect light, steam, the last step, wounds in the stone, garden and walk home.
- Title, menus, walking, shooting, taking damage, resizing the window.
- Every `BLOOM_...` switch works in the page's address, so the page can run a replay and photograph it.
- The GLSL files are still the only shader source. How to build, run and compare, and which web file mirrors which native one: [HANDOFF.md](../../HANDOFF.md), "The browser version".

## The pictures

35 moments on each route at 1920x1080, including the garden, against a native build that also leaves out the animals. They are in `bloom-archive/films/web-step-1/`: start with `overview.jpg`; `upper-NN.jpg` and `lower-NN.jpg` show native, browser, and the difference eight times over.

On average a pixel is 0.07 to 0.70 steps of 255 away. At most 0.4% of a picture differs by more than 32.

| What differs | Why |
|---|---|
| The soft glow round lamps, fire and bright flowers. This is nearly all of it | NVIDIA's OpenGL driver shifts two of the small copies of the picture that the glow is made from one pixel sideways. The browser's sit straight. Tested on the upper route: with that shift imitated, the difference nearly vanishes (picture 04: from 0.60 to 0.07) |
| Letters | Stand-in fonts |
| Single pixels in falling water and at the edges of distant plants | Last-digit rounding in two compilers. Not traced further |

Two real faults showed up this way and are fixed: other stains on the concrete, and small brightness errors.

## Time per frame at 3440x1440

RTX 2080 SUPER, milliseconds, median / 95th percentile, one frame at a time. Native here is also without animals.

| Stretch | Card, native | Card, web | Processor, native | Processor, web |
|---|---|---|---|---|
| Upper, 60–67 s | 5.3 / 6.8 | 6.3 / 7.3 | 2.1 / 4.7 | 3.6 / 6.4 |
| Upper, 205–212 s, crowded | 8.6 / 9.8 | 9.6 / 11.2 | 7.4 / 10.6 | 9.4 / 16.2 |
| Upper, 335–342 s | 7.3 / 8.2 | 7.7 / 8.6 | 4.8 / 7.0 | 7.6 / 12.1 |
| Upper, 410–417 s, garden | 6.3 / 9.0 | 7.8 / disturbed | 5.7 / 12.8 | 11.1 / 20.7 |
| Lower, 150–157 s | 7.2 / 8.7 | 7.9 / 9.4 | 2.3 / 3.5 | 3.8 / 6.4 |
| Lower, 250–257 s | 6.7 / disturbed | 7.2 / 8.9 | 4.5 / 7.2 | 6.6 / 11.0 |

- Other agents used the machine all evening. Only medians are safe to compare; most stretches ran once or twice.
- **Card:** the room itself draws as fast as native. The extra is in the shadows (0.6 to 1.3 ms) and the last step (0.3 ms). I suspect the shadows because WebGPU cannot clear part of a shadow map, so a drawn rectangle does it. Not tested.
- **Processor:** 1.3 to 2 times native, nearly all of it the game's own code as WASM. It overlaps with the card's work, so the longer of the two decides.
- **At 60 pictures a second:** upper 60–70 s missed 2 of 578, upper 205–215 s missed 6 of 578. Animals will add to this.

Preparing the shaders, nothing else running: **first visit 4.0 s** (4.4 s until the game starts), **second visit 0.8 s** (1.0 s). Three of each; one of the second visits lost the card once and took 2.4 s after starting over.

## Not right yet

1. **NVIDIA's Linux driver sometimes breaks while it builds our shaders.** It crashes, or gives the card code it refuses. All cases I looked into came while preparing or in the first moments of drawing.
   - In the last 155 first visits, five browsers at a time, 8 lost the card. It also happens now and then with one browser on a quiet machine.
   - The page starts over by itself, which costs a few seconds. In 4 of the 155 Chrome then gave it no card, and the page asks the person to reload.
   - Tried without curing it: smaller shaders, a vertex stage per shader, handing on only what is read, reading all before building any, fewer at a time, no driver cache. Some seemed to make it rarer, but the rate moves with the load on the machine, so I cannot rank them.
   - Windows and Mac use other shader compilers. Whether they have the fault is unknown.
2. **Processor time in crowded fights** reaches the 16.7 ms limit now and then. A WASM optimiser (`wasm-opt`) is untried on a quiet machine. Whatever makes the game code faster natively helps here too.
3. The menu shows the desktop's own mouse pointer, not the game's arrow.
4. Settings are not kept between visits.

## Checked

- Native is unchanged. All 35 moments on both routes are byte for byte the same with the old and new shaders, except one pixel in picture 05 that also changes between two runs of the same build.
- `blood check`, all 420 tests, and the six audit runs, which all reach the end. No Blood file of the game was changed.

## Not checked

- Nobody has played it by hand in a real window. Keys and clicks were sent by a script. Mouse capture, raw movement and pause on Esc were tried on `input.js` alone, not in the running game.
- Any browser but Chrome 159, any card but this one, any system but Linux.
- Screens faster than 60 Hz, and long sessions.
- `main` has moved on since this branch began. It is not merged here, so its newer shaders have not been converted.
