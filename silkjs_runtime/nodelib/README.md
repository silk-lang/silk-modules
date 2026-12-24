# Original runtime library

These files are the JavaScript library of the [original SilkJS runtime at f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime): Node's `lib/` modules as the original Silk adapted them (`node/`), its web modules (`web/`), its module resolver (`loader/`) and `fs_async.js`. Licenses are in [licenses](licenses/), and each file keeps its own header. [vendor.py](vendor.py) copies them from a checkout and writes [sources.c](sources.c), which embeds each file with `#embed`, and [index.txt](index.txt), the module names.

```sh
python3 vendor.py /path/to/modules   # copy again from silk-lang/modules at f87d615
python3 vendor.py                    # reindex after adding a module to ../nodelib_port
```

The native CLI (`silkjs-native`) links sources.c and compiles a module on first use ([nodelib.silk](../nodelib.silk)). [nodelib_port](../nodelib_port/) holds this port's own modules: the loader, which runs each module once as `(module, exports, require, process)` like the original bootstrap, and `internal/host`, the native interface the library calls, built over this runtime's operations. `--expose-internals` lets `require('internal/...')` reach the library, as in Node.

The runtime's built-in modules move to this library one at a time, as the host interface and the engine gain what each needs. Until then the hand-written builtins in [builtins](../builtins/) stay in use.
