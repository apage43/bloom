#include "host.h"
#include "geometry.h"
#include "flesh.h"
#include <stdio.h>
#include <string.h>
#include <math.h>

static char *read_shader(const char *name,long *size) {
    char path[4096];
    snprintf(path, sizeof path, "shaders/%s", name);
    FILE *f=fopen(path,"rb");
    if (!f) {
        snprintf(path,sizeof path,"%sshaders/%s",SDL_GetBasePath(),name);
        f=fopen(path,"rb");
    }
    if (!f) { fprintf(stderr,"Cannot find shaders/%s. Run from the Bloom directory.\n",name); exit(1); }
    fseek(f,0,SEEK_END); *size=ftell(f); rewind(f);
    char *src=malloc(*size+1);
    if (!src || fread(src,1,*size,f)!=(size_t)*size) exit(1);
    src[*size]=0; fclose(f);
    return src;
}
// Set while a copy of lit.frag is being built: for one of the two finished
// rooms, and for one kind of thing (`Instance.kind` in clusters.blood).
static int furnished,special;
enum { KINDS=6 };
static GLuint build(GLenum stage,const char *const *names,int n) {
    enum { PARTS=9 };
    char *parts[PARTS];
    long size;
    assert(n<PARTS);
    bool whole=n==1 && strncmp(names[0],"flesh",5);
    parts[0]=strdup(whole?"":"#version 430 core\n");
    for (int i=0;i<n;i++) {
        parts[i+1]=read_shader(names[i],&size);
        if (furnished && !strcmp(names[i],"lit.frag")) {
            char *copy=strstr(parts[i+1],furnished==1?"#define ROOMS 0":"#define UPLAND 0");
            assert(copy); copy[furnished==1?14:15]='1';
        }
        if (special && !strcmp(names[i],"lit.frag")) {
            char *copy=strstr(parts[i+1],"#define KIND 0");
            assert(copy); copy[13]=(char)('0'+special);
        }
        if (shows && !strcmp(names[i],"flesh.frag")) {
            char *copy=strstr(parts[i+1],"#define SHOWS 0");
            assert(copy); copy[14]=(char)('0'+shows);
        }
        if (n>1 && !strcmp(names[i],"lit.frag")) {
            char *body=strstr(parts[i+1],"\nvoid main()"),*version=strstr(parts[i+1],"#version 430 core");
            assert(body && version);
            body[1]=0;
            memset(version,' ',strlen("#version 430 core"));
        }
    }
    GLuint s=glCreateShader(stage);
    glShaderSource(s,n+1,(const char **)parts,NULL); glCompileShader(s);
    for (int i=0;i<=n;i++) free(parts[i]);
    return s;
}
// Nothing is asked about a program while the others are still being handed in:
// the driver then works on all of them at once.
static struct { GLuint program; const char *name; } handed[64];
static int nhanded;
void programs_check(void) {
    for (int i=0;i<nhanded;i++) {
        GLint ok; GLuint p=handed[i].program;
        glGetProgramiv(p,GL_LINK_STATUS,&ok);
        if (ok) continue;
        char log[8192]; GLuint part[2]; GLsizei n=0;
        glGetAttachedShaders(p,2,&n,part);
        for (int j=0;j<n;j++) { glGetShaderInfoLog(part[j],sizeof log,NULL,log); fprintf(stderr,"%s: %s\n",handed[i].name,log); }
        glGetProgramInfoLog(p,sizeof log,NULL,log);
        fprintf(stderr,"%s: %s\n",handed[i].name,log); exit(1);
    }
    nhanded=0;
}
GLuint assemble(const char *const *vert,int nv,const char *const *frag,int nf) {
    // No fragment list: the first list is a compute program.
    GLuint vs=build(nf?GL_VERTEX_SHADER:GL_COMPUTE_SHADER,vert,nv),fs=nf?build(GL_FRAGMENT_SHADER,frag,nf):0,p=glCreateProgram();
    glAttachShader(p,vs); if (fs) glAttachShader(p,fs);
    glLinkProgram(p);
    glDeleteShader(vs); if (fs) glDeleteShader(fs);
    assert(nhanded<64);
    handed[nhanded].program=p; handed[nhanded++].name=nf?frag[nf-1]:vert[nv-1];
    return p;
}
GLuint program(const char *vert,const char *frag) { return assemble(&vert,1,&frag,1); }
// The room shader, plain and with what the pump hall and the pool need close to.
static GLuint scenes[3][KINDS],sky,shadow,solid,post,quad,fbo,hdr,depth,shadowfb,shadowtex,noise,stone;
static GLuint indirect,indirectfb,lighting,commands;
static GLuint enlarge;
static GLuint steam,steamfb,wound_buffer;
static GLuint glowtex,lowtex,farkeep;
static bool zero_to_one;
static int w,h;
enum { ATLAS=4096, CASCADES=4 };
enum { GLOW=4096, GLOW_PASS=6, GLOWS=4 };
static float windows[CASCADES][4], tiles[CASCADES][4], glow[GLOWS][4];
static Basis glowlight[GLOWS];
static GLuint texture(int iw,int ih,GLenum format,GLenum channels,GLenum type,const void *pixels,GLenum filter) {
    GLuint tex;
    glGenTextures(1,&tex); glBindTexture(GL_TEXTURE_2D,tex);
    glTexImage2D(GL_TEXTURE_2D,0,format,iw,ih,0,channels,type,pixels);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,filter);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,filter==GL_NEAREST?GL_NEAREST:GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
    return tex;
}
static void check_fb(void) {
    if (glCheckFramebufferStatus(GL_FRAMEBUFFER)!=GL_FRAMEBUFFER_COMPLETE) {
        fprintf(stderr,"Framebuffer not renderable\n"); exit(1);
    }
}
// Everything that has to be exactly as large as the picture, because it is read
// by share of its width, or has smaller copies of itself. Several sizes can be
// kept ready, so that going from one to another makes nothing new.
typedef struct { int w,h; GLuint hdr,depth,lighting,part,fbo,steam,indirect,partfb; } Canvas;
enum { CANVASES=8 };
static Canvas canvases[CANVASES];
static int ncanvases;
static Canvas *now;
static GLuint target(GLuint color,GLuint deep) {
    GLuint fb;
    glGenFramebuffers(1,&fb); glBindFramebuffer(GL_FRAMEBUFFER,fb);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,color,0);
    if (deep) glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,deep,0);
    check_fb();
    return fb;
}
static Canvas canvas(int cw,int ch) {
    Canvas c={.w=cw,.h=ch};
    c.hdr=texture(cw,ch,GL_RGBA16F,GL_RGBA,GL_FLOAT,NULL,GL_LINEAR_MIPMAP_LINEAR);
    c.depth=texture(cw,ch,GL_DEPTH_COMPONENT32F,GL_DEPTH_COMPONENT,GL_FLOAT,NULL,GL_NEAREST);
    c.lighting=texture((cw+1)/2,(ch+1)/2,GL_RGBA16F,GL_RGBA,GL_FLOAT,NULL,GL_LINEAR);
    c.fbo=target(c.hdr,c.depth);
    // Same HDR attachment, without the depth attachment sampled by the mist.
    c.steam=target(c.hdr,0);
    c.indirect=target(c.lighting,0);
    return c;
}
// Only when less than the whole window is drawn: the picture before it is enlarged.
static void part_of(Canvas *c) {
    if (c->part) return;
    c->part=texture(c->w,c->h,GL_RGBA8,GL_RGBA,GL_UNSIGNED_BYTE,NULL,GL_LINEAR);
    c->partfb=target(c->part,0);
}
static void drop(Canvas *c) {
    const GLuint tex[]={c->hdr,c->depth,c->lighting,c->part},fb[]={c->fbo,c->steam,c->indirect,c->partfb};
    glDeleteFramebuffers(4,fb); glDeleteTextures(4,tex);
}
static void use(Canvas *c) {
    now=c; w=c->w; h=c->h; hdr=c->hdr; depth=c->depth; lighting=c->lighting;
    fbo=c->fbo; steamfb=c->steam; indirectfb=c->indirect;
    flesh_canvas(w,h,depth);
}
// The sizes a frame may ask for from now on, as pairs, the largest first. Each
// is written to once here, or the driver leaves finding the memory to the first
// frame that wants it.
void bl_ready(const int32_t *sizes,size_t words) {
    int n=(int)words/2,wide,high;
    assert(n>0 && n<=CANVASES);
    for (int i=0;i<ncanvases;i++) drop(canvases+i);
    window_pixels(&wide,&high);
    flesh_resize(sizes[0],sizes[1]);
    glBindVertexArray(quad); glDisable(GL_SCISSOR_TEST); glDepthMask(1); glColorMask(1,1,1,1);
    for (int i=0;i<n;i++) {
        Canvas *c=canvases+i;
        *c=canvas(sizes[2*i],sizes[2*i+1]);
        if (n==1) continue;
        if (c->w!=wide || c->h!=high) part_of(c);
        const GLuint fb[]={c->fbo,c->indirect,c->partfb};
        for (int k=0;k<3;k++) if (fb[k]) { glBindFramebuffer(GL_FRAMEBUFFER,fb[k]); glClear(k?GL_COLOR_BUFFER_BIT:GL_COLOR_BUFFER_BIT|GL_DEPTH_BUFFER_BIT); }
        glBindTexture(GL_TEXTURE_2D,c->hdr); glGenerateMipmap(GL_TEXTURE_2D);
    }
    ncanvases=n; w=h=0;
    glBindFramebuffer(GL_FRAMEBUFFER,0);
}
static void resize(int width,int height) {
    if (width==w && height==h) return;
    for (int i=0;i<ncanvases;i++) if (canvases[i].w==width && canvases[i].h==height) { use(canvases+i); return; }
    bl_ready((const int32_t[]){width,height},2);
    use(canvases);
}

