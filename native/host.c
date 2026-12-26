#include "host.h"
#include "counts.h"
#include "keys.h"
#include <errno.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/stat.h>
#include <sys/resource.h>
#include <unistd.h>

static SDL_Window *window;
static SDL_Surface *capture;
static SDL_GLContext context;
static Uint64 then;
static bool replay, captured;
static int width, height;
static int64_t beat, measured;
static const char *destination;
static bool audio_only, bench, realtime;
static Uint64 playback_start, playback_frames;
static Uint64 sample_start, built;

// BLOOM_DUMP=dir writes the mesh bank and everything handed to the renderer,
// for tools/audit.c. Fixed layers land once, moving ones once per tour view.
static const char *dump;
// The NVIDIA driver keeps built shaders in one folder shared by every program,
// and stores nothing new once that is full: the game then took nine seconds to
// start, every time. It keeps its own instead. Anything the player has set wins.
static void shader_cache(void) {
    char path[1024];
    const char *base=getenv("XDG_CACHE_HOME"),*home=getenv("HOME");
    if (getenv("__GL_SHADER_DISK_CACHE_PATH")) return;
    int n = base && *base ? snprintf(path,sizeof path,"%s",base) : home && *home ? snprintf(path,sizeof path,"%s/.cache",home) : -1;
    if (n<0 || n>(int)sizeof path-32) return;
    mkdir(path,0755);
    strcat(path,"/bloom-high-water");
    if (mkdir(path,0755) && errno!=EEXIST) return;
    setenv("__GL_SHADER_DISK_CACHE_PATH",path,1);
}
static void dump_open(void) { dump=getenv("BLOOM_DUMP"); if (dump) mkdir(dump,0755); }
static void dump_write(const char *name,const void *a,size_t na,const void *b,size_t nb) {
    char path[4096]; snprintf(path,sizeof path,"%s/%s",dump,name);
    FILE *f=fopen(path,"wb"); if (!f) { perror(path); exit(1); }
    uint64_t head[2]={na,nb}; fwrite(head,8,2,f); fwrite(a,1,na,f); if (nb) fwrite(b,1,nb,f); fclose(f);
}
void dump_mesh(uint64_t k,const void *v,size_t nv,const void *i,size_t ni) {
    if (!dump) return;
    char name[64]; snprintf(name,sizeof name,"mesh_%02d.bin",(int)k); dump_write(name,v,nv,i,ni);
}
void dump_instances(uint64_t slot,int64_t fixed,const void *items,size_t bytes) {
    if (!dump || slot/MESHES==HELD) return;
    char name[64];
    if (fixed) snprintf(name,sizeof name,"fixed_%d_%02d.bin",(int)slot/MESHES,(int)(slot%MESHES));
    else snprintf(name,sizeof name,"view%04d_%d_%02d.bin",(int)beat,(int)(slot/MESHES),(int)(slot%MESHES));
    dump_write(name,items,bytes,NULL,0);
}

void bl_beat(int64_t id) { beat = id; }

