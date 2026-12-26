// Bakes the game's letters into letters/letters.png and letters/letters.txt,
// so that a copy of the game needs neither fonts nor a font service.
//   cc -O2 -std=gnu11 -o /tmp/letters tools/letters.c $(pkg-config --cflags --libs sdl3 sdl3-ttf fontconfig epoxy)
//   /tmp/letters letters texgyreheroscn-bold.otf
// The first two faces are the ones native/ui.c asks for, drawn by its own code.
// Its third, Nimbus Sans Narrow, comes under the AGPL. TeX Gyre Heros Cn is
// drawn from the same outlines, letter for letter as wide, and is free to pass
// on: https://ctan.org/pkg/tex-gyre-heros. See letters/LICENSES.txt.
#include "../native/ui.c"

GLuint program(const char *vert,const char *frag) { (void)vert; (void)frag; return 0; }
static Uint8 *ink(SDL_Surface *s,int x,int y) { return (Uint8*)s->pixels+y*s->pitch+x*4+3; }
int main(int n,char **v) {
    if (n!=3) { fprintf(stderr,"usage: letters FOLDER texgyreheroscn-bold.otf\n"); return 1; }
    SDL_Surface *sheet=SDL_CreateSurface(ATLAS,ATLAS,SDL_PIXELFORMAT_RGBA32);
    if (!TTF_Init() || !sheet || !FcConfigAppFontAddFile(NULL,(FcChar8*)v[2])) { fprintf(stderr,"cannot start\n"); return 1; }
    SDL_FillSurfaceRect(sheet,NULL,0);
    font(sheet,0,"Liberation Sans:style=Bold");
    font(sheet,1,"Noto Sans:style=Light");
    font(sheet,2,"TeX Gyre Heros Cn:style=Bold");
    // TeX Gyre leaves more room above and below the same letters. A word is set
    // by the middle of that room, so it is cut to what Nimbus has: 64 pixels,
    // more only for what hangs lower.
    enum { ABOVE=25, TALL=64 };
    for (int c=32;c<=126;c++) {
        Glyph *g=&glyphs[2][c];
        int x=(int)g->u, y=(int)g->v, w=(int)g->w, h=(int)g->h, low=TALL;
        for (int j=0;j<h;j++) for (int i=0;i<w;i++) {
            Uint8 a=j+ABOVE<h ? *ink(sheet,x+i,y+j+ABOVE) : 0;
            *ink(sheet,x+i,y+j)=a;
            if (a && j-PAD+1>low) low=j-PAD+1;
        }
        g->h=(float)(low+2*PAD);
    }
    // Only how much of a pixel a letter covers is ever read.
    for (int y=0;y<ATLAS;y++) for (int x=0;x<ATLAS;x++) memset(ink(sheet,x,y)-3,*ink(sheet,x,y) ? 255 : 0,3);
    char path[4096];
    snprintf(path,sizeof path,"%s/letters.png",v[1]);
    if (!SDL_SavePNG(sheet,path)) { fprintf(stderr,"%s: %s\n",path,SDL_GetError()); return 1; }
    snprintf(path,sizeof path,"%s/letters.txt",v[1]);
    FILE *f=fopen(path,"w");
    if (!f) { perror(path); return 1; }
    fprintf(f,"# face, letter, then in pixels of letters.png: left, top, width, height, and how far on the next one starts\n");
    for (int i=0;i<3;i++) for (int c=32;c<=126;c++) {
        const Glyph *g=&glyphs[i][c];
        fprintf(f,"%d %d %g %g %g %g %g\n",i,c,g->u,g->v,g->w,g->h,g->advance);
    }
    fclose(f);
    return 0;
}
