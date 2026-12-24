// Silk currently emits the MSVC ABI and uses a POSIX-shaped libc allocator.
// The MinGW runtime exports the same stack probe under the GNU symbol.
#include <errno.h>
#include <stdint.h>
#include <stdlib.h>
__asm__(".globl __chkstk\n__chkstk:\n  jmp ___chkstk_ms\n");
int _fltused = 0x9875;
int *__errno_location(void) { return _errno(); }
int posix_memalign(void **out, size_t alignment, size_t size) {
    if (alignment < sizeof(void *) || (alignment & (alignment - 1))) return EINVAL;
    // The returned allocation must be compatible with ordinary free/realloc.
    void *block = malloc(size);
    if (!block || (uintptr_t)block % alignment != 0) {
        free(block);
        return ENOMEM;
    }
    *out = block;
    return 0;
}
