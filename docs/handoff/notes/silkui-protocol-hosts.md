---
name: Silk UI protocol and native hosts parity
description: Read before work on silkui roots, protocol mutations, window hosts, scene painter, render thread
---
State 2026-12-17 (verify before relying on it).

- Approach: extend existing silkui design to upstream behaviour (not a new faithful package), one area per PR. Upstream tree/window is ~31k lines (host 4k, platform_thread 2.5k, render_thread 2.8k, compositor 3k, input_router 1.9k).
- Merged: 34 root lifecycle, 39 WindowHost/runWindow, 47 interaction mutations + virtual lists, 55 live svg, 63 canvas + resource_table, 72 rich text, 83 SubscribeGeometry, 96 input router, 107 native_host BridgeWindows, 114/119/127 ScenePainter, 116 WindowClient.scene + host fast scroll, 130 render_thread.silk, 134 WindowHost.offload(mailbox), 142 gradients + setKineticGlyphs, 144 transforms (transform_style.silk), 149 filter lists (filter_chain.silk; Computed.filter), 156 paintSelected (Document selection, ::selection, caret), 161 setScale HiDPI (MaskCache.setScale), 167 paintReplaying, 175 native host presents from RenderThread, 182 clip-path (Computed.clip, clip_shape.silk; css Parts holds only 4 items), 185 mask-image gradients, 189 Retained.previous/reusable + Retained.paintTree, 196 url() background/mask images (image_layer.silk, Roots.requestCssImage; subtrees with url layers never replay), 240 web window test via Presenter.watch.
- Skipped on purpose: SetGrid, DefineMark/Atom, stylesheet mutations (styling work).
- ScenePainter still missing: mask-border, border-image, multiple background layers (only the top layer paints). Remaining big item: port upstream tree paint.silk to Scene + compositor. `auto` is a Silk keyword.
- scene_paint.silk also has graphics changes: PR 250 typed adders (putGlyph, putQuad), PR 253 scroll culling (cullIn, `lead`; window_host fast scroll falls back to a frame past the lead), silkui/paint_bench.
- Painter scales at the scene boundary (put/dev/devMask/devEffects/devMatrix); glyph dst = device pos / scale. Scene content masks are in the scroll group's unscrolled space.
- Native host check: `python3 window/bridge/check.py linux`, `silk task graphics prepare`, `VK_DRIVER_FILES=/usr/share/vulkan/icd.d/lvp_icd.json python3 silkui/native_host/check.py`, and loom/native_host/check.py.
- Tests: ui-host-tests (`silk build --target ui-host-tests --backend=direct -O3 --cfg allocChecks`; binary .silk-cache/out/ui-host-tests; exit 200+r mod 256). ui-window-tests (exit 160+n painter mod 256, 140+n render thread). Whole repo `silk task check all both`.
- Install latest silk: `SILK_HOME=... sh silk/install.sh --latest` (list: releases.silklang.org/releases.json), then clear ~/.silk/cache and .silk-cache.
- Silk gotchas: declare before use; pub generics can't name private items (V0029); by-value array params can't be indexed; pointer-holding structs can't be `{}`-initialized (V0083, use Option); @memcpy needs `unsafe { }`; borrowing two array elements of a [2]Scene in one call fails, use separate vars; silkui.computed can't import modules that import keyframes/fields (cycle).
