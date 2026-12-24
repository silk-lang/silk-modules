# Fonts parity audit (2026-12-16)

Port: silk-modules main 1834d06 (`fonts/`, `webfonts/`). Original: modules f87d615 (`lib/fonts`). Found by reading code; the port's README gap list was partly stale.

## Not gaps (the original does not have them either)
- TrueType bytecode hinting or autohinting. The original is unhinted too; it only exposes hint data.
- Platform font APIs (CoreText, DirectWrite, fontconfig). The original only scans directories, and the port does the same.
- Wasm exports: `hr_shape` and `hr_font_info` and the JS/Effect wrappers are all in the port.
- Deprecated PostScript arithmetic operators: implemented in `ps_operators.silk`.
- All 52 table families, all complex shapers and AAT features have port code.

## Real gaps
1. Variation axes capped at 64 (`variation_store.silk` `Coords.values: [64]i32`, plus gvar, CFF2 blend, VARC, plan, wasm). Original uses slices and heap lists, no cap.
2. CFF charstrings: Type 1 `seac` missing; no hint callbacks (hstem/vstem/hintMask/counterMask); no pluggable subr context for standalone/Type 1 programs; hint replacement othersubr 3 fails; no implicit endchar; endchar-seac details; strict arity where the original draws what fits; blend rounding and count 0; production renderer `cff.silk` rejects inputs the original draws; 96 stem cap; advance not clamped.
3. COLR v1 rendering: no fallback to v0/bitmap/outline on failure; depth 32 (original 64); node budget shrinks with tile area; 256 stop cap; empty color line, degenerate linear gradient, singular transform and unreadable PaintGlyph fail the glyph instead of being skipped; tile bounds computed differently; zero-layer v0 glyph; CBDT strike choice; failed glyphs not cached as empty.
4. Web fonts: no native HTTP adapter (`webfonts/fetch.silk` only defines an interface). Original uses the stdlib client with TLS, 10 redirects incl. cross-origin, 32 MiB cap, Chrome UA. Silk stdlib has `http/https.silk` pool; cross-origin redirects need new code. Also: `font-family` validation looser, WOFF decode stricter than the original.
5. Discovery: symlinked font files skipped; files with no usable face not cached in the index; `Fonts.alternates` absent; `FontMatcher.fonts()` absent.
6. Shaping limits: 512 lookup steps per table hard cap, 64 user features, 64 byte language.
7. Wasm: package.json private and missing wasm export/files/scripts; coordinates output empty when no variations given (original emits one per axis); stricter option validation; smoke.ts and typecheck not run by any task.
8. Tooling: `fonts/tables/generate.py --check` fails (emits old cast syntax), so `tables/check.py` aborts; generated readers are value-tested for 7 of 52 families; the 6,090-case shaping corpus needs harfrust fixtures that are not in the checkout.
9. Small API absences: metric scalar reuse (`hvarScalars`, `withScalars`, ...), `Buffer.insertCopies`/`removeSorted`, `shapeWithFeatures`, raster `GlyphImage`/`GlyphRasterizer`/`colorGlyph`, `ColorTables`.
