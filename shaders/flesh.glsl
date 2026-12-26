// The field under an animal's skin. Every tissue that can take a pellet is
// here once, in the pose it has this frame and in the pose it was painted in.
// The wrap (flesh.vert) and the surface (flesh.frag) evaluate the same field,
// so two patches lying over one another agree exactly and leave no seam.
struct Strand { vec4 a,b,c,ra,rb,rc,tone,more; };
struct Pelt { vec4 x,y,z,p,pale,bruise,deep,state; ivec4 span; };
struct Gash { vec4 p,n,up,run; };
struct Patch { uint pelt,strand,first,count; };
layout(std430,binding=2) readonly buffer Strands { Strand strands[]; };
layout(std430,binding=3) readonly buffer Pelts { Pelt pelts[]; };
#ifndef SEARCH
layout(std430,binding=4) readonly buffer Patches { Patch patches[]; };
layout(std430,binding=5) readonly buffer Nears { uint nears[]; };
#endif
#ifndef SEARCH
// flesh_cell.comp: a count, then that many strands packed two to a word.
// AIR marks a square that spans a hollow, where pixels may have to let go;
// SUNK one that is leaving the surface, which any closed skin outranks;
// NICKED one that a wound may reach.
const int CELL=16,LONGEST=30;
// GIVEN: a list that flesh_mend.comp made for the pixels round about, of all of
// the animal that is near enough to them, wounds and all.
const uint GIVEN=0x20000000u;
const uint WHOLE=0xffu,AIR=0x100u,SUNK=0x200u,NICKED=0x400u,TAIL=0x80000000u;
// On the page: this pixel was cut, and lies where the shot left it.
const uint TORN=0x10000u;
// And it went in below the skin. BEAST: it is part of the dam's own animal.
// Either costs the skin shader a good deal that nothing else needs (`SHOWS`).
const uint DEEP=0x20000u,BEAST=0x40000u;
// What is nearer the eye than this, in metres, is only a red blur: the eye is
// all but in it. It comes into focus by `CLEAR`.
const float CALM=.24,CLEAR=.44;
// NIGH: it is common flesh nearer than `CLEAR`. That costs the shader most of all.
const uint NIGH=0x80000u;
// The one copy of the skin shader that draws a block with all these marks in it.
uint sort(uint marks) { uint k=(marks/DEEP)&3u; return k<2u && (marks&NIGH)!=0u?k+4u:k; }
#ifdef CELLS
#ifndef KEEPS
layout(std430,binding=9) readonly buffer Cells { uint cells[]; };
#else
layout(std430,binding=9) buffer Cells { uint cells[]; };
#endif
#ifdef CROWD
// A list made up on the spot, for whoever is about to ask it many times over.
// See `muster` in flesh_cut.glsl.
const uint MINE=0x40000000u;
#ifndef KEEPS
uint crowd[CROWD];
#else
shared uint crowd[CROWD];
#endif
// Said along with the name: there is bone in it, or a core as firm.
const uint FIRM=0x10000u;
#endif
uint near(uint at) {
#ifdef CROWD
    if ((at&MINE)!=0u) return crowd[at^MINE]&0xffffu;
#endif
    if ((at&TAIL)==0u) return nears[at];
    at&=~(TAIL|GIVEN);
    return (cells[at>>1]>>((at&1u)<<4))&0xffffu;
}
#else
uint near(uint at) { return nears[at]; }
#endif
#endif
layout(std430,binding=6) readonly buffer Gashes { Gash gashes[]; };
// A capsule round each tissue, blend included: xyz and radius, then the way
// to its other end. Negative radius marks a groove. Most of a limb is nowhere
// near the point in hand, and this says so for the price of two fetches.
struct Reach { vec4 a,v; };
layout(std430,binding=7) readonly buffer Reaches { Reach reaches[]; };
bool beyond(uint id,vec3 p,float d) {
    Reach r=reaches[id];
    vec3 v=p-r.a.xyz;
    v-=r.v.xyz*clamp(dot(v,r.v.xyz)*r.v.w,0.,1.);
    float far=r.a.w<0.?-r.a.w-d:r.a.w+d;
    return far<0. || dot(v,v)>far*far;
}
// strand.tone.w: what the limb is packed with, seen only through a wound.
const int MUSCLE=0,LUNG=1,TENDON=2,MARROW=3,GLAND=4;
// strand.more: x kind, y belly, z bone core as a fraction of the girth, w folds.
const int SKIN=0,GROOVE=1,BONE=2,RAW=3,HORN=4;

