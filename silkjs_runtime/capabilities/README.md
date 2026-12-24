# Runtime capability tasks

Run the following tasks in this package using a Silk compiler with guarded imports and version 2 package plans.

```sh
silk task graph --check
silk task graph
silk task symbols --binary ../smoke/.silk-cache/out/embed_smoke --prefix wasm_runtime_ --absent
silk task symbols --binary ../smoke/.silk-cache/out/embed_smoke_wamr --prefix wasm_runtime_
python3 check_image.py
```

The [report](graph.md) records reachable package dependencies from six actual `silk plan` invocations. Check mode compares the complete report without writing it. To add linked sizes use `--sizes DIR` with a directory containing all six executables by target name. Optional `--profile NAME` labels that report. These checks cover package edges. Intra-package call edges and the original standard-library TLS generation task remain open.

`silk task image --program PATH` executes the supplied heap-image provider and replaces its executable on success. Use a disposable build of a trusted provider implementing `--silk-write-heap-image PATH`. The output follows the SILKIMG2 4096-byte page alignment and trailer format. The test creates a temporary provider, exercises the 15/16-page boundary, repeats the operation and checks failed writes leave the executable intact. The Silk runtime currently uses a separate precompiled JS prelude and has no whole-heap snapshot provider.
