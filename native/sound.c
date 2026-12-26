#include <SDL3/SDL.h>
#include <sndfile.h>
#include <math.h>
#include <stdatomic.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// Only the transport records cross the ABI. The stream is owned here, but its
// layout and all rendering (including device rate conversion) belong to Blood.
enum { RATE=48000, EVENTS=64, QUEUE=32 };
typedef struct { uint64_t offset; int64_t frames; uint64_t channels; } Take;
typedef struct { Take take; int64_t optional; char path[32]; } AudioFile;
typedef struct { float x,y,z,gain; int64_t kind,key; } Stream;
typedef struct { float x,y,z,cosine,sine,pressure,victory,volume,clock,music,effects; int64_t stage,mode,space,cue,fight,why; Stream flows[5]; } Ear;
typedef struct { float x,y,z,gain; uint64_t id; } Trigger;
typedef struct { int64_t at,wait,kind,why,bar,cue; } Note;
typedef struct { uint64_t samples,peak,stolen,missed,limited1,limited3; float floor; uint64_t scored,full,ducked; } MixStats;
// The same sizes stand on the Blood side; matched_tests.blood reads these lines.
_Static_assert(sizeof(Take)==24,"");
_Static_assert(sizeof(AudioFile)==64,"");
_Static_assert(sizeof(Stream)==32,"");
_Static_assert(sizeof(Ear)==256,"");
_Static_assert(sizeof(Trigger)==24,"");
_Static_assert(sizeof(Note)==48,"");
_Static_assert(sizeof(MixStats)==80,"");
extern uint64_t bl_audio_victim(const Trigger *,size_t,uint64_t);
extern void bl_audio_accept(void *,const Ear *,const Trigger *,size_t);
extern void bl_audio_output(void *,const float *,size_t,float *,size_t,uint64_t,int64_t);
extern void bl_audio_capture(void *,const float *,size_t,double);
extern void bl_audio_stats(const void *,MixStats *);
extern int64_t bl_audio_note(const void *,uint64_t,Note *);

// The producer always owns one free slot. Publish the listener and all its
// input-clock events together; neither side ever waits on the other.
_Static_assert(ATOMIC_INT_LOCK_FREE==2, "Sound needs lock-free queue indices");
typedef struct { Ear ear; size_t count; Trigger events[EVENTS]; } Packet;
static Packet queue[QUEUE], *pending;
static atomic_uint published, consumed;
static uint64_t enabled[4], lost;
static SDL_AudioDeviceID device;
static FILE *capture;
static void *stream;
static float *pool;
static size_t pool_size;
static struct { bool active; uint64_t calls,previous,period,slowest,total,late,over; } profile;

int64_t bl_audio_open(int64_t mode, int64_t audible) {
    profile.active=getenv("BLOOM_PROFILE")!=NULL;
    if (mode) {
        const char *path=getenv("BLOOM_AUDIO_OUT");
        capture=fopen(path,"wb");
        if (!capture) { perror(path); exit(1); }
        return 1;
    }
    if (!audible) return 0;
    SDL_SetHint(SDL_HINT_AUDIO_DEVICE_SAMPLE_FRAMES,"256");
    SDL_SetHint(SDL_HINT_AUDIO_DEVICE_STREAM_ROLE,"Game");
    // Whoever cannot see the game must not hear it: a hidden run plays to nobody.
    const char *screen=SDL_GetCurrentVideoDriver();
    if (screen && (!strcmp(screen,"offscreen") || !strcmp(screen,"dummy"))) SDL_SetHintWithPriority(SDL_HINT_AUDIO_DRIVER,"dummy",SDL_HINT_OVERRIDE);
    if (!SDL_InitSubSystem(SDL_INIT_AUDIO)) {
        fprintf(stderr,"BLOOM | audio disabled: %s\n",SDL_GetError());
        return 0;
    }
    const SDL_AudioSpec spec={SDL_AUDIO_F32,2,RATE};
    device=SDL_OpenAudioDevice(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK,&spec);
    if (!device) {
        fprintf(stderr,"BLOOM | no playback device: %s\n",SDL_GetError());
        SDL_QuitSubSystem(SDL_INIT_AUDIO);
        return 0;
    }
    return 1;
}

