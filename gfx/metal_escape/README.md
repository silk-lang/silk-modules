# Metal compute escape hatch

`gfx_metal_escape` depends on the local [gpu_metal](../../gpu/metal/README.md)
package. `MetalEscape.isSupported()` checks for a default Metal device.
`create()` owns a device and command queue. `deviceName(a)`,
`compileAndRunComputeU32(a, source, entry, input)` and
`runTextureComputeRgba8(a, source, entry, width, height)` take an
`AllocRef` and return owned vectors. Source and entry are NUL-terminated
UTF-8 byte slices. Invalid UTF-8, empty or unterminated strings and embedded NULs are
rejected before dispatch. The compute kernel reads buffer 0 and writes
buffer 1. The 2D kernel writes texture 0. Calls wait for command completion.

Compute reads shared memory directly after completion. The texture path
pads readback rows to 256 bytes for discrete GPUs, then strips the padding
to return tightly packed RGBA8 pixels. These changes have **not been
tested on Apple hardware**. No Metal performance comparison is available.

On non-Darwin hosts, creation returns `GfxError.UnsupportedOnBackend`.
Run `silk run --backend=direct` and `silk run --backend=llvm` in this directory
to check the fallback. Run `./cross.sh` to cross-compile the darwin branch, with the original Silk's gate 24
kernels and checks, to arm64 and x86_64 macOS objects on any host. See the [Metal verification instructions](../../gpu/metal/README.md)
for Apple Silicon and Intel macOS cross-compilation and the macOS hardware
test covering 257 compute values and a 17×13 texture.
