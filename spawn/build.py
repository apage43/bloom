#!/usr/bin/env python3
"""Build for the Spawn port, into .blood/spawn.

    python3 spawn/build.py          look.wasm, the drawing library
    python3 spawn/build.py play     play.wasm, the browser's game with its bridge open

The same Blood files as the game. look has spawn/blood/look_main.blood as its
way in; play has the browser version's own (web/blood/web_main.blood), with
Bridge.Listener (spawn/play) where that one has Bridge.Shut (app/bridge.blood).
The game's own files are copied, never changed.
"""
import os, shutil, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = f'{ROOT}/.blood/spawn'
BLOOD = os.path.expanduser('~/.blood/toolchains/v0.0.24/blood')
what = sys.argv[1] if len(sys.argv) > 1 else 'look'
assert what in ('look', 'play'), __doc__
pkg = f'{WORK}/pkg'
shutil.rmtree(pkg, ignore_errors=True)
os.makedirs(pkg)
entry = None
for at, folders, files in os.walk(ROOT):
    folders[:] = [d for d in folders if not d.startswith('.') and not (at == ROOT and d in ('web', 'spawn', 'docs', 'tools'))]
    for f in files:
        if not f.endswith('.blood') or f.endswith('_tests.blood') or f == 'package.blood': continue
        to = os.path.join(pkg, os.path.relpath(at, ROOT), f)
        os.makedirs(os.path.dirname(to), exist_ok=True)
        shutil.copy(f'{at}/{f}', to)
        if f == 'main.blood': entry = to
head, found, rest = open(entry).read().partition('\npub fn main()')
assert found and '\nfn ' not in rest, 'main.blood: main() must come last'
open(entry, 'w').write(head)
for folder in ('spawn/blood',) if what == 'look' else ('web/blood', 'spawn/play'):
    for f in os.listdir(f'{ROOT}/{folder}'): shutil.copy(f'{ROOT}/{folder}/{f}', pkg)
if what == 'play':
    way = open(f'{pkg}/web_main.blood').read()
    for old, new in (('provide { Bridge.Shut } {', 'provide { Listener, Bridge.Listener } {'),):
        assert way.count(old) == 1, f'web_main.blood: {old} is not there once'
        way = way.replace(old, new)
    open(f'{pkg}/web_main.blood', 'w').write(way)
subprocess.run([BLOOD, 'build', 'bloom.main', '--release', '--target', 'wasm32-wasip1', '-o', f'{WORK}/{what}.wasm'], cwd=pkg, check=True)
print(os.path.getsize(f'{WORK}/{what}.wasm'), 'bytes')
