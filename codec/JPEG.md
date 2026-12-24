# JPEG decoding

The decoder accepts Huffman-coded 8-bit baseline, extended sequential and progressive grayscale and three-component JPEGs. It handles separate component scans, subsampled chroma, restart intervals, successive approximation and both 8- and 16-bit quantization tables. It reconstructs samples with the separable double-precision inverse DCT from [graphics-codec](https://github.com/silk-lang/modules/tree/f87d615/lib/graphics/modules/codec). Subsampled planes use nearest-neighbor expansion. Adobe transform zero or untagged R/G/B component IDs select direct RGB. Other three-component images use YCbCr conversion.

## Block decoding

For a single 8 × 8 inverse DCT, `jpeg.block(&coefficients, &quantization)` takes two 64-element arrays of `i32` and `u16` in natural order and returns a row-major `[64]u8`. The [exact sample tests](jpeg_idct_tests.silk) compare all 64 outputs with a separate direct-sum calculation from the original Silk. The full decoder keeps the packed [transform](../jpeg/idct.silk) interface to avoid unpacking intermediate blocks.

## Caller storage and limits

1. Call `codec.jpeg.inspect(data)` to read dimensions, sampling, first scan offset, JFIF, Adobe transform and EXIF orientation. It stops at the first scan. A valid header alone cannot establish that a complete image will decode.
2. Call `codec.jpeg_decode.scratchWords(data)`. A missing value indicates an unsupported header or excessive workspace. Allocate at least this many **i32 words**, plus exactly `width * height` output words of type `u32`.
3. Call `codec.jpeg_decode.decode(data, pixels, scratch)` with disjoint slices. Failure returns `false` and leaves the output untouched. Success produces opaque `0xRRGGBBAA` pixels in encoded row order. Scratch can be reused across calls.
4. For manually managed color, `codec.jpeg.readProfile(data, out)` collects APP2 ICC chunks and returns the byte count, zero for no profile, or `.None` on error. Use `codec.orient` for the EXIF permutation, or see [display-ready decoding](COLOR.md) for ICC conversion with orientation.

The input limit is 256 MiB and the canvas limit is 2²⁶ pixels. Scratch holds at most 2²² sequential blocks (16 words each) or 2²⁰ progressive blocks (64 words each), including sampling padding. Progressive scans reuse the coefficient buffer for packed output planes. The decoder caps work at 256 scans and 2²⁴ block visits. It rejects arithmetic and lossless coding, non-8-bit samples, CMYK and YCCK. It decodes a complete in-memory image and does not provide incremental previews.

## Tests

[Pixel tests](jpeg_decode_tests.silk) compare five pairs of sequential and progressive encodings, including partial edge blocks, 4:4:4, 4:2:2, 4:2:0 and restart markers. The suite also checks independent reference samples, direct RGB, noninterleaved scans, bad quantization and Huffman tables, invalid scan order and padding, short buffers and all truncated prefixes of two fixtures. Run the codec suite with `silk task check codec both` and `silk task optimized codec both`.

## Comparison with the original Silk

The supported formats and limits above are the same as the original Silk's at the pinned revision. [jpeg_header.silk](https://github.com/silk-lang/modules/blob/f87d615/lib/graphics/modules/codec/src/jpeg_header.silk) also rejects arithmetic and lossless coding and non-8-bit samples, [jpeg_decode.silk](https://github.com/silk-lang/modules/blob/f87d615/lib/graphics/modules/codec/src/jpeg_decode.silk) also decodes only one- and three-component images with nearest-neighbor chroma expansion, and neither decoder offers incremental previews. Silk adds the caller-storage API. The owned `jpeg.decodeOwned` matches the original Silk's allocating `jpeg.decode`.

[The comparison script](compare.py) generates the inputs with Pillow, builds [the owned-image benchmark](codec_bench.silk) with both Silk backends and a copy of the original Silk's `jpeg_bench.silk` extended with `png` and `srgb` modes, and requires all three to produce the same FNV-1a checksum over the RGBA bytes. Every input below decoded to identical bytes in the original Silk and both Silk backends. Times are median milliseconds per decode over seven launches of ten decodes after two warmups, pinned to one logical CPU. Each decode allocates its image, as the original Silk does.

The run used Linux x86-64 on a shared 4-core VM on December 17 2026 (load average about 0.5), the original Silk 0.1.0-dev.119+69cd26ea5991 with `--optimization speed`, and Silk release 716-c6d82654c2d9 at `-O3` from main 13190c2. Earlier runs gave the same ordering, but absolute times for the RGB images moved by up to 2x between runs on this host, so compare within a run.

| Input | Original Silk LLVM | Silk LLVM -O3 | Silk direct -O3 |
|---|---:|---:|---:|
| Grayscale baseline | 5.998 | 1.484 | 2.155 |
| Grayscale progressive | 6.642 | 2.337 | 3.225 |
| RGB baseline, 4:2:0 | 14.223 | 6.085 | 7.991 |
| RGB progressive, 4:2:0 | 16.305 | 8.166 | 10.722 |
| RGB baseline with an ICC profile, raw samples | 7.686 | 3.472 | 4.714 |

PNG and color-managed timings from the same run are in the [PNG notes](README.md#comparison-with-silk) and [color notes](COLOR.md#comparison-with-silk). To repeat the comparison:

```sh
pip install pillow
python3 codec/compare.py --modules ../modules --cpu 3
```

The older `jpeg_bench.silk` caller-buffer protocol is unchanged and still used by `silk task graphics jpeg`.

## Package and grayscale measurements

Compared the caller-buffer decoder to Silk modules `9de1be8` with compiler `28a5f68` on Linux x86-64. Both builds used the same generated images, `-O3` and logical CPU 2. As in the [CPU benchmark](../benchmarks/cpu.py), substitute `benchmarks.cpu` for `std.time` in the benchmark driver to time process CPU. Alternate the launch order for each pair. Every invocation used ten measured decodes after two warmups. All checksums agreed.

The first 19-pair run showed a possible 2.7% increase for LLVM grayscale baseline. A separate single-component output loop now reads packed samples without dividing by the chroma sampling factors. These are the 25-pair repeat measurements for that path. Times are independent medians in ms per decode. The percentage is the median within-pair change.

| Image | Backend | Previous | Current | Change |
|---|---|---:|---:|---:|
| Grayscale baseline | Direct | 5.669 | 4.849 | −14.1% |
| Grayscale baseline | LLVM | 3.832 | 3.279 | −15.0% |
| Grayscale progressive | Direct | 7.386 | 6.519 | −11.9% |
| Grayscale progressive | LLVM | 4.614 | 4.140 | −10.5% |

The new owned API allocates scratch and image buffers. These results measure the reusable-buffer path only.
