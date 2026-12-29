#!/usr/bin/env python3
"""Turns the browser build's WGSL (bloom/.blood/web/shaders.json) into Spawn parts.

convert.py SHADERS_JSON OUT [rooms, 012]

Spawn shares one name space between all shader text, binds buffers and pictures
by name, projects a world position itself and draws upright. So each module's
names get a prefix, the Frame and Draw blocks become one buffer and one private
value, pictures become shared ones, and d/dy turns round.
"""
import json, re, sys
src, out = sys.argv[1:3]
rooms = sys.argv[3] if len(sys.argv) > 3 else '012'
J = json.load(open(src))
CODE, FRAME = J['code'], J['blocks']['Frame']
WGSL = {'float': 'f32', 'int': 'i32', 'bool': 'u32', 'uint': 'u32', 'vec2': 'vec2f', 'vec3': 'vec3f', 'vec4': 'vec4f', 'ivec2': 'vec2i', 'mat3': 'mat3x3f'}

def frame_struct():
    rows = []
    for name, (at, kind, count) in FRAME['members'].items():
        rows.append(f'{name}:' + (f'array<vec4f,{count}>' if count > 1 else WGSL[kind]))
    return 'struct BlFrame{' + ','.join(rows) + '}'
DRAW = 'struct BlDraw{layer:i32,mesh:i32,cascade:i32,laying:u32}'

