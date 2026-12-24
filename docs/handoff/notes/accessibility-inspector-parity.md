---
name: Accessibility and inspector parity
description: Read before work on vel-modules accesskit, screen_reader or ui_inspect*
---
Work "Bring Silk UI inspector and accessibility to parity" (Dec 16-17).
- The original Silk oracle: install dev the original Silk + pinned 0.1.0-dev.119 per silk-toolchain.md; `$ORIGINAL_SILK test` in modules/silk-ui/modules/{accesskit/consumer,accesskit/unix,screen_reader,inspect/server/tests} works.
- Merged: PR 62 consumer (incremental Tree.update, text ranges, 14 upstream tests), 68 screen_reader (674 oracle steps, generator screen_reader/oracle/), 76 AT-SPI rewrite (0 diffs vs the original Silk; harness was in /tmp, not committed), 87 unix reuses consumer text ranges (update ~1.2 us vs the original Silk 1.1 us), 113 inspector CLI/MCP/headless (tools/inspect/compare_original.py takes the original Silk binary dir), 122 style cascade/describe/stats/live host, 135 GPU live frames (loom/native_host, check.py; copy now in native_host shared present path after PR 175), 180 Relations ARIA states (atomic, busy, invalid, modal, multiselectable, indeterminate, roleDescription, valueText) mapped to AccessKit. All merged by Dec 17 12:15 UTC.
- Gap table: ui_inspect_server/PARITY.md "Remaining items". Open: no GPU window host (gpuMs 0, Dawn not prepared); styled engine lacks cache hits/root restyles and own matched rules; replace edits don't affect layout; Loom program inspector inspect/styles text; Paint lacks font/opacity; consumer add/remove leaf now faster than the original Silk (PR 186, ~175 vs ~250 us; the original Silk bench at /tmp/silkbench, not committed); macOS/Windows native a11y unverified (needs a real Mac/Windows machine).
- CI uses Vel release 690 (Dec 17). Loom native CI red on main since #106 (navigation demo GPU check), not ours. Local GPU checks need `apt-get install mesa-vulkan-drivers` + VK_ICD_FILENAMES=/usr/share/vulkan/icd.d/lvp_icd.json.
- Root `vel task check` does not cover accesskit/screen_reader; `packages` task does.
- Vel gotchas: declare before use; Option can't use ==; std.text.findStr takes a `from` arg; at-spi2-core needs apt install.
