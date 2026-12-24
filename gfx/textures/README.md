# gfx_textures

Generate a studio environment mip chain with `generateStudioEnvironment(alloc)`. Encode the result with `image.encode(alloc)`. Decode uncompressed 2D KTX2 textures using `decodeKtx2(alloc, bytes)`. Supported formats are RGBA8 UNORM, RGBA8 sRGB and RGBA16F.

For uncompressed single-part scanline OpenEXR, use `decodeExr(alloc, bytes)` and `encodeExrHalfRgba(alloc, width, height, rgba)`. Channels are interleaved as RGBA floats in memory. Configure a [path dependency](../example/silk.toml) to use the package independently.
