# GPU Metal

The independent `gpu_metal` package exposes the pinned metal-rs revision
`e47bc888d3837f85ea8b01c9e66ccf73236293b9` through the original MIT or
Apache-2.0 Objective-C bridge. It includes the source under `native/` and
the Silk translations of the upstream Silk declarations. No Apple SDK or
precompiled native library is bundled.

Import `metal { core, device, encoder, library, pipeline, raytracing, resources, runtime, types }`
with a local `metal` dependency pointing to this directory. The raw entry
points are unsafe. Callers must check selector availability, keep command
resources and callback contexts alive, and synchronize GPU access. Adopt
+1 references with `runtime.Object.adopt`, use `retain` for borrowed objects,
and use `into_raw` to transfer ownership. Command buffers and encoders are
borrowed despite their `new_` names. Keep the autorelease pool on its
creating thread until borrowed handles are no longer used.

The public names match the original Silk package, with `defaultValue()` replacing
the reserved word `default`. The 703 constants and 21 value records are
portable on tested 64-bit hosts. The raw API is enabled on Darwin.
`--cfg metalProbe` is for compile-only checks of these declarations.

## Verification

Run the following from the repository root with Silk and a C compiler on PATH.

```sh
python3 gpu/metal/check.py
python3 gpu/metal/check.py --source ../modules/lib/native/modules/gpu/metal
```

The optional inventory check compares 1,216 upstream method mappings with
the generated declarations and checks the corresponding bridge symbols.
The checks run 21 size and alignment comparisons, 70 field offsets, and
by-value C calls for nested records and clear colors on both Silk backends.
They also cross-compile the package and examples to arm64 and x86_64 Mach-O
using LLVM and run the unsupported-backend test from a relocated package
tree on Linux. Use `SILK` to choose another compiler executable.

The Linux checks passed. **Apple SDK compilation, macOS linking, hardware
execution and performance remain unverified.** On macOS 14+ with the
Xcode command line tools, run the hardware suite.

```sh
python3 gpu/metal/check.py --hardware
```

This compiles the Objective-C bridge via `xcrun clang` without ARC and
with blocks, then links Foundation, Metal, QuartzCore and
MetalPerformanceShaders. The compute test checks 257 results, blit
readback, shader errors, a UTF-8 resource label and a completion callback.
The headless render test checks clear/store actions, triangle coverage and
RGBA8 readback. The suite also exercises the high-level compute and texture
wrapper. Each hardware executable returns 77 if no device is available.
Hardware coverage for ray tracing, capture, private selectors, MPS and
window presentation would require additional tests.

## Refreshing the declarations

```sh
python3 gpu/metal/generate.py ../modules/lib/native/modules/gpu/metal
```

This reads the pinned upstream Silk declaration files, refreshes the
Objective-C sources and licenses, and leaves the handwritten runtime,
examples and tests intact. The optional sibling checkout is only needed
for regeneration or the source inventory audit.
