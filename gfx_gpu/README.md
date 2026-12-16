# GPU resource storage

Use `storage = { path = "../vel-modules/gfx_gpu" }` under `[dependencies]`. The [package consumer](../gfx/example/src/storage_checks.vel) exercises both upstream generation tests on CPU. Device and queue operations live in the [WebGPU bindings](../gpu/webgpu/).

* `SlotMap<T>` owns its entries. Keep the complete `Handle`, including its generation. `remove` moves the value back to the caller and links the free slot without allocating. The next insertion reuses the most recent hole. `clear` drops live entries and advances the generation so old handles stay stale. Generation values are finite and can wrap after 2³² − 1 increments.
* `StagingSlab` starts empty and grows geometrically from 4 KiB. Check `generation()` after growth and discard old native pointers when it changes. WebAssembly hosts must also refresh views whenever their memory buffer changes. Rust-style slices borrow the slab for ordinary Vel calls.
* Use `alignedBytesPerRow` for 256-byte copy alignment. Zero denotes an empty or overflowing row. `unpackRgba8` and `unpackRgba16f` write caller-owned output, skip row padding and return false before writing for invalid dimensions or short input or output. The half converter is also used by [EXR and studio environments](../gfx/textures/).
