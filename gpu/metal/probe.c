// Device-independent C ABI checks for records passed by value.
#include <stdint.h>
typedef struct { uint64_t x,y,z; } Triple;
typedef struct { Triple origin,size; } Region;
typedef struct { double r,g,b,a; } Color;

Triple probe_size(Region rect) {
  return (Triple){rect.size.x + rect.origin.x, rect.size.y + rect.origin.y, rect.size.z + rect.origin.z};
}
Color probe_color(Color color) { return (Color){color.a,color.b,color.g,color.r}; }
