/* The same shape in C, for clang's frame size with lifetime markers. */
typedef struct { float values[57]; } Big;
typedef struct { unsigned char tag; union { Big ok; unsigned code; } u; } Result;
__attribute__((noinline)) Result leaf(float seed);
float eightTemporaries(float seed) {
  float sum = 0;
  { Result r = leaf(seed); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[1]; }
  { Result r = leaf(seed + 1); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[2]; }
  { Result r = leaf(seed + 2); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[3]; }
  { Result r = leaf(seed + 3); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[4]; }
  { Result r = leaf(seed + 4); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[5]; }
  { Result r = leaf(seed + 5); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[6]; }
  { Result r = leaf(seed + 6); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[7]; }
  { Result r = leaf(seed + 7); if (r.tag) return -1; Big a = r.u.ok; sum += a.values[8]; }
  return sum;
}
