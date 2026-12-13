# SilkJS package metadata and dependency resolution

An offline port of [SilkJS pm](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/pm). This library consumes project manifests and registry documents supplied by the caller. It uses Vel 359's `std.json` and `std.semver`. Run the [fixtures](tests.vel) from the repository root.

```sh
vel task check silkjs_pm both
vel task optimized silkjs_pm both
```

## Selecting a release

Parse npm's JSON document for a package with `JsonDoc.parse`, then index it once with `Packument.read(alloc, &doc, doc.root())`. Retain the document as long as any of its strings, versions, manifests or graph nodes are in use. The API borrows decoded strings and stores object IDs for the selected versions. Vel's JSON parser materializes the full JSON tree, so peak memory on large registry documents may exceed the upstream streaming parser's.

- `select(selector)` accepts npm ranges, exact versions and tags. A satisfying `latest` takes precedence over newer releases. Otherwise the highest matching version wins. SemVer prerelease rules apply. Entries with invalid versions or missing tarballs are ignored.
- `exact(spelling)` and `tagged(name)` return indices into the usable versions in source order. `get(index)` returns a `Published` record with version, original spelling, manifest, tarball URL and integrity or shasum strings. No digest is verified here.
- `Manifest.read(&doc, object)` accepts a JSON object. Use `dependencies`, `bins`, `workspacePatterns`, `script`, `catalogSpec`, `buildRule` and `supports` to inspect it. Optional dependencies replace their production twins. A version-specific build rule overrides a package-wide one. No scripts run.

## Resolving a graph

Pass cached registry responses to `JsonDoc.parseMany(alloc, sources)` and index them with `Registry.read(alloc, &docs)`. Each response must have a unique package name. Pass the resulting registry, the root project's manifest followed by the other workspace members and optional version pins to `Graph.resolve(alloc, &registry, members, pins)`. The first `importerCount()` nodes are the workspace members in input order. Follow `target(index, alias)` or iterate `edges(index)` to read dependency nodes with `node(index)`.

Resolution processes direct dependencies first, reuses compatible selections and honors matching pins before consulting the registry tags and versions. Omit a package's pin to update it. Registry aliases, explicit workspace links, root catalogs, optional dependencies, installation platform constraints, required and optional peers are supported. Development dependencies are included for workspace members. Nodes for other platforms stay in the graph. Use their manifest's `supports(os, cpu, libc)` to check availability.

The graph shares one node per importer, package name and version. Peer providers come from the nearest ancestor on that node's first path. Distinct peer contexts inside a single importer and suffix generation remain unported. The caller supplies workspace members and pins. Workspace discovery, lockfile I/O, registry fetching, npm configuration, Git, files and external links, integrity checks, stores, installation, CLI and script execution are outside this module.
