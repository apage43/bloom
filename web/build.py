#!/usr/bin/env python3
"""Build the browser version into web/dist.

    python3 web/build.py            everything
    python3 web/build.py page       only the page and the packs
    python3 web/build.py shaders    those and the shaders

The game is compiled to WebAssembly from the same Blood files as native, and
every shader is converted from the GLSL in shaders/, which stays the only
source. Every file of web/dist but index.html carries a hash of its contents in
its name: a server may let browsers keep those for good, and must have them ask
for index.html each time. Needs clang, glslangValidator, and naga-cli 31.0.1:

    cargo install naga-cli --version 31.0.1 --locked --root .blood/web/cargo
"""
import concurrent.futures, hashlib, json, os, re, shutil, subprocess, sys, time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WORK = f'{ROOT}/.blood/web'
DIST = f'{ROOT}/web/dist'
SITE = 'https://bloom.plausiblyreliable.com'
NAGA = os.environ.get('NAGA') or f'{WORK}/cargo/bin/naga'
SLIM = os.environ.get('SLIM', '-O')
BLOOD = os.path.expanduser('~/.blood/toolchains/v0.0.24/blood')

# ---- The game -------------------------------------------------------------
def wasm():
    pkg = f'{WORK}/pkg'
    shutil.rmtree(pkg, ignore_errors=True)
    os.makedirs(pkg)
    # The game's files may stand in folders of their own; the copy keeps them.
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
    for f in os.listdir(f'{ROOT}/web/blood'):
        shutil.copy(f'{ROOT}/web/blood/{f}', pkg)
    subprocess.run([BLOOD, 'build', 'bloom.main', '--release', '--target', 'wasm32-wasip1', '-o', f'{WORK}/bloom.wasm'], cwd=pkg, check=True)

# ---- The shaders ----------------------------------------------------------
# WebGPU has no loose uniforms. Everything a frame sets once stands in one
# block, and what changes from draw to draw in a second. Every shader sees the
# same two blocks, so one buffer serves them all; render.js fills them by name.
FRAME = '''vec3 eye; float time; vec3 epicenter; float garden; vec3 lightCenter; float front;
    vec2 nursery; float aspect; float focal; float lift; int stirred; int numLights; bool macroView;
    mat3 cam; mat3 solar; mat3 afterglow; mat3 skylight; mat3 lowsun;
    vec4 windowUV[4]; vec4 tileUV[4]; vec4 glowUV[4]; vec4 lights[48]; vec4 stirs[48];
    vec3 impulse; float victory; ivec2 drawn; float reduced; bool indirectLight; bool zeroToOne'''
DRAW = '''int layer; int mesh; int cascade; bool laying; int base; int start; int total; int most; ivec2 grid; ivec2 screen;
    uint found; uint spare; uint lists; int room; int stage; int kind; int late; bool shade'''

def block(text):
    out, at = [], 0
    for d in text.split(';'):
        kind, name, count = re.fullmatch(r'\s*(\w+)\s+(\w+)(?:\[(\d+)\])?\s*', d).groups()
        size, align = {'float': (4, 4), 'int': (4, 4), 'bool': (4, 4), 'uint': (4, 4), 'ivec2': (8, 8), 'vec2': (8, 8), 'vec3': (12, 16), 'vec4': (16, 16), 'mat3': (48, 16)}[kind]
        at = (at + align - 1) // align * align
        out.append(dict(name=name, type=kind, count=int(count or 1), at=at, array=bool(count)))
        at += size * int(count or 1)
    return out, (at + 15) // 16 * 16
BLOCKS = {'Frame': block(FRAME), 'Draw': block(DRAW)}
KNOWN = {m['name']: m for b, _ in BLOCKS.values() for m in b}

def body(name, opt, alone):
    t = open(f'{ROOT}/shaders/{name}').read()
    def define(what, value):
        nonlocal t
        assert f'#define {what} 0' in t, (name, what)
        t = t.replace(f'#define {what} 0', f'#define {what} {value}', 1)
    if name == 'lit.frag':
        if opt.get('rooms') == 1: define('ROOMS', 1)
        if opt.get('rooms') == 2: define('UPLAND', 1)
        define('KIND', opt.get('kind', 0))
        if not alone: t = t[:t.index('\nvoid main()') + 1]
    if name == 'flesh.frag': define('SHOWS', opt['shows'])
    if name == 'flesh_mend.comp': t = re.sub(r'\bmost\b', 'lists', t) # another number than flesh_near.comp's
    return re.sub(r'#version[^\n]*', '', t)

