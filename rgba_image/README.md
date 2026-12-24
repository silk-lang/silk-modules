# Owned RGBA images

Add `rgba_image = { path = "../silk-modules/rgba_image" }` to the consumer's `[dependencies]`. The [PNG](../png_codec/) and [JPEG](../jpeg/) packages share this type.

`Image.make(allocator, width, height)` creates a transparent image. `Image.validateSize(width, height)` returns the checked byte count without allocating. Dimensions must be positive and be no greater than 2,147,483,647. The pixel count is capped at 67,108,864, so a valid image fits in 256 MiB on native and Wasm targets.

`data()` and `dataMut()` expose tightly packed RGBA bytes in row order. Preserve premultiplication when writing. Each color channel should be at most alpha. `copy(allocator)` creates independent storage. The image owns its bytes and releases them on drop.

The packed pixel helpers `premultiply`, `unpremultiply` and `opacity` operate on numeric `0xRRGGBBAA` words. The crop and drawing code in [graphics](../graphics/) uses the same representation.
