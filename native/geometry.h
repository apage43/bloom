#pragma once
#include <assert.h>
#include <stdlib.h>
#include "counts.h"

// Wire layouts from gpu.blood. The GL objects own their storage; never keep
// a pointer to a borrowed slice after a submit.
typedef struct { float x,y,z; } V;
typedef struct { V a,b,c,p; } Basis;
typedef struct { V p,n; float u,t; } Vertex;
typedef struct { Basis frame; V rgb; float surface,taper; } Instance;
typedef struct { V p; float r; V rgb; float power; } Lamp;
typedef struct { V center; float inverse; V right; float radius; V up; float pad; } Incision;
typedef struct {
    Basis camera,sun;
    V center;
    float focal,time,garden,front,hit,flash,burst,age,lift;
    int32_t title,width,height;
    uint32_t shadows;
    float sheltered,unfurl;
    int32_t stirred;
    float stirs[48][4];
} Exposure;
typedef struct { int32_t x,y,w,h; float u,v,width,height; Basis light; } Crop;
typedef struct { uint32_t pass,slot,mesh,first,count,kind; } Dispatch;
typedef struct { GLuint count,instances,index,base_vertex,first; } Command;
typedef struct {
    const Exposure *frame;
    const Crop *clips;
    const Lamp *lights;
    size_t nlights;
    const Dispatch *batches;
    size_t length;
    const Command *work;
} DrawList;
// The same sizes stand on the Blood side; matched_tests.blood reads these lines.
_Static_assert(sizeof(Vertex)==32,"");
_Static_assert(sizeof(Instance)==68,"");
_Static_assert(sizeof(Lamp)==32,"");
_Static_assert(sizeof(Incision)==48,"");
_Static_assert(sizeof(Exposure)==940,"");
_Static_assert(sizeof(Crop)==80,"");
_Static_assert(sizeof(Dispatch)==24,"");
_Static_assert(sizeof(Command)==20,"");
static bool moves(unsigned slot) { return slot/MESHES==MOVING || slot/MESHES==GROWING; }
static struct { GLuint vao,buffer; } streams[LAYERS*MESHES];

static void attribute(GLuint loc,int size,int stride,size_t offset,int divisor) {
    glEnableVertexAttribArray(loc);
    glVertexAttribPointer(loc,size,GL_FLOAT,GL_FALSE,stride,(void*)offset);
    glVertexAttribDivisor(loc,divisor);
}
void bl_mesh(uint64_t k,const Vertex *vertices,size_t nv,const uint16_t *indices,size_t ni) {
    assert(k<MESHES);
    dump_mesh(k,vertices,nv*sizeof(Vertex),indices,ni*sizeof(uint16_t));
    GLuint mesh,idx;
    glGenBuffers(1,&mesh); glGenBuffers(1,&idx);
    glBindBuffer(GL_ARRAY_BUFFER,mesh);
    glBufferData(GL_ARRAY_BUFFER,nv*sizeof(Vertex),vertices,GL_STATIC_DRAW);
    for (int l=0;l<LAYERS;l++) {
        int slot=l*MESHES+(int)k;
        glGenVertexArrays(1,&streams[slot].vao);
        glBindVertexArray(streams[slot].vao);
        glBindBuffer(GL_ELEMENT_ARRAY_BUFFER,idx);
        if (!l) glBufferData(GL_ELEMENT_ARRAY_BUFFER,ni*sizeof(uint16_t),indices,GL_STATIC_DRAW);
        glBindBuffer(GL_ARRAY_BUFFER,mesh);
        attribute(0,3,sizeof(Vertex),0,0);
        attribute(1,3,sizeof(Vertex),sizeof(V),0);
        attribute(8,2,sizeof(Vertex),2*sizeof(V),0);
        glGenBuffers(1,&streams[slot].buffer);
        glBindBuffer(GL_ARRAY_BUFFER,streams[slot].buffer);
        for (int i=0;i<5;i++) attribute(2+i,3,sizeof(Instance),i*sizeof(V),1);
        attribute(7,2,sizeof(Instance),5*sizeof(V),1);
    }
}
void bl_instances(uint64_t slot,int64_t fixed,const Instance *items,size_t count) {
    assert(slot<LAYERS*MESHES);
    dump_instances(slot,fixed,items,count*sizeof(Instance));
    glBindBuffer(GL_ARRAY_BUFFER,streams[slot].buffer);
    glBufferData(GL_ARRAY_BUFFER,count*sizeof(Instance),items,fixed?GL_STATIC_DRAW:GL_STREAM_DRAW);
}