// The request table is fixed-size and prepared once before starting SDL's
// callback. Open the selected files, then decode directly into their final spans.
void bl_audio_decode(AudioFile *files, size_t count) {
    SNDFILE *opened[count];
    size_t capacity=0;
    const char *base=SDL_GetBasePath();
    for (size_t i=0;i<count;i++) {
        opened[i]=NULL;
        AudioFile *f=&files[i];
        if (!f->path[0]) continue;
        SF_INFO info={0};
        SNDFILE *file=sf_open(f->path,SFM_READ,&info);
        if (!file && base) {
            char path[4096];
            snprintf(path,sizeof path,"%s%s",base,f->path);
            file=sf_open(path,SFM_READ,&info);
        }
        if (!file) {
            if (!f->optional) fprintf(stderr,"BLOOM | %s: %s\n",f->path,sf_strerror(NULL));
            continue;
        }
        if (info.samplerate!=RATE || info.channels<1 || info.channels>2 ||
            info.frames<4 || info.frames>INT32_MAX/2) {
            fprintf(stderr,"BLOOM | %s: expected 48 kHz mono or stereo audio\n",f->path);
            sf_close(file);
            continue;
        }
        f->take=(Take){0,info.frames,(uint64_t)info.channels};
        capacity+=(size_t)info.frames*info.channels;
        opened[i]=file;
    }
    if (capacity) pool=malloc(capacity*sizeof *pool);
    for (size_t i=0;i<count;i++) {
        if (!opened[i]) continue;
        Take *s=&files[i].take;
        s->offset=pool_size;
        if (!pool || sf_readf_float(opened[i],pool+pool_size,s->frames)!=s->frames) {
            fprintf(stderr,"BLOOM | %s: %s\n",files[i].path,pool ? "incomplete sample" : "out of memory");
            s->frames=0;
        } else pool_size+=(size_t)s->frames*s->channels;
        sf_close(opened[i]);
    }
}

static void accept(const Packet *packet) {
    bl_audio_accept(stream,&packet->ear,packet->events,packet->count);
}

// SDL lends its float buffer directly. No I/O, locks, allocations, runtime
// attachment, or intermediate output queue on the device thread.
static void SDLCALL feed(void *context, const SDL_AudioSpec *spec, float *out, int bytes) {
    (void)context;
    uint64_t begin=profile.active ? SDL_GetTicksNS() : 0;
    unsigned r=atomic_load_explicit(&consumed,memory_order_relaxed);
    unsigned w=atomic_load_explicit(&published,memory_order_acquire);
    for (;r!=w;r++) accept(&queue[r%QUEUE]);
    atomic_store_explicit(&consumed,r,memory_order_release);
    size_t count=(size_t)bytes/sizeof *out;
    bl_audio_output(stream,pool,pool_size,out,count,spec->channels,spec->freq);
    if (profile.active) {
        uint64_t elapsed=SDL_GetTicksNS()-begin;
        if (profile.previous && begin-profile.previous>profile.period*2+1000000) profile.late++;
        profile.previous=begin;
        profile.period=(count/spec->channels)*1000000000/spec->freq;
        if (elapsed>profile.period) profile.over++;
        if (elapsed>profile.slowest) profile.slowest=elapsed;
        profile.total+=elapsed;
        profile.calls++;
    }
}

void bl_audio_start(const void *initial, uint64_t bytes, uint64_t mask, uint64_t more, uint64_t most, uint64_t extra) {
    stream=malloc(bytes);
    if (!stream) { perror("BLOOM | audio stream"); exit(1); }
    memcpy(stream,initial,bytes);
    enabled[0]=mask; enabled[1]=more; enabled[2]=most; enabled[3]=extra;
    pending=&queue[0];
    if (device && !SDL_SetAudioPostmixCallback(device,feed,NULL)) {
        fprintf(stderr,"BLOOM | audio callback unavailable: %s\n",SDL_GetError());
        pending=NULL;
    }
}

void bl_audio_listen(const Ear *ear) {
    if (pending) pending->ear=*ear;
}

void bl_audio_play(const Trigger *event) {
    if (!pending || event->id>=64*(sizeof enabled/sizeof enabled[0]) || !(enabled[event->id>>6] & (UINT64_C(1)<<(event->id&63)))) return;
    size_t slot=pending->count;
    if (slot==EVENTS) {
        lost++;
        slot=bl_audio_victim(pending->events,EVENTS,event->id);
        if (slot==EVENTS) return;
    } else pending->count++;
    pending->events[slot]=*event;
}

