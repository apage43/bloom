#pragma once
#include <SDL3/SDL.h>
#include <epoxy/gl.h>
#include <stdint.h>

// The pointer on the menu pages, in units of a page 900 high with its middle at
// 0,0. Edges and held buttons as in menu.blood.
typedef struct { double x,y,wheel; int64_t held,edges,moved; } Hand;
void menu_open(void);
void menu_script(SDL_Window *window);
void menu_event(SDL_Window *window,const SDL_Event *e,bool captured);
Hand menu_hand(int *bits,double *elapsed);
void menu_shot(int width,int height,bool captured);

void mark_submission(void);
double card_time(void);
void pace_begin(void);
void pace_window(void);
int drawn_high(void);
void window_pixels(int *wide,int *high);
void renderer_init(void);
GLuint program(const char *vert, const char *frag);
void programs_check(void);
void ui_init(void);
void ui_flush(int width, int height);
void dump_mesh(uint64_t k,const void *v,size_t nv,const void *i,size_t ni);
void dump_instances(uint64_t slot,int64_t fixed,const void *items,size_t bytes);
void lap(const char *name);
void laps_print(void);
