#!/usr/bin/env python3
"""The animals' skin for Spawn: flesh.py SHADERS_JSON OUT

Mirrors web/src/flesh.js. What Spawn does otherwise, all measured 2026-12-29:
a buffer has one name and one type everywhere (a second name is a second
buffer); atomics are out of reach of a vertex stage; a step's size comes from
JS only, so every step runs at its largest and idle groups find nothing to do;
the number of groups also says which turn it is, for that is uniform.
Spawn does not keep the order of `passes`. A drawing comes after EVERY step that so
much as names a buffer it looks into, reading or writing; where that goes round in
a circle all computing is done first, and finds last frame's pictures. So what a
drawing looks into is never named by a step that has to come after it: the drawings
have their own bodies (blDress), the lists of `mend` lie in blGiven, the size of the
picture is asked of one that nobody draws (blSized), and the skin has a picture of
its own (blFlesh). A drawing that fills a list comes last of all, whatever is done:
so the squares behind the first (flesh_others.frag) are laid over their pixels by
a step (blOther), which has the corners and squares a second time (blShapesT, blLooseT).
port/order.py tells whether that still holds.
Sheets are upright here, the lists count rows from the bottom as in the game.
"""
import json, os, re, sys
src, out = sys.argv[1:3]
J = json.load(open(src)); CODE = J['code']
V4 = 'vec4<f32>'
TYPES = '''struct BlStep{layer:i32,mesh:i32,cascade:i32,laying:u32,base:i32,start:i32,total:i32,most:i32,grid:vec2<i32>,screen:vec2<i32>,found:u32,spare:u32,lists:u32,room:i32,stage:i32,kind:i32,late:i32,shade:u32}
struct BlStrand{a:vec4f,b:vec4f,c:vec4f,ra:vec4f,rb:vec4f,rc:vec4f,tone:vec4f,more:vec4f}
struct BlLean{a:vec4f,b:vec4f,c:vec4f,d:vec4f}
struct BlReach{a:vec4f,v:vec4f}
struct BlGash{p:vec4f,n:vec4f,up:vec4f,run:vec4f}
struct BlPelt{x:vec4f,y:vec4f,z:vec4f,p:vec4f,pale:vec4f,bruise:vec4f,deep:vec4f,state:vec4f,span:vec4i}
struct BlPatch{pelt:u32,strand:u32,first:u32,count:u32}
struct BlTissues{strands:array<BlStrand,4096>,leans:array<BlLean,4096>,reaches:array<BlReach,4096>,gashes:array<BlGash,256>,pelts:array<BlPelt,64>,patches:array<BlPatch,4096>,nears:array<u32,1048576>}
struct BlDress{pelts:array<BlPelt,64>,patches:array<BlPatch,4096>,gashes:array<BlGash,256>,cells:array<u32>}
struct BlShapes{shapes:array<vec4f>}
struct BlCells{cells:array<u32>}
struct BlLoose{loose:array<vec2u>}
struct BlOrders{total:atomic<u32>,failed:atomic<u32>,behind:atomic<u32>,pad:atomic<u32>,asking:array<atomic<u32>,2>,wanted:array<atomic<u32>,8000>}
struct BlBusy{busy:array<atomic<u32>>}
struct BlMarked{some:array<atomic<u32>,8>,tiles:array<u32>}
struct BlWhere{where_:array<vec4u>}
struct BlRest{what:vec2u,tried:f32,won:atomic<u32>}
struct BlRests{rests:array<BlRest>}
struct BlAsking{pixels:array<u32>}
struct BlOther{Q:vec3f,slot:u32,rest:vec2u,pixel:u32,z:f32}
struct BlOthers{others:array<BlOther>}
var<storage,read_write> blTissues:BlTissues;var<storage,read_write> blShapes:BlShapes;var<storage,read_write> blCells:BlCells;var<storage,read_write> blLoose:BlLoose;
var<storage,read_write> blOrders:BlOrders;var<storage,read_write> blGoAll:array<u32>;var<storage,read_write> blGiven:array<u32>;var<storage,read_write> blGives:array<atomic<u32>>;var<storage,read_write> blShapesT:BlShapes;var<storage,read_write> blLooseT:BlLoose;var<storage,read_write> blDress:BlDress;var<storage,read_write> blBusy:BlBusy;var<storage,read_write> blMarked:BlMarked;
var<storage,read_write> blWhere:BlWhere;var<storage,read_write> blRests:BlRests;var<storage,read_write> blAsking:BlAsking;var<storage,read_write> blOthers:BlOthers;
var<uniform> blBands:array<vec4<u32>,8>;
var<private> blE:BlStep;
'''
SHARED = {'Strand', 'Lean', 'Reach', 'Gash', 'Pelt', 'Patch', 'Tissues', 'Shapes', 'Cells', 'Loose', 'Orders', 'Go', 'Busy', 'Marked', 'Where', 'Rest', 'Rests', 'Asking', 'Other', 'Others'}

