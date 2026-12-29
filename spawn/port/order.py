#!/usr/bin/env python3
"""Does Spawn keep the skin's steps in our order? order.py WORLD [-v]
Measured with small worlds: a drawing comes after every step that names a buffer the
drawing looks into, be it to read or to write (only if the drawing is the first to
touch it do they come after it). Told here: every such buffer that is named by steps
on both sides of the drawing."""
import json, re, sys
w = sys.argv[1]
js = lambda n: json.loads(re.search(r'(?:const|let) shader=(".*")', open(f'{w}/{n}.js').read())[1])
# name:file:entry, drawings after a bar, in the order of world/data.js and world/flesh.js
STEPS = """sweepup:base near shape cell mark |dark0 |dark1 |veil |depth:base:blGrounded take:base:blTake countall:count:blCountAll |loose |fore:base:blForeground
gather solve:solve again:count:blCountAgain between solve other countothers:count:blCountOthers solve
again:count:blCountAgain between edge mend |lay:base:blSolved |skin0 |skin1 |skin2 |skin3 |skin4 |skin5""".split()
PICTURES = {'veil': 'blWhereT blWhatT blVeil', 'depth': 'blGround', 'loose': 'blWhoseT blWhichT blLooseD', 'fore': 'blFore', 'lay': 'blDepth'}
def split(t):   # the functions by name
    out = {}
    for m in re.finditer(r'fn (\w+)\(', t):
        i = t.index('{', m.end()); d = 0
        for j in range(i, len(t)):
            d += {'{': 1, '}': -1}.get(t[j], 0)
            if d == 0: break
        out[m[1]] = t[i:j]
    return out
base = js('fleshbase'); common = split(base); buffers = set(re.findall(r'var<storage[^>]*> ?(\w+):', base)); seen = []
for s in STEPS:
    name, file, entry = (s.lstrip('|').split(':') + [None, None])[:3]; fs = {**common, **split(js('flesh' + (file or name)))}
    todo, done = [entry or ('blSweepUp' if name == 'sweepup' else [k for k in fs if k not in common][-1])] + (['vertex'] if 'vertex' in fs else []), set()
    while todo:
        k = todo.pop()
        if k not in done: done.add(k); todo += [n for n in re.findall(r'\b(\w+)\(', fs[k]) if n in fs]
    seen.append((name, s[0] == '|', set(re.findall(r'\bbl[A-Z]\w*', ''.join(fs[k] for k in done)))))
bad = 0; drawn = {p for v in PICTURES.values() for p in v.split()} | {'blDepth0'}
for i, (n, drawing, uses) in enumerate(seen):
    if '-v' in sys.argv: print('|' if drawing else ' ', n, *sorted(uses & (buffers | drawn)))
    if drawing:
        for b in sorted(uses & buffers):
            sides = [[m for m, d, u in part if b in u and not d] for part in (seen[:i], seen[i + 1:])]
            if all(sides): print(f'{n} looks into {b}, named before it by {sides[0]} and after it by {sides[1]}'); bad += 1
    elif n in ('sweepup', 'near', 'shape', 'cell', 'mark') and uses & drawn: print(n, 'asks for a picture', uses & drawn); bad += 1
print('order', 'FAULTY' if bad else 'ok'); sys.exit(bool(bad))