void bl_materials(const uint8_t *pixels,size_t texels,const uint8_t *data,size_t bytes) {
    enum { N=512 };
    assert(texels==N*N*4 && bytes==64*64*64*4);
    stone=texture(N,N,GL_RGBA8,GL_RGBA,GL_UNSIGNED_BYTE,pixels,GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_REPEAT); glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_REPEAT);
    glGenerateMipmap(GL_TEXTURE_2D);
    noise=texture(N,N,GL_RGBA8,GL_RGBA,GL_UNSIGNED_BYTE,data,GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_REPEAT); glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_REPEAT);
    glGenerateMipmap(GL_TEXTURE_2D);
    // Four independent periodic fields for skin, formations, smoke and spray.
    GLuint field;
    glGenTextures(1,&field);
    glActiveTexture(GL_TEXTURE4);
    glBindTexture(GL_TEXTURE_3D,field);
    glTexImage3D(GL_TEXTURE_3D,0,GL_RGBA8,64,64,64,0,GL_RGBA,GL_UNSIGNED_BYTE,data);
    glGenerateMipmap(GL_TEXTURE_3D);
    glTexParameteri(GL_TEXTURE_3D,GL_TEXTURE_MIN_FILTER,GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_3D,GL_TEXTURE_MAG_FILTER,GL_LINEAR);
    glActiveTexture(GL_TEXTURE0);
}
void renderer_init(void) {
    if (epoxy_has_gl_extension("GL_KHR_parallel_shader_compile")) glMaxShaderCompilerThreadsKHR(~0u);
    zero_to_one=epoxy_gl_version()>=45 || epoxy_has_gl_extension("GL_ARB_clip_control");
    // Both mist and HUD composite RGB while retaining destination alpha.
    glBlendFuncSeparate(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA,GL_ZERO,GL_ONE);
    glGenBuffers(1,&commands);
    glGenBuffers(1,&wound_buffer);
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,wound_buffer);
    glBufferData(GL_SHADER_STORAGE_BUFFER,sizeof(Incision),NULL,GL_STREAM_DRAW);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,1,wound_buffer);
    for (furnished=2;furnished>=0;furnished--) for (special=KINDS-1;special>=0;special--) scenes[furnished][special]=program("mesh.vert","lit.frag");
    furnished=special=0;
    shadow=program("mesh.vert","depth.frag"); solid=program("mesh.vert","lay.frag");
    sky=program("screen.vert","sky.frag"); post=program("screen.vert","post.frag");
    indirect=program("screen.vert","indirect.frag"); enlarge=program("screen.vert","enlarge.frag");
    steam=program("mesh.vert","steam.frag");
    flesh_init();
    glGenVertexArrays(1,&quad);
    glGenFramebuffers(1,&shadowfb);
    glBindFramebuffer(GL_FRAMEBUFFER,shadowfb);
    shadowtex=texture(ATLAS,ATLAS,GL_DEPTH_COMPONENT24,GL_DEPTH_COMPONENT,GL_FLOAT,NULL,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_MODE,GL_COMPARE_REF_TO_TEXTURE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_FUNC,GL_LEQUAL);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,shadowtex,0);
    glDrawBuffer(GL_NONE); glReadBuffer(GL_NONE); check_fb();
    // What never moves in the wide crop round the player, kept between frames.
    farkeep=texture(ATLAS*3/8,ATLAS*3/8,GL_DEPTH_COMPONENT24,GL_DEPTH_COMPONENT,GL_FLOAT,NULL,GL_NEAREST);
    // The afterglow: one picture of the spillway and one of the foot of the
    // dam, and one of the shaft of light in the pump hall. All taken once.
    glowtex=texture(GLOW,GLOW,GL_DEPTH_COMPONENT24,GL_DEPTH_COMPONENT,GL_FLOAT,NULL,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_MODE,GL_COMPARE_REF_TO_TEXTURE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_FUNC,GL_LEQUAL);
    // And the opening under its low sun, by itself.
    lowtex=texture(GLOW,GLOW/2,GL_DEPTH_COMPONENT24,GL_DEPTH_COMPONENT,GL_FLOAT,NULL,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_MODE,GL_COMPARE_REF_TO_TEXTURE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_FUNC,GL_LEQUAL);
    glBindFramebuffer(GL_FRAMEBUFFER,0);
}
#define U(n) glGetUniformLocation(p,n)
static bool room_program(GLuint p) {
    for (int i=0;i<3;i++) for (int k=0;k<KINDS;k++) if (p==scenes[i][k]) return true;
    return false;
}
static void uniforms(GLuint p,const Exposure *f) {
    glUseProgram(p);
    glUniform1f(U("time"),f->time); glUniform1f(U("garden"),f->garden);
    glUniform1f(U("front"),f->front);
    glUniform2f(U("nursery"),f->sheltered,f->unfurl);
    if (room_program(p)) {
        glUniform1f(U("lift"),f->lift);
        glUniform1i(U("stirred"),f->stirred);
        if (f->stirred) glUniform4fv(U("stirs"),2*f->stirred,&f->stirs[0][0]);
    }
    glUniform1i(U("macroView"),f->title);
    int wide,high; // of the window, which `w` and `h` may be a rounded share of
    window_pixels(&wide,&high);
    glUniform1f(U("aspect"),(float)wide/high); glUniform1f(U("focal"),f->focal);
    glUniform3fv(U("eye"),1,&f->camera.p.x); glUniform3fv(U("epicenter"),1,&f->center.x);
    glUniformMatrix3fv(U("cam"),1,GL_FALSE,&f->camera.a.x);
    glUniformMatrix3fv(U("solar"),1,GL_FALSE,&f->sun.a.x);
    glUniform3fv(U("lightCenter"),1,&f->sun.p.x);
    glUniform4fv(U("windowUV"),CASCADES,&windows[0][0]);
    glUniform4fv(U("tileUV"),CASCADES,&tiles[0][0]);
    glUniformMatrix3fv(U("afterglow"),1,GL_FALSE,&glowlight[0].a.x);
    glUniformMatrix3fv(U("skylight"),1,GL_FALSE,&glowlight[2].a.x);
    glUniformMatrix3fv(U("lowsun"),1,GL_FALSE,&glowlight[3].a.x);
    glUniform4fv(U("glowUV"),GLOWS,&glow[0][0]);
}
static void bind_texture(int unit,GLuint tex) {
    glActiveTexture(GL_TEXTURE0+unit); glBindTexture(GL_TEXTURE_2D,tex);
}
// `still`: stop at the first batch of things that move.
static void draw_until(const DrawList *d,GLuint p,unsigned pass,size_t *cursor,bool still,int kind) {
    GLint layer=U("layer"), mesh=U("mesh");
    int prev=-1;
    while (*cursor<d->length) {
        const Dispatch *b=&d->batches[*cursor];
        if (b->pass!=pass || (still && moves(b->slot))) break;
        ++*cursor;
        if (kind>=0 && b->kind!=(unsigned)kind) continue;
        int id=b->slot/MESHES;
        if (id==5) id=2; // to the shader it is all one
        if (prev!=id) {
            glUniform1i(layer,id);
            if (pass==4) {
                if (id==3) glDepthRange(.90,1);
                else glDepthRange(0,.90);
            }
            prev=id;
        }
        glUniform1i(mesh,(GLint)b->mesh);
        glBindVertexArray(streams[b->slot].vao);
        if (b->count<=4) {
            for (unsigned i=0;i<b->count;i++) {
                const Command *q=&d->work[b->first+i];
                glDrawElementsInstancedBaseInstance(GL_TRIANGLES,q->count,GL_UNSIGNED_SHORT,
                    (void*)(uintptr_t)(q->index*sizeof(uint16_t)),q->instances,q->first);
            }
        } else {
            glMultiDrawElementsIndirect(GL_TRIANGLES,GL_UNSIGNED_SHORT,
                (void*)(uintptr_t)(b->first*sizeof(Command)),(GLsizei)b->count,0);
        }
    }
}
static void draw(const DrawList *d,GLuint p,unsigned pass,size_t *cursor) { draw_until(d,p,pass,cursor,false,-1); }
static void fullscreen(GLuint p,const Exposure *f) {
    uniforms(p,f); glBindVertexArray(quad); glDrawArrays(GL_TRIANGLES,0,3);
}
// BLOOM_PROFILE=pass: a stamp after each step of the frame, read once the card
// is done, so asking does not hold anything up.
static struct { GLuint query[48]; const char *name[48]; int n,on; } laps={.on=-1};
void lap(const char *name) {
    if (laps.on<0) { const char *ask=getenv("BLOOM_PROFILE"); laps.on=ask && !strcmp(ask,"pass")?1:ask && !strcmp(ask,"tally")?2:0; if (laps.on) glGenQueries(48,laps.query); }
    if (!laps.on || laps.n==48) return;
    laps.name[laps.n]=name; glQueryCounter(laps.query[laps.n++],GL_TIMESTAMP);
}
void laps_print(void) {
    GLuint64 last=0,now;
    if (laps.on<1) return;
    fprintf(stderr,"laps");
    for (int i=0;i<laps.n;i++) {
        glGetQueryObjectui64v(laps.query[i],GL_QUERY_RESULT,&now);
        if (i) fprintf(stderr," %s %.2f",laps.name[i],(now-last)*1e-6);
        last=now;
    }
    fprintf(stderr,"\n"); laps.n=0;
    if (laps.on==2) flesh_tally(); // reading back stalls, so not while timing
}
// Every program is asked for once before the first picture, with no work in it:
// otherwise the card gets each ready the first time it is needed, in the middle
// of the first charge or on the way into the pump hall.
static void rehearse(void) {
    static const GLuint nothing[4]={0};
    GLuint buffer;
    glGenBuffers(1,&buffer);
    glBindBuffer(GL_DRAW_INDIRECT_BUFFER,buffer);
    glBufferData(GL_DRAW_INDIRECT_BUFFER,sizeof nothing,nothing,GL_STATIC_DRAW);
    glBindVertexArray(quad);
    glEnable(GL_DEPTH_TEST); glDisable(GL_BLEND);
    glBindFramebuffer(GL_FRAMEBUFFER,shadowfb);
    const GLuint dark[]={shadow,solid,flesh_program(FLESH_SHADOW)};
    for (int i=0;i<3;i++) { glUseProgram(dark[i]); glDrawArraysIndirect(GL_TRIANGLES,NULL); }
    glBindFramebuffer(GL_FRAMEBUFFER,fbo);
    for (int i=0;i<3;i++) for (int k=0;k<KINDS;k++) { glUseProgram(scenes[i][k]); glDrawArraysIndirect(GL_TRIANGLES,NULL); }
    glUseProgram(solid); glDrawArraysIndirect(GL_TRIANGLES,NULL);
    glDisable(GL_DEPTH_TEST);
    for (shows=SKINS-1;shows>=0;shows--) { glUseProgram(flesh_program(FLESH_SKIN)); glDrawArraysIndirect(GL_TRIANGLES,NULL); }
    shows=0;
    glEnable(GL_BLEND); glBindFramebuffer(GL_FRAMEBUFFER,steamfb);
    glUseProgram(steam); glDrawArraysIndirect(GL_TRIANGLES,NULL);
    glDisable(GL_BLEND); glEnable(GL_DEPTH_TEST);
    glBindBuffer(GL_DISPATCH_INDIRECT_BUFFER,buffer);
    flesh_rehearse();
    glBindBuffer(GL_DISPATCH_INDIRECT_BUFFER,0); glBindBuffer(GL_DRAW_INDIRECT_BUFFER,0);
    glDeleteBuffers(1,&buffer);
}
static void render_passes(const DrawList *d,bool indirect_light) {
    const Exposure *f=d->frame;
    size_t cursor=0;
    float ex=f->camera.p.x,ez=f->camera.p.z;
    const GLuint *room=scenes[ez>-150 && ex>-340?2:ez<-590 && ((ex<-40 && ez>-850) || ex>60)];
    uniforms(solid,f); uniforms(shadow,f);
    // Some drivers specialize a scissored depth clear for the bound VAO.
    // Use the same empty layout whether or not the last frame included a HUD.
    glBindVertexArray(quad);
    bind_texture(0,stone); bind_texture(1,noise);
    glEnable(GL_DEPTH_TEST); glDepthFunc(GL_LESS); glDisable(GL_BLEND);
    glBindFramebuffer(GL_FRAMEBUFFER,shadowfb); glDepthRange(0,1); glClearDepth(1);
    glEnable(GL_POLYGON_OFFSET_FILL); glPolygonOffset(1.25f,2);
    if (d->length && d->batches[0].pass==GLOW_PASS) {
        glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,glowtex,0);
        glClear(GL_DEPTH_BUFFER_BIT);
        glUniform1i(glGetUniformLocation(shadow,"cascade"),2);
        for (unsigned i=0;i<GLOWS;i++) {
            Crop c=d->clips[CASCADES+i];
            if (i==3) {
                glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,lowtex,0);
                glClear(GL_DEPTH_BUFFER_BIT);
            }
            glViewport(c.x,c.y,c.w,c.h);
            glUniformMatrix3fv(glGetUniformLocation(shadow,"solar"),1,GL_FALSE,&glowlight[i].a.x);
            glUniform4fv(glGetUniformLocation(shadow,"windowUV[2]"),1,glow[i]);
            draw(d,shadow,GLOW_PASS+i,&cursor);
        }
        glUniform4fv(glGetUniformLocation(shadow,"windowUV[2]"),1,windows[2]);
        glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,shadowtex,0);
    }
    glEnable(GL_SCISSOR_TEST);
    for (unsigned i=0;i<f->shadows;i++) {
        Crop c=d->clips[i];
        glViewport(c.x,c.y,c.w,c.h); glScissor(c.x,c.y,c.w,c.h);
        // The wide crop starts from the kept picture unless it has moved.
        bool kept=i==1 && !(cursor<d->length && d->batches[cursor].pass==1 && !moves(d->batches[cursor].slot));
        if (kept) glCopyImageSubData(farkeep,GL_TEXTURE_2D,0,0,0,0,shadowtex,GL_TEXTURE_2D,0,c.x,c.y,0,c.w,c.h,1);
        else glClear(GL_DEPTH_BUFFER_BIT);
        glUniformMatrix3fv(glGetUniformLocation(shadow,"solar"),1,GL_FALSE,&c.light.a.x);
        glUniform1i(glGetUniformLocation(shadow,"cascade"),i);
        if (i==1 && !kept) {
            draw_until(d,shadow,i,&cursor,true,-1);
            glCopyImageSubData(shadowtex,GL_TEXTURE_2D,0,c.x,c.y,0,farkeep,GL_TEXTURE_2D,0,0,0,0,c.w,c.h,1);
        }
        glUseProgram(solid);
        glUniformMatrix3fv(glGetUniformLocation(solid,"solar"),1,GL_FALSE,&c.light.a.x);
        glUniform1i(glGetUniformLocation(solid,"cascade"),i);
        while (cursor<d->length && d->batches[cursor].pass==i) {
            // Of all there is only what moves can have been shot.
            bool wounded=d->batches[cursor].slot/MESHES==2;
            DrawList one=*d; size_t end=cursor;
            while (end<d->length && d->batches[end].pass==i && (d->batches[end].slot/MESHES==2)==wounded) end++;
            one.length=end;
            glUseProgram(wounded?shadow:solid);
            draw(&one,wounded?shadow:solid,i,&cursor);
        }
        glUseProgram(shadow);
        if (i<2 && flesh_present()) {
            GLuint p=flesh_program(FLESH_SHADOW);
            uniforms(p,f);
            glUniformMatrix3fv(U("solar"),1,GL_FALSE,&c.light.a.x);
            glUniform1i(U("cascade"),i);
            flesh_draw(FLESH_SHADOW);
            glBindVertexArray(quad); // as above: the next clear is specialized for it
            glUseProgram(shadow);
        }
        lap(i==0?"shade0":i==1?"shade1":i==2?"shade2":"shade3");
    }
    glDisable(GL_SCISSOR_TEST); glDisable(GL_POLYGON_OFFSET_FILL);
    glBindFramebuffer(GL_FRAMEBUFFER,fbo); glViewport(0,0,w,h);
    // Floating reverse Z preserves millimetre offsets along the entire basin.
    // A 4.3 driver without clip control gets the same range via legacy NDC.
    if (zero_to_one) glClipControl(GL_LOWER_LEFT,GL_ZERO_TO_ONE);
    glDepthFunc(GL_GREATER); glClearDepth(0); glClear(GL_DEPTH_BUFFER_BIT);
    // Everything solid in the room goes down first, as depth alone, so that
    // nothing it hides is ever worked out: neither stone nor a wound.
    uniforms(solid,f);
    glUniform1i(glGetUniformLocation(solid,"cascade"),-1);
    glUniform1i(glGetUniformLocation(solid,"zeroToOne"),zero_to_one);
    glUniform1i(glGetUniformLocation(solid,"laying"),1);
    glColorMask(0,0,0,0);
    size_t start=cursor;
    draw(d,solid,4,&cursor);
    glUniform1i(glGetUniformLocation(solid,"laying"),0);
    glColorMask(1,1,1,1);
    lap("laying");
    if (flesh_present()) {
        // Then the animals, as depth alone. In the thick of a fight they fill
        // half the view, and none of the stone behind them is shaded.
        GLuint p;
        for (int i=0;i<3;i++) {
            p=flesh_program(i==2?FLESH_MARK:i?FLESH_OTHERS:FLESH_LOOSE);
            uniforms(p,f);
            glUniform1i(U("zeroToOne"),zero_to_one);
        }
        p=flesh_program(FLESH_VEIL);
        uniforms(p,f);
        glUniform1i(U("cascade"),-1);
        glUniform1i(U("zeroToOne"),zero_to_one);
        glDepthRange(0,.90);
        flesh_draw(FLESH_VEIL);
        glBindFramebuffer(GL_FRAMEBUFFER,fbo);
        lap("veil");
    }
    glDepthFunc(GL_GEQUAL);
    bind_texture(2,shadowtex); bind_texture(8,glowtex); bind_texture(9,lowtex); glActiveTexture(GL_TEXTURE0);
    for (int k=KINDS-1;k>=0;k--) {
        GLuint p=room[k];
        uniforms(p,f);
        glUniform1i(U("numLights"),(GLint)d->nlights);
        if (d->nlights) glUniform4fv(U("lights"),(GLsizei)d->nlights*2,(const float*)d->lights);
        glUniform1i(U("cascade"),-1);
        glUniform1i(U("zeroToOne"),zero_to_one);
        cursor=start;
        draw_until(d,p,4,&cursor,false,k);
    }
    lap("room");
    if (zero_to_one) glClipControl(GL_LOWER_LEFT,GL_NEGATIVE_ONE_TO_ONE);
    if (flesh_present()) {
        // The skin, wherever nothing of the room has come to stand before it.
        flesh_draw(FLESH_MEND);
        lap("mend");
        for (shows=0;shows<SKINS;shows++) {
            GLuint p=flesh_program(FLESH_SKIN);
            uniforms(p,f);
            glUniform1f(U("lift"),f->lift);
            glUniform1i(U("numLights"),(GLint)d->nlights);
            if (d->nlights) glUniform4fv(U("lights"),(GLsizei)d->nlights*2,(const float*)d->lights);
            glUniform1i(U("layer"),2);
            glDisable(GL_DEPTH_TEST);
            flesh_draw(FLESH_SKIN);
        }
        shows=0;
        glEnable(GL_DEPTH_TEST);
        lap("skin");
    }
    glDepthRange(0,1); glDepthFunc(GL_GEQUAL); fullscreen(sky,f);
    lap("sky");
    glDisable(GL_DEPTH_TEST);
    if (cursor<d->length) {
        glBindFramebuffer(GL_FRAMEBUFFER,steamfb);
        bind_texture(1,depth);
        uniforms(steam,f);
        glUniform1i(glGetUniformLocation(steam,"cascade"),-1);
        glEnable(GL_BLEND);
        draw(d,steam,5,&cursor);
        glDisable(GL_BLEND);
        lap("steam");
    }
    glBindFramebuffer(GL_FRAMEBUFFER,0);
    bind_texture(0,hdr); glGenerateMipmap(GL_TEXTURE_2D); bind_texture(1,depth); bind_texture(2,noise);
    if (indirect_light) {
        glBindFramebuffer(GL_FRAMEBUFFER,indirectfb);
        glViewport(0,0,(w+1)/2,(h+1)/2);
        bind_texture(3,shadowtex);
        fullscreen(indirect,f);
        glBindFramebuffer(GL_FRAMEBUFFER,0);
        glViewport(0,0,w,h);
        lap("indirect");
    }
    bind_texture(3,lighting);
    glUseProgram(post);
    glUniform1f(glGetUniformLocation(post,"victory"),f->age);
    glUniform1i(glGetUniformLocation(post,"indirectLight"),indirect_light);
    int wide,high;
    window_pixels(&wide,&high);
    glUniform1f(glGetUniformLocation(post,"reduced"),log2f((float)h/high));
    glUniform3f(glGetUniformLocation(post,"impulse"),f->hit,f->flash,f->burst);
    bool whole=w==wide && h==high;
    if (!whole) glBindFramebuffer(GL_FRAMEBUFFER,now->partfb);
    else pace_window();
    fullscreen(post,f);
    if (!whole) {
        pace_window();
        glBindFramebuffer(GL_FRAMEBUFFER,0); glViewport(0,0,wide,high);
        bind_texture(0,now->part); fullscreen(enlarge,f);
    }
    lap("post");
}

