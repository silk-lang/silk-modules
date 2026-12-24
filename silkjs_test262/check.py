#!/usr/bin/env python3
"""Exercise the standalone runner, optionally with a local Test262 checkout."""
import argparse
import os
from pathlib import Path
import resource
from statistics import median, quantiles
import subprocess
import tempfile

HOST = """
const a = new ArrayBuffer(4), b = new Uint8Array(a);
b[0] = 7;
print($262.global === globalThis, b[0]);
$262.detachArrayBuffer(a);
print(a.byteLength, b.length);
const s = new SharedArrayBuffer(8);
$262.detachArrayBuffer(s);
print(s.byteLength, $262.codePointRange(65, 68));
print($262.evalScript('3 + 4'), Function('x','return x*2')(6));
$262.gc();
"""

# Changes to one realm's intrinsics must not be visible from another.
REALM = """
const other = $262.createRealm(), g = other.global, run = s => other.evalScript(s);
print(g.Array !== Array, Object.getPrototypeOf(run('[]')) === g.Array.prototype);
run('Object.prototype.x = 1; String.prototype.y = 2; Math.max = () => 3');
print({}.x, 'x' in {}, ''.y, Math.max(1, 2), run('[{}.x, "".y, Math.max(1, 2)].join()'));
Object.prototype.z = 4;
print(run('({}).z'), run('"z" in {}'));
try { run('null.x') } catch (e) { print(e instanceof g.TypeError, e instanceof TypeError) }
const own = []; own.constructor = g.Array;
print(Object.getPrototypeOf(own.map(x => x)) === Array.prototype);
"""


def invoke(binary, root, args, status=0, ledger=False):
    env = dict(os.environ)
    env.pop("SILK_TEST262_LEDGER", None)
    if ledger:
        env["SILK_TEST262_LEDGER"] = "1"
    result = subprocess.run([binary, *args], cwd=root, env=env, text=True,
                            capture_output=True, timeout=60)
    if result.returncode != status:
        raise AssertionError((args, result.returncode, result.stdout, result.stderr))
    return result.stdout, result.stderr


def expect(got, wanted):
    if got != wanted:
        raise AssertionError((got, wanted))


def local(binary, root):
    def put(name, text):
        path = root / name
        path.parent.mkdir(exist_ok=True, parents=True)
        path.write_text(text)

    put("host.js", HOST)
    expect(invoke(binary, root, ["-N", "host.js"]),
           ("true 7\n0 0\n8 ABC\n7 12\n", ""))
    put("realm.js", REALM)
    expect(invoke(binary, root, ["-N", "realm.js"]),
           ("true true\nundefined false undefined 2 1,2,3\nundefined false\ntrue false\ntrue\n", ""))
    put("harness/sta.js", "var state = 's';")
    put("harness/assert.js", "function assert(x) { if (!x) throw 'failed'; } state += 'a';")
    put("harness/extra.js", "state += 'x';")
    put("harness/doneprintHandle.js", "function $DONE() { print('Test262:AsyncTestComplete'); }")
    put("suite.conf", "[config]\nstyle=new\nharnessdir=harness\nmode=both\n")
    opts = ["-q", "-T", "1", "-v", "-c", "suite.conf"]
    for n in ("01", "1", "2", "10"):
        put("test/ok/case" + n + ".js",
            "/*---\nincludes: [extra.js]\n---*/\n"
            "assert(state === 'sax'); state = 'overwritten';"
            "assert(typeof globalThis.seen === 'undefined');globalThis.seen=true;")
    put("test/ok/dep_FIXTURE.js", "export const answer=42;")
    put("test/ok/dynamic.js",
        "/*---\nflags: [async, noStrict]\n---*/\n"
        "import('dep_FIXTURE.js').then(m=>{assert(m.answer === 42); $DONE()});")
    put("test/ok/rejected.js",
        "/*---\nflags: [async, noStrict]\n---*/\n"
        "import('./missing.js').catch(e=>{assert(e instanceof TypeError);$DONE()});")
    for workers in ("1", "2"):
        out, err = invoke(binary, root, opts + ["-T", workers, "-d", "test/ok"], ledger=True)
        expect(out, "")
        expect(err, "Result: 0/6 errors\nNative runner ledger: threads=" + workers +
               " runtimes=10 live=0 bytes=0\n")
    put("test/errors/a.js", "throw 'first';")
    put("test/errors/b.js", "throw 'second';")
    put("known.txt", "")
    base = opts + ["-T", "2", "-e", "known.txt", "-d", "test/errors"]
    expect(invoke(binary, root, base + ["-u"]), ("", "Result: 2/2 errors\n"))
    expect((root / "known.txt").read_text(),
           "test/errors/a.js:1: first\ntest/errors/b.js:1: second\n")
    expect(invoke(binary, root, base), ("", "Result: 2/2 errors\n"))
    put("test/errors/a.js", "assert(true);")
    out, err = invoke(binary, root, base, status=1)
    expect(err, "Result: 1/2 errors, 1 fixed\n")
    expect(out, "test/errors/a.js:1: OK, fixed error: first\n")
    print("Host calls, isolated variants, promises, parallel workers and known errors passed")