def convert(name, stage, prefix):
    code = CODE[J['programs'][name][stage]['code']]
    t = re.sub(r'(?m)^(diagnostic|enable)[^\n]*\n', '', code); t = re.sub(r'//[^\n]*', '', t)
    t = re.sub(r'struct (\w+) \{.*?\n\}\n', lambda m: '' if m[1] in SHARED | {'Frame', 'Draw', 'gl_PerVertex', 'VertexOutput', 'FragmentOutput'} else m[0], t, flags=re.S)
    subst = {k: 'Bl' + k for k in SHARED}; kinds = {}
    for v, kind in re.findall(r'var<(?:uniform|storage[^>]*)> (\w+): (\w+);', t):
        subst[v] = {'Frame': 'blF', 'Draw': 'blE'}.get(kind, 'bl' + kind); kinds[v] = kind
    t = re.sub(r'@group\(\d\) @binding\(\d+\)\s*\n?\s*var[^;]*;', '', t)
    pv = re.search(r'var<private> (\w+): gl_PerVertex[^;]*;', t)
    if pv: t = t.replace(pv[0], f'var<private> {pv[1]}_pos: vec4<f32>;'); t = re.sub(rf'\b{pv[1]}\.gl_Position\b', f'{pv[1]}_pos', t)
    e = re.search(r'@(vertex|fragment|compute)\b[^\n]*\s*fn main\((.*?)\)[^{]*\{(.*)\n\}\s*$', t, re.S)
    head, body = t[:e.start()], e[3]
    arg = {b: a for a, b in re.findall(r'(\w+) = (?:i32\()?(\w+)\)?;', body)}
    for n in re.findall(r'(?m)^\s*(?:var(?:<[^>]*>)?|const|fn|struct) (\w+)', head): subst.setdefault(n, prefix + n)
    # plain reads and writes of what others count together
    whole = [v for v, k in kinds.items() if k in ('Orders', 'Marked', 'Busy')]; rest = [v for v, k in kinds.items() if k == 'Rests']
    for v in whole:
        at = rf'{v}\.(?:total|failed|behind|squares|asking\[[^\]]*\]|some\[[^\]]*\]|busy\[[^\]]*\])'
        head = re.sub(rf'(?m)^(\s*)({at}) = (.*);$', r'\1atomicStore(&\2, \3);', head)
        head = re.sub(rf'(?m)= ({at});$', r'= atomicLoad(&\1);', head)
        head = re.sub(rf'\b{v}\.squares\b', f'{v}.total', head)
        head = re.sub(rf'= {v}\.tiles\[(.*)\];', r'= blTile(\1);', head)
    for v in rest:
        head = re.sub(rf'(?m)^(\s*)({v}\.rests\[[^\n]*\]\.won) = (.*);$', r'\1atomicStore(&\2, \3);', head)
        head = re.sub(rf'(?m)= ({v}\.rests\[[^\n]*\]\.won);$', r'= atomicLoad(&\1);', head)
    pat = re.compile(r'(?<![.\w])(' + '|'.join(map(re.escape, sorted(subst, key=len, reverse=True))) + r')\b')
    def ren(m):
        k = m[1]; after = m.string[m.end():m.end() + 1]
        return k if after == ':' and not m.string[:m.start()].rstrip().endswith(('var', '>')) else subst[k]
    head = pat.sub(ren, head)
    # pictures: the lists' rows count from the bottom
    for p, to in (('fore', 'blFore'), ('laid', 'blGround'), ('ground', 'blGround'), ('whose', 'blWhoseT'), ('which', 'blWhichT')):
        head = re.sub(rf'textureLoad\({p}_t, ', f'{to}_row(', head)
    for p, to in (('mineral', 'blMineral'), ('field', 'blField')):
        head = re.sub(rf'\b{p}_t\b', to, head); head = re.sub(rf'\b{p}_s\b', 'repeatSampler', head)
    if stage == 'frag': head = head.replace('textureSampleLevel(blField, repeatSampler, ', 'blField_lod(')   # see fleshless.js
    for p, to in (('depthMap', 'blShade'), ('glowMap', 'blGlow'), ('lowMap', 'blLow')):
        head = re.sub(rf'textureSampleCompareLevel\({p}_t, {p}_s, ', f'{to}_cmp(', head); head = re.sub(rf'textureDimensions\({p}_t[^)]*\)', f'{to}_size', head)
    head = re.sub(r'\bdpdy\(', '-dpdy(', head)
    left = re.findall(r'\b\w+_[ts]\b(?=[,)])', head); assert not left, (name, left)
    return re.sub(r'\n\s*\n+', '\n', head), {a: subst.get(b, b) for a, b in arg.items()}, subst, (subst.get(pv[1] + '_pos', prefix + pv[1] + '_pos') if pv else None)

