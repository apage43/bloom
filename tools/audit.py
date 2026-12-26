# World audit, the part that sorts, sums up and photographs. Called by audit.sh.
import glob, os, re, subprocess, sys
from collections import Counter, defaultdict
import numpy as np

UP = np.array([1, 1.7, 1])  # a floor above or below is further than it looks

def walked(out):
    # Where the pilots went, in order, from every run that audit.sh recorded.
    runs = []
    for f in sorted(glob.glob(out + '/run-*.log')):
        found = re.findall(r'^t=.* at ([-\d.e]+),([-\d.e]+),([-\d.e]+) hp', open(f).read(), re.M)
        if found: runs.append(np.array(found, float))
    if not runs: sys.exit('no pilot runs in ' + out)
    return runs

def thin(points, gap):
    kept = []
    for p in points:
        if all(np.linalg.norm((p - q) * UP) > gap for q in kept): kept.append(p)
    return np.array(kept)

def away(points, route):
    # Distance from each point to the nearest spot on a route.
    points = np.asarray(points, float).reshape(-1, 3)
    best = np.full(len(points), 1e9)
    for r in route: best = np.minimum(best, np.linalg.norm((points - r) * UP, axis=1))
    return best

def runs(out):
    kinds = defaultdict(list)
    for f in sorted(glob.glob(out + '/run-*.log')):
        name = os.path.basename(f)[4:-4]
        text = open(f).read()
        last = re.findall(r'^t=([\d.]+) stage=(\d+)', text, re.M)[-1:]
        faults = re.findall(r'^FAULT (\S+) ([-\d.e]+),([-\d.e]+),([-\d.e]+) size=([\d.e-]+) frames=(\d+)', text, re.M)
        print(f'{name:11}', 'ends at %.0f s, stage %s;' % (float(last[0][0]), last[0][1]) if last else 'did not run;',
              ', '.join(f'{k} {n}' for k, n in Counter(a[0] for a in faults).items()) or 'nothing wrong')
        for k, x, y, z, size, frames in faults: kinds[k].append((int(frames), float(size), float(x), float(y), float(z), name))
    for k, v in sorted(kinds.items()):
        print(f'\n{k}, longest first')
        for frames, size, x, y, z, name in sorted(v, reverse=True)[:8]:
            print(f'  {x:.1f},{y:.1f},{z:.1f}  {size:.2f} m  {frames} frames  {name}')

def views(out, state):
    # Enough standpoints that everything that moves is drawn from close by.
    print(';'.join('%s,%.1f,%.1f,%.1f,0,0' % (state, *p) for p in thin(np.concatenate(walked(out)), 30)), end='')

def chart(out, state):
    rows = [l.split()[2:10] for l in open(f'{out}/chart{state}.txt') if l[0] == 'N']
    return np.array(rows, float)  # x y z free blocked trap parent firm

def pockets(places):
    # Places with no way back, joined by where one drops in.
    at, trap, parent = places[:, :3], places[:, 5] == 1, places[:, 6].astype(int)
    door = {}
    def entry(i):
        path = []
        while trap[i] and parent[i] != i and i not in door: path.append(i); i = parent[i]
        way = door.get(i, i)
        for p in path: door[p] = way
        return way
    groups = defaultdict(list)
    for i in np.flatnonzero(trap): groups[entry(i)].append(i)
    joined = []
    for j, v in sorted(groups.items(), key=lambda a: -len(a[1])):
        middle = at[v].mean(0)
        for e in joined:
            if np.linalg.norm(middle - e[1]) < 14: e[2].extend(v); break
        else: joined.append([j, middle, list(v)])
    joined.sort(key=lambda e: -len(e[2]))
    return at, joined

def summary(out, state):
    route = thin(np.concatenate(walked(out)), 4)
    kinds = defaultdict(list)
    for line in open(f'{out}/map{state}.txt'):
        w = line.split()
        if len(w) > 4 and w[4].startswith('size='): kinds[w[0]].append(line.rstrip())
    order = 'scenery_floats growth_hangs_free faces_flicker faces_share_plane water_short_of_bank fall_ends_in_air player_inside_solid'.split()
    print(f'\nState {state}')
    for k in order + sorted(set(kinds) - set(order)):
        lines = kinds.get(k, [])
        d = away([l.split()[1:4] for l in lines], route) if lines else np.array([])
        lines = [f'{a:5.1f} m from a route  {l}' for a, l in sorted(zip(d, lines))]
        open(f'{out}/{k}{state}.txt', 'w').write('\n'.join(lines) + '\n')
        print(f'{k:22} {len(lines):6}   within 25 m of a route {int((d < 25).sum()):6}')
    at, joined = pockets(chart(out, state))
    d = away([at[e[0]] for e in joined], route) if joined else []
    with open(f'{out}/no_way_back{state}.txt', 'w') as f:
        for (j, middle, v), a in zip(joined, d):
            lo, hi = at[v].min(0), at[v].max(0)
            f.write('%d places, x %.0f..%.0f y %.0f..%.0f z %.0f..%.0f, entered from %.1f,%.1f,%.1f, %.0f m from a route\n' %
                    (len(v), lo[0], hi[0], lo[1], hi[1], lo[2], hi[2], *at[j], a))
    print(f'{"no_way_back":22} {len(joined):6}   pockets, {sum(len(e[2]) for e in joined)} places')
    print(f'Lists, nearest to a route first: {out}/<kind>{state}.txt')
    print('The numbers after the bar in a line are a view for audit.sh look.')

