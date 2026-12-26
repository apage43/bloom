# The browser version, step 2: the animals, their wounds, and the dam's own animal

26 December 2026, branch `web`. Nothing has been uploaded anywhere.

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
- Memory on the card at 3440x1440: LATER.

## Preparing the shaders

LATER

## The fault in NVIDIA's driver

LATER

## Against native

LATER

## Native is unchanged

LATER

## Time at 3440x1440

LATER