def convert(code, prefix):
    """-> (text, args of main [(name,type,where)], body-less facts)"""
    t = re.sub(r'(?m)^(diagnostic|enable|override)[^\n]*\n', '', CODE[code])
    t = re.sub(r'//[^\n]*', '', t)
    # the blocks
    t = re.sub(r'struct (Frame|Draw|gl_PerVertex) \{.*?\n\}\n', '', t, flags=re.S)
    subst = {}
    for v, kind in re.findall(r'var<uniform> (\w+): (Frame|Draw);', t):
        subst[v] = 'blF' if kind == 'Frame' else 'blD'
    t = re.sub(r'@group\(\d\) @binding\(\d+\)\s*\n?\s*var[^;]*;', '', t)
    # what a vertex shader hands on
    pv = re.search(r'var<private> (\w+): gl_PerVertex[^;]*;', t)
    if pv:
        t = t.replace(pv[0], f'var<private> {pv[1]}_pos: vec4<f32>;')
        t = re.sub(rf'\b{pv[1]}\.gl_Position\b', f'{pv[1]}_pos', t)
    # the entry
    entry = re.search(r'@(vertex|fragment)\s*fn main\((.*?)\)\s*->\s*([^{]*)\{(.*)\n\}\s*$', t, re.S)
    assert entry, code
    head = t[:entry.start()]
    args = []
    for a in re.split(r',\s*(?=@)', entry[2]):
        m = re.fullmatch(r'\s*((?:@\w+(?:\([^)]*\))?\s*)+)(\w+): (.*?)\s*', a, re.S)
        args.append((m[2], m[3], m[1].strip()))
    outs = {}
    vo = re.search(r'struct VertexOutput \{(.*?)\n\}\n', head, re.S)
    if vo:
        head = head.replace(vo[0], '')
        ret = re.search(r'return VertexOutput\((.*?)\);', entry[4], re.S)
        sets = dict(re.findall(r'let (\w+) = ([\w.]+);', entry[4]))
        fields = re.findall(r'((?:@\w+(?:\([^)]*\))?\s*)+)(\w+): ([^,\n]+),', vo[1])
        for (deco, _, kind), val in zip(fields, re.split(r',\s*', ret[1])):
            loc = re.search(r'@location\((\d+)\)', deco)
            if loc: outs[int(loc[1])] = (sets[val], kind, 'flat' in deco)
    into = {b: a for a, b in re.findall(r'(\w+) = (?:i32\()?(\w+)\)?;', entry[4])}
    # own names
    names = set(re.findall(r'(?m)^(?:var(?:<[^>]*>)?|const|fn|struct|override) (\w+)', head))
    names |= {n for n in re.findall(r'(?m)^\s*var<private> (\w+)', head)}
    for n in names: subst.setdefault(n, f'{prefix}{n}')
    order = sorted(subst, key=len, reverse=True)
    pat = re.compile(r'(?<![.\w])(' + '|'.join(map(re.escape, order)) + r')\b(?!:(?! *(?:Frame|Draw)))') if order else None
    def rename(s): return pat.sub(lambda m: subst[m[1]], s) if pat else s
    # a declaration's own name is followed by a colon
    head = re.sub(r'(?m)^var<private> (\w+):', lambda m: f'var<private> {subst[m[1]]}:', head)
    head = rename(head)
    # pictures
    for name in ('mineral', 'noiseMap', 'field', 'dither'):
        to = {'mineral': 'blMineral', 'noiseMap': 'blNoise', 'dither': 'blNoise', 'field': 'blField'}[name]
        head = re.sub(rf'\b{name}_t\b', to, head); head = re.sub(rf'\b{name}_s\b', 'repeatSampler', head)
    for name in ('depthMap', 'glowMap', 'lowMap', 'solarDepth'):
        to = {'depthMap': 'blShade', 'solarDepth': 'blShade', 'glowMap': 'blGlow', 'lowMap': 'blLow'}[name]
        head = re.sub(rf'textureSampleCompareLevel\({name}_t, {name}_s, ', f'{to}_cmp(', head)
        head = re.sub(rf'textureDimensions\({name}_t[^)]*\)', f'{to}_size', head)
    head = re.sub(r'\bdpdy\(', '-dpdy(', head)
    # the finished pictures: upright here, bottom row first there
    for name, to in (('hdr', 'blScene'), ('lighting', 'blLight'), ('depth', 'blDepth')):
        head = re.sub(rf'textureSampleLevel\({name}_t, {name}_s, ', f'{to}_at(', head)
        head = re.sub(rf'textureLoad\({name}_t, ', f'{to}_load(', head)
        if name == 'hdr': head = re.sub(r'textureDimensions\(hdr_t, ', 'blScene_size(', head)
        head = re.sub(rf'\b{name}_t\b', to, head)
    # plain sampling as the original's cards do it: Spawn's repeatSampler looks four ways at a slant
    for to in ('blMineral', 'blNoise', 'blField'):
        head = re.sub(rf'textureSample\({to}, repeatSampler, ', f'{to}_tap(', head)
        head = re.sub(rf'textureSampleGrad\({to}, repeatSampler, ', f'{to}_grad(', head)
    return re.sub(r'\n\s*', '\n', head), args, {k: (subst.get(v[0], v[0]), v[1], v[2]) for k, v in outs.items()}, (subst.get(pv[1] + '_pos', pv[1] + '_pos') if pv else None), {**subst, 'arg': {a: subst.get(b, b) for a, b in into.items()}}

GIVE = {'vertex': 'q.p', 'normal': 'q.n', 'bladeUV': 'q.uv', 'center': 'q.center', 'axisX': 'q.x', 'axisY': 'q.y', 'axisZ': 'q.z',
        'tint': 'q.tint', 'properties': 'q.properties', 'gl_VertexIndex': 'i32(q.i)'}

HULLS = {}  # the vertex programs, one text for all three looks of the room and for the steam
def hull(p):
    """-> (outs, position, names) of a vertex program; its text goes to hulls.js once"""
    code = p['vert']['code']
    if code not in HULLS:
        HULLS[code] = convert(code, 'steam_' if code == 'steam.vert' else f'v{code[6]}_')
    return HULLS[code][1:]
def wire(fargs, fs, outs):
    fields, sets, gets = [], [], []
    for a, t, d in fargs:
        if '@location' not in d: continue
        if a == 'P': gets.append(f'{fs["arg"][a]}=c.Q;'); continue
        src, kind_, flat = outs[int(re.search(r'@location\((\d+)\)', d)[1])]
        if flat:
            u = {'i32': 'u32', 'vec3<f32>': 'vec3u', 'f32': 'u32', 'vec4<f32>': 'vec4u'}[t]
            fields.append(f'{a}:{u}'); sets.append(f'o.{a}=bitcast<{u.replace("vec3u","vec3<u32>").replace("vec4u","vec4<u32>")}>({src});')
            gets.append(f'{fs["arg"][a]}=bitcast<{t}>(c.{a});')
        else:
            fields.append(f'{a}:{t}'); sets.append(f'o.{a}={src};'); gets.append(f'{fs["arg"][a]}=c.{a};')
    return fields, sets, gets
