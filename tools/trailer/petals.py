#!/usr/bin/env python3
"""Petals falling through the dark behind the title: petals.py SECONDS OUT.mp4   (petals.py SECONDS STILL.png T for one picture)"""
import sys, subprocess, numpy as np, cairo
from multiprocessing import get_context
from PIL import Image, ImageFilter
W, H, SUB = 1920, 1080, 4
dur = float(sys.argv[1]); rng = np.random.default_rng(126)
U, V = np.meshgrid(np.linspace(0,1,27), np.linspace(-1,1,23), indexing='ij')   # base to tip, side to side
R = lambda: rng.uniform(-1,1)
RED, CREAM, PEACH = (.95,.012,.010), (.86,.82,.72), (.88,.40,.22)
# where across (0..1), when it comes in at the top, size in pixels, fall in pixels a second, colour, blur. One falls alone; the rest come with the chord
P = [(.47,.02,200,430,RED,0)] + [(x,w,z,190+z*1.15,c,b) for x,w,z,c,b in
 [(.13,.85,150,RED,0),(.80,.95,170,RED,0),(.31,1.25,105,CREAM,0),(.66,1.15,120,RED,0),(.93,1.45,130,RED,0),(.04,1.7,110,RED,0),(.55,1.75,90,PEACH,0),
  (.22,2.05,160,RED,0),(.73,2.2,95,RED,0),(.40,2.45,125,RED,0),(.87,2.6,140,CREAM,0),(.60,2.95,115,RED,0),(.10,3.0,95,RED,0),(.97,1.1,430,RED,15),(.02,2.1,390,RED,12)]]
ROT = [(rng.uniform(0,6.28,3), np.array([R()*1.5,R()*1.1,R()*1.7]), rng.uniform(.25,.6), rng.uniform(0,6.28), rng.uniform(.7,1.0)) for _ in P]
def rot(a):
    cx,cy,cz = np.cos(a); sx,sy,sz = np.sin(a)
    return np.array([[cz,-sz,0],[sz,cz,0],[0,0,1]])@np.array([[cy,0,sy],[0,1,0],[-sy,0,cy]])@np.array([[1,0,0],[0,cx,-sx],[0,sx,cx]])
def petal(i, t):
    x,when,size,fall,col,blur = P[i]; SS = 1 if blur else 3; a0,w,curl,ph,wide = ROT[i]; dt = t-when
    py = -.7*size + fall*dt + 14*np.sin(2.6*t+ph); px = x*W + 46*np.sin(1.5*t+ph)
    r0 = int(size*1.15); ox, oy = int(px)-r0, int(py)-r0; surf = cairo.ImageSurface(cairo.FORMAT_ARGB32,2*r0*SS,2*r0*SS); ctx = cairo.Context(surf); ctx.set_antialias(cairo.ANTIALIAS_NONE)
    half = .50*wide*(.07+np.sin(np.pi/2*U)**1.15)*np.sqrt(np.clip(1-U**6,0,1))                 # narrow at the base, round at the tip
    crease = np.sin(V*15+3*np.sin(U*4+ph))*U*(1-U)
    X = half*V; Y = (U-.55)*(1-.05*V*V); Z = curl*(X*X*2.2+.55*(U-.4)**2)+.012*crease+.03*np.sin(6*V+ph)*U**3
    q = np.stack([X,Y,Z],-1)@rot(a0+w*dt).T
    n = np.cross(np.gradient(q,axis=0), np.gradient(q,axis=1)); n /= np.linalg.norm(n,axis=-1,keepdims=True)+1e-9
    k = 5/(5-q[...,2]); sx = (px-ox+q[...,0]*size*k)*SS; sy = (py-oy+q[...,1]*size*k)*SS
    L = np.array([-.45,-.75,.5]); L /= np.linalg.norm(L); d = n@L; face = np.sign(n[...,2])*d
    lit = .10+.85*np.clip(face,0,1)+.34*np.clip(-face,0,1)                                   # light comes through a thin petal
    dark = np.clip((U-.15-.06*np.sin(V*23+ph))/.15,0,1); vein = 1-.20*np.clip(np.sin(V*19+2*U)*1.2,0,1)*np.clip(U*3-.4,0,1)
    c = np.array(col)*(lit*vein)[...,None]*(dark[...,None]*.97+.03)
    c = np.clip(c,0,1)**(1/2.2)
    order = np.argsort((q[:-1,:-1,2]+q[1:,1:,2]).ravel())
    m = V.shape[1]-1; cc = (c[:-1,:-1]+c[1:,:-1]+c[:-1,1:]+c[1:,1:])/4; cc = cc.tolist(); sx = sx.tolist(); sy = sy.tolist()
    for o in order:
        r,s = divmod(int(o),m); e = cc[r][s]; ctx.set_source_rgb(*e)
        ctx.move_to(sx[r][s],sy[r][s]); ctx.line_to(sx[r+1][s],sy[r+1][s]); ctx.line_to(sx[r+1][s+1],sy[r+1][s+1]); ctx.line_to(sx[r][s+1],sy[r][s+1]); ctx.close_path()
        ctx.fill()
    im = Image.frombuffer('RGBA',(2*r0*SS,2*r0*SS),surf.get_data(),'raw','RGBA',surf.get_stride(),1)
    return np.asarray(im.reduce(SS) if SS > 1 else im,dtype=np.float32)/255, ox, oy, r0

def frame(f, fps=60):
    out = np.zeros((H,W,3),np.float32)
    for i in sorted(range(len(P)),key=lambda i:P[i][2]):
        x,when,size,fall,_,blur = P[i]
        if not 0 <= f/fps-when < (H+2*size)/fall: continue
        r = int(size*1.15)+60; box = np.zeros((2*r,2*r,4),np.float32); X = Y = None            # one patch holds the whole blur of its motion
        for j in range(SUB):
            a, ox, oy, r0 = petal(i,(f+.5*j/SUB)/fps)
            if X is None: X, Y = ox-60, oy-60
            box[oy-Y:oy-Y+2*r0, ox-X:ox-X+2*r0] += a/SUB
        if blur: box = np.asarray(Image.fromarray((box*255).astype(np.uint8),'RGBA').filter(ImageFilter.GaussianBlur(blur))).astype(np.float32)/255*.62
        x0,y0,x1,y1 = max(X,0),max(Y,0),min(X+2*r,W),min(Y+2*r,H)
        if x1 <= x0 or y1 <= y0: continue
        b = box[y0-Y:y1-Y,x0-X:x1-X]; out[y0:y1,x0:x1] = out[y0:y1,x0:x1]*(1-b[...,3:])+b[...,:3]
    out = out*(f/fps < dur) + rng.uniform(-.5,.5,(H,W,1))/255                                # a little noise keeps the dark smooth
    return (np.clip(out[...,::-1],0,1)*255+.5).astype(np.uint8).tobytes()
if __name__ == '__main__':
    if len(sys.argv) > 3: Image.frombytes('RGB',(W,H),frame(round(float(sys.argv[3])*60))).save(sys.argv[2]); sys.exit()
    with get_context('fork').Pool(32) as p:
        ff = subprocess.Popen(['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r','60','-i','-','-vf','scale=out_color_matrix=bt709:out_range=tv,format=yuv420p','-c:v','libx264','-threads','8','-crf','10','-g','30','-color_primaries','bt709','-color_trc','bt709','-colorspace','bt709','-color_range','tv',sys.argv[2]],stdin=subprocess.PIPE)
        for b in p.imap(frame,range(round(dur*60))): ff.stdin.write(b)
        ff.stdin.close(); ff.wait()
