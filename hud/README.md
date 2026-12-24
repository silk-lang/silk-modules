# hud

Text, bars, panels, pictures and buttons on top of a picture: scores in games, titles in films, labels on data, menus in tools. It makes plain rectangles and one texture with letters, so it works with [gfx3d](../gfx3d/) or any other renderer. It can also draw onto pixels by itself.

```silk
import hud { Hud }

var h = Hud.new(a)
h.width = 1280.0
h.height = 720.0
_ = h.text("Lights ").count(7).add(" / 12").at(.TopLeft, 48.0, 40.0).size(44.0).bold()
_ = h.bar(health).at(.BottomLeft, 48.0, 48.0).color("#ff5a4a")
h.finish()
```

## Rules that never change

- Every picture is **1080 points** high, whatever its size in pixels. A design looks the same on a phone and on a wall.
- Things **keep to a corner**. `.at(.BottomRight, 40.0, 24.0)` is 40 points from the right and 24 from the bottom. From the middle, positive is right and down.
- Say everything again for each picture, after `h.clear()`. There is nothing to keep, move or remove.
- Colours are `"#ffb84d"`, or `"#ffb84dcc"` to see through them.
- Nothing returns an error to handle. `h.problem()` says what went wrong first.

## What there is

| Call | What it makes |
| --- | --- |
| `text(words)` | White letters with a soft shadow, readable on any picture. Goes on with `.size(points) .bold() .font(n) .shadow(false) .wrap(width) .add(words) .count(number)`. `\n` begins a new line |
| `panel(width, height)` | A dark, see-through rectangle, to put things on |
| `bar(full)` | A bar that is full at 1. `.back(color)` is its empty part |
| `image(number, width, height)` | A picture of yours. `batchList` hands the number back |
| `button(words)` | Something to click, or to choose with keys. End it with `.hit()` |

All of them take `.at(corner, x, y) .box(width, height) .color(c) .opacity(share) .radius(points)`. `.over(x, y)` stands on a pixel instead, for signs above things in a 3D scene. What is said later lies on top.

`REGULAR`, `BOLD` and `MONO` are Geist with Latin letters. `h.addFont(bytes, weight)` adds any TrueType or OpenType font, and gives the number for `.font(n)`. Words are shaped with [fonts](../fonts/), with kerning and ligatures. A line runs in one direction in one font: mixed scripts and missing letters are not looked up in other fonts.

## Buttons

```silk
h.clear()
h.control(mouseX, mouseY, clicked, step, accepted)
if (h.button("Play").at(.Middle, 0.0, -40.0).hit()) start()
if (h.button("Quit").at(.Middle, 0.0, 40.0).hit()) quit()
```

`step` is 1 for the next button and -1 for the one before, and `accepted` chooses the marked one, so menus work with a mouse, a keyboard and a gamepad.

## Drawing it

After `finish()`, `quadList()` has the rectangles in pixels and `batchList()` says which texture they use, in order: 0 is the letters, others are the numbers you gave to `image`. `atlas()` is the texture of the letters, `ATLAS` by `ATLAS` pixels with one byte each. Upload it again when `atlasVersion()` changed. With gfx3d, hand the quads to `scene.overlay`. The [game](../game/) package does all of this for you.

`h.paint(pixels)` draws onto RGBA pixels without a graphics card. It leaves out images.

## Checks

```sh
silk test                    # in this folder, add --backend=llvm for the other compiler
```
