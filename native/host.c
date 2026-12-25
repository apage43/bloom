#include "host.h"
#include <stdio.h>
#include <stdlib.h>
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

void bl_beat(int64_t id) { beat = id; }

void bl_open(int64_t mode) {
    replay = mode != 0;
    bool movie = mode==2;
    audio_only = mode==3;
    bench = mode==4;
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
typedef struct { double elapsed, mx, my, aspect; int64_t bits; int32_t width, height; } Input;
void bl_poll(Input *input) {
    if (audio_only) { *input=(Input){.elapsed=1.0/60, .aspect=16.0/9}; return; }
    if (bench || realtime) sample_start=SDL_GetTicksNS();
    SDL_Event e;
    int bits = 0;
    double dx = 0, dy = 0;
    while (SDL_PollEvent(&e)) {
        if (e.type == SDL_EVENT_QUIT || e.type == SDL_EVENT_WINDOW_CLOSE_REQUESTED) bits |= 1;
        if (e.type == SDL_EVENT_WINDOW_FOCUS_LOST && captured) bits |= 16384;
        if (e.type == SDL_EVENT_MOUSE_MOTION && captured) { dx += e.motion.xrel; dy += e.motion.yrel; }
        if (e.type == SDL_EVENT_MOUSE_BUTTON_DOWN) {
            if (e.button.button == SDL_BUTTON_LEFT) bits |= 32;
            if (e.button.button == SDL_BUTTON_RIGHT) bits |= 512;
        }
        if (e.type != SDL_EVENT_KEY_DOWN || e.key.repeat) continue;
        switch (e.key.scancode) {
            case SDL_SCANCODE_SPACE: bits |= 64; break;
            case SDL_SCANCODE_LSHIFT: case SDL_SCANCODE_RSHIFT: bits |= 128; break;
            case SDL_SCANCODE_R: bits |= 256; break;
            case SDL_SCANCODE_BACKSPACE: bits |= 8388608; break;
            case SDL_SCANCODE_E: bits |= 512; break;
            case SDL_SCANCODE_ESCAPE: bits |= 1024; break;
            case SDL_SCANCODE_COMMA: bits |= 131072; break;
            case SDL_SCANCODE_PERIOD: bits |= 262144; break;
            case SDL_SCANCODE_M: bits |= 524288; break;
            case SDL_SCANCODE_1: bits |= 1048576; break;
            case SDL_SCANCODE_2: bits |= 2097152; break;
            case SDL_SCANCODE_RETURN: bits |= 2048; break;
            case SDL_SCANCODE_Q: bits |= 4096; break;
            case SDL_SCANCODE_F11:
                SDL_SetWindowFullscreen(window, !(SDL_GetWindowFlags(window) & SDL_WINDOW_FULLSCREEN)); break;
            case SDL_SCANCODE_F1: bits |= 8192; break;
            default: break;
        }
    }
    if (!replay) {
        const bool *k = SDL_GetKeyboardState(NULL);
        if (k[SDL_SCANCODE_W]) bits |= 2;
        if (k[SDL_SCANCODE_S]) bits |= 4;
        if (k[SDL_SCANCODE_A]) bits |= 8;
        if (k[SDL_SCANCODE_D]) bits |= 16;
        if (captured && (SDL_GetMouseState(NULL,NULL) & SDL_BUTTON_LMASK)) bits |= 32;
        if (k[SDL_SCANCODE_TAB]) bits |= 4194304;
        if (k[SDL_SCANCODE_UP]) bits |= 2;
        if (k[SDL_SCANCODE_DOWN]) bits |= 4;
        if (k[SDL_SCANCODE_LEFT]) bits |= 32768;
        if (k[SDL_SCANCODE_RIGHT]) bits |= 65536;
    }
    Uint64 now = SDL_GetTicksNS();
    if (!replay) SDL_GetWindowSizeInPixels(window, &width, &height);
    width = SDL_max(width, 1); height = SDL_max(height, 1);
    *input = (Input){replay ? 1.0/60 : (now - then)*1e-9, dx, dy, (double)width/height, bits, width, height};
    then = now;
}

void mark_submission(void) {
    if (bench || realtime) built=SDL_GetTicksNS();
}

void bl_present(int64_t snap) {
    ui_flush(width, height);
    if (bench || realtime) {
        Uint64 queued=SDL_GetTicksNS();
        glFinish();
        Uint64 ns=SDL_GetTicksNS()-sample_start;
        fprintf(stderr,"frame %lld %.4f\n",(long long)beat,ns*1e-6);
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
            if (target>now) SDL_DelayPrecise(target-now);
        }
    }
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
    if (!replay) SDL_GL_SwapWindow(window);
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