# The animals' shaders read up to twelve buffers and write to pictures of
# several numbers a pixel. WebGPU promises eight buffers, and lets no shader
# read and write such a picture. So for the browser everything that is handed in
# anew each frame lies in one buffer, one list behind the other with room to
# spare (TISSUES, which flesh.js fills), and the page, `where` to `won`, in two.
TISSUES = [('Strand', 'strands', 4096, 128), ('Lean', 'leans', 4096, 64), ('Reach', 'reaches', 4096, 32), ('Gash', 'gashes', 256, 64),
    ('Pelt', 'pelts', 64, 144), ('Patch', 'patches', 4096, 16), ('uint', 'nears', 1 << 20, 4)]
SHEET = '''layout(std430,binding=17) %sbuffer Where { uvec4 where_[]; };
struct Rest { uvec2 what; float tried; uint won; };
layout(std430,binding=18) %sbuffer Rests { Rest rests[]; };
uint cell_(ivec2 p) { return uint(p.y*screen.x+p.x); }
uvec4 load_where(ivec2 p) { return where_[cell_(p)]; }
uvec4 load_what(ivec2 p) { return uvec4(rests[cell_(p)].what,0u,1u); }
vec4 load_tried(ivec2 p) { return vec4(rests[cell_(p)].tried,0.,0.,1.); }
uvec4 load_won(ivec2 p) { return uvec4(rests[cell_(p)].won,0u,0u,1u); }
uvec4 fetch_where(ivec2 p,int level) { return all(lessThan(p,screen))?where_[cell_(p)]:uvec4(~0u); }
uvec4 fetch_what(ivec2 p,int level) { return load_what(p); }
'''
STORES = '''void store_where(ivec2 p,uvec4 v) { where_[cell_(p)]=v; }
void store_what(ivec2 p,uvec4 v) { rests[cell_(p)].what=v.xy; }
void store_tried(ivec2 p,vec4 v) { rests[cell_(p)].tried=v.x; }
void store_won(ivec2 p,uvec4 v) { rests[cell_(p)].won=v.x; }
void top_won(ivec2 p,uint v) { atomicMax(rests[cell_(p)].won,v); }
'''
def gathered(t, stage):
    # What takes in the names of the near ones is what writes them down.
    names = '#define SEARCH' in t
    if names: t = t.replace('mine[', 'patches[').replace('names[', 'nears[')
    shapes = ''
    def shape(m):
        nonlocal shapes
        shapes += m[0] + '\n'
        return ''
    if 'buffer Strands' in t:
        t = re.sub(r'struct (?:Reach|Lean) \{[^}]*\};', shape, t)
        lists = ' '.join(f'{kind} {name}[{n}];' for kind, name, n, _ in TISSUES)
        t = re.sub(r'layout\(std430,binding=2\) readonly buffer Strands [^\n]*', lambda m: f'{shapes}layout(std430,binding=2) {"" if names else "readonly "}buffer Tissues {{ {lists} }};', t, count=1)
        t = re.sub(r'layout\(std430,binding=\d+\) (?:readonly |writeonly )?buffer (?:Pelts|Patches|Nears|Gashes|Reaches|Leans|Mine|Names) \{[^}]*\};', '', t)
    first = True
    def sheet(m):
        nonlocal first
        if not first: return ''
        first = False
        way = '' if stage == 'comp' else 'readonly '
        return 'uniform ivec2 screen;\n' + SHEET % (way, way) + (STORES if stage == 'comp' else '')
    t = re.sub(r'layout\(binding=\d+(?:,\w+)?\)\s*(?:readonly |writeonly )?uniform u?(?:image|sampler)2D (?:where|what|tried|won);', sheet, t)
    if not first:
        for call, ours in (('imageLoad', 'load'), ('imageStore', 'store'), ('texelFetch', 'fetch'), ('imageAtomicMax', 'top')):
            t = re.sub(rf'\b{call}\((where|what|tried|won),', rf'{ours}_\1(', t)
        t = re.sub(r'\b(?:imageSize\((?:where|tried)\)|textureSize\(where,0\))', 'screen', t)
    return t