void bl_open(int64_t mode) {
    replay = mode != 0;
    bool movie = mode==2;
    audio_only = mode==3;
    bench = mode==4;
    dump_open();
    realtime = mode==5;
    destination = getenv("BLOOM_CAPTURES");
    if (!destination) destination = "captures/high-water";
    if (audio_only) return;
    if (movie && isatty(STDOUT_FILENO)) {
        fprintf(stderr, "BLOOM_REPLAY=video writes bottom-up RGBA at 30 fps. Pipe stdout to an encoder.\n");
        exit(1);
    }
    width = 1440;
    height = 810;
    const char *size = getenv("BLOOM_SIZE");
    if (size && (sscanf(size, "%dx%d", &width, &height) != 2 || width < 480 || height < 270)) {
        fprintf(stderr, "BLOOM_SIZE must be WIDTHxHEIGHT, at least 480x270\n");
        exit(1);
    }
    shader_cache();
    if (!SDL_Init(SDL_INIT_VIDEO)) goto fail;
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MAJOR_VERSION, 4);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_MINOR_VERSION, 3);
    SDL_GL_SetAttribute(SDL_GL_CONTEXT_PROFILE_MASK, SDL_GL_CONTEXT_PROFILE_CORE);
    SDL_GL_SetAttribute(SDL_GL_DOUBLEBUFFER, 1);
    window = SDL_CreateWindow("BLOOM", width, height,
        SDL_WINDOW_OPENGL | SDL_WINDOW_RESIZABLE | (replay ? SDL_WINDOW_HIDDEN : 0));
    if (!window || !(context = SDL_GL_CreateContext(window))) goto fail;
    SDL_SetWindowMinimumSize(window, 480, 270);
    SDL_GL_SetSwapInterval(replay || getenv("BLOOM_UNCAPPED") ? 0 : 1);
    fprintf(stderr, "BLOOM | %s | %s\n", glGetString(GL_RENDERER), glGetString(GL_VERSION));
    renderer_init();
    ui_init();
    programs_check();
    if (!replay) menu_open();
    then = SDL_GetTicksNS();
    return;
fail:
    fprintf(stderr, "SDL: %s\n", SDL_GetError());
    exit(1);
}

void bl_reset_input(void) {
    SDL_PumpEvents();
    SDL_ResetKeyboard();
    SDL_FlushEvents(SDL_EVENT_KEY_DOWN,SDL_EVENT_TEXT_INPUT);
    SDL_FlushEvents(SDL_EVENT_MOUSE_MOTION,SDL_EVENT_MOUSE_WHEEL);
    SDL_GetRelativeMouseState(NULL,NULL);
    then=SDL_GetTicksNS();
}

void bl_capture_mouse(int64_t grab) {
    if (!replay && captured != (bool)grab) {
        SDL_SetWindowRelativeMouseMode(window, grab);
        captured = grab;
    }
}

// Edge actions use events, held actions use device state. Keep quick clicks between frames.
typedef struct { double elapsed, mx, my, aspect; int64_t bits; int32_t width, height; Hand hand; } Input;
_Static_assert(sizeof(Input)==96,"");
void bl_poll(Input *input) {
    if (audio_only) { *input=(Input){.elapsed=1.0/60, .aspect=16.0/9}; return; }
    if (bench || realtime) sample_start=SDL_GetTicksNS();
    SDL_Event e;
    int bits = 0;
    double dx = 0, dy = 0;
    menu_script(window);
    while (SDL_PollEvent(&e)) {
        menu_event(window, &e, captured);
        if (e.type == SDL_EVENT_QUIT || e.type == SDL_EVENT_WINDOW_CLOSE_REQUESTED) bits |= KEY_CLOSE;
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST && captured) bits |= KEY_LOST;
        if (e.type == SDL_EVENT_MOUSE_MOTION && captured) { dx += e.motion.xrel; dy += e.motion.yrel; }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN) {
            if (e.button.button == SDL_BUTTON_LEFT) bits |= KEY_FIRE;
            if (e.button.button == SDL_BUTTON_RIGHT) bits |= KEY_CAST;
        }
        if (e.type != SDL_EVENT_KEY_DOWN || e.key.repeat) continue;
        switch (e.key.scancode) {
            case SDL_SCANCODE_SPACE: bits |= KEY_JUMP; break;
            case SDL_SCANCODE_LSHIFT: case SDL_SCANCODE_RSHIFT: bits |= KEY_DASH; break;
            case SDL_SCANCODE_R: bits |= KEY_RELOAD; break;
            case SDL_SCANCODE_BACKSPACE: bits |= KEY_RETRY; break;
            case SDL_SCANCODE_E: bits |= KEY_CAST; break;
            case SDL_SCANCODE_ESCAPE: bits |= KEY_ESCAPE; break;
            case SDL_SCANCODE_COMMA: bits |= KEY_QUIETER; break;
            case SDL_SCANCODE_PERIOD: bits |= KEY_LOUDER; break;
            case SDL_SCANCODE_M: bits |= KEY_MUTE; break;
            case SDL_SCANCODE_1: bits |= KEY_FIRST; break;
            case SDL_SCANCODE_2: bits |= KEY_SECOND; break;
            case SDL_SCANCODE_RETURN: bits |= KEY_ENTER; break;
            case SDL_SCANCODE_Q: bits |= KEY_LEAVE; break;
            case SDL_SCANCODE_F11:
                SDL_SetWindowFullscreen(window, !(SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN)); break;
            case SDL_SCANCODE_F1: bits |= KEY_HIDE; break;
            default: break;
        }
    }
    if (!replay) {
        const bool *k = SDL_GetKeyboardState(NULL);
        if (k[SDL_SCANCODE_W]) bits |= KEY_FORWARD;
        if (k[SDL_SCANCODE_S]) bits |= KEY_BACK;
        if (k[SDL_SCANCODE_A]) bits |= KEY_LEFT;
        if (k[SDL_SCANCODE_D]) bits |= KEY_RIGHT;
        if (captured && (SDL_GetMouseState(NULL,NULL) & SDL_BUTTON_LMASK)) bits |= KEY_FIRE;
        if (k[SDL_SCANCODE_TAB]) bits |= KEY_GUIDE;
        if (k[SDL_SCANCODE_UP]) bits |= KEY_FORWARD;
        if (k[SDL_SCANCODE_DOWN]) bits |= KEY_BACK;
        if (k[SDL_SCANCODE_LEFT]) bits |= KEY_TURN_LEFT;
        if (k[SDL_SCANCODE_RIGHT]) bits |= KEY_TURN_RIGHT;
    }
    Uint64 now = SDL_GetTicksNS();
    if (!replay) SDL_GetWindowSizeInPixels(window, &width, &height);
    width = SDL_max(width, 1); height = SDL_max(height, 1);
    double elapsed = replay ? 1.0/60 : (now - then)*1e-9;
    Hand hand = menu_hand(&bits, &elapsed);
    *input = (Input){elapsed, dx, dy, (double)width/height, bits, width, height, hand};
    then = now;
}

