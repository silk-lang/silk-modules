typedef struct { unsigned long a[30]; } Big;
typedef struct { Big big; unsigned long tag; } Pair;
Big make(unsigned long seed); unsigned long sink(const Pair *p); unsigned long byValue(Big b);
unsigned long sretTemps(unsigned long seed) {
  unsigned long t = 0;
  { Pair p = { make(seed), 1 }; t += sink(&p); }
  { Pair p = { make(seed + 1), 2 }; t += sink(&p); }
  { Pair p = { make(seed + 2), 3 }; t += sink(&p); }
  { Pair p = { make(seed + 3), 4 }; t += sink(&p); }
  return t;
}
unsigned long byvalTemps(unsigned long seed) {
  unsigned long t = 0;
  { Big b = make(seed); t += byValue(b); }
  { Big b = make(seed + 1); t += byValue(b); }
  { Big b = make(seed + 2); t += byValue(b); }
  { Big b = make(seed + 3); t += byValue(b); }
  return t;
}