def write(name, shader, drawn):
    """A part. No module over 180 kB: the text of a long one lies in two."""
    text, more = json.dumps(shader), ''
    if len(text) > 170000:
        cut = shader.rindex('\n', 0, len(shader) // 2) + 1
        open(f'{out}/{name}b.js', 'w').write('export const REST=' + json.dumps(shader[cut:]) + '\n')
        text, more = json.dumps(shader[:cut]) + '+REST', f"import {{REST}} from './{name}b.js'\n"
    open(f'{out}/{name}.js', 'w').write(
        f"{more}export const schema='bool'\nexport const vertexCount=84\nexport const instances=['drawn',{drawn}]\nexport const bounds=4000\n"
        "export const pointerEvents='none'\nexport const pipeline={cullMode:'none'}\nexport const shader=" + text + '\n')

def part(room, kind):
    p = J['programs'][f'room{room}-{kind}']
    vargs, outs, pos, vs = hull(p)
    f, fargs, _, _, fs = convert(p['frag']['code'], f'f{room}{kind}_')
    fields, sets, gets = wire(fargs, fs, outs)
    P, me = outs[0][0], room * 6 + kind + 1
    if any(a == 'gl_FragCoord' for a, _, _ in fargs):
        gets.append(f'{fs["arg"]["gl_FragCoord"]}=vec4f(c.pixel.x,camera.resolution.y-c.pixel.y,0.,1.);')
    ins = ''.join(f'{vs["arg"][a]}={GIVE[a]};' for a, t, d in vargs)
    pat = re.search(r'var<private> (\S*color\w*): vec4<f32>', f)
    # The fourth part is the original's own (post.frag): below 0 a liquid, above 1.5 the slopes
    # of water; the gun's 1 goes as .5, which `blDepthen` and `blSky` in data.js know.
    # A number from 200 on is a try of rooms.js: it only shows that it is there.
    shader = (f + 'struct VertexOutput{at:vec3f,Q:vec3f,held:u32,' + ','.join(fields) + '}\n'
        f'fn vertex(v:VertexInput,k:Thing,j:u32)->VertexOutput{{var o:VertexOutput;if(drawn[88]=={me}u){{o.at=blTrying(v.vertexIndex);o.held=200u;return o;}}let q=blPull({kind}u,j,v.vertexIndex);{ins}{vs["main_1"]}();'
        f'o.Q={P};o.held=u32(blD.layer)|u32(blD.mesh)<<8u;o.at=blSeat({P});{"".join(sets)}if(all({pos}=={"vec4f(2.,2.,2.,1.)"})){{o.at=vec3f(0.,-1e6,0.);}}return o;}}\n'
        f'fn blRoom{room}{kind}(c:VertexOutput)->vec4f{{if(c.held==200u){{return vec4f(0.,0.,0.,{me+100}.);}}blD=BlDraw(i32(c.held&255u),i32(c.held>>8u),-1,0u);{"".join(gets)}{fs["main_1"]}();let a={pat[1]}.a;return vec4f({pat[1]}.rgb,select(a,.5,a==1.&&(c.held&255u)==3u));}}'
        + ('\nfn blLaid(c:VertexOutput)->bool{return true;}' if room == 2 else ''))
    name = f'room{room}k{kind}'
    write(name, shader, 64 + room * 6 + kind)
    return name
def steam():
    p = J['programs']['steam']
    vargs, outs, pos, vs = hull(p)
    f, fargs, _, _, fs = convert(p['frag']['code'], 'puff_')
    fields, sets, gets = wire(fargs, fs, outs)
    # gl_FragCoord.w is one over the way along the view
    gets.append(f'{fs["arg"]["gl_FragCoord"]}=vec4f(c.pixel.x,camera.resolution.y-c.pixel.y,0.,1./max(1e-6,dot(blF.eye-c.Q,blF.cam[2])));')
    ins = ''.join(f'{vs["arg"][a]}={GIVE[a]};' for a, t, d in vargs)
    var = re.search(r'var<private> (\S*color\w*): vec4<f32>', f)[1]
    write('steam', f + 'struct VertexOutput{at:vec3f,Q:vec3f,' + ','.join(fields) + '}\n'
        f'fn vertex(v:VertexInput,k:Thing,j:u32)->VertexOutput{{var o:VertexOutput;let q=blPull(23u,j,v.vertexIndex);{ins}{vs["main_1"]}();'
        f'o.Q={outs[0][0]};o.at={outs[0][0]};{"".join(sets)}if(all({pos}==vec4f(2.,2.,2.,1.))){{o.at=vec3f(0.,-1e6,0.);}}return o;}}\n'
        f'fn blSteam(c:VertexOutput)->vec4f{{{"".join(gets)}{fs["main_1"]}();return {var};}}', 23)
    return 'steam'
def screen(name, fn, upright=False):
    f, fargs, _, _, fs = convert(J['programs'][name]['frag']['code'], f's_{name}_')
    sets = f'{fs["arg"]["uv"]}=vec2f(p.uv.x,1.-p.uv.y);'
    if 'gl_FragCoord' in fs['arg']:
# p.px counts whole pixels, gl_FragCoord lies in their middle
        sets += f'{fs["arg"]["gl_FragCoord"]}=vec4f(f32(p.px.x)+.5,' + ('f32(p.px.y)+.5' if upright else 'round((f32(p.px.y)+.5)/p.uv.y)-f32(p.px.y)-.5') + ',0.,1.);'
    out_ = re.search(r'return (\w+);', re.search(r'@fragment.*', CODE[J['programs'][name]['frag']['code']], re.S)[0])[1]
    var = re.search(rf'let {out_} = (\w+);', CODE[J['programs'][name]['frag']['code']][-600:])[1]
    return f + f'fn {fn}(p:Pixel)->vec4f{{{sets}{fs["main_1"]}();return {fs[var]};}}\n'
open(f'{out}/screens.js', 'w').write('export const SCREENS=' + json.dumps(screen('sky', 'blSkyOver') + screen('indirect', 'blIndirect') + screen('post', 'blPost', True)).replace('blF.drawn', 'vec2<i32>(textureDimensions(blScene))') + '\n')
# What casts: one shared vertex program, a part for each shadow view.
def caster():
    v, vargs, _, pos, vs = convert(J['programs']['solid']['vert']['code'], 'cast_')
    ins = ''.join(f'{vs["arg"][a]}={GIVE[a]};' for a, t, d in vargs)
    return v + ('fn blCastAt(group:u32,cascade:i32,j:u32,i:u32)->vec3f{let q=blPull(group,j,i);blD.cascade=cascade;' + ins + vs['main_1'] + '();'
        f'let e={pos};if(all(e==vec4f(2.,2.,2.,1.))){{return vec3f(0.,-1e6,0.);}}let w=blF.windowUV[cascade];'
        'return blF.lightCenter+blF.solar*vec3f(e.xy*.5/w.zw+w.xy,(.5-e.z)*3072.);}\n')
CASTS = [(6, 0), (7, 1), (8, 1), (9, 2), (10, 3), (11, 2), (12, 2), (13, 2), (14, 2)]
for g, c in CASTS:
    text = ('struct VertexOutput{at:vec3f}\n' f'fn vertex(v:VertexInput,k:Thing,j:u32)->VertexOutput{{var o:VertexOutput;o.at=blCastAt({g}u,{c},j,v.vertexIndex);return o;}}\n'
        f'fn blCast{g}(c:VertexOutput)->bool{{return true;}}')
    open(f'{out}/cast{g}.js', 'w').write(f"export const schema='bool'\nexport const vertexCount=84\nexport const instances=['drawn',{g}]\nexport const bounds=4000\n"
        "export const pointerEvents='none'\nexport const shader=" + json.dumps(text) + '\n')
open(f'{out}/casting.js', 'w').write('export const CASTING=' + json.dumps(caster()) + '\n')
def letters():
    f, fargs, _, _, fs = convert(J['programs']['ui']['frag']['code'], 'ui_')
    f = re.sub(r'\batlas_t\b', 'blLetters', re.sub(r'\batlas_s\b', 'linearSampler', f))
    a = fs['arg']; code = CODE[J['programs']['ui']['frag']['code']]
    out_ = fs[re.search(r'let (\w+) = (\w+);\s*return \1;', code[-300:])[2]]
    text = (f + 'struct VertexOutput{at:vec3f,uv:vec2f,ink:vec4f,bloom:vec2u}\n'
        # The first triangle covers the page and enlarges the finished picture (world/last.js);
        # the letters follow, at the page's own size.
        # No pass may name a function of this part: Spawn would then draw it there only.
        'fn blOnPage(p:vec2f)->vec3f{let q=p/450.*tan(camera.fov*.5);return camera.at+camera.forward+camera.right*q.x+camera.up*q.y;}\n'
        'fn vertex(v:VertexInput,k:Thing,j:u32)->VertexOutput{var o:VertexOutput;if(j==0u){o.bloom=vec2u(0xffffffffu);let on=blStart.z>0.||drawn[89]>0u||any(vec2f(textureDimensions(blPart))!=camera.resolution);'
        'o.at=blOnPage(vec2f(select(-3e3,9e3,v.vertexIndex==1u),select(-3e3,9e3,v.vertexIndex==2u))*select(0.,1.,on));return o;}let q=((j-1u)*3u+v.vertexIndex)*10u;'
        'o.at=blOnPage(vec2f(blInk[q],-blInk[q+1u]));o.uv=vec2f(blInk[q+2u],blInk[q+3u]);o.ink=vec4f(blInk[q+4u],blInk[q+5u],blInk[q+6u],blInk[q+7u]);'
        'o.bloom=bitcast<vec2<u32>>(vec2f(blInk[q+8u],blInk[q+9u]));return o;}\n'
        f'fn blWrite(c:VertexOutput)->vec4f{{{a["uv"]}=c.uv;{a["ink"]}=c.ink;{a["bloom"]}=bitcast<vec2<f32>>(c.bloom);{fs["main_1"]}();return {out_};}}\n'
        # Spawn blends these as they lie on the page but encodes them first: undo that here.
        'fn overlay(c:VertexOutput)->vec4f{let w=blWrite(c);let on=c.bloom.x==0xffffffffu;if(on&&all(c.pixel.xy<vec2f(1.))){blTold[0]=1u;}let large=blCover(blEnlarge(c.pixel.xy/camera.resolution),c.pixel.xy-.5,camera.resolution);let k=clamp(select(w.rgb,large,on),vec3f(0.),vec3f(1.));'
        'return vec4f(select(pow((k+.055)/1.055,vec3f(2.4)),k/12.92,k<=vec3f(.04045)),select(w.a*(1.-smoothstep(0.,1.,blStart.z)),1.,on));}')
    open(f'{out}/words.js', 'w').write("export const schema='bool'\nexport const vertexCount=3\nexport const instances=['drawn',20]\nexport const bounds=4000\n"
        "export const pointerEvents='none'\nexport const shader=" + json.dumps(text) + '\n')
letters()
made = [part(int(r), k) for r in rooms for k in range(6)] + [steam()]
hulls = ''.join(h[0] for h in HULLS.values())
open(f'{out}/hulls.js', 'w').write('export const shader=' + json.dumps(hulls) + '\n')
open(f'{out}/frame.js', 'w').write('export const FRAME=' + json.dumps(FRAME['members']) + '\nexport const FRAME_SIZE=' + str(FRAME['size'])
    + '\nexport const STRUCTS=' + json.dumps(frame_struct() + '\n' + DRAW) + '\n')
print('\n'.join(made))
