# silk-direct: the xbench scenes on Silk

`silk-direct` is a Silk port of the Silk UI xbench app `silk-direct`. The Silk original is
[`silk-ui/xbench/apps/silk-direct/src/main.silk` at modules f87d615](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/xbench/apps/silk-direct/src/main.silk).

The app does the following:

- It reads the same corpus (`content/corpus.txt`), the same pictures (`assets/images/picture-N.png`) and the same stylesheet (`style/bench.css`).
- It makes every node itself with create, class, text and insert. There is no JavaScript, no framework and no diff.
- It runs the scene scripts of [SCENES.md](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/xbench/SCENES.md) step for step: `feed`, `wall`, `stream` and `churn`, each with an optional `-N` size.
- It prints the `XB ...` lines of [PROTOCOL.md](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/xbench/PROTOCOL.md) on standard error.

Like `silk-direct` under `SILK_UI_BENCH`, it always runs windowless:

- Frames run back to back on a fake clock that moves 1/120 s a frame.
- Each frame that has changes does real style, layout and text shaping.
- Each changed frame also prepares a CPU paint list: quads, glyphs, images and glyph atlas tiles. There is no GPU.

| File | What it is |
|---|---|
| `main.silk` | `silk-direct`: the scene scripts, node by node |
| `engine.silk` | The engine both apps share: style, inline text, layout passes and the paint list (`App`) |
| `loom_app.silk` | `silk-loom`, the Loom app (see [silk-loom](#silk-loom-the-loom-app)) |
| `sheet.silk` | `silk-direct-sheet`. Compiles `bench.css` to VCS1 and embeds its four fonts as `data:` URLs. |
| `build.sh` | Builds both programs and writes `out/` |
| `runner/apps_silk.py` | The `silk-direct` and `silk-loom` entries for the upstream runner's `APP_TABLE` |
| `runner/xbench_silk.py` | Runs the upstream runner, unmodified, with `silk-direct` added |
| `runner/table.py` | Median tables from a results file |

## Build and run

You need Silk release 11668-5e403891cd5b or newer, and an upstream modules checkout. The commands below assume the checkout is at `../modules` beside `silk-modules`.

```sh
cd silkui/xbench
./build.sh ../../../modules/silk-ui/xbench   # the argument is the upstream xbench directory
cd out && SILK_UI_BENCH=2000 ./silk-direct feed-100   # one scene by hand
```

`build.sh` writes the following files:

- `out/silk-direct`
- `out/assets/app.vcs`, the compiled sheet with its fonts
- `out/assets/corpus.txt`
- `out/assets/picture-0.png` … `picture-3.png`
- `out/VERSION`

The program reads its assets from `assets/` in its working directory. Set `SILK_DIRECT_ASSETS` to read them from another directory.

The program reads these environment variables:

- `SILK_UI_BENCH=<frames>`: the frame budget. The default is 1,000,000.
- `SILK_UI_HEADLESS`: accepted, but has no effect. The app is always headless.
- `XB_CONTENT_VISIBILITY`: read, but see the differences below.
- `SILK_DIRECT_TRACE=1`: prints a line for each layout frame, and the scroll range at each mark.

Through the xbench runner, the cpu suite runs as below. Use `taskset` to keep the run off CPUs that other work is using.

```sh
taskset -c 0-2 python3 runner/xbench_silk.py --xbench ../../../modules/silk-ui/xbench \
    run --suite cpu --runs 3 --apps silk-direct,silk-direct --scenes feed,wall,stream,churn
python3 runner/table.py              # medians of the last session in results/cpu.jsonl
```

`--xbench` names the upstream `silk-ui/xbench` directory. Without it, the runner uses `$XBENCH`, and then `<silk-modules>/../modules/silk-ui/xbench`.

The runner imports the upstream `runner/apps.py` and `runner/xbench.py` unchanged. It adds `silk-direct` to their `APP_TABLE`, with the launch that `silk_launch` gives an original Silk app in the cpu suite:

- `[binary, scene]`, with the binary's directory as the working directory;
- `SILK_UI_HEADLESS=1` and `SILK_UI_BENCH=1000000`;
- `fake_clock=True`.

It does not write to the upstream checkout:

- `results/cpu.jsonl` and `results/mapped-files.json` go under this directory. Use `--state DIR` to put them somewhere else.
- No bytecode is written.

The other apps, such as `silk-direct`, must already be built upstream (`apps/<app>/out/<scene>/<app>`).

`silk-direct` has no gpu suite.

For profiles, run `out/silk-direct` under `valgrind --tool=callgrind`. The function symbols are in the binary, but valgrind does not name them. It reports a PIE binary at `0x108000` above its `nm -n` addresses, so subtract that offset and look the address up in `nm`.

## Results

The results below are from the cpu suite with `--runs 3`, run with `taskset -c 0-2` on a 4-core Linux x86-64 machine. The session was 2026-12-16T22:59:43Z, with silk 687-5adadacfbff2 and modules f87d6157f4.

Each value is the median of 3 runs (1 cold and 2 warm):

- First paint is spawn to `XB first-paint`, in ms.
- ms/frame is the runner's wall clock over the driver.
- cpu is the process tree's CPU time per frame.
- Memory is PSS in MB at each mark.

| scene | measure | silk-direct | silk-direct |
|---|---|---:|---:|
| feed | first paint | 883 | 618 |
| | scroll ms/frame (cpu) | 1.63 (1.62) | 2.78 (2.75); 1.44 with scroll groups |
| | sweep ms/frame (cpu) | 39.88 (39.61) | 2.87 (2.85) |
| | mem loaded / swept | 286.1 / 289.7 | 261.9 / 264.0 |
| wall | first paint | 81 | 31 |
| | update ms/frame (cpu) | 10.65 (15.87) | 4.69 (4.63) |
| | pan ms/frame (cpu) | 0.02 (0.02) | 3.86 (3.83); 0.01 with scroll groups |
| | mem loaded / end | 59.2 / 63.9 | 21.1 / 22.9 |
| stream | first paint | 304 | 175 |
| | stream ms/frame (cpu) | 15.30 (15.18) | 7.96 (7.87) |
| | mem loaded / streamed | 141.6 / 146.4 | 104.5 / 108.0 |
| churn | first paint | 16 | 63 |
| | grow-1/2/3 ms/frame | 195 / 192 / 180 | 42 / 49 / 43 |
| | grow-1/2/3 cpu ms/frame | 355 / 353 / 332 | 41 / 49 / 43 |
| | clear-1/2/3 ms/frame | 39 / 42 / 41 | 13 / 10 / 11 |
| | mem base | 32.9 | 129.1 |
| | mem full-1 / empty-1 | 270.8 / 182.6 | 267.6 / 268.5 |
| | mem full-2 / empty-2 | 290.3 / 205.6 | 351.4 / 352.0 |
| | mem full-3 / empty-3 | 299.5 / 218.5 | 419.7 / 419.8 |

The CPU time of a one-frame driver (`clear-k`) is below the 10 ms resolution of the process clock. The runner shows it as 0 or 30.

These checks match:

- The node counts on the `bench: first frame` line are the same for both apps in every scene: feed 61,176, wall 2,897, stream 18,231 and churn 6.
- The driver frame counts are the same: scroll 600, sweep 608, update 600, pan 600, stream 900, each grow 40 and each clear 1.

## Differences from silk-direct

The script, the node tree (kinds, class strings, text, order) and the protocol output are the same.

The engine under them differs as follows.

1. **Style is cascaded by the app, not by the tree.**
   - `silkui.Tree` has no class attribute and no selector matching. The host gives each node a `layout.Style` (`Tree.setStyle`).
   - silk-direct cascades the compiled sheet with `css.Cascade`. The path is a single element `div` with the node's classes, and the parent's computed values are inherited.
   - It caches the result per (class string, parent's computed style). Feed has 51 such styles, so restyling a node is mostly one hash lookup.
   - silk-direct runs its own style engine on every node. It reports 32,829 "sheet twins" on feed.
   - Selectors that need more than one element never match. Only `.lazy > .item` is like that.
2. **`XB_CONTENT_VISIBILITY` has no effect.**
   - The `lazy` class is added, as upstream does, but the rule `.lazy > .item` never matches (see item 1).
   - silk-direct does not apply `content-visibility`. Use the default (switch off) when you compare.
3. **The app does inline formatting itself.**
   - The Silk layout has no inline formatting context: `display: inline` becomes block in `css/box.silk`, and `layout/README.md` lists full inline formatting as not done.
   - A box whose text has inline children (`b`, `i`, `k`, `a`) or more than one text child is shaped as one `silkui.text` paragraph with style spans (`TextSystem.reflowSpans`).
   - Its descendants get `display: none`, and the box gets a fixed height equal to the paragraph's height.
   - A single text child is shaped on its own and given to the tree with `Tree.setMeasurement`.
   - Text is shaped once at a guessed width. After a layout pass, any paragraph whose box width differs is shaped again at the real width. This takes up to 8 passes, like the original Silk's `frameRoot` loop. In practice it takes 2 passes on the first frame.
4. **The inline `.k` box is approximate.**
   - Its horizontal padding (`0 4px`) is not part of the line: the text does not move over for it.
   - Its background and 4 px radius are painted one rectangle a line over the span's glyphs, widened by the padding.
5. **The fragment count is not comparable.**
   - The `fragments=` figure on the `bench: first frame` line counts boxes that are not hidden, plus one for each extra line of text. Inline children have no boxes of their own.
   - On feed it is 49,481 for silk-direct and 67,425 for the original Silk.
   - `nodes=` is comparable and matches.
6. **The first-frame timings measure similar but not equal spans.**
   - `start-to-layout-ms` starts at the program's `run`.
   - `layout-ms` covers restyle, shaping and all layout passes.
   - `paint-ms` covers the paint list.
   - The original Silk's `paint-ms` is close to 0. Its frame work is counted elsewhere.
7. **Glyphs are rasterized at scale 1, not 2.**
   - the original Silk's windowless bench works at 2.0 device pixels. silk-direct works in CSS pixels.
   - `silkui/text_mask.silk` `MaskCache` keys glyphs at scale 1 only.
   - Each glyph raster has a quarter of the original Silk's pixels.
8. **Scrolling moves a painted scroll group.**
   - A vertical scroller's content is painted inside a `uiScene` scroll group, culled to its box plus 720 px above and below (`BAND`).
   - A scroll that stays within that band only moves the group's offset with `Scene.setScroll`; there is no new paint list. A scroll past it repaints.
   - `Tree.scrollTo` still moves every descendant node of the scroller (O(n) per scroll frame), so hit testing and bounds stay current. That is most of what a `scroll` frame costs now.
   - `SILK_DIRECT_VERIFY_SCROLL=1` repaints after every moved-group frame and compares the two scenes drawn by the CPU painter (boxes only; glyph textures are not given to it). wall and feed-200 matched on all 600 and 700 frames.
   - The band makes repaints larger, which is why wall `update` went from about 4.8 to 7 ms a frame.
9. **Paint is a `uiScene.Scene` list.**
   - The list holds quads with radii and borders, glyph quads, images and clips from `overflow`.
   - Each new glyph's alpha is copied into a CPU-side 2048×2048 atlas page. This is the "upload".
   - Pictures are decoded once and referred to by texture id. Their pixels are not copied into an atlas.
10. **One thread.**
    - the original Silk's bench uses its engine worker pools. That is why its `update` and `grow` CPU time is above its wall time.
    - silk-direct uses no threads.
11. **Assets are read at run time.**
    - The sheet (with base64 fonts), the corpus and the pictures are read from `out/assets` at start.
    - The original Silk compiles them into its binary.
    - silk-direct's first paint includes reading the files, decoding the fonts and the sheet, and decoding each PNG the first time it is used.
12. **Node storage is fixed in advance.**
    - `silkui.Tree.make` takes fixed node slices. silk-direct sizes them before start for the largest tree that the scene can reach: the dry count of the corpus items, plus spare.
    - This is why churn's `base` mark is 129 MB against the original Silk's 33 MB.
13. **Churn memory is not given back.**
    - `silkui/text_store.silk` `GlyphStore` (the shape cache) only grows. It has no eviction except `clear`.
    - Paragraph and node slots are reused, but their buffers keep their capacity.
    - So `empty-k` equals `full-k`, and each cycle with new text adds about 70–80 MB (268 → 352 → 420 MB).
    - The original Silk gives back about 90 MB at each clear, and creeps by 13–23 MB a cycle (`empty-k` 183 → 206 → 219 MB).
14. **The process lingers after `XB done`.**
    - the original Silk's bench makes empty frames until the runner kills it.
    - silk-direct sleeps up to 2 s and then exits, so the last mark can still be measured.
15. **`SILK_UI_HEADLESS` is ignored.** There is no window path at all.

## silk-loom: the Loom app

`silk-loom` is a Silk port of [`silk-ui/xbench/apps/silk-loom`](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/xbench/apps/silk-loom/src/main.silk). As upstream, it is silk-direct's engine with a Loom program on top, so the two Silk apps differ only by Loom:

- The model, `update` and `view` follow upstream: one lazy keyed region per feed item and per wall cell, `scrollTo` on the scroller, and layout listeners on the scroller and the feed that report the view and content heights.
- The script is driven by Loom subscriptions: `listen(AnimationFrame)` while a step runs and `every` for the waits between steps.
- `loom.tree.Driver.declarative` renders and diffs the view into the `silkui.Tree`; the view's root box is the tree's root, as upstream. With `Ui.watch(true)` the Ui logs what it changed (`Ui.changes`: created, class, text, scrolled, released), and the app hands that log to the same `App` that silk-direct uses (`engine.silk`). `Ui.place` applies scroll offsets after layout; a scroll within the painted band only moves the scroll group, as in silk-direct.
- A frame renders, applies the changes, lays out and delivers layout events until the view settles, at most 8 passes, as the original Silk's `frameRoot`.

Build and run it as silk-direct (`build.sh` builds both). To compare with the original Silk, build `silk-loom` upstream with `tools/silk-native-build.sh` (one binary serves every scene; the runner wants it at `apps/silk-loom/out/<scene>/silk-loom`):

```sh
taskset -c 1-3 python3 runner/xbench_silk.py --xbench ../../../modules/silk-ui/xbench \
    run --suite cpu --runs 3 --apps silk-loom,silk-loom --scenes feed,wall,stream,churn
```

Results on 2026-12-17 (session 13:18Z, `taskset -c 1-3`, 4 cores, silk 690, modules f87d6157f4), medians of 3 runs. This machine was slower than the one used for silk-direct's table above, so compare the columns, not the tables:

| scene | measure | silk-loom | silk-loom |
|---|---|---:|---:|
| feed | first paint | 977 | 602 |
| | scroll ms/frame | 10.34 | 11.60 |
| | sweep ms/frame | 52.00 | 13.40 |
| | mem loaded / swept | 311.1 / 314.7 | 341.6 / 343.5 |
| wall | first paint | 71 | 37 |
| | update ms/frame (cpu) | 10.79 (15.58) | 7.89 (7.80) |
| | pan ms/frame | 0.34 | 0.29 |
| | mem loaded / end | 60.8 / 69.2 | 28.9 / 30.7 |
| stream | first paint | 313 | 176 |
| | stream ms/frame | 16.55 | 15.07 |
| | mem loaded / streamed | 147.1 / 156.1 | 130.4 / 135.2 |
| churn | first paint | 16 | 63 |
| | grow-1/2/3 ms/frame | 204 / 195 / 200 | 78 / 70 / 59 |
| | clear-1/2/3 ms/frame | 58 / 41 / 50 | 29 / 28 / 29 |
| | mem base / full-3 / empty-3 | 36.9 / 326.0 / 242.9 | 133.3 / 364.1 / 364.1 |

Node and driver frame counts match in every scene. Run with `SILK_DIRECT_TRACE=1` for per-pass lines; the last lines give the time in each phase (`bench: phases-ms`).

What is left:

- **feed `scroll` is 1.1x the original Silk.** A scroll frame renders the view (1,000 lazy items: about 6 ms, most of it copying the ~61,000 entries of the reused regions into the new render) and then `Tree.scrollTo` moves every node under the scroller (about 1.3 ms warm, 3 to 4 ms after the render has pushed the nodes out of the cache). The original Silk's tree scrolls without moving its nodes; see item 8 above.
- **churn memory and first paint** are the engine's, not Loom's: see items 12 and 13 above.
- **Layout listeners** are found by walking the whole tree after each layout pass (`Driver.observe`).

Fixes in Loom that came out of this:

- `Ui.lazy` was quadratic in the number of lazy regions: each reuse copied every nested mark of the last render. Marks now record where their nested marks start and are found through a hash index. A 100-item feed render went from 60 ms to under 0.5 ms.
- Entries are smaller: fields few nodes use (editing, selection, caret, ranges, ARIA texts) are kept beside them (`Arena.extras`), and the rest are ordered by size, so an entry went from 624 to 288 bytes. Reuse copies a region in one block.
- `Ui.place` looks for anchored nodes only when the render has one (it scanned every entry each frame).
- The change log (`Ui.watch`), so a host with its own style and paint engine can follow the tree.

## Slow paths (callgrind)

These profiles were taken on the `-O3` build: feed through its `scroll` driver (1,010 frames), and wall through `pan` (1,700 frames).

- **`graphics/scene_bounds.silk` `BoundsTree.maxOverlapping` and `BoundsTree.insertWithOrder`.**
  - `graphics/ui_scene.silk` `Scene.submit` calls them through `BoundsTree.insert`, once for each primitive, to give it a draw order.
  - They take 57% of wall and 28% of feed. `Scene.finish` adds 3–7%.
  - On the wall, all ~3,000 cells and their glyphs are on screen. Each query walks many overlapping nodes.
- **`silkui/mod.silk` `Tree.scrollTo`: 17% of feed.** It shifts all ~61,000 nodes on every scroll frame.
- **Text shaping on the first frame and on stream and churn.**
  - `silkui/text.silk` `TextSystem.reflowSpans` and `reflow`: 28% inclusive on feed.
  - Under them:
    - `silkui/text_analysis.silk` `Analysis.analyze`: 11%;
    - `silkui/text_store.silk` `FontState.fallback`: 8%;
    - the cmap lookups `fonts/parse.silk` `glyphId`, `mapUnicode` and `macRomanCode`: about 16% inclusive;
    - `TextSystem.collectShapeJobs`: 7%.
- **`layout` `Tree.computeRetained`.** 16% of wall, which relays out the whole tree on each `update` frame, and 5% of feed.
- **PNG decode (`png_codec`).** 2.4% of feed, once.
