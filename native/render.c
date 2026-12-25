#include "host.h"
#include "geometry.h"
#include <stdio.h>
#include <string.h>

static GLuint compile(GLenum stage, const char *name) {
    char path[4096];
    snprintf(path, sizeof path, "shaders/%s", name);
    FILE *f=fopen(path,"rb");
    if (!f) {
        snprintf(path,sizeof path,"%sshaders/%s",SDL_GetBasePath(),name);
        f=fopen(path,"rb");
    }
    if (!f) { fprintf(stderr,"Cannot find shaders/%s. Run from the Bloom directory.\n",name); exit(1); }
    fseek(f,0,SEEK_END); long size=ftell(f); rewind(f);
    char *src=malloc(size+1);
    if (!src || fread(src,1,size,f)!=(size_t)size) exit(1);
    src[size]=0; fclose(f);
    GLuint s=glCreateShader(stage);
    glShaderSource(s,1,(const char **)&src,NULL); free(src); glCompileShader(s);
    GLint ok;
    glGetShaderiv(s,GL_COMPILE_STATUS,&ok);
    if (!ok) {
        char log[8192]; glGetShaderInfoLog(s,sizeof log,NULL,log);
        fprintf(stderr,"%s: %s\n",name,log); exit(1);
    }
    return s;
}
GLuint program(const char *vert,const char *frag) {
    GLuint vs=compile(GL_VERTEX_SHADER,vert),fs=compile(GL_FRAGMENT_SHADER,frag),p=glCreateProgram();
    glAttachShader(p,vs); glAttachShader(p,fs); glLinkProgram(p);
    glDeleteShader(vs); glDeleteShader(fs);
    GLint ok; glGetProgramiv(p,GL_LINK_STATUS,&ok);
    if (!ok) {
        char log[8192]; glGetProgramInfoLog(p,sizeof log,NULL,log);
        fprintf(stderr,"%s + %s: %s\n",vert,frag,log); exit(1);
    }
    return p;
}
static GLuint scene,sky,shadow,post,quad,fbo,hdr,depth,shadowfb,shadowtex,noise,stone;
static GLuint indirect,indirectfb,lighting,commands;
static GLuint steam,steamfb,wound_buffer;
static bool zero_to_one;
static int w,h;
enum { ATLAS=4096, CASCADES=4 };
static float windows[CASCADES][4], tiles[CASCADES][4];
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
static void resize(int width,int height) {
    if (width==w && height==h) return;
    w=width; h=height;
    glDeleteTextures(1,&hdr); glDeleteTextures(1,&depth);
    hdr=texture(w,h,GL_RGBA16F,GL_RGBA,GL_FLOAT,NULL,GL_LINEAR_MIPMAP_LINEAR);
    depth=texture(w,h,GL_DEPTH_COMPONENT32F,GL_DEPTH_COMPONENT,GL_FLOAT,NULL,GL_NEAREST);
    glBindFramebuffer(GL_FRAMEBUFFER,fbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,hdr,0);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,depth,0);
    check_fb();
    // Same HDR attachment, without the depth attachment sampled by the mist.
    glBindFramebuffer(GL_FRAMEBUFFER,steamfb);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,hdr,0);
    check_fb();
    glDeleteTextures(1,&lighting);
    lighting=texture((w+1)/2,(h+1)/2,GL_RGBA16F,GL_RGBA,GL_FLOAT,NULL,GL_LINEAR);
    glBindFramebuffer(GL_FRAMEBUFFER,indirectfb);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,lighting,0);
    check_fb();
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
    zero_to_one=epoxy_gl_version()>=45 || epoxy_has_gl_extension("GL_ARB_clip_control");
    // Both mist and HUD composite RGB while retaining destination alpha.
    glBlendFuncSeparate(GL_SRC_ALPHA,GL_ONE_MINUS_SRC_ALPHA,GL_ZERO,GL_ONE);
    glGenBuffers(1,&commands);
    glGenBuffers(1,&wound_buffer);
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,wound_buffer);
    glBufferData(GL_SHADER_STORAGE_BUFFER,sizeof(Incision),NULL,GL_STREAM_DRAW);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,1,wound_buffer);
    scene=program("mesh.vert","lit.frag"); shadow=program("mesh.vert","depth.frag");
    sky=program("screen.vert","sky.frag"); post=program("screen.vert","post.frag");
    indirect=program("screen.vert","indirect.frag");
    steam=program("mesh.vert","steam.frag");
    glGenFramebuffers(1,&steamfb);
    glGenFramebuffers(1,&indirectfb);
    glGenVertexArrays(1,&quad);
    glGenFramebuffers(1,&fbo); glGenFramebuffers(1,&shadowfb);
    glBindFramebuffer(GL_FRAMEBUFFER,shadowfb);
    shadowtex=texture(ATLAS,ATLAS,GL_DEPTH_COMPONENT24,GL_DEPTH_COMPONENT,GL_FLOAT,NULL,GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_MODE,GL_COMPARE_REF_TO_TEXTURE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_COMPARE_FUNC,GL_LEQUAL);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,shadowtex,0);
    glDrawBuffer(GL_NONE); glReadBuffer(GL_NONE); check_fb();
    glBindFramebuffer(GL_FRAMEBUFFER,0);
}
#define U(n) glGetUniformLocation(p,n)
static void uniforms(GLuint p,const Exposure *f) {
    glUseProgram(p);
    glUniform1f(U("time"),f->time); glUniform1f(U("garden"),f->garden);
    glUniform1f(U("front"),f->front);
    glUniform2f(U("nursery"),f->sheltered,f->unfurl);
    if (p==scene) glUniform1f(U("lift"),f->lift);
    glUniform1i(U("macroView"),f->title);
    glUniform1f(U("aspect"),(float)w/h); glUniform1f(U("focal"),f->focal);
    glUniform3fv(U("eye"),1,&f->camera.p.x); glUniform3fv(U("epicenter"),1,&f->center.x);
    glUniformMatrix3fv(U("cam"),1,GL_FALSE,&f->camera.a.x);
    glUniformMatrix3fv(U("solar"),1,GL_FALSE,&f->sun.a.x);
    glUniform3fv(U("lightCenter"),1,&f->sun.p.x);
    glUniform4fv(U("windowUV"),CASCADES,&windows[0][0]);
    glUniform4fv(U("tileUV"),CASCADES,&tiles[0][0]);
}
static void bind_texture(int unit,GLuint tex) {
    glActiveTexture(GL_TEXTURE0+unit); glBindTexture(GL_TEXTURE_2D,tex);
}
static void draw(const DrawList *d,GLuint p,unsigned pass,size_t *cursor) {
    GLint layer=U("layer"), mesh=U("mesh");
    int prev=-1;
    while (*cursor<d->length) {
        const Dispatch *b=&d->batches[*cursor];
        if (b->pass!=pass) break;
        ++*cursor;
        int id=b->slot/MESHES;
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
static void fullscreen(GLuint p,const Exposure *f) {
    uniforms(p,f); glBindVertexArray(quad); glDrawArrays(GL_TRIANGLES,0,3);
}
static void render_passes(const DrawList *d,bool indirect_light) {
    const Exposure *f=d->frame;
    size_t cursor=0;
    uniforms(shadow,f);
    // Some drivers specialize a scissored depth clear for the bound VAO.
    // Use the same empty layout whether or not the last frame included a HUD.
    glBindVertexArray(quad);
    bind_texture(0,stone); bind_texture(1,noise);
    glEnable(GL_DEPTH_TEST); glDepthFunc(GL_LESS); glDisable(GL_BLEND);
    glBindFramebuffer(GL_FRAMEBUFFER,shadowfb); glDepthRange(0,1); glClearDepth(1);
    glEnable(GL_POLYGON_OFFSET_FILL); glPolygonOffset(1.25f,2);
    glEnable(GL_SCISSOR_TEST);
    for (unsigned i=0;i<f->shadows;i++) {
        Crop c=d->clips[i];
        glViewport(c.x,c.y,c.w,c.h); glScissor(c.x,c.y,c.w,c.h);
        glClear(GL_DEPTH_BUFFER_BIT);
        glUniformMatrix3fv(glGetUniformLocation(shadow,"solar"),1,GL_FALSE,&c.light.a.x);
        glUniform1i(glGetUniformLocation(shadow,"cascade"),i);
        draw(d,shadow,i,&cursor);
    }
    glDisable(GL_SCISSOR_TEST); glDisable(GL_POLYGON_OFFSET_FILL);
    glBindFramebuffer(GL_FRAMEBUFFER,fbo); glViewport(0,0,w,h);
    // Floating reverse Z preserves millimetre offsets along the entire basin.
    // A 4.3 driver without clip control gets the same range via legacy NDC.
    if (zero_to_one) glClipControl(GL_LOWER_LEFT,GL_ZERO_TO_ONE);
    glDepthFunc(GL_GREATER); glClearDepth(0); glClear(GL_DEPTH_BUFFER_BIT);
    bind_texture(2,shadowtex);
    uniforms(scene,f);
    glUniform1i(glGetUniformLocation(scene,"numLights"),(GLint)d->nlights);
    if (d->nlights) glUniform4fv(glGetUniformLocation(scene,"lights"),(GLsizei)d->nlights*2,(const float*)d->lights);
    glUniform1i(glGetUniformLocation(scene,"cascade"),-1);
    glUniform1i(glGetUniformLocation(scene,"zeroToOne"),zero_to_one);
    draw(d,scene,4,&cursor);
    if (zero_to_one) glClipControl(GL_LOWER_LEFT,GL_NEGATIVE_ONE_TO_ONE);
    glDepthRange(0,1); glDepthFunc(GL_GEQUAL); fullscreen(sky,f);
    glDisable(GL_DEPTH_TEST);
    if (cursor<d->length) {
        glBindFramebuffer(GL_FRAMEBUFFER,steamfb);
        bind_texture(1,depth);
        uniforms(steam,f);
        glUniform1i(glGetUniformLocation(steam,"cascade"),-1);
        glEnable(GL_BLEND);
        draw(d,steam,5,&cursor);
        glDisable(GL_BLEND);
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
    }
    bind_texture(3,lighting);
    glUseProgram(post);
    glUniform1f(glGetUniformLocation(post,"victory"),f->age);
    glUniform1i(glGetUniformLocation(post,"indirectLight"),indirect_light);
    glUniform3f(glGetUniformLocation(post,"impulse"),f->hit,f->flash,f->burst);
    fullscreen(post,f);
}

// Compare the exact same geometry and camera without including disk I/O, shader
// warmup, presentation or the CPU simulation in the GPU time.
static void profile(const DrawList *d,int snapshot) {
    // Alternate paired samples to reduce GPU clock and concurrent-load bias.
    enum { SAMPLES=7, REPEATS=2 };
    GLuint query[2*SAMPLES];
    double times[2][SAMPLES];
    glGenQueries(2*SAMPLES,query);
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
    double direct=times[0][SAMPLES/2], full=times[1][SAMPLES/2];
    fprintf(stderr,"GPU %dx%d view %02d median: direct %.2f ms, + indirect %.2f ms (delta %+.2f ms)\n",
            w,h,snapshot,direct,full,full-direct);
}
void bl_render(const Exposure *f,const Crop *clips,size_t ncrops,const Lamp *lamps,size_t nlamps,
               const Incision *cuts,size_t ncuts,const Dispatch *runs,size_t nruns,
               const Command *work,size_t ncommands,int64_t snapshot) {
    mark_submission();
    resize(f->width,f->height);
    assert(ncrops==CASCADES && f->shadows<=CASCADES);
    for (unsigned i=0;i<ncrops;i++) {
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
    glBindBuffer(GL_DRAW_INDIRECT_BUFFER,commands);
    glBufferData(GL_DRAW_INDIRECT_BUFFER,ncommands*sizeof *work,work,GL_STREAM_DRAW);
    DrawList d={f,clips,lamps,nlamps,runs,nruns,work};
    if (snapshot>0 && getenv("BLOOM_PROFILE")) profile(&d,(int)snapshot);
    render_passes(&d,!getenv("BLOOM_DIRECT"));
}