# The pictures one step hands the next are made once, as large as they ever get.
# While less is drawn (ui/hold.blood) it lies in the corner where counting
# starts, and so do its smaller copies. To the shaders it is all there is: they
# ask for its size and for places in it by share of its width, and nothing past
# its edge is ever read. When all of it is drawn nothing changes, to the bit.
CORNERS = {'hdr': 'drawn', 'depth': 'drawn', 'lighting': '(drawn+1)/2', 'picture': 'drawn'}
def cornered(t):
    for name, size in CORNERS.items():
        told = f'layout\\(binding=\\d+\\)\\s*uniform sampler2D {name};'
        if not re.search(told, t) or not re.search(rf'texture(?:Size|Lod)\({name},', t): continue
        t = re.sub(rf'\btextureSize\({name},', f'size_{name}(', t)
        t = re.sub(rf'\btextureLod\({name},', f'seen_{name}(', t)
        place = 'vec2 place_(vec2 p,ivec2 own,ivec2 all) { return clamp(p*vec2(own),vec2(.5),vec2(own)-.5)/vec2(all); }\n'
        look = f'textureLod({name},place_(p,size_{name}(%s),textureSize({name},%s)),float(%s))'
        rest = 'return ' + look % (0, 0, 0) + ';' if name != 'hdr' else (
            'int top=findMSB(max(drawn.x,drawn.y)); l=clamp(l,0.,float(top)); int a=int(l); float part=l-float(a);\n'
            f'    vec4 c={look % ("a", "a", "a")};\n    if (part>0.) c=mix(c,{look % ("a+1", "a+1", "a+1")},part);\n    return c;')
        t = re.sub(told, lambda m: f'''{m[0]}
{"uniform ivec2 drawn;" if "uniform ivec2 drawn;" not in t else ""}
{place if "vec2 place_(" not in t else ""}ivec2 size_{name}(int l) {{ return max({size}>>l,ivec2(1)); }}
vec4 seen_{name}(vec2 p,float l) {{
    if ({size}==textureSize({name},0)) return textureLod({name},p,l);
    {rest}
}}''', t)
    return t

def vulkan(t, stage, varyings, uses):
    """Desktop GLSL to what glslang wants for SPIR-V. `varyings` gives every
    value handed from corner to pixel its place, by name; `uses` collects what
    the shader reads, for render.js to build matching layouts."""
    t = re.sub(r'//[^\n]*', '', t)
    paged = '#define flat\n' in t # flesh_page.glsl: nothing comes in from corners
    t = cornered(gathered(t, stage)).replace('writeonly buffer', 'buffer') # which WebGPU does not know
    names = set()
    def loose(m):
        for one in m[2].split(','):
            name, count = re.fullmatch(r'\s*(\w+)(?:\[(\d+)\])?\s*', one).groups()
            want = KNOWN.get(name)
            assert want and want['type'] == m[1] and want['count'] == int(count or 1), f'uniform {m[1]} {one}: not in FRAME or DRAW in web/build.py'
            names.add(name)
        return ''
    def texture(m):
        b, kind, name = int(m[1]), m[2], m[3]
        shape = kind.replace('usampler', '').replace('sampler', '').replace('Shadow', '')
        sampler = 'samplerShadow' if 'Shadow' in kind else 'sampler'
        uses['textures'][name] = dict(binding=b, kind=kind)
        return (f'layout(set=1,binding={b}) uniform {"u" if kind[0] == "u" else ""}texture{shape} {name}_t;\n'
                f'layout(set=1,binding={b + 32}) uniform {sampler} {name}_s;\n#define {name} {kind}({name}_t,{name}_s)\n')
    t = re.sub(r'\buniform\s+(?!u?sampler)(\w+)\s+([\w\s,\[\]]+);', loose, t)
    t = re.sub(r'layout\(binding=(\d+)\)\s*uniform\s+(u?sampler\w+)\s+(\w+)\s*;', texture, t)
    def store(m):
        uses['buffers'][m[3]] = dict(binding=int(m[1]), readonly='readonly' in m[2])
        return f'layout(std430,set=2,binding={m[1]}) {m[2]}buffer {m[3]}'
    t = re.sub(r'layout\(std430,\s*binding=(\d+)\)\s*((?:\w+\s+)*)buffer\s+(\w+)', store, t)
    if stage == 'frag' and paged: t = re.sub(r'(?m)^out vec4 (\w+);', r'layout(location=0) out vec4 \1;', t)
    elif stage != 'comp':
        way = 'out' if stage == 'vert' else 'in'
        def varying(m):
            flat, kind, out = m[1] or '', m[3], ''
            for name in re.split(r'\s*,\s*', m[4].strip()):
                if stage == 'vert': varyings[name] = (len(varyings), flat.strip(), kind)
                assert name in varyings and varyings[name][1:] == (flat.strip(), kind), (name, flat, kind)
                out += f'layout(location={varyings[name][0]}) {flat}{way} {kind} {name};\n'
            return out
        t = re.sub(rf'(?m)^(flat\s+)?({way})\s+(\w+)\s+([\w\s,]+);', varying, t)
        if stage == 'frag': t = re.sub(r'(?m)^out vec4 (\w+);', r'layout(location=0) out vec4 \1;', t)
    t = t.replace('gl_VertexID', 'gl_VertexIndex').replace('gl_InstanceID', 'gl_InstanceIndex')
    blocks = ''
    for i, (title, (members, _)) in enumerate(BLOCKS.items()):
        # What this shader does not ask for keeps its place under another name.
        rows = ' '.join(f'{m["type"]} {m["name"] if m["name"] in names else "unused_" + m["name"]}{"[%d]" % m["count"] if m["array"] else ""};' for m in members)
        blocks += f'layout(std140,set=0,binding={i}) uniform {title} {{ {rows} }};\n'
    # naga has these two answer in the kind of number they were asked with.
    signed = ''.join(f'#define {f}(x) {f}(int(x))\n' for f in ('bitCount', 'findLSB') if f in t)
    return '#version 450 core\n#define WEB 1\n' + signed + blocks + t