def tour(out, n, into, state):
    # Spread n standpoints over everything reachable near the routes.
    route = np.concatenate([thin(r, 12) for r in walked(out)])
    places = chart(out, state if os.path.exists(f'{out}/chart{state}.txt') else 1)
    at = places[(places[:, 7] == 1) & (places[:, 5] == 0)][:, :3]
    at = at[np.random.default_rng(3).permutation(len(at))[:120000]]
    at = at[away(at, route) < 45]
    spots = [route[0]]
    d = away(at, spots)
    while len(spots) < n:
        spots.append(at[d.argmax()]); d = np.minimum(d, np.linalg.norm((at - spots[-1]) * UP, axis=1))
    print(f'{len(spots)} places, no reachable spot further than {d.max():.0f} m from one')
    nearest = [np.linalg.norm((route - s) * UP, axis=1).argmin() for s in spots]
    with open(into, 'w') as f:
        for k, s in sorted(zip(nearest, map(tuple, spots))):
            t = route[min(k + 1, len(route) - 1)] - s
            yaw = np.arctan2(-t[0], -t[2])
            for turn, pitch in ((0, -.08), (1.57, -.05), (3.14, -.08), (4.71, -.05), (.4, -.95), (2.4, .75)):
                f.write('%s,%.2f,%.2f,%.2f,%.2f,%.2f\n' % (state, *s, yaw + turn, pitch))

def look(file, into):
    from PIL import Image, ImageDraw
    lines = [l.split('|')[-1].split('#')[0].strip() for l in open(file)]
    lines = [l for l in lines if l.count(',') == 5]
    os.makedirs(into, exist_ok=True)
    n = min(4, 1 + len(lines) // 12)
    jobs = []
    for k in range(n):
        d = f'{into}/part{k}'; os.makedirs(d, exist_ok=True)
        e = dict(os.environ, BLOOM_REPLAY='tour', BLOOM_VIEWS=';'.join(lines[k::n]), BLOOM_CAPTURES=os.path.abspath(d))
        e.setdefault('BLOOM_SIZE', '960x540')
        e.pop('BLOOM_NOSAVE', None)  # it also keeps pictures from being written
        jobs.append(subprocess.Popen(['./bloom'], env=e, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL))
    for j in jobs: j.wait()
    shots = []
    for i, line in enumerate(lines):
        part = f'{into}/part{i % n}/{i // n + 1:02d}.png'
        if os.path.exists(part): os.replace(part, f'{into}/{i:03d}.png'); shots.append((i, line))
    for k in range(n):
        try: os.rmdir(f'{into}/part{k}')
        except OSError: pass
    # Sheets of 24, lifted a little so that dark corners can be judged.
    for s in range(0, len(shots), 24):
        page = shots[s:s + 24]
        sheet = Image.new('RGB', (4 * 480, -(-len(page) // 4) * 270))
        for j, (i, line) in enumerate(page):
            m = Image.open(f'{into}/{i:03d}.png').convert('RGB').resize((480, 270), Image.LANCZOS)
            m = m.point([int(255 * (x / 255) ** .72) for x in range(256)] * 3)
            ImageDraw.Draw(m).text((5, 3), f'{i:03d}  {line}', fill=(255, 255, 0), stroke_width=2, stroke_fill=(0, 0, 0))
            sheet.paste(m, (j % 4 * 480, j // 4 * 270))
        sheet.save(f'{into}/sheet{s // 24:02d}.png')
    print(f'{len(shots)} of {len(lines)} pictures in {into}')

if __name__ == '__main__':
    what, a = sys.argv[1], sys.argv[2:]
    if what == 'runs': runs(a[0])
    elif what == 'views': views(a[0], a[1])
    elif what == 'map': summary(a[0], a[1])
    elif what == 'tour': tour(a[0], int(a[1]), a[2], a[3])
    elif what == 'look': look(a[0], a[1])