HEADER = '''
const BL_GRID=array<vec2<i32>,6>(vec2i(64,56),vec2i(36,32),vec2i(22,20),vec2i(14,12),vec2i(9,7),vec2i(9,7));
fn blSize()->vec2<i32>{return vec2i(textureDimensions(blSized));}
fn blReset(){blE=BlStep();blE.screen=blF.drawn;blE.room=blF.drawn.x*blF.drawn.y;blE.cascade=-1;}
fn blTile(i:u32)->u32{return select(1000000u,blMarked.tiles[i],i<atomicLoad(&blMarked.some[0]));}
fn blBand(id:u32)->u32{for(var k=5u;k>0u;k--){if(id>=blBands[k].y){return k;}}return 0u;}
fn blCorner(id:u32)->u32{let k=blBand(id);blReset();blE.base=i32(blBands[k].x);blE.start=i32(blBands[k].y);blE.grid=BL_GRID[k];blE.total=i32(blBands[k+1u].y-blBands[k].y);blE.shade=u32(k<5u);return id-blBands[k].y;}
fn blCellAt(i:u32)->u32{if(i>=4194304u){return blGiven[i-4194304u];}return blCells.cells[i];}
fn blFore_row(q:vec2<i32>,l:i32)->vec4f{return textureLoad(blFore,vec2i(q.x,blF.drawn.y-1-q.y),0);}
fn blGround_row(q:vec2<i32>,l:i32)->vec4f{return textureLoad(blGround,vec2i(q.x,blF.drawn.y-1-q.y),0);}
fn blWhoseT_row(q:vec2<i32>,l:i32)->vec4u{return textureLoad(blWhoseT,vec2i(q.x,blF.drawn.y-1-q.y),0);}
fn blWhichT_row(q:vec2<i32>,l:i32)->vec4u{return textureLoad(blWhichT,vec2i(q.x,blF.drawn.y-1-q.y),0);}
struct BlWrap{list:u32,corner:i32,instance:i32}
fn blWrapped(j:u32,v:u32){}
fn blAt(Q:vec3f,slot:u32)->vec3f{let a=blDress.pelts[blDress.patches[slot].pelt];return a.x.xyz*Q.x+a.y.xyz*Q.y+a.z.xyz*Q.z+a.p.xyz;}
fn blFar(P:vec3f)->f32{return .09/max(1e-4,dot(blF.eye-P,blF.cam[2]));}
// Fourteen squares of one patch: which patch, and which of its corners. A square's flat
// numbers are its last corner's, which therefore comes first.
fn blSquare(j:u32,v:u32)->vec2<i32>{
 var k=0u;for(var i=5u;i>0u;i--){if(j>=blBands[i].z){k=i;break;}}
 let g=BL_GRID[k];let each=(u32(g.x*g.y)+13u)/14u;let n=j-blBands[k].z;
 blReset();blE.base=i32(blBands[k].x);blE.start=i32(blBands[k].y);blE.grid=g;
 let cell=min(i32((n%each)*14u+v/6u),g.x*g.y-1);let a=(cell/g.x)*(g.x+1)+cell%g.x;let b=a+g.x+1;
 return vec2i(i32(n/each),array<i32,6>(b+1,a,a+1,b+1,b,a)[v%6u]);}
fn blGone(j:u32,v:u32)->bool{var k=0u;for(var i=5u;i>0u;i--){if(j>=blBands[i].z){k=i;break;}}let g=BL_GRID[k];let each=(u32(g.x*g.y)+13u)/14u;return i32(((j-blBands[k].z)%each)*14u+v/6u)>=g.x*g.y;}
@compute @workgroup_size(64) fn blTake(@builtin(workgroup_id) w:vec3u,@builtin(local_invocation_index) l:u32){
 let size=vec2u(blF.drawn);let t=blTile(w.x>>4u);let wide=(size.x+31u)/32u;let p=w.x&15u;let at=vec2u(t%wide,t/wide)*32u+vec2u(p&3u,p>>2u)*8u+vec2u(l&7u,l>>3u);
 if(any(at>=size)){return;}let i=at.y*size.x+at.x;let q=vec2i(i32(at.x),i32(size.y-1u-at.y));
 blWhere.where_[i]=select(vec4u(0u,0u,0u,0xffffffffu),textureLoad(blWhereT,q,0),textureLoad(blVeil,q,0).x>0.);blRests.rests[i].what=textureLoad(blWhatT,q,0).xy;blRests.rests[i].tried=0.;atomicStore(&blRests.rests[i].won,0u);}
@compute @workgroup_size(64) fn blSweepUp(@builtin(global_invocation_id) g:vec3u){if(g.x<8000u){atomicStore(&blBusy.busy[g.x],0u);atomicStore(&blOrders.wanted[g.x],0u);}if(g.x<8u){atomicStore(&blMarked.some[g.x],0u);atomicStore(&blGives[g.x],0u);}if(g.x==0u){atomicStore(&blOrders.total,0u);atomicStore(&blOrders.failed,0u);atomicStore(&blOrders.asking[0],0u);atomicStore(&blOrders.asking[1],0u);}}
'''
steps = []
def step(name, fn, sizes, sets, take):
    f, arg, subst, _ = convert('flesh-' + name, 'comp', f'g_{name}_')
    ins = ''.join(f'{arg[a]}={v};' for a, v in {'gl_GlobalInvocationID': 'g', 'gl_LocalInvocationIndex': 'l', 'gl_LocalInvocationID': 'at', 'gl_WorkGroupID': 'w', 'gl_NumWorkGroups': 'vec3u(1u)'}.items() if a in arg)
    if name in ('solve',):   # what decides who comes to a barrier has to be the same for all
        for k in ('kind', 'late'): f = re.sub(rf'\bblE\.{k}\b', f'g_solve_{k}', f)
    steps.append(f + (f'@compute @workgroup_size({sizes}) fn {fn}(@builtin(global_invocation_id) gl:vec3u,@builtin(local_invocation_index) l:u32,@builtin(workgroup_id) wg:vec3u,@builtin(num_workgroups) num:vec3u)'
        f'{{var g=gl;var w=wg;var at=vec3u(l&7u,l>>3u,0u);blReset();{sets}{ins}{subst["main_1"]}();}}\n'))
