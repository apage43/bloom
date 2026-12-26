# The browser version, step 2: the animals, their wounds, and the dam's own animal

26 December 2026, branch `web`, with `main` merged in. Nothing has been uploaded anywhere.

**The browser now draws the whole game, with nothing left out.** Nobody has played it yet: every check below was made by programs, in headless Chrome 159 on this Linux machine with an RTX 2080 SUPER.

![Native, browser, and the difference eight times over](step-2.jpg)

Left native, middle the browser, right the difference made eight times stronger. What is left there is the glow of lamps and petals known from step 1, and the edges of falling water.

## What is done differently, and why

The steps are those of `native/flesh.c`, in the same order, from the same GLSL. These things WebGPU cannot do:

| Native | Browser |
|---|---|
| Up to 12 storage buffers in one shader; WebGPU promises 8 | The seven lists handed over for each picture lie in one buffer of fixed size. No shader needs more than 7 |
| Pictures that a shader reads and writes, with several numbers a pixel | Two buffers, 16 bytes a pixel each. A small step of our own copies the closed skin into them, only where there is any |
| The size of an indirect step lies in the buffer that step writes | It lies in a buffer of its own. Group counts stop at 65535 |
| Early depth test in a shader that writes | `flesh_others.frag` compares the depth itself |
| Flat values come from a triangle's last corner | From its first, so the index lists are turned round |

The fixed size has room for more than four times what the replays need. If a picture ever needs more, it is drawn without its animals and the console says so; the game goes on.

**One fault worth knowing about.** The converter (naga) turns `a % b` between whole numbers into a division of floats, and the card then holds 37/37 for a hair less than 1. Thin strips of the dam's skin hung in the air. The build now puts the whole-number remainder back, and stops if it meets one it does not recognise.

## Limits

- The page asks for nothing beyond what WebGPU promises on every card, up to a picture of 3840x2160.
- A larger picture needs storage buffers over 128 MB. Where the card has them, the page uses them. Where it has not, it draws a smaller picture and enlarges it. That second case is **not tested**: I have no such card.
- Memory on the card at 3440x1440, with eight wounded shoulders: 949 MB, native 799 MB. An 8 GB card that is already nearly full can run out; that happened to me with several copies running at once.

## Preparing the shaders

There are now 60 shader files, 24 of them for the animals. They are built in the order the game needs them. Before each picture the page works out which ones that picture uses, and waits only for those. Everything else goes on being built behind the title and during play.

One start each, 3440x1440, by a player who presses Play at once:

| | First visit, this machine | Second visit | First visit, eight side by side |
|---|---|---|---|
| Title appears | 7.3 s | 1.8 s | 3.4 s |
| Held at the first animal | 2.9 s | 0.5 s | 0.2 s |
| Everything built | 31 s | 6.7 s | 7.4 s |

- **NVIDIA on Linux builds them one at a time**, because of the driver fault below. All other systems build up to eight side by side. I could only try that here, with NVIDIA, so the last column is a guess for other cards.
- Someone who looks at the title for about seven seconds on a first visit is never held at the first animal. While the game is held, a line says how far it is.
- In that first half minute the game may be held once more, for about half a second, when a wounded animal first comes within arm's reach.
- The first use of the animals' shaders cost one pause of 100 ms. They are now run once over nothing behind the title, and the pause is gone.
- About half of the old waiting time was Chrome reading all the shader files before building the first. It now reads them in the same order, just ahead.
- Before play 2.0 MB are fetched, 23.5 MB in all.

## The fault in NVIDIA's driver

**It got worse with the animals, and building one shader at a time stopped it.** Each start is a first visit; four to six browsers ran at once.

| Built side by side | Starts | Started over | |
|---|---|---|---|
| All (step 1, rooms only) | 155 | 8 | |
| All | 20 | 7 | and one never got there |
| 8 | 20 | 4 | and one never got there |
| 4 | 20 | 3 | |
| 2 | 39 | 2 | three more ran out of card memory and are left out |
| **1, as it is now** | **60** | **0** | plus 20 of 20 in an earlier order |

- I found no single shader to blame: the very same ones, built one after another, never failed. Nearly all of 17 crash dumps end in the same three places of the driver's compiler (`libnvidia-eglcore`, 620.85.02). In other cases the card itself refused damaged shader code (kernel message Xid 13).
- Six of those 60 ended at my time limit while other work slowed the machine. Their animals were ready and the card was still there, but how the last shaders would have gone is not known. The tool no longer sets such a limit.
- The page still starts over by itself if the card is lost before all shaders are built.
- The dumps took room in `/var/lib/systemd/coredump`: about 18 of them are mine. The system trims that folder by itself. The counting tool no longer leaves any.

## Against native

