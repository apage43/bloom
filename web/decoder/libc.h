// The little of the C library that stb_vorbis.c asks for, for a build that has
// none. See decoder.c.
#pragma once
typedef __SIZE_TYPE__ size_t;
#define NULL ((void*)0)
#define assert(x) ((void)0)
#define alloca __builtin_alloca
#define floor __builtin_floor
#define fabs __builtin_fabs
#define sqrt __builtin_sqrt
#define abs __builtin_abs
#define M_PI 3.14159265358979323846
void *malloc(size_t); void *realloc(void*,size_t); void free(void*);
void *memcpy(void*,const void*,size_t); void *memset(void*,int,size_t); int memcmp(const void*,const void*,size_t);
void qsort(void*,size_t,size_t,int(*)(const void*,const void*));
double ldexp(double,int);
// From the browser. They only fill tables, which are rounded to floats.
double sin(double); double cos(double); double exp(double); double log(double); double pow(double,double);
