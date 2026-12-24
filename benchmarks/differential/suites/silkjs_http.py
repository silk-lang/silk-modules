"""HTTP/1 request parsing: the original Silk's parser against the Silk port."""
from harness import ROOT, Case, Program, Skip

TITLE = "SilkJS HTTP/1 parser"
ABOUT = (
    "Silk's unchanged `silkhttp/src/ext/http1.silk` with the driver of "
    "[silkjs_http/bench.silk.in](../../silkjs_http/bench.silk.in) appended, against the "
    "`bench-silk` target of [silkjs_llhttp](../../silkjs_llhttp/) that links the Silk parser. One "
    "parser takes alternating GET and POST requests. Each program exits nonzero unless it counted "
    "exactly 500,000 completed messages, so a passing run is the equivalence check. Process CPU "
    "includes startup. The C llhttp build (`bench` target) is not part of this table.")

SOURCE = "silkjs/modules/runtime/silkhttp/src/ext/http1.silk"


def cases(ctx):
    parser = ctx.modules / SOURCE
    if not parser.exists():
        raise Skip(f"{parser} is missing")
    project = ctx.work / "original-http-parser-bench"
    (project / "src").mkdir(parents=True, exist_ok=True)
    (project / "silk.toml").write_text('[package]\nname = "http-parser-bench"\nversion = "1.0.0"\n')
    main = parser.read_bytes() + b"\n" + (ROOT / "silkjs_http/bench.silk.in").read_bytes()
    target = project / "src/main.silk"
    if not target.exists() or target.read_bytes() != main:
        target.write_bytes(main)
    programs = {"original": Program([ctx.original_build(project, "http-parser-bench")])}
    for backend in ctx.backends:
        programs[backend] = Program([ctx.silk_target("silkjs_llhttp", "bench-silk", backend)])
    yield Case("500,000 requests", programs, lambda out, err: ("500000 messages", {}),
               note="equivalence is the in-program count check; programs print nothing")