def cpu():
    usage = resource.getrusage(resource.RUSAGE_CHILDREN)
    return usage.ru_utime + usage.ru_stime


def spread(rows):
    if len(rows) < 4:
        return ""
    q1, _, q3 = quantiles(rows, method="inclusive")
    return f" (IQR {q1:.1f} to {q3:.1f})"


def corpus(binary, root, baseline, runs):
    files = [f"test/language/expressions/{operation}/S11.6.{part}_A2.1_T{n}.js"
             for operation, part in (("addition", 1), ("subtraction", 2))
             for n in range(1, 4)]
    args = ["-q", "-T", "1", "-v", "-n", "-f"]
    expect(invoke(binary, root, args + files), ("", ""))
    print("Six Test262 arithmetic scripts passed against the checkout's own harness")
    methods = [f"Array/prototype/{name}" for name in
               ("join", "push", "pop", "splice", "includes", "map", "slice")]
    methods.extend(("Object/is", "Math/max", "JSON/stringify", "String/prototype/replace"))
    descriptors = [f"test/built-ins/{method}/{prop}.js"
                   for method in methods for prop in ("length", "name")]
    descriptors.append("test/built-ins/Array/isArray/name.js")
    with tempfile.TemporaryDirectory() as temp:
        conf = Path(temp) / "descriptor.conf"
        conf.write_text("[config]\nstyle=new\nfeatures=Array.prototype.includes\n")
        options = ["-q", "-T", "1", "-v", "-c", conf, "-f", *descriptors]
        expect(invoke(binary, root, options, ledger=True),
               ("", f"Native runner ledger: threads=1 runtimes={len(descriptors)} live=0 bytes=0\n"))
    print(f"{len(descriptors)} Test262 propertyHelper descriptor scripts passed")
    if not baseline:
        return
    batch = files * 30
    samples = {baseline: [], binary: []}
    for i in range(runs):
        for target in ((baseline, binary) if i % 2 == 0 else (binary, baseline)):
            started = cpu()
            expect(invoke(target, root, args + batch), ("", ""))
            samples[target].append((cpu() - started) * 1e6 / len(batch))
    changes = [(new / old - 1) * 100 for old, new in zip(samples[baseline], samples[binary])]
    print(f"{runs} alternating pairs, {len(batch)} variants per process")
    for target, rows in samples.items():
        print(f"{target} median CPU {median(rows):.1f} us per variant{spread(rows)}")
    print(f"Paired median CPU change {median(changes):+.1f}%{spread(changes)}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("binary", type=Path)
    parser.add_argument("--test262", type=Path)
    parser.add_argument("--baseline", type=Path)
    parser.add_argument("--runs", type=int, default=5)
    args = parser.parse_args()
    binary = args.binary.resolve(strict=True)
    baseline = args.baseline.resolve(strict=True) if args.baseline else None
    if baseline and (not args.test262 or baseline == binary or args.runs < 1):
        parser.error("benchmarking requires --test262, a distinct binary and positive --runs")
    with tempfile.TemporaryDirectory() as temp:
        local(binary, Path(temp))
    if args.test262:
        corpus(binary, args.test262.resolve(strict=True), baseline, args.runs)


if __name__ == "__main__":
    main()
