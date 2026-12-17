# Retained UI scene

The retained scene ports [ui_scene](https://github.com/silk-lang/modules/tree/f87d615/lib/graphics/modules/ui_scene) from Silk. [ui_scene.vel](ui_scene.vel) records primitives, layers, scroll groups and replay. [scene_cpu.vel](scene_cpu.vel) is the CPU reference renderer. The other `scene_*.vel` files hold bounds and radii, placement, property-tree overrides, colors and the CPU atlas store.

## What maps to what

| Silk | Vel |
|---|---|
| `scene.silk` | `ui_scene.vel` (`Scene`, `Primitive`, `LayerInfo`) |
| `primitives.silk`, `radii.silk`, `bounds_tree.silk` | `scene_bounds.vel`, `ui_scene.vel` |
| `cpu.silk` (`CpuRenderer`, `AtlasPixels`) | `scene_cpu.vel`, `scene_atlas.vel` |
| `color.silk` (`rgb`, `mix`, `RampCache`, ...) | `scene_color.vel` |
| `effects.silk` (filter matrices, drop shadows) | `scene_effects.vel`, `LayerEffects` |
| `property_tree.silk` | `scene_properties.vel` |
| `placement.silk` | `scene_placement.vel` |
| `path_cache.silk` | `path_cache.vel` |
| `scroll.silk` | scroll groups in `ui_scene.vel` |

The Vel scene keeps one `Primitive` record with a `kind` instead of Silk's separate quad, shadow, underline and sprite types. Scroll groups are layers that the renderer paints straight into their parent when they need no surface of their own. Silk instead keeps a scroll group index and resolves placements per frame. Colors are packed `0xRRGGBBAA` words in primitives. `scene_color.vel` provides Silk's float color helpers for callers that need CSS Color 4 mixing and cached ramps.

## Tests

All 32 named upstream tests have checks in [scene_tests.vel](scene_tests.vel), [scene_cpu_tests.vel](scene_cpu_tests.vel), [path_cache_tests.vel](path_cache_tests.vel) and [scene_parity_tests.vel](scene_parity_tests.vel). [The golden harness](scene_goldens/main.vel) draws the four upstream fixtures and compares them with Silk's PNGs, allowing two levels per channel as Silk does. The worst difference is one level. `vel task graphics check` runs it on both backends.

## Performance

[The golden harness](scene_goldens/main.vel) with `--bench` builds and draws each fixture 41 times and prints the median in microseconds. [silk_bench](scene_goldens/silk_bench) is Silk's own golden program with the same loop around `renderFixture`, which also allocates atlas tiles for the cards fixture.

Medians of five interleaved launches on logical CPU 2 of a shared 4-core Linux x86-64 VM, December 16 2026. Vel release 687-5adadacfbff2 at -O3. Silk 0.1.0-dev.119 with `--optimization speed`. Other jobs were running on the host, so differences under about 5% are noise.

| Fixture | Silk LLVM | Vel LLVM | Silk direct | Vel direct |
|---|---:|---:|---:|---:|
| cards | 3513 | 4115 | 13453 | 5669 |
| borders | 1680 | 1621 | 3300 | 2253 |
| shadows | 2396 | 2787 | 10322 | 3899 |
| layers | 976 | 1000 | 2708 | 1660 |

The LLVM cards and shadows gaps (17% and 16%) come from the box-shadow Gaussian blur, which is `graphics.filter.gaussianBlur`. A profile of the cards fixture puts 41% of instructions in that blur. Both renderers blur all four channels of the shadow mask. Two-color gradients use a 256-entry table and plain layers skip per-pixel mask work. Before those two changes the layers fixture took 1700 microseconds.

To repeat:

```sh
vel --root . --backend=llvm -O3 -o build/scene-llvm graphics/scene_goldens/main.vel
(cd graphics/scene_goldens/silk_bench && silk build --ignore-warnings --optimization speed --backend llvm)
for i in 1 2 3 4 5; do
  taskset -c 2 graphics/scene_goldens/silk_bench/build/x86_64-unknown-linux-gnu/release/graphics-ui-scene-bench
  taskset -c 2 build/scene-llvm --bench
done
```

The Silk program needs a sibling `modules` checkout.
