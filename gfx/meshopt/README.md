# Meshopt streams

This Silk package decodes the unfiltered `ATTRIBUTES` (`0xa0`) and `TRIANGLES` (`0xe1`) streams in `EXT_meshopt_compression`. It does not parse glTF, apply filters, or decode `INDICES` sequences or `0xa1` vertex streams.

Add `meshopt = { path = "../meshopt" }` to a sibling package's dependencies and `import meshopt` in Silk. Pass a single compressed buffer view, without any glTF alignment padding, and a separate output slice:

- `meshopt.decodeAttributes(input, stride, output)` writes the original bytes into `&mut [u8]` of length `count * stride`. The stride must be a multiple of four between 4 and 256 bytes.
- `meshopt.decodeTriangles(input, vertexCount, output)` writes `&mut [u32]` of length `3 * triangleCount` for either 16-bit or 32-bit source accessors. Every index must be smaller than `vertexCount`.

Both return `bool`, allocate no heap storage, and may leave partial output on failure. Discard the output if the call returns `false`.

Run `silk test lib.silk` here to check the decoder.
