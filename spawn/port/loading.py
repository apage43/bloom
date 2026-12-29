#!/usr/bin/env python3
"""The loading picture's words, set in the game's own letters: loading.py BLOOM > world/loading.js
They have to be there before anything has come, so they are baked into a small picture."""
import base64, gzip, re, sys
from PIL import Image
root = sys.argv[1]; sheet = Image.open(f'{root}/letters/letters.png').getchannel('A'); FACE = 1; PAD = 12
at = {int(p[1]): list(map(float, p[2:])) for p in (l.split() for l in open(f'{root}/letters/letters.txt')) if p and p[0] == str(FACE)}
def line(text):
    w = int(sum(at[ord(c)][4] for c in text)) + 2 * PAD + 20; out = Image.new('L', (w, 100)); x = 0
    for c in text:
        l, t, gw, gh, step = at[ord(c)]
        g = sheet.crop((int(l), int(t), int(l + gw), int(t + gh))); out.paste(255, (round(x), 0), g); x += step
    return out
LINES = [line('Loading'), line('A part of the game could not be made ready.'), line('Please reload the page.')]
LINES = [LINES[0]] + [l.resize((l.width // 2, l.height // 2), Image.LANCZOS) for l in LINES[1:]]
W = (max(l.width for l in LINES) + 7) // 8 * 8; H = sum(l.height for l in LINES); page = Image.new('L', (W, H)); y = 0; rows = []
for l in LINES: b = l.getbbox(); page.paste(l, (0, y)); rows.append([b[0], y, b[2], y + l.height]); y += l.height
d = page.tobytes(); four = bytes((d[i] + 8) // 17 | (d[i + 1] + 8) // 17 << 4 for i in range(0, len(d), 2))
print(f"""// Made by port/loading.py: the loading picture. It has its own small pass, so that it is
// there long before the picture it covers; words.js lays it once more at the page's own size.
// Its words are in the game's own letters.
const text="{base64.b64encode(gzip.compress(four, 9, mtime=0)).decode()}"
export const blWord=new Uint32Array({len(four) // 4})
new Response(new Blob([Uint8Array.from(atob(text),c=>c.charCodeAt(0))]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().then(b=>{{blWord.set(new Uint32Array(b));gpu.writeBuffer(blWord)}})
// blStart: x 1 when all is ready, y how much of it is, z how much of this picture is left, w 1 if something never came.
export const loading=`
var<storage,read> blWord:array<u32>;
fn blInked(q:vec2i,l:vec4i)->f32{{if(any(q<l.xy)||any(q>=l.zw)){{return 0.;}}let i=u32(q.y*{W}+q.x);return f32((blWord[i>>3u]>>((i&7u)*4u))&15u)/15.;}}
fn blLine(p:vec2f,l:vec4i,tall:f32)->f32{{let s=f32(l.w-l.y)/tall;let q=p*s+vec2f(f32(l.x+l.z),f32(l.y+l.w))*.5-.5;let a=vec2i(floor(q));let f=q-floor(q);
 return mix(mix(blInked(a,l),blInked(a+vec2i(1,0),l),f.x),mix(blInked(a+vec2i(0,1),l),blInked(a+vec2i(1,1),l),f.x),f.y);}}
fn blLoading(p:Pixel)->vec4f{{return vec4f(blCover(textureSampleLevel(blPart,linearSampler,p.uv,0.).rgb,p.px,round((p.px+.5)/p.uv)),1.);}}
fn blCover(under:vec3f,px:vec2f,size:vec2f)->vec3f{{if(blStart.z<=0.){{return under;}}let q=px-size*.5;let u=size.y/1000.;let paper=vec3f(.0431,.0235,.0314);let ink=vec3f(.949,.8627,.7686);
 if(blStart.w>.5){{let a=max(blLine(q+vec2f(0.,20.*u),vec4i({",".join(map(str, rows[1]))}),46.*u),blLine(q-vec2f(0.,20.*u),vec4i({",".join(map(str, rows[2]))}),46.*u));return mix(paper,ink,a);}}
 var c=mix(paper,ink,blLine(q+vec2f(0.,16.*u),vec4i({",".join(map(str, rows[0]))}),58.*u));
 let b=q-vec2f(0.,26.*u);let thin=max(1.5,2.*u);let half_=90.*u;
 if(abs(b.x)<half_&&b.y>=0.&&b.y<thin){{c=mix(paper,ink,.16);if(b.x<half_*(2.*blStart.y-1.)){{c=vec3f(.86,.16,.13);}}}}
 return mix(under,c,smoothstep(0.,1.,blStart.z));}}
`""")
