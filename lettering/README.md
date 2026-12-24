# lettering

Text and SVG pictures as solid shapes for [gfx3d](../gfx3d/): titles, logos, signs, prices on a shelf.

```silk
import gfx3d as g
import lettering { Font, write, Drawing, draw }

var font = Font.geist(a, 800.0)                                           // or Font.load(a, "Brand.ttf", 700.0)
var title = write(&mut scene, &font, "Hello", 1.0, 0.2, .Center, g.gold()) // 1 m high letters, 0.2 m deep
scene.edit(title.node).at(0.0, 1.0, 0.0)

var logo = draw(&mut scene, Drawing.parse(a, svgText, 1.5, 0.2), g.material("#ffffff").roughness(0.3))
scene.edit(logo).at(3.0, 1.0, 0.0)
```

- Text faces +Z and stands around its middle. `\n` begins a new line.
- **Every letter is a node of its own**, turning around its own middle. `title.letters` has them in reading order with their places, so a film can drop them in one by one.
- Letters come from [fonts](../fonts/), with kerning, ligatures and weights of variable fonts. A line runs in one direction in one font. Letters that the font does not have are left out or show as its box.
- `font.letters(words, size, align)` gives the outlines alone, for your own meshes.
- An SVG keeps its colours, strokes, dashes, transforms and see-through parts. Later shapes stand a little further out. A gradient becomes its middle colour, and filters, masks and pictures inside are left out.

`silk run --target example -- out.png` draws the picture that shows all of this. `silk test` checks it.
