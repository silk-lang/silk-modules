---
name: Fonts parity work
description: Read before fonts/webfonts work in vel-modules: oracle recipe, audit, gates
---
Learned 2026-12-16 (verify before relying on it).

- Audit of port vs original: ../migration/fonts-parity-audit.md. The original has NO bytecode hinting, NO platform font APIs, and the Wasm exports already match; the porting/README gap list for fonts was partly stale.
- The original Silk oracle (to build the original lib/fonts): `SILK_HOME=/root/.silk sh silk/install.sh` installs the latest dev toolchain (dev.123 then). The pinned dev.119 release does not exist on GitHub and `$ORIGINAL_SILK use` fails TLS through a proxy. Use `<SILK_HOME>/toolchains/<ver>/bin/silkc build --ignore-silk-version`; it built font-parse-test-harness fine.
- Exact differential parser check (about 90 s): with silkc on PATH, `python3 fonts/parse_harness/check.py --build-reference F --all-source F --phase2-source F --model-source F --variation-source F` where F=<modules checkout>/lib/fonts. Add `--refresh` after adding fixtures. Passed on Direct and LLVM at main 1834d06.
- Gates beyond `vel task check fonts both` (which CI runs): `python3 fonts/tables/check.py`, `python3 fonts/parse_harness/check.py`, `(cd fonts/maintenance && vel task check both)`.
- PR 18 and PR 159 (merged Dec 17, main 614a45a) carry all fonts parity work: axes, CFF, COLR, webfonts HTTP, discovery, shaping caps, Wasm packaging, TLS test, speed. Status tables in porting/README.md and porting/VERIFICATION.md. PR 193 (merged Dec 17, main 808f8b3) made LLVM shaping faster than the original Silk on all 20 rows (compare.py builds llvm with `-O3 -flto=thin`, matching original Silk's release LTO; without LTO scripts lines is ~8% behind, cross-module inlining). Remaining: direct backend slower on some rows due to compiler codegen (see fonts-shaping-speed.md); graphics.strips `accumulate` cost; silkui/font_set.vel should adopt fonts.NominalGlyphs.
- Release 690 or newer is needed for wasm builds (687 rejects stdlib __builtin_trap).
- Loom llvm job's silkui/web/test.cjs "green button after a click" raced (window only presents frames on change). Fixed in PR 193 by keeping a capture armed before the click.
- Parallel agents: create `git worktree add` dirs by hand and give each agent its own path; merge slices locally into one pushed branch.
- Differential tools: `fonts/parse_harness/cff_fuzz.py` (CFF fuzzer vs the original Silk), `fonts/fixtures/color/` (COLR pixel cases), `fonts/fixtures/matching_cases.txt`, `fonts/parse_harness/wide_axes.py`.
- The 6,090-case shaping corpus needs harfrust fixtures (modules/lib/fonts/modules/shape/test-data/harfrust is an empty submodule in the checkout).
- Follow-up: vel PR 34 (ea2b8cd, Dec 17) fixes the compiler bugs fonts worked around (V0039 in Spill's Drop, zeroed Option, &T for &[U], private helpers in public generics, V0069 on unsafe slice). Once a release with it is pinned in CI, fonts/spill.vel can call AllocRef.from in the generic type again and the workarounds can go.
