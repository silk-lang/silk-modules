typedef struct { float x, y; } P; typedef struct { P v[40]; _Bool flag; } Mid;
static inline __attribute__((always_inline)) Mid midZero(void) { Mid m = {0}; return m; }
__attribute__((noinline)) void fill(Mid *out) { *out = midZero(); }
