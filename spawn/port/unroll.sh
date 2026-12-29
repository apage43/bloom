#!/bin/bash
# unroll.sh IN.wasm OUT.wasm: lets the game stop inside bl_poll and go on later by plain calls
# (binaryen's asyncify). With the browser's own way (JSPI) it only goes on after the frame's code
# has returned, when Spawn has already placed the camera: every picture was one frame late.
# Only the four functions on the way to bl_poll change. BIN: a folder with binaryen from npm
# (npm i --ignore-scripts binaryen@134.0.0), if it is not in spawn/node_modules.
BIN=${BIN:-$(dirname "$0")/../node_modules/binaryen/bin}
node "$BIN/wasm-opt" "$1" --enable-{simd,bulk-memory,bulk-memory-opt,nontrapping-float-to-int,sign-ext,mutable-globals,reference-types,multivalue,extended-const} --asyncify --pass-arg=asyncify-imports@env.bl_poll --pass-arg=asyncify-ignore-indirect --pass-arg=asyncify-verbose -o "$2"
