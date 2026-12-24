# Offline motion export

Add `offline = { path = "../silk-modules/motion_export" }` to the dependencies in `silk.toml`. [The example](../gfx/example/src/export_checks.silk) covers the upstream `exportShutterAndCodec` assertions and checks alpha, tolerance, invalid lengths and UTF-8 fallback. It runs without a graphics device.

Use `ExportSpec.sharp` or `ExportSpec.shutter180`, then call `validate`. Pass the absolute frame number to `sampleTimeSec`. A multi-sample shutter takes evenly spaced midpoints in the exposure window after that instant. `formatFrameName` uses the last four digits of the frame number, so split long sequences before names wrap.

Supply tightly packed premultiplied RGBA8 samples to `ShutterAccumulator.addPremulSrgbFrame`. A single sample is copied exactly. Upon receiving a second sample the accumulator allocates reusable linear-light storage, unpremultiplies each pixel before conversion and weights contributions by alpha. Use `resolvePremulSrgb` for owned bytes or `resolveInto` for a reusable destination, then call `reset`. `compareRgba8` counts each pixel once when any channel exceeds the tolerance. Its mean and maximum include all channels, even those within tolerance.

[PNG support](../png_codec/) uses the same premultiplied byte convention. The export package does not schedule rendering, manage files or invoke video encoders.
