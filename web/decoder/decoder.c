// Reads the game's .ogg files in the browser: stb_vorbis with nothing round it.
// web/build.py compiles it to web/dist/decoder.wasm; web/src/decode.js runs it.
// One file at a time: all it needs comes out of one block, taken back at the end.
#define STB_VORBIS_NO_STDIO
#define STB_VORBIS_NO_PUSHDATA_API
#define STB_VORBIS_NO_INTEGER_CONVERSION
#include "stb_vorbis.c"

#define SHOWN(name) __attribute__((export_name(name)))
enum { WORK=1<<20, SLICE=16384 }; // the largest file wants 200 KB
static char work[WORK] __attribute__((aligned(16)));
static float slice[SLICE*2];
static stb_vorbis *file;
extern unsigned char __heap_base;

void *memset(void *a,int c,size_t n) { unsigned char *p=a; while (n--) *p++=(unsigned char)c; return a; }
void *memcpy(void *a,const void *b,size_t n) { char *p=a; const char *q=b; while (n--) *p++=*q++; return a; }
int memcmp(const void *a,const void *b,size_t n) { const unsigned char *p=a,*q=b; for (;n;n--,p++,q++) if (*p!=*q) return *p-*q; return 0; }
// Never reached: the block above is all there is.
void *malloc(size_t n) { (void)n; return NULL; }
void *realloc(void *p,size_t n) { (void)p; (void)n; return NULL; }
void free(void *p) { (void)p; }
double ldexp(double x,int e) {
    while (e>1000) { x*=0x1p1000; e-=1000; }
    while (e<-1000) { x*=0x1p-1000; e+=1000; }
    union { unsigned long long i; double d; } by={(unsigned long long)(1023+e)<<52};
    return x*by.d;
}
void qsort(void *base,size_t n,size_t size,int(*order)(const void*,const void*)) {
    char *a=base;
    for (size_t gap=n/2;gap;gap/=2) for (size_t i=gap;i<n;i++) for (size_t j=i;j>=gap;j-=gap) {
        char *p=a+(j-gap)*size, *q=a+j*size;
        if (order(p,q)<=0) break;
        for (size_t k=0;k<size;k++) { char t=p[k]; p[k]=q[k]; q[k]=t; }
    }
}
// Where to put a file's bytes, and where each slice of sound is afterwards.
SHOWN("room") void *room(size_t bytes) {
    size_t need=(size_t)&__heap_base+bytes, have=__builtin_wasm_memory_size(0)*65536;
    if (need>have && __builtin_wasm_memory_grow(0,(need-have+65535)/65536)==(size_t)-1) return NULL;
    return &__heap_base;
}
SHOWN("sound") float *sound(void) { return slice; }
SHOWN("begin") int begin(int bytes) { // how many channels, or 0
    stb_vorbis_alloc block={work,WORK};
    int why;
    file=stb_vorbis_open_memory(&__heap_base,bytes,&why,&block);
    return file && file->channels<=2 && file->sample_rate==48000 ? file->channels : 0;
}
// The next frames, side by side; 0 at the end.
SHOWN("more") int more(void) {
    int got=0, n;
    while (got<SLICE && (n=stb_vorbis_get_samples_float_interleaved(file,file->channels,slice+got*file->channels,(SLICE-got)*file->channels))>0) got+=n;
    return got;
}
