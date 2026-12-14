# Render views and pass scheduling

Add `render = { path = "../vel-modules/gfx_render" }` under `[dependencies]`. This package depends on [gfx_math](../gfx_math/) and can run without a GPU. It exports draw descriptions, handles, material and light data, `RenderView`, texture descriptors and `RenderGraph`. [A consumer](../gfx/example/src/picking.vel) shares a view with [gfx_scene](../gfx_scene/) across a package boundary.

The [graph](graph.vel) validates dependencies and reuses scheduling storage. A host supplies the pass encoder and manages the resources referenced by each draw. See [pass planning and native rendering](../gfx/README.md#planning-render-passes) for the boundaries of the renderer.
