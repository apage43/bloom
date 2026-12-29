#!/usr/bin/env python3
"""pack.py FILE OUTDIR NAME: a binary as gzipped base64 in small modules.
One module of 1.8 MB often arrives after its importer was linked and then stays
missing for good (Spawn, 2026-12-28: 1 start in 5 worked); pieces of 180 kB
came every time."""
import base64, gzip, sys
src, out, name = sys.argv[1:]
b = base64.b64encode(gzip.compress(open(src, 'rb').read(), 9, mtime=0)).decode()
P = 180000; c = [b[i:i + P] for i in range(0, len(b), P)]
for i, x in enumerate(c): open(f'{out}/{name}{i}.js', 'w').write(f'export const {name}{i}="{x}"\n')
open(f'{out}/{name}.js', 'w').write(''.join(f"import {{{name}{i}}} from './{name}{i}.js'\n" for i in range(len(c)))
    + f'export const {name}=()=>[' + ','.join(f'{name}{i}' for i in range(len(c))) + "].join('')\n")
print(len(c), 'pieces')
