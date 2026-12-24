# Migration reference files

Copies of the planning files kept outside the repository during the original Silk to Silk migration (Dec 16 to 18, 2026). They are snapshots: the status in `../HANDOFF.md` is newer where the two differ.

| File | What it is |
|---|---|
| `remaining-work.md` | The original backlog map (items 0 to 16) written on Dec 16. Items 0 to 3 are done; the subsystem items are summarized with current status in `../HANDOFF.md`. |
| `silkjs-jit-plan.md` | Plan for the general SilkJS JIT (front end over the Silk bytecode, closures, calls). |
| `test262-failures-by-owner.md` | Test262 failures grouped by owning area (parser/VM, standard objects, Intl, Temporal, RegExp) from the Dec 17 full-corpus run. The per-path failure lists and result JSON (several MB) were not copied; regenerate them with `silkjs_test262/corpus.py` (see `../notes/silkjs-test262.md`). |
| `loom-parity-plan.md` | Loom parity plan. |
| `fonts-parity-audit.md` | Audit of the fonts port against the original `lib/fonts`. |
| `loom-guide-shots-ref/` | Reference PNGs rendered by the original Silk `ui-docs-shots` for the Loom guide apps (see `../notes/loom-guide-shots.md`). |
| `compiler-repros/` | Small Silk programs that reproduced compiler bugs (`compiler-bugs/`) and codegen performance gaps (`compiler-perf/`, each with a README and a C equivalent) found while porting CSS layout, plus `v0075-static-field-repro.silk`. Most are fixed in silk releases 711 to 730; they stay useful as regression checks. |
| `css-layout-silk_to_silk.py` | The original Silk to Silk source translator used for the file-by-file `css_layout/` port (rules in `css_layout/PORTING.md`). Reusable for other faithful ports. |
