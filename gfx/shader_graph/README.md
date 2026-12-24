# gfx_shader_graph

Build a typed expression graph using `ShaderGraph.make(alloc)` and the node constructors. Add exactly one unlit or PBR output, then call `lowerToWgsl(&mut graph)` to validate and emit source with `vs_main` and `fs_main`. Texture nodes currently share one sampler and texture. The package emits source only. Compile it in the target renderer.

See [the standalone example](../example/src/main.silk) and [the Fresnel shader](../fixtures/fresnel.wgsl).
