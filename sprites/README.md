# Silk UI sprites and icons

Adapted from [Silk UI sprites](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/sprites) and the [UI assets](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/assets) toolbar and card icon set.

## Inline icons for Loom

The [six embedded SVGs](assets.vel) are `SEARCH`, `BELL`, `GEAR`, `STAR`, `HEART`, and `FOLDER`. Their paths use CSS `currentColor`. Use a label for meaningful images, or an empty string for a decorative icon next to text. The [web helper](web.vel) writes through Loom's element and attribute APIs. It needs no external files or texture atlas.

```vel
import sprites.assets
import sprites.web
import loom { Html }
import std.io
import std.mem.allocator { AllocRef }
import std.mem.system { SystemAllocator }

fn main() -> i32 {
  sys := SystemAllocator.new();
  a := AllocRef.from(&mut sys);
  h := Html.make(a);
  h.beginPage("Icons", "", "");
  h.row();
  h.gap(12);
  if (!web.icon(a, &mut h, assets.SEARCH, 24, "Search")) return 1;
  if (!web.icon(a, &mut h, assets.HEART, 24, "Favorite")) return 2;
  h.close();
  if (!h.finish()) return 3;
  io.println(h.markup());
  return 0;
}
```

## Atlas workflow

Use `import sprites { IconCache, IconStyle, ImageStore }` and `import graphics.atlas { Atlas, AtlasOptions }`. Create each cache or store with `.make(allocator)` and use the same [atlas](../graphics/atlas.vel) for its lifetime. Keep the allocator alive for all three objects.

1. `cache.registerSvg(source)` checks the XML and copies the source. `assets.icon(index)` returns a static SVG string, or the empty string for an invalid index.
2. Start a frame with `atlas.beginFrame()`. Call `cache.icon(&mut atlas, id, width, height, style)`. A miss [renders the SVG](../svg/) at the requested size. A hit touches the live tile. `IconStyle.Mask` stores one alpha byte per pixel and `IconStyle.Color` stores four premultiplied RGBA bytes. Tile size is capped at 2²⁴ pixels and is subject to the atlas texture limit.
3. For images, `store.insert(width, height, bytes)` copies tightly packed premultiplied RGBA8. `store.decodePng(file, pixels, scratch)` decodes into caller-provided storage and retains its own RGBA8 copy. Size the two buffers using `pixelCount` and `scratchSize` from [codec.inspect](../codec/). For JPEG, pass an exact width × height pixel slice and the i32 scratch space sized by `codec.jpeg_decode.scratchWords` to `store.decodeJpeg(file, pixels, scratch)`. JPEG orientation and profiles are left to the caller. `store.tile(&mut atlas, id)` uploads on first use and after eviction.
4. Iterate `uploads()` and copy from `uploadBytes()` starting at each upload's byte offset into its texture and bounds. Rows are tightly packed at `bytesPerRow`. Consume these borrowed slices before mutating the cache or store. Call `clearUploads()` after the copy and before starting another frame or removing images.
5. `cache.prune(&atlas)` drops entries whose tiles have been evicted. `store.remove(&mut atlas, id)` frees a live image and invalidates its generation. Further requests for that handle fail with `SpriteError.InvalidId`.

The icon cache scans its entries linearly and reparses the source on a rasterization miss. The static subset excludes animation, the photo and font bundles, and GPU texture writes. It inherits the SVG, JPEG and PNG modules' format limits.

Run `vel task check sprites both` from the repository root. [Tests](tests.vel) compare mask and RGBA bytes with the SVG renderer and exercise Loom output, invalid dimensions, malformed inputs, frame protection, re-rendering after eviction, stale handles and PNG and JPEG uploads.