PROGRAMS = {}
for r in range(3):
    for k in range(6): PROGRAMS[f'room{r}-{k}'] = (['mesh.vert'], ['lit.frag'], dict(rooms=r, kind=k))
PROGRAMS.update({
    'solid': (['mesh.vert'], [], {}),
    'sky': (['screen.vert'], ['sky.frag'], {}), 'indirect': (['screen.vert'], ['indirect.frag'], {}),
    'steam': (['mesh.vert'], ['steam.frag'], {}),
    # These draw to the page itself, whose first row is the top one.
    'post': (['screen.vert'], ['post.frag'], dict(page=True)), 'enlarge': (['screen.vert'], ['enlarge.frag'], dict(page=True)), 'ui': (['ui.vert'], ['ui.frag'], dict(page=True)),
})

CELLS, BODY, RULE, ROUND = 'flesh_cells.glsl', 'flesh.glsl', 'flesh_rule.glsl', 'flesh_round.glsl'
CUT, LOOSE, TILES, HAND = 'flesh_cut.glsl', 'flesh_loose.glsl', 'flesh_tiles.glsl', 'flesh_hand.glsl'
sums = lambda *files: (list(files), [], dict(comp=True))
# As `flesh_init` in native/flesh.c puts them together.
PROGRAMS.update({f'flesh-skin{k}': (['flesh_tile.vert'], ['flesh_page.glsl', 'lit.frag', CELLS, BODY, CUT, 'flesh.frag'], dict(shows=k)) for k in range(6)})
PROGRAMS.update({
    'flesh-shadow': ([CELLS, BODY, 'flesh.vert'], [], {}), 'flesh-veil': ([CELLS, BODY, 'flesh.vert'], [CELLS, BODY, RULE, 'flesh_veil.frag'], {}),
    'flesh-loose': ([CELLS, BODY, 'flesh_loose.vert'], [CELLS, BODY, RULE, 'flesh_loose.frag'], {}),
    'flesh-others': ([CELLS, BODY, 'flesh_loose.vert'], [CELLS, BODY, RULE, ROUND, 'flesh_others.frag'], {}),
    'flesh-lay': (['flesh_tile.vert'], ['flesh_lay.frag'], {}),
    'flesh-near': sums('flesh_search.glsl', BODY, 'flesh_near.comp'), 'flesh-shape': sums(BODY, 'flesh_shape.comp'), 'flesh-cell': sums(BODY, 'flesh_cell.comp'),
    'flesh-mark': sums(BODY, TILES, 'flesh_mark.comp'), 'flesh-count': sums(ROUND, 'flesh_count.comp'),
    'flesh-gather': sums(CELLS, BODY, RULE, ROUND, LOOSE, TILES, HAND, 'flesh_gather.comp'), 'flesh-between': sums(BODY, ROUND, TILES, HAND, 'flesh_between.comp'),
    'flesh-solve': sums('flesh_field.glsl', CELLS, BODY, CUT, RULE, ROUND, LOOSE, 'flesh_solve.comp'),
    'flesh-edge': sums('flesh_field.glsl', CELLS, BODY, CUT, ROUND, LOOSE, 'flesh_edge.comp'),
    'flesh-mend': sums('flesh_keep.glsl', CELLS, BODY, TILES, 'flesh_mend.comp'),
})