vec3 turn(vec4 q,vec3 v) { return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
vec3 unturn(vec4 q,vec3 v) { return v+2.*cross(q.xyz,cross(q.xyz,v)-q.w*v); }
vec4 spin(vec3 v) { return vec4(v,sqrt(max(0.,1.-dot(v,v)))); }
vec3 along(vec3 a,vec3 b,vec3 c,float u) { return mix(mix(a,b,u),mix(b,c,u),u); }
float foot(Strand f,vec3 p) {
    vec3 ab=f.b.xyz-f.a.xyz,bc=f.c.xyz-f.b.xyz,chord=f.c.xyz-f.a.xyz,v=p-f.a.xyz;
    float u=clamp(dot(v,chord)/max(1e-9,dot(chord,chord)),0.,1.);
    // Straight ones are done; the rest converge in two steps.
    vec3 bow=ab-bc;
    if (dot(bow,bow)<1e-4*dot(chord,chord)) return u;
    for (int i=0;i<2;i++) {
        vec3 t=2.*mix(ab,bc,u);
        u=clamp(u+dot(p-along(f.a.xyz,f.b.xyz,f.c.xyz,u),t)/max(1e-9,dot(t,t)),0.,1.);
    }
    return u;
}
float girth(float r,float tip,float belly,float u) { return mix(r,tip,u)*(1.+belly*sin(3.141593*u)); }
// What `lean` in native/flesh.c made of each tissue for this frame. d.w: how
// far it melts, negative for a groove. a.w: girth, none for an ellipsoid (its
// frame over its radii is in b, c and d), negative for a straight limb.
struct Lean { vec4 a,b,c,d; };
layout(std430,binding=11) readonly buffer Leans { Lean leans[]; };
float axis(Lean f,vec3 v) {
    float u=clamp(dot(v,f.d.xyz),0.,1.);
    if (f.a.w>0.) for (int i=0;i<2;i++) {
        vec3 t=f.b.xyz+2.*u*f.c.xyz;
        u=clamp(u+dot(v-u*(f.b.xyz+u*f.c.xyz),t)/max(1e-9,dot(t,t)),0.,1.);
    }
    return u;
}
float thick(Lean f,float u) { return (abs(f.a.w)+f.b.w*u)*(1.+f.c.w*sin(3.141593*u)); }
float solid(Lean f,vec3 p) {
    vec3 v=p-f.a.xyz;
    if (f.a.w==0.) {
        vec3 k=vec3(dot(v,f.b.xyz),dot(v,f.c.xyz),dot(v,f.d.xyz));
        float k0=length(k);
        return k0*(k0-1.)/max(1e-6,length(k.x*f.b.xyz+k.y*f.c.xyz+k.z*f.d.xyz));
    }
    float u=axis(f,v);
    return length(v-u*(f.b.xyz+u*f.c.xyz))-thick(f,u);
}
// Polynomial blend, evaluated strictly in the order the animal was built.
float join(float d,float e,float melt) {
    float k=abs(melt);
    if (melt<0.) {
        float h=max(k-abs(d+e),0.)/k;
        return max(d,-e)+h*h*k*.25;
    }
    float h=max(k-abs(d-e),0.)/k;
    return min(d,e)-h*h*k*.25;
}
#ifndef SEARCH
float body(vec3 p,uint first,uint count) {
    float d=1e3;
    for (uint i=0u;i<count;i++) {
        uint id=near(first+i);
        if (beyond(id,p,d)) continue;
        d=join(d,solid(leans[id],p),leans[id].d.w);
    }
    return d;
}
#endif
