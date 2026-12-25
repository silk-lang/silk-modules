# loom3d

[Loom](../loom/) views and [gfx3d](../gfx3d/) scenes in one window: a panel next to a model, a menu over a game, or a screen on a wall that you can click.

![A panel that chooses the material of a knot](picker.jpg)

```silk
var panel = try loom3d.Panel<Model, Message>.open(a, model, program, view, 960.0, 600.0)
while (w.next()) {
  panel.hear(&mut w)                                                  // the view gets the mouse and the keys
  if (!panel.busy()) w.steerOrbit(&mut orbit, &mut scene.camera)      // the scene gets what the view leaves
  scene.edit(thing).material(made(panel.model().kind))                // the scene follows the model
  scene.advance(w.dt)
  panel.show(&mut scene)                                              // draws the view over the next picture
  _ = try w.draw(&mut scene)
}
```

`program` and `view` are those of any Loom program. The model is the only state: messages change it, and your loop makes the scene match. The whole program is in [example/picker.silk](example/picker.silk):

```sh
cd loom3d/example
silk run --target picker                  # a window
silk run --target picker -- picker.png    # a picture, without a window
```

| | |
| --- | --- |
| `panel.model()`, `panel.send(message)` | Reads the state, and changes it from the scene, for example after `scene.pick` |
| `panel.busy()` | Whether the mouse belongs to the view: it is over something that the view draws, or a drag began there |
| `panel.typing()` | Whether someone writes in a field, so that keys should not steer |
| `panel.covers(x, y)`, `panel.placeOf(testId)` | What the view covers, and where a node of it is, in points |
| `panel.show(&mut scene)` | Puts the view over the next picture |
| `panel.texture(&mut scene)` | The view as a texture, for a thing in the scene |
| `panel.hearOn(&mut w, &mut scene, node)` | Instead of `hear`, for a view on a thing: the mouse is where its ray meets the node |
| `panel.take(&event)`, `panel.advance(seconds)` | Instead of `hear`, without a gfx3d window |
| `panel.problem()` | What went wrong first, or nothing |

A view is drawn only when it changed, and in the empty places of it the scene shows and takes the mouse. Use `scene.camera.within(left, top, width, height)` to centre the scene in the space next to a panel.

A screen inside the scene:

```silk
var screen = scene.add(g.panel(1.6, 1.0), g.unlit("#ffffff").map(panel.texture(&mut scene))).at(0.0, 1.5, 0.0).node
while (w.next()) {
  panel.hearOn(&mut w, &mut scene, screen)
  _ = panel.texture(&mut scene)                                       // the same texture, with what is new
  ...
}
```

## Limits

- Loom draws one pixel per point, so on a Retina screen the view is stretched and less sharp than the scene.
- Threads that run a panel need about 1 MB of stack.