def convert(name, stage, text, page):
    """GLSL -> SPIR-V -> WGSL. naga turns the picture over (`position.y=-y`),
    so that a picture lies in memory as OpenGL lays it, first row at the bottom,
    and every sum in the shaders about places in a picture still holds."""
    # Kept from build to build, under a name made of all that goes into it.
    kept = f'{WORK}/made/{hashlib.sha256(repr((stage, page, SLIM, NAGA, text, convert.__code__.co_code, apart.__code__.co_code, apart.__code__.co_consts, convert.__code__.co_consts)).encode()).hexdigest()[:24]}'
    if os.path.exists(kept): return open(kept).read(), ''
    f = f'{WORK}/shaders/{name}.{stage}'
    open(f, 'w').write(text)
    r = subprocess.run(['glslangValidator', '-V', '--target-env', 'vulkan1.1', '-S', stage, f, '-o', f + '.spv'], capture_output=True, text=True)
    if r.returncode: return None, 'glslang: ' + '\n'.join([l for l in r.stdout.split('\n') if 'ERROR' in l][:4])
    # Every copy of the room shader carries all the others' materials until a
    # compiler sees they are never asked for. Seen here, there is a third as
    # much to fetch and to compile.
    if SLIM: subprocess.run(['spirv-opt', *SLIM.split(), f + '.spv', '-o', f + '.spv'], check=True)
    r = subprocess.run([NAGA, f + '.spv', f + '.wgsl', '--compact'] + (['--keep-coordinate-space'] if page else []), capture_output=True, text=True)
    if r.returncode: return None, 'naga: ' + r.stderr.strip()[:900]
    text = open(f + '.wgsl').read()
    # naga makes `a%b` of whole numbers a division of broken ones, rounded down,
    # and a card may hold 37/37 for a hair less than 1. Nothing below nothing is
    # ever divided so here, and then WebGPU's own `%` is the same, and exact.
    text = re.sub(r'\(([\w.]+) - \(i32\(floor\(\(f32\(\1\) / f32\((\w+)\)\)\)\) \* \2\)\)', r'(\1 % \2)', text)
    if re.search(r'floor\(\(f32\([\w.]+\) / f32\(', text): return None, 'a remainder of whole numbers was not recognised'
    # Our shaders ask for slopes inside branches, as OpenGL allows.
    if stage == 'frag': text = 'diagnostic(off,derivative_uniformity);\n' + text
    if stage == 'vert' and 'gl_VertexIndex: u32' in text: text = apart(text)
    open(kept, 'w').write(text)
    return text, ''

def apart(text):
    """Twenty programs share one vertex stage. NVIDIA's driver (620.85, Linux),
    building many shaders side by side, now and then falls over or hands the
    card nonsense, which takes the page down; it did so less often when no two
    were built from the same words. So each carries a number of its own, `own`,
    in a place that counts to the compiler and never comes true: no mesh has
    that many corners. It is not a cure: see `options.fail` in main.js."""
    at = text.rindex('    main_1();\n') + len('    main_1();\n')
    place = re.search(r'(\w+)\.gl_Position', text[at:])[1]
    return f'override own: u32 = 0u;\n{text[:at]}    if (gl_VertexIndex == own) {{ {place}.gl_Position.w = 0.; }}\n{text[at:]}'