step('near', 'blNear', 8, 'blE.total=i32(blBands[6].x);blE.most=i32(blBands[7].x);', 0)
step('shape', 'blShape', 64, 'if(g.x>=blBands[6].y){return;}g.x=blCorner(g.x);', 0)
step('cell', 'blCell', 64, 'if(g.x>=blBands[5].y){return;}g.x=blCorner(g.x);', 0)
step('mark', 'blMark', 64, 'if(g.x>=blBands[5].y){return;}g.x=blCorner(g.x);', 0)
steps.append("""@compute @workgroup_size(1) fn blCountAll(){atomicStore(&blOrders.behind,0u);atomicStore(&blOrders.failed,0u);atomicStore(&blOrders.asking[0],0u);atomicStore(&blOrders.asking[1],0u);blGoAll[0]=atomicLoad(&blOrders.total);}
@compute @workgroup_size(1) fn blCountOthers(){let s=blSize();atomicStore(&blOrders.behind,min(atomicLoad(&blOrders.behind),u32(s.x*s.y/4)));atomicStore(&blOrders.asking[0],0u);}
@compute @workgroup_size(1) fn blCountAgain(){atomicStore(&blOrders.asking[1],0u);}
""")
i = next(i for i, s in enumerate(steps) if 'fn blNear(' in s)
steps[i], n = re.subn(r'(?m)^(\s*)blTissues\.(patches\[[^\n]*\]\.(?:first|count)) = (.*);$', r'\1blTissues.\2 = \3;blDress.\2 = \3;', steps[i]); assert n == 2, n
i = next(i for i, s in enumerate(steps) if 'fn blCell(' in s)
steps[i], n = re.subn(r'(?m)^(\s*)blCells\.cells\[(\w+)\] = (.*);$', r'\1blCells.cells[\2] = \3;blDress.cells[\2/16] = \3;', steps[i]); assert n == 5, n
for fn, a in (('blShape(', 'blShapes'), ('blCell(', 'blLoose')):
    i = next(i for i, s in enumerate(steps) if 'fn ' + fn in s)
    steps[i], n = re.subn(rf'(?m)^(\s*){a}\.(\w+\[.*) = (.*);$', rf'\1{a}.\2 = \3;{a}T.\2 = \3;', steps[i]); assert n, fn
