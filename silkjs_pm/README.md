# SilkJS package manager library

A library port of [SilkJS pm](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/pm). The core runs offline with caller-supplied documents or a local cache. An optional HTTPS transport fetches public registry data. It uses Vel's `std.json` and `std.semver`. Run the [fixtures](tests.vel) from the repository root.

```sh
vel task check silkjs_pm both
vel task optimized silkjs_pm both
```

## Selecting a release

Parse npm's JSON document for a package with `JsonDoc.parse`, then index it once with `Packument.read(alloc, &doc, doc.root())`. Retain the document as long as any of its strings, versions, manifests or graph nodes are in use. The API borrows decoded strings and stores object IDs for the selected versions. Vel's JSON parser materializes the full JSON tree, so peak memory on large registry documents may exceed the upstream streaming parser's.

- `select(selector)` accepts npm ranges, exact versions and tags. A satisfying `latest` takes precedence over newer releases. Otherwise the highest matching version wins. SemVer prerelease rules apply. Entries with invalid versions or missing tarballs are ignored.
- `exact(spelling)` and `tagged(name)` return indices into the usable versions in source order. `get(index)` returns a `Published` record with version, original spelling, manifest, tarball URL and integrity or shasum strings. No digest is verified here.
- `Manifest.read(&doc, object)` accepts a JSON object. Use `dependencies`, `bins`, `workspacePatterns`, `script`, `catalogSpec`, `buildRule` and `supports` to inspect it. Optional dependencies replace their production twins. A version-specific build rule overrides a package-wide one. No scripts run.

## Hosted Git repositories and tarballs

`Repository.parse` accepts GitHub, GitLab and Bitbucket shorthands and Git URLs.
`Refs.over` iterates upload-pack pkt-lines. `resolve` handles named refs, peeled
tags, commit IDs and npm SemVer selectors. The installer pins the selected
commit in its archive URL. It can also read remote tarballs and local
`file:` archives. Use `discoverFrom` to provide the project root, or `discover`
for paths relative to the current directory. Local file references are
accepted from project manifests only. Set each member’s `Manifest.directory`
to its workspace-relative path before discovery and resolution. The CLI does
this automatically. A `file:` directory is copied and checked against a digest
of relative paths, executable flags and SHA-256 file hashes. Symlinks, Git
history and nested node_modules directories are skipped. A `link:` directory
is used in place and its bin commands are exposed without installing into it.

Direct sources use the package name from the archive. The version key includes
Silk's digest suffix. Different aliases of the same bytes share a graph node.
The first download establishes a SHA-512 integrity string. Subsequent
installations from the lockfile verify the contents before extraction.
Use `add file:demo.tgz` or `add owner/repo#semver:^1` to infer the package name.
The transport controls supported URL schemes. The bundled network client
uses HTTPS.

## Resolving a graph

Pass cached registry responses to `JsonDoc.parseMany(alloc, sources)` and index them with `Registry.read(alloc, &docs)`. Each response must have a unique package name. Pass the resulting registry, the root project's manifest followed by the other workspace members and optional version pins to `Graph.resolve(alloc, &registry, members, pins)`. The first `importerCount()` nodes are the workspace members in input order. Follow `target(index, alias)` or iterate `edges(index)` to read dependency nodes with `node(index)`.

Resolution processes direct dependencies first, reuses compatible selections and honors matching pins before consulting the registry tags and versions. Omit a package's pin to update it. Registry aliases, explicit workspace links, root catalogs, optional dependencies, installation platform constraints, required and optional peers are supported. Development dependencies are included for workspace members. Nodes for other platforms stay in the graph. Use their manifest's `supports(os, cpu, libc)` to check availability.

The resolver propagates peer requirements up dependency paths, binds the nearest available provider and shares equal contexts. Different host versions inside one project or across workspace members produce distinct package nodes. `suffix(index)` returns a peer suffix such as `_host@2.0.0`. `key(alloc, index)` includes the package name and version. Contexts are compared by direct provider identity. A provider with the same version but distinct peer environments of its own can still be conflated.

## Registry and archive cache