// How long the card really took over a frame, for the rule in ui/hold.blood that
// says how much of the picture to draw. Asked for here, looked up once it is
// there, a frame or two later: nobody waits for it. `high`: of what was drawn.
// With vsync the card may have to wait for the screen before it can touch the
// window again, and a card that is early would look busy all the time. So a stamp
// is taken just before the window, and what comes after it, one simple step and
// the letters, never counts for more than that can be.
typedef struct { double card,rate; int64_t high,turn; } Pace;
_Static_assert(sizeof(Pace)==32,"");
enum { LATE=8 };
static struct { GLuint stamps[3]; int high; } timed[LATE];
static int64_t begun,heard;
static bool pacing,open_frame;
static double lately;
void pace_begin(void) {
    if (!pacing || open_frame || begun-heard==LATE) return;
    open_frame=true;
    glQueryCounter(timed[begun%LATE].stamps[0],GL_TIMESTAMP);
}
void pace_window(void) { if (open_frame) glQueryCounter(timed[begun%LATE].stamps[1],GL_TIMESTAMP); }
static void pace_end(void) {
    if (!open_frame) return;
    open_frame=false;
    timed[begun%LATE].high=drawn_high();
    glQueryCounter(timed[begun++%LATE].stamps[2],GL_TIMESTAMP);
}
void bl_pace(Pace *p) {
    if (!pacing) { pacing=true; for (int i=0;i<LATE;i++) glGenQueries(3,timed[i].stamps); }
    static int asked;
    if (!replay && asked++%60==0) {
        const SDL_DisplayMode *mode=SDL_GetCurrentDisplayMode(SDL_GetDisplayForWindow(window));
        p->rate=mode?mode->refresh_rate:0;
    }
    while (heard<begun) {
        GLuint ready; GLuint64 t[3];
        const GLuint *q=timed[heard%LATE].stamps;
        glGetQueryObjectuiv(q[2],GL_QUERY_RESULT_AVAILABLE,&ready);
        if (!ready) break;
        for (int i=0;i<3;i++) glGetQueryObjectui64v(q[i],GL_QUERY_RESULT,t+i);
        double drawn=(t[1]-t[0])*1e-6,last=(t[2]-t[1])*1e-6;
        p->card=drawn+SDL_min(last,.15*drawn); p->high=timed[heard%LATE].high;
        lately=p->card; p->turn=++heard;
    }
}

