# ghostty_vt

Vel package for the terminal core in `loom/modules/ghostty/vt`. It links the
same libghostty-vt 1.0.1 release. The C bridge keeps Ghostty's tagged unions,
callbacks and allocator in C. The Vel layer owns the terminal, input encoder
and snapshots. A cell borrows UTF-8 from its snapshot. The bridge returns all
cell fields in one call per grid position.

## Build and test

On Linux x86_64 with glibc, install Zig 0.17, Python 3, a C compiler and ar.
From the repository root run

```sh
python3 ghostty_vt/scripts/prepare
(cd ghostty_vt && vel run --backend=direct)
(cd ghostty_vt && vel run --backend=llvm -O3)
```

Set `ZIG`, `CC` and `AR` to override executable paths. The first run downloads
source and dependencies from the official release, checks the pinned SHA-256
hashes, builds the library offline and compiles the ABI bridge. Subsequent
runs reuse the prepared upstream library and recompile the C adapters.
Downloads, headers and archives stay under ignored `native/build`. The library
license is in `LICENSE-ghostty`.

Use `python3 ghostty_vt/scripts/prepare --wasm-only` for the freestanding
Wasm archive. The [Loom browser terminal](../loom/wasm/README.md#ghostty-terminal)
links the archive, the C bridge and a Vel allocator shared by the guest.

Use a path dependency on `ghostty_vt` and import its public types from the
package root. See `tests.vel` for terminal creation, VT writes, snapshots,
scrollback, selection, title, response bytes, key and mouse encoding. Native
executables must include the linker flags from `tasks.vel`, adjusting the
library search path relative to the build directory.

Only Linux/glibc host linking has been run. `tasks.vel` also names the
archives `scripts/prepare` leaves on macOS (the release's xcframework library
and the bridge) and on Windows (`ghostty-vt-static.lib`, `ghostty-bridge.lib`
and the system import libraries), as the upstream build plan does. Neither
has been linked on a real machine yet.