1. Create a `Cache.new(directory)` and pass a mutable `Transport`. For offline use set `cache.offline = true` and supply an `OfflineClient` value initialized with `{}`. Supply an empty slice of `std.npm.ini.NpmIni` or parse the npmrc files you want to use, in order of increasing priority.
2. Call `discover(alloc, &cache, &mut client, files, members, pins)`. This returns a vector of documents for the root and transitive dependencies. For a single package use `cache.document(alloc, &mut client, files, name)`. The cache respects scoped registry settings and encodes scoped names. Documents are stored by registry URL, reused for 300 seconds by default and revalidated with their ETag. Set `freshSeconds = 0` to revalidate immediately.
3. Keep the documents alive. Pass `docs.asSlice()` to `Registry.readDocuments`, then use `Graph.resolve` as above. The discovery pass may fetch extra metadata for alternative versions or peer fallbacks.

`verify(data, integrity, shasum)` accepts SHA-1, SHA-256, SHA-384 and SHA-512 SRI strings. Any matching digest of the strongest recognized algorithm qualifies. A 40-digit hexadecimal SHA-1 shasum is accepted when SRI is absent. `cache.acquire(alloc, &mut client, url, integrity, shasum)` verifies cached and downloaded bytes before returning a gzip archive. It caches the compressed content using atomic writes. An invalid archive digest fails the install.

The optional [network package](network/lib.vel) provides `Https.new(alloc)` with connection pooling and certificate verification. Add a path dependency on `silkjs_pm/network` and link OpenSSL 3 with `-lssl -lcrypto`. From that directory run `vel run --backend=direct` or `vel run --backend=llvm` to verify package integration and rejection of plaintext URLs without accessing the network. The transport does not follow redirects or send credentials. The maximum HTTP response size is 256 MiB.

## Lockfile and frozen installs

Pass the workspace directories relative to the project root in importer order, starting with `"."`. Use `writeLock(alloc, &graph, paths)` for deterministic v1 bytes or `saveLock(alloc, "sjs.lock", &graph, paths)` for atomic replacement. Read with `loadLock(alloc, "sjs.lock")`, then `Lock.read(alloc, &doc)`. Retain the document throughout the lock's lifetime. A lock contains a resolved graph and the directory mapping. The loaded graph can be used without the registry documents. The format preserves links, platform constraints, binaries, installation flags and integrity. It omits transitive dependency kinds and workspace versions.

- Check `lock.matches(alloc, members, paths)` before a frozen install. It compares importer paths, names, dependency declarations and catalogs independent of declaration order.
- Use `lock.pins(alloc)` to seed a resolution after changing the manifest.
- Use `lock.encode(alloc)` to preserve the lock's top-level catalogs on serialization.

## Installing on POSIX

Call `install(alloc, &cache, &mut client, &graph, project, paths, InstallOptions.new("linux", "x64", "glibc"))` with the actual host settings. For frozen installs pass `&lock.graph` and `lock.paths()`. The root and member directories must already exist. Use trusted workspace and cache directories, keep the cache outside `node_modules`, and serialize installations targeting the same project.

Packages are staged in a private directory. The installer skips unreachable platform-specific packages, checks integrity, unpacks regular files and directories, then creates relative dependency links and executable `.bin` links. The default uncompressed size limit per archive is 256 MiB. Archive symlinks, unsafe paths and bundled `node_modules` are rejected. The virtual store uses `node_modules/.sjs/name@version/node_modules/name`. Existing `node_modules` directories without the Vel management marker are refused. Matching package directories are reused after checking their recorded digest, outgoing links and build policy. Publication replaces the managed tree and can discard manual edits. Publication uses a rename per workspace with best-effort rollback. A crash during publication can leave staging or backup directories.

The result counts installed package instances, relinked packages, dependency symlinks, command symlinks and skipped install scripts. The low-level installer does not execute scripts. The offline tests use upstream registry documents, a real gzip archive, a cyclic scoped dependency, workspace links, lockfile fixtures and deliberate digest failures. They exercise cold, warm and frozen installation, stale package removal and preservation of the previous tree after failure.

### Shared files

