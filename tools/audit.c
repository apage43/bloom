// World audit, geometry half. Compares what is drawn (BLOOM_DUMP) with what
// the feet know (BLOOM_REPLAY=audit) and lists where they disagree. Normally
// run through tools/audit.sh map. By hand:
//   cc -O3 -march=native -ffast-math -fopenmp tools/audit.c -lm -o audit
//   audit DUMP CHART STATE VIEWS [CHECKS]     VIEWS: how many the dump holds
// One line each: kind x y z size count detail | state,x,y,z,yaw,pitch
// The part after the bar is a view for BLOOM_REPLAY=tour that shows the place;
// it is empty where no place a player can reach sees it.
// CHECKS picks from these; all of them if left out:
//   floating  scenery_floats: a group of touching parts that touches nothing
//             fixed. growth_hangs_free: the same for plants
//   flicker   faces_flicker, faces_share_plane: two faces in one plane, that
//             look different or alike
//   voids     sight lines that leave the world or meet the back of something
//   water     water_short_of_bank, fall_ends_in_air
//   inside    player_inside_solid: drawn parts through a body standing there
//   feet      floor_unseen, wall_unseen: collision with nothing drawn.
//             floor_over_feet, solid_no_wall: drawn, with no collision. Rough:
//             loose stones, plants and trim count too, so treat as leads
// Two questions about one place, in the place of CHECKS:
//   "pick STATE,X,Y,Z,YAW,PITCH U V"   which part a tour picture shows at U V
//                                      (0..1 from the top left)
//   "near X Y Z R"                     every part within R
#include "../native/counts.h"
#include "names.h"
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
typedef struct { float x,y,z; } V;
typedef struct { V a,b,c,p,rgb; float surface,taper; } Raw;
typedef struct { V p,n; float u,t; } Vertex;
typedef struct { Raw r; int mesh,mat,layer; V lo,hi; V *w; int piece,pieces; } Inst;
typedef struct { V c,ax[3]; float h[3]; int owner; } Box;
typedef struct { V lo,hi; int a,b; } Node;
typedef struct { V p; int free,blocked,trap,firm; float rise[8]; } Foot;
typedef struct { V p,x,z; float half,run,rise,depth; int mat,station,gate,vis,hip,moves; } Slab;
static V add(V a,V b){return (V){a.x+b.x,a.y+b.y,a.z+b.z};}
static V sub(V a,V b){return (V){a.x-b.x,a.y-b.y,a.z-b.z};}
static V mul(V a,float k){return (V){a.x*k,a.y*k,a.z*k};}
static float dot(V a,V b){return a.x*b.x+a.y*b.y+a.z*b.z;}
static V cross(V a,V b){return (V){a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x};}
#define fmaxf(a,b) ({float a_=(a),b_=(b);a_>b_?a_:b_;})
#define fminf(a,b) ({float a_=(a),b_=(b);a_<b_?a_:b_;})
static float len(V a){return sqrtf(dot(a,a));}
static V unit(V a){float l=len(a);return l>1e-9f?mul(a,1/l):(V){1,0,0};}
static V vmin(V a,V b){return (V){fminf(a.x,b.x),fminf(a.y,b.y),fminf(a.z,b.z)};}
static V vmax(V a,V b){return (V){fmaxf(a.x,b.x),fmaxf(a.y,b.y),fmaxf(a.z,b.z)};}
static float get(V a,int i){return i==0?a.x:i==1?a.y:a.z;}

static Vertex *mv[MESHES]; static uint16_t *mi[MESHES]; static int nv[MESHES],ni[MESHES];
static Inst *I; static int nI,cI; static Box *B; static int nB,cB;
static Foot *F; static int nF; static Slab *S; static int nS; static int state;

