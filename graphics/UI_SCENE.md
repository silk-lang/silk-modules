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

Medians of seven interleaved launches on logical CPU 1 of a shared 4-core Linux x86-64 VM, December 17 2026. Vel release 687-5adadacfbff2 at -O3. Silk 0.1.0-dev.119 with `--optimization speed`. Other jobs were running on the host and slowed both programs, so differences under about 5 to 10% are noise.

| Fixture | Silk LLVM | Vel LLVM | Silk direct | Vel direct |
|---|---:|---:|---:|---:|
| cards | 4254 | 3935 | 15911 | 5324 |
| borders | 2025 | 1889 | 4021 | 2589 |
| shadows | 2556 | 2391 | 12237 | 3329 |
| layers | 1041 | 1155 | 3061 | 2006 |

Vel LLVM is now faster than Silk on cards, borders and shadows. Layers, which has no blur, moved between 1104 and 1155 across runs against Silk's 1041 to 1209, so it is within the noise. On December 16 cards and shadows were 17% and 16% slower than Silk on LLVM, because the box-shadow blur took 41% of the cards fixture. Two changes closed that, both output-identical: `graphics.filter.gaussianBlur` now slides sums over strips of columns as Silk's does (see [FILTER.md](FILTER.md)), and box shadows, whose field is one alpha lane, go through `blurMask`, which blurs one byte per pixel instead of four, as Silk's own `blur` of a one-byte mask keeps only alpha. Two-color gradients use a 256-entry table and plain layers skip per-pixel mask work.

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

## Draw ordering

Every primitive takes a draw order from its layer's bounds tree, which is the same Box2D-style tree as Silk's `bounds_tree.silk`. Fresh submissions query and insert once per primitive in both implementations. A replay is cheaper, as in Silk's `replayRun`: a run of consecutive draws in one layer is placed with one query for the union of their bounds, keeps its relative orders, and then stands in the tree as that union at the run's top order. The scene sorts keys by kind first and merges only a kind whose orders arrived out of order, the way Silk keeps one sorted list per kind. Scroll positions are found through an index by node, as Silk's `ScrollIndex`.

[The ordering benchmark](scene_order_bench/main.vel) and [its Silk twin](scene_order_bench/silk/src/main.silk) build two scenes and print median microseconds over 41 frames. The wall has 600 cards of 31 primitives each, with no scroll group. The feed has 200 cards of 361 primitives each in a scroll group whose clip shows nine of them. For each scene, submit measures clearing the scene, adding every primitive and finishing. Replay measures replaying the whole previous frame and finishing.

Both benchmarks add primitives through the typed adders (`Quad` with a solid `Background`, and `GlyphSprite`), as the Silk twin does. The Vel benchmark also prints `wall-submit-primitive` and `feed-submit-primitive`, which build the same scenes through `Scene.submit` with a full `Primitive`.

The table gives milliseconds as the median of five interleaved launches on one CPU (`taskset -c 2`), at a load average of about 2 on 4 CPUs. Before is vel-modules main at cee4c15, whose benchmark went through `Scene.submit`, and after is this change.

| Scene | Silk LLVM | Vel LLVM before | Vel LLVM after | Silk direct | Vel direct before | Vel direct after |
|---|---:|---:|---:|---:|---:|---:|
| wall submit | 15.09 | 9.08 | 9.29 | 19.89 | 28.38 | 19.67 |
| wall replay | 1.00 | 1.19 | 1.20 | 1.66 | 1.85 | 1.83 |
| feed submit | 2.90 | 4.05 | 2.12 | 3.84 | 12.25 | 4.51 |
| feed replay | 0.12 | 0.16 | 0.16 | 0.26 | 0.29 | 0.29 |

Three changes made fresh submit as cheap as Silk's, with the same draw orders:

- The typed adders reject a primitive that is transparent or outside its clip before they build a `Primitive`, and pass the one they build straight to the scene, so a clipped glyph costs a few compares. Most of the feed is clipped, so this is most of its gain.
- `Scene.submit` tests plain bounds overlap before it intersects bounds.
- The bounds tree's insert descent no longer copies nodes or calls `cost` per step, which is most of the direct backend's gain on the wall. It reads each node through `self.nodes.asSlice()` inside the loop: hoisting the slice made the LLVM build about 8% slower.

The `Primitive` path is still slower than Silk on the feed, 3.76 ms on LLVM and 7.02 ms on direct, because it builds and copies a 304-byte record for every primitive where Silk passes a small struct for each kind. Feed submit on direct is still about 17% slower than Silk direct, although callgrind counts fewer instructions for Vel (7.86G against 13.95G for the whole benchmark), so the gap is likely memory traffic from the larger records.

Gradients keep their interpolation. `Background.fromLinear` and `Background.fromStops` store the typed gradient's `Interpolation`, and the scene mixes every pair of stops in a non-sRGB space into 254 sRGB stops at steps of 1/255, as `scene_gradients.vel` does for Silk's ramps, so renderers still see only sRGB stops. `checkSceneApi` tests an Oklab red to blue gradient against `mix` within 2 levels per channel.

To repeat:

```sh
vel --root . --backend=llvm -O3 -o build/order-llvm graphics/scene_order_bench/main.vel
(cd graphics/scene_order_bench/silk && silk build --ignore-warnings --optimization speed --backend llvm)
for i in 1 2 3 4 5; do
  taskset -c 2 graphics/scene_order_bench/silk/build/x86_64-unknown-linux-gnu/release/graphics-scene-order-bench
  taskset -c 2 build/order-llvm
done
```

For the direct columns, build Vel with `--backend=direct` and the Silk twin with `--backend direct`.
