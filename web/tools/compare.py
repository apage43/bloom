#!/usr/bin/env python3
"""compare.py NATIVE_DIR WEB_DIR OUT_DIR [NN ...]

Sets the same moments of a native and a browser run side by side: native, web,
and the difference eight times over. Prints for each how far apart they are,
in steps of 255: the mean, how many pixels differ by more than 8 and by more
than 32, and the mean brightness of each. Pictures NN.png come from
BLOOM_REPLAY=1; with no NN, all that both have."""
import concurrent.futures, os, sys
from PIL import Image, ImageChops, ImageStat

a, b, out, *only = sys.argv[1:]
os.makedirs(out, exist_ok=True)
names = sorted(set(os.listdir(a)) & set(os.listdir(b)))
names = [n for n in names if n.endswith('.png') and (not only or n[:-4] in only)]
def one(n):
    p, q = (Image.open(f'{d}/{n}').convert('RGB') for d in (a, b))
    d = ImageChops.difference(p, q)
    r, g, bl = d.split(); worst = ImageChops.lighter(ImageChops.lighter(r, g), bl).histogram()
    share = lambda k: 100 * sum(worst[k + 1:]) / sum(worst)
    w, h = p.width // 2, p.height // 2
    sheet = Image.new('RGB', (w * 3, h))
    for i, one in enumerate((p, q, d.point(lambda v: min(255, v * 8)))): sheet.paste(one.resize((w, h), Image.BILINEAR), (w * i, 0))
    sheet.save(f'{out}/{n[:-4]}.jpg', quality=88)
    mean = lambda x: sum(ImageStat.Stat(x).mean) / 3
    return f'{n[:-4]}  mean {mean(d):6.3f}  >8 {share(8):6.2f}%  >32 {share(32):6.2f}%  brightness {mean(p):6.2f} {mean(q):6.2f}'
with concurrent.futures.ThreadPoolExecutor(8) as pool: print(*pool.map(one, names), sep='\n')