step('gather', 'blGather', 64, 'w=vec3u(wg.x+65520u*(num.x&1u),0u,0u);', 0)
step('between', 'blBetween', 64, 'w=vec3u(wg.x+65520u*((num.x>>1u)&1u),0u,0u);blE.late=i32(num.x&1u);', 0)
IDLE = 'if(blBands[6].x==0u){return;}'
step('solve', 'blSolve', 64, IDLE, 0)
step('edge', 'blEdge', 64, IDLE + 'if(g.x>=atomicLoad(&blOrders.asking[1])){return;}', 0)
step('mend', 'blMend', 128, 'if(blBands[6].x==0u){return;}at=vec3u(l&15u,l>>4u,0u);w=vec3u(wg.x>>3u,wg.x&7u,0u);blE.spare=262144u*16u;blE.lists=16384u;', 0)
# solve: 0 whole, 1 torn, 2 torn late, 3 the others, 4 those that search, 5 who has it
i = next(i for i, s in enumerate(steps) if 'fn blSolve(' in s)
steps[i] = steps[i].replace('fn g_solve_main_1()', 'fn g_solve_main_1(g_solve_kind:i32,g_solve_late:i32)').replace('g_solve_main_1();}', 'let turn=num.x&7u;g_solve_main_1(array<i32,6>(0,1,1,2,4,3)[turn],select(0,1,turn==2u));}')
# Most groups have nobody who asks, for Spawn takes a step's size from script only. They go home before
# the large sheets of passing values are laid out for them; all of a group have to agree on that.
idle = 'var n:u32;switch num.x&7u{case 0u,4u:{n=atomicLoad(&blOrders.asking[0]);}case 1u,2u:{n=atomicLoad(&blOrders.asking[1]);}default:{n=atomicLoad(&blOrders.behind);}}if(l==0u){blNobody=select(0u,1u,g.x>=n);}if(workgroupUniformLoad(&blNobody)!=0u){return;}'
steps[i], n = re.subn(r'(blReset\(\);if\(blBands\[6\]\.x==0u\)\{return;\})', lambda m: m[1] + idle, steps[i]); assert n == 1, n
steps[i] = 'var<workgroup> blNobody:u32;\n' + steps[i]
# Where a pixel is left that the other squares are asked for, its square of 8 says so in the word of its
# tile of 32: blOther goes nowhere else.
WANT = '''fn blWant(i:u32,met:f32){if(met<=0.||met==2.){return;}let wide=u32(blF.drawn.x);let x=i%wide;let y=i/wide;
 atomicOr(&blOrders.wanted[min((y/32u)*((wide+31u)/32u)+x/32u,7999u)],1u<<(((y>>3u)&3u)*4u+((x>>3u)&3u)));}
'''
for fn, many in (('blBetween(', 3), ('blSolve(', 2)):
    i = next(i for i, s in enumerate(steps) if 'fn ' + fn in s)
    steps[i], n = re.subn(r'(?m)^(\s*)blRests\.rests\[(.*)\]\.tried = (.*);$', r'\1blRests.rests[\2].tried = \3;blWant(u32(\2),\3);', steps[i]); assert n == many, n
    steps[i] = WANT + steps[i]