static void *slurp(const char *dir,const char *name,uint64_t head[2]) {
    char path[4096]; snprintf(path,sizeof path,"%s/%s",dir,name);
    FILE *f=fopen(path,"rb"); if(!f) return NULL;
    if(fread(head,8,2,f)!=2){fclose(f);return NULL;}
    char *d=malloc(head[0]+head[1]+1); size_t n=fread(d,1,head[0]+head[1],f); (void)n; fclose(f); return d;
}
// The volume that weathers rock and cut stone: materials.blood fills it from a
// hash, the sampler blends and repeats it.
static float grain(int x,int y,int z,int c) {
    uint32_t n=(((uint32_t)(z&63)*64+(y&63))*64+(x&63))*4+c; n=(n^(n>>16))*0x7feb352du; n=(n^(n>>15))*0x846ca68bu; n^=n>>16; return (n&255)/255.f;
}
static void field(V p,float out[4]) {
    p=sub(p,(V){.5f,.5f,.5f}); int x=(int)floorf(p.x),y=(int)floorf(p.y),z=(int)floorf(p.z); float u=p.x-x,v=p.y-y,w=p.z-z;
    for(int c=0;c<4;c++){ float s=0; for(int k=0;k<8;k++) s+=grain(x+(k&1),y+(k>>1&1),z+(k>>2),c)*((k&1)?u:1-u)*((k>>1&1)?v:1-v)*((k>>2)?w:1-w); out[c]=s; }
}
static float edge(float a){ float t=fminf(1,fmaxf(0,(fabsf(a)-.24f)/.26f)); return t*t*(3-2*t); }
// The same deformations as shaders/mesh.vert, without wind.
static V place(const Inst *it,V q) {
    const Raw *r=&it->r;
    if(it->mesh==BLUFF||it->mesh==TALL_BLUFF||it->mesh==CUT_BLOCK) {
        V at=add(r->p,add(add(mul(r->a,q.x),mul(r->b,q.y)),mul(r->c,q.z))); float a[4],b[4];
        if(it->mesh!=CUT_BLOCK) { at=(V){at.x*.12f,at.y*.065f,at.z*.12f}; field(at,a); field(add(mul(at,2.83f),(V){a[0],a[1],a[2]}),b);
            float cut=1+.41f*(a[0]-.5f)+.19f*(b[1]-.5f); q.x*=cut; q.z*=cut; q.y+=(.13f*(a[2]-.5f)+.085f*(b[3]-.5f))*(it->mesh==TALL_BLUFF?.52f:1); }
        else { at=(V){at.x*.44f,at.y*.92f,at.z*.44f}; field(at,a); for(int k=0;k<3;k++) a[k]-=.5f;
            field(add(mul(at,2.4f),mul((V){a[0],a[1],a[2]},.021f*64)),b); V e={edge(q.x),edge(q.y),edge(q.z)};
            V cut={.35f*a[0]+.16f*(b[0]-.5f)-.17f*e.z*e.y,(.35f*a[1]+.16f*(b[1]-.5f)-.17f*e.x*e.z)*.32f,.35f*a[2]+.16f*(b[2]-.5f)-.17f*e.y*e.x};
            q.x+=(q.x<0?-1:1)*e.x*cut.x/len(r->a); q.y+=(q.y<0?-1:1)*e.y*cut.y/len(r->b); q.z+=(q.z<0?-1:1)*e.z*cut.z/len(r->c); }
    }
    if(it->mesh==BOX||it->mesh==WEDGE) { // unit box whose corners say where the bevel starts
        V s={len(r->a),len(r->b),len(r->c)}; float e=fminf(.065f,fminf(s.x,fminf(s.y,s.z))*.135f);
        q.x=(q.x<0?-1:1)*(.5f-(fabsf(q.x)<=.9f?e/s.x:0)); q.y=(q.y<0?-1:1)*(.5f-(fabsf(q.y)<=.9f?e/s.y:0)); q.z=(q.z<0?-1:1)*(.5f-(fabsf(q.z)<=.9f?e/s.z:0)); }
    switch(it->mesh) {
    case WEDGE: q.x*=.6f-.8f*q.y; break;
    case ROD: case DRUM: { float k=1+(r->taper-1)*q.y; q.x*=k; q.z*=k; break; }
    case RIBBON: { q=mul(q,.5f); float s=(r->c.z<0?-1:1)*(1+(r->taper-1)*(q.z+.5f));
        V o=add(add(mul(r->a,s*q.x),mul((V){0,r->b.y,0},q.y)),mul(r->c,q.z)); return add(r->p,o); }
    case SWEEP: case ARCH: { float t=q.y; V bn=unit(r->c),d=mul(add(mul(r->a,1-t),mul(r->b,t)),2); V ac=cross(unit(d),bn);
        float size=len(r->c)*(1+t*(r->taper-1));
        V o=mul(add(mul(r->a,2-t),mul(r->b,t)),t);
        return add(r->p,add(o,add(mul(bn,q.x*size),mul(ac,q.z*size)))); }
    case PATCH: { V du=add(r->a,mul(r->c,q.y)),dv=add(r->b,mul(r->c,q.x)),n=unit(cross(du,dv));
        return add(r->p,add(add(mul(r->a,q.x),mul(r->b,q.y)),add(mul(r->c,q.x*q.y),mul(n,q.z*r->taper)))); }
    }
    return add(r->p,add(add(mul(r->a,q.x),mul(r->b,q.y)),mul(r->c,q.z)));
}
static void push_box(Box b){ if(nB==cB){cB=cB?cB*2:4096;B=realloc(B,cB*sizeof *B);} B[nB++]=b; }
static void fit(int owner,V c,V x,V y,V z,const V *pts,int n) {
    Box b={.owner=owner}; b.ax[0]=unit(x);
    y=sub(y,mul(b.ax[0],dot(y,b.ax[0]))); b.ax[1]=unit(y); b.ax[2]=unit(cross(b.ax[0],b.ax[1])); (void)z;
    float lo[3]={1e9,1e9,1e9},hi[3]={-1e9,-1e9,-1e9};
    for(int i=0;i<n;i++) for(int k=0;k<3;k++){float d=dot(sub(pts[i],c),b.ax[k]); lo[k]=fminf(lo[k],d); hi[k]=fmaxf(hi[k],d);}
    b.c=c; for(int k=0;k<3;k++){b.c=add(b.c,mul(b.ax[k],(lo[k]+hi[k])*.5f)); b.h[k]=(hi[k]-lo[k])*.5f;}
    push_box(b);
}
static int soft(int mat){return mat==THIN_POUR||mat==WATER_MIST||mat==FALLING_WATER||mat==FALLING_BLOOD||mat==FALLING_SLAG||mat==FLYING_BLOOD||mat==POOLED_BLOOD||mat==SALT_CRUST;}
static int leafy(const Inst *a){return a->mat==FOLIAGE||a->mat==PETAL||a->mat==GRASS_BLADE||a->mesh==LEAF||a->mesh==TUFT||a->mesh==SPRIG||a->mesh==SWARD||a->mesh==FINE_LEAF||a->mesh==FROND;}
static void add_items(const Raw *r,int n,int mesh,int layer) {
    for(int i=0;i<n;i++) {
        if(nI==cI){cI=cI?cI*2:65536;I=realloc(I,cI*sizeof *I);}
        Inst *t=&I[nI]; memset(t,0,sizeof *t);
        t->r=r[i]; t->mesh=mesh; t->layer=layer; t->mat=(int)r[i].surface&63;
        if(mesh==SCOOP||mesh==MIST) continue;
        t->w=malloc(nv[mesh]*sizeof(V)); t->lo=(V){1e9,1e9,1e9}; t->hi=(V){-1e9,-1e9,-1e9};
        for(int k=0;k<nv[mesh];k++){t->w[k]=place(t,mv[mesh][k].p); t->lo=vmin(t->lo,t->w[k]); t->hi=vmax(t->hi,t->w[k]);}
        t->piece=nB;
        if(mesh==SWEEP||mesh==ARCH) for(int s=0;s<5;s++) {
            V p[18]; int m=0;
            for(int e=0;e<2;e++) for(int a=0;a<8;a++) p[m++]=place(t,(V){cosf(a*.785f),(s+e)*.2f,sinf(a*.785f)});
            V c=place(t,(V){0,s*.2f+.1f,0}),d=sub(place(t,(V){0,s*.2f+.2f,0}),place(t,(V){0,s*.2f,0}));
            fit(nI,c,d,r[i].c,d,p,m);
        } else if(mesh==PATCH) for(int s=0;s<16;s++) {
            V p[4]; for(int e=0;e<4;e++) p[e]=place(t,(V){((s&3)+(e&1))*.25f,((s>>2)+(e>>1))*.25f,0});
            fit(nI,p[0],sub(p[1],p[0]),sub(p[2],p[0]),p[0],p,4);
        } else fit(nI,r[i].p,mesh==RIBBON?r[i].c:r[i].a,mesh==RIBBON?(V){0,1,0}:r[i].b,r[i].c,t->w,nv[mesh]);
        t->pieces=nB-t->piece; nI++;
    }
}
// ---- bounding tree over instances
static Node *T; static int nT; static int *ord; static int axis_;
static int cmp(const void *a,const void *b){const Inst *p=&I[*(int*)a],*q=&I[*(int*)b];float d=get(p->lo,axis_)+get(p->hi,axis_)-get(q->lo,axis_)-get(q->hi,axis_);return d<0?-1:d>0;}
static int build(int a,int b) {
    int id=nT++; V lo={1e9,1e9,1e9},hi={-1e9,-1e9,-1e9};
    for(int i=a;i<b;i++){lo=vmin(lo,I[ord[i]].lo);hi=vmax(hi,I[ord[i]].hi);}
    T[id].lo=lo;T[id].hi=hi;
    if(b-a<=4){T[id].a=-a-1;T[id].b=b;return id;}
    V d=sub(hi,lo); axis_=d.x>d.y&&d.x>d.z?0:d.y>d.z?1:2; int m=(a+b)/2;
    qsort(ord+a,b-a,sizeof(int),cmp);
    int l=build(a,m),r=build(m,b); T[id].a=l;T[id].b=r; return id;
}
static int slabhit(V lo,V hi,V o,V inv,float t) {
    float a=(lo.x-o.x)*inv.x,b=(hi.x-o.x)*inv.x,n=fminf(a,b),f=fmaxf(a,b);
    a=(lo.y-o.y)*inv.y;b=(hi.y-o.y)*inv.y;n=fmaxf(n,fminf(a,b));f=fminf(f,fmaxf(a,b));
    a=(lo.z-o.z)*inv.z;b=(hi.z-o.z)*inv.z;n=fmaxf(n,fminf(a,b));f=fminf(f,fmaxf(a,b));
    return f>=fmaxf(n,0)&&n<t;
}
// Distance to an oriented box, or a miss. From inside, the far side counts.
static float boxhit(const Box *b,V o,V d) {
    V r=sub(b->c,o); float n=-1e9f,f=1e9f;
    for(int k=0;k<3;k++){ float e=dot(b->ax[k],r),g=dot(b->ax[k],d),h=b->h[k]+1e-5f; if(fabsf(g)<1e-9f){ if(fabsf(e)>h) return 1e9f; continue; }
        float x=(e-h)/g,y=(e+h)/g; n=fmaxf(n,fminf(x,y)); f=fminf(f,fmaxf(x,y)); }
    return f<fmaxf(n,0)?1e9f:n>1e-4f?n:f;
}
// mode 0: solids only. mode 1: anything the eye would call a surface.
static float ray(V o,V d,float t,int *who,int mode) {
    V inv={1/(fabsf(d.x)<1e-9f?1e-9f:d.x),1/(fabsf(d.y)<1e-9f?1e-9f:d.y),1/(fabsf(d.z)<1e-9f?1e-9f:d.z)};
    int st[128],n=0; st[n++]=0; if(who)*who=-1;
    while(n){ Node *k=&T[st[--n]]; if(!slabhit(k->lo,k->hi,o,inv,t)) continue;
        if(k->a>=0){V m=add(T[k->a].lo,T[k->a].hi),w=add(T[k->b].lo,T[k->b].hi);int first=dot(sub(m,w),d)<0;st[n++]=first?k->b:k->a;st[n++]=first?k->a:k->b;continue;}
        for(int j=-k->a-1;j<k->b;j++){ Inst *a=&I[ord[j]];
            if(leafy(a)||(soft(a->mat)&&(!mode||a->mat==WATER_MIST))||a->mat==GLOWING&&!mode) continue;
            if(!slabhit(a->lo,a->hi,o,inv,t)) continue;
            if(a->mesh==BOX){ float r=boxhit(&B[a->piece],o,d); if(r<t){t=r;if(who)*who=ord[j];} continue; }
            int near=0; for(int q=0;q<a->pieces&&!near;q++) near=boxhit(&B[a->piece+q],o,d)<1e8f; if(!near) continue;
            uint16_t *x=mi[a->mesh];
            for(int q=0;q+2<ni[a->mesh];q+=3){ V p0=a->w[x[q]],e1=sub(a->w[x[q+1]],p0),e2=sub(a->w[x[q+2]],p0),h=cross(d,e2);
                float det=dot(e1,h); if(fabsf(det)<1e-12f) continue; float f=1/det; V s=sub(o,p0); float u=f*dot(s,h); if(u<0||u>1) continue;
                V c=cross(s,e1); float v=f*dot(d,c); if(v<0||u+v>1) continue; float r=f*dot(e2,c);
                if(r>1e-4f&&r<t){t=r;if(who)*who=ord[j];} }
        } }
    return t;
}
static int query(V lo,V hi,int *out,int cap) {
    int st[128],n=0,m=0; st[n++]=0;
    while(n){ Node *k=&T[st[--n]];
        if(k->lo.x>hi.x||k->hi.x<lo.x||k->lo.y>hi.y||k->hi.y<lo.y||k->lo.z>hi.z||k->hi.z<lo.z) continue;
        if(k->a>=0){st[n++]=k->a;st[n++]=k->b;continue;}
        for(int j=-k->a-1;j<k->b;j++){Inst *a=&I[ord[j]];
            if(a->lo.x>hi.x||a->hi.x<lo.x||a->lo.y>hi.y||a->hi.y<lo.y||a->lo.z>hi.z||a->hi.z<lo.z) continue; if(m<cap) out[m++]=ord[j];} }
    return m;
}
static int touch(const Box *a,const Box *b,float tol) {
    V d=sub(b->c,a->c); V ax[15]; int n=0;
    for(int i=0;i<3;i++){ax[n++]=a->ax[i];ax[n++]=b->ax[i];}
    for(int i=0;i<3;i++)for(int j=0;j<3;j++){V c=cross(a->ax[i],b->ax[j]);if(dot(c,c)>1e-4f)ax[n++]=unit(c);}
    for(int i=0;i<n;i++){float r=tol; for(int k=0;k<3;k++) r+=a->h[k]*fabsf(dot(a->ax[k],ax[i]))+b->h[k]*fabsf(dot(b->ax[k],ax[i])); if(fabsf(dot(d,ax[i]))>r) return 0;}
    return 1;
}
// ---- where a player could stand to see a place
static int *cell[128*128],ncell[128*128];
static int slot(V p){int x=(int)((p.x+512)/8),z=(int)((p.z+900)/8);x=x<0?0:x>127?127:x;z=z<0?0:z>127?127:z;return z*128+x;}
static int seen(V p,V n,float near,float far,Foot *from) {
    // The nearest places to a comfortable distance first, forty looks at most.
    enum { KEEP=40 }; float sc[KEEP]; int id[KEEP],m=0; int R=(int)(far/8)+1,s=slot(p);
    for(int j=-R;j<=R;j++)for(int i=-R;i<=R;i++){int x=s%128+i,z=s/128+j;if(x<0||z<0||x>127||z>127)continue;int c=z*128+x;
        int step=ncell[c]>10?ncell[c]/10:1;
        for(int k=0;k<ncell[c];k+=step){Foot *f=&F[cell[c][k]]; if(f->trap) continue; V e=f->p;e.y+=1.65f;V d=sub(e,p);float l=len(d);
            if(l<near||l>far) continue; if(dot(n,n)>0&&dot(d,n)<.12f*l) continue; float w=fabsf(l-near*1.9f);
            if(m==KEEP&&w>=sc[m-1]) continue; int at=m<KEEP?m++:m-1; while(at>0&&sc[at-1]>w){sc[at]=sc[at-1];id[at]=id[at-1];at--;} sc[at]=w;id[at]=cell[c][k];}}
    for(int i=0;i<m;i++){ V e=F[id[i]].p;e.y+=1.65f;V o=add(p,mul(n,.03f)),d=sub(e,o);float l=len(d);
        if(ray(o,mul(d,1/l),l-.05f,NULL,1)<l-.06f) continue; if(from)*from=F[id[i]]; return 1; }
    return 0;
}
typedef struct { char kind[24]; V p; float size; int count; char say[160]; V n; float near; int shown; Foot eye; } Find;
static Find *Q; static int nQ,cQ;
static int *head,*chain; enum { HEADS=1<<18 };
static void note(const char *kind,V p,float size,V n,float near,float merge,const char *say) {
    // One entry per kind and per cube of `merge` metres.
    uint32_t h=2166136261u; for(const char *c=kind;*c;c++) h=(h^*c)*16777619u;
    int g[3]={(int)floorf(p.x/merge),(int)floorf(p.y/merge),(int)floorf(p.z/merge)}; for(int k=0;k<3;k++) h=(h^(uint32_t)g[k])*16777619u; h^=h>>15; h&=HEADS-1;
    #pragma omp critical
    { if(!head) head=calloc(HEADS,sizeof(int));
      int k=head[h]-1; for(;k>=0;k=chain[k]-1) if(!strcmp(Q[k].kind,kind)&&(int)floorf(Q[k].p.x/merge)==g[0]&&(int)floorf(Q[k].p.y/merge)==g[1]&&(int)floorf(Q[k].p.z/merge)==g[2]) break;
      if(k<0){ if(nQ==cQ){cQ=cQ?cQ*2:1024;Q=realloc(Q,cQ*sizeof *Q);chain=realloc(chain,cQ*sizeof(int));} k=nQ; memset(&Q[k],0,sizeof *Q); strncpy(Q[k].kind,kind,23); Q[k].p=p;Q[k].size=size;Q[k].n=n;Q[k].near=near;strncpy(Q[k].say,say,159);chain[k]=head[h];head[h]=++nQ; }
      else if(size>Q[k].size){Q[k].size=size;Q[k].p=p;Q[k].n=n;strncpy(Q[k].say,say,159);} Q[k].count++; }
}
static char *about(int w,char *s){ if(w<0){strcpy(s,"nothing");return s;} Inst *a=&I[w]; V d=sub(a->hi,a->lo);
    snprintf(s,120,"layer%d mesh%d mat%d #%02x%02x%02x %.2fx%.2fx%.2f",a->layer,a->mesh,a->mat,(int)(a->r.rgb.x*255+.5f),(int)(a->r.rgb.y*255+.5f),(int)(a->r.rgb.z*255+.5f),d.x,d.y,d.z); return s; }