def trimmed(text, frag):
    """OpenGL joins the two stages of a program and drops what is worked out at
    the corners and never read. Nothing here does, so it is done now: a value
    `frag` does not take in stays inside the stage, where it dies out."""
    read = set(re.findall(r'@location\((\d+)\)', frag[frag.rindex('fn main('):].split('->')[0])) if frag else set()
    return re.sub(r'layout\(location=(\d+)\) (?:flat\s+)?out (\w+ \w+;)', lambda m: m[0] if m[1] in read else m[2], text)

def shaders():
    shutil.rmtree(f'{WORK}/shaders', ignore_errors=True)
    os.makedirs(f'{WORK}/shaders'); os.makedirs(f'{WORK}/made', exist_ok=True)
    manifest, code, wanted = {}, {}, {}
    for name, (vert, frag, opt) in PROGRAMS.items():
        varyings, manifest[name] = {}, {}
        for stage, files in [('comp' if opt.get('comp') else 'vert', vert), ('frag', frag)]:
            if not files: continue
            uses = dict(textures={}, buffers={})
            text = vulkan('\n'.join(body(f, opt, len(files) == 1) for f in files), stage, varyings, uses)
            wanted[name, stage] = text, bool(opt.get('page'))
            manifest[name][stage] = uses
    # Colour before corners: what the colour stage turned out to read decides
    # what the corners hand on.
    for turn in (['frag', 'comp'], ['vert']):
        jobs = {}
        for (name, stage), (text, page) in wanted.items():
            if stage not in turn: continue
            if stage == 'vert': text = trimmed(text, code.get(manifest[name].get('frag', {}).get('code')))
            jobs.setdefault((stage, text, page), []).append(name)
        with concurrent.futures.ThreadPoolExecutor(16) as pool:
            done = list(pool.map(lambda j: convert(j[1][0], *j[0]), jobs.items()))
        bad = [f'{names[0]}.{job[0]}: {why}' for (job, names), (_, why) in zip(jobs.items(), done) if why]
        if bad: sys.exit('\n'.join(bad))
        for (job, names), (text, _) in zip(jobs.items(), done):
            code[f'{names[0]}.{job[0]}'] = text
            for name in names:
                own = manifest[name][job[0]]
                own['code'] = f'{names[0]}.{job[0]}'
                if not name.startswith('flesh'): continue
                # Only what it really asks for counts against the limits.
                used = {int(b): 'read_write' not in how for b, how in re.findall(r'@group\(2\) @binding\((\d+)\)\s*var<storage([^>]*)>', text)}
                seen = {int(b) for b in re.findall(r'@group\(1\) @binding\((\d+)\)', text)}
                own['buffers'] = {n: dict(b, readonly=used[b['binding']]) for n, b in own['buffers'].items() if b['binding'] in used}
                own['textures'] = {n: x for n, x in own['textures'].items() if x['binding'] in seen}
                assert len(own['buffers']) == len(used) <= 8, (name, used, own['buffers'])
    layout = {title: dict(size=size, members={m['name']: [m['at'], m['type'], m['count']] for m in rows}) for title, (rows, size) in BLOCKS.items()}
    at, tissues = 0, {}
    for _, name, n, size in TISSUES: tissues[name] = [at, n * size]; at += n * size
    json.dump(dict(blocks=layout, tissues=tissues, programs=manifest, code=code), open(f'{WORK}/shaders.json', 'w'))
    print(f'shaders: {len(code)} stages of {len(manifest)} programs, {os.path.getsize(WORK + "/shaders.json") // 1024} KB')

# ---- Sound ----------------------------------------------------------------
def decoder():
    """One reader of .ogg files for every browser, instead of each one's own."""
    d = f'{ROOT}/web/decoder'
    subprocess.run(['clang', '--target=wasm32', '-O3', '-msimd128', '-mbulk-memory', '-std=gnu11', '-ffreestanding', '-nostdlib', '-w', f'-I{d}',
        '-Wl,--no-entry', '-Wl,--allow-undefined', '-Wl,-z,stack-size=262144', '-o', f'{WORK}/decoder.wasm', f'{d}/decoder.c'], check=True)

# ---- The page -------------------------------------------------------------
def version():
    """What a player's report says was played: the day and the number of the commit.
    tools/release.sh gives it; what is built by hand says so."""
    if os.environ.get('BLOOM_VERSION'): return os.environ['BLOOM_VERSION']
    r = subprocess.run(['git', 'rev-parse', '--short', 'HEAD'], cwd=ROOT, capture_output=True, text=True)
    return 'not a release, near ' + (r.stdout.strip() or '?')
