# Graphics codec test inventory

The [upstream source directory](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/graphics/modules/codec/src) has 126 named tests in 18 files. Counts below refer to the original Silk. Vel combines related checks and uses different error types and caller-provided buffers in some paths. This table records where to investigate a mismatch. Matching a test family alone does not establish public API parity.

| Original Silk files (without `.silk`) | Named tests | Vel checks |
|---|---:|---|
| png_decode_tests, png_invalid_tests | 62 | [Sample and rejection vectors](vectors.vel) and [pinned profile-size test](check_vectors.py) |
| tests | 6 | [Encoder, ownership, alpha and block boundaries](png_encode_tests.vel) |
| png_metadata_tests, orientation_tests | 2 | [Color metadata and all eight orientations](tests.vel) |
| decode_tests, icc_tests | 7 | [Format selection](tests.vel) and [sRGB, profiles, gamma and rotated output](icc_tests.vel) |
| jpeg_header_tests, jpeg_invalid_tests, jpeg_metadata_tests, jpeg_progressive_invalid_tests | 23 | [Header, chunk assembly, scan errors and truncations](jpeg_fixture_tests.vel) |
| jpeg_entropy_tests, jpeg_coefficients_tests, jpeg_progressive_tests | 11 | [Bit streams, restart markers, signed coefficients and refinement](jpeg_entropy_tests.vel) |
| jpeg_idct_tests | 2 | [Direct sum and clipping](jpeg_idct_tests.vel) |
| jpeg_decode_tests, jpeg_progressive_scan_tests, jpeg_progressive_image_tests | 13 | [Owned and caller-buffer pixels, scan ordering and restarts](jpeg_decode_tests.vel) and [reference images](jpeg_fixture_tests.vel) |

Run from the Vel modules root with the pinned original Silk checkout alongside it.

~~~sh
vel task check codec both
vel task optimized codec both
python3 codec/check_vectors.py ../modules
~~~

The [JPEG](JPEG.md), [PNG](README.md) and [color management](COLOR.md) notes cover supported formats, limits and rendering differences.
