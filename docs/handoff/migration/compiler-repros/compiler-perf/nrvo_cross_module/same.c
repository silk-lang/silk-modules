typedef struct { unsigned long a[23]; unsigned x; } Big;
__attribute__((noinline)) void tweak(Big *b);
static inline __attribute__((always_inline)) Big makeKey(const Big *input) { Big key = *input; tweak(&key); return key; }
__attribute__((noinline)) unsigned use(const Big *b);
__attribute__((noinline)) int caller(const Big *input) { Big key = makeKey(input); return use(&key) == 4 ? 0 : 1; }