i = next(i for i, s in enumerate(steps) if 'fn blMend(' in s)
m, n = re.subn(r'blCells\.cells\[([^=;]*)\] = ', r'blGiven[(\1)-4194304u] = ', steps[i]); assert n == 1, n
m, n = re.subn(r'blCells\.cells\[((?:[^\[\]]|\[[^\]]*\])*)\]', r'blCellAt(\1)', m); assert n, n
steps[i] = re.sub(r'&blMarked\.some\[3i?\]', '&blGives[0]', m); assert '&blGives[0]' in steps[i]
# flesh_others.frag without a drawing: each square's two triangles are met by the rays of
# the pixels they may cover, and leave the same as they would have left drawn.
v, va, vs, _ = convert('flesh-loose', 'vert', 'g_loose2_'); o, oa, os_, _ = convert('flesh-others', 'frag', 'g_others_')
v = re.sub(r'\bblShapes\.', 'blShapesT.', v); v = re.sub(r'\bblLoose\.', 'blLooseT.', v)
steps.append(v + o + f'''@compute @workgroup_size(64) fn blOther(@builtin(global_invocation_id) g:vec3u){{
 if(blBands[6].x==0u||g.x>=atomicLoad(&blOrders.total)||atomicLoad(&blOrders.failed)==0u){{return;}}blReset();
 let size=vec2f(blSize());let lens=vec2f(blF.focal/blF.aspect,blF.focal);let step=2./(size*lens);
 for(var t=0u;t<2u;t++){{var P:array<vec3f,3>;var V:array<vec3f,3>;var Q:array<vec3f,3>;var D:array<vec2f,3>;
  for(var i=3u;i>0u;){{i--;{va["gl_VertexIndex"]}=i32(g.x*6u+t*3u+i);{vs["main_1"]}();Q[i]={vs["Q"]};D[i]={vs["depths"]};
   let a=blTissues.pelts[blTissues.patches[{vs["slot"]}].pelt];P[i]=a.x.xyz*Q[i].x+a.y.xyz*Q[i].y+a.z.xyz*Q[i].z+a.p.xyz-blF.eye;V[i]=P[i]*blF.cam;}}
  {oa["slot"]}={vs["slot"]};{oa["hollow"]}={vs["hollow"]};{oa["list"]}={vs["list"]};
  let N=cross(P[1]-P[0],P[2]-P[0]);let d=dot(N,P[0]);if(!(d<0.)){{continue;}}
  var lo=vec2f(9.);var hi=vec2f(-9.);
  for(var i=0u;i<3u;i++){{if(V[i].z< -.09){{let p=V[i].xy*lens/-V[i].z;lo=min(lo,p);hi=max(hi,p);continue;}}
   for(var j=0u;j<3u;j++){{if(V[j].z< -.09){{let p=mix(V[i],V[j],(V[i].z+.09)/(V[i].z-V[j].z)).xy*lens/.09;lo=min(lo,p);hi=max(hi,p);}}}}}}
  let low=vec2i(clamp(floor((lo*.5+.5)*size-.5),vec2f(0.),size));let top=vec2i(clamp(ceil((hi*.5+.5)*size+.5),vec2f(0.),size));
  let slope=.09/d*max(abs(dot(N,blF.cam[0]))*step.x,abs(dot(N,blF.cam[1]))*step.y);let one=1./dot(N,N);
  if(any(top<=low)){{continue;}}
  for(var v=low.y>>5u;v<=(top.y-1)>>5u;v++){{for(var u=low.x>>5u;u<=(top.x-1)>>5u;u++){{
   for(var some=atomicLoad(&blOrders.wanted[min(v*((i32(size.x)+31)/32)+u,7999)]);some!=0u;some&=some-1u){{
    let one8=i32(firstTrailingBit(some));let corner=vec2i(u,v)*32+vec2i(one8&3,one8>>2u)*8;let least=max(low,corner);let most=min(top,corner+8);
  for(var y=least.y;y<most.y;y++){{for(var x=least.x;x<most.x;x++){{
   let met=blRests.rests[y*i32(size.x)+x].tried;if(met<=0.||met==2.){{continue;}}
   let at=vec2f(vec2i(x,y))+.5;let ray=blF.cam*vec3f((at/size*2.-1.)/lens,-1.);let near=dot(N,ray)/d;if(near<=0.||near>11.){{continue;}}
   let X=ray/near;let b=dot(cross(X-P[0],P[2]-P[0]),N)*one;let c=dot(cross(P[1]-P[0],X-P[0]),N)*one;if(b<0.||c<0.||b+c>1.){{continue;}}
   {oa["Q"]}=Q[0]+b*(Q[1]-Q[0])+c*(Q[2]-Q[0]);{oa["depths"]}=D[0]+b*(D[1]-D[0])+c*(D[2]-D[0]);
   {oa["gl_FragCoord"]}=vec4f(at,.09*near-1.5*abs(slope),1.);{os_["main_1"]}();}}}}}}}}}}}}}}
''')
def pixel(name, fn, tail, result):
    f, arg, subst, _ = convert(name, 'frag', f'g_{fn}_')
    return f + f'fn {fn}(p:Pixel)->vec4f{{blReset();let q=vec2f(p.px.x,f32(blF.drawn.y)-p.px.y);{tail}{arg["gl_FragCoord"]}=vec4f(q,0.,1.);{subst["main_1"]}();return {result.format(**subst)};}}\n'
