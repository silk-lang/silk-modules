#!/usr/bin/env python3
"""Builds the deterministic differential corpus under css/harness/corpus/.

Sources: the original library's fixture stylesheets, CSS byte-string literals
extracted from its *_tests.silk files, the port's css/fixtures stylesheets, and
generated cases over the property catalog. Each output file holds one request
per line in the driver protocol: tab-separated fields escaped with \\\\ \\n \\t
\\r and \\xHH.

Usage: make_corpus.py [UPSTREAM_CSS_ROOT]   (default /home/user/modules/lib/css)
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
PORT = os.path.dirname(HERE)
UPSTREAM = sys.argv[1] if len(sys.argv) > 1 else "/home/user/modules/lib/css"
STYLE = os.path.join(UPSTREAM, "modules/style")
PROPS = os.path.join(UPSTREAM, "modules/properties/src/catalog.silk")
OUT = os.path.join(HERE, "corpus")

# Very large inputs make one request dominate the run; split sheets past this size.
SHEET_CHUNK = 6000


def escape(data: bytes) -> str:
    out = []
    for b in data:
        if b == 0x5C:
            out.append("\\\\")
        elif b == 0x0A:
            out.append("\\n")
        elif b == 0x09:
            out.append("\\t")
        elif b == 0x0D:
            out.append("\\r")
        elif b < 0x20 or b == 0x7F:
            out.append("\\x%02x" % b)
        else:
            out.append(chr(b) if b < 0x80 else "\\x%02x" % b)
    return "".join(out)


def request(op, *fields):
    parts = [op]
    for f in fields:
        if isinstance(f, str):
            f = f.encode("utf-8")
        parts.append(escape(f))
    return "\t".join(parts)


def unescape_silk(body: str) -> bytes:
    out = bytearray()
    i = 0
    while i < len(body):
        c = body[i]
        if c == "\\" and i + 1 < len(body):
            n = body[i + 1]
            simple = {"n": 10, "t": 9, "r": 13, "\\": 92, '"': 34, "'": 39, "0": 0}
            if n in simple:
                out.append(simple[n])
                i += 2
                continue
            if n == "x" and i + 3 < len(body):
                out.append(int(body[i + 2:i + 4], 16))
                i += 4
                continue
            if n == "u" and body[i + 2:i + 3] == "{":
                end = body.index("}", i)
                out += chr(int(body[i + 3:end], 16)).encode("utf-8")
                i = end + 1
                continue
        out += c.encode("utf-8")
        i += 1
    return bytes(out)


LITERAL = re.compile(r'b"((?:[^"\\\n]|\\.)*)"')


def literals(path):
    with open(path, encoding="utf-8") as f:
        text = f.read()
    for m in LITERAL.finditer(text):
        yield unescape_silk(m.group(1))


def property_names():
    with open(PROPS, encoding="utf-8") as f:
        text = f.read()
    start = text.index("pub fn name(property: Property)")
    end = text.index("pub fn lookup(")
    names = {}
    for m in re.finditer(r"Property\.(\w+) => b\"([^\"]*)\"", text[start:end]):
        names[m.group(1)] = m.group(2)
    start = text.index("pub fn initial(property: Property)")
    end = text.index("pub fn initialKind(")
    initials = {}
    for m in re.finditer(r"Property\.(\w+) => b\"([^\"]*)\"", text[start:end]):
        initials[names.get(m.group(1), m.group(1))] = m.group(2)
    return names, initials


def chunks(data: bytes):
    """Splits a large stylesheet at top-level rule boundaries."""
    if len(data) <= SHEET_CHUNK:
        yield data
        return
    depth = 0
    start = 0
    i = 0
    quote = 0
    while i < len(data):
        b = data[i]
        if quote:
            if b == 0x5C:
                i += 1
            elif b == quote:
                quote = 0
        elif b in (0x22, 0x27):
            quote = b
        elif b == 0x2F and data[i + 1:i + 2] == b"*":
            end = data.find(b"*/", i + 2)
            i = len(data) if end < 0 else end + 1
        elif b == 0x7B:
            depth += 1
        elif b == 0x7D:
            depth -= 1
            if depth == 0 and i + 1 - start >= SHEET_CHUNK:
                yield data[start:i + 1]
                start = i + 1
        elif b == 0x3B and depth == 0 and i + 1 - start >= SHEET_CHUNK:
            yield data[start:i + 1]
            start = i + 1
        i += 1
    if start < len(data):
        yield data[start:]


def leaf_rules(data: bytes):
    """Every innermost rule (a prelude and a block without nested blocks) on its own."""
    text = re.sub(rb"/\*.*?\*/", b" ", data, flags=re.S)
    for m in re.finditer(rb"([^{};]*)\{([^{}]*)\}", text):
        rule = (m.group(1).strip() + b" {" + m.group(2) + b"}").strip()
        if not rule.startswith(b"{"):
            yield rule


def write(name, lines):
    seen = set()
    unique = []
    for line in lines:
        if line not in seen:
            seen.add(line)
            unique.append(line)
    with open(os.path.join(OUT, name + ".txt"), "w", encoding="utf-8") as f:
        for line in unique:
            f.write(line + "\n")
    return len(unique)


def main():
    os.makedirs(OUT, exist_ok=True)
    counts = {}

    # Fixture stylesheets from both sides.
    sheets = []
    for root in (os.path.join(STYLE, "fixtures/stylesheets"), os.path.join(PORT, "fixtures")):
        for name in sorted(os.listdir(root)):
            if not name.endswith(".css"):
                continue
            with open(os.path.join(root, name), "rb") as f:
                data = f.read()
            for part in chunks(data):
                sheets.append(request("sheet", part))
            for leaf in leaf_rules(data):
                sheets.append(request("sheet", leaf))
    counts["fixtures"] = write("fixtures", sheets)

    # Literals from the original tests, classified by shape.
    names, initials = property_names()
    by_camel = names
    lits = []
    pairs = []
    tests = sorted(p for p in os.listdir(os.path.join(STYLE, "src")) if p.endswith("_tests.silk"))
    for name in tests:
        path = os.path.join(STYLE, "src", name)
        lits.extend(literals(path))
        with open(path, encoding="utf-8") as f:
            text = f.read()
        for m in re.finditer(r'Property\.(\w+),\s*b"((?:[^"\\\n]|\\.)*)"', text):
            if m.group(1) in by_camel:
                pairs.append((by_camel[m.group(1)], unescape_silk(m.group(2))))
        for m in re.finditer(r'(?:setProperty|parseAll|parse)\(b"([a-z-]+)",\s*b"((?:[^"\\\n]|\\.)*)"', text):
            pairs.append((m.group(1), unescape_silk(m.group(2))))
    seen = set()
    sheet_lines, decl_lines, selector_lines, media_lines = [], [], [], []
    supports_lines, numeric_lines, color_lines, typed_lines, unparsed_lines = [], [], [], [], []
    rule_lines = []
    for lit in lits:
        if lit in seen or len(lit) == 0:
            continue
        seen.add(lit)
        if len(lit) > SHEET_CHUNK:
            continue
        if b"{" in lit:
            sheet_lines.append(request("sheet", lit))
            rule_lines.append(request("rule", lit))
            continue
        if b":" in lit and (b";" in lit or re.match(rb"^\s*-*[a-zA-Z][\w-]*\s*:", lit)):
            decl_lines.append(request("decl", lit))
            m = re.match(rb"^\s*(-*[a-zA-Z][\w-]*)\s*:\s*([^;]*?)\s*;?\s*$", lit)
            if m:
                pairs.append((m.group(1).decode("latin-1"), m.group(2)))
        if len(lit) <= 200:
            selector_lines.append(request("selector", lit))
            media_lines.append(request("media", lit, "1024", "768"))
            supports_lines.append(request("supports", lit))
            numeric_lines.append(request("numeric", lit))
            color_lines.append(request("color", lit))
            unparsed_lines.append(request("unparsed", lit))

    # Property and value pairs: from tests, initial values, and a generated matrix.
    generic = [
        "initial", "inherit", "unset", "revert", "revert-layer", "auto", "none", "normal", "0",
        "1", "-1", "0.5", "10px", "1.5em", "-3%", "50%", "2rem", "1e3px", "calc(1px + 2%)",
        "calc(10px * 2)", "min(1px, 2em)", "red", "#0f08", "rgb(0 0 0 / 50%)",
        "var(--x)", "var(--x, 1px)", "url(a.png)", "\"text\"", "bold", "italic", "center",
        "1px solid red", "1px 2px", "1px 2px 3px 4px", "10deg", "1s", "ease-in", "x y",
        "inherit 1px", "!important", "1px !important", "",
    ]
    for prop in sorted(initials):
        pairs.append((prop, initials[prop].encode("utf-8")))
    value_lines = []
    typed_seen = set()
    for prop, value in pairs:
        value_lines.append(request("value", prop, value))
        decl_lines.append(request("decl", prop.encode() + b": " + value))
        if (prop, value) not in typed_seen:
            typed_seen.add((prop, value))
            typed_lines.append(request("typed", prop, value))
    for prop in sorted(set(names.values())):
        for value in generic:
            value_lines.append(request("value", prop, value))
            typed_lines.append(request("typed", prop, value))
    # SVG paints with ICC colors, shadows and mask-border sides.
    for prop, value in (
        ("fill", "red icc-color(p, 1e-2)"), ("fill", "#123 icc-color(p, .5, 1)"),
        ("stroke", "url(#a) Canvas icc-color(p, 1)"), ("fill", "currentcolor icc-color(p, 1)"),
        ("flood-color", "rgb(1 2 3) icc-color(q, 0)"), ("stop-color", "red icc-color(p)"),
        ("lighting-color", "red icc-color(p, 1) junk"), ("flood-color", "color-mix(in srgb, red, blue) icc-color(p, 1)"),
        ("text-shadow", "1px 2px 0 red, Canvas 0 0 1e3px"), ("text-shadow", "calc(1px + 2px) 0 rgb(0 0 0 / 50%)"),
        ("text-shadow", "red 1px"), ("text-shadow", "1px 2px 3px 4px"), ("text-shadow", "none, 1px 2px"),
        ("mask-border-width", "1.50px 0 +2"), ("mask-border-outset", "1e1 1E2px"), ("mask-border-slice", "1e3 1e2% fill"),
        ("font-palette", "palette-mix(in lch decreasing hue, light 30%, 70% dark)"), ("font-palette", "palette-mix(--a, --b, --c 10%)"),
        ("font-palette", "palette-mix(light 50%, dark 50%)"), ("font-palette", "palette-mix(light 100%)"),
        ("font-palette", "palette-mix(in srgb longer hue, light, dark)"), ("font-palette", "palette-mix(in xyz, light, dark)"),
        ("font-palette", "palette-mix(light 101%, dark)"), ("font-palette", "palette-mix(light, dark,)"), ("font-palette", "--Brand"),
        ("transform", "\\72 otate(1deg) \\73 cale(2)"), ("rotate", "\\31 0deg"), ("translate", "1px\\ 2px"),
        ("font-style", "left"), ("font-style", "RIGHT"), ("font", "left 12px serif"), ("font-size", "LARGE"),
        ("font-style", "OBLIQUE 10DEG"), ("font-style", "oblique calc(5deg*2)"), ("line-height", "NORMAL"),
        ("text-indent", "HANGING 1E1PX"), ("text-overflow", "Ellipsis"), ("white-space-trim", "Discard-Before"),
        ("text-underline-position", "UNDER Left"), ("font-width", "Condensed"), ("font-weight", "Bolder"),
        ("background-color", "Highlight"), ("background-color", "canvasTEXT"), ("width", "if(else: 1px)"),
        ("opacity", "if(x)"), ("margin", "IF(else: 1px)"), ("transition-property", "opacity, width"),
        ("background-image", "url(a.png), none"), ("box-shadow", "1px 1px red, 2px 2px blue"), ("--paint", ""),
    ):
        value_lines.append(request("value", prop, value))
        typed_lines.append(request("typed", prop, value))
    for prop in ("--x", "--custom", "--a-b"):
        for value in generic:
            value_lines.append(request("value", prop, value))

    # Generated grammar cases.
    selectors = [
        "a", "*", "a b", "a > b", "a + b", "a ~ b", "a, b", ".c", "#i", "[x]", "[x=y]", "[x~=y i]",
        "[x|=y s]", "[x^='y']", "[x$=\"y\"]", "[x*=y]", "a:hover", "a::before", "a:not(.b, #c)",
        ":is(a, b) c", ":where(a)", ":has(> b)", "li:nth-child(2n+1)", "li:nth-child(odd of .x)",
        ":nth-last-of-type(-n + 3)", "a:first-child:last-child", ":root", ":lang(en)", ":dir(rtl)",
        "&", "& > a", "a &", "ns|a", "*|*", "|a", "::slotted(a)", ":host", ":host(.x)",
        ":host-context(.y)", "::part(foo)", "a::after:hover", ":focus-visible", ":is()", "a,", ">a",
        "a >> b", "a:unknown", "::-webkit-scrollbar", ":-webkit-autofill", "A.B#C", "\\31 23",
        ".\\@x", "a\\:b", "a:nth-child( 2n + 1 )", ":nth-child(+5)", ":nth-child(-n+0)",
        "input:checked + label", ":not(:not(a))", "a::first-line", "a:first-letter",
        "::-webkit-scrollbar-button", "::-webkit-scrollbar-corner:hover", "::-webkit-resizer", "::interest-button",
        "::view-transition", "::-webkit-scrollbar-track-piece", "::-webkit-resizer::marker",
    ]
    for s in selectors:
        selector_lines.append(request("selector", s))
    medias = [
        "screen", "print", "all", "not screen", "only screen", "screen and (min-width: 500px)",
        "(width >= 600px)", "(400px <= width <= 1200px)", "(orientation: landscape)",
        "(prefers-color-scheme: dark)", "(hover: hover)", "(pointer: fine)", "(min-resolution: 2dppx)",
        "(color)", "(monochrome)", "(aspect-ratio: 16/9)", "(min-aspect-ratio: 1 / 1)",
        "screen, print", "(min-width: 30em) and (max-width: 50em)", "not (color)", "(unknown: 1)",
        "screen and", "(min-width: calc(100px + 2em))", "((width > 0px) or (height > 0px))",
        "(width: 1024px)", "(max-width: 1023.5px)", "garbage", "", "(min-width: 0)", "speech",
        "(forced-colors: none)", "(prefers-reduced-motion: reduce)", "(dynamic-range: high)",
        "(update: fast)", "(grid)", "(scan: progressive)", "(display-mode: browser)",
    ]
    for m in medias:
        for w, h in (("1024", "768"), ("320", "640")):
            media_lines.append(request("media", m, w, h))
    supports = [
        "(display: grid)", "(display: nonsense)", "not (display: grid)", "(a: b) or (display: flex)",
        "(display: grid) and (color: red)", "selector(a > b)", "selector(:has(a))", "font-tech(color-COLRv1)",
        "font-format(woff2)", "(--x: 1)", "display: grid", "(color: red !important)", "func(x)",
        "((display: grid))", "(display:grid) and (not (color: x))", "layer(base) (display: grid)",
        "supports(display: grid)", "(width: calc(1px + 2%))", "(transform: rotate(10deg))",
    ]
    # Declarations in conditions are supported when the property's grammar
    # accepts the value.
    for prop, value in (
        ("grid", "1"), ("grid", "none"), ("grid", "auto-flow / 1fr"), ("margin", "red"), ("color", "1px"),
        ("opacity", "red"), ("opacity", "50%"), ("transform", "red"), ("transform", "scale(2)"), ("font", "1"),
        ("font", "12px serif"), ("width", "red"), ("animation", "1 2 3 4 5 6"), ("flex", "a b c"), ("flex", "1"),
        ("border", "1 2 3 4"), ("border", "1px solid"), ("font-size", "red"), ("text-shadow", "red"),
        ("text-shadow", "1px 1px red"), ("filter", "red"), ("filter", "blur(2px)"), ("fill", "red icc-color(p, 1)"),
        ("font-palette", "palette-mix(light, dark)"), ("content", "'x'"), ("--x", "anything"),
    ):
        supports.append("(%s: %s)" % (prop, value))
        supports.append("%s: %s" % (prop, value))
    supports += ["url(a.png)", "url( 'a.png')", "\\73 elector(a)", "f\\(x)", "not url(x)"]
    for s in supports:
        supports_lines.append(request("supports", s))
    numerics = [
        "1px", "2em", "50%", "3", "-0.5", "1e2px", "10deg", "1turn", "100ms", "2s", "1hz", "2dppx",
        "96dpi", "1fr", "calc(1px + 2px)", "calc(1px + 2em)", "calc(2 * 3px)", "calc(1px / 2)",
        "calc(100% - 10px)", "min(1px, 2px)", "max(1px, 2em, 3%)", "clamp(1px, 2em, 3px)",
        "calc(1px * 2px)", "calc(1 / 2px)", "1in", "1cm", "1mm", "1q", "1pt", "1pc", "1vw", "1rad",
        "1grad", "1x", "calc(-1 * (2px + 3%))", "calc(infinity * 1px)", "calc(NaN * 1px)", "auto",
        "sin(30deg)", "round(10px, 3px)", "abs(-2px)", "calc(1px + 1deg)", "1Px", "+.5e-1PX",
        "1e200px", "1e25", "calc(1e30px + 1px)", "calc(1px /**/+ 2px)", "calc(1px+/**/ 2px)", "0.3px", "1.0000001px",
    ]
    units = ["", "px", "cm", "in", "deg", "rad", "s", "ms", "number", "percent", "em", "dppx", "khz"]
    ops = [("", ""), ("add", "3px"), ("sub", "1em"), ("mul", "2"), ("div", "4"), ("mul", "2px"),
           ("min", "1in"), ("max", "50%"), ("add", "1s")]
    for n in numerics:
        for u in units:
            numeric_lines.append(request("numeric", n, u))
        for op, other in ops:
            numeric_lines.append(request("numeric", n, "", op, other))
    colors = [
        "red", "transparent", "currentcolor", "#abc", "#abcd", "#aabbcc", "#aabbccdd", "rgb(1 2 3)",
        "rgba(1, 2, 3, 0.5)", "rgb(10% 20% 30% / 40%)", "hsl(120 50% 50%)", "hsla(120deg, 50%, 50%, .5)",
        "hwb(30 10% 20%)", "lab(50% 20 -30)", "lch(50% 30 200)", "oklab(0.5 0.1 -0.1)",
        "oklch(0.7 0.1 200 / 0.3)", "color(srgb 1 0 0)", "color(display-p3 0.1 0.2 0.3)",
        "color(xyz-d65 0.2 0.3 0.4)", "color(rec2020 1 1 1)", "color(a98-rgb 0 1 0)",
        "color(prophoto-rgb 0.5 0.5 0.5)", "color(srgb-linear 0.2 0.2 0.2)", "color(xyz-d50 1 0 0)",
        "rgb(none 0 0)", "hsl(none 0% 0%)", "Canvas", "ButtonText", "rgb(300 -1 0)", "lab(150% 0 0)",
        "color-mix(in srgb, red, blue)", "rgb(from red r g b)", "light-dark(red, blue)", "rgb(1 2)",
        "#ggg", "rgb(1, 2 3)", "oklch(1 0.4 30deg)", "hsl(0.5turn 10% 10%)",
    ]
    spaces = ["", "srgb", "srgb-linear", "display-p3", "a98-rgb", "prophoto-rgb", "rec2020", "xyz",
              "xyz-d50", "xyz-d65", "lab", "lch", "oklab", "oklch", "hsl", "hwb", "rgb"]
    for c in colors:
        for s in spaces:
            color_lines.append(request("color", c, s))
    unparsed = ["var(--x)", "a var(--x) b", "var(--x, 1px)", "var(--x, var(--y, 2))", "calc(var(--a) + 1px)",
                "var(--x,)", "var( --x )", "var(x)", "var(--x) var(--y)", "", "1px 2px", "env(foo)"]
    for u in unparsed:
        unparsed_lines.append(request("unparsed", u))
    sheet_lines.extend(request("sheet", s) for s in generated_sheets())

    counts["sheet"] = write("sheet", sheet_lines)
    counts["rule"] = write("rule", rule_lines)
    counts["decl"] = write("decl", decl_lines)
    counts["value"] = write("value", value_lines)
    counts["selector"] = write("selector", selector_lines)
    counts["media"] = write("media", media_lines)
    counts["supports"] = write("supports", supports_lines)
    counts["numeric"] = write("numeric", numeric_lines)
    counts["color"] = write("color", color_lines)
    counts["typed"] = write("typed", typed_lines)
    counts["unparsed"] = write("unparsed", unparsed_lines)
    counts["cascade"] = write("cascade", cascade_cases())
    counts["matrix"] = write("matrix", matrix_cases(lits))
    counts["counter"] = write("counter", counter_cases())
    counts["content"] = write("content", content_cases(lits))
    counts["descriptors"] = write("descriptors", descriptor_cases(lits, pairs))
    counts["container"] = write("container", container_cases(lits))
    mutate_lines, style_lines = mutation_cases(pairs, lits)
    counts["mutate"] = write("mutate", mutate_lines)
    counts["style"] = write("style", style_lines)
    print(json.dumps(counts, indent=1))
    print("total", sum(counts.values()))


MUTATE_SHEETS = [
    "",
    "a{color:red;margin:1px}b{top:0}",
    "@media screen{a{top:0}b{left:1px}}c{color:blue}",
    "@media screen and (min-width:100px), print{a{top:0}}",
    "@supports (display:grid){a{color:red}}@supports not (x:y){b{top:0}}",
    "@layer x{a{color:red}@layer y{b{top:0}}}@layer p, q;",
    "@import url(a.css) screen;@namespace svg url(x);a{color:red}",
    "@keyframes k{from{top:0}50%{top:2px}to{top:1px}}",
    "@page :first{margin:1in;@top-left{content:'a'}}",
    "@font-face{font-family:x;src:url(a);font-weight:100 400}",
    "a{color:red;&:hover{color:blue}b{top:0}}",
    "a{margin:1px 2px;border:1px solid red;font:12px serif;--x:1}",
    "@media print{@supports (top:0){a{top:0;color:red}}}",
]
MUTATE_PATHS = ["0", "0", "1", "2", "0.0", "0.1", "1.0", "0.0.0", "", "9"]
MUTATE_PROPS = ["color", "margin", "margin-top", "border", "border-top-color", "background",
                "font", "font-size", "--x", "--y", "top", "width", "Color", "MARGIN", "x", "",
                "src", "font-family", "font-weight", "content", "animation-name", "inset"]
MUTATE_PRIORITIES = ["", "", "", "important", "IMPORTANT", "!important", "x", " important"]


def mutation_cases(pairs, lits):
    import random
    rng = random.Random(7)
    small = [l for l in lits if 0 < len(l) <= 200]
    rules = [l for l in small if b"{" in l] + [x.encode() for x in (
        "a{}", "b{top:1px}", "@media print{x{top:0}}", "@supports (top:0){y{left:0}}", "@layer z;",
        "@import url(b.css);", "@namespace url(y);", "@keyframes q{to{top:0}}", "@font-face{src:url(x)}",
        "@page{margin:0}", "@top-left{content:'x'}", "50%{top:0}", "top:0;left:1px", "color:red",
        "&:focus{color:red}", "a{", "a{}b{}", "", "@layer y{a{top:0}}")]
    decls = [l for l in small if b":" in l and b"{" not in l]
    medias = [l for l in small if len(l) <= 80] + [x.encode() for x in (
        "screen", "print", "all", "not all", "(min-width:100px)", "SCREEN AND (COLOR)", "", "a,b",
        "speech", "screen and", "(max-width:5px), print")]
    selectors = [l for l in small if len(l) <= 80 and b"{" not in l]
    values = [(n, v) for n, v in pairs if len(v) <= 120]
    keys = ["from", "to", "50%", "10%, 20%", "x", "", "0%", "TO"]

    def pick(seq):
        return rng.choice(seq)

    def text(b):
        return b.decode("utf-8", "surrogateescape") if isinstance(b, bytes) else b

    def decl_step(prefix):
        r = rng.random()
        if r < 0.45:
            if rng.random() < 0.6:
                n, v = pick(values)
            else:
                n, v = pick(MUTATE_PROPS), pick(["1px", "red", "", "inherit", "1px solid", "var(--x)", "bold 12px a"])
            return prefix + ["set", n, text(v), pick(MUTATE_PRIORITIES)]
        if r < 0.65:
            return prefix + ["rm", pick(MUTATE_PROPS) if rng.random() < 0.7 else pick(values)[0]]
        if r < 0.85:
            return prefix + ["get", pick(MUTATE_PROPS) if rng.random() < 0.7 else pick(values)[0]]
        return prefix + ["css", text(pick(decls))]

    mutate_lines = []
    for n in range(3000):
        constructed = "1" if rng.random() < 0.25 else "0"
        initial = pick(MUTATE_SHEETS)
        steps = []
        for _ in range(rng.randint(1, 6)):
            r = rng.random()
            path = pick(MUTATE_PATHS)
            if r < 0.35:
                step = decl_step([])
                steps.append([step[0], path] + step[1:])
            elif r < 0.55:
                parent = rng.choice(["", "", "0", "1", "0.0"])
                steps.append(["ins", parent, str(rng.randint(0, 3)), text(pick(rules))])
            elif r < 0.65:
                parent = rng.choice(["", "", "0", "1"])
                steps.append(["del", parent, str(rng.randint(0, 3))])
            elif r < 0.72:
                steps.append(["sel", path, text(pick(selectors))])
            elif r < 0.79:
                steps.append(["cond", path, text(pick(medias)) if rng.random() < 0.7 else pick(["(top:0)", "not (x:y)", "selector(a)", "((a))"])])
            elif r < 0.88:
                steps.append([pick(["mapp", "mdel"]), path, text(pick(medias))])
            elif r < 0.93:
                steps.append(["key", path, pick(keys)])
            else:
                steps.append(["replace", pick(MUTATE_SHEETS)])
        mutate_lines.append(request("mutate", constructed, initial, "") + join_escape(steps))
    style_lines = []
    for n in range(2000):
        initial = text(pick(decls)) if rng.random() < 0.7 else ""
        steps = [decl_step([]) for _ in range(rng.randint(1, 6))]
        style_lines.append(request("style", initial, "") + join_escape(steps))
    return mutate_lines, style_lines


def join_escape(steps):
    """The script field: steps joined by 0x1e, their arguments by 0x1f."""
    script = "\x1e".join("\x1f".join(step) for step in steps)
    return escape(script.encode("utf-8", "surrogateescape"))


def container_cases(lits):
    """Container query preludes against a few container sizes."""
    import random
    rng = random.Random(13)
    features = ["(width > 100px)", "(min-width: 300px)", "(max-width: 50em)", "(height < 50px)",
                "(inline-size > 10em)", "(block-size <= 20rem)", "(orientation: landscape)",
                "(aspect-ratio > 1/2)", "(100px < width < 500px)", "(width)", "(height)", "(foo: bar)",
                "(width > 1px", "style(--x: 1)", "scroll-state(stuck: top)", "(min-inline-size: 0)",
                "(width >= calc(10px + 2em))", "(WIDTH > 100PX)", "(width: 100px)", "(min-aspect-ratio: 16/9)",
                "(max-block-size: 1vh)", "(width > 1e3px)", "(width > 0)", "(height > 1cqw)",
                "unknown(x)", "(width = 200px)", "(400px > width)"]
    names = ["", "", "card ", "sidebar ", "none ", "not ", "and ", "--x ", "a b ", "CARD "]
    sizes = [("200", "100"), ("400", "800"), ("0", "0"), ("1000", "50")]
    out = []
    for _ in range(1200):
        arms = []
        for _ in range(rng.randint(1, 3)):
            k = rng.randint(1, 3)
            parts = [rng.choice(features) for _ in range(k)]
            joiner = rng.choice([" and ", " or ", " and not ", " "])
            cond = joiner.join(parts)
            if rng.random() < 0.2:
                cond = "not " + cond
            if rng.random() < 0.15:
                cond = "(" + cond + ")"
            arms.append(rng.choice(names) + cond)
        w, h = rng.choice(sizes)
        out.append(request("container", ", ".join(arms), w, h))
    for n in names:
        out.append(request("container", n.strip(), "10", "10"))
    for lit in lits:
        if 0 < len(lit) <= 120 and b"{" not in lit and b"(" in lit:
            out.append(request("container", lit, "300", "200"))
    return out


def descriptor_cases(lits, pairs):
    """Declaration blocks in the font-face, page, margin and keyframe contexts."""
    import random
    rng = random.Random(19)
    contexts = ["font-face", "page", "margin", "keyframe"]
    face = ["font-family: x", "font-family: 'A B', serif", "font-family: serif", "src: url(a.woff2) format('woff2')",
            "src: local(Foo), url(b) tech(variations)", "src: url(a) format(woff2, opentype)", "src: bad()",
            "font-weight: 100 900", "font-weight: bold", "font-weight: 1000 1", "font-stretch: 50% 200%",
            "font-width: condensed", "font-style: oblique 10deg 20deg", "font-style: italic",
            "unicode-range: U+0-7F, U+4??", "unicode-range: u+110000", "font-display: swap",
            "font-display: x", "ascent-override: 90%", "descent-override: normal", "line-gap-override: -1%",
            "size-adjust: 120%", "font-feature-settings: 'liga' 0", "font-variation-settings: 'wght' 400",
            "color: red", "--x: 1", "font-weight: inherit", "src: url(a) !important"]
    page = ["size: a4 landscape", "size: 10cm 20cm", "size: auto", "size: -1px", "marks: crop cross",
            "bleed: 3pt", "page-orientation: rotate-left", "margin: 1in 2cm", "margin-top: auto",
            "padding: 0", "padding: -1px", "content: 'x'", "content: counter(page)", "background-color: Canvas",
            "color: red", "width: 10px", "top: 0", "--x: 1", "border: 1px solid", "font: 12px serif",
            "page-margin-safety: clamp", "margin: var(--x)", "margin: inherit"]
    out = []
    for lit in lits:
        if 0 < len(lit) <= 200 and b":" in lit and b"{" not in lit:
            for c in contexts:
                out.append(request("descriptors", c, lit))
    for c in contexts:
        pool = face if c == "font-face" else page
        for _ in range(250):
            k = rng.randint(1, 5)
            decls = [rng.choice(pool) if rng.random() < 0.7 else "%s: %s" % (lambda p: (p[0], p[1].decode("utf-8", "surrogateescape")))(rng.choice(pairs)) for _ in range(k)]
            out.append(request("descriptors", c, "; ".join(decls)))
    extra = ["font-named-instance: 'Bold'", "font-named-instance: auto", "font-named-instance: Bold",
             "font-language-override: 'TRK'", "font-language-override: normal", "src: url(a) format('a, b')",
             "src: url(a) format(WOFF)", "src: url(a) format(x)", "src: url(a) format(woff) tech(variations)",
             "text-decoration: underline Canvas", "text-decoration: CanvasText overline", "F\\49LL: red",
             "transform: \\73 cale(2)", "lighting-color: Canvas", "stop-color: red icc-color(P, 1)",
             "animation-composition: add", "transition: top 1s", "font: menu", "mask: none",
             "margin: 1px; margin-top: 2px !important", "all: initial; fill: red"]
    for c in contexts:
        for e in extra:
            out.append(request("descriptors", c, e))
    for e in ["text-decoration: underline Canvas", "text-decoration: CanvasText overline red"]:
        out.append(request("decl", e))
    return out


def content_cases(lits):
    """content values: keywords, strings, attr(), counter() and counters()."""
    import random
    rng = random.Random(17)
    items = ['"a"', "''", '"x\\"y"', "'\\41'", "attr(title)", "attr(data-x, \"f\")", "attr(x,)", "attr()",
             "attr(x y)", "ATTR(x)", "counter(x)", "counter(x, upper-roman)", "counter(none)", "counter(x,)",
             "counter(x, 1)", "counters(y, \".\")", "counters(y, '.', lower-alpha)", "counters(y)",
             "counters(y, a)", "COUNTER(X)", "url(a)", "open-quote", "none", "normal", "inherit", "1",
             "attr(x) /**/", "counter( x , decimal )", "counter(x", '"unclosed', "counter(\\61)"]
    out = []
    for it in items:
        out.append(request("content", it))
    for _ in range(800):
        out.append(request("content", " ".join(rng.choice(items) for _ in range(rng.randint(1, 4)))))
    for lit in lits:
        if 0 < len(lit) <= 120 and b"{" not in lit and (b'"' in lit or b"counter" in lit or b"attr" in lit):
            out.append(request("content", lit))
    return out


def counter_cases():
    """Predefined counter styles over a value range, and counter lists."""
    styles = ["disc", "circle", "square", "decimal", "decimal-leading-zero", "lower-roman", "upper-roman",
              "lower-alpha", "upper-alpha", "lower-greek", "disclosure-open", "disclosure-closed", "none",
              "lower-latin", "upper-latin", "DECIMAL", "Lower-Roman", "foo", ""]
    values = ["0", "1", "2", "9", "10", "26", "27", "52", "702", "703", "3999", "4000", "4999", "5000",
              "-1", "-26", "24", "25", "48", "123456789", "9223372036854775807", "-9223372036854775807"]
    lists = ["", "none", "a", "a 1", "a -2 b", "a 1.5", "a 1e2", "reversed(a)", "reversed(a) 3",
             "reversed( a )", "reversed(a b)", "a b c 4", "inherit", "a inherit", "A DEFAULT", "a 99999999999",
             "a -99999999999", "1 a", "a, b", "a /**/ 2", "list-item", "a +3", "reversed()", "a b 2 c"]
    out = []
    for st in styles:
        for v in values:
            out.append(request("counter", st, v, "", "0"))
    for li in lists:
        for d in ("0", "1", "-1"):
            out.append(request("counter", "decimal", "1", li, d))
    return out


def matrix_cases(lits):
    """DOMMatrix strings: transform functions alone, in pairs, and test literals."""
    import random
    rng = random.Random(11)
    functions = [
        "translate(10px)", "translate(10px, 20px)", "translate(1e3px,-0.5px)", "translateX(5px)",
        "translateY(-3px)", "translateZ(2px)", "translate3d(1px, 2px, 3px)", "scale(2)", "scale(2, 0.5)",
        "scaleX(-1)", "scaleY(3)", "scaleZ(2)", "scale3d(1, 2, 3)", "rotate(45deg)", "rotate(1rad)",
        "rotate(0.25turn)", "rotate(100grad)", "rotate(-90deg)", "rotateX(30deg)", "rotateY(60deg)",
        "rotateZ(15deg)", "rotate3d(1, 1, 0, 45deg)", "rotate3d(0, 0, 0, 10deg)", "skew(10deg)",
        "skew(10deg, 20deg)", "skewX(30deg)", "skewY(-30deg)", "matrix(1, 2, 3, 4, 5, 6)",
        "matrix(2,0,0,2,0,0)", "matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,5,6,7,1)",
        "matrix3d(2,0,0,0,0,2,0,0,0,0,2,0,0,0,0,1)", "perspective(100px)", "perspective(none)",
        "perspective(0)", "rotate(calc(1turn / 8))", "translate(calc(1px + 2px))", "scale(calc(2 * 3))",
        "rotate(0)", "translate(0)", "translate(1em)", "translate(10%)", "rotate(45)", "scale(50%)",
        "translate(1px 2px)", "ROTATE(45DEG)", "translate(  1px  ,  2px  )", "scale(0)", "scale(1e308)",
        "translate(1e308px)", "none", "", "  ", "foo(1)", "translate(1px", "rotate(45deg) /**/",
        "translate(1px),rotate(2deg)", "scale(-0)", "skew(90deg)", "rotate(1e-7deg)",
        "matrix(1,0,0,1,0.1,0.2)", "inherit", "translate(-0px, -0px)", "scale(1, 1)",
    ]
    out = []
    for f in functions:
        out.append(request("matrix", f))
    for _ in range(1500):
        k = rng.randint(2, 4)
        out.append(request("matrix", " ".join(rng.choice(functions[:48]) for _ in range(k))))
    for lit in lits:
        if 0 < len(lit) <= 120 and re.search(rb"(translate|rotate|scale|skew|matrix|perspective)", lit):
            out.append(request("matrix", lit))
    return out


def generated_sheets():
    bodies = [
        "a{color:red}", "a { color: red !important; }", "a{}", "a{color:red;;;}",
        "@media screen { a { b: c } }", "@media (min-width: 10px) and (max-width: 20px) { a { top: 0 } }",
        "@supports (display: grid) { a { display: grid } }", "@supports not (x: y) { a {} }",
        "@layer a, b;", "@layer { a { color: red } }", "@layer x.y { a { color: red } }",
        "@import url(a.css);", "@import 'a.css' screen;", "@import url(a.css) layer(x) supports(display: grid) print;",
        "@namespace svg url(http://www.w3.org/2000/svg);", "@namespace 'x';",
        "@font-face { font-family: X; src: url(x.woff2) format('woff2'); font-weight: 100 900; }",
        "@font-face { font-family: \"A B\"; unicode-range: U+0-7F, U+4??; font-display: swap }",
        "@keyframes k { from { opacity: 0 } 50% { opacity: .5 } to { opacity: 1 } }",
        "@keyframes \"q\" { 0%, 100% { top: 0 } }", "@-webkit-keyframes k { }",
        "@container (min-width: 400px) { a { color: red } }", "@container card (width > 1px) { a {} }",
        "@property --x { syntax: '<length>'; inherits: false; initial-value: 0px }",
        "@property --y { syntax: '*'; inherits: true }", "@property x { syntax: '*' }",
        "@counter-style thumbs { system: cyclic; symbols: '👍'; suffix: ' ' }",
        "@page { margin: 1in }", "@page :first { margin-top: 2in; @top-left { content: 'x' } }",
        "@page wide:left { size: a4 landscape }",
        "@scope (.card) to (.content) { img { border: 1px solid } }", "@scope { :scope { color: red } }",
        "@starting-style { a { opacity: 0 } }", "@font-palette-values --p { font-family: X; base-palette: 1 }",
        "@font-feature-values Font One { @styleset { nice-style: 12; } }",
        "a { color: red; & b { color: blue } }", "a { &:hover { x: y } }", "a { b & { color: red } }",
        "a { @media screen { color: red } }", "a { color: red; b { top: 0 } left: 1px }",
        ".x { .y & .z { top: 0 } }", "a { > b { top: 0 } }", "a, b { c, d { top: 0 } }",
        "@charset \"utf-8\"; a {}", "@unknown foo { bar }", "a { --x: { a: b } }", "a { --x:; }",
        "a { --x: 1px; width: var(--x) }", "a { margin: 1px 2px 3px }", "a { border: 1px solid red }",
        "a { font: bold 12px/1.5 serif }", "a { background: url(x) no-repeat red }",
        "a { inset: 0 auto }", "a { flex: 1 }", "a { grid-area: 1 / 2 / 3 / 4 }",
        "a { animation: spin 1s linear infinite }", "a { transition: opacity .3s }",
        "a { text-decoration: underline red }", "a { outline: 2px dashed }", "a { all: unset }",
        "a { margin: 0 !important; margin-top: 1px }", "a { padding: var(--p) }",
        "a { color: red } garbage { } b { top: 0 }", "a { color: red", "} a { color: red }",
        "<!-- a { color: red } -->", "a { color: red } /* c */ b { }", "@media { a {} }",
        "@media screen and (min-width: 100px), print { a { top: 0 } }", "@media not all and (monochrome) {}",
        "@layer a { @layer b { c { top: 0 } } }", "@supports selector(:has(a)) {}",
        "@container style(--x: 1) { a {} }", "@media (400px <= width <= 700px) { a {} }",
        "a { color: RED; COLOR: Blue }", "a { width: CALC(1PX + 2PX) }", "a { color: #ABCDEF }",
        "a { transform: rotate(45deg) translate(1px, 2px) }", "a { filter: blur(2px) }",
        "a { content: 'a\\'b' }", "a { content: \"\\\"\" }", "a{font-family:Times New Roman,serif}",
        "a { width: 1e3px; height: .5em; top: -0px; left: +1px }", "a { opacity: 50% }",
        "@import url(a.css); a {} @import url(b.css);", "@namespace x url(y); @import url(a.css);",
        # Declaration list edge cases and top-level token handling.
        "<!-- a { --x: 1 } --> <!-- b { top: 0 } -->", "a { stroke: red !important/**/; fill: red !important junk }",
        "a { --: 1; --x: {}; --y: foo(", "a { fill: var(bad); stroke: var(--s, red) }",
        "@import \"a.css\" layer; @import url( 'b.css' ) all;", "@namespace url(\"x\"); @namespace q \"y\";",
        "@import foo;", "@namespace svg foo;", "a { --n: 1e3px 1E2 1e-6 0.000001 1e308 -0.0 1e21 1.5e22 }",
        "a { content: 'Page ' counter(page) }", "@page { @top-left { content: 'x' } }",
        # Keyframes names, page and keyframe colors, system colors, if(),
        # pseudo-elements and @font-face ranges.
        "@keyframes none{from{opacity:0}} @keyframes \"none\"{} @keyframes \"\"{} @keyframes a b{} @KEYFRAMES \\61 x{}",
        "@keyframes default{} @keyframes \"x y\"{} @keyframes 'initial'{to{top:0}} @keyframes 1x{}",
        "@keyframes k{from{color:green;background-color:Red;width:1e3px;margin:1px 2px}}",
        "@page{color:green;background-color:#FFF;@top-left{color:Highlight;background-color:rgb(1 2 3/50%)}}",
        "a{background-color:Highlight} b{background-color:canvasTEXT;color:Canvas}",
        "a{width:if(style(--m: x): 1px; else: 2px);margin:if(else: 1px);font:IF(else: 1px serif)}",
        "::-webkit-scrollbar-button{top:0} ::-webkit-resizer:hover{top:0} ::interest-button{top:0} ::view-transition{top:0}",
        "@font-face{font-stretch:75% 125%;font-weight:calc(300 + 100) 900;font-style:oblique calc(5deg*2) 1e1deg}",
        "@font-face{font-weight:BOLD;font-width:Expanded;font-style:OBLIQUE 91deg} @font-face{font-weight:bolder;font-width:auto}",
        "@font-face{src:url(a) tech( VARIATIONS , color-colrv1 ), url(b) format(woff2) tech(color-svg)}",
        "a{font-size:LARGE;font-style:OBLIQUE 10DEG;line-height:NORMAL;text-indent:HANGING 1E1PX;text-overflow:Ellipsis}",
    ]
    return bodies


def cascade_cases():
    # cascade requests: sheet text, element path ("tag#id.class.class > ..."), longhands, width, height.
    # Custom properties are exercised through var() only: the original exposes no
    # public read of a computed custom property by name.
    sheets = [
        ":root { --gap: 4px; color: black; font-size: 16px } "
        "div { margin: var(--gap); color: blue } .x { color: red !important } #i { color: green } "
        "@layer base { p { color: purple; padding: 1px } } p { padding: 2px } "
        "@media (min-width: 800px) { p { margin-top: 10px } } "
        "span { width: calc(var(--gap) * 2); line-height: 1.5; font-size: 2em }",
        "@layer a, b; @layer b { div { color: red; opacity: .5 } } @layer a { div { color: blue !important; opacity: 1 } } "
        "div { color: green } .x { opacity: inherit } p { color: inherit; opacity: unset; display: initial }",
        "html { --c: red; --w: 10px } div { color: var(--c); width: var(--w, 5px); height: var(--missing, 7px) } "
        ".x { --c: blue } p { color: var(--nope); margin-left: var(--nope) } span { margin: 1px 2px var(--w) }",
        "div { & > p { color: red } &.x { color: blue } } .x { p & { color: green } } div p span { opacity: 0.25 }",
        ":is(div, p).x { color: red } :not(.x) > p { color: blue } div:where(.x) { color: green } #i.x { color: purple }",
        "@media (max-width: 500px) { div { display: none } } @media (min-width: 501px) and (orientation: landscape) { div { display: flex } } "
        "@supports (display: grid) { p { display: grid } } @supports not (display: grid) { p { display: block } }",
        "div { padding: 1px 2px 3px 4px; border: 2px solid red; font: italic bold 12px/2 serif } "
        "p { padding-left: 9px; border-top: none; font-size: larger } span { all: unset; color: red }",
        "* { color: gray } div { color: red !important } div { color: blue !important } .x { color: green } "
        "html { font-size: 20px; line-height: 3 } p { font-size: 1.5em; line-height: 1.2em }",
    ]
    props = "color,margin-top,margin-left,padding-left,padding-top,width,height,line-height,font-size,display,opacity,border-top-width,border-top-color,font-style,font-weight"
    paths = ["html", "html > div", "html > div.x", "html > div#i.x", "html > div > p", "html > div.x > p > span",
             "html > p.x", "html > span#i", "html > div > p.x", "html.x > div#i > p > span.x"]
    lines = []
    for sheet in sheets:
        for p in paths:
            for w in ("1024", "320"):
                lines.append(request("cascade", sheet, p, props, w, "768"))
    # Element trees: inheritance, wide keywords, layers, custom property chains
    # and shorthands resolved down a path, read as computed longhands. The
    # color expressions have their own cases below.
    tree_sheets = [
        "html { color: red; font-size: 10px; line-height: 2; letter-spacing: 1px; visibility: hidden; text-align: right } "
        "div { color: inherit; font-size: inherit; visibility: visible } p { letter-spacing: normal; text-align: inherit } "
        "span { color: unset; font-size: initial; line-height: unset; text-align: unset }",
        "html { font-size: 20px } div { font-size: 1.5em; margin-left: 2em; padding-top: 1rem } "
        "p { font-size: 50%; margin-left: 10%; width: calc(100% - 2em) } span { font-size: smaller; line-height: 1.5em }",
        "@layer base, theme; @layer theme { div { color: blue } p { color: green } } @layer base { div { color: red !important } p { color: navy } } "
        "span { color: gray } .x { color: orange } #i { color: inherit }",
        "html { --a: 1px; --b: var(--a); --c: var(--b) var(--b) } div { --a: 3px; margin-left: var(--b); padding-left: var(--c, 9px) } "
        "p { --b: 5px; margin-left: var(--b); width: calc(var(--a) * 10) } span { --x: var(--y); --y: var(--x); width: var(--x, 4px) }",
        "html { --size: 12px } div { font-size: var(--size); line-height: var(--lh, 1.25) } "
        "p { --size: 2em; font-size: var(--size) } span { --lh: normal; line-height: var(--lh); font-size: var(--size, 3px) }",
        "div { margin: 1px 2px; padding: 3px; border: 4px dashed green; inset: 5px auto } "
        "p { margin: inherit; padding: 0 0 0 7px; border-left: thin solid } span { border-width: medium thick; border-color: currentcolor; color: navy }",
        "div { font: italic small-caps 700 14px/20px serif } p { font: 12px sans-serif; font-weight: bolder } "
        "span { font-weight: lighter; font-style: oblique } .x { font: inherit }",
        "div { margin-inline-start: 4px; padding-block: 2px 6px; inset-inline-end: 1px } p { margin-inline: 3px 9px } "
        "span { padding-inline-start: 8px; margin-block-end: 2px }",
        "div { display: flex; flex: 2 1 10px; gap: 4px 8px; opacity: .5 } p { display: grid; opacity: 200% } "
        "span { display: inline-block; visibility: collapse; opacity: -1 }",
        "@media (width >= 600px) { div { color: red } } @media (width < 600px) { div { color: blue } } "
        "@media (orientation: portrait) { p { color: green } } @media (min-aspect-ratio: 1/1) { p { color: purple } } "
        "@supports (color: rgb(0 0 0 / 50%)) { span { color: rgb(0 0 0 / 50%) } }",
        "div.x { color: red } div#i { color: blue } .x.x { color: green } html .x { color: purple } "
        "div > p.x { color: orange } :where(#i) { color: teal } :is(#i, .q) { color: maroon }",
        "div { color: red !important } div { color: blue } @layer l { div { color: green !important } } "
        "p { color: hsl(120 50% 50%); border-top-color: currentcolor } span { color: rgb(10 20 30 / 40%) }",
        "div { width: max(10px, 5%); height: clamp(1px, 50vh, 300px); margin-left: min(2vw, 30px) } "
        "p { width: calc(1px + 2em + 3%); line-height: calc(1.5 * 2) } span { font-size: clamp(8px, 2vw, 40px); margin-top: 1vmin }",
        "div { all: initial; color: red } p { all: inherit } span { all: unset; display: block } .x { all: unset; font-size: 30px }",
    ]
    tree_props = ("color,font-size,line-height,letter-spacing,visibility,text-align,margin-left,margin-right,margin-top,"
                  "margin-bottom,padding-left,padding-top,width,height,font-style,font-weight,font-family,display,"
                  "opacity,border-left-width,border-left-style,border-top-color,top,right,flex-grow,flex-basis,row-gap,column-gap")
    tree_paths = ["html", "html > div", "html > div.x", "html > div#i.x > p", "html > div > p > span",
                  "html.x > div#i > p.x > span.x", "html > p > span", "html > div.x > div > p"]
    for sheet in tree_sheets:
        for p in tree_paths:
            for w in ("1024", "480"):
                lines.append(request("cascade", sheet, p, tree_props, w, "768"))
    # revert and revert-layer: the oracle rolls the cascade back with the
    # original's Rollback, so a lower layer decides, and revert in the author
    # origin leaves the property unset (inherited or initial).
    revert_sheets = [
        "html{color:blue;margin-top:3px} p{color:red;margin-top:1px} .x{color:revert;margin-top:revert}",
        "@layer a{p{color:red;margin-top:1px}} @layer b{p{color:revert-layer;margin-top:revert-layer}}",
        "html{color:blue} @layer a{p{color:red}} @layer b{p{color:revert-layer}} p{color:revert-layer}",
        "@layer a, b; @layer b{p{color:green}} @layer a{p{color:red}} p{color:REVERT-LAYER}",
        "@layer a{p{margin:1px 2px}} p{margin:revert-layer} .x{margin-left:revert-layer}",
        "@layer a{p{color:red !important;opacity:.5}} p{color:revert-layer !important;opacity:revert-layer}",
        "@layer a{p{color:red}} @layer b{p{color:green !important}} p{color:revert-layer !important}",
        "@layer a{p{--k:revert-layer;color:red}} @layer b{p{color:var(--k)}}",
        "@layer a{p{color:red}} @layer b{p{--k:revert-layer}} p{color:var(--k, blue)}",
        "@layer a{@layer b{p{color:red}} p{color:revert-layer}} @layer c{p{color:revert-layer}}",
        "html{font-size:20px} @layer a{p{font-size:2em}} p{font-size:revert-layer} span{font-size:revert}",
        "@media (min-width: 600px){@layer a{p{width:10px}}} @layer b{p{width:revert-layer}} p{width:revert-layer}",
        "p{all:revert-layer} @layer a{p{color:red;width:1px}}",
        "@layer a{p{color:red}} p{all:revert-layer} .x{color:revert}",
    ]
    # Color expressions: the oracle evaluates the original's ColorProgram and
    # writes the sRGB result as written.value does.
    spaces = ["srgb", "srgb-linear", "display-p3", "a98-rgb", "prophoto-rgb", "rec2020", "xyz", "xyz-d50",
              "xyz-d65", "lab", "oklab", "lch", "oklch", "hsl", "hwb"]
    mixes = []
    for i, sp in enumerate(spaces):
        a, b = [("red", "blue"), ("#0f08", "rgb(10 20 30)"), ("hsl(120 50% 50%)", "oklch(70% 0.1 200)"),
                ("lab(50 20 -30)", "white"), ("transparent", "rgb(255 0 0 / 25%)")][i % 5]
        mixes.append("color-mix(in %s, %s, %s)" % (sp, a, b))
        mixes.append("color-mix(in %s, %s 20%%, %s)" % (sp, a, b))
        mixes.append("color-mix(in %s, %s 30%%, %s 30%%)" % (sp, a, b))
    for hue in ("shorter", "longer", "increasing", "decreasing"):
        for sp in ("hsl", "hwb", "lch", "oklch"):
            mixes.append("color-mix(in %s %s hue, red, rgb(0 0 255))" % (sp, hue))
    mixes += [
        "color-mix(in srgb, color-mix(in oklab, red, blue), lime 25%)", "color-mix(in srgb, red 0%, blue 0%)",
        "color-mix(in srgb, red 150%, blue)", "color-mix(in srgb, red, blue -10%)", "color-mix(red, blue)",
        "color-mix(in oklab, red calc(10% + 5%), blue)", "color-mix(in lch, none, red)",
        "rgb(from red r g 100)", "rgb(from #123456 calc(r * 2) g b / 50%)", "hsl(from red calc(h + 120) s l)",
        "hwb(from rgb(10 20 30) h w b / alpha)", "lab(from red l a b)", "oklab(from blue l calc(a * -1) b)",
        "lch(from green l c calc(h + 180))", "oklch(from #ff0000 calc(l * 0.5) c h)",
        "color(from red srgb r g b)", "color(from lime display-p3 r g b / 0.5)", "rgb(from red 300 -5 b)",
        "hsl(from color-mix(in srgb, red, blue) h s calc(l + 10%))", "rgb(from rgb(1 2 3 / 0.2) r g b / calc(alpha * 2))",
        "color(display-p3 1 0 0)", "lab(200 0 0)", "oklch(50% 0.5 400deg)", "hwb(30 80% 80%)",
    ]
    for m in mixes:
        sheet = "html{color:%s} p{border-top-color:%s;background-color:%s} span{outline-color:color-mix(in srgb, %s, white)}" % (m, m, m, m)
        lines.append(request("cascade", sheet, "html > p > span", "color,border-top-color,background-color,outline-color", "1024", "768"))
    revert_props = "color,margin-top,margin-left,margin-right,opacity,font-size,width"
    for sheet in revert_sheets:
        for p in ("html > p", "html > p.x", "html > div > p.x > span", "html.x > p"):
            for w in ("1024", "480"):
                lines.append(request("cascade", sheet, p, revert_props, w, "768"))
    return lines


if __name__ == "__main__":
    main()