// The slab of the collision world a place belongs to, for the report.
static int under(V p) {
    int best=-1; float miss=.5f;
    for(int i=0;i<nS;i++){ Slab *s=&S[i]; if(s->gate) continue; V d=sub(p,s->p); float f=dot(d,s->z),u=dot(d,s->x);
        if(fabsf(f)>s->run+.35f||fabsf(u)>s->half+.35f) continue; float y=s->p.y+s->rise*fmaxf(-s->run,fminf(s->run,f)); if(fabsf(y-p.y)<miss){miss=fabsf(y-p.y);best=i;} }
    return best;
}
static void feet(void) {
    // Floor with nothing under it, walls nobody can see, and solids without a wall.
    #pragma omp parallel for schedule(dynamic,512)
    for(int i=0;i<nF;i++){ Foot *f=&F[i]; char s[160],t[160]; V down={0,-1,0};
        if(f->trap||((int)floorf(f->p.x)+(int)floorf(f->p.z))&1) continue;
        if(f->p.y>.25f&&f->firm){ int bad=0,w=-1; float gap=0; for(int k=0;k<5;k++){ V o=f->p; o.y+=.55f; if(k){o.x+=(k&1?.22f:-.22f);o.z+=(k&2?.22f:-.22f);}
                float d=ray(o,down,6,NULL,1)-.55f; if(d>.16f){bad++;gap=fmaxf(gap,d);} }
            if(bad>=4&&!((w=under(f->p))>=0&&S[w].station==-4)) { snprintf(s,160,"nearest surface %.2f m below",gap); note("floor_unseen",f->p,gap,(V){0,1,0},2.6f,3,s); }
            int up=0; float rise=0; w=-1; for(int k=0;k<5;k++){ V o=f->p; o.y+=.03f; if(k){o.x+=(k&1?.22f:-.22f);o.z+=(k&2?.22f:-.22f);}
                float d=ray(o,(V){0,1,0},.9f,&w,0); if(d<.45f&&d>.13f){up++;rise=fmaxf(rise,d);} }
            if(up>=4){ snprintf(s,160,"drawn floor %.2f m above the feet: %s",rise,about(w,t)); note("floor_over_feet",f->p,rise,(V){0,1,0},2.6f,3,s); } }
        for(int k=0;k<8;k++){ float a=.785398f*k; V d={-sinf(a),0,-cosf(a)}; int hit=0,who=-1,last=-1; float near=9;
            if(f->free>>k&1){ for(int h=0;h<4;h++){ V o=f->p;o.y+=.5f+.33f*h; V g=unit((V){d.x,f->rise[k],d.z}); float r=ray(o,g,1,&who,0); if(r<1){hit++;last=who;near=fminf(near,r);} }
                if(hit>=3){ V q=add(f->p,mul(d,near)); q.y+=1; note("solid_no_wall",q,hit,mul(d,-1),2.6f,2.2f,about(last,s)); } }
            if(f->blocked>>k&1){ float R=1.75f+(f->p.y<.2f?1:0); for(int h=0;h<17&&!hit;h++){ V o=f->p;o.y+=.09f+.1f*h; if(ray(o,d,R,NULL,1)<R) hit++; }
                if(!hit){ int more=0; for(int e=0;e<4;e++){V o=f->p;o.y+=.6f+.6f*(e>>1);V u=d;float b=a+(e&1?.3f:-.3f);u=(V){-sinf(b),0,-cosf(b)};if(ray(o,u,R+.2f,NULL,1)<R+.2f)more++;}
                    if(!more){V q=add(f->p,mul(d,.7f));q.y+=1;note("wall_unseen",q,1,(V){0,0,0},2.6f,4,"");} } } }
    }
}
static int *up; static int root(int a){while(up[a]!=a){up[a]=up[up[a]];a=up[a];}return a;}
static void floating(void) {
    up=malloc((nI+1)*sizeof(int)); for(int i=0;i<=nI;i++) up[i]=i;
    #pragma omp parallel
    { int *out=malloc(65536*sizeof(int));
      #pragma omp for schedule(dynamic,256)
      for(int i=0;i<nI;i++){ Inst *a=&I[i]; if(a->mat==WATER_MIST) continue;
        if(a->lo.y<.14f){
            #pragma omp critical(join)
            up[root(i)]=root(nI);
        }
        V g={.03f,.03f,.03f}; int n=query(sub(a->lo,g),add(a->hi,g),out,65536);
        for(int k=0;k<n;k++){ int j=out[k]; if(j<=i||I[j].mat==WATER_MIST) continue; int ok=0;
            for(int x=0;x<a->pieces&&!ok;x++)for(int y=0;y<I[j].pieces&&!ok;y++) ok=touch(&B[a->piece+x],&B[I[j].piece+y],.025f);
            if(ok){
                #pragma omp critical(join)
                { int p=root(i),q=root(j); if(q==root(nI)) up[p]=q; else up[q]=p; }
            } }
      } free(out); }
    int ground=root(nI); V *lo=malloc(nI*sizeof(V)),*hi=malloc(nI*sizeof(V)); int *c=calloc(nI,sizeof(int)),*hard=calloc(nI,sizeof(int)),*big=calloc(nI,sizeof(int));
    for(int i=0;i<nI;i++){lo[i]=(V){1e9,1e9,1e9};hi[i]=(V){-1e9,-1e9,-1e9};big[i]=-1;}
    for(int i=0;i<nI;i++){int r=root(i); if(r==ground||I[i].mat==WATER_MIST) continue; c[r]++; if(!soft(I[i].mat)&&I[i].mat!=5&&!(leafy(&I[i])&&I[i].layer==2)) hard[r]++; lo[r]=vmin(lo[r],I[i].lo);hi[r]=vmax(hi[r],I[i].hi);
        if(big[r]<0||len(sub(I[i].hi,I[i].lo))>len(sub(I[big[r]].hi,I[big[r]].lo))) big[r]=i;}
    for(int i=0;i<nI;i++) if(c[i]&&hard[i]){ V d=sub(hi[i],lo[i]); float size=len(d); if(size<.16f) continue; char s[160],t[160];
        // How far to the nearest thing it could have rested on or hung from.
        float gap=1; static const float tr[]={.05f,.08f,.12f,.2f,.35f,.6f}; int *out=malloc(65536*sizeof(int));
        for(int g=0;g<6&&gap==1;g++) for(int j=0;j<nI&&gap==1;j++){ if(root(j)!=i||soft(I[j].mat)) continue; V e={tr[g],tr[g],tr[g]}; int n=query(sub(I[j].lo,e),add(I[j].hi,e),out,65536);
            for(int k=0;k<n&&gap==1;k++){ int o=out[k]; if(root(o)==i||soft(I[o].mat)||I[o].mat==GLOWING) continue; for(int x=0;x<I[j].pieces;x++)for(int y=0;y<I[o].pieces;y++) if(touch(&B[I[j].piece+x],&B[I[o].piece+y],tr[g])) gap=tr[g]; } }
        if(lo[i].y-.14f<gap) gap=lo[i].y; free(out);
        V m=mul(add(lo[i],hi[i]),.5f); snprintf(s,160,"gap<%.2f, %d parts %.1fx%.1fx%.1f, %s",gap,c[i],d.x,d.y,d.z,about(big[i],t));
        note(leafy(&I[big[i]])?"growth_hangs_free":"scenery_floats",m,size,(V){0,0,0},fmaxf(2.4f,size*.8f),.5f,s); }
}
static void flicker(void) {
    #pragma omp parallel
    { int *out=malloc(65536*sizeof(int));
      #pragma omp for schedule(dynamic,256)
      for(int i=0;i<nI;i++){ Inst *a=&I[i]; if(a->mesh!=BOX||soft(a->mat)) continue; Box *A=&B[a->piece];
        V g={.004f,.004f,.004f}; int n=query(sub(a->lo,g),add(a->hi,g),out,65536);
        for(int k=0;k<n;k++){ int j=out[k]; Inst *b=&I[j]; if(j<=i||b->mesh!=BOX||soft(b->mat)) continue; Box *C=&B[b->piece];
            int same=a->mat==b->mat&&len(sub(a->r.rgb,b->r.rgb))<.02f;
            for(int x=0;x<6;x++)for(int y=0;y<6;y++){ V nx=mul(A->ax[x/2],x&1?-1:1),ny=mul(C->ax[y/2],y&1?-1:1); if(dot(nx,ny)<.99995f) continue;
                V pa=add(A->c,mul(nx,A->h[x/2])),pb=add(C->c,mul(ny,C->h[y/2])); if(fabsf(dot(sub(pb,pa),nx))>.00015f) continue;
                int u=(x/2+1)%3,v=(x/2+2)%3,p=(y/2+1)%3,q=(y/2+2)%3; float P[16][2]; int m=4;
                for(int e=0;e<4;e++){ V w=add(pb,add(mul(C->ax[p],(e==0||e==3?1:-1)*C->h[p]),mul(C->ax[q],(e<2?1:-1)*C->h[q]))); P[e][0]=dot(sub(w,pa),A->ax[u]);P[e][1]=dot(sub(w,pa),A->ax[v]); }
                for(int e=0;e<4&&m;e++){ float R[16][2]; int r=0; int ax=e/2; float sg=e&1?-1:1,lim=ax?A->h[v]:A->h[u];
                    for(int z=0;z<m;z++){ float *c=P[z],*d=P[(z+1)%m]; float dc=lim-sg*c[ax],dd=lim-sg*d[ax];
                        if(dc>=0){R[r][0]=c[0];R[r++][1]=c[1];} if((dc>=0)!=(dd>=0)&&r<15){float t=dc/(dc-dd);R[r][0]=c[0]+t*(d[0]-c[0]);R[r++][1]=c[1]+t*(d[1]-c[1]);} }
                    memcpy(P,R,sizeof R); m=r; }
                if(m<3) continue; float area=0,cx=0,cy=0; for(int z=0;z<m;z++){int w=(z+1)%m;area+=P[z][0]*P[w][1]-P[w][0]*P[z][1];cx+=P[z][0]/m;cy+=P[z][1]/m;} area=fabsf(area)*.5f;
                if(area<.02f) continue; float wide=sqrtf(area); (void)wide;
                V c=add(pa,add(mul(A->ax[u],cx),mul(A->ax[v],cy))); if(ray(add(c,mul(nx,.012f)),nx,.12f,NULL,1)<.12f) continue;
                if(c.y<.02f) continue; Foot eye; if(!seen(c,nx,1.2f,34,&eye)) continue;
                char s[160],t[160],w2[160]; snprintf(s,160,"%s / %s",about(i,t),about(j,w2)); note(same?"faces_share_plane":"faces_flicker",c,area,nx,fmaxf(1.6f,sqrtf(area)*.8f),.6f,s); }
        } } free(out); }
}
static void voids(void) {
    // Downward looks that never land on anything: a hole in the world.
    #pragma omp parallel for schedule(dynamic,64)
    for(int i=0;i<nF;i+=23){ Foot *f=&F[i]; if(f->trap) continue; V o=f->p;o.y+=1.65f; for(int k=0;k<40;k++){ float a=k*2.39996f,e=.03f+.9f*(k+.5f)/40; V d={-sinf(a)*cosf(e),-sinf(e),-cosf(a)*cosf(e)}; float far=o.y/sinf(e); if(far>420) continue;
        if(ray(o,d,far+3,NULL,1)>=far+2.9f){ V q=add(o,mul(d,far)); if(fabsf(q.x)<490&&q.z>-830&&q.z<55) note("ground_missing",q,far,(V){0,1,0},6,14,""); } } }
}
#define FOV 1.185f // scene.blood, Draw.view_at
// "pick state,x,y,z,yaw,pitch u v": what a tour picture shows at u,v (0..1 from
// the top left), or everything within a box when given "near x y z r".
static void pick(const char *spec) {
    float st,x,y,z,yaw,pitch,u,v; char s[160];
    if(sscanf(spec,"near %f %f %f %f",&x,&y,&z,&u)==4){ for(int i=0;i<nI;i++){ V c=mul(add(I[i].lo,I[i].hi),.5f); if(len(sub(c,(V){x,y,z}))<u) printf("%.2f %.2f %.2f %s\n",c.x,c.y,c.z,about(i,s)); } return; }
    while((spec=strstr(spec,"pick "))){ spec+=5; if(sscanf(spec,"%f,%f,%f,%f,%f,%f %f %f",&st,&x,&y,&z,&yaw,&pitch,&u,&v)!=8) return;
        float cp=cosf(pitch),k=tanf(FOV*.5f); V f={-sinf(yaw)*cp,sinf(pitch),-cosf(yaw)*cp},r={cosf(yaw),0,-sinf(yaw)},up=cross(r,f),o={x,y+1.65f,z};
        V d=unit(add(f,add(mul(r,(2*u-1)*k*16/9),mul(up,(1-2*v)*k)))); int w; float t=ray(o,d,600,&w,1); V h=add(o,mul(d,t));
        printf("%.2f %.2f %.2f at %.1f m: %s",h.x,h.y,h.z,t,about(w,s)); if(w>=0){V c=mul(add(I[w].lo,I[w].hi),.5f);printf(" middle %.2f %.2f %.2f",c.x,c.y,c.z);} int q=under(h); printf(" slab%d\n",q); } }
