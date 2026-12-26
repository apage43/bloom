#include "host.h"
#include "keys.h"
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ---- The pointer --------------------------------------------------------
static Hand hand={-9999,-9999,0,0,0,0};
static SDL_Surface *arrow;
static const char *script; // see below

// An arrowhead in the title's warm white with a dark edge, drawn at any scale.
// Distances to its outline are in 32nds of its square.
static SDL_Surface *draw_arrow(int scale) {
    static const float px[]={3,3,9.6f,21.5f}, py[]={2.5f,28,21.2f,20.6f};
    int n=32*scale;
    SDL_Surface *s=SDL_CreateSurface(n,n,SDL_PIXELFORMAT_RGBA32);
    if (!s) return NULL;
    for (int y=0;y<n;y++) for (int x=0;x<n;x++) {
        float ax=(x+.5f)/scale, ay=(y+.5f)/scale, d=1e9f; bool in=false;
        for (int i=0,j=3;i<4;j=i++) {
            float ex=px[j]-px[i], ey=py[j]-py[i], wx=ax-px[i], wy=ay-py[i];
            float t=SDL_clamp((wx*ex+wy*ey)/(ex*ex+ey*ey),0.f,1.f);
            d=fminf(d,hypotf(wx-ex*t,wy-ey*t));
            if ((py[i]>ay)!=(py[j]>ay) && ax<(px[j]-px[i])*(ay-py[i])/(py[j]-py[i])+px[i]) in=!in;
        }
        if (in) d=-d;
        float face=SDL_clamp(.5f-(d+.6f)*scale,0.f,1.f), edge=SDL_clamp(.5f-(d-1.3f)*scale,0.f,1.f);
        Uint8 *p=(Uint8*)s->pixels+y*s->pitch+x*4;
        p[0]=(Uint8)(20+face*235); p[1]=(Uint8)(10+face*235); p[2]=(Uint8)(14+face*212); p[3]=(Uint8)(edge*255);
    }
    return s;
}
void menu_open(void) {
    script=getenv("BLOOM_SCRIPT");
    arrow=draw_arrow(1);
    SDL_Surface *fine=draw_arrow(2);
    if (!arrow) return;
    if (fine) { SDL_AddSurfaceAlternateImage(arrow,fine); SDL_DestroySurface(fine); }
    SDL_Cursor *c=SDL_CreateColorCursor(arrow,2,2);
    if (c) SDL_SetCursor(c); // or the desktop's own, which will do
}
static void at(SDL_Window *window,float x,float y) {
    int w,h;
    SDL_GetWindowSize(window,&w,&h);
    if (w<1 || h<1) return;
    hand.x=(x/w-.5)*900.*w/h;
    hand.y=(y/h-.5)*900.;
}
void menu_event(SDL_Window *window,const SDL_Event *e,bool captured) {
    if (e->type==SDL_EVENT_MOUSE_MOTION && !captured) { at(window,e->motion.x,e->motion.y); hand.moved=1; }
    if (e->type==SDL_EVENT_MOUSE_WHEEL) hand.wheel+=e->wheel.y;
    if (e->type==SDL_EVENT_WINDOW_FOCUS_LOST) hand.held=0;
    if (e->type==SDL_EVENT_MOUSE_BUTTON_DOWN || e->type==SDL_EVENT_MOUSE_BUTTON_UP) {
        int b=e->button.button==SDL_BUTTON_LEFT ? 1 : e->button.button==SDL_BUTTON_RIGHT ? 2 : 0;
        if (!captured) at(window,e->button.x,e->button.y);
        if (e->button.down) { hand.held|=b; hand.edges|=b==2 ? 4 : b; }
        else { hand.held&=~b; hand.edges|=b==2 ? 8 : b*2; }
    }
    if (e->type!=SDL_EVENT_KEY_DOWN || e->key.repeat) return;
    switch (e->key.scancode) {
        case SDL_SCANCODE_UP: case SDL_SCANCODE_W: hand.edges|=16; break;
        case SDL_SCANCODE_DOWN: case SDL_SCANCODE_S: hand.edges|=32; break;
        case SDL_SCANCODE_LEFT: case SDL_SCANCODE_A: hand.edges|=64; break;
        case SDL_SCANCODE_RIGHT: case SDL_SCANCODE_D: hand.edges|=128; break;
        default: break;
    }
}

// ---- A scripted player --------------------------------------------------
// BLOOM_SCRIPT plays the real, interactive game from a list of steps, one a
// frame, each frame a sixtieth: for trying the menus without a window or a
// hand. The steps go through SDL's own event queue. Separated by semicolons:
//   wait N          tap KEY          hold KEY N       (as SDL names keys: Return, M, .)
//   move X Y        fractions of the window from its top left
//   down left       up left          wheel N          turn DX DY N
//   shot FILE.png   the frame that this step is on, pointer included
//   quit
static int waiting, holding, turning;
static float turn_x, turn_y, mouse_x, mouse_y;
static int held_bits;
static char shot[1024];

