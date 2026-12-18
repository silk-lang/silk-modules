---
name: Silk UI ui-bench stylesheet rows on Styled
description: Read before working on ui-bench stylesheet/propagation rows or Styled per-pass cost
---
Dec 17 (verify before relying on it).

- Since PR 230 the Vel ui-bench `stylesheets::` sheet modes style through `Styled` (setPreferences(PREFER_DESKTOP), setSheet, setClasses, styleOf). PR 235 moved Inline + `trees::Propagation` onto Styled too.
- PR 232: Styled publishes only elements whose Record.resolves changed; Tree z-index/isolation changes set `restack` (paint order rebuilt without layout, bumps geometryEpoch + new orderEpoch; ScrollScene keys on orderEpoch). PR 234: Tree.setStyle skips same style; lineage prefilter unwraps :where()/:is(); Rule.guard parsed once; 2-way style-sharing cache. PR 236: selectors.Reuse keeps the selector index between passes.
- PR 242: inherited fast path (Record.groups/passes/blocks; computed.groupsOf/learn/follow; BORDER_FOLLOWS bit; test checkStyledInherit codes 211+). PR 279: GROUP_DIRECTION + Shaping spare paragraph per label.
- PRs 248 + 252: listed passes. Tree.epoch bumps on structural/behavior edits; Styled setters note touched ids (cap 512); if epoch/root/hover/focus/press unchanged, pass refreshes only touched ids (selectors.buildListed), restyle.invalidateListed + triggerListed, sparse updateStored heap; Styled keeps anchorIds/timelineIds/visited lists.
- PR 258: hover/focus/press changes take the listed pass (old+new ancestor chains + focused node in Cache.onlyList); focus/press calls no longer bump epoch. Test checkStyledStates (exit 200+).
- PR 263: Styled values are a style_pool.Storage pool kept between passes (dedup by byte-equality). Computed is ~2.4 KB, Record ~900 B. Read Styled values via valueOf/copyOf/lookup, never c.values[id]; mutate via Storage.edit (copy on write).
- PR 272: structural edits stay listed. Tree.shapeStamp/shapeLog[64] log parents of create/append/insertBefore/remove/destroy/setText; selectors.buildShaped/reshape appends changed child runs after index end (holes = HOLE, Reuse.disordered); non-sparse/motion pass on disordered index returns incomplete -> full rebuild. Tests checkStyledShape/ShapeRandom.
- PR 292: Tree keeps compact stack.Entry list (stackEntries/stackOrder, stackChanged ids) so restackOnly skips the node walk; Tree.paintLinks; Tree.slotsInUse. Reshape overflow -> whole rebuild must not be sparse (Reuse.whole; test checkStyledShapeGrow).
- Differential after PR 292 (stylesheets, LLVM): all single-element, hover, focus, display, change_class, create, idle rows faster than Silk. Over 1.10x only: append_row (Tailwind 2.45, Inline 2.07, SpaceY 1.70, Zebra 1.34, Owl 1.30), SpaceY.theme 1.15, Zebra.theme 1.11. append_row cost is mostly layout (css_layout flex-column relayout carries nothing; see css-layout-parity.md). Owl append_row: gather marks all peerReader siblings dirty (~1000 restyles/op).
- SILK PROPAGATION BUG (verified): Silk's trees::Propagation steady state is a no-op (canvas keeps font-weight 700 after setStyle drops it). Compare Vel steady steps with Silk's FIRST step (`--iterations 1`): Silk 49-59 ms (font rows), 8-13 ms (size/color); Vel 9-11 ms and 3-4 ms.
- Differential confirm: `python3 benchmarks/differential/run.py silkui --cpu 2 --case stylesheets --backend llvm --no-write --rounds 3` (~40 min) with Silk 0.1.0-dev.119 on PATH. Silk ui-bench binary for single rows: build/differential/_ui-silk/silk-ui/modules/bench/build/x86_64-unknown-linux-gnu/release/ui-bench with SILK_UI_SERIAL_ENGINE=1.
- PITFALL: harness reuses build/differential/<suite>/<backend>/<binary> if it exists. rm -rf build/differential/silkui before rerunning.
- Shared containers are noisy: compare callgrind instruction counts and --cache-sim D1 misses.
