# HTTP/1 in Silk

The parser implements the C calling convention of the [SilkJS HTTP bridge](../silkjs_llhttp/sys.silk).
It retains state across input splits and calls the host synchronously for URL,
header, body, trailer and completion events. It uses one allocation per
parser and no heap allocation per message. Pass input valid for the duration
of each call. Free the handle once after the final callback returns.

Use the [llhttp package](../silkjs_llhttp/) to select one implementation at link time.
The `portable` target links the Silk parser with no llhttp library. Both
targets use the same host, JS event adapter and nine VM checks.

```sh
(cd silkjs_llhttp && silk run --target portable)
(cd silkjs_llhttp && silk run --target tests)
```

The two CLI builds also require the [optional native packages](../silkjs_native/).
From the repository root, compare the pinned 73-case transcript, including
error reasons and offsets, under both parsers.

```sh
sh silkjs_http/differential.sh ../modules direct -O3
sh silkjs_http/differential.sh ../modules llvm -O3
```

The scope follows [the original Silk's HTTP/1 parser](https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/silkjs/modules/runtime/silkhttp/src/ext/http1.silk).
RTSP and ICE start lines, chunk extension callbacks, further llhttp
leniency flags, socket consumption and the high-level Node HTTP client and
server are outside these tests. The JS adapter supports direct parser use.
An application using raw handles must close them explicitly.

## Throughput

Run `taskset -c 2 python3 silkjs_http/compare.py ../modules` on Linux with
`ORIGINAL_SILKC` and `SILK` set to the corresponding compilers. It appends a small
driver to the unchanged upstream parser in a temporary project. A single
parser processes alternating GET and POST requests and counts 500,000
completed messages. The test rejects parse errors and incorrect counts.
Timing includes process startup and excludes VM and network costs.

| Implementation | Direct | LLVM |
|---|---:|---:|
| Silk | 222 ms | 176 ms |
| llhttp 9.4.3 | 243 ms | 153 ms |

The original Silk dev.122 release took 309 ms. Values are median process
CPU times across nine randomized trials after one warm-up, on a shared
Linux x86-64 host with Silk 35dc006 at `-O3`. These numbers describe these
two message shapes. Split and malformed input performance is unmeasured.
