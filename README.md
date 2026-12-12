# Vel modules

Ports of [Silk modules](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7) for [Vel](https://github.com/silk-lang/vel). Each directory is a library with a public `mod.vel` and a standalone `tests.vel`. The ports cover selected parts of the upstream libraries.

## Run

Tested with the pinned compiler on Linux x86-64.

```sh
curl -fsSL https://releases.silklang.org/install.sh | sh -s -- --release 72-275ca8f85268
export PATH="$HOME/.vel/bin:$PATH"
vel task --list
vel task check
vel task check layout both
vel task bench all both
vel task example > example.html
```

Run from this directory. The optional selector is a module name or `all`. Choose `direct` (default), `llvm` or `both` as the second argument. Test executables use `-O0`. Benchmarks use `-O3` and run the same workload with each backend. The task prints elapsed build time to stderr with compiler caching enabled. A repeat may be a cache hit.
