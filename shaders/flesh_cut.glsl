// A shot takes a bite out of the same field. Bone gives way last, so it is
// left standing in the hole; ribs snap back to the edge.
float crater(vec3 p,Gash g) {
    vec3 v=p-g.p.xyz; float r=g.p.w,far=length(v);
    if (far>2.2*r) return far-1.3*r;
    vec3 l=vec3(dot(v,cross(g.up.xyz,g.n.xyz)),dot(v,g.up.xyz),dot(v,g.n.xyz)+.10*r);
    float a=atan(l.y,l.x),s=g.up.w;
    float rag=.12*sin(3.*a+s)+.09*sin(7.*a+2.3*s)+.05*sin(13.*a+5.1*s);
    float rough=textureLod(field,(v/r*.9+s)*.11,0.).r-.5;
    return (length(l/vec3(1.10,.84,.74))/(1.+rag)-r*(1.+.55*rough))*.66;
}
// What can be met between `p` and the end of `way`. A patch may have a hundred
// neighbours, and every step into a wound would ask them all; these are the
// ones no further off than `berth`, and grooves than `furrow` besides, for a
// groove reaches the deeper the deeper one looks. What lies beyond could not
// have changed a field that comes out below `berth` and above -`furrow`.
const float LONGEST_LOOK=30.;
float apart(vec3 p,vec3 d,vec3 q,vec3 e) {
    vec3 r=p-q;
    float a=max(1e-12,dot(d,d)),b=dot(d,e),c=dot(d,r),k=dot(e,e),f=dot(e,r),n=a*k-b*b;
    float s=n>1e-9*a*k?clamp((b*f-c*k)/n,0.,1.):0.,t=k>0.?(b*s+f)/k:0.;
    // Past either end, or a round thing, which is all one point.
    if (t<0. || t>1. || k<1e-9) { t=clamp(t,0.,1.); s=clamp((b*t-c)/a,0.,1.); }
    return distance(p+d*s,q+e*t);
}
uint firm(uint id) {
    int kind=int(strands[id].more.x);
    return kind!=GROOVE && (kind==BONE || strands[id].more.z>0.)?FIRM:0u;
}
uvec2 muster(vec3 p,vec3 way,uvec2 k,float berth,float furrow) {
    uint n=0u;
    for (uint i=0u;i<k.y;i++) {
        uint id=near(k.x+i); Reach r=reaches[id];
        if (apart(p,way,r.a.xyz,r.v.xyz)>(r.a.w<0.?furrow-r.a.w:r.a.w)+berth) continue;
        if (n==uint(CROWD)) return k;
        crowd[n++]=id|firm(id);
    }
    return uvec2(MINE,n);
}
// The same for one point, which is quicker told.
uvec2 gathered(vec3 p,uvec2 k,float berth,float furrow) {
    uint n=0u;
    for (uint i=0u;i<k.y;i++) {
        uint id=near(k.x+i); Reach r=reaches[id];
        vec3 v=p-r.a.xyz;
        v-=r.v.xyz*clamp(dot(v,r.v.xyz)*r.v.w,0.,1.);
        float far=(r.a.w<0.?furrow-r.a.w:r.a.w)+berth;
        if (dot(v,v)>far*far) continue;
        if (n==uint(CROWD)) return k;
        crowd[n++]=id|firm(id);
    }
    return uvec2(MINE,n);
}
// The bone at one point whose hole is known, as `flayed` has it, and how near
// any bone at all is, cut away or not.
float bared(vec3 p,uint first,uint count,float hole,float r,out float close) {
    float bone=1e3; close=.05;
    for (uint i=0u;i<count;i++) {
        uint id;
        if ((first&MINE)!=0u) { id=crowd[i]; if ((id&FIRM)==0u) continue; id&=0xffffu; } else id=near(first+i);
        if (beyond(id,p,min(bone,.05))) continue;
        int kind=int(strands[id].more.x);
        float core=strands[id].more.z;
        if (kind==GROOVE || (kind!=BONE && core<=0.)) continue;
        Lean f=leans[id];
        if (kind!=BONE) { if (f.a.w==0.) { f.b/=core; f.c/=core; f.d/=core; } else { f.a.w*=core; f.b.w*=core; } }
        float own=solid(f,p);
        bone=min(bone,max(own,-hole-(kind==BONE?.22:.62)*r)); close=min(close,own);
    }
    close=min(close,bone);
    return bone;
}
// Skin, bone and hole at one point.
float flayed(vec3 p,uint first,uint count,ivec4 span,out float bone,out float hole) {
    float d=body(p,first,count);
    bone=1e3; hole=1e3; float r=1.;
    for (int i=0;i<span.w;i++) { Gash g=gashes[span.z+i]; float c=crater(p,g); if (c<hole) { hole=c; r=g.p.w; } }
    if (hole>r) return d;
    for (uint i=0u;i<count;i++) {
        uint id=near(first+i);
        if (beyond(id,p,min(bone,.05))) continue;
        int kind=int(strands[id].more.x);
        float core=strands[id].more.z;
        Lean f=leans[id];
        if (kind==BONE) bone=min(bone,max(solid(f,p),-hole-.22*r));
        else if (core>0. && kind!=GROOVE) {
            if (f.a.w==0.) { f.b/=core; f.c/=core; f.d/=core; } else { f.a.w*=core; f.b.w*=core; }
            bone=min(bone,max(solid(f,p),-hole-.62*r));
        }
    }
    return min(max(d,-hole),max(bone,d));
}
// What was shot away at one point: the deepest hole, the nearest bone standing in
// it, and which way that bone faces where the shot has not cut it as well.
struct Shot { float hole,bone; int deepest; bool sawn; vec3 way; };
vec3 slope(Lean f,vec3 p) {
    vec3 v=p-f.a.xyz;
    if (f.a.w==0.) return dot(v,f.b.xyz)*f.b.xyz+dot(v,f.c.xyz)*f.c.xyz+dot(v,f.d.xyz)*f.d.xyz;
    float u=axis(f,v);
    return v-u*(f.b.xyz+u*f.c.xyz);
}
Shot carved(vec3 p,uint first,uint count,ivec4 span) {
    Shot s=Shot(1e3,1e3,span.z,false,vec3(0));
    for (int i=0;i<span.w;i++) { float c=crater(p,gashes[span.z+i]); if (c<s.hole) { s.hole=c; s.deepest=span.z+i; } }
    float r=gashes[s.deepest].p.w;
    if (s.hole>r) return s;
    for (uint i=0u;i<count;i++) {
        uint id=near(first+i);
        if (beyond(id,p,min(s.bone,.05))) continue;
        int kind=int(strands[id].more.x);
        float core=strands[id].more.z,left;
        Lean f=leans[id];
        if (kind==BONE) left=-s.hole-.22*r;
        else if (core>0. && kind!=GROOVE) {
            if (f.a.w==0.) { f.b/=core; f.c/=core; f.d/=core; } else { f.a.w*=core; f.b.w*=core; }
            left=-s.hole-.62*r;
        } else continue;
        float own=solid(f,p),b=max(own,left);
        if (b<s.bone) { s.bone=b; s.sawn=left>own; if (!s.sawn) s.way=slope(f,p); }
    }
    return s;
}
// Which way out is, there. `skin` is the way out of the body itself, `d` deep in
// it. Only one of the three is met at any place, so only that one is asked: the
// wall of the hole by feeling round it, a bone by its own shape.
vec3 scooped(vec3 p,vec3 skin,Shot s,float d,float e) {
    Gash g=gashes[s.deepest];
    if (s.hole>g.p.w) return skin;
    // As in `flayed`: the nearer of the wall and the bone.
    if (max(s.bone,d)<max(d,-s.hole)) { if (s.bone<=d) return skin; if (!s.sawn) return normalize(s.way); }
    else if (-s.hole<=d) return skin;
    const vec2 k=vec2(1,-1);
    return -normalize(k.xyy*crater(p+k.xyy*e,g)+k.yyx*crater(p+k.yyx*e,g)+k.yxy*crater(p+k.yxy*e,g)+k.xxx*crater(p+k.xxx*e,g));
}
// On from the skin into whatever has been shot out of it. Where there is no
// opening at this very place the skin itself is the answer.
bool opened(vec3 X,float px,ivec4 span) {
    float hole=1e3;
    for (int i=0;i<span.w;i++) hole=min(hole,crater(X,gashes[span.z+i]));
    return hole<=px;
}
// `few`: whatever the eye's ray does not touch, blend and all, can never be met
// on it, however near it lies. So the neighbours are asked once, along all of
// the ray that is left, and most rays find only a few of them; one that finds
// none looks out into the open. Bone is felt for .05 ahead.
const float BERTH=.06;
// No field here changes faster than this, for each step along a ray.
const float FASTEST=2.;
// The wall of a hole is rougher than any skin, and may.
const float STEEPEST=8.;
bool sink(inout vec3 X,vec3 ray,float px,float unit,uvec2 few,ivec4 span) {
    float off,hole,last=-1.,gone=0.,per=length(ray);
    if (few.y==0u) return false;
    // Past the last of them, and past the berth they were asked with, is nothing.
    for (uint i=0u;i<few.y;i++) {
        Reach q=reaches[near(few.x+i)];
        if (q.a.w<0.) continue;
        vec3 v=q.a.xyz-X;
        last=max(last,(max(dot(v,ray),dot(v+q.v.xyz,ray))/per+q.a.w+BERTH)/per);
    }
    // No longer steps than the field allows, and no letting off early: the first
    // leaps over the thin edges a shot leaves, the second flattens the wound.
    // What `flayed` would say, for less. Above the wall of the hole only the skin
    // counts, below it only bone. And most steps end on the bare wall, far below
    // the skin and with no bone by: `most` is the highest the skin's own field
    // can have come to since it was last asked, `least` the nearest any bone can.
    // While the wall lies between the two nobody need be asked.
    float most=1e3,least=-1e3;
    // Holes that the ray passes by are no part of this.
    uint holes=0u;
    for (int j=0;j<min(span.w,32);j++) { vec4 g=gashes[span.z+j].p; if (apart(X,ray*LONGEST_LOOK,g.xyz,vec3(0))<=2.2*g.w) holes|=1u<<j; }
    for (int i=0;;i++) {
        float r=1.,d=most;
        bool asked=false;
        hole=1e3;
        for (uint m=holes;m!=0u;m&=m-1u) { Gash g=gashes[span.z+findLSB(m)]; float c=crater(X,g); if (c<hole) { hole=c; r=g.p.w; } }
        if (hole>r || most>-hole) { d=most=body(X,few.x,few.y); asked=true; }
        if (hole>r || d>=-hole) off=d;
        else {
            off=-hole;
            if (least<off) {
                float bone=bared(X,few.x,few.y,hole,r,least);
                if (bone<off) {
                    if (!asked && most>bone) d=most=body(X,few.x,few.y);
                    off=max(bone,d);
                }
            }
        }
        if (i==34 || abs(off)<=px || off>LONGEST_LOOK) break;
        float step=max(off,px*.5);
        X+=ray*step; gone+=step; if (gone>last) return false; most+=FASTEST*step; least-=FASTEST*step;
        // A leap that ended inside creeps on by half pixels, mostly ever deeper
        // and to the last step. As many as cannot yet lead out again are taken
        // unasked, one by one, and end at the same place but for a pixel here and
        // there where the wall is steeper still.
        if (off<-px) for (int n=min(int((-off-px)/(STEEPEST*step)),34-i)-1;n>0;n--) {
            X+=ray*step; gone+=step; most+=FASTEST*step; least-=FASTEST*step; i++;
        }
    }
    return off<=max(.012*unit,px*3.);
}
// Triangles are chords. Slide along the eye's own ray to the real surface,
// and let go where a chord bridges a hollow and there is nothing behind, or
// where a shot went clean through.
bool settle(inout vec3 X,vec3 ray,float px,float slack,float unit,uvec2 k,ivec4 span,out float bone,out float hole) {
    float off=body(X,k.x,k.y);
    bone=hole=1e3;
    // Secant steps: a grazing ray closes on the skin far slower than its gap.
    float move=off;
    for (int i=0;i<4 && abs(off)>slack;i++) {
        X+=ray*move;
        float now=body(X,k.x,k.y);
        move=now*clamp(move/(abs(off-now)<1e-6?1e-6:off-now),1.,4.);
        off=now;
    }
    if (off>max(.010*unit,px*3.)) return false;
    // Everyone takes a last step, or the skin would jump where some stop short.
    X+=ray*move;
    if (span.w==0) return true;
    off=flayed(X,k.x,k.y,span,bone,hole);
    for (int i=0;i<34 && abs(off)>px;i++) { X+=ray*max(off,px*.5); off=flayed(X,k.x,k.y,span,bone,hole); }
    return off<=max(.012*unit,px*3.);
}
