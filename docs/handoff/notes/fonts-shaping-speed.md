---
name: Fonts shaping speed vs the original Silk
description: Read before speeding up silk-modules fonts shaping (code/JBM rows): profile recipe, done work
---
Dec 17 (releases 722/725/729). Verify before relying on it.

- Measure PER PASS for Ir: (Ir at n=12 minus n=2)/10 of `font-shape-bench <lines|words> <font> <corpus>.txt N --single-sample` (fonts/tools target). The original Silk bench binary under build/differential/fonts/silk-src/.../release (symbols, ThinLTO).
- Ir is not wall: time with min of 11-15 interleaved `taskset -c 1 <bin> words ... 200` runs (noise is large, the original Silk code words 870-1110 ns/call).
- Wall profiling: `apt-get install -y linux-tools-generic`, then /usr/lib/linux-tools/*/perf record -e cpu-clock (no HW counters in VMs). Found store-forwarding stalls on stack-passed slices/str and returned structs.
- Private fns have no symbols in Silk binaries: profile a scratch build with `sed 's/^fn /pub fn /; s/^struct /pub struct /'` on fonts/context.silk etc. Counters for a scratch build: `static stats: [12]usize = {};` mutated via `unsafe { var p = @cast<*[12]usize>(&stats); ... }`, printed with io.eprint (static decls must follow imports).
- Parity gates: `silk task check fonts both`; `cd fonts/tools && silk task check`; compare.py with silkc dev.119 on PATH, `--backend both --build-reference modules/lib/fonts --corpora ... --fonts build/differential/font-downloads`. rules_tests caps sizeOf(rules.Index) at 73728 (watch struct padding when adding fields).
- PR 294, 296 merged (digest scan, Match pool, 512 dispatch slots, candidate positions, skipEdges).
- PR 298 (merged squash 0995d23): slice params first + Probe in place; harness.optimize_flags builds Silk LLVM with -O3 -flto=thin (the original Silk uses ThinLTO) for fonts/react/runtime/wasi suites; rules.Entry.count; findIndexed edgesReject (93% of JBM code dispatch hits are sequence sets fully rejected by edges); Plan.indexes fallback behind pub fn unindexedRef. Harness after it: LLVM all fonts shaping rows <=1.08x the original Silk (code words 1.07). Direct 1.14-1.66x on 12 rows.
- Direct gap is cross-module inlining (silk direct backend work). Release 725 inlines small leaf imports only (+2-4%). Records also cannot reference "" literals: returning b[b.len..] in view.tail was +3% Ir on emoji on 725, left out; re-measure after newer releases.
- Release 729 (vel PR 53, records keep calls): direct only 1-5% fewer Ir. Install newest with `SILK_HOME=... sh silk/install.sh --latest`. Per pass Ir vs the original Silk after it: direct code words 1.23, cjk words 1.29, emoji 1.15, arabic lines 1.33; LLVM 0.97-1.07. Harness wall noise is +-15% between runs (latin rows swing 0.3-0.5x).
- PR 301 (merged): CJK ideograph shortcuts in properties.isMark/defaultIgnorable and normalize.mapWith (-4% Ir cjk).
- Borrow checker: use `unsafe { &mut *@cast<*T>(&mut x) }` to hold scratch inside State across `&mut s` calls. Builtins: @ctz, @popcount.