SCREEN = '''
fn blGrounded(p:Pixel)->vec4f{let q=vec2i(p.px);if(blBands[6].x==0u){return textureLoad(blDepth0,q,0);}return vec4f(max(textureLoad(blDepth0,q,0).x,textureLoad(blVeil,q,0).x),0.,0.,1.);}
fn blForeground(p:Pixel)->vec4f{let q=vec2i(p.px);let a=textureLoad(blGround,q,0).x;let b=textureLoad(blLooseD,q,0).x;return vec4f(select(a,b,b>a),0.,0.,1.);}
fn blSolved(p:Pixel)->vec4f{let q=vec2i(p.px);let i=(blF.drawn.y-1-q.y)*blF.drawn.x+q.x;let a=textureLoad(blGround,q,0).x;let z=blRests.rests[i].tried;if(blBands[6].x==0u){return vec4f(a);}let t=((blF.drawn.y-1-q.y)/32)*((blF.drawn.x+31)/32)+q.x/32;return vec4f(select(a,-z,z<0.&&atomicLoad(&blBusy.busy[t])!=0u),0.,0.,1.);}
'''
def small(t):   # a minus keeps its spaces: two of them side by side mean something else
    t = re.sub(r'(?m)^\s+', '', t); t = re.sub(r' ?([=+*/<>,;:{}()&|^%]+) ?', r'\1', t)
    return re.sub(r'\n(?=[)}\]])|(?<=[;{,(])\n', '', t)
def words(t):   # long names of passing values
    names = sorted(set(re.findall(r'\b(?:g_\w*?_)?(?:_e\d+|phi_\d+_)\b', t)))
    table = {n: f'z{i:x}_' for i, n in enumerate(names)}
    return re.sub(r'\b\w+\b', lambda m: table.get(m[0], m[0]), t)
files = {'fleshbase': TYPES + HEADER + SCREEN}
for s_ in steps: files['flesh' + (re.search(r'fn bl(\w+)\(@builtin', s_) or ['', 'count'])[1].lower()] = s_
for k in range(6): files[f'fleshskin{k}'] = pixel(f'flesh-skin{k}', f'blSkin{k}', f'if(blBands[6].x==0u){{discard;}}let wide=(blF.drawn.x+31)/32;if((atomicLoad(&blBusy.busy[(i32(q.y)/32)*wide+i32(q.x)/32])&{4 << k}u)==0u){{discard;}}blE.layer=2;', 'vec4f({color}.rgb,' + str(k + 1) + '.)').replace('blCells.cells[', 'blCellAt[')
# Behind the loading picture the steps that the finished skin does not vouch for leave a mark.
MARKS = ['blCountAll', 'blCountOthers', 'blCountAgain', 'blGather', 'blSolve', 'blBetween', 'blOther', 'blEdge']   # world/data.js knows how many
for b, fn in enumerate(MARKS):
    n = next(n for n in files if f'fn {fn}(' in files[n])
    files[n], k = re.subn(rf'(fn {fn}\([^{{]*\{{)', lambda m: m[1] + f'if(blStart.x<1.){{atomicOr(&blOrders.pad,{1 << b}u);}}', files[n]); assert k == 1, fn
for n, t in files.items():
    if 'blCellAt[' in t: t = re.sub(r'blCellAt\[((?:[^\[\]]|\[[^\]]*\])*)\]', r'blCellAt(\1)', t)
    t = re.sub(r'\bblF\.drawn\b', 'blSize()', t)
    open(f'{out}/{n}.js', 'w').write('export const shader=' + json.dumps(small(words(t))) + '\n')
open(f'{out}/fleshlist.txt', 'w').write(', '.join(files))

def part(file, slot, text, more=''):
    text = text.replace('blTissues.', 'blDress.'); text = re.sub(r'blCells\.cells\[\(?(\w+) \* 16i\)?\]', r'blDress.cells[\1]', text); assert not re.search(r'blCells|blTissues|blOrders', text), re.findall(r'[^\n]*(?:blCells|blOrders)[^\n]*', text)
    open(f'{out}/{file}.js', 'w').write(f"export const schema='bool'\nexport const vertexCount={6 if slot[0].startswith('blGo') else 84}\nexport const instances={json.dumps(slot)}\nexport const bounds=4000\nexport const pointerEvents='none'\nexport const shader=" + json.dumps(re.sub(r'\bblF\.drawn\b', 'blSize()', text)) + '\n')
