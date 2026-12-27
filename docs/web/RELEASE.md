# Putting a release on the web

The game goes to `bloom.plausiblyreliable.com` as plain files on Cloudflare ("Workers static assets"): no program of ours runs there, and visits cost nothing. Steps 1 to 3 touch only this computer. **Step 5 is the only one that changes what players see.** Merging to `main` never publishes anything.

## Once: the sign-in (only the owner)

    npx wrangler@4 login

It opens Cloudflare's page in the browser and asks for permission. The sign-in then stays on this computer; `npx wrangler@4 logout` takes it back. `npx wrangler@4 whoami` says whose account is meant. The domain must be in that account.

If "Always Use HTTPS" is off for the domain, turn it on. The browser gives a page without https no graphics card. The page also changes over by itself.

## Each time

1. **Be on a commit of `main` that has passed** `blood check`, all tests, the six audit runs and `bash tools/audit.sh drawn`, with nothing uncommitted. In `proj/bloom`.
2. **Build:** `bash tools/release.sh`. About 20 seconds. It prints the version (day and commit, such as `2026-12-26-2318b3c`), the size and the folder `releases/VERSION`. It refuses if this is not `main`, if anything is uncommitted, or if a limit below is broken. It uploads nothing.
3. **Try what was built,** not the working folder:

       node web/tools/site.mjs releases/VERSION/site
       DIST=releases/VERSION/site node web/tools/play.mjs /tmp/try BLOOM_REPLAY=1 BLOOM_SIZE=1920x1080
       DIST=releases/VERSION/site node web/tools/back.mjs /tmp/back

   The first checks every file, the second plays it unseen and leaves pictures in `/tmp/try`. The third leaves in the middle of a run and comes back; it says `all right` after about ten minutes. To play it yourself: `python3 -m http.server 8000 -d releases/VERSION/site`, then `http://localhost:8000`.
4. **The owner says yes** to this version.
5. **Upload:**

       npx wrangler@4 deploy --config releases/VERSION/wrangler.jsonc --message VERSION

   The first time this also creates the name `bloom.` in the domain and its certificate; the name then appears in public lists of certificates. That fails if a CNAME record `bloom` is already there.
6. **Check the real thing:** `node web/tools/site.mjs https://bloom.plausiblyreliable.com`. It only reads. Then open the page: the version stands at the bottom left of the title.
7. **Mark it:** `git tag web-VERSION`.

## Going back

    npx wrangler@4 deploy --config releases/OLDER/wrangler.jsonc --message "back to OLDER"

This works as long as the older folder is on this disk. Without it: `npx wrangler@4 rollback`, which offers the last versions Cloudflare has (up to 100, [30 days or longer](https://developers.cloudflare.com/workers/configuration/versions-and-deployments/rollbacks/)). Then check as in step 6. Players' settings are kept either way.

Keep at least the last two folders in `releases/`. They are not in git. A folder takes 27 MB, less when files are shared with others.

## Why nobody gets a mixture

- Every file but the two pages carries a hash of its contents in its name, and the page names each one it wants. Changed contents mean a new name.
- Browsers may keep those files for good. They must ask for the pages every time.
- So after a release a returning player fetches only what changed: about 1.2 MB of 24 for new game code, 0.8 MB for shaders, more for new sound.
- Somebody whose page was open during the release still asks for the old files. `release.sh` lays the files of the last four releases beside the new ones. If a file is gone all the same, or after going back, the page says that there is a newer version and asks for a reload.
- `_headers` has a line for each name, not one for all: otherwise "not there" could be kept for good too.

## Cloudflare's limits

Read on 26 December 2026.

| | Limit | Ours |
|---|---|---|
| One file | [25 MiB](https://developers.cloudflare.com/workers/platform/limits/) | largest 10.4 MB |
| Files | [20,000](https://developers.cloudflare.com/workers/platform/limits/) on the free plan | 22, and about 15 more for each earlier release |
| Rules in `_headers` | [100, each line up to 2,000 characters](https://developers.cloudflare.com/workers/static-assets/headers/) | 7 for one release, at most 35 |
| Visits | [free and unlimited](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/) for files | no program |
| A file that is not there | [404](https://developers.cloudflare.com/workers/static-assets/routing/) without a program | the page understands it |
| Packing on the way | [`.wasm`, `.js` and pages are packed](https://developers.cloudflare.com/speed/optimization/content/compression/), our packs are not | they are packed already |

- For new sites Cloudflare itself [recommends](https://developers.cloudflare.com/pages/get-started/direct-upload/) this over its older "Pages".
- **Not certain from their pages:** whether packing on the way also covers files served this way. `site.mjs` says it. Without it a first visit fetches 27 MB instead of 24 and the game still works.
- A download that breaks off starts again from the beginning: this service [doesn't send parts of files](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/). The page copes with that.

## Mending what is published, without the rest of `main`

`git worktree add ../bloom-repair -b repair-WHAT web-VERSION`, bring over the commits that are wanted (`git cherry-pick`), lay the last release beside (`mkdir releases; cp -al ../bloom/releases/VERSION releases/`) and go on as above from `bash tools/release.sh`. Then move the new folder to `releases/` of the main worktree, tag, and see that `main` has the same commits. `node web/tools/held.mjs OUTDIR` with `DIST=` the new `site` tries the mouse. Add `hasty` and `away` for the second and third rounds.

## Published so far

The number in a version is the commit it was built from, before the history was tidied for publication; the tags name the same commits as they are now.

| Version | When | What |
|---|---|---|
| `2026-12-26-655c359` | 26 December 2026 | The first. As the owner had played it, with the credits page cut down to licence notices. The tag `web-2026-12-26-655c359` holds it; it is beside `main`, not on it. |
| `2026-12-26-0558d24` | 26 December 2026 | The same game, byte for byte, in a page that holds the mouse whenever one plays, with a picture for links to it. A repair beside `main`; the tag `web-2026-12-26-0558d24` holds it. |
| `2026-12-26-47a69de` | 26 December 2026 | All of `main`: the reworked fights, the new scenery, the shorter lower road and the vine on the furnace's safe road. The first that lies on `main`. |
| `2026-12-26-df0c219` | 26 December 2026 | Holds the mouse every time: it asks Chrome for it less often and in the plainest way, and a click after Esc while the game prepares means playing on. |
| `2026-12-26-b6056ed` | 26 December 2026 | Never plays without the mouse in hand, also where Chrome on Linux only believes that it holds it. Two entrance pipes stand in walls. |
| `2026-12-26-e08ffc5` | 26 December 2026 | The pump bridge carries its lamps and its vent ring up and down with it; thirteen ladders stand square on the edges they hang from. |
| `2026-12-26-95c320f` | 26 December 2026 | The same game, built with Blood 0.0.24. A link to the source beside the licences. |
| `2026-12-26-5855f45` | 26 December 2026 | No Quit: a page can't close itself, and it cost the run. |
| `2026-12-26-f1f5f58` | 26 December 2026 | The last checkpoint is kept between visits: Continue or New game. |
| `2026-12-26-732c8b3` | 26 December 2026 | The hint for the thorns shows the mouse's right button too. |
| `2026-12-26-bccd979` | 26 December 2026 | The dam says what it wants, and a wasted shot says why. Any sweep of the hand can grow the bridge. |
| `2026-12-27-dac57a5` | 27 December 2026 | The salt flat and the stepped wall below the way out are solid. A stray on the lawn there has a vent back. |

The first release needed no sign-in: `wrangler` was signed in on this computer already. Looking the name up before it exists makes this computer remember for a while that it does not; `resolvectl flush-caches` helps.
