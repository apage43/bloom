#!/usr/bin/env python3
"""Build the drawing library: .blood/spawn/look.wasm.

The same Blood files as the game, with spawn/blood/look_main.blood as its way
in. The game's own files are copied, never changed.
"""
import os, shutil, subprocess
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = f'{ROOT}/.blood/spawn'
BLOOD = os.path.expanduser('~/.blood/toolchains/v0.0.24/blood')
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
for f in os.listdir(f'{ROOT}/spawn/blood'): shutil.copy(f'{ROOT}/spawn/blood/{f}', pkg)
subprocess.run([BLOOD, 'build', 'bloom.main', '--release', '--target', 'wasm32-wasip1', '-o', f'{WORK}/look.wasm'], cwd=pkg, check=True)
print(os.path.getsize(f'{WORK}/look.wasm'), 'bytes')