// Compare the exact same geometry and camera without including disk I/O, shader
// warmup, presentation or the CPU simulation in the GPU time.
static void profile(const DrawList *d,int snapshot) {
    // Alternate paired samples to reduce GPU clock and concurrent-load bias.
    enum { SAMPLES=7, REPEATS=2 };
    GLuint query[2*SAMPLES];
    double times[2][SAMPLES];
    glGenQueries(2*SAMPLES,query);
    flesh_quiet=true;
    render_passes(d,false); render_passes(d,true);
    for (int i=0;i<SAMPLES;i++) for (int j=0;j<2;j++) {
        int mode=j^(i&1);
        glBeginQuery(GL_TIME_ELAPSED,query[i*2+mode]);
        for (int k=0;k<REPEATS;k++) render_passes(d,mode);
        glEndQuery(GL_TIME_ELAPSED);
    }
    for (int i=0;i<SAMPLES;i++) for (int mode=0;mode<2;mode++) {
        GLuint64 ns;
        glGetQueryObjectui64v(query[i*2+mode],GL_QUERY_RESULT,&ns);
        double ms=ns/(1e6*REPEATS);
        int j=i;
        while (j>0 && times[mode][j-1]>ms) {
            times[mode][j]=times[mode][j-1];
            j--;
        }
        times[mode][j]=ms;
    }
    glDeleteQueries(2*SAMPLES,query);
    flesh_quiet=false;
    double direct=times[0][SAMPLES/2], full=times[1][SAMPLES/2];
    fprintf(stderr,"GPU %dx%d view %02d median: direct %.2f ms, + indirect %.2f ms (delta %+.2f ms)\n",
            w,h,snapshot,direct,full,full-direct);
}
int drawn_high(void) { return h; }
// Under BLOOM_PROFILE: when the card began and ended the last frame.
static GLuint stamps[2];
static void stamp(int i) {
    static int on=-1;
    if (on<0) { on=getenv("BLOOM_PROFILE")!=NULL; if (on) glGenQueries(2,stamps); }
    if (on) glQueryCounter(stamps[i],GL_TIMESTAMP);
}
double card_time(void) {
    GLuint64 t[2]={0,0};
    if (stamps[0]) for (int i=0;i<2;i++) glGetQueryObjectui64v(stamps[i],GL_QUERY_RESULT,t+i);
    return (t[1]-t[0])*1e-6;
}
void bl_render(const Exposure *f,const Crop *clips,size_t ncrops,const Lamp *lamps,size_t nlamps,
               const Incision *cuts,size_t ncuts,const Dispatch *runs,size_t nruns,
               const Command *work,size_t ncommands,int64_t snapshot) {
    mark_submission();
    pace_begin();
    stamp(0);
    lap("");
    resize(f->width,f->height);
    int wide,high;
    window_pixels(&wide,&high);
    if (w!=wide || h!=high) part_of(now);
    assert(ncrops==CASCADES+GLOWS && f->shadows<=CASCADES);
    for (unsigned i=0;i<GLOWS;i++) {
        Crop c=clips[CASCADES+i];
        glowlight[i]=c.light;
        glow[i][0]=c.u; glow[i][1]=c.v; glow[i][2]=1/c.width; glow[i][3]=1/c.height;
    }
    for (unsigned i=0;i<CASCADES;i++) {
        Crop c=clips[i];
        windows[i][0]=c.u; windows[i][1]=c.v;
        windows[i][2]=1/c.width; windows[i][3]=1/c.height;
        tiles[i][0]=(float)c.x/ATLAS; tiles[i][1]=(float)c.y/ATLAS;
        tiles[i][2]=(float)c.w/ATLAS; tiles[i][3]=(float)c.h/ATLAS;
    }
    if (ncuts) {
        glBindBuffer(GL_SHADER_STORAGE_BUFFER,wound_buffer);
        glBufferData(GL_SHADER_STORAGE_BUFFER,ncuts*sizeof *cuts,cuts,GL_STREAM_DRAW);
    }
    static bool ready;
    if (!ready) { ready=true; rehearse(); }
    glBindBuffer(GL_DRAW_INDIRECT_BUFFER,commands);
    glBufferData(GL_DRAW_INDIRECT_BUFFER,ncommands*sizeof *work,work,GL_STREAM_DRAW);
    DrawList d={f,clips,lamps,nlamps,runs,nruns,work};
    if (snapshot>0 && getenv("BLOOM_PROFILE")) profile(&d,(int)snapshot);
    render_passes(&d,!getenv("BLOOM_DIRECT"));
    stamp(1);
}