// How far a point is from the nearest drawn thing other than `self` and its like.
static float nearest(V p,int self,float reach) {
    static _Thread_local int hit[32768]; V r={reach,reach,reach}; int n=query(sub(p,r),add(p,r),hit,32768); float best=reach;
    for(int i=0;i<n;i++){ if(hit[i]==self) continue; Inst *a=&I[hit[i]]; if(leafy(a)) continue;
        for(int q=0;q<a->pieces;q++){ Box *b=&B[a->piece+q]; V d=sub(p,b->c); float far=0; for(int k=0;k<3;k++){float e=fabsf(dot(d,b->ax[k]))-b->h[k];if(e>0)far+=e*e;} best=fminf(best,sqrtf(far)); } }
    return best;
}
// Channels and pools whose edge touches neither a bank nor more water, and
// falls that end in the air.
static void water(void) {
    #pragma omp parallel for schedule(dynamic,16)
    for(int i=0;i<nI;i++){ Inst *a=&I[i]; char s[160],t[160];
        if((a->mat==RIVER||a->mat==SHEET_WATER)&&(a->mesh==BOX||a->mesh==RIBBON)&&a->pieces){ // the true corners: strips taper
            V c[4]={place(a,(V){-1,1,-1}),place(a,(V){1,1,-1}),place(a,(V){1,1,1}),place(a,(V){-1,1,1})},mid=mul(add(add(c[0],c[1]),add(c[2],c[3])),.25f);
            if(fabsf(unit(cross(sub(c[1],c[0]),sub(c[3],c[0]))).y)<.6f) continue;
            for(int k=0;k<4;k++){ V u=c[k],v=c[(k+1)&3],out=unit(sub(mul(add(u,v),.5f),mid)); int bare=0; float gap=0; V m={0,0,0}; if(len(sub(u,v))<.6f) continue;
                for(int q=0;q<9;q++){ V p=add(add(mul(u,1-(q+.5f)/9),mul(v,(q+.5f)/9)),mul(out,.05f)); float g=nearest(p,i,3); if(g>.2f){bare++;m=add(m,p);gap=fmaxf(gap,g);} }
                if(bare>1){ snprintf(s,160,"%d of 9 points, %s",bare,about(i,t)); note("water_short_of_bank",mul(m,1.f/bare),gap,(V){0,1,0},8,2,s); } } }
        if((a->mat==FALLING_WATER||a->mat==FALLING_BLOOD||a->mat==THIN_POUR)&&(a->mesh==SWEEP||a->mesh==PATCH||a->mesh==CURTAIN||a->mesh==BOULDER)&&a->hi.y-a->lo.y>2.5f){
            V low={0,1e9f,0}; for(int k=0;k<nv[a->mesh];k++) if(a->w[k].y<low.y) low=a->w[k]; float g=nearest(low,i,6); if(g>.6f&&low.y>.6f) note("fall_ends_in_air",low,g,(V){0,1,0},8,2,about(i,s)); } }
}
// Places where a body can stand with its middle well inside something solid.
static void inside(void) {
    #pragma omp parallel for schedule(dynamic,256)
    for(int i=0;i<nF;i++){ Foot *f=&F[i]; static _Thread_local int hit[4096]; float deep=0; int who=-1; V at={0,0,0};
        for(int h=0;h<3;h++){ V p=f->p; p.y+=.55f+.45f*h; V r={.02f,.02f,.02f}; int n=query(sub(p,r),add(p,r),hit,4096);
            for(int j=0;j<n;j++){ Inst *a=&I[hit[j]]; if(leafy(a)||soft(a->mat)||a->mat==RIVER||a->mat==SHEET_WATER||a->mat==GLOWING||a->mesh==BLUFF||a->mesh==CUT_BLOCK||a->mesh==BOULDER) continue;
                for(int q=0;q<a->pieces;q++){ Box *b=&B[a->piece+q]; V d=sub(p,b->c); float m=1e9f; for(int k=0;k<3;k++) m=fminf(m,b->h[k]-fabsf(dot(d,b->ax[k])));
                    if(m>.08f&&a->mesh){ // round and tapered things: ask the real faces from four sides
                        for(int k=0;k<4&&m>0;k++){ V o=p,g={k==0?1:k==1?-1:0,0,k==2?1:k==3?-1:0}; o=sub(o,mul(g,.0f)); int hits=0; float t=0,x; int w; V u=o; for(int z=0;z<24;z++){ x=ray(u,g,30-t,&w,0); if(x>=29.9f-t) break; if(w==hit[j]) hits++; u=add(u,mul(g,x+.002f)); t+=x+.002f; } if(!(hits&1)) m=0; } }
                    if(m>.08f&&m>deep){deep=m;who=hit[j];at=p;} } } }
        if(who>=0){ char s[160]; note("player_inside_solid",at,deep,(V){0,1,0},4,2.5f,about(who,s)); } }
}
int main(int argc,char **argv) {
    if(argc<5){fprintf(stderr,"audit DUMP CHART STATE VIEWS [CHECKS]\n");return 1;}
    state=atoi(argv[3]); int per=atoi(argv[4]); uint64_t h[2]; char name[64];
    for(int k=0;k<MESHES;k++){ sprintf(name,"mesh_%02d.bin",k); char *d=slurp(argv[1],name,h); if(!d) continue; mv[k]=(Vertex*)d;nv[k]=h[0]/sizeof(Vertex);mi[k]=(uint16_t*)(d+h[0]);ni[k]=h[1]/2; }
    for(int l=0;l<LAYERS;l++){ if(l==MOVING||l==HELD||l==GROWING||l==(state==2?0:1)) continue; for(int k=0;k<MESHES;k++){ sprintf(name,"fixed_%d_%02d.bin",l,k); Raw *r=slurp(argv[1],name,h); if(r) add_items(r,h[0]/sizeof(Raw),k,l); free(r);} }
    int fixed=nI;
    { // The moving layer, gathered over the tour and counted once.
      size_t cap=1<<21; uint64_t *key=calloc(cap,8);
      for(int v=1;v<=per;v++) for(int l=MOVING;l<=GROWING;l+=GROWING-MOVING) for(int k=0;k<MESHES;k++){ sprintf(name,"view%04d_%d_%02d.bin",v,l,k); Raw *r=slurp(argv[1],name,h); if(!r) continue;
        for(size_t i=0;i<h[0]/sizeof(Raw);i++){ uint64_t x=1469598103934665603ull^k; int32_t q[12]; float *f=(float*)&r[i]; for(int e=0;e<12;e++) q[e]=(int)lrintf(f[e]*500); for(int e=0;e<12;e++){x^=(uint32_t)q[e];x*=1099511628211ull;x^=x>>29;}
          size_t at=x%cap; while(key[at]&&key[at]!=x) at=(at+1)%cap; if(!key[at]){key[at]=x;add_items(&r[i],1,k,2);} } free(r);} free(key); }
    FILE *f=fopen(argv[2],"r"); char *line=NULL; size_t cap=0; int cF=0,cS=0;
    while(getline(&line,&cap,f)>0){ int st; if(line[0]=='N'){ if(nF==cF){cF=cF?cF*2:65536;F=realloc(F,cF*sizeof *F);} Foot q; int from; if(sscanf(line+1,"%d %f %f %f %d %d %d %d %d %f %f %f %f %f %f %f %f",&st,&q.p.x,&q.p.y,&q.p.z,&q.free,&q.blocked,&q.trap,&from,&q.firm,q.rise,q.rise+1,q.rise+2,q.rise+3,q.rise+4,q.rise+5,q.rise+6,q.rise+7)==17) F[nF++]=q; }
        else if(line[0]=='S'){ if(nS==cS){cS=cS?cS*2:8192;S=realloc(S,cS*sizeof *S);} Slab q={0}; int id; if(sscanf(line+1,"%d %d %f %f %f %f %f %f %f %f %f %f %f %d %d %d %d %d %d",&st,&id,&q.p.x,&q.p.y,&q.p.z,&q.z.x,&q.z.z,&q.x.x,&q.x.z,&q.half,&q.run,&q.rise,&q.depth,&q.mat,&q.station,&q.gate,&q.vis,&q.hip,&q.moves)==19) S[nS++]=q; } }
    for(int i=0;i<nF;i++) ncell[slot(F[i].p)]++;
    for(int i=0;i<128*128;i++){cell[i]=malloc((ncell[i]+1)*sizeof(int));ncell[i]=0;} for(int i=0;i<nF;i++){int s=slot(F[i].p);cell[s][ncell[s]++]=i;}
    ord=malloc(nI*sizeof(int)); T=malloc(2*(nI+1)*sizeof(Node)); for(int i=0;i<nI;i++) ord[i]=i; build(0,nI);
    fprintf(stderr,"audit: state %d, %d fixed and %d moving parts, %d places, %d slabs\n",state,fixed,nI-fixed,nF,nS);
    const char *only=argc>5?argv[5]:"feet floating flicker voids water inside";
    setvbuf(stdout,NULL,_IOLBF,0);
    if(!strncmp(only,"pick ",5)||!strncmp(only,"near ",5)){pick(only);return 0;}
    if(strstr(only,"feet")) feet(); if(strstr(only,"floating")) floating(); if(strstr(only,"flicker")) flicker(); if(strstr(only,"voids")) voids(); if(strstr(only,"water")) water(); if(strstr(only,"inside")) inside();
    #pragma omp parallel for schedule(dynamic,4)
    for(int i=0;i<nQ;i++) Q[i].shown=seen(Q[i].p,Q[i].n,Q[i].near,fmaxf(30,Q[i].near*4),&Q[i].eye);
    for(int i=0;i<nQ;i++){ Find *q=&Q[i]; int w=strncmp(q->kind,"floor",5)?-1:under(q->p); char on[96]=""; if(w>=0) snprintf(on,96,"slab%d mat%d station%d %s ",w,S[w].mat,S[w].station,S[w].vis?"shown":"hidden");
        printf("%s %.2f %.2f %.2f size=%.2f n=%d %s%s |",q->kind,q->p.x,q->p.y,q->p.z,q->size,q->count,on,q->say);
        if(q->shown){V e=q->eye.p,d=sub(q->p,(V){e.x,e.y+1.65f,e.z});printf(" %d,%.2f,%.2f,%.2f,%.3f,%.3f",state,e.x,e.y,e.z,atan2f(-d.x,-d.z),atan2f(d.y,sqrtf(d.x*d.x+d.z*d.z)));} printf("\n"); }
    return 0;
}