static SDL_Scancode named(const char *name) {
    SDL_Scancode c=SDL_GetScancodeFromName(name);
    if (!c) { fprintf(stderr,"BLOOM_SCRIPT: no key %s\n",name); exit(1); }
    return c;
}
static void key(SDL_Scancode code,bool down) {
    SDL_Event e={0};
    e.type=down ? SDL_EVENT_KEY_DOWN : SDL_EVENT_KEY_UP;
    e.key.scancode=code; e.key.down=down;
    SDL_PushEvent(&e);
}
static void push_button(SDL_Window *window,const char *name,bool down) {
    SDL_Event e={0};
    e.type=down ? SDL_EVENT_MOUSE_BUTTON_DOWN : SDL_EVENT_MOUSE_BUTTON_UP;
    e.button.windowID=SDL_GetWindowID(window);
    e.button.button=strcmp(name,"right") ? SDL_BUTTON_LEFT : SDL_BUTTON_RIGHT;
    e.button.down=down; e.button.x=mouse_x; e.button.y=mouse_y;
    SDL_PushEvent(&e);
}
static void push_motion(SDL_Window *window,float dx,float dy) {
    SDL_Event e={0};
    e.type=SDL_EVENT_MOUSE_MOTION;
    e.motion.windowID=SDL_GetWindowID(window);
    e.motion.x=mouse_x; e.motion.y=mouse_y; e.motion.xrel=dx; e.motion.yrel=dy;
    SDL_PushEvent(&e);
}
void menu_script(SDL_Window *window) {
    if (!script) return;
    if (turning>0) { turning--; push_motion(window,turn_x,turn_y); return; }
    if (holding>0) { holding--; return; }
    held_bits=0;
    if (waiting>0) { waiting--; return; }
    char step[1200]; int n=0;
    while (*script==';' || *script==' ' || *script=='\n') script++;
    while (*script && *script!=';' && *script!='\n' && n<(int)sizeof step-1) step[n++]=*script++;
    step[n]=0;
    char name[64]; float x,y; int k,w,h;
    SDL_GetWindowSize(window,&w,&h);
    SDL_Event e={0};
    if (!n || !strcmp(step,"quit")) { e.type=SDL_EVENT_QUIT; SDL_PushEvent(&e); }
    else if (sscanf(step,"wait %d",&k)==1) waiting=k-1;
    else if (sscanf(step,"tap %63s",name)==1) { SDL_Scancode c=named(name); key(c,true); key(c,false); }
    else if (sscanf(step,"hold %63s %d",name,&k)==2) {
        SDL_Scancode c=named(name);
        key(c,true); key(c,false); holding=k-1;
        held_bits=c==SDL_SCANCODE_UP ? KEY_FORWARD : c==SDL_SCANCODE_DOWN ? KEY_BACK
            : c==SDL_SCANCODE_LEFT ? KEY_TURN_LEFT : c==SDL_SCANCODE_RIGHT ? KEY_TURN_RIGHT : 0;
    }
    else if (sscanf(step,"move %f %f",&x,&y)==2) { float dx=x*w-mouse_x, dy=y*h-mouse_y; mouse_x=x*w; mouse_y=y*h; push_motion(window,dx,dy); }
    else if (sscanf(step,"down %63s",name)==1) push_button(window,name,true);
    else if (sscanf(step,"up %63s",name)==1) push_button(window,name,false);
    else if (sscanf(step,"wheel %f",&x)==1) { e.type=SDL_EVENT_MOUSE_WHEEL; e.wheel.y=x; SDL_PushEvent(&e); }
    else if (sscanf(step,"turn %f %f %d",&x,&y,&k)==3) { turn_x=x; turn_y=y; turning=k-1; push_motion(window,x,y); }
    else if (sscanf(step,"shot %1023[^\n]",shot)==1) {}
    else { fprintf(stderr,"BLOOM_SCRIPT: %s?\n",step); exit(1); }
}
Hand menu_hand(int *bits,double *elapsed) {
    Hand now=hand;
    hand.wheel=0; hand.edges=0; hand.moved=0;
    if (script) { *bits|=held_bits; *elapsed=1.0/60; if (shot[0]) now.edges|=1024; }
    return now;
}
void menu_shot(int width,int height,bool captured) {
    if (!shot[0]) return;
    SDL_Surface *s=SDL_CreateSurface(width,height,SDL_PIXELFORMAT_RGBA32);
    if (!s) exit(1);
    glPixelStorei(GL_PACK_ALIGNMENT,4);
    glReadPixels(0,0,width,height,GL_RGBA,GL_UNSIGNED_BYTE,s->pixels);
    SDL_FlipSurface(s,SDL_FLIP_VERTICAL);
    for (int i=0;i<width*height;i++) ((Uint8*)s->pixels)[i*4+3]=255;
    SDL_Rect to={(int)mouse_x-2,(int)mouse_y-2,0,0};
    if (arrow && !captured && hand.x>-9000) SDL_BlitSurface(arrow,NULL,s,&to);
    if (!SDL_SavePNG(s,shot)) { fprintf(stderr,"BLOOM_SCRIPT: %s\n",SDL_GetError()); exit(1); }
    SDL_DestroySurface(s);
    fprintf(stderr,"wrote %s\n",shot);
    shot[0]=0;
}