def page():
    sys.path.insert(0, f'{ROOT}/tools')
    import pack
    shutil.rmtree(DIST, ignore_errors=True)
    os.makedirs(DIST)
    name = lambda data: hashlib.sha256(data).hexdigest()[:12]
    files = {}
    for one in ('bloom', 'decoder'):
        data = open(f'{WORK}/{one}.wasm', 'rb').read()
        files[one] = f'{one}.{name(data)}.wasm'
        open(f'{DIST}/{files[one]}', 'wb').write(data)
    told = pack.pack(DIST, {'shaders/*': '', 'shaders.json': f'{WORK}/shaders.json'})
    os.remove(f'{DIST}/packs.txt') # the page says it itself
    files['packs'] = [dict(name=n, url=f, bytes=b) for n, f, b, _ in told]
    # The scripts ask for each other by name, so their folder has the hash.
    src = {f: open(f'{ROOT}/web/src/{f}', 'rb').read() for f in sorted(os.listdir(f'{ROOT}/web/src'))}
    html = src.pop('index.html').decode()
    for f, b in src.items(): subprocess.run(['node', '--input-type=module', '--check', '-'], input=b, check=True) # a page that can't be read says nothing
    folder = 'page.' + name(b''.join(f.encode() + b for f, b in src.items()))
    os.makedirs(f'{DIST}/{folder}')
    for f, b in src.items(): open(f'{DIST}/{folder}/{f}', 'wb').write(b)
    early = ''.join(f'<link rel="modulepreload" href="{folder}/{f}">\n' for f in src if f not in ('speaker.js', 'mixer.js', 'decode.js'))
    assert '<!--files-->' in html and '"main.js"' in html
    html = html.replace('<!--version-->', version())
    # The picture beside a link. It has to be asked for by its whole address.
    # Made from the title, its menu hidden with F1:
    #   BLOOM_SIZE=2400x1260 BLOOM_SCRIPT="tap F1;wait 7;shot card.png;quit" ./bloom
    #   magick card.png -resize 1200x630! -strip -sampling-factor 4:4:4 -quality 90 web/card.jpg
    card = open(f'{ROOT}/web/card.jpg', 'rb').read()
    shown = f'card.{name(card)}.jpg'
    open(f'{DIST}/{shown}', 'wb').write(card)
    html = html.replace('<!--site-->', SITE).replace('<!--card-->', shown)
    html = html.replace('<!--files-->', early + f'<script type="application/json" id="files">{json.dumps(files)}</script>').replace('"main.js"', f'"{folder}/main.js"')
    open(f'{DIST}/index.html', 'w').write(html)
    # In a folder, so that every server answers to the same address, `licences/`.
    os.makedirs(f'{DIST}/licences')
    text = open(f'{ROOT}/web/licences.html').read()
    for mark, file in (('<!--letters-->', 'letters/LICENSES.txt'), ('<!--programs-->', 'web/LICENSES.txt')):
        assert mark in text
        text = text.replace(mark, __import__('html').escape(open(f'{ROOT}/{file}').read().replace('\x0c', '').strip(), quote=False))
    open(f'{DIST}/licences/index.html', 'w').write(text)
    # What a visitor fetches. Servers pack .wasm, .js and .html on the way.
    sent = lambda path: len(subprocess.run(['brotli', '-q', '5', '-c', path], capture_output=True, check=True).stdout)
    small = {'game': sent(f'{DIST}/{files["bloom"]}'), 'decoder': sent(f'{DIST}/{files["decoder"]}'),
        'page': sent(f'{DIST}/index.html') + sum(sent(f'{DIST}/{folder}/{f}') for f in src), **{n: b for n, _, b, _ in told}}
    print('to fetch, MB: ' + ', '.join(f'{n} {b / 1e6:.2f}' for n, b in small.items()) +
        f'; before play {(small["game"] + small["page"] + told[0][2]) / 1e6:.2f}, all {sum(small.values()) / 1e6:.2f}')

if __name__ == '__main__':
    os.makedirs(WORK, exist_ok=True)
    start, only = time.time(), sys.argv[1:]
    decoder()
    if 'page' not in only: shaders()
    if not only: wasm()
    page()
    print(f'web/dist built in {time.time() - start:.1f} s')
