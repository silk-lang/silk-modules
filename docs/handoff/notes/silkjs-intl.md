---
name: SilkJS Intl (ECMA-402)
description: Read before touching Intl, toLocaleString or locale data in silk-modules silkjs
---
From "Complete Intl in SilkJS", Dec 17 2026 (silk-modules PR 95). Verify, things move.

- Architecture: Intl is a JS prelude `silkjs/prelude/intl/*.js` (files concatenated in name order into one IIFE, shared scope; prefix top-level names per file: dt, lf, dn, sg, rt, du). Native hook: hidden global `__intl` (label "Intl.native" in runtime.silk `intlHook`) -> `intl_native.silk` -> per-area `intl_native_<area>.silk` (collator, datetime, segmenter, number, plural). The old native Intl (intl.silk, intlCall etc.) is gone.
- Regenerate: `python3 silkjs/intl_gen/generate.py --quickjs <quickjs 7d1c13c5> --silk <modules checkout>` (tables), then `python3 silkjs/generate_prelude.py` (refuses duplicate top-level names, runs `node --check`). Generator modules must not shadow Python stdlib names (hence locale_zones.py, list_patterns.py).
- Hosts: test262 host pushes intlSource before temporalSource; silkjs_runtime bootstrap installs it eagerly (+3-4 ms startup); ui_js/bridge.silk prelude includes it. Regenerate `silkjs-image` / `silkjs-native-image` after VM or prelude changes.
- Temporal handshake: Intl leaves hidden `__intlTemporal` while `__temporal` exists; silkjs/temporal/engine_intl.mjs + polyfill shim call it. Temporal toLocaleString uses engine Intl.
- Result: intl402 1/3,341 failing (FallbackSymbol/per-realm: host realms share intrinsics).
- Perf: PR 153 (rounds 1+2): dtf_format 0.71x, number_tolocale 0.72x, nf_currency 0.87x, duration 1.07x; rest 1.2-3.7x, empty loop 9.1x (VM-bound). Differential suite `intl` (21 workloads, checks match the original Silk). Next: native DateTimeFormat rendering, collator sort, ListFormat.
- Use the silk release CI pins (or latest) and rm -rf .silk-cache dirs after switching, or package checks give false failures.
- Behaviour deliberately follows the original Silk: DisplayNames data only en/fr; Segmenter sentence = whole input; RelativeTimeFormat built-in names for 11 languages.