void bl_audio_write(const float *samples, size_t count) {
    uint16_t pcm[count];
    for (size_t i=0;i<count;i++) pcm[i]=SDL_Swap16LE((uint16_t)lrintf(samples[i]*32767));
    if (fwrite(pcm,sizeof *pcm,count,capture)!=count) { perror("BLOOM_AUDIO_OUT"); exit(1); }
}

void bl_audio_mix(double dt) {
    if (!pending) return;
    if (capture) {
        accept(pending);
        pending->count=0;
        // Headless timing covers the same mixing work, plus the file write.
        uint64_t begin=profile.active ? SDL_GetTicksNS() : 0;
        bl_audio_capture(stream,pool,pool_size,dt);
        if (profile.active) {
            uint64_t elapsed=SDL_GetTicksNS()-begin;
            if (elapsed>(uint64_t)(dt*1e9)) profile.over++;
            if (elapsed>profile.slowest) profile.slowest=elapsed;
            profile.total+=elapsed;
            profile.calls++;
        }
        return;
    }
    unsigned w=atomic_load_explicit(&published,memory_order_relaxed);
    unsigned r=atomic_load_explicit(&consumed,memory_order_acquire);
    if (w-r==QUEUE-1) { lost+=pending->count; pending->count=0; return; }
    Packet *next=&queue[(w+1)%QUEUE];
    next->ear=pending->ear;
    next->count=0;
    atomic_store_explicit(&published,w+1,memory_order_release);
    pending=next;
}

void bl_audio_close(void) {
    pending=NULL;
    if (device) {
        SDL_SetAudioPostmixCallback(device,NULL,NULL);
        SDL_CloseAudioDevice(device);
        SDL_QuitSubSystem(SDL_INIT_AUDIO);
        device=0;
    }
    if (capture && fclose(capture)) { perror("BLOOM_AUDIO_OUT"); exit(1); }
    capture=NULL;
    if (profile.active) {
        MixStats stats={0};
        if (stream) bl_audio_stats(stream,&stats);
        fprintf(stderr,"BLOOM | audio: %llu frames, peak %llu voices, %llu steals, %llu dropped; "
            "%llu callbacks, mean %.3f ms, max %.3f ms, %llu over budget, %llu late gaps; "
            "limiter max %.1f dB, over 1 dB %.2f%%, over 3 dB %.2f%%; "
            "score %.1f s, fight %.1f s, ducked %.1f s\n",
            (unsigned long long)stats.samples,(unsigned long long)stats.peak,
            (unsigned long long)stats.stolen,(unsigned long long)(lost+stats.missed),
            (unsigned long long)profile.calls,
            profile.calls ? profile.total*1e-6/profile.calls : 0.0,profile.slowest*1e-6,
            (unsigned long long)profile.over,(unsigned long long)profile.late,
            stats.samples ? -20.0*log10(stats.floor) : 0.0,
            stats.samples ? 100.0*stats.limited1/stats.samples : 0.0,
            stats.samples ? 100.0*stats.limited3/stats.samples : 0.0,
            (double)stats.scored/RATE,(double)stats.full/RATE,(double)stats.ducked/RATE);
        // Every change of music: when it was asked for, and how long it waited.
        static const char *const did[]={"?","door in-a","door in-b","way out","way out b","stayed","quiet","silence",
            "fight returns","turn","turn low","death","lead rests","lead back"};
        static const char *const why[]={"?","bout","pack","duel","flood","dam","all fallen","left behind","lull"};
        Note n;
        for (uint64_t i=0;stream && bl_audio_note(stream,i,&n);i++)
            fprintf(stderr,"BLOOM | score %7.2f s  %-13s %-11s wait %6.3f s  bar %2lld  slot %lld\n",(double)n.at/RATE,did[n.kind],
                n.kind<6 ? why[n.why] : "",(double)n.wait/RATE,(long long)n.bar,(long long)n.cue);
    }
    free(stream); stream=NULL;
    free(pool); pool=NULL; pool_size=0;
    memset(&profile,0,sizeof profile);
    lost=0;
    queue[0]=(Packet){0};
    atomic_store(&published,0); atomic_store(&consumed,0);
}