OUT = 'struct VertexOutput{at:vec3f,P:vec3f,Q:vec3f,depths:vec2f,slot:u32,hollow:u32,list:vec2u}\n'
v, va, vs, pos = convert('flesh-veil', 'vert', 'g_veil_'); f, fa, fs, _ = convert('flesh-veil', 'frag', 'g_veilf_')
G = {k: vs[k] for k in ('slot', 'Q', 'hollow', 'list', 'depths')}
hand = lambda G: f'o.Q={G["Q"]};o.slot={G["slot"]};o.hollow={G["hollow"]};o.list={G["list"]};o.depths={G["depths"]};o.P=blAt(o.Q,o.slot);o.at=o.P;'
ins = f'{va["gl_InstanceIndex"]}=s.x;{va["gl_VertexIndex"]}=s.y;'
get = ''.join(f'{fa[a]}=c.{a};' for a in ('hollow', 'Q', 'slot', 'list', 'depths'))
part('fleshveil', ['drawn', 21], v + f + OUT + f'fn vertex(v:VertexInput,k:Thing,j:u32)->VertexOutput{{var o:VertexOutput;let s=blSquare(j,v.vertexIndex);{ins}{vs["main_1"]}();{hand(G)}if(blGone(j,v.vertexIndex)){{o.at=vec3f(0.,-1e6,0.);}}return o;}}\n'
    'struct BlSheets{@location(0) a:vec4u,@location(1) b:vec2u,@location(2) z:f32}\n'
    f'fn blVeiled(c:VertexOutput)->BlSheets{{if(!c.frontFacing){{discard;}}let z=blFar(c.P);if(z<=textureLoad(blDepth0,vec2i(c.pixel.xy),0).x){{discard;}}{get}{fs["main_1"]}();return BlSheets({fs["where_"]},{fs["what"]},z);}}')
v, va, vs, pos = convert('flesh-loose', 'vert', 'g_loose_'); f, fa, fs, _ = convert('flesh-loose', 'frag', 'g_loosef_')
G = {k: vs[k] for k in ('slot', 'Q', 'hollow', 'list', 'depths')}
get = ''.join(f'{fa[a]}=c.{a};' for a in fa if a in ('hollow', 'Q', 'slot', 'list', 'depths'))
vert = OUT + f'fn vertex(v:VertexInput,k:Thing,j:u32)->VertexOutput{{var o:VertexOutput;blReset();{va["gl_VertexIndex"]}=i32(j*6u+v.vertexIndex);{vs["main_1"]}();{hand(G)}return o;}}\n'
NEAR = 'let z0=blFar(c.P);let z=z0-1.5*max(abs(dpdx(z0)),abs(dpdy(z0)));'
part('fleshloose', ['blGoAll', 0], v + f + vert.replace('g_', 'g_') + 'struct BlSheets2{@location(0) a:vec4u,@location(1) b:vec2u,@location(2) z:f32}\n'
    f'fn blLoosened(c:VertexOutput)->BlSheets2{{if(!c.frontFacing){{discard;}}{NEAR}if(z<=textureLoad(blGround,vec2i(c.pixel.xy),0).x){{discard;}}{get}{fs["main_1"]}();return BlSheets2({fs.get("where_", "")},{fs.get("what", "")},z);}}')
for g, c in ((0, 0), (1, 1)):
    v, va, vs, pos = convert('flesh-shadow', 'vert', f'g_dark{g}_')
    part(f'fleshdark{g}', ['drawn', 22], v + 'struct VertexOutput{at:vec3f}\n' + f'fn vertex(v:VertexInput,k:Thing,j:u32)->VertexOutput{{var o:VertexOutput;let s=blSquare(j,v.vertexIndex);blE.cascade={c};{va["gl_InstanceIndex"]}=s.x;{va["gl_VertexIndex"]}=s.y;{vs["main_1"]}();'
        f'let e={pos};let w=blF.windowUV[{c}];o.at=blF.lightCenter+blF.solar*vec3f(e.xy*.5/w.zw+w.xy,(.5-e.z)*3072.);if(blGone(j,v.vertexIndex)){{o.at=vec3f(0.,-1e6,0.);}}return o;}}\nfn blDark{g}(c:VertexOutput)->bool{{return c.frontFacing;}}')
print({n: os.path.getsize(f'{out}/{n}.js') for n in files})