284 pictures: 35 moments on each route at 1920x1080, films of the dam from 255 s to the garden on both routes, the fall through the big wound (lower road, 149 to 154 s), eight wounded shoulders, animals shot in many places, and animals falling dead.

| | Mean difference, of 255 | Pixels off by more than 32, at most |
|---|---|---|
| 35 moments, upper | up to 0.69 | 0.46% |
| 35 moments, lower | up to 0.73 | 0.46% |
| Fall through the wound | up to 0.56 | 0.31% |
| Dam to garden, both routes | up to 1.59 | 0.37% |
| Eight wounded shoulders | up to 0.84 | 0.01% |
| Shot in many places; falling dead | up to 0.79 | 0.01% |

On the animals and in their wounds I can see no difference, even eight times over.

**After merging `main`** (3ed9d47: new teeth, falls, bark and steam) I compared 114 pictures again: both routes, the fall through the wound, the dam on both routes, eight wounded shoulders. The worst: mean 1.25, 0.53% of the pixels. The largest mean is the new broad waterfall, at the edges of its strands.

**The work is the same too.** Eight wounded shoulders at 3440x1440, all 1380 pictures added up:

| | Native | Browser |
|---|---|---|
| Skin squares searched | 55,450,102 | 55,450,104 |
| Not solved at the first try | 252,365 | 252,373 |
| Something behind them looked at | 1,481,267 | 1,481,313 |

## A slow computer

Nothing in the page goes by the clock. I tried it with the processor made ten times slower (Chrome's own inspector) and took the graphics card away while the shaders were being built:

- The page started over by itself, held the game twice until the shaders were there, and played on to the end.
- The game told the same story line for line as at full speed: same places, same kills, same petals.
- No sound was dropped.

The slowing reaches the page itself, not Chrome's other processes. `node web/tools/slow.mjs OUTDIR 10` does it again.

My tools now wait for the thing itself. A run that hits the guard against hangs leaves with 124 and counts as "not known", never as a failure.

## Native is unchanged

- Five shaders have small `#ifdef WEB` parts. `flesh_solve.comp` also has one early return written as an `if`, for both.
- 70 pictures of both routes, old shaders against new: 67 the same byte for byte. In the other three, 3 to 5 pixels differ by 1 or 2 steps of 255. Native does that against itself too: three more runs with the old shaders differed in one or two pictures each.
- After the merge, `blood check`, all 444 tests and the six audit runs pass.

**Something I found in native and did not touch:** `make_room(98304)` in `native/flesh.c` is said to be twice what any fight has asked for. The dam needs up to 179,404. So native makes these buffers anew in the middle of that fight, which may be a hitch. 262,144 would do; the browser starts with that.

## Time at 3440x1440

An estimate, not a condition: one round in turn, on the version before the last merge brought the new falls and bark, RTX 2080 SUPER, milliseconds a picture, middle value. "Browser needs more" compares the same picture in both; in brackets, the middle half of all pictures.

| Stretch | Card, native | Card, browser | Browser needs more | Processor, native | Processor, browser |
|---|---|---|---|---|---|
| Eight wounded shoulders | 15.9 | 18.1 | 2.1 (1.8 to 2.4) | 2.2 | 3.5 |
| Opening fights, 2-12 s | 10.2 | 14.2 | 3.9 (3.6 to 4.2) | 4.2 | 5.9 |
| Fall through the wound, lower, 149-154 s | 9.8 | 11.4 | 1.4 (0.5 to 2.2) | 2.9 | 5.8 |
| Crowded fight, 205-212 s | 9.8 | 12.2 | 2.1 (1.7 to 2.5) | 5.3 | 6.8 |
| Dam, upper, 255-262 s | 14.4 | 16.5 | 2.1 (1.9 to 2.4) | 4.4 | 6.8 |
| Dam, lower, 265-272 s | 14.2 | 16.5 | 2.3 (2.0 to 2.5) | 4.1 | 5.4 |

- **Both are counted alike.** Native starts its clock only after bending the skin into its pose; the browser counts that in. I measured that step separately (0.5 to 1.0 ms) and added it to native.
- **Two earlier rounds**, with other work on the machine, gave middle differences of 1.4 to 4.1 ms, and once 7.0.
- **Sixty pictures a second leave 16.7 ms.** At this size and on this card the dam comes close to that in the browser, and eight wounded shoulders go over it. Native is close there too.
- **Where it goes**, for the eight shoulders: about 1 ms is the bending step, which takes twice as long in the browser. The rest is spread over many small steps. The work is the same, as counted above. Why the opening costs more than the rest I have not looked into.

## What a person must still try

- Playing it, and listening. In these runs the page could not catch the mouse, because a desktop without a screen has no pointer.
- Other cards, and Windows and Mac: whether shaders can be built side by side there, and how fast it draws.
- A card that is nearly full. The page starts over up to three times and then asks to close other programs. The starting over I have seen; the new sentence I have not.
