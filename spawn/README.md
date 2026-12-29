# The game on Spawn

This branch is the source of [Bloom: High Water on Spawn](https://www.spawn.co/@hellacopter/bloom-high-water). There the game's own rules run as WebAssembly inside a Spawn world; the world's `MODS.md` says what a small mod can do without any of this. Come here to change the rules themselves: the level, the gun, the animals.

You need Blood 0.0.24, Python 3 and Node. Once:

    cd spawn && npm i --ignore-scripts binaryen@134.0.0

Then, after a change to any `.blood` file:

    bash spawn/into.sh PATH/TO/YOUR/CLONE

That builds the game with its bridge open (`build.py play`), lets it stop once a frame (`port/unroll.sh`) and writes it into the clone as `code*.js` (`port/pack.py`). Try it with `spawn preview`.

The world's other made files, each from its script in `port/`:

| Files | Script | From |
|---|---|---|
| `room*k*.js`, `hulls.js`, `steam.js`, `cast*.js`, `words.js`, `screens.js` | `convert.py SHADERS OUT 012` | `shaders/` |
| `flesh*.js` (the animals' skin) | `flesh.py SHADERS OUT` | `shaders/` |
| `loading.js` | `loading.py .` | `letters/` |
| `soundlist.js` and the sound packs | `sounds.py web/dist WORLD` | `web/dist` |

SHADERS is `.blood/web/shaders.json`, which `web/build.py` leaves behind. Afterwards `port/order.py WORLD` must say "order ok": Spawn orders drawing steps by what they read and write, not by how they are listed.
