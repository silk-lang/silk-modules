# gfx_frame_dag

Track dependencies between retained surfaces. Create a graph with `DagGraph.make(alloc)`, insert each ID with `upsertNode`, then use `addEdge(producer, consumer)`. An attempted cycle returns `SurfaceCycle` before changing the graph. Use `topologicalOrder` after structural edits. On each frame, mark changed nodes with `markDirty`, call `propagateDirty` with that order, then clear each dirty bit after rebuilding its surface.

See [usage tests](../dag_checks.silk) and [path dependencies](../example/silk.toml).
