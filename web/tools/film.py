#!/usr/bin/env python3
"""film.py WIDTHxHEIGHT EVERY OUT_DIR -- COMMAND ...

Runs the native game with BLOOM_REPLAY=video and keeps one picture in EVERY, by
number, as web/tools/play.mjs does with `every=15`; to hold the two against each
other with compare.py. Give BLOOM_RANGE, BLOOM_ROUTE and so on in the environment."""
import os, subprocess, sys
from PIL import Image
w, h = map(int, sys.argv[1].split('x')); every, out = int(sys.argv[2]), sys.argv[3]
os.makedirs(out, exist_ok=True)
env = dict(os.environ, SDL_VIDEO_DRIVER='offscreen', SDL_AUDIO_DRIVER='dummy', BLOOM_REPLAY='video', BLOOM_NOSAVE='1', BLOOM_SIZE=f'{w}x{h}')
p = subprocess.Popen(sys.argv[5:], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, env=env)
i = 0
while len(raw := p.stdout.read(w * h * 4)) == w * h * 4:
    if i % every == 0: Image.frombytes('RGBA', (w, h), raw, 'raw', 'RGBA', 0, -1).convert('RGB').save(f'{out}/{i:04d}.png', compress_level=1)
    i += 1
print(i, 'pictures,', p.wait())
