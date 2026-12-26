#pragma once
#include "host.h"
// Concatenate named shaders into one program. A fragment list may begin with
// lit.frag: everything above its main() is shared, so animals sit in exactly
// the same haze, shadow and lamplight as the masonry behind them.
GLuint assemble(const char *const *vert,int nv,const char *const *frag,int nf);
void flesh_init(void);
void flesh_resize(int w,int h);
void flesh_canvas(int w,int h,GLuint depth);
bool flesh_present(void);
extern bool flesh_quiet;
enum { SKINS=6 };
extern int shows;
enum { FLESH_SHADOW, FLESH_VEIL, FLESH_SKIN, FLESH_NEAR, FLESH_SHAPE, FLESH_CELL, FLESH_MEND, FLESH_LOOSE, FLESH_OTHERS, FLESH_MARK };
GLuint flesh_program(int pass);
void flesh_draw(int pass);
void flesh_tally(void);
void flesh_rehearse(void);
