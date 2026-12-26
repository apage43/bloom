This is a Blood package (`package.blood` + `.blood` files).
Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
Run `blood check` and `blood test` after edits (both auto-sync disk).
During development, periodically compare the project pin with the latest stable Blood release using `blood update --check`. Check the pinned executable directly if the launcher checks its global default. Review release notes for relevant fixes before changing `package.blood`; keep the global default untouched.

[HANDOFF.md](HANDOFF.md) is the guide: what the owner has settled, a map of the code, how to add things, run, test, film and time. [docs/HISTORY.md](docs/HISTORY.md) says why each part works as it does; read its notes on a part before changing it. Never open a game window on this desktop or play through its speakers: `SDL_VIDEO_DRIVER=offscreen SDL_AUDIO_DRIVER=dummy`.

This folder is the git repository; `main` is the current game. Work on a branch in its own worktree (`git worktree add ../bloom-<topic> -b <topic>`), commit there, and merge into `main` only with `blood check`, all tests, the six audit runs (`bash tools/audit.sh runs`) and both roads drawn to the end (`bash tools/audit.sh drawn`) passing. Remove the worktree once merged. Merging to `main` never publishes anything.
Not in git, only on disk: `captures/`, films, and the large masters under `concepts/`.

Code sits in folders by part: `app` (start, main loop), `game` (rules, player, fights), `animals`, `dam` (the boss), `level/*` (one folder a stretch), `garden`, `thorns`, `render`, `sound`, `ui`, `lab` (developer programs), `native` (C), `shaders`, `web`, `tools`. All share one namespace, so a file can move without changing code. Tests sit beside what they test and run from the project root.
