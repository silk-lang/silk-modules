# UI assets

A local Silk package for [Silk UI's embedded demo assets](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/assets). The [public facade](lib.silk) provides static byte slices with no runtime file reads or allocation.

```toml
[dependencies]
ui_assets = { path = "../silk-modules/ui_assets" }
```

```silk
import ui_assets as assets

fn toolbarIcon() -> str<'static> {
  return assets.icon(assets.SEARCH)
}
```

- `regularFont()` and `boldFont()` return Noto Sans subsets. `geistFont()` and `geistMonoFont()` return variable subsets with weights 100 through 900.
- `icon(i)` serves six monochrome SVGs in order of `SEARCH`, `BELL`, `GEAR`, `STAR`, `HEART` and `FOLDER`. `orbit()` serves the animated SVG.
- `photo(i)` returns one of twelve 160×120 procedural landscapes. `photoName(i)` gives the filename. Even indices use PNG and odd indices use JPEG. As in the original Silk, out-of-range indices select the last icon or photo.
- `ICON_COUNT` and `PHOTO_COUNT` bound the indices. Package consumers can access the individual generated functions through `ui_assets.generated`.

## Authoring

The 23 files occupy 325,742 bytes before escaping, including 278,408 bytes of fonts, 3,093 bytes of SVG and 44,241 bytes of photos. [mod.silk](mod.silk) stores the only tracked copies in a generated region, about 1.08 MB of Silk source. Extract editable originals from that region with the [local tasks](tasks.silk). Run these commands in `ui_assets/`.

1. `silk task extract-assets` creates missing files in `work/fonts`, `work/icons` and `work/photos`, preserving existing edits. Pass an output directory to extract elsewhere.
2. Edit the working files as needed. Optionally run `silk task generate-photos` to replace the twelve working photos, or supply an alternate output directory. This optional task needs ImageMagick 7's `magick` executable. The [Silk renderer](photos.silk) uses the [the original Silk palettes and algorithm](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/src/task_assets_photos.silk), including a separable Gaussian glow, two hill layers and a smoothing kernel. The upstream committed photos predate this renderer, so regenerating them changes their bytes.
3. `silk task embed-assets --check` compares the working files and generated source without writing. Missing working files use the existing embedded bytes. `silk task embed-assets` updates the generated region atomically.
4. From the repository root, `silk task check ui_assets both` verifies every asset against the upstream CRCs in [tests.silk](tests.silk). Intentional changes to the payloads require new expected CRCs.

## Provenance and license notices

The files came unchanged from `silk-ui/modules/assets/assets` at commit `f87d615`. The toolbar icons and orbit came from the [graphics demo](https://github.com/silk-lang/nonstd/tree/7d6c3693a9ad1fec24127985626ab4224f9f1995/examples/graphics-demo). The photos are procedural illustrations. The source package provides no separate license file for those graphics.

The fonts retain their embedded notices. Redistribute the applicable notices and licenses with the fonts.

- Noto Sans, Copyright 2015 Google Inc. All Rights Reserved. [SIL Open Font License 1.1](assets/fonts/Noto-LICENSE-OFL.txt).
- Geist and Geist Mono, Copyright (c) 2023 Vercel, in collaboration with basement.studio. [SIL Open Font License 1.1](assets/fonts/Geist-LICENSE-OFL.txt).
