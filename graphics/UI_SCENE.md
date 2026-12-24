# Retained UI scene

The retained scene ports [ui_scene](https://github.com/silk-lang/modules/tree/f87d615/lib/graphics/modules/ui_scene) from the original Silk. [ui_scene.silk](ui_scene.silk) records primitives, layers, scroll groups and replay. [scene_cpu.silk](scene_cpu.silk) is the CPU reference renderer. The other `scene_*.silk` files hold bounds and radii, placement, property-tree overrides, colors and the CPU atlas store.

## What maps to what

| Original Silk | Silk |
|---|---|
| `scene.silk` | `ui_scene.silk` (`Scene`, `Primitive`, `LayerInfo`) |
| `primitives.silk`, `radii.silk`, `bounds_tree.silk` | `scene_bounds.silk`, `ui_scene.silk` |
| `cpu.silk` (`CpuRenderer`, `AtlasPixels`) | `scene_cpu.silk`, `scene_atlas.silk` |
| `color.silk` (`rgb`, `mix`, `RampCache`, ...) | `scene_color.silk` |
| `effects.silk` (filter matrices, drop shadows) | `scene_effects.silk`, `LayerEffects` |
| `property_tree.silk` | `scene_properties.silk` |
| `placement.silk` | `scene_placement.silk` |
| `path_cache.silk` | `path_cache.silk` |
| `scroll.silk` | scroll groups in `ui_scene.silk` |

The Silk scene keeps one `Primitive` record with a `kind` instead of the original Silk's separate quad, shadow, underline and sprite types. Scroll groups are layers that the renderer paints straight into their parent when they need no surface of their own. The original Silk instead keeps a scroll group index and resolves placements per frame. Colors are packed `0xRRGGBBAA` words in primitives. `scene_color.silk` provides the original Silk's float color helpers for callers that need CSS Color 4 mixing and cached ramps.

## Tests

All 32 named upstream tests have checks in [scene_tests.silk](scene_tests.silk), [scene_cpu_tests.silk](scene_cpu_tests.silk), [path_cache_tests.silk](path_cache_tests.silk) and [scene_parity_tests.silk](scene_parity_tests.silk). [The golden harness](scene_goldens/main.silk) draws the four upstream fixtures and compares them with the original Silk's PNGs, allowing two levels per channel as the original Silk does. The worst difference is one level. `silk task graphics check` runs it on both backends.

## Performance

[The golden harness](scene_goldens/main.silk) with `--bench` builds and draws each fixture 41 times and prints the median in microseconds. [silk_bench](scene_goldens/original_bench) is the original Silk's own golden program with the same loop around `renderFixture`, which also allocates atlas tiles for the cards fixture.

Microseconds, medians of five interleaved launches on logical CPU 2 of a shared 4-core Linux x86-64 VM, December 17 2026 (load average about 0.1 to 0.5). Silk release 716-c6d82654c2d9 at -O3, from main 13190c2. The original Silk 0.1.0-dev.119 with `--optimization speed`. The original Silk direct is from the earlier run with Silk 687 (4254 the original Silk LLVM on cards then), where it took 15911, 4021, 12237 and 3061. Differences under about 5 to 10% are noise.

| Fixture | Original Silk LLVM | Silk LLVM | Ratio | Silk direct | Ratio |
|---|---:|---:|---:|---:|---:|
| cards | 3944.7 | 3343.2 | 0.85 | 4575.6 | 1.16 |
| borders | 1815.2 | 1664.8 | 0.92 | 2355.3 | 1.30 |
| shadows | 2401.9 | 1991.0 | 0.83 | 2889.8 | 1.20 |
| layers | 973.4 | 1045.8 | 1.07 | 1677.5 | 1.72 |

Silk LLVM is now faster than the original Silk on cards, borders and shadows. Layers, which has no blur, moved between 1104 and 1155 across runs against the original Silk's 1041 to 1209, so it is within the noise. On December 16 cards and shadows were 17% and 16% slower than the original Silk on LLVM, because the box-shadow blur took 41% of the cards fixture. Two changes closed that, both output-identical: `graphics.filter.gaussianBlur` now slides sums over strips of columns as the original Silk's does (see [FILTER.md](FILTER.md)), and box shadows, whose field is one alpha lane, go through `blurMask`, which blurs one byte per pixel instead of four, as the original Silk's own `blur` of a one-byte mask keeps only alpha. Two-color gradients use a 256-entry table and plain layers skip per-pixel mask work.

To repeat:

```sh
silk --root . --backend=llvm -O3 -o build/scene-llvm graphics/scene_goldens/main.silk
(cd graphics/scene_goldens/original_bench && $ORIGINAL_SILK build --ignore-warnings --optimization speed --backend llvm)
for i in 1 2 3 4 5; do
  taskset -c 2 graphics/scene_goldens/original_bench/build/x86_64-unknown-linux-gnu/release/graphics-ui-scene-bench
  taskset -c 2 build/scene-llvm --bench
done
```

The original Silk program needs a sibling `modules` checkout.

## Draw ordering

Every primitive takes a draw order from its layer's bounds tree, which is the same Box2D-style tree as the original Silk's `bounds_tree.silk`. Fresh submissions query and insert once per primitive in both implementations. A replay is cheaper, as in the original Silk's `replayRun`: a run of consecutive draws in one layer is placed with one query for the union of their bounds, keeps its relative orders, and then stands in the tree as that union at the run's top order. The scene sorts keys by kind first and merges only a kind whose orders arrived out of order, the way the original Silk keeps one sorted list per kind. Scroll positions are found through an index by node, as the original Silk's `ScrollIndex`.

[The ordering benchmark](scene_order_bench/main.silk) and [its original Silk twin](scene_order_bench/original/src/main.silk) build two scenes and print median microseconds over 41 frames. The wall has 600 cards of 31 primitives each, with no scroll group. The feed has 200 cards of 361 primitives each in a scroll group whose clip shows nine of them. For each scene, submit measures clearing the scene, adding every primitive and finishing. Replay measures replaying the whole previous frame and finishing.

Both benchmarks add primitives through the typed adders (`Quad` with a solid `Background`, and `GlyphSprite`), as the original Silk twin does. The Silk benchmark also prints `wall-submit-primitive` and `feed-submit-primitive`, which build the same scenes through `Scene.submit` with a full `Primitive`.

The table gives milliseconds as the median of five interleaved launches on one CPU (`taskset -c 2`) on December 17 2026, at a load average of about 0.1 to 0.5. Silk is release 716-c6d82654c2d9 at -O3 from main 13190c2; the original Silk is 0.1.0-dev.119 with `--optimization speed`. The `Primitive` rows build the same scenes through `Scene.submit`; the original Silk has no such path, so their ratios are against its typed rows.

| Scene | Original Silk LLVM | Silk LLVM | Ratio | Silk direct | Ratio |
|---|---:|---:|---:|---:|---:|
| wall submit | 12.47 | 9.07 | 0.73 | 15.86 | 1.27 |
| wall replay | 0.91 | 1.24 | 1.35 | 1.73 | 1.90 |
| feed submit | 2.74 | 2.05 | 0.75 | 3.85 | 1.40 |
| feed replay | 0.13 | 0.16 | 1.16 | 0.26 | 1.96 |
| wall submit, `Primitive` | | 9.05 | 0.73 | 16.91 | 1.36 |
| feed submit, `Primitive` | | 3.87 | 1.41 | 5.74 | 2.09 |

Replay is still behind the original Silk on LLVM. It is not a regression (it was 1.19 to 1.20 against the original Silk's 1.00 before) and it is not the order work: with `finish` taken out, replaying the wall costs about 1.05 of its 1.2 ms, which is the copy of 18,600 `Primitive` records of about 310 bytes each from the previous scene. The original Silk copies small per-kind records. Turning off the per-kind lists in `finish` changed nothing (1.12 against 1.14 ms), and copying each run of consecutive records with one `pushSlice` instead of one push per record made the wall slower (1.35 ms on LLVM, 1.64 on direct), so neither was kept. Closing the gap needs a smaller stored record, which changes `Primitive`'s public layout.

Three changes made fresh submit as cheap as the original Silk's, with the same draw orders:

- The typed adders reject a primitive that is transparent or outside its clip before they build a `Primitive`, and pass the one they build straight to the scene, so a clipped glyph costs a few compares. Most of the feed is clipped, so this is most of its gain.
- `Scene.submit` tests plain bounds overlap before it intersects bounds.
- The bounds tree's insert descent no longer copies nodes or calls `cost` per step, which is most of the direct backend's gain on the wall. It reads each node through `self.nodes.asSlice()` inside the loop: hoisting the slice made the LLVM build about 8% slower.

The `Primitive` path is still slower than the original Silk on the feed: 3.0 to 4.4 ms on LLVM and 5.5 to 7.0 ms on direct in three runs on December 17, against the original Silk's 2.9 to 3.1 ms through its typed adders (the original Silk has no full-record path). The cost is in the caller, not in storage. A microbenchmark of 72,000 clipped glyphs takes 2.27 ms through `submit(Primitive)` on LLVM, 0.69 ms through `Scene.glyph`, and 0.87 ms just to build the `Primitive` values (about 310 bytes each) without adding them (4.10, 1.62 and 2.14 ms on direct). The compact storage below does not change that, because `submit` still takes the full record by value. The typed adders stay the fast way in: they beat the original Silk on both scenes.

Making `submit` and `Primitive.glyph` inline did not move the feed's `Primitive` rows (about 4.0 to 4.15 ms on LLVM either way), so the library keeps them as they are and the fix is at the callers. The [silkui scene painter](../silkui/scene_paint.silk) now adds glyphs and solid quads (selection, caret, composition underline bars) through `Scene.glyph` and `Scene.quad`, as the original Silk's painter does. It does not test each glyph against its clip first, so the typed adders' early rejection pays there. A temporary benchmark that paints 60 text cards of about 1,000 characters each into an 800 by 600 viewport (the median of 41 paints on LLVM, three runs, `taskset -c 3`) gave these results:

| Case | Before | After |
|---|---:|---:|
| `overflow: hidden`, 3,110 primitives kept | 7.7 to 9.0 ms | 4.3 to 5.3 ms |
| `overflow: auto`, 55,804 primitives kept | 30.9 to 37.3 ms | 35.6 to 37.6 ms |

[silkui/paint_bench](../silkui/paint_bench/main.silk) now times the same feed against [its original Silk twin](../silkui/paint_bench/original/src/main.silk), which repaints every ui-tree frame in full; the original Silk paint is its full frame minus its replayed frame. Microseconds, medians of seven interleaved launches on one CPU on December 17 2026 (load average about 1.1), release 716-c6d82654c2d9, with the fastest launch in brackets:

| Case | Original Silk LLVM | Silk LLVM | Ratio | Silk direct | Ratio |
|---|---:|---:|---:|---:|---:|
| `overflow: hidden` | 5051 (4191) | 1615 (1309) | 0.32 | 2705 (2432) | 0.54 |
| `overflow: auto` | 5020 (4202) | 3262 (2662) | 0.65 | 5395 (4861) | 1.07 |

The original Silk keeps 6,424 primitives in both cases; the Silk painter keeps 3,110 when the port clips and 6,376 when it scrolls.

In a scroll container the scene keeps every glyph, because the scene alone can scroll it into view, so nothing is rejected early and the time is unchanged within noise. That case spends most of its time outside the scene, in the painter's per-glyph text work, which is the next place to look for the full-paint cost.

Callers that already skip glyphs their clip hides stay on `submit`: [loom's native canvas](../loom/native_canvas.silk), the [xbench engine](../silkui/xbench/engine.silk), the [tree browser guest](../silkui/browser/scene.silk) and the showcase bench. For them the typed adders reject nothing more and only turn on the per-kind lists in `finish`, which nothing there reads. When we tried it, the xbench `silk-direct wall-100` first paint went from a median of 10.6 ms to 11.5 ms over 15 runs, and the tree browser benchmark did not change (64.2 against 64.5 ms per thread on LLVM, with identical images). Building the lists costs little on its own: switching them off on the typed rows of the ordering benchmark changed nothing beyond run-to-run noise on either backend. Underlines stay on `submit` everywhere, because `Scene.underline` also drops a zero thickness, which `submit` keeps.

What the per-kind layout buys the original Silk is cheap reading, and the scene already has that. `Scene.finish` builds the original Silk's per-kind lists (`Scene.quads`, `shadows`, `underlines`, `glyphs` and so on, in batch order) whenever a typed adder was used, and the GPU packing in [instances.silk](instances.silk) now reads those compact records instead of the `Primitive` list. A glyph record is about 110 bytes against about 310 for a `Primitive`, which halved the packing time of the dense renderer benchmark (see [ui_renderer/PARITY.md](ui_renderer/PARITY.md)). Scenes built only through `submit` pack from the `Primitive` list through the same record writers, and `checkSceneApi` checks that both give identical words and commands.

Gradients keep their interpolation. `Background.fromLinear` and `Background.fromStops` store the typed gradient's `Interpolation`, and the scene mixes every pair of stops in a non-sRGB space into 254 sRGB stops at steps of 1/255, as `scene_gradients.silk` does for the original Silk's ramps, so renderers still see only sRGB stops. `checkSceneApi` tests an Oklab red to blue gradient against `mix` within 2 levels per channel. A two-stop linear gradient also keeps its stop offsets: `Background.fromLinear` sets `offsets`, `fromOffset` and `toOffset` when they are not 0 and 1, `linearGradient` returns them, and the scene turns such a gradient into kept stops at those offsets, so the color is flat before the first and after the second, as in the original Silk's `Background.Linear`. `checkSceneApi` tests offsets of 0.25 and 0.75 on the CPU renderer.

To repeat:

```sh
silk --root . --backend=llvm -O3 -o build/order-llvm graphics/scene_order_bench/main.silk
(cd graphics/scene_order_bench/original && $ORIGINAL_SILK build --ignore-warnings --optimization speed --backend llvm)
for i in 1 2 3 4 5; do
  taskset -c 2 graphics/scene_order_bench/original/build/x86_64-unknown-linux-gnu/release/graphics-scene-order-bench
  taskset -c 2 build/order-llvm
done
```

For the direct columns, build Silk with `--backend=direct` and the original Silk twin with `--backend direct`.

### Compact storage

The scene no longer stores a 312-byte `Primitive` for each draw. Each draw gets a 96-byte record (`Slim` in [ui_scene.silk](ui_scene.silk)): bounds, the mask's box, the atlas tile, the color, opacity, the layer index, the kind, grayscale and nearest flags and quarter turns. That is every field a plain quad, glyph or image uses. A primitive with any other field off its default (corner radii, a border, a gradient, mask radii, stops, coverage, a clip, any shadow or underline parameter) also keeps its whole `Primitive` in a cold list, and its record holds the index. Floats are compared bit for bit, so a rebuilt primitive is exactly the one that was added, -0.0 included. `Scene.primitive` now returns a `Primitive` by value, rebuilt from the record or copied from the cold list. A replayed run copies records and copies only the cold entries it needs. `copyFrom` copies both lists in bulk, since cold indices are kept.

The original Silk stores small per-kind records and replays them. The table gives milliseconds, the median of five interleaved launches pinned to one CPU (`taskset -c 2`) on LLVM at a load average of about 1 on 4 CPUs, December 17. Before is silk-modules main at ffb560b.

| Row | Original Silk | Silk before | Silk after |
|---|---:|---:|---:|
| wall submit | 14.13 | 9.32 | 8.74 |
| wall replay | 0.95 | 1.26 | 0.59 |
| feed submit | 2.88 | 1.92 | 2.00 |
| feed replay | 0.15 | 0.14 | 0.08 |
| wall submit, `Primitive` | | 8.89 | 8.72 |
| feed submit, `Primitive` | | 3.75 | 3.60 |

Replay is now faster than the original Silk on both scenes: it was 1.33 times the original Silk on the wall. Submitting through a full `Primitive` on the feed is still about 1.25 times the original Silk's typed path, because the caller builds and passes the 312-byte record before the scene sees it. The [silkui paint benchmark](../silkui/paint_bench/main.silk) did not change beyond noise (before and after: 1.54 and 1.60 ms hidden, 3.29 and 3.22 ms auto), and neither did the [renderer benchmark](ui_renderer/bench/main.silk) (dense build 2.13 and 2.02 ms, encode 0.27 and 0.27 ms, against the original Silk's 2.98 and 0.30 ms; three runs).
