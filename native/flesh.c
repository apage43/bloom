#include "host.h"
#include "flesh.h"
#include <stdio.h>
#include <stdlib.h>
#include <assert.h>
#include <string.h>
#include <math.h>

// The last band is out of sight and only throws shadows.
// The skin has no vertex data. A patch is one instance over an index grid;
// its neighbours and animal are read from storage buffers 2 to 7 and 11, its shape
// from 8, where one compute step has solved it for every pass, and what each
// square of it lies near from 9.
enum { BANDS=6, SEEN=5, STORES=7 };
static const GLint grids[BANDS][2]={{64,56},{36,32},{22,20},{14,12},{9,7},{9,7}};
static GLuint surface[SKINS],caster,veil,marker,marked,shaper,sorter,finder,mender,shapes,cells,vao[BANDS],stores[STORES];
// What the veil writes for each pixel: where on which patch it lies.
static GLuint page,slate,sheets[2],busy,laid,ground;
// The same for the nearest loose square, before anyone has solved it.
int shows; // the sort of skin in hand: SHOWS in flesh.frag
static GLuint next,loose[2],fore,tried,won;
static GLuint picker,rest,gatherer,between,solver,edger,counter,layer,squares,orders,asking,others,none;
static GLint screen[2],sheet_wide,sheet_high; // what is drawn now, and the most there is room for
enum { ORDERS=20 }; // as in flesh_round.glsl
enum { TILE=32 }; // as in flesh_tile.vert
static GLint starts[BANDS];
static size_t room;
enum { LISTS=16384,LIST=32 }; // lists that flesh_mend.comp may make, and words in each, behind the cells
static uint32_t bands[BANDS+1];
static size_t indices[BANDS];

