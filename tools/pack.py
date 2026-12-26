#!/usr/bin/env python3
"""Put the game's files into packs: a few large files in place of hundreds.

    python3 tools/pack.py OUT [NAME=PATH ...]

Which file goes where stands in tools/packs.txt. NAME=PATH adds a file from
elsewhere under NAME, or leaves NAME out if PATH is empty. OUT gets one file for
every pack, PACK.HASH.pack, and packs.txt with a line `PACK FILE BYTES` for each
in the order to load them. The hash is of the contents: a file with that name
never changes, so whoever has it once may keep it for good.

A pack, all numbers little-endian:
    8 bytes "BLOOMPK1", u32 how many files, u32 zero
    for each file 80 bytes: name[56], ended by zeros; u64 at, size, full
    the files, each from a multiple of 16 on
`size` bytes lie at `at`. If `full` is another number they are packed (raw
deflate, as zlib and every browser have it) and `full` is what they come to.
The first pack also holds sounds.txt, `NAME FRAMES CHANNELS` for each sound of
all packs, so that every sound can be given its place before it has come.
"""
import fnmatch, hashlib, os, struct, sys, zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def length(ogg, name):
    """How long a Vorbis file is, from its first page and its last."""
    assert ogg[:4] == b'OggS' and ogg[29:35] == b'vorbis', name + ': not Ogg Vorbis'
    channels, rate = struct.unpack_from('<BI', ogg, 39)
    assert rate == 48000 and channels in (1, 2), name + ': not 48 kHz mono or stereo'
    last = ogg.rindex(b'OggS\0')
    assert ogg[last + 5] & 4, name + ': the last page is missing'
    return struct.unpack_from('<q', ogg, last + 6)[0], channels

def rules():
    for line in open(f'{ROOT}/tools/packs.txt'):
        words = line.split('#')[0].split()
        for pattern in words[1:]: yield words[0], pattern

def gather(extra):
    """{pack: [(name, bytes)]}, in the order of tools/packs.txt."""
    have = {f'{d}/{f}': f'{ROOT}/{d}/{f}' for d in ('audio', 'letters', 'shaders') for f in os.listdir(f'{ROOT}/{d}') if os.path.isfile(f'{ROOT}/{d}/{f}')}
    have = {n: p for n, p in have.items() if not n.startswith('audio/') or n.endswith('.ogg')}
    for name, path in extra.items():
        if path: have[name] = path
        else: have = {n: p for n, p in have.items() if not fnmatch.fnmatchcase(n, name)}
    packs, placed = {}, set()
    for pack, pattern in rules():
        if pack == 'order': packs[pattern] = []; continue
        for name in sorted(have):
            if name in placed or not fnmatch.fnmatchcase(name, pattern): continue
            placed.add(name)
            if pack != '-': packs[pack].append((name, open(have[name], 'rb').read()))
    left = set(have) - placed
    assert not left, f'tools/packs.txt has no pack for {sorted(left)[:9]}'
    sounds = [(n, *length(b, n)) for files in packs.values() for n, b in files if n.endswith('.ogg')]
    first = next(iter(packs))
    packs[first].insert(0, ('sounds.txt', ''.join(f'{n} {f} {c}\n' for n, f, c in sorted(sounds)).encode()))
    return packs

def write(files):
    rows, body, at = b'', [], 16 + 80 * len(files)
    for name, data in files:
        assert len(name.encode()) < 56, name
        small = data
        if not name.endswith('.ogg'):
            z = zlib.compressobj(9, zlib.DEFLATED, -15); small = z.compress(data) + z.flush()
            if len(small) >= len(data): small = data
        rows += struct.pack('<56sQQQ', name.encode(), at, len(small), len(data))
        body += [small, bytes(-len(small) % 16)]; at += len(small) + -len(small) % 16
    return struct.pack('<8sII', b'BLOOMPK1', len(files), 0) + rows + b''.join(body)

def pack(out, extra):
    """Write the packs. Gives (pack, file, bytes, bytes unpacked) for each."""
    os.makedirs(out, exist_ok=True)
    told = []
    for name, files in gather(extra).items():
        data = write(files)
        file = f'{name}.{hashlib.sha256(data).hexdigest()[:12]}.pack'
        open(f'{out}/{file}', 'wb').write(data)
        told.append((name, file, len(data), sum(len(b) for _, b in files)))
    open(f'{out}/packs.txt', 'w').write(''.join(f'{n} {f} {b}\n' for n, f, b, _ in told))
    return told

if __name__ == '__main__':
    if len(sys.argv) < 2 or sys.argv[1].startswith('-'): sys.exit(__doc__)
    for name, file, size, full in pack(sys.argv[1], dict(a.split('=', 1) for a in sys.argv[2:])):
        print(f'{size / 1e6:7.2f} MB  {file}  ({full / 1e6:.2f} MB unpacked)')
