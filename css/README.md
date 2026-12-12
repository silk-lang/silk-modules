# CSS for Vel

This port follows Silk's [css-properties](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/properties) and [css-style](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/lib/css/modules/style). The [MIT license](LICENSE) from css-properties is included. The parser borrows the source text and stores matched declarations in a caller-supplied array. There is no heap allocation in the library.

## Style an element

Compile with the checkout as the import root. The optional `css.box` bridge produces a [layout](../layout/) style. Code that only needs the stylesheet engine can import `css` on its own.

```vel
import css { Entry, Cascade, Element, Media, Origin, Priority, parseColor }
import css.box

fn main() -> i32 {
  path: [2]Element = {
    { .tag = "main" },
    { .tag = "article", .id = "guide", .classes = "card" },
  };
  sheet: str = "main > .card { width:100%; padding:1rem; color:#123; }"
               "@media (width >= 48em) { #guide { width:calc(50% - 1rem) } }";
  env := Media.headless(960, 600);
  entries: [16]Entry = {};
  c := Cascade.make(&mut entries);
  if (!c.mediaSheet(sheet, path, Priority.make(Origin.Author), &env)) return 1;
  if (!c.inlineStyle("color: rebeccapurple")) return 2;
  card := box.style(&c, &env.initial);
  if (card.width.resolve(960, 0) != 464 || card.padding.left.pixels != 16) return 3;
  return match parseColor(c.get("color")) {
    .Some(rgba) => rgba == 0x663399ff ? 0 : 4,
    .None => 5,
  };
}
```

Supply ancestors in root-to-subject order. Keep the input strings alive while the cascade or any of its returned slices are in use. Each matched declaration uses one `Entry` even if it loses the cascade. A failed `block`, `sheet`, `mediaSheet` or `inlineStyle` call rolls back the new entries. Increase capacity or reduce the input before retrying. Use `clear()` to reuse the storage for a new subject or environment.

## Port coverage

| API | Behavior |
|---|---|
| `Rules.parse`, `Declarations.parse` | Iterate with `next()`. Quoted strings, comments and balanced groups protect inner delimiters. Invalid declarations are skipped. |
| `matches` | Highest matching specificity for type, universal, ID, class, child and descendant selectors, lists, `:root`, `:is()`, `:not()` and `:where()`. Other simple pseudo-classes use whitespace-separated names in `Element.states`. |
| `Cascade.sheet`, `block`, `inlineStyle` | Source order, origin, importance, scope depth, inline priority, host-assigned layer order, specificity, `revert` and `revert-layer`. Use `Priority.make` to default to unlayered declarations. |
| `Cascade.mediaSheet`, `matchesMedia` | Evaluate nested `@media` blocks, lists, `and`, `or`, `not`, types, comparisons and ranges. Unknown features use three-valued logic. The host can set viewport and device metrics, print, resolution, color depth, dark scheme, forced colors, motion, hover and pointer. Plain `sheet` skips all at-rules. |
| `Cascade.raw`, `get`, `computed` | Read a winning longhand, follow whole-value `var()` substitutions with fallbacks, or supply explicit parent and initial values for inheritance. Missing values yield an empty string from `raw` and `get`. |
| `longhand`, `Parts.parse` | Physical spacing, inset, gap, overflow, alignment, border, outline, column rule, flex, flex-flow and grid line shorthands. Unrecognized values remain text for the consumer. |
| `parseLength`, `resolveLength` | Absolute units, em, rem, lh, rlh, viewport units, percentages and typed arithmetic with `calc`, `min`, `max`, `clamp`. `parseLength` preserves an affine percentage term. Use `resolveLength` with a known basis for comparisons between unlike percentage coefficients. |
| `parseColor`, `parseColorWithCurrent` | Straight-alpha sRGB as `0xRRGGBBAA`. All 148 named colors, transparent, 3/4/6/8-digit hex, RGB, HSL, HWB, `color(srgb …)` and nested `color-mix(in srgb, …)` with percentage weights and premultiplied interpolation. The second API takes a packed current color. |
| `box.style`, `box.tracks` | Convert sizing, edges, positioning, flex, alignment and grid declarations. A single grid track or `repeat(n, track)` fits directly in the style. For heterogeneous lists parse into a `Track` slice, set `Template.range` and use `Tree.computeWithTracks`. |

## Boundaries

This subset targets small in-memory stylesheets. Matching streams rules for each subject and lookup scans matched entries. The selector matcher supports up to 32 compounds, with compound-only arguments inside functional pseudo-classes. Sibling and attribute selectors, CSS escapes, namespaces, shadow DOM, CSSOM, stylesheet imports, nested style rules, and at-rules other than `@media` remain outside the port. Layer priorities can be supplied manually.

The scanner bounds grouping to 64 levels. Nested media blocks and math expressions allow 24 levels, color mixes 16, functional selectors 12 and substitution 32 lookups. Over-limit or unsupported input may be skipped. Property-specific grammar validation is partial. Custom properties are local to the supplied declarations, and embedded substitutions such as `calc(var(--n) * 2px)` require preprocessing. The layout adapter uses horizontal writing metrics and absolute gap sizes. Advanced color spaces, system colors and missing-channel interpolation remain unsupported.

## Verification

Run from the checkout root.

```sh
vel task check css both
vel task bench css both
```

[Tests](tests.vel) adapt the original color, shorthand, cascade and media query cases and check a CSS-sized flex row in the layout engine. The [benchmark](bench.vel) parses and matches a responsive navigation stylesheet for 2,048 link subjects across 16 combinations of width, scheme, hover and active class. Each batch validates a checksum over colors, widths and padding. It reports the median of nine measured batches after one warm-up.
