# JPEG decoding

The decoder accepts Huffman-coded 8-bit baseline, extended sequential and progressive grayscale and three-component JPEGs. It handles separate component scans, subsampled chroma, restart intervals, successive approximation and both 8- and 16-bit quantization tables. It reconstructs samples with the separable double-precision inverse DCT from [graphics-codec](https://github.com/silk-lang/modules/tree/f87d615/lib/graphics/modules/codec). Subsampled planes use nearest-neighbor expansion. Adobe transform zero or untagged R/G/B component IDs select direct RGB. Other three-component images use YCbCr conversion.

## Block decoding

For a single 8 × 8 inverse DCT, `jpeg.block(&coefficients, &quantization)` takes two 64-element arrays of `i32` and `u16` in natural order and returns a row-major `[64]u8`. The [exact sample tests](jpeg_idct_tests.vel) compare all 64 outputs with a separate direct-sum calculation from Silk. The full decoder keeps the packed [transform](../jpeg/idct.vel) interface to avoid unpacking intermediate blocks.

## Caller storage and limits

1. Call `codec.jpeg.inspect(data)` to read dimensions, sampling, first scan offset, JFIF, Adobe transform and EXIF orientation. It stops at the first scan. A valid header alone cannot establish that a complete image will decode.
2. Call `codec.jpeg_decode.scratchWords(data)`. A missing value indicates an unsupported header or excessive workspace. Allocate at least this many **i32 words**, plus exactly `width * height` output words of type `u32`.
3. Call `codec.jpeg_decode.decode(data, pixels, scratch)` with disjoint slices. Failure returns `false` and leaves the output untouched. Success produces opaque `0xRRGGBBAA` pixels in encoded row order. Scratch can be reused across calls.
4. For manually managed color, `codec.jpeg.readProfile(data, out)` collects APP2 ICC chunks and returns the byte count, zero for no profile, or `.None` on error. Use `codec.orient` for the EXIF permutation, or see [display-ready decoding](COLOR.md) for ICC conversion with orientation.

The input limit is 256 MiB and the canvas limit is 2²⁶ pixels. Scratch holds at most 2²² sequential blocks (16 words each) or 2²⁰ progressive blocks (64 words each), including sampling padding. Progressive scans reuse the coefficient buffer for packed output planes. The decoder caps work at 256 scans and 2²⁴ block visits. It rejects arithmetic and lossless coding, non-8-bit samples, CMYK and YCCK. It decodes a complete in-memory image and does not provide incremental previews.

## Tests

[Pixel tests](jpeg_decode_tests.vel) compare five pairs of sequential and progressive encodings, including partial edge blocks, 4:4:4, 4:2:2, 4:2:0 and restart markers. The suite also checks independent reference samples, direct RGB, noninterleaved scans, bad quantization and Huffman tables, invalid scan order and padding, short buffers and all truncated prefixes of two fixtures. Run the codec suite with `vel task check codec both` and `vel task optimized codec both`.

## Decode benchmark

[The benchmark](jpeg_bench.vel) implements the upstream `decode FILE ITERATIONS WARMUP` protocol. It reports elapsed nanoseconds summed over measured decodes and an FNV-1a checksum over RGBA bytes. Both implementations exclude input I/O and hashing. Vel reuses caller-provided storage while Silk allocates within each decode. The figures therefore include the effect of the storage API.

The table reports median milliseconds per decode across seven launches, each measuring ten iterations after two warmups. The shared Linux x86-64 VM used logical CPU 4 on a Xeon Platinum 8573C. Host contention can affect results. Vel was a release stage0 build of 4ffc445 with its matching standard library. The Silk comparison used modules f87d615 and compiler 0.1.0-dev.122+a1d365db0b4c, newer than the workspace pin. The upstream direct binary faulted on both RGB files, so only its LLVM build appears here. Both optimized Vel backends matched all four Silk LLVM checksums.

| Image | Silk LLVM speed | Vel LLVM -O3 | Vel direct -O3 |
|---|---:|---:|---:|
| Grayscale baseline | 8.673 | 3.763 | 6.830 |
| Grayscale progressive | 9.100 | 2.781 | 5.869 |
| RGB baseline | 17.584 | 7.239 | 10.914 |
| RGB progressive | 19.434 | 10.758 | 15.553 |

To repeat the comparison, use sibling checkouts of `modules` and `vel-modules`. Run from `vel-modules` with the selected compiler binaries on PATH. The optional generator below uses Pillow 12.3.0 and the pixel formulas from [fixtures_jpeg.silk](https://github.com/silk-lang/modules/blob/f87d615/lib/graphics/tasks/fixtures_jpeg.silk). Use the same input files for both decoders.

```sh
mkdir -p build/jpeg
python3 - <<'PY'
from PIL import Image
for mode in ('L', 'RGB'):
    coefficients = [(3, 5), (7, 11), (13, 17)][:len(mode)]
    raw = bytes((x*a + y*b) % 256 for y in range(384) for x in range(512)
                for a, b in coefficients)
    image = Image.frombytes(mode, (512, 384), raw)
    for scan in ('baseline', 'progressive'):
        image.save(f'build/jpeg/{mode}-{scan}.jpg', quality=90,
                   subsampling=2 if mode == 'RGB' else 0,
                   progressive=scan == 'progressive')
PY
silkc build ../modules/lib/graphics/modules/codec/src/jpeg_bench.silk \
  --optimization speed --backend llvm -o build/jpeg/silk
for backend in llvm direct; do
  vel --root "$PWD" --backend="$backend" -O3 -o "build/jpeg/$backend" codec/jpeg_bench.vel
done
for file in build/jpeg/*.jpg; do
  echo "$file"
  for pass in 1 2 3 4 5 6 7; do
    for decoder in silk llvm direct; do
      taskset -c 4 "build/jpeg/$decoder" decode "$file" 10 2
    done
  done
done
```

## Package and grayscale measurements

Compared the caller-buffer decoder to Vel modules `9de1be8` with compiler `28a5f68` on Linux x86-64. Both builds used the same generated images, `-O3` and logical CPU 2. As in the [CPU benchmark](../benchmarks/cpu.py), substitute `benchmarks.cpu` for `std.time` in the benchmark driver to time process CPU. Alternate the launch order for each pair. Every invocation used ten measured decodes after two warmups. All checksums agreed.

The first 19-pair run showed a possible 2.7% increase for LLVM grayscale baseline. A separate single-component output loop now reads packed samples without dividing by the chroma sampling factors. These are the 25-pair repeat measurements for that path. Times are independent medians in ms per decode. The percentage is the median within-pair change.

| Image | Backend | Previous | Current | Change |
|---|---|---:|---:|---:|
| Grayscale baseline | Direct | 5.669 | 4.849 | −14.1% |
| Grayscale baseline | LLVM | 3.832 | 3.279 | −15.0% |
| Grayscale progressive | Direct | 7.386 | 6.519 | −11.9% |
| Grayscale progressive | LLVM | 4.614 | 4.140 | −10.5% |

The new owned API allocates scratch and image buffers. These results measure the reusable-buffer path only.