static void make_room(size_t corners);
void flesh_init(void) {
    const char *vert[]={"flesh_cells.glsl","flesh.glsl","flesh.vert"};
    const char *thin[]={"flesh_cells.glsl","flesh.glsl","flesh_rule.glsl","flesh_veil.frag"};
    const char *dark[]={"flesh_depth.frag"};
    const char *full[]={"flesh_tile.vert"},*skin[]={"flesh_page.glsl","lit.frag","flesh_cells.glsl","flesh.glsl","flesh_cut.glsl","flesh.frag"};
    for (shows=SKINS-1;shows>=0;shows--) surface[shows]=assemble(full,1,skin,6);
    shows=0;
    veil=assemble(vert,3,thin,4);
    const char *free_[]={"flesh_cells.glsl","flesh.glsl","flesh_loose.vert"},*first[]={"flesh_cells.glsl","flesh.glsl","flesh_rule.glsl","flesh_loose.frag"};
    picker=assemble(free_,3,first,4);
    const char *also[]={"flesh_cells.glsl","flesh.glsl","flesh_rule.glsl","flesh_round.glsl","flesh_others.frag"};
    rest=assemble(free_,3,also,5);
    const char *gather[]={"flesh_cells.glsl","flesh.glsl","flesh_rule.glsl","flesh_round.glsl","flesh_loose.glsl","flesh_tiles.glsl","flesh_hand.glsl","flesh_gather.comp"};
    gatherer=assemble(gather,8,NULL,0);
    const char *put_off[]={"flesh.glsl","flesh_round.glsl","flesh_tiles.glsl","flesh_hand.glsl","flesh_between.comp"};
    between=assemble(put_off,5,NULL,0);
    const char *mark[]={"flesh.glsl","flesh_tiles.glsl","flesh_mark.comp"};
    marker=assemble(mark,3,NULL,0);
    glGenBuffers(1,&marked);
    const char *work[]={"flesh_field.glsl","flesh_cells.glsl","flesh.glsl","flesh_cut.glsl","flesh_rule.glsl","flesh_round.glsl","flesh_loose.glsl","flesh_solve.comp"};
    solver=assemble(work,8,NULL,0);
    const char *edge[]={"flesh_field.glsl","flesh_cells.glsl","flesh.glsl","flesh_cut.glsl","flesh_round.glsl","flesh_loose.glsl","flesh_edge.comp"};
    edger=assemble(edge,7,NULL,0);
    const char *count[]={"flesh_round.glsl","flesh_count.comp"};
    counter=assemble(count,2,NULL,0);
    const char *sheet[]={"flesh_tile.vert"},*down[]={"flesh_lay.frag"};
    layer=assemble(sheet,1,down,1);
    glGenBuffers(1,&squares); glGenBuffers(1,&orders); glGenBuffers(1,&asking); glGenBuffers(1,&others); glGenVertexArrays(1,&none);
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,orders);
    glBufferData(GL_SHADER_STORAGE_BUFFER,ORDERS*sizeof(uint32_t),NULL,GL_DYNAMIC_COPY);
    caster=assemble(vert,3,dark,1);
    const char *solve[]={"flesh.glsl","flesh_shape.comp"};
    shaper=assemble(solve,2,NULL,0);
    const char *sort[]={"flesh.glsl","flesh_cell.comp"};
    sorter=assemble(sort,2,NULL,0);
    glGenBuffers(1,&cells);
    const char *mend[]={"flesh_keep.glsl","flesh_cells.glsl","flesh.glsl","flesh_tiles.glsl","flesh_mend.comp"};
    mender=assemble(mend,5,NULL,0);
    const char *find[]={"flesh_search.glsl","flesh.glsl","flesh_near.comp"};
    finder=assemble(find,3,NULL,0);
    glGenBuffers(1,&shapes);
    glGenBuffers(STORES,stores);
    make_room(262144);
    glGenVertexArrays(BANDS,vao);
    for (int k=0;k<BANDS;k++) {
        int cols=grids[k][0],rows=grids[k][1];
        indices[k]=(size_t)cols*rows*6;
        uint16_t *index=malloc(indices[k]*sizeof *index),*at=index;
        for (int j=0;j<rows;j++) for (int i=0;i<cols;i++) {
            int a=j*(cols+1)+i,b=a+cols+1;
            // Both end on b+1, whose list they share.
            *at++=a; *at++=a+1; *at++=b+1;
            *at++=b; *at++=a; *at++=b+1;
        }
        GLuint buffer;
        glGenBuffers(1,&buffer);
        glBindVertexArray(vao[k]);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER,buffer);
        glBufferData(GL_ELEMENT_ARRAY_BUFFER,indices[k]*sizeof *index,index,GL_STATIC_DRAW);
        free(index);
    }
    glBindVertexArray(0);
}
static GLsizei tiles(void) { return ((screen[0]+TILE-1)/TILE)*((screen[1]+TILE-1)/TILE); }
static void sheet(GLuint *tex,GLenum format) {
    glDeleteTextures(1,tex); glGenTextures(1,tex);
    glBindTexture(GL_TEXTURE_2D,*tex);
    glTexStorage2D(GL_TEXTURE_2D,1,format,sheet_wide,sheet_high);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_NEAREST);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_NEAREST);
}
// Room on every sheet for a picture as large as this. A smaller one is drawn in
// their lower left corner: each pixel is only ever looked up by its number.
void flesh_resize(int w,int h) {
    static const GLenum both[2]={GL_COLOR_ATTACHMENT0,GL_COLOR_ATTACHMENT1};
    if (!page) { glGenFramebuffers(1,&page); glGenFramebuffers(1,&slate); glGenBuffers(1,&busy); }
    screen[0]=sheet_wide=w; screen[1]=sheet_high=h;
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,busy);
    glBufferData(GL_SHADER_STORAGE_BUFFER,tiles()*sizeof(uint32_t),NULL,GL_DYNAMIC_COPY);
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,marked);
    glBufferData(GL_SHADER_STORAGE_BUFFER,(8+tiles())*sizeof(uint32_t),NULL,GL_DYNAMIC_COPY);
    glBindFramebuffer(GL_FRAMEBUFFER,page);
    for (int i=0;i<2;i++) {
        sheet(sheets+i,i?GL_RG32UI:GL_RGBA32UI);
        glFramebufferTexture2D(GL_FRAMEBUFFER,both[i],GL_TEXTURE_2D,sheets[i],0);
    }
    glDrawBuffers(2,both);
    sheet(&laid,GL_DEPTH_COMPONENT32F); sheet(&fore,GL_DEPTH_COMPONENT32F); sheet(&tried,GL_R32F); sheet(&won,GL_R32UI);
    glBindFramebuffer(GL_FRAMEBUFFER,slate);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_COLOR_ATTACHMENT0,GL_TEXTURE_2D,tried,0);
    if (!next) glGenFramebuffers(1,&next);
    glBindFramebuffer(GL_FRAMEBUFFER,next);
    for (int i=0;i<2;i++) {
        sheet(loose+i,i?GL_RG32UI:GL_RGBA32UI);
        glFramebufferTexture2D(GL_FRAMEBUFFER,both[i],GL_TEXTURE_2D,loose[i],0);
    }
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,fore,0);
    glDrawBuffers(2,both);
    assert(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE);
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,asking);
    glBufferData(GL_SHADER_STORAGE_BUFFER,(size_t)w*h*sizeof(uint32_t),NULL,GL_DYNAMIC_COPY);
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,others);
    glBufferData(GL_SHADER_STORAGE_BUFFER,(size_t)w*h/4*8*sizeof(uint32_t),NULL,GL_DYNAMIC_COPY);
}
// Which picture is drawn next: its size and its depth.
void flesh_canvas(int w,int h,GLuint depth) {
    assert(w<=sheet_wide && h<=sheet_high);
    screen[0]=w; screen[1]=h; ground=depth;
    glBindFramebuffer(GL_FRAMEBUFFER,page);
    glFramebufferTexture2D(GL_FRAMEBUFFER,GL_DEPTH_ATTACHMENT,GL_TEXTURE_2D,depth,0);
    assert(glCheckFramebufferStatus(GL_FRAMEBUFFER)==GL_FRAMEBUFFER_COMPLETE);
}
static void store(int i,const void *data,size_t bytes) {
    static const char empty[256];
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,stores[i]);
    glBufferData(GL_SHADER_STORAGE_BUFFER,bytes?bytes:sizeof empty,bytes?data:empty,GL_STREAM_DRAW);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,i<6?2+i:11,stores[i]);
}
// The same tissues again, laid out for the one question every pass asks a
// thousand times over: how far is this point from that skin? All that does
// not depend on the point is settled here (see `solid` in flesh.glsl).
typedef struct { float a[4],b[4],c[4],ra[4],rb[4],rc[4],tone[4],more[4]; } Strand;
typedef struct { float a[4],b[4],c[4],d[4]; } Lean;
static float dot3(const float *p,const float *q) { return p[0]*q[0]+p[1]*q[1]+p[2]*q[2]; }
static Lean lean(const Strand *f) {
    Lean g;
    for (int i=0;i<3;i++) g.a[i]=f->a[i];
    float k=fmaxf(1e-5f,f->c[3]);
    g.d[3]=f->more[0]==1.f?-k:k;
    if (f->a[3]==0) {
        // An ellipsoid: the turn into its own frame, over its radii.
        const float *q=f->c,w=sqrtf(fmaxf(0,1-dot3(q,q)));
        float *rows[3]={g.b,g.c,g.d};
        for (int j=0;j<3;j++) {
            float e[3]={j==0,j==1,j==2},u[3],v[3];
            for (int i=0;i<3;i++) u[i]=q[(i+1)%3]*e[(i+2)%3]-q[(i+2)%3]*e[(i+1)%3]-w*e[i];
            for (int i=0;i<3;i++) v[i]=e[i]+2*(q[(i+1)%3]*u[(i+2)%3]-q[(i+2)%3]*u[(i+1)%3]);
            for (int i=0;i<3;i++) rows[i][j]=v[i]/f->b[i];
        }
        g.a[3]=0; g.b[3]=g.c[3]=0;
        return g;
    }
    // A limb: its axis as a polynomial. Negative girth says it is straight.
    float chord[3],bow[3];
    for (int i=0;i<3;i++) {
        chord[i]=f->c[i]-f->a[i];
        g.b[i]=2*(f->b[i]-f->a[i]);
        bow[i]=2*f->b[i]-f->a[i]-f->c[i];
        g.c[i]=-bow[i];
    }
    float long2=dot3(chord,chord);
    for (int i=0;i<3;i++) g.d[i]=chord[i]/fmaxf(1e-9f,long2);
    g.a[3]=dot3(bow,bow)<1e-4f*long2?-f->a[3]:f->a[3];
    g.b[3]=f->b[3]-f->a[3]; g.c[3]=f->more[1];
    return g;
}
static void timed(int pass,void (*work)(int));
bool flesh_quiet;
static void solve(int pass);
static void search(int pass);
static GLint widest;
static float gaze[3];
void bl_flesh(const void *strands,size_t ns,const void *pelts,size_t np,const void *patches,size_t nq,
              int64_t most,float x,float y,float z,const void *gashes,size_t ng,const void *reaches,size_t nr,const uint32_t *ends,size_t ne) {
    assert(ne==BANDS+1);
    for (int i=0;i<=BANDS;i++) bands[i]=ends[i];
    if (!nq) return;
    pace_begin();
    static int tell=-1; if (tell<0) { const char *ask=getenv("BLOOM_PROFILE"); tell=ask && strcmp(ask,"frame"); }
    if (tell) fprintf(stderr,"cloth strands %zu patches %zu: %u %u %u %u %u, unseen %u\n",ns,nq,bands[1]-bands[0],bands[2]-bands[1],bands[3]-bands[2],bands[4]-bands[3],bands[5]-bands[4],bands[6]-bands[5]);
    store(0,strands,ns*32*sizeof(float)); store(1,pelts,np*36*sizeof(float));
    store(2,patches,nq*4*sizeof(uint32_t)); store(3,NULL,nq*(size_t)most*sizeof(uint32_t));
    store(4,gashes,ng*16*sizeof(float)); store(5,reaches,nr*8*sizeof(float));
    static Lean *thin; static size_t wide;
    if (ns>wide) { wide=ns*2; thin=realloc(thin,wide*sizeof *thin); assert(thin); }
    for (size_t i=0;i<ns;i++) thin[i]=lean((const Strand *)strands+i);
    store(6,thin,ns*sizeof *thin);
    widest=(GLint)most;
    gaze[0]=x; gaze[1]=y; gaze[2]=z;
    timed(FLESH_NEAR,search); timed(FLESH_SHAPE,solve); timed(FLESH_CELL,solve);
}
bool flesh_present(void) { return bands[BANDS]>0; }
GLuint flesh_program(int pass) { return pass==FLESH_SHADOW?caster:pass==FLESH_VEIL?veil:pass==FLESH_NEAR?finder:pass==FLESH_SHAPE?shaper:pass==FLESH_CELL?sorter:pass==FLESH_MEND?mender:pass==FLESH_LOOSE?picker:pass==FLESH_OTHERS?rest:pass==FLESH_MARK?marker:surface[shows]; }
static void wrap(int pass);
static void spread(GLuint p,int band);
// Under BLOOM_PROFILE each pass reports its own time on the card, unless
// only whole frames were asked for (BLOOM_PROFILE=frame; asking slows them) or
// someone is timing the whole frame: such timers cannot be nested.
static void timed(int pass,void (*work)(int)) {
    static int on=-1; static GLuint query;
    if (on<0) { const char *ask=getenv("BLOOM_PROFILE"); on=ask && strcmp(ask,"frame") && strcmp(ask,"pass") && strcmp(ask,"tally"); if (on) glGenQueries(1,&query); }
    if (!on || flesh_quiet) { work(pass); return; }
    GLuint64 ns=0;
    glBeginQuery(GL_TIME_ELAPSED,query);
    work(pass);
    glEndQuery(GL_TIME_ELAPSED);
    glGetQueryObjectui64v(query,GL_QUERY_RESULT,&ns);
    fprintf(stderr,"flesh %s %.3f\n",pass==FLESH_SHADOW?"shadow":pass==FLESH_VEIL?"veil":pass==FLESH_NEAR?"near":pass==FLESH_SHAPE?"shape":pass==FLESH_CELL?"cell":pass==FLESH_MEND?"mend":"skin",ns*1e-6);
}
static void keep(GLuint from,GLuint to) { glCopyImageSubData(from,GL_TEXTURE_2D,0,0,0,0,to,GL_TEXTURE_2D,0,0,0,0,screen[0],screen[1],1); }
static void show(int unit,GLuint tex) { glActiveTexture(GL_TEXTURE0+unit); glBindTexture(GL_TEXTURE_2D,tex); }
static void put(GLuint p,const char *name,int value) { glUniform1i(glGetUniformLocation(p,name),value); }
static void ask(GLuint p) { glUseProgram(p); put(p,"room",screen[0]*screen[1]); glUniform2iv(glGetUniformLocation(p,"screen"),1,screen); }
static void count(int stage) {
    ask(counter); put(counter,"stage",stage);
    glDispatchCompute(1,1,1);
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT|GL_COMMAND_BARRIER_BIT);
}
static void loose_squares(GLuint p) {
    glUseProgram(p); glBindVertexArray(none);
    glEnable(GL_CULL_FACE); glEnable(GL_POLYGON_OFFSET_FILL); glPolygonOffset(-1.5f,-8.f);
    glDrawArraysIndirect(GL_TRIANGLES,(void*)(4*sizeof(uint32_t)));
    glDisable(GL_POLYGON_OFFSET_FILL); glDisable(GL_CULL_FACE);
}
static void solved(int kind,int group,int late) {
    ask(solver); put(solver,"kind",kind); put(solver,"late",late); glUniform3fv(glGetUniformLocation(solver,"eye"),1,gaze);
    glDispatchComputeIndirect((GLintptr)((8+4*group)*sizeof(uint32_t)));
}
// Closed skin first; it is only copied. Then the loose squares, a little behind
// where they lie. They are dear and lie many deep, so nobody solves one that
// is out of sight: the nearest at each pixel is found first and solved alone.
// Only where it has nothing behind it are the others there looked at.
static const GLuint nobody[4]={0,0,0,~0u};
// Which tiles of the screen there can be skin in, for all that follows.
static void mark(void) {
    static const uint32_t none=0,head[8]={0,TILE*TILE/64,1,0,0,TILE*TILE/128,1,0};
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,busy);
    glClearBufferData(GL_SHADER_STORAGE_BUFFER,GL_R32UI,GL_RED_INTEGER,GL_UNSIGNED_INT,&none);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,10,busy);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,16,marked);
    glBufferSubData(GL_SHADER_STORAGE_BUFFER,0,sizeof head,head);
    glUseProgram(marker);
    glUniform2iv(glGetUniformLocation(marker,"screen"),1,screen);
    for (int k=0;k<SEEN;k++) spread(marker,k);
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT|GL_COMMAND_BARRIER_BIT);
}
static void each_tile(int pixels) {
    glBindBuffer(GL_DISPATCH_INDIRECT_BUFFER,marked);
    glDispatchComputeIndirect(pixels==128?4*sizeof(uint32_t):0);
}
static void on_tiles(GLuint p,GLuint found) {
    glUniform2iv(glGetUniformLocation(p,"screen"),1,screen);
    glUniform1ui(glGetUniformLocation(p,"found"),found);
    glBindVertexArray(none);
    glDrawArraysInstanced(GL_TRIANGLE_STRIP,0,4,tiles());
}
static void halves(GLuint p,int late) {
    ask(p); put(p,"late",late); glUniform3fv(glGetUniformLocation(p,"eye"),1,gaze);
    each_tile(64);
    glBindBuffer(GL_DISPATCH_INDIRECT_BUFFER,orders);
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT|GL_SHADER_IMAGE_ACCESS_BARRIER_BIT);
}
static void cover(int pass) {
    glBindFramebuffer(GL_FRAMEBUFFER,page);
    glClearBufferuiv(GL_COLOR,0,nobody);
    wrap(pass);
    lap("v:closed");
    mark();
    keep(ground,laid); keep(ground,fore);
    glBindFramebuffer(GL_FRAMEBUFFER,slate);
    glClearBufferfv(GL_COLOR,0,(const float[4]){0});
    for (int i=0;i<2;i++) glBindImageTexture(i,sheets[i],0,GL_FALSE,0,GL_READ_WRITE,i?GL_RG32UI:GL_RGBA32UI);
    glBindImageTexture(2,tried,0,GL_FALSE,0,GL_READ_WRITE,GL_R32F);
    glBindImageTexture(3,won,0,GL_FALSE,0,GL_READ_WRITE,GL_R32UI);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,14,asking);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,15,others);
    glBindBuffer(GL_DISPATCH_INDIRECT_BUFFER,orders);
    // The rest of the scene draws from a buffer of its own.
    GLint before; glGetIntegerv(GL_DRAW_INDIRECT_BUFFER_BINDING,&before);
    glBindBuffer(GL_DRAW_INDIRECT_BUFFER,orders);
    show(5,fore); show(6,loose[0]); show(7,laid); show(8,loose[1]);
    count(0);
    glBindFramebuffer(GL_FRAMEBUFFER,next);
    loose_squares(picker);
    lap("v:pick");
    // Close by, only one pixel in four, and those that lie between them after that.
    for (int late=0;late<2;late++) {
        halves(late?between:gatherer,0);
        count(1);
        if (!late) solved(0,0,late);
        solved(1,1,late);
        glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT|GL_SHADER_IMAGE_ACCESS_BARRIER_BIT);
        lap(late?"v:rest":"v:torn");
        if (!late) count(4);
    }
    count(2);
    // Against the closed skin alone, and leaving no mark on it.
    glBindFramebuffer(GL_FRAMEBUFFER,page);
    glColorMask(0,0,0,0); glDepthMask(0);
    ask(rest); loose_squares(rest);
    glDepthMask(1);
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT);
    count(3);
    lap("v:others");
    solved(2,0,0);
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT|GL_SHADER_IMAGE_ACCESS_BARRIER_BIT);
    lap("v:known");
    count(5);
    solved(4,0,0);
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT|GL_SHADER_IMAGE_ACCESS_BARRIER_BIT);
    count(6);
    solved(3,0,0);
    glMemoryBarrier(GL_SHADER_IMAGE_ACCESS_BARRIER_BIT);
    lap("v:again");
    count(4);
    halves(between,1);
    count(1);
    ask(edger); glUniform3fv(glGetUniformLocation(edger,"eye"),1,gaze);
    glDispatchComputeIndirect(12*sizeof(uint32_t));
    glMemoryBarrier(GL_SHADER_IMAGE_ACCESS_BARRIER_BIT);
    lap("v:edge");
    glUseProgram(layer);
    glDepthFunc(GL_ALWAYS); on_tiles(layer,1); glDepthFunc(GL_GREATER);
    glColorMask(1,1,1,1);
    glActiveTexture(GL_TEXTURE0);
    glBindBuffer(GL_DRAW_INDIRECT_BUFFER,(GLuint)before);
    glMemoryBarrier(GL_TEXTURE_FETCH_BARRIER_BIT|GL_FRAMEBUFFER_BARRIER_BIT|GL_SHADER_IMAGE_ACCESS_BARRIER_BIT);
    keep(ground,laid);
}
static void mend(int pass) {
    glUseProgram(flesh_program(pass));
    glUniform3fv(glGetUniformLocation(flesh_program(pass),"eye"),1,gaze);
    glUniform2iv(glGetUniformLocation(flesh_program(pass),"screen"),1,screen);
    glUniform1ui(glGetUniformLocation(flesh_program(pass),"spare"),(GLuint)room*16); glUniform1ui(glGetUniformLocation(flesh_program(pass),"most"),LISTS);
    glActiveTexture(GL_TEXTURE7); glBindTexture(GL_TEXTURE_2D,laid);
    glActiveTexture(GL_TEXTURE5); glBindTexture(GL_TEXTURE_2D,ground); glActiveTexture(GL_TEXTURE0);
    for (int i=0;i<2;i++) glBindImageTexture(i,sheets[i],0,GL_FALSE,0,GL_READ_WRITE,i?GL_RG32UI:GL_RGBA32UI);
    each_tile(128);
    glMemoryBarrier(GL_TEXTURE_FETCH_BARRIER_BIT|GL_FRAMEBUFFER_BARRIER_BIT|GL_SHADER_STORAGE_BARRIER_BIT);
}
static void shade(int pass) {
    for (int i=0;i<2;i++) { glActiveTexture(GL_TEXTURE5+i); glBindTexture(GL_TEXTURE_2D,sheets[i]); }
    glActiveTexture(GL_TEXTURE0);
    on_tiles(flesh_program(pass),4u<<shows);
}
void flesh_draw(int pass) { timed(pass,pass==FLESH_SHADOW?wrap:pass==FLESH_VEIL?cover:pass==FLESH_MEND?mend:shade); }
static void search(int pass) {
    GLuint p=flesh_program(pass);
    glUseProgram(p);
    glUniform1i(glGetUniformLocation(p,"total"),(GLint)bands[BANDS]);
    glUniform1i(glGetUniformLocation(p,"most"),widest);
    glDispatchCompute((bands[BANDS]+7)/8,1,1);
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT);
}
// Growing these in the middle of a fight is a hitch. The most any fight so far
// has asked for is 179404, at the dam.
static void make_room(size_t corners) {
    room=corners;
    const struct { GLuint buffer; int words; } all[]={{shapes,4},{cells,16},{squares,2}};
    for (int i=0;i<3;i++) {
        glBindBuffer(GL_SHADER_STORAGE_BUFFER,all[i].buffer);
        glBufferData(GL_SHADER_STORAGE_BUFFER,(room*all[i].words+(i==1?LISTS*LIST:0))*sizeof(uint32_t),NULL,GL_DYNAMIC_COPY);
        // Written to once, or the driver leaves finding the memory to the first animal.
        glClearBufferData(GL_SHADER_STORAGE_BUFFER,GL_R32UI,GL_RED_INTEGER,GL_UNSIGNED_INT,NULL);
    }
}
// One step over every corner of every patch of one band.
static void spread(GLuint p,int k) {
    int total=(int)(bands[k+1]-bands[k])*(grids[k][0]+1)*(grids[k][1]+1);
    if (!total) return;
    put(p,"base",(GLint)bands[k]); put(p,"start",starts[k]); put(p,"total",total);
    glUniform2iv(glGetUniformLocation(p,"grid"),1,grids[k]);
    glDispatchCompute((GLuint)(total+63)/64,1,1);
}
static void solve(int pass) {
    GLuint p=flesh_program(pass);
    size_t need=0;
    for (int k=0;k<BANDS;k++) {
        starts[k]=(GLint)need;
        need+=(size_t)(bands[k+1]-bands[k])*(grids[k][0]+1)*(grids[k][1]+1);
    }
    if (need>room) make_room(need+need/2);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,8,shapes);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,9,cells);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,12,squares);
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,13,orders);
    static const uint32_t zero[4]={0};
    if (pass==FLESH_CELL) glBufferSubData(GL_SHADER_STORAGE_BUFFER,0,sizeof zero,zero);
    glUseProgram(p);
    glUniform3fv(glGetUniformLocation(p,"eye"),1,gaze);
    for (int k=0;k<(pass==FLESH_SHAPE?BANDS:SEEN);k++) {
        put(p,"shade",k<SEEN);
        spread(p,k);
    }
    glMemoryBarrier(GL_SHADER_STORAGE_BARRIER_BIT);
}
static void wrap(int pass) {
    GLuint p=flesh_program(pass);
    GLint grid=glGetUniformLocation(p,"grid"),base=glGetUniformLocation(p,"base"),start=glGetUniformLocation(p,"start");
    glEnable(GL_CULL_FACE);
    for (int k=0;k<(pass==FLESH_SHADOW?BANDS:SEEN);k++) {
        GLsizei n=(GLsizei)(bands[k+1]-bands[k]);
        if (!n) continue;
        glUniform2iv(grid,1,grids[k]);
        glUniform1i(start,starts[k]);
        glUniform1i(base,(GLint)bands[k]);
        glBindVertexArray(vao[k]);
        glDrawElementsInstanced(GL_TRIANGLES,(GLsizei)indices[k],GL_UNSIGNED_SHORT,0,n);
    }
    glDisable(GL_CULL_FACE);
}
// BLOOM_PROFILE=tally: how many pixels were solved in the last frame.
void flesh_tally(void) {
    GLuint n[ORDERS];
    if (!flesh_present()) return;
    glMemoryBarrier(GL_BUFFER_UPDATE_BARRIER_BIT);
    glBindBuffer(GL_SHADER_STORAGE_BUFFER,orders);
    glGetBufferSubData(GL_SHADER_STORAGE_BUFFER,0,sizeof n,n);
    fprintf(stderr,"tally squares %u failed %u behind %u whole %u torn %u worst %u\n",n[0],n[1],n[2],n[16],n[17],n[3]);
}
// See rehearse() in render.c: called with a dispatch and a draw of nothing bound.
void flesh_rehearse(void) {
    const GLuint sums[]={gatherer,between,solver,edger,counter,shaper,sorter,finder,mender,marker};
    for (int i=0;i<10;i++) { glUseProgram(sums[i]); glDispatchComputeIndirect(0); }
    glBindVertexArray(none);
    glBindFramebuffer(GL_FRAMEBUFFER,page);
    glUseProgram(veil); glDrawArraysIndirect(GL_TRIANGLES,NULL);
    glUseProgram(layer); glDrawArraysIndirect(GL_TRIANGLES,NULL);
    glBindFramebuffer(GL_FRAMEBUFFER,next);
    glUseProgram(picker); glDrawArraysIndirect(GL_TRIANGLES,NULL);
    glUseProgram(rest); glDrawArraysIndirect(GL_TRIANGLES,NULL);
    // Mending costs the driver most, and being asked is not enough for it: it
    // is done once in earnest, on a sheet with nobody on it.
    glBindFramebuffer(GL_FRAMEBUFFER,page);
    glClearBufferuiv(GL_COLOR,0,nobody);
    uint32_t *every=malloc((8+tiles())*sizeof *every);
    assert(every);
    every[0]=every[4]=tiles(); every[1]=TILE*TILE/64; every[5]=TILE*TILE/128; every[2]=every[6]=1; every[3]=every[7]=0;
    for (int i=0;i<tiles();i++) every[8+i]=i;
    glBindBufferBase(GL_SHADER_STORAGE_BUFFER,10,busy); glBindBufferBase(GL_SHADER_STORAGE_BUFFER,16,marked);
    glBufferSubData(GL_SHADER_STORAGE_BUFFER,0,(8+tiles())*sizeof *every,every);
    free(every);
    mend(FLESH_MEND);
    glBindFramebuffer(GL_FRAMEBUFFER,0); glBindVertexArray(0);
}
