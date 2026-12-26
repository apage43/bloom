#include "host.h"
#include <SDL3_ttf/SDL_ttf.h>
#include <fontconfig/fontconfig.h>
#include <stdio.h>
#include <stdlib.h>
#include <assert.h>
#include <string.h>

// A clear border lets the fragment shader resolve a soft shadow in the same
// pass as each letter, even against the white flats. Six atlas rows per face.
enum { ATLAS=2048, EM=64, PAD=8 };
typedef struct { float u,v,w,h,advance; } Glyph;
typedef struct { float x,y,u,v,r,g,b,a,fill,phase; } UI;
_Static_assert(sizeof(Glyph)==20,"");
_Static_assert(sizeof(UI)==40,"");
static Glyph glyphs[3][128];
static int count;
static GLuint vao,buffer,shader,atlas;

static void font(SDL_Surface *sheet,int slot,const char *request) {
    FcPattern *pattern=FcNameParse((FcChar8*)request);
    FcConfigSubstitute(NULL,pattern,FcMatchPattern); FcDefaultSubstitute(pattern);
    FcResult result;
    FcPattern *match=FcFontMatch(NULL,pattern,&result);
    FcChar8 *path;
    if (!match || FcPatternGetString(match,FC_FILE,0,&path)!=FcResultMatch) {
        fprintf(stderr,"Font unavailable: %s\n",request); exit(1);
    }
    TTF_Font *f=TTF_OpenFont((const char*)path,EM);
    if (!f) { fprintf(stderr,"TTF: %s\n",SDL_GetError()); exit(1); }
    FcPatternDestroy(match); FcPatternDestroy(pattern);
    for (int c=32;c<=126;c++) {
        char txt[2]={(char)c,0};
        SDL_Surface *s=TTF_RenderText_Blended(f,txt,1,(SDL_Color){255,255,255,255});
        if (!s) { fprintf(stderr,"Glyph %d: %s\n",c,SDL_GetError()); exit(1); }
        int x=(c-32)%16*128, y=(slot*6+(c-32)/16)*112;
        SDL_Rect dst={x+PAD,y+PAD,s->w,s->h};
        SDL_SetSurfaceBlendMode(s,SDL_BLENDMODE_NONE); SDL_BlitSurface(s,NULL,sheet,&dst);
        int advance=s->w;
        TTF_GetGlyphMetrics(f,c,NULL,NULL,NULL,NULL,&advance);
        glyphs[slot][c]=(Glyph){x,y,s->w+2*PAD,s->h+2*PAD,advance};
        SDL_DestroySurface(s);
    }
    TTF_CloseFont(f);
}
void ui_init(void) {
    if (!TTF_Init()) { fprintf(stderr,"TTF: %s\n",SDL_GetError()); exit(1); }
    SDL_Surface *sheet=SDL_CreateSurface(ATLAS,ATLAS,SDL_PIXELFORMAT_RGBA32);
    SDL_FillSurfaceRect(sheet,NULL,0);
    font(sheet,0,"Liberation Sans:style=Bold");
    font(sheet,1,"Noto Sans:style=Light");
    font(sheet,2,"Nimbus Sans Narrow:style=Bold");
    glGenTextures(1,&atlas); glBindTexture(GL_TEXTURE_2D,atlas);
    glTexImage2D(GL_TEXTURE_2D,0,GL_RGBA8,ATLAS,ATLAS,0,GL_RGBA,GL_UNSIGNED_BYTE,sheet->pixels);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MIN_FILTER,GL_LINEAR_MIPMAP_LINEAR);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_MAG_FILTER,GL_LINEAR); glGenerateMipmap(GL_TEXTURE_2D);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_S,GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D,GL_TEXTURE_WRAP_T,GL_CLAMP_TO_EDGE);
    SDL_DestroySurface(sheet); TTF_Quit();
    shader=program("ui.vert","ui.frag");
    glGenVertexArrays(1,&vao); glBindVertexArray(vao);
    glGenBuffers(1,&buffer); glBindBuffer(GL_ARRAY_BUFFER,buffer);
    glVertexAttribPointer(0,4,GL_FLOAT,GL_FALSE,sizeof(UI),NULL);
    glVertexAttribPointer(1,4,GL_FLOAT,GL_FALSE,sizeof(UI),(void*)(4*sizeof(float)));
    glVertexAttribPointer(2,2,GL_FLOAT,GL_FALSE,sizeof(UI),(void*)(8*sizeof(float)));
    glEnableVertexAttribArray(2);
    glEnableVertexAttribArray(0); glEnableVertexAttribArray(1);
}
void bl_ui_glyphs(Glyph *table,size_t entries) {
    assert(entries==sizeof glyphs / sizeof(Glyph));
    memcpy(table,glyphs,sizeof glyphs);
}
void bl_ui_batch(const UI *vertices,size_t length) {
    count=(int)length;
    if (!count) return;
    glBindBuffer(GL_ARRAY_BUFFER,buffer);
    glBufferData(GL_ARRAY_BUFFER,length*sizeof(UI),vertices,GL_STREAM_DRAW);
}
void ui_flush(int width,int height) {
    if (!count) return;
    glEnable(GL_BLEND);
    glActiveTexture(GL_TEXTURE0); glBindTexture(GL_TEXTURE_2D,atlas); glUseProgram(shader);
    glUniform1f(glGetUniformLocation(shader,"aspect"),(float)width/height);
    glBindVertexArray(vao);
    glDrawArrays(GL_TRIANGLES,0,count); count=0; glDisable(GL_BLEND);
}
