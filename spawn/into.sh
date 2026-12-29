#!/bin/bash
# into.sh WORLD: builds the game's rules from this source and puts them into a clone of the
# Spawn game, as code*.js.
set -e
[ -f "$1/code.js" ] || { echo "into.sh WORLD: a clone of the Spawn game (it has a code.js)"; exit 1; }
at=$(cd "$(dirname "$0")" && pwd); world=$(cd "$1" && pwd); made=$at/../.blood/spawn
python3 "$at/build.py" play
bash "$at/port/unroll.sh" "$made/play.wasm" "$made/unrolled.wasm" > /dev/null
python3 "$at/port/pack.py" "$made/unrolled.wasm" "$world" code