`Store.at(alloc, root)` reads and writes Silk’s SHA-256 file tree and package
indexes. The installer verifies cached archives and checks recorded files
before reuse. Executable variants have separate inodes. The installer uses
hard links for immutable files and copies for approved builds or across
filesystems. Use trusted cache directories and leave shared files read-only.

`Documents.at(alloc, root)` supports Silk's metadata files with validators
and timestamps. `Names.new(alloc)` assigns stable numeric IDs to byte strings.

## CLI integration

The [SilkJS executable](../silkjs_runtime/README.md#package-commands) dispatches package commands through `isCommand(verb)` and `executeWithRegistry(alloc, args, &mut transport, executable)`. The first element of args is the verb. The executable is the absolute path to SilkJS used as a fallback for scripts invoking node. This entry point reads the process environment and workspace, writes project files, and launches commands with the caller’s permissions. Use only trusted projects. [The offline CLI tests](../silkjs_runtime/pm_tests.sh) cover the integrated package workflow.

The CLI uses directory-scoped authentication from npmrc files. The most
specific matching HTTPS directory can supply a bearer token, a Basic value,
or a username with a base64-encoded password. A different host, port or path
does not inherit those settings. Only the user file expands environment
references. Unset variables remain literal. Project and workspace files never
read environment values through substitution. The original `execute` entry
point retains the plain `Transport` API for clients handling their own headers.
Run `python3 silkjs_pm/registry_tests.py /path/to/silkjs` to test a temporary
loopback registry with OpenSSL, including a cycle and offline cross-project reuse.

The workspace loader recognizes array and object workspaces, compiled UTF-8 globs with `*`, `?`, recursive `**`, character classes, brace lists and order-independent exclusions. It skips symbolic-link directories, node_modules and .git. The manifest editor preserves unrelated JSON source, edits production, development and optional dependency properties and removes emptied groups. It resolves and installs before publishing manifest edits. Each file is replaced atomically. A filesystem failure after installation can leave the lockfile, manifest and installed tree out of sync.

`installSelected` accepts the same parameters as `install` plus a boolean slice in importer order. Empty selects every member. A filtered install still resolves the entire lockfile, links only selected members, and keeps existing virtual-store entries for unselected consumers. The next unfiltered install removes obsolete store entries.

Install commands run the project’s preinstall, install, postinstall and prepare
hooks in dependency order, finishing with the root. Dependency builds require
an explicit true rule in the root manifest’s `allowBuilds`. Version-specific
rules override package-wide rules. A successful build writes a `.built`
marker. Failed scripts propagate their exit status and a subsequent install
starts incomplete builds from clean files. Pass `--ignore-scripts` or set
`ignore-scripts=true` in .npmrc to disable both project and dependency hooks.
Run [local source checks](local_tests.sh) and [lifecycle checks](lifecycle_tests.sh)
with Bash, passing the absolute path to the SilkJS executable.

When a permitted repository snapshot has a prepare hook, SilkJS copies it
into a temporary directory under the store, installs its development
dependencies, and runs the project hooks there. The prepared index is keyed
by source integrity with the Silk `#prepared` suffix. Another project can
reuse that build even offline. A generated lockfile and installed modules
stay out of the captured result. Build commands have the caller’s permissions.
Run `python3 silkjs_pm/prepare_tests.py /path/to/silkjs` for the offline
reuse and failure cleanup tests.

The HTTPS CLI runs at most three additional downloads alongside its
foreground request. Metadata for independent names can overlap, and eligible
tarballs can start while the graph is still expanding. Results are consumed
in graph order and verified before entering the cache. Offline clients and
the original caller-provided `Transport` retain their serial behavior.
The loopback test uses paired server-side events to require actual overlap.
A complete, unchanged install rechecks every importer link and archive
before leaving the managed tree in place.

## Remaining scope

The CLI still lacks extended glob operators, brace ranges and plain HTTP registry support. Explicit invalid registry settings fail instead of selecting a public fallback. Live registry performance and parity with upstream Silk installation times remain unverified. In local measurements, overlapping HTTPS transfers reduced cold wall time and cost additional CPU. Warm results varied by backend.