void window_pixels(int *wide,int *high) { *wide=width; *high=height; }
void mark_submission(void) {
    if (bench || realtime) built=SDL_GetTicksNS();
}

void bl_present(int64_t snap) {
    ui_flush(width, height);
    pace_end();
    menu_shot(width, height, captured);
    if (bench || realtime) {
        Uint64 queued=SDL_GetTicksNS();
        glFinish();
        Uint64 ns=SDL_GetTicksNS()-sample_start;
        fprintf(stderr,"frame %lld %.4f",(long long)beat,ns*1e-6);
        // On the processor: making the frame, and handing it over. On the card: all of it.
        if (getenv("BLOOM_PROFILE")) fprintf(stderr," build %.2f submit %.2f card %.2f rows %d pace %.2f",(built-sample_start)*1e-6,(queued-built)*1e-6,card_time(),drawn_high(),lately);
        fprintf(stderr,"\n");
        laps_print();
        if (ns>1000000000/60 && getenv("BLOOM_PROFILE")) {
            fprintf(stderr,"slow %lld: build %.2f ms, submit %.2f ms, GPU wait %.2f ms\n",
                    (long long)measured,(built-sample_start)*1e-6,(queued-built)*1e-6,
                    (ns-(queued-sample_start))*1e-6);
        }
        measured++;
        if (realtime) {
            if (!playback_frames) playback_start=sample_start;
            Uint64 target=playback_start+(++playback_frames*1000000000ull)/60;
            Uint64 now=SDL_GetTicksNS();
            if (target>now && !getenv("BLOOM_UNCAPPED")) SDL_DelayPrecise(target-now);
        }
    }
    if (replay && pacing && !realtime) fprintf(stderr,"rows %d\n",drawn_high()); // for films under BLOOM_HOLD=1
    if (snap < 0 || (snap > 0 && !getenv("BLOOM_NOSAVE"))) {
        if (!capture) capture = SDL_CreateSurface(width, height, SDL_PIXELFORMAT_RGBA32);
        if (!capture) exit(1);
        glReadPixels(0, 0, width, height, GL_RGBA, GL_UNSIGNED_BYTE, capture->pixels);
        if (snap < 0) {
            if (fwrite(capture->pixels, (size_t)width*height*4, 1, stdout) != 1) {
                perror("capture"); exit(1);
            }
        } else {
            mkdir("captures", 0755);
            mkdir(destination, 0755);
            char name[4096];
            snprintf(name, sizeof name, "%s/%02lld.png", destination,(long long)snap);
            SDL_FlipSurface(capture, SDL_FLIP_VERTICAL);
            if (!SDL_SavePNG(capture, name)) { fprintf(stderr, "capture: %s\n", SDL_GetError()); exit(1); }
            fprintf(stderr, "wrote %s\n", name);
        }
    }
    if (!replay) {
        // The swap may first wait for the screen. Without this the card would
        // still be sitting idle then, with the picture it is to draw unsent.
        glFlush();
        SDL_GL_SwapWindow(window);
    }
    GLenum code = glGetError();
    if (code != GL_NO_ERROR) { fprintf(stderr, "OpenGL error: 0x%x\n", code); exit(1); }
}

void bl_close(void) {
    if (bench || realtime) {
        struct rusage usage;
        getrusage(RUSAGE_SELF, &usage);
        fprintf(stderr,"BLOOM | %lld samples, peak RSS %ld KiB\n",(long long)measured,usage.ru_maxrss);
    }
    if (audio_only) return;
    SDL_DestroySurface(capture);
    SDL_GL_DestroyContext(context);
    SDL_DestroyWindow(window);
    SDL_Quit();
}
