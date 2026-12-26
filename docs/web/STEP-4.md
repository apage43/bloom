# Step 4: Hold 60 FPS in the browser, and everything for a release

26 December 2026. Nothing has been uploaded and nobody has signed in to anything.

## Hold 60 FPS

**It works by the same rule as native.** The page gives `ui/hold.blood` the card's own time for our frame, from the card's own stamps, a frame or two late and never waited for. What still ran of the frame before is taken off.

**Without such stamps the whole picture is drawn, always.** They are an optional part of WebGPU. Chrome has them; I have not tried Firefox or Safari. The page never guesses from the time that passes. There the Settings row can be switched but changes nothing, and only the browser's log says so.

**It costs almost no card memory.** The page has one set of pictures and draws a smaller size into its corner. Only one plain picture is added. Worked out, not measured:

| Window | Native's spare sizes | The page's |
|---|---|---|
| 1920x1080 | 140 MB | 7 MB |
| 3440x1440 | 330 MB | 17 MB |

A change of size makes no new picture and no new shader.

**Checked with pictures:**

| | Pictures | Result |
|---|---|---|
| 100%, before and after this work | 35 | the same, byte for byte |
| 100%, against native, both routes, after merging `main` | 70 | worst mean difference 1.25 of 255 |
| 80%, against native with `BLOOM_HOLD=80` | 40, 5 of them at the dam | worst mean 1.6 |
| 66%, against native with `BLOOM_HOLD=66` | 40, 5 of them at the dam | worst mean 1.9 |
| Drawn in the corner, against pictures of exactly that size | 70 | worst mean 0.016 |

- The 80% and 66% differences are mostly in the soft glow, which each side shrinks its own way at odd sizes. I can't see it in the pictures.
- **The real rule at the dam**, 3440x1440, 250 to 275 s: from 1440 rows down to 1037 and 950 as the fight got heavy, and back to 1440 at the end, in twelve changes. None of the changes back up came with a late picture. The drops came in the heavy moment itself, where some pictures were late already. You were filming on the same card, so it went lower than it would alone.
- **Settings:** the row was switched off with real key presses and was still off after a reload.

## For a release

- **`tools/release.sh`** builds from a clean commit of `main`, in a copy taken from the commit, and refuses otherwise. It prints version, folder and size, and checks Cloudflare's limits. Tried in a throwaway clone: it refused another branch and an uncommitted file, two builds had the same names, and a second release changed only what had changed.
- **No mixtures:** a page from the first release ran to its end on the second one's files. Where a file was gone, the page asked for a reload.
- **[RELEASE.md](RELEASE.md)** has the steps, the owner's one sign-in, going back, and the limits with links. The plan fits: the largest file has 10.4 MB of 26, and there are 22 files.
- **`web/tools/site.mjs`** checks a site from outside: every file, and what browsers may keep. To run after an upload.
- **The version** stands small at the bottom left while loading, in the menus and beside every error, not while playing. The link to the credits is beside it.
- **Messages** for no WebGPU, too old a browser, a phone, no card, drawing without the card, a card that lacks something, a full card, a driver that stopped, and a newer release. A card that needs more than 33 ms a picture for 120 pictures in a row gets one hint at the top, for 12 seconds. `web/tools/words.mjs` brings them about and photographs them.
- **Found on the way:** a loading line could cover an error message. Now nothing can.

## Wording to approve

The texts are in [credits.html](../../web/credits.html) and [trouble.js](../../web/src/trouble.js). The credits page says:

> **Sound effects.** The sound effects in this game were made with AI tools.
>
> **Letters.** The letters are drawn with Liberation Sans and Noto Sans, both under the SIL Open Font License 1.1, and TeX Gyre Heros, under the GUST Font License. *(Notices and full licence)*
>
> **Software.** The sound files are read by stb_vorbis, by Sean Barrett. The game is written in the language Blood and contains parts of its library, some of which come from musl, FDLIBM, Żmij, Dragonbox and Unicode. *(Notices and full licences)*

**One question:** the page says nothing about the music or about who made the game. Beside the line on the effects, a reader may take the rest for handmade. If AI helped there too, a wider line would be more honest, such as: "This game was made with the help of AI tools. That includes all of its sound effects."

The recorded instruments in the music ask for no credit; I read their notices. The game carries no fonts, only a picture of the letters.

## State

`main` (1c7dfac) is merged in. `blood check`, all 462 tests and the six audit runs pass. Ten times slower and with the card taken away on the way, the page tells the same story line for line.

## What I could not try

- Anything on Cloudflare: the upload, the certificate, whether `.wasm` is packed on the way, going back. `site.mjs` answers most of it after the first upload.
- Firefox, Safari, Windows, Mac, a real phone, a really weak or full card. I brought those messages about by pretending.
- Whether Hold 60 FPS feels right in the browser. That takes a person playing.
- The mouse: a desktop without a screen has none, so the link in the corner was seen but not clicked.
