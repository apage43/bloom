// Pale, bruised, blood-flushed flesh. Light comes through it, fat and tendon
// lie under it, and tar is something that got spilled on it.
#undef in
#undef flat
// Which skin this copy draws: 1 that of a wound, 2 the dam's own animal, 3 a
// wound in that, 0 all other; 4 and 5 are 0 and 1 once more, so near the eye that
// they blur. What the others need is left out of it: code that is only carried
// slows every point. Two by two pixels go to one copy.
#define SHOWS 0
const bool WOUND=(SHOWS&1)!=0,GRAND=(SHOWS&2)!=0,NEARBY=(SHOWS&4)!=0;
layout(binding=5) uniform usampler2D where;
layout(binding=6) uniform usampler2D what;
uniform mat3 cam;
uniform vec3 lightCenter;
uniform float aspect,focal;
uniform ivec2 screen;
// Slopes come from the neighbour in the two by two block, when that is the
// same skin; past the edge of a limb there is nothing to compare with.
vec2 kin;
float tread; // what one pixel covers here, in units of the animal
float pixel; // and in metres of it, seen square on
float spread(float v) { return abs(dFdx(v))*kin.x+abs(dFdy(v))*kin.y; }

// lay: where a point sits on its own limb, offset from the axis and length
// along it, so fibres follow a limb round its bends.
// hot: how far down a split with fire in it, half way at its lips.
struct Body { float d; vec3 g,q,tone; vec4 lay; float bone,raw,horn,fold,hot; };
// `rate`: how fast p runs along the skin, which says how much a pixel covers.
vec4 grainy(vec3 p,float rate) {
    vec3 i=floor(p),f=p-i;
    f=f*f*(3.-2.*f);
    float step=tread*rate;
    if (step>.1) return textureLod(field,(i+f+.5)/64.,log2(step));
    // The sampler blends in 256 steps. Up close those steps are wider than a
    // pixel and every one of them would catch the light.
    ivec3 a=ivec3(i)&63,b=(a+1)&63;
    vec4 low=mix(mix(texelFetch(field,a,0),texelFetch(field,ivec3(b.x,a.yz),0),f.x),
        mix(texelFetch(field,ivec3(a.x,b.y,a.z),0),texelFetch(field,ivec3(b.xy,a.z),0),f.x),f.y);
    vec4 high=mix(mix(texelFetch(field,ivec3(a.xy,b.z),0),texelFetch(field,ivec3(b.x,a.y,b.z),0),f.x),
        mix(texelFetch(field,ivec3(a.x,b.yz),0),texelFetch(field,b,0),f.x),f.y);
    return mix(low,high,f.z);
}
vec3 swing(vec3 v,vec3 from,vec3 to) {
    vec3 a=cross(from,to);
    float c=max(-.97,dot(from,to));
    return v*c+cross(a,v)+a*dot(a,v)/(1.+c);
}
void measure(Strand f,vec3 p,out float d,out vec3 g,out vec3 q,out vec4 lay) {
    if (f.a.w==0.) {
        vec4 r=spin(f.c.xyz),r0=spin(f.rc.xyz);
        vec3 k=unturn(r,p-f.a.xyz)/f.b.xyz,w=k/f.b.xyz;
        float k0=length(k),k1=max(1e-6,length(w));
        d=k0*(k0-1.)/k1; g=turn(r,w/k1);
        q=k*f.rb.xyz;
        lay=vec4(q.x,0.,q.z,q.y);
        q=f.ra.xyz+turn(r0,q);
        return;
    }
    float u=foot(f,p),wide=girth(f.a.w,f.b.w,f.more.y,u);
    vec3 v=p-along(f.a.xyz,f.b.xyz,f.c.xyz,u);
    vec3 t=2.*mix(f.b.xyz-f.a.xyz,f.c.xyz-f.b.xyz,u);
    vec3 t0=normalize(mix(f.rb.xyz-f.ra.xyz,f.rc.xyz-f.rb.xyz,u));
    float len=max(1e-6,length(v)),stretch=max(1e-6,length(t));
    float slope=((f.b.w-f.a.w)*(1.+f.more.y*sin(3.141593*u))+mix(f.a.w,f.b.w,u)*f.more.y*3.141593*cos(3.141593*u))/stretch;
    t/=stretch;
    d=len-wide;
    g=normalize(v/len-(u>0. && u<1.?slope:0.)*t);
    float grown=girth(f.ra.w,f.rb.w,f.more.y,u)/max(1e-6,wide),over=dot(v,t);
    q=along(f.ra.xyz,f.rb.xyz,f.rc.xyz,u)+swing(v,t,t0)*grown;
    // The grain runs on over the end of a limb; it does not stop at the axis.
    lay=vec4(swing(v-over*t,t,t0)*grown,u*distance(f.ra.xyz,f.rc.xyz)+over*grown);
}
Body dissect(vec3 p,uint first,uint count) {
    Body b=Body(1e3,vec3(0,1,0),p,vec3(0),vec4(0),0.,0.,0.,0.,0.);
    for (uint i=0u;i<count;i++) {
        uint id=near(first+i);
        if (beyond(id,p,b.d)) continue;
        Strand f=strands[id];
        float d,k=max(1e-5,f.c.w),m,h; vec3 g,q; vec4 lay;
        measure(f,p,d,g,q,lay);
        int kind=int(f.more.x);
        if (kind==GROOVE) {
            d=-d; g=-g; float into=-b.d;
            h=max(k-abs(b.d-d),0.)/k;
            m=d>b.d?1.-.5*h:.5*h;
            b.d=max(b.d,d)+h*h*k*.25;
            if (f.more.z>1.5) { b.hot=max(b.hot,m<.5?m:.5+.5*clamp((into-.25*k)*(f.more.z-1.)/.26,0.,1.)); b.g=mix(b.g,g,m); continue; }
            b.raw=mix(b.raw,f.more.z,smoothstep(.35,.65,m));
            b.tone=mix(b.tone,f.tone.xyz,m*f.more.z); b.g=mix(b.g,g,m);
            continue;
        } else {
            h=max(k-abs(b.d-d),0.)/k;
            m=d<b.d?1.-.5*h:.5*h;
            b.d=min(b.d,d)-h*h*k*.25;
        }
        b.g=mix(b.g,g,m);
        // Where each point sits is eased from one limb's reckoning to the
        // next, or the grain would break along the line where the melt begins.
        m=m>.5?1.-.5*h*h:.5*h*h;
        b.q=mix(b.q,q,m); b.lay=mix(b.lay,lay,m);
        b.tone=mix(b.tone,f.tone.xyz,m); b.fold=mix(b.fold,f.more.w,m);
        // Hard tissue meets skin at an edge, however far the skin climbs it.
        float edge=smoothstep(.42,.62,m);
        b.bone=mix(b.bone,kind==BONE?1.:0.,edge);
        b.horn=mix(b.horn,kind==HORN?1.:0.,edge);
        // A toe that carries a nail says so by owing tar (dam_flesh.blood).
        if (f.tone.z<0. && f.a.w>0. && m>.4) {
            vec3 t=normalize(f.c.xyz-f.b.xyz),up=normalize(vec3(0.,1.,0.)-t*t.y),v=(p-f.c.xyz)/f.b.w;
            float round=atan(dot(v,up),dot(v,t)),over=dot(v,cross(t,up));
            vec2 e=vec2(over/.52,(round-.62)/.50);
            b.horn=max(b.horn,-f.tone.z*edge*(1.-smoothstep(.78,.90,dot(e*e,e*e))));
        }
        b.raw=mix(b.raw,kind==RAW?1.:0.,kind==RAW || b.raw>0.?m:edge);
        b.hot*=1.-m;
    }
    b.g=normalize(b.g);
    return b;
}
// A load-bearing hide is wound out of long cords. They run round each limb on
// a slant, the left ones one way and the right the other, split where it widens
// and close up where it narrows. Reckoned in the pose it was painted in.
vec4 halved(vec2 lane,float half2,float n,vec2 off,float seed,float rate) {
    vec4 x=half2<1.?grainy(vec3(lane.x*n+off.x,off.y,seed),n*rate):vec4(0.);
    return half2>0.?mix(x,grainy(vec3(lane.y*n+off.x,off.y,seed+1.7),n*rate),half2):x;
}
// The skin is all small raised grains, none like the next. Which way it is
// from the crown of the nearest, a number of that grain's own, and how far off
// its crown this is, squared. Each rounds over into the next, or up close they
// would be broken plates.
vec4 pebble(vec3 p,out float off) {
    vec3 c=floor(p-.5); vec4 all=vec4(0.); float sum=0.; off=0.;
    for (int i=0;i<8;i++) {
        vec3 g=c+vec3(i&1,(i>>1)&1,i>>2);
        uvec3 v=uvec3(ivec3(g)+4096)*uvec3(1664525u,22695477u,1103515245u)+1013904223u;
        v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y; v^=v>>16u; v.x+=v.y*v.z; v.y+=v.z*v.x; v.z+=v.x*v.y;
        vec3 h=vec3(v>>8u)/16777216.,d=g+.18+.64*h-p;
        float l=dot(d,d),near=exp(-20.*l);
        all+=near*vec4(-d,h.y); off+=near*l; sum+=near;
    }
    off/=sum; return all/sum;
}
float corded(Body s,float unit,vec4 broad,vec4 cloud,out float cleft,out float strands,out float grain,out float crease2,out float fleck,out vec3 tilt) {
    float r=length(s.lay.xz),turn=atan(s.lay.x,s.lay.z)/6.283185;
    float hand=mix(-1.,1.,smoothstep(-11.,-7.,s.q.x));
    float slant=.23*hand*(s.q.y-22.)+.17*(broad.r-.5)+.05*(cloud.g-.5);
    float level=clamp(log2(max(.5,r)/3.8),-1.,3.),high=floor(level),part=smoothstep(.25,.75,level-high);
    float n=8.*exp2(high);
    vec2 lane=vec2(turn*n,turn*n*2.)+slant,mid=fract(lane)*2.-1.;
    // Rounded at the bottom of the fold, or it would glitter there.
    mid=1.05-sqrt((1.-abs(mid))*(1.-abs(mid))+.012);
    vec2 body=1.-pow(clamp(mid,0.,1.),vec2(2.2)),w;
    // The angle starts again at the back, where its slope means nothing.
    float back=fract(turn),d1=min(abs(dFdx(turn)),abs(dFdx(back)))*kin.x+min(abs(dFdy(turn)),abs(dFdy(back)))*kin.y;
    w=n*vec2(1.,2.)*d1+spread(slant);
    // No two are parted alike: some lie half sunk in their neighbour.
    vec2 deep=.35+.65*smoothstep(.30,.62,(mod(high,2.)<.5?broad.gb:broad.bg)+.3*(cloud.r-.5));
    vec2 gap=(1.-smoothstep(vec2(0.),vec2(.24)+w,1.-mid))*.24/(.24+1.5*w);
    float there=smoothstep(1.2,2.,r),rear=smoothstep(-6.,-12.,s.q.z)*smoothstep(17.,25.,s.q.y);
    cleft=there*(1.-.9*rear)*mix(gap.x*deep.x,gap.y*deep.y,part);
    // Each cord is itself a bundle, and its strands lie along it.
    float to=mix(lane.x,lane.y,part);
    // Where the winding turns back on itself there is no grain to follow, and
    // it would close into knots, as in timber.
    float half2=smoothstep(.38,.62,level-high);
    // Taken from the angle and not from the count, which jumps as it doubles.
    vec2 fore2=vec2(dFdx(turn),dFdy(turn)),aft2=vec2(dFdx(back),dFdy(back)),round=mix(aft2,fore2,lessThan(abs(fore2),abs(aft2)));
    vec2 lean=vec2(dFdx(slant),dFdy(slant)),runx=(n*round+lean)*kin,runy=(2.*n*round+lean)*kin;
    float runs=mix(length(runx),length(runy),part)/pixel;
    float knot=(kin.x*kin.y>0.?smoothstep(.09,.22,runs):1.)*smoothstep(.004,.07,.5-abs(turn));
    // Where it is crowded together, over a heel, it is worn smooth.
    float worn=kin.x*kin.y>0.?smoothstep(1.05,.45,runs):1.;
    cleft*=mix(.35,1.,worn);
    // Between the folds a few slack wrinkles run the same way, far apart.
    float step1=mix(w.x,w.y,part),rate=max(.36*unit,step1/max(1e-6,tread));
    vec4 bunch=halved(lane,half2,3.1,vec2(1.1*(cloud.b-.5),s.q.y*.30+1.3*broad.b),3.7+1.7*high,rate);
    float seen=1.-smoothstep(.16,.60,step1*3.1);
    float fold=(1.-smoothstep(0.,.22,abs(bunch.r-.5)*2.))*seen*(1.-.85*rear)*smoothstep(.35,.65,broad.a+.4*(cloud.b-.5));
    // Three sizes of grain: a head, a fist, a thumb. Each goes when a pixel can
    // no longer hold it, and what it would have caught of the light stays.
    vec3 at=s.q*vec3(1.,.52,1.)+.16*(cloud.rgb-.5);
    float foot=max(spread(s.q.x),max(spread(s.q.y),spread(s.q.z)));
    vec3 many=vec3(2.6,6.4,17.),clear=1.-smoothstep(vec3(.22),vec3(.72),foot*many);
    const vec4 none=vec4(0.,0.,0.,.5); vec3 far=vec3(0.);
    vec4 big=clear.x>0.?pebble(at*many.x,far.x):none,mid2=clear.y>0.?pebble(at*many.y+7.3,far.y):none,small=clear.z>0.?pebble(at*many.z+3.1,far.z):none;
    far=min(vec3(1.),1.75*far);
    float smooth2=smoothstep(.30,.62,broad.g+.45*(cloud.g-.5)); // worn smooth in places
    vec3 rough=clear*vec3(mix(1.,.45,smooth2),mix(1.,.6,smooth2),1.);
    strands=.5+.22*rough.x*(big.w-.5)+.18*rough.y*(mid2.w-.5)+.18*(bunch.g-.5);
    grain=-.00100*rough.x*far.x-.00050*rough.y*far.y-.00020*rough.z*far.z-.0042*fold;
    crease2=1.-(1.-.34*fold)*(1.-.30*rough.x*smoothstep(.45,1.,far.x))*(1.-.26*rough.y*smoothstep(.45,1.,far.y))*(1.-.2*rough.z*smoothstep(.5,1.,far.z));
    // Every grain is wet on its crown, some more than others, and each turns
    // its own way: so light on it breaks up into as many points as there are.
    tilt=1.05*rough.x*big.xyz+.95*rough.y*mid2.xyz+.8*rough.z*small.xyz;
    fleck=(1.-fold)*mix(.6,big.w*big.w,rough.x)*mix(.7,.15+1.2*mid2.w*mid2.w,rough.y)*mix(1.,.5+small.w,rough.z);
    return there*mix(.72,mix(mix(.55,body.x,deep.x),mix(.55,body.y,deep.y),part),mix(.25,1.,worn)*(1.-.9*rear));
}
// Flesh that all but touches the eye. No grain, no relief, no gloss: from here
// those are noise, and every fold a flat plate.
vec3 blurred(vec3 q,Pelt a,bool cut_) {
    vec4 slow=textureLod(field,(q*9.+.5)/64.,0.),quick=textureLod(field,(q*23.+3.*slow.gbr)/64.,0.);
    float lies=smoothstep(.36,.68,.7*slow.r+.3*quick.g);
    vec3 meat=mix(vec3(.050,.0030,.0042),vec3(.31,.022,.019),lies);
    vec3 hide=mix(a.bruise.rgb*a.bruise.rgb,a.pale.rgb*a.pale.rgb,lies)*vec3(.42,.25,.23);
    return (cut_?meat:mix(hide,meat,.5))*mix(vec3(.26,.22,.22),vec3(.42,.41,.42),garden);
}
float away(uvec4 it) {
    if (it.w==~0u) return 0.;
    Pelt a=pelts[patches[it.w&0xffffu].pelt];
    return distance(mat3(a.x.xyz,a.y.xyz,a.z.xyz)*uintBitsToFloat(it.xyz)+a.p.xyz,eye);
}
void main() {
    ivec2 at=ivec2(gl_FragCoord.xy),from=at,aside=ivec2(at.x^1,at.y),above=ivec2(at.x,at.y^1);
    uvec4 me=texelFetch(where,at,0),mx=texelFetch(where,aside,0),my=texelFetch(where,above,0),mz=texelFetch(where,at^1,0);
    const uint NOBODY=~0u;
    uint shows=(me.w!=NOBODY?me.w:0u)|(mx.w!=NOBODY?mx.w:0u)|(my.w!=NOBODY?my.w:0u)|(mz.w!=NOBODY?mz.w:0u);
    if (sort(shows)!=uint(SHOWS)) discard;
    bool ghost=me.w==NOBODY;
    if (ghost) {
        // Nobody here. It only stands in so that the block has its slopes.
        from=mx.w!=NOBODY?aside:my.w!=NOBODY?above:at^1;
        me=mx.w!=NOBODY?mx:my.w!=NOBODY?my:mz;
        if (me.w==NOBODY) discard;
    }
    uvec2 rest=texelFetch(what,from,0).xy;
    uint slot=me.w&0xffffu;
    vec3 Q=uintBitsToFloat(me.xyz);
    vec2 depths=vec2(rest.y>>8&255u,rest.y>>16&255u)/255.;
    Patch k=patches[slot];
    Pelt a=pelts[k.pelt];
    uvec2 list=(rest.x&TAIL)!=0u?uvec2(rest.x,rest.y&255u):uvec2(k.first,k.count);
    float unit=a.state.x,wetness=a.state.y;
    mat3 frame=mat3(a.x.xyz,a.y.xyz,a.z.xyz);
    P=frame*Q+a.p.xyz;
    shadowUV=transpose(solar)*(P-lightCenter);
    shadowUV.z=.5-shadowUV.z/3072.;
    vec3 X=Q;
    float px=distance(P,eye)*.0011/length(a.x.xyz),bone=1e3,hole=1e3,depth=0.;
    kin=vec2(!ghost && mx.w!=NOBODY && distance(uintBitsToFloat(mx.xyz),Q)<14.*px,
        !ghost && my.w!=NOBODY && distance(uintBitsToFloat(my.xyz),Q)<14.*px);
    float blur=!NEARBY?0.:1.-smoothstep(CALM,CLEAR,distance(P,eye)),only=float(blur>=1.);
    vec3 haze=blur>0.?blurred(Q/unit,a,(me.w&DEEP)!=0u):vec3(0.);
    // The other three of the block may still need this one for their slopes.
    if (only>0. && max(away(mx),max(away(my),away(mz)))<=CALM) { if (ghost) discard; color=vec4(haze,1.); return; }
    // Near a wound the short list of a cell will not do (TORN), and only what
    // the wound pass has marked can lie below the skin (DEEP).
    float wound=0.;
    if ((me.w&TORN)!=0u) for (int i=0;i<a.span.w;i++) { Gash g=gashes[a.span.z+i]; if (distance(X,g.p.xyz)<g.p.w*2.) wound=max(wound,g.p.w); }
    bool hurt=WOUND && (me.w&DEEP)!=0u && wound>0.;
    uvec2 all=uvec2(k.first,k.count);
    uvec2 by=wound>0. && (rest.x&(TAIL|GIVEN))!=(TAIL|GIVEN)?gathered(X,all,max(.06,.06*unit),2.5*wound):list;
    Shot cut_; if (hurt) { cut_=carved(X,by.x,by.y,a.span); bone=cut_.bone; hole=cut_.hole; }
    Body s=dissect(X,by.x,by.y);
    depth=max(0.,-s.d)/unit;
    bool torn=hurt && depth>max(.0022,px*1.5/unit);
    if (torn) s.g=scooped(X,s.g,cut_,s.d,max(.003*unit,px));
    vec3 n0=normalize(frame*s.g),n=n0;
    vec3 delta=eye-P;
    float dist=length(delta);
    vec3 V=delta/max(.001,dist);
    tread=px/unit/max(.12,dot(n0,V)); pixel=px;

    // The field itself says how deep a crease is and how thin an edge is.
    float near=.055*unit;
    float open1=WOUND && (me.w&DEEP)!=0u?clamp(body(X+s.g*near,by.x,by.y)/near,0.,1.):float(rest.y>>24)/255.;
    float open2=depths.x;
    float crease=1.-open1;
    float ao=mix(.34,1.,open1)*mix(.42,1.,open2);
    if ((GRAND && a.pale.w>0.)) ao=mix(.34,1.,ao);
    float thick=depths.y;

    vec3 q=s.q/unit+a.p.w*vec3(7.1,13.7,4.3);
    vec3 across=s.lay.xyz/unit+a.p.w*vec3(3.1,5.7,9.1);
    float u=s.lay.w/unit;
    const vec3 way=vec3(.31,.93,.19);
    vec4 broad=grainy(q*2.9,2.9);
    vec4 cloud=grainy(q*7.7+1.9*broad.gbr,7.7);
    vec4 mott=grainy(q*23.+2.6*cloud.bra,23.);
    vec4 fibre=grainy(across*47.+way*u*5.3+1.6*(cloud.rgb-.5),47.);
    // Pores are gone a few steps away, and so is what they cost.
    float fine=1.-smoothstep(.35,1.6,spread(q.x)*118.+spread(q.y)*118.+spread(q.z)*118.);
    vec4 pore=vec4(.5);
    if (px/unit<.011) pore=grainy(q*118.+3.*mott.rgb,118.);

    // Pressure marks. Blood pools where the tone asks for it, along creases
    // and in broad irregular patches; elsewhere fat shows through the skin.
    float pool=s.tone.x+(.62+.75*a.y.w)*(broad.r-.5)+(.40+.45*a.y.w)*(cloud.g-.5)+.26*(mott.r-.5)+.40*crease;
    vec3 pale=a.pale.rgb*a.pale.rgb,bruise=a.bruise.rgb*a.bruise.rgb,deep=a.deep.rgb*a.deep.rgb;
    // Between fat and bruise lies plain muscle, seen through wet skin.
    vec3 lean=mix(pale,bruise,.45)*vec3(.86,.70,.62);
    // Bare, thin-haired skin over fat, not flayed muscle: the grain beneath
    // barely shows, and what it has instead is flush, blotches and creases.
    float bare=clamp(-a.pale.w,0.,1.)*(1.-s.raw)*(1.-s.bone)*(1.-s.horn),grainful=1.-.80*bare;
    float hide=!GRAND?0.:max(0.,a.pale.w)*(1.-s.raw)*(1.-s.bone)*(1.-s.horn),swell=0.,cleft=0.,strands=0.,grain=0.,crease2=0.,fleck=0.; vec3 tilt=vec3(0.);
    if (hide>0.) { grainful*=1.-.80*hide; swell=corded(s,unit,broad,cloud,cleft,strands,grain,crease2,fleck,tilt); }
    vec3 base=mix(mix(pale*.80,lean,smoothstep(.06,.46,pool)),bruise,smoothstep(.42,.90,pool));
    base=mix(base,deep,smoothstep(.70,1.22,pool+.30*grainful*(fibre.g-.5)));
    float taut=clamp(s.tone.y+.25*(cloud.b-.5),0.,1.);
    base=mix(base,mix(pale*1.16+vec3(.03,.018,.006),base,.22),taut);
    base*=1.+grainful*(.40*fibre.r-.20);
    base*=.86+.28*mott.g;
    // Bundles run along whatever is under the skin and part in narrow seams.
    vec4 rope=grainy(across*15.+way*u*2.1+1.1*(broad.rgb-.5),15.);
    vec4 twine=fibre.gbar;
    float sw=spread(rope.r),tw=spread(twine.g);
    float seam=(1.-smoothstep(0.,.17+sw,abs(rope.r-.5)))*.17/(.17+1.5*sw),slip=(1.-smoothstep(0.,.17+tw,abs(twine.g-.5)))*.17/(.17+2.5*tw);
    // Heads of muscle the size of a hand, sculpted rather than painted.
    vec4 heads=grainy(across*6.3+way*u*1.05+.8*(broad.gbr-.5),6.3);
    float hw=spread(heads.b);
    float furrow=(1.-smoothstep(0.,.13+hw,abs(heads.b-.5)))*.13/(.13+2.*hw)*(1.-.7*taut);
    seam*=grainful; slip*=grainful; furrow*=1.-.62*bare;
    base*=1.-.50*seam-.24*slip-.42*furrow;
    // Two depths of vessel: broad blue-violet under the fat, fine red over it.
    float vein=(1.-smoothstep(.010,.055,abs(cloud.a+.36*(mott.b-.5)-.5)))*smoothstep(.48,.68,broad.a);
    float hair=1.-smoothstep(.02,.10,abs(mott.a+.3*(pore.b-.5)-.5));
    float show=1.-smoothstep(.55,.95,pool);
    base=mix(base,base*vec3(.58,.50,.66),.42*vein*show);
    base=mix(base,base*vec3(1.02,.52,.50),.30*hair*show);

    // Loose skin gathers across the grain of whatever it covers.
    float ply=u*31.+2.6*cloud.r+1.7*broad.b+1.3*mott.g;
    float gather=pow(.5+.5*sin(ply),2.6)*(1.-smoothstep(.7,2.6,spread(ply)));
    float slack=s.fold*smoothstep(.22,.78,.55*cloud.g+.45*broad.a+.5*crease);
    base*=1.-.46*slack*(1.-gather)*.8;
    float height=unit*(.0052*slack*gather-.0190*furrow+grainful*(.0060*rope.b+.0030*twine.r)+.0021*cloud.r+.0011*mott.r+.0013*fibre.r*(1.-slack)
        +.0010*vein*show-.0125*seam-.0042*slip+.00042*pore.r*fine);

    // Old hide: cords rounded over what they carry, nearly black where two
    // meet, dry and finely cracked, and worn to a dull shine along the crowns.
    if (hide>0.) {
        vec4 lines=grainy(across*23.+way*u*4.6+1.5*(cloud.gbr-.5),23.);
        float lw=spread(lines.r);
        float crack=(1.-smoothstep(0.,.10+lw,abs(lines.r-.5)))*.10/(.10+1.6*lw);
        base*=1.-hide*(.66*cleft+.52*(1.-swell)+.06*crack);
        base*=1.-hide*crease2;
        // Raw dark meat under it all, browner where it is dry; and the nearer the
        // blood it stands in, the darker and the wetter.
        float low=1.-smoothstep(.5,10.,X.y+2.5*(cloud.r-.5));
        base*=mix(vec3(1.),vec3(.172,.156,.152)*(.45+1.1*strands),hide);
        base=mix(base,base*vec3(1.30,1.22,1.20)+vec3(.006,.003,.0035),hide*smoothstep(.55,.95,swell));
        base*=1.-.42*hide*low; fleck*=.7+1.1*low;
        // Digits have no cords to show. They crease across the knuckle.
        float digit=1.-smoothstep(1.3,2.8,length(s.lay.xz)),ply2=s.lay.w*7.+6.5*cloud.r+2.5*mott.g+5.*broad.b;
        swell=max(swell,.82*digit); base*=1.+.7*hide*digit;
        float knuckle=digit*pow(.5+.5*sin(ply2),2.2)*(.25+.75*exp(-1.4*s.lay.w*s.lay.w))*(1.-smoothstep(.7,2.6,spread(ply2)));
        vec4 palm=grainy(q*13.+1.6*mott.rgb,13.),pad=grainy(q*31.+1.3*mott.gbr,31.);
        float pw=spread(palm.r),dw=spread(pad.g);
        float gully=(1.-smoothstep(0.,.16+pw,abs(palm.r-.5)))*.16/(.16+1.5*pw),nick=(1.-smoothstep(0.,.14+dw,abs(pad.g-.5)))*.14/(.14+1.6*dw);
        base*=1.-hide*(.50*knuckle+digit*(.16*(1.-smoothstep(.35,.62,mott.r+.4*(cloud.g-.5)))+.34*gully+.24*nick));
        height=mix(height,height*.16,hide)+unit*hide*(-.0130*knuckle+digit*(.011*cloud.r+.0075*mott.r+.0016*pore.r*fine-.0042*gully-.0018*nick)+.034*swell-.011*cleft+grain-.0004*crack);
    }

    if (bare>0.) {
        // Fine creases cross each other in every direction, as on the back of
        // a hand, deeper where the skin is slack. Blood stands close under it.
        vec4 net=grainy(q*41.+1.7*mott.rgb,41.),mesh2=grainy(q*67.+1.1*mott.gbr,67.);
        float nw=spread(net.r),mw=spread(mesh2.g);
        float line1=(1.-smoothstep(0.,.10+nw,abs(net.r-.5)))*.10/(.10+1.6*nw),line2=(1.-smoothstep(0.,.10+mw,abs(mesh2.g-.5)))*.10/(.10+1.6*mw);
        float lax=bare*(1.-.55*taut);
        base*=1.-lax*(.20*line1+.13*line2);
        base=mix(base,base*vec3(1.16,.80,.76),bare*.75*smoothstep(.42,.72,.6*cloud.b+.4*mott.r));
        base=mix(base,base*vec3(.62,.50,.47),bare*.55*smoothstep(.66,.74,mott.b+.35*(broad.a-.5)));
        height-=unit*lax*(.0021*line1+.0013*line2);
    }

    vec3 shine=vec3(.042,.038,.035);
    float power=mix(26.,150.,wetness*(.35+.65*mott.b))*(.7+.6*pore.a),wrap=.34,film=wetness*(.42+.58*cloud.b);
    float thin=1.-thick;
    // Wet only where it stands proud.
    if (hide>0.) { film*=1.-.86*hide; power=mix(power,22.,hide); }
    float gleam=mix(1.,.30,hide);
    // Wet in patches, and wettest on what stands out; dry skin between.
    float damp=smoothstep(.36,.66,.5*cloud.a+.3*broad.b+.3*swell);
    vec3 beads=hide>0.?normalize(mix(n,n0,.5)+.62*frame*tilt):n;

    // Fifty years of high water dried on it at one level. It moves with the
    // hide and has cracked wherever the hide has.
    if (a.z.w>0.) {
        float line=s.q.y-a.z.w+.7*(cloud.a-.5)+.5*(mott.b-.5);
        float crust=(1.-smoothstep(.26,.46,abs(line)))*smoothstep(.27,.37,cloud.r+.30*(mott.g-.5))*(1.-.85*max(furrow,seam))*(1.-s.raw);
        crust*=(1.-.9*smoothstep(-6.,-13.,s.q.z))*(1.-.8*smoothstep(20.,26.,s.q.x))*.4;
        base=mix(base,vec3(.40,.35,.30)*(.7+.45*mott.r),crust);
        height+=unit*.012*crust; film*=1.-.8*crust; power=mix(power,14.,crust);
    }
    // Bone, horn, and the wet red lining.
    if (s.bone>0.) {
        // Dense and dull. No grain runs along it (the same tooth stands in
        // lit.frag, HORN_PLATE): it is clouded, pitted, thin at its worn edge,
        // and dark and wet where the flesh has hold of it.
        float stain=smoothstep(.36,.80,.5*cloud.r+.5*mott.g+.55*crease),gum=1.-smoothstep(.55,.98,s.bone);
        vec3 ivory=mix(vec3(.55,.49,.375),vec3(.21,.115,.068),stain)*(.84+.22*mott.r);
        ivory*=1.-.30*smoothstep(.66,.82,mott.a);
        ivory=mix(ivory,vec3(.115,.010,.014),.85*gum);
        base=mix(base,ivory,s.bone);
        height=mix(height,unit*(.0004*fibre.r+.0009*mott.r),s.bone);
        power=mix(power,mix(44.+30.*mott.a,300.,gum),s.bone); wrap=mix(wrap,.22,s.bone);
        film=mix(film,mix(.24,.9,gum),s.bone); thin=mix(thin,max(thin,.30),s.bone);
    }
    if (s.raw>0.) {
        vec3 lining=mix(vec3(.105,.006,.014),vec3(.40,.036,.040),smoothstep(.22,.86,.55*fibre.r+.45*mott.r+.45*open1-.30))*(1.-.55*slip);
        lining=mix(lining,vec3(.62,.25,.20),.40*smoothstep(.70,.90,fibre.g+.22*(open1-.6)));
        // On something as big as the dam it is shreds and clots, not one wet sheet.
        if ((GRAND && a.pale.w>0.)) {
            vec4 shred=grainy(q*vec3(74.,150.,74.)+2.4*mott.rgb,150.),clot=grainy(q*61.+1.6*fibre.gbr,61.);
            float torn2=smoothstep(.34,.70,.6*shred.r+.4*clot.g);
            lining*=(.10+.52*torn2*torn2)*(.55+.9*clot.b); height+=unit*s.raw*(.0032*shred.r+.0060*clot.g);
        }
        base=mix(base,lining,s.raw);
        height=mix(height,unit*(.0030*fibre.r+.0012*mott.g-.0060*slip-.0040*seam),s.raw*((GRAND && a.pale.w>0.)?.35:1.));
        power=mix(power,240.,s.raw); film=mix(film,(GRAND && a.pale.w>0.)?.42:.92,s.raw); wrap=mix(wrap,.42,s.raw);
        thin=mix(thin,max(thin,.62),s.raw);
    }
    if (s.horn>0.) {
        base=mix(base,mix(vec3(.030,.022,.022),vec3(.17,.12,.085),smoothstep(.3,.9,fibre.r)),s.horn);
        height=mix(height,unit*.0009*fibre.r,s.horn);
        power=mix(power,330.,s.horn); shine=mix(shine,vec3(.058),s.horn); film=mix(film,.6,s.horn);
        wrap=mix(wrap,.06,s.horn);
        if ((GRAND && a.pale.w>0.)) {
            // Thick old nails, split along their length and dirty at the quick.
            vec4 growth2=grainy(vec3(s.lay.x*6.,s.lay.w*.9,a.p.w+s.lay.z*.6),51.);
            float split2=.5*smoothstep(.60,.85,growth2.r);
            vec3 nail=mix(vec3(.040,.028,.022),vec3(.082,.058,.040),smoothstep(.2,.85,.7*growth2.g+.3*cloud.r))*(1.-.6*split2);
            base=mix(base,nail*(1.-.8*smoothstep(.95,.35,s.horn)),step(.02,s.horn));
            height-=unit*.004*split2*s.horn; power=mix(power,14.,s.horn); film*=1.-s.horn; shine=mix(shine,vec3(.014),s.horn);
        }
        // The great hand's own are claws: ridged from the root, dirty there and in
        // every ridge, and worn pale and ragged where they meet the stone.
        float claw=s.horn*smoothstep(1.2,1.8,s.fold);
        if (claw>0.) {
            float down=s.lay.w+.50*(mott.r-.5)+.45*(cloud.g-.5),bend=.5*atan(s.lay.x,s.lay.z+.02);
            vec4 rib=grainy(vec3(bend*5.+.25*cloud.r,s.lay.w*.4,a.p.w+3.),5.),rib2=grainy(vec3(bend*21.+.7*cloud.b,s.lay.w*1.3,a.p.w),21.);
            float rise=smoothstep(.15,.85,rib.r),cut=smoothstep(.68,.86,rib2.g),worn=smoothstep(-.75,.55,down);
            vec3 keratin=mix(vec3(.040,.027,.021),vec3(.235,.185,.135),clamp(.10+.72*worn+.16*(rise-.5),0.,1.))*(1.-.62*cut)*(1.-.42*smoothstep(.48,.80,mott.g))*(.82+.36*mott.b);
            base=mix(base,keratin,claw); height+=unit*claw*(.012*rise-.0055*cut+.0030*mott.r+.0016*rib2.r);
            power=mix(power,22.,claw); shine=mix(shine,vec3(.024),claw); film=mix(film,.05,claw);
        }
    }
    // A heart with the furnace in it (dam_core.blood). The meat is burnt black
    // along every split; the fire is only at the bottom of them, and in the
    // finer cracks that run out from them along the grain.
    float fire=!GRAND || a.pale.w>0.?0.:a.deep.w; vec3 heat=vec3(0.);
    if (fire>0.) {
        // Its meat is wound in thick bundles, dark, and lies in rolls.
        float meat=s.raw*(1.-smoothstep(.45,.55,s.hot)),into=clamp(s.hot*2.-1.,0.,1.),lip=smoothstep(.10,.50,s.hot)*(1.-into);
        base*=mix(vec3(.74,.42,.42),vec3(.46),s.raw)*(1.-meat*(.62*furrow+.40*seam)); height-=unit*meat*(.020*furrow+.008*seam);
        // The seams between the bundles give first, near a split and in patches.
        float away=abs(heads.b-.5),reach=meat*max(.9*smoothstep(.08,.44,s.hot),.6*smoothstep(.54,.68,broad.b+.25*(cloud.g-.5)));
        float open3=(.004+.040*fire*fire)*reach,crack=(1.-smoothstep(open3,open3*2.+hw+.004,away))*min(1.,2.4*open3/(open3+hw+1e-4));
        float char_=min(1.,(lip+.7*(1.-smoothstep(0.,.10,away))*reach)*(.65+.6*mott.r));
        base*=(1.-.88*char_)*(1.-smoothstep(0.,.4,into)); film*=(1.-.6*char_)*(1.-smoothstep(0.,.4,into));
        height-=unit*.010*crack;
        // Hotter the deeper, and it flickers as it draws.
        vec4 roil=grainy(vec3(q.xy*9.,q.z*9.-time*2.3)+1.2*cloud.rgb,9.);
        float t=fire*max(smoothstep(0.,.16,into)*(.40+.86*into+.40*(roil.r-.45)),.72*crack);
        // What gets through the meat beside a split. From the far end of the
        // apron that is all there is to see of it, so there it all glows.
        float far=smoothstep(4.,20.,distance(P,eye));
        film*=mix(.5,1.,s.raw);
        t=max(t,fire*(1.-into)*max(mix(.30*smoothstep(.20,.5,s.hot)*(.5+.8*fibre.r),.98*smoothstep(.02,.34,s.hot),far),.62*smoothstep(11.,28.,distance(P,eye))*s.raw*(1.-smoothstep(1.2,1.8,s.fold))));
        // Horn is thin enough beside a crack to shine through, most between its ridges.
        if (s.horn>0.) {
            base*=1.-s.horn*min(1.,.75*char_+smoothstep(0.,.3,into));
            t=max(t,fire*s.horn*(1.-into)*(.52*smoothstep(.08,.50,s.hot)+.09*smoothstep(12.,34.,distance(P,eye)))*(.7+.6*fibre.g));
        }
        heat=vec3(7.4*t*t,5.4*t*t*t*t,2.7*t*t*t*t*t*t*t);
    }
    // Layers, by how far this point lies below the skin that was there.
    float bleed=0.,stain=0.,pit=0.;
    if (a.span.w>0) {
        float r=.1; int within=MUSCLE; float best=1e3;
        if (hurt) { Gash g=gashes[cut_.deepest]; best=hole; r=g.p.w; within=int(g.run.z+.5); }
        else for (int i=0;i<a.span.w;i++) { Gash g=gashes[a.span.z+i]; float c=crater(X,g); if (c<best) { best=c; r=g.p.w; within=int(g.run.z+.5); } }
        for (int i=0;i<a.span.w;i++) {
            // It leaves by the lowest lip and finds its own way down.
            Gash g=gashes[a.span.z+i];
            vec3 v=X-g.p.xyz;
            float fall=-v.y,along=dot(v,cross(g.up.xyz,g.n.xyz)),reach=g.run.y;
            float t=fall/max(.01,reach);
            // Most of a wounded animal is nowhere near a run, and here the
            // sums below come to nothing: beside it, above it, or past its end.
            if (t>=1. || fall<-.15*g.p.w || abs(along)>(1.05+.275*(1.+max(0.,t)))*g.p.w || dot(s.g,g.n.xyz)<-.25
                || length(v-g.up.xyz*dot(v,g.up.xyz))>g.p.w*2.6) continue;
            float wander=along/g.p.w+.55*(grainy(vec3(fall*2.3,g.up.w,along*1.1)/unit,2.3).r-.5)*(1.+t);
            float comb=grainy(vec3(wander*5.3,g.up.w*3.,fall*.35/unit),5.3*unit/g.p.w).g;
            float w=(1.-smoothstep(.45,1.05,abs(wander)))*smoothstep(-.15,.10,fall/g.p.w);
            float pull=w*(comb+.30)-.50-.42*t*t-1.2*smoothstep(.85,1.,t);
            float stream=smoothstep(.07,.17,pull+.20*exp(-3.*max(0.,fall)/g.p.w));
            float side=smoothstep(-.25,.15,dot(s.g,g.n.xyz))*step(length(v-g.up.xyz*dot(v,g.up.xyz)),g.p.w*2.6);
            bleed=max(bleed,stream*side);
            stain=max(stain,side*smoothstep(-.16,.10,pull));
        }
        float lip=1.-smoothstep(.0,.16*r,best);
        bleed=max(bleed*(torn?.45:1.),(torn?0.:1.)*lip*smoothstep(.30,.62,mott.r+.35*cloud.g));
        if (torn) {
            pit=smoothstep(0.,.55*r/unit,depth);
            float skinned=1.-smoothstep(.004,.008,depth);
            float fat=1.-smoothstep(.013,.024,depth+.016*(mott.g-.5));
            float strand=smoothstep(.25,.75,fibre.r+.5*(twine.r-.5));
            vec3 meat=mix(vec3(.17,.008,.012),vec3(.56,.050,.040),strand)*(1.-.6*slip);
            meat=mix(meat,vec3(.70,.34,.24),.5*smoothstep(.74,.88,fibre.b));
            float bumps=.0040*strand-.0050*slip;
            if (within==LUNG) {
                // Froth: rims of pale septum round dark red cells.
                vec4 c1=grainy(X/unit*34.+cloud.rgb,34.),c2=grainy(X/unit*79.+mott.rgb,79.);
                float cell=abs(c1.r-.5)+.45*abs(c2.g-.5);
                float wall=1.-smoothstep(.05,.17,cell);
                meat=mix(vec3(.21,.010,.022),vec3(.80,.33,.32),wall*.85)*(.7+.6*c2.r);
                bumps=.0085*wall;
            } else if (within==TENDON) {
                float cord=smoothstep(.12,.40,abs(rope.r-.5));
                meat=mix(vec3(.24,.012,.016),vec3(.80,.60,.42),cord*(.55+.45*strand));
                bumps=.0095*cord+.0020*strand;
            } else if (within==GLAND) {
                float bead=smoothstep(.40,.62,grainy(X/unit*26.+cloud.rgb,26.).r);
                meat=mix(vec3(.30,.020,.030),vec3(.72,.40,.20),bead);
                bumps=.0090*bead;
            }
            vec3 lard=mix(vec3(.80,.52,.20),vec3(.90,.70,.42),mott.r);
            vec3 inner=mix(meat,lard,fat*(1.-.6*pit)*smoothstep(.30,.46,cloud.g+.25*mott.a));
            inner=mix(inner,base*.55+vec3(.06,.004,.004),skinned);
            float ossa=1.-smoothstep(.0,.0035*unit,bone);
            vec3 ivory=mix(vec3(.70,.55,.36),vec3(.42,.040,.030),smoothstep(.42,.72,.6*cloud.r+.5*mott.g));
            inner=mix(inner,ivory,ossa);
            inner=mix(inner,vec3(.36,.006,.008),.55*smoothstep(.45,.75,cloud.b+.35*pit)*(1.-ossa));
            base=inner; ao*=mix(1.,.40,pit);
            height=unit*mix(.6*bumps+.0030*fat*mott.b,.0008*fibre.r,ossa);
            power=mix(210.,90.,ossa); film=1.05; wrap=.30; thin=max(thin*.4,.30*(1.-ossa));
            shine=vec3(.050); s.bone=0.; s.horn=0.; s.raw=max(s.raw,1.-ossa); s.tone.z=0.;
        }
        base*=mix(vec3(1.),vec3(.80,.20,.20),stain*(torn?0.:.85));
        base=mix(base,vec3(.46,.0060,.0075)*(.72+.5*mott.r),bleed);
        height+=unit*.0055*bleed; power=mix(power,430.,bleed); film=mix(film,1.35,bleed);
        thin=mix(thin,.25,bleed); wrap=mix(wrap,.2,bleed); s.tone.z*=1.-bleed;
    }
    // Tar lies on what faces up, and leaves in runs.
    float soft=(1.-s.bone)*(1.-s.raw)*(1.-s.horn);
    vec3 fallen=vec3(X.x*17.,X.y*1.1,X.z*17.)/unit;
    float run=grainy(fallen+a.p.w,17.).r,down=1.-abs(n0.y);
    float spill=s.tone.z*1.25+.30*(broad.g-.5)+.18*(cloud.r-.5)+mix(.34,1.25,down)*(run-.5)-.10*down+.32*max(-.2,n0.y);
    // On an upright face a run without its puddle is a slot, or an eye.
    spill-=.34*(1.-smoothstep(.0,.36,n0.y));
    float tar=soft*smoothstep(.62,.70,spill)*step(.01,s.tone.z);
    float rimtar=soft*smoothstep(.52,.62,spill)*(1.-tar)*step(.01,s.tone.z);
    base=mix(base,base*.42,rimtar*.6);
    base=mix(base,vec3(.0060,.0062,.0085),tar);
    // It fills the grain it lies in.
    height=mix(height,height*.12,tar)+unit*.0052*smoothstep(.60,.80,spill)*soft*step(.01,s.tone.z);
    power=mix(power,760.,tar); film=mix(film,1.5,tar); wrap=mix(wrap,.03,tar); thin*=1.-tar;
    shine=mix(shine,vec3(.066,.070,.080),tar);

    // No relief across the edge between two materials, nor finer than a pixel.
    float edge=.6*spread(float(torn))+spread(s.bone)+spread(s.raw)+spread(s.horn)+spread(tar);
    // Slopes are taken on the skin itself: the square drawn here may lie at
    // any angle to it, and its neighbour at another.
    float size=length(a.x.xyz),turned=min(-.12,dot(n0,-V));
    float ahead=dot(V,cam[2]),span=2./(focal*float(screen.y));
    vec3 dx=cam[0]*span*ahead,dy=cam[1]*span*ahead;
    dx-=V*dot(V,dx); dy-=V*dot(V,dy);
    dx=dist*(dx+V*dot(n0,dx)/turned); dy=dist*(dy+V*dot(n0,dy)/turned);
    vec3 r1=cross(dy,n0),r2=cross(n0,dx);
    float det=dot(dx,r1);
    vec3 bumped=normalize(max(1e-12,abs(det))*n0-sign(det)*size*(kin.x*dFdx(height)*r1+kin.y*dFdy(height)*r2));
    // Where one limb melts into the next the pattern shears; keep it flat.
    float shear=(kin.x*length(dFdx(s.lay))+kin.y*length(dFdy(s.lay)))/((length(dx)+length(dy))/size+1e-6);
    n=normalize(mix(n,bumped,(1.-smoothstep(.02,.30,edge))*(1.-smoothstep(1.7,4.5,shear))*mix(1.,.55,smoothstep(.7,.15,dot(bumped,n)))));

    // From here on: the light of the room, exactly as the masonry has it.
    dx=dFdx(n)*kin.x; dy=dFdy(n)*kin.y;
    float kernel=min(.42,.25*(dot(dx,dx)+dot(dy,dy)));
    power=max(1.,2./(2./(power+2.)+kernel)-2.);
    float facing=clamp(dot(n,V),0.,1.);
    vec3 L=solar[2];
    float vis=shadow(dot(n0,L));
    if (vis>.01) {
        vec2 cover=shadowUV.xy*.00084-vec2(.00095,.00026)*time;
        vec4 bank=textureLod(mineral,cover,1.);
        vis*=1.-mix(.70,.36,garden)*smoothstep(.29,.72,.71*bank.a+.29*bank.r);
    }
    vec3 sun=mix(vec3(2.13,1.58,1.38),vec3(3.15,2.58,1.59),garden);
    vec3 hemi=mix(vec3(.105,.074,.066),vec3(.262,.272,.330),n.y*.5+.5);
    hemi=mix(hemi,mix(vec3(.161,.175,.063),vec3(.352,.479,.647),n.y*.5+.5),garden);
    vec3 shaded=base*hemi*ao;
    if (vis>.01) shaded+=vis*sun*mix(1.,ao,.5)*lit(L,n,V,base,shine,power,wrap);
    float dusk=spillway(P)*(1.-garden);
    // Never quite lost in the shade of a wall: some of the low sun always
    // finds an animal, so that it stands off the stone at a few paces.
    if (dusk>0. && dot(n0,afterglow[2])>-.1) shaded+=dusk*mix(.55,1.,glowing(P,n0))*vec3(2.20,1.49,1.13)*mix(1.,ao,.5)*lit(afterglow[2],n,V,base,shine,power,wrap);
    // One high, cool, broad source belongs to every room: an open roof, a
    // lantern line, the sky over the pool. Skin takes it; the walls do not.
    vec3 key=normalize(vec3(-V.z,1.25,V.x)*.62+.34*V*vec3(1.,.2,1.));
    if (hide>0.) {
        // What the dam wears keeps the high light off most of it, and the low
        // sun of the approach rakes in under the slabs from the left. Only the
        // fronts and left sides of the legs have it; the belly is in the dark.
        const vec3 rake=vec3(-.819,.400,.412);
        float eaves=a.deep.w,run2=(8.7-X.z)/rake.z;
        vec2 at=X.xy+rake.xy*run2-vec2(0.,eaves);
        float rim2=mix(mix(26.5,21.5,smoothstep(-16.,2.,at.x)),37.,smoothstep(8.,27.,at.x));
        float cover=step(0.,run2)*smoothstep(-1.8,1.8,at.y-rim2)*smoothstep(-39.,-36.,at.x)*(1.-smoothstep(28.,31.5,at.x))*(1.-smoothstep(53.,57.,at.y));
        float up2=X.y-eaves,under=smoothstep(9.,21.,up2)*(1.-smoothstep(29.,38.,up2+.4*max(0.,abs(X.x)-26.)))*smoothstep(9.,2.,X.z)*(1.-smoothstep(30.,40.,abs(X.x)));
        ao*=1.-.62*hide*under;
        // Close to the ground it stands in its own shade.
        float near=hide*(1.-smoothstep(-.1,1.25,X.y+.75*n.y));
        ao*=1.-.75*near; shaded*=1.-.72*near;
        // Off the blood it stands over, on whatever hangs above that.
        shaded+=hide*base*vec3(1.55,.62,.58)*smoothstep(.35,-.75,n.y)*mix(.3,1.,ao);
        shaded+=hide*1.75*vec3(1.75,.98,.50)*(1.-cover)*mix(.45,1.,ao)*lit(rake,n,V,base*vec3(.85,1.05,1.75),shine*gleam*vec3(.62,.92,1.45),power,.02);
        shaded+=hide*fleck*damp*(1.-cover)*mix(.3,1.,ao)*vec3(1.20,.60,.28)*pow(max(0.,dot(beads,normalize(rake+V))),150.);
    }
    shaded+=vec3(.66,.68,.77)*mix(1.,.60,step(.01,hide))*ao*lit(key,n,V,base,shine,power,wrap);
    // Blood in the light: warm edges, and thin parts lit from behind.
    float rim=pow(1.-facing,3.);
    // The sky behind catches the upper edge of what is still alive. The dead
    // lie in their own shade and go dull.
    if (hide<=0.) {
        float alive=a.bruise.w;
        shaded*=mix(.62,1.,alive);
        shaded+=alive*pow(1.-facing,2.2)*smoothstep(-.35,.55,n.y)*mix(.35,1.,ao)*(.35+base)*vec3(1.05,.92,.80);
    }
    vec3 through=vec3(.52,.072,.040)*soft+vec3(.62,.030,.022)*s.raw;
    shaded+=mix(1.,.35,hide)*through*thin*(.045+.62*vis*max(0.,.35-dot(n,L)))*(.6+base*1.6);
    // Wet skin: a clear coat over all of it, broken where the wet is broken.
    vec3 hv=normalize(key+V);
    float coat=film*(.35+.95*smoothstep(.34,.62,cloud.a*.6+mott.g*.4))*ao/(1.+kernel*14.);
    if (hide>0.) {
        float wetter=hide*fleck*damp*ao*smoothstep(-.1,.3,dot(n0,key));
        shaded+=wetter*(vec3(.88,.80,.86)*.80*pow(max(0.,dot(beads,hv)),170.)+vec3(.50,.42,.44)*.16*pow(max(0.,dot(beads,hv)),18.));
    }
    // The film lies smoother than what is under it, and widens its shine
    // where the relief is finer than the eye can hold.
    vec3 slick=normalize(mix(n,n0,.42));
    float nh=max(0.,dot(slick,hv)),kl=smoothstep(0.,.25,dot(slick,key)),widen=2.5*kernel;
    float tight=2./(2./212.+widen),broadly=2./(2./40.+widen);
    shaded+=vec3(.80,.86,1.)*coat*kl*(.62*tight/212.*pow(nh,tight)+.17*broadly/40.*pow(nh,broadly))*(1.+6.*min(kernel,.1));
    shaded+=rim*shine*mix(vec3(.34,.30,.36),vec3(.33,.5,.46),garden)*ao*2.;
    // Wet highlights keep to the crowns of the folds.
    vec3 r=reflect(-V,slick);
    float band=exp(-abs(r.y-.44)*41.)*(.42+.54*abs(r.z));
    float glint=pow(max(0.,dot(r,normalize(vec3(.53,.78,.43)))),67.);
    float kicker=pow(max(0.,dot(r,normalize(vec3(-.76,.45,.29)))),87.);
    float spec=film*(.16+.80*rim)*ao/(1.+kernel*9.);
    shaded+=vec3(.66,.80,1.)*spec*(.62*band+1.35*glint+.05*max(0.,r.y));
    shaded+=vec3(1.,.73,.56)*spec*kicker*1.2;
    // Most of the lamps by a burning heart are its own fire, on what is round it.
    float own=fire>0.?.22:1.;
    for (uint reach=uint(a.state.z);reach!=0u;reach&=reach-1u) {
        int i=findLSB(reach);
        vec4 src=lights[i*2],tint=lights[i*2+1];
        vec3 to=src.xyz-P;
        float r2=dot(to,to),falloff=1.-r2/(src.w*src.w);
        if (falloff<=0. || tint.w*falloff*falloff<.012*(1.+.19*r2)) continue;
        vec3 point=to*inversesqrt(max(.0001,r2));
        shaded+=own*tint.rgb*tint.rgb*tint.w*falloff*falloff/(1.+.19*r2)*mix(1.,ao,.6)*lit(point,n,V,base,shine,power,wrap);
    }
    // From across the apron the splits are a few pixels wide; they carry.
    shaded+=heat*(1.+.12*dist);
    if (ghost) discard;
    color=vec4(only>0.?haze:mix(air(shaded,-V,dist*(hide>0.?.42:1.)),haze,blur),1.);
}
