"""node:zlib on both runtimes: deflate, gzip, brotli, zstd and crc32."""
from suites._silkjs_runtime import workload_cases

TITLE = "Compression"
ABOUT = ("node:zlib workloads from [runtime_js/workloads.cjs](suites/runtime_js/workloads.cjs) on "
         "Silk's `silkjs` and Silk's `silkjs-native`. The original Silk's deflate, inflate and crc32 run on the original Silk "
         "code (its runtime links no zlib), while Silk's runtime binds the system zlib, so these rows "
         "compare the shipped runtimes rather than two ports of one codec. Encoders are checked by "
         "round trip and decoded length, since equivalent encoders may choose different matches. "
         "Brotli and Zstandard use the C libraries on both sides.")
NAMES = ("gzip-text", "gzip-json", "deflate-random", "gunzip-text", "inflate-json", "gzip-stream-1k",
         "crc32", "brotli-text", "zstd-text", "zstd-json")


def cases(ctx):
    yield from workload_cases(ctx, NAMES)
    yield ("Silk compression package (std.compress) against silk.compress",
           "no original Silk driver exists for the standard library codecs alone; the rows above go through node:zlib")
