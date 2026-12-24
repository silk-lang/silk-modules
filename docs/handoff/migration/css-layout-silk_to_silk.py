#!/usr/bin/env python3
"""Mechanical the original Silk -> Silk pre-translator for accelerating self-hosting ports.

Performs comment- and string-aware deterministic rewrites from the original Silk (.silk)
source files to draft Silk (.silk) files, and prints a concise checklist of
remaining manual migration spots.

Usage:
  python3 tools/silk_to_silk.py path/to/File.silk -o out/file.silk
  python3 tools/silk_to_silk.py compiler/src/semantic -o /tmp/draft_semantic
  python3 tools/silk_to_silk.py --self-test
"""

from __future__ import annotations

import argparse
from dataclasses import dataclass, field
import os
from pathlib import Path
import re
import sys
from typing import Dict, List, Optional, Sequence, Set, Tuple


# ---------------------------------------------------------------------------
# Token model & comment/string-aware lexer
# ---------------------------------------------------------------------------

@dataclass
class Token:
    kind: str  # IDENT, NUMBER, STR, BYTE_STR, CHAR, LIFETIME, LINE_COMMENT, BLOCK_COMMENT, OP, NEWLINE, WS
    text: str
    line: int


MULTI_CHAR_OPS = (
    "...",
    "..=",
    "<<=",
    ">>=",
    "=>",
    "->",
    "::",
    ":=",
    "..",
    "&&",
    "||",
    "==",
    "!=",
    "<=",
    ">=",
    "<<",
    ">>",
    "|>",
    ".*",
    "+=",
    "-=",
    "*=",
    "/=",
    "%=",
    "&=",
    "|=",
    "^=",
)

NUM_TYPES = {
    "u8", "u16", "u32", "u64", "usize",
    "i8", "i16", "i32", "i64", "isize",
    "f32", "f64",
}

CAST_TARGET_MAP = {
    "U8": "u8",
    "U16": "u16",
    "U32": "u32",
    "U64": "u64",
    "Usize": "usize",
    "I8": "i8",
    "I16": "i16",
    "I32": "i32",
    "I64": "i64",
    "Isize": "isize",
    "F32": "f32",
    "F64": "f64",
}

NUM_CONST_MAP: Dict[Tuple[str, str], str] = {
    ("usize", "ZERO"): "(usize)0",
    ("usize", "ONE"): "(usize)1",
    ("usize", "MAX"): "~(usize)0",
    ("u64", "ZERO"): "(u64)0",
    ("u64", "ONE"): "(u64)1",
    ("u64", "MAX"): "~(u64)0",
    ("u32", "ZERO"): "(u32)0",
    ("u32", "ONE"): "(u32)1",
    ("u32", "MAX"): "~(u32)0",
    ("u16", "ZERO"): "(u16)0",
    ("u16", "ONE"): "(u16)1",
    ("u16", "MAX"): "(u16)0xFFFF",
    ("u8", "ZERO"): "(u8)0",
    ("u8", "ONE"): "(u8)1",
    ("u8", "MAX"): "(u8)0xFF",
    ("isize", "ZERO"): "(isize)0",
    ("isize", "ONE"): "(isize)1",
    ("i64", "ZERO"): "(i64)0",
    ("i64", "ONE"): "(i64)1",
    ("i64", "MAX"): "9223372036854775807LL",
    ("i64", "MIN"): "(-9223372036854775807LL - 1)",
    ("i32", "ZERO"): "(i32)0",
    ("i32", "ONE"): "(i32)1",
    ("i32", "MAX"): "2147483647",
    ("i32", "MIN"): "(-2147483647 - 1)",
}

BINARY_NUM_OP_MAP: Dict[str, str] = {
    "wrappingAdd": "+",
    "add": "+",
    "wrappingSubtract": "-",
    "wrappingMultiply": "*",
    "bitAnd": "&",
    "bitOr": "|",
    "bitXor": "^",
    "shiftLeft": "<<",
    "shiftRight": ">>",
}

STD_NUM_FN_MAP: Dict[Tuple[str, str], Tuple[str, int, bool]] = {
    # (type, method): (std_num_fn, arity, cast_second_arg_to_u32)
    ("u64", "rotateLeft"): ("rotl64", 2, True),
    ("u64", "rotateRight"): ("rotr64", 2, True),
    ("u32", "rotateLeft"): ("rotl32", 2, True),
    ("u32", "rotateRight"): ("rotr32", 2, True),
    ("u64", "trailingZeros"): ("ctz64", 1, False),
    ("u32", "trailingZeros"): ("ctz32", 1, False),
    ("u64", "leadingZeros"): ("clz64", 1, False),
    ("u32", "leadingZeros"): ("clz32", 1, False),
    ("u64", "countOnes"): ("popcount64", 1, False),
    ("u32", "countOnes"): ("popcount32", 1, False),
    ("f64", "toBits"): ("f64ToBits", 1, False),
    ("f64", "fromBits"): ("f64FromBits", 1, False),
    ("f32", "toBits"): ("f32ToBits", 1, False),
    ("f32", "fromBits"): ("f32FromBits", 1, False),
}

# Rule set: "css-layout" (default) applies the PORTING.md profile; "generic" keeps the
# original self-hosting output.
PROFILE = "css-layout"
CURRENT_SOURCE = ""
# Directory of the already-ported Silk modules; `import M { .. }` names that live in M_base.silk
# there are imported from M_base (the `_base` split of the module graph).
MODULE_ROOT = ""

# Exact mapping of `import silk.*` modules to Silk `std.*` imports or guidance comments.
SILK_IMPORT_MAP: Dict[str, Optional[str]] = {
    # Built-ins / auto-Copy / primitive types -> dropped cleanly
    "silk.core.option": None,
    "silk.core.result": None,
    "silk.core.ownership": None,
    "silk.core.bool": None,
    "silk.num.u8": None,
    "silk.num.u16": None,
    "silk.num.u32": None,
    "silk.num.u64": None,
    "silk.num.usize": None,
    "silk.num.i8": None,
    "silk.num.i16": None,
    "silk.num.i32": None,
    "silk.num.i64": None,
    "silk.num.isize": None,
    "silk.num.f32": None,
    "silk.num.f64": None,
    # Direct stdlib equivalents
    "silk.collections.list": "import std.collections.vec { Vec } // migrated from silk.collections.list",
    "silk.collections.bytes": "import std.collections.bytes { ByteBuf } // migrated from silk.collections.bytes",
    "silk.collections.slice": "// TODO(silk->silk): silk.collections.slice -> built-in slices (&[T] / &mut [T])",
    "silk.collections.hash": "import support { Hash }",
    "silk.mem.allocator": "import std.mem.allocator { AllocRef }\nimport std.mem.layout { AllocError }",
    "silk.mem.pointer": "// TODO(silk->silk): silk.mem.pointer -> use raw pointers or std.encoding.endian",
    "silk.core.order": "import std.mem.ops { Ordering }",
    "silk.core.effect": "// TODO(silk->silk): silk.core.effect -> built-in Effect",
    "silk.encoding.endian": "import std.encoding.endian",
    "silk.crypto.sha2": "import std.crypto.sha2",
    "silk.num.wide_int": "import std.num.wide_int",
    "silk.num.decimal": "import std.num.decimal",
    "silk.text.string": "import std.text // TODO(silk->silk): use str / std.text",
    "silk.text.unicode": "import std.text.unicode",
    "silk.text.format": "import std.fmt",
    "silk.io.writer": "import std.io.writer",
    "silk.io.writer_native": "import std.io",
    "silk.io.standard_input": "import std.io",
    "silk.io.standard_input_native": "import std.io",
    "silk.system.filesystem": "import std.fs // TODO(silk->silk): migrate filesystem API",
    "silk.system.filesystem_native": "import std.fs // TODO(silk->silk): migrate filesystem_native",
    "silk.system.filesystem_machine": "import std.fs // TODO(silk->silk): migrate filesystem_machine",
    "silk.system.file_time": "import std.fs // TODO(silk->silk): migrate file_time",
    "silk.system.mapped_file": "import std.fs // TODO(silk->silk): migrate mapped_file",
    "silk.system.host_input": "import std.env // TODO(silk->silk): migrate host_input",
    "silk.system.host_path": "import std.path",
    "silk.system.child_process": "import std.proc // TODO(silk->silk): migrate child_process",
    "silk.system.child_process_native": "import std.proc // TODO(silk->silk): migrate child_process_native",
    "silk.system.subprocess": "import std.proc // TODO(silk->silk): migrate subprocess",
    "silk.system.monotonic_clock": "import std.time",
    "silk.system.monotonic_clock_native": "import std.time",
    "silk.time.mark": "import std.time",
    "silk.time.duration": "import std.time",
    "silk.concurrency.thread": "import std.thread",
    "silk.concurrency.thread_native": "import std.thread",
    "silk.concurrency.thread_pool": "import std.runtime",
    "silk.concurrency.fiber": "import std.runtime",
    "silk.schema.toml": "import std.schema.toml",
    "silk.schema.schema": "import std.schema",
    "silk.schema.issue": "import std.schema",
    "silk.json.value": "import std.json",
    "silk.json.scanner": "import std.json",
    "silk.testing.testing": "import std.testing",
    "silk.cli.command": "import std.cli",
    "silk.cli.task": "import std.cli",
    "silk.build.tasks": "import std.build",
    "silk.build.step": "import std.build",
    "silk.build.publish": "import std.build",
    "silk.build.graph": "import std.build",
    "silk.build.toolchain": "import std.os.toolchain",
    "silk.simd.byte_scan": "import std.text.scan",
}

SPECIAL_SNAKE_NAMES = {
    "CTarget": "ctarget",
    "CImport": "cimport",
    "AArch64": "aarch64",
    "X86": "x86",
}


def camel_to_snake(name: str) -> str:
    """Convert an original Silk CamelCase module name to Silk snake_case."""
    if name in SPECIAL_SNAKE_NAMES:
        return SPECIAL_SNAKE_NAMES[name]
    # Handle known compiler prefixes cleanly so AArch64Emit -> aarch64_emit, X86Emit -> x86_emit.
    for prefix, repl in (("AArch64", "aarch64_"), ("X8664", "x8664_"), ("X86", "x86_")):
        if name.startswith(prefix) and len(name) > len(prefix):
            return repl + camel_to_snake(name[len(prefix):])
    s1 = re.sub(r"(.)([A-Z][a-z]+)", r"\1_\2", name)
    return re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", s1).lower()


def tokenize(src: str) -> List[Token]:
    """Lossless comment- and string-aware tokenizer for original/Silk source."""
    tokens: List[Token] = []
    n = len(src)
    i = 0
    line = 1

    while i < n:
        ch = src[i]

        # Newlines
        if ch == "\n":
            tokens.append(Token("NEWLINE", "\n", line))
            line += 1
            i += 1
            continue
        if ch == "\r":
            if i + 1 < n and src[i + 1] == "\n":
                tokens.append(Token("NEWLINE", "\r\n", line))
                i += 2
            else:
                tokens.append(Token("NEWLINE", "\r", line))
                i += 1
            line += 1
            continue

        # Horizontal whitespace
        if ch in (" ", "\t"):
            start = i
            while i < n and src[i] in (" ", "\t"):
                i += 1
            tokens.append(Token("WS", src[start:i], line))
            continue

        # Line comment (//, ///, //!)
        if ch == "/" and i + 1 < n and src[i + 1] == "/":
            start = i
            while i < n and src[i] not in ("\n", "\r"):
                i += 1
            tokens.append(Token("LINE_COMMENT", src[start:i], line))
            continue

        # Block comment (supports nesting)
        if ch == "/" and i + 1 < n and src[i + 1] == "*":
            start = i
            start_line = line
            i += 2
            depth = 1
            while i < n and depth > 0:
                if src[i] == "/" and i + 1 < n and src[i + 1] == "*":
                    depth += 1
                    i += 2
                elif src[i] == "*" and i + 1 < n and src[i + 1] == "/":
                    depth -= 1
                    i += 2
                else:
                    if src[i] == "\n":
                        line += 1
                    i += 1
            tokens.append(Token("BLOCK_COMMENT", src[start:i], start_line))
            continue

        # Byte string literal: b"..."
        if ch == "b" and i + 1 < n and src[i + 1] == '"':
            start = i
            start_line = line
            i += 2
            while i < n:
                c = src[i]
                if c == "\\" and i + 1 < n:
                    if src[i + 1] == "\n":
                        line += 1
                    i += 2
                    continue
                if c == '"':
                    i += 1
                    break
                if c == "\n":
                    line += 1
                i += 1
            tokens.append(Token("BYTE_STR", src[start:i], start_line))
            continue

        # Regular string literal: "..."
        if ch == '"':
            start = i
            start_line = line
            i += 1
            while i < n:
                c = src[i]
                if c == "\\" and i + 1 < n:
                    if src[i + 1] == "\n":
                        line += 1
                    i += 2
                    continue
                if c == '"':
                    i += 1
                    break
                if c == "\n":
                    line += 1
                i += 1
            tokens.append(Token("STR", src[start:i], start_line))
            continue

        # Char literal vs lifetime ('static, 'a)
        if ch == "'":
            start = i
            # Escaped char literal: '\n', '\x1f', '\''
            if i + 1 < n and src[i + 1] == "\\":
                i += 2
                while i < n and src[i] != "'" and src[i] != "\n":
                    i += 1
                if i < n and src[i] == "'":
                    i += 1
                tokens.append(Token("CHAR", src[start:i], line))
                continue
            # Single-char literal: 'a'
            if i + 2 < n and src[i + 1] != "\n" and src[i + 2] == "'":
                i += 3
                tokens.append(Token("CHAR", src[start:i], line))
                continue
            # Lifetime: 'ident
            if i + 1 < n and (src[i + 1].isalpha() or src[i + 1] == "_"):
                i += 2
                while i < n and (src[i].isalnum() or src[i] == "_"):
                    i += 1
                tokens.append(Token("LIFETIME", src[start:i], line))
                continue
            tokens.append(Token("OP", "'", line))
            i += 1
            continue

        # Identifiers / keywords
        if ch.isalpha() or ch == "_":
            start = i
            while i < n and (src[i].isalnum() or src[i] == "_"):
                i += 1
            tokens.append(Token("IDENT", src[start:i], line))
            continue

        # Numeric literals
        if ch.isdigit():
            start = i
            if ch == "0" and i + 1 < n and src[i + 1] in ("x", "X", "b", "B", "o", "O"):
                i += 2
                while i < n and (src[i].isalnum() or src[i] == "_"):
                    i += 1
            else:
                while i < n and (src[i].isdigit() or src[i] == "_"):
                    i += 1
                if i + 1 < n and src[i] == "." and src[i + 1].isdigit():
                    i += 1
                    while i < n and (src[i].isdigit() or src[i] == "_"):
                        i += 1
                if i < n and src[i] in ("e", "E"):
                    i += 1
                    if i < n and src[i] in ("+", "-"):
                        i += 1
                    while i < n and (src[i].isdigit() or src[i] == "_"):
                        i += 1
                while i < n and (src[i].isalpha() or src[i].isdigit() or src[i] == "_"):
                    i += 1
            tokens.append(Token("NUMBER", src[start:i], line))
            continue

        # Multi-character operators / punctuation
        matched_op = None
        for op in MULTI_CHAR_OPS:
            if src.startswith(op, i):
                matched_op = op
                break
        if matched_op is not None:
            tokens.append(Token("OP", matched_op, line))
            i += len(matched_op)
            continue

        tokens.append(Token("OP", ch, line))
        i += 1

    return tokens


def detokenize(tokens: Sequence[Token]) -> str:
    return "".join(t.text for t in tokens)


# ---------------------------------------------------------------------------
# Token navigation helpers
# ---------------------------------------------------------------------------

TRIVIA_KINDS = {"WS", "NEWLINE", "LINE_COMMENT", "BLOCK_COMMENT"}
# `{` tokens that open a struct or variant literal (`T { .a = x }`), by object identity.
LITERAL_BRACES: Set[int] = set()
INLINE_TRIVIA_KINDS = {"WS", "BLOCK_COMMENT"}


def next_sig(tokens: Sequence[Token], idx: int) -> Optional[int]:
    """Next non-trivia token index starting at idx."""
    n = len(tokens)
    while idx < n and tokens[idx].kind in TRIVIA_KINDS:
        idx += 1
    return idx if idx < n else None


def prev_sig(tokens: Sequence[Token], idx: int) -> Optional[int]:
    """Previous non-trivia token index strictly before idx."""
    i = idx - 1
    while i >= 0 and tokens[i].kind in TRIVIA_KINDS:
        i -= 1
    return i if i >= 0 else None


def next_sig_same_line(tokens: Sequence[Token], idx: int) -> Optional[int]:
    n = len(tokens)
    while idx < n and tokens[idx].kind in INLINE_TRIVIA_KINDS:
        idx += 1
    if idx < n and tokens[idx].kind not in ("NEWLINE", "LINE_COMMENT"):
        return idx
    return None


def find_matching(tokens: Sequence[Token], open_idx: int, open_ch: str, close_ch: str) -> Optional[int]:
    """Find index of matching closing delimiter for open_idx."""
    depth = 0
    for i in range(open_idx, len(tokens)):
        t = tokens[i]
        if t.kind == "OP":
            if t.text == open_ch:
                depth += 1
            elif t.text == close_ch:
                depth -= 1
                if depth == 0:
                    return i
    return None


def find_matching_angle(tokens: Sequence[Token], open_idx: int) -> Optional[int]:
    """Find matching `>` for generic `<...>` starting at open_idx (aware of `>>` and nested parens/brackets)."""
    depth = 0
    paren = 0
    bracket = 0
    for i in range(open_idx, len(tokens)):
        t = tokens[i]
        if t.kind == "OP":
            if t.text == "(":
                paren += 1
            elif t.text == ")":
                paren -= 1
            elif t.text == "[":
                bracket += 1
            elif t.text == "]":
                bracket -= 1
            elif paren == 0 and bracket == 0:
                if t.text == "<":
                    depth += 1
                elif t.text == ">":
                    depth -= 1
                    if depth == 0:
                        return i
                elif t.text == ">>":
                    depth -= 2
                    if depth <= 0:
                        return i
                elif t.text in (";", "{", "}"):
                    return None
    return None


def split_top_level_args(tokens: Sequence[Token], start: int, end: int) -> List[List[Token]]:
    """Split tokens[start:end] on top-level commas."""
    args: List[List[Token]] = []
    cur: List[Token] = []
    p = b = c = 0
    for i in range(start, end):
        t = tokens[i]
        if t.kind == "OP":
            if t.text == "(":
                p += 1
            elif t.text == ")":
                p -= 1
            elif t.text == "[":
                b += 1
            elif t.text == "]":
                b -= 1
            elif t.text == "{":
                c += 1
            elif t.text == "}":
                c -= 1
            elif t.text == "," and p == 0 and b == 0 and c == 0:
                args.append(cur)
                cur = []
                continue
        cur.append(t)
    if any(t.kind not in TRIVIA_KINDS for t in cur):
        args.append(cur)
    return args


def trim_tokens(toks: Sequence[Token]) -> List[Token]:
    s = 0
    e = len(toks)
    while s < e and toks[s].kind in ("WS", "NEWLINE"):
        s += 1
    while e > s and toks[e - 1].kind in ("WS", "NEWLINE"):
        e -= 1
    return list(toks[s:e])


def is_simple_atom(toks: Sequence[Token]) -> bool:
    """Return True if expression tokens do not need outer parens when cast with `(T)expr`."""
    sig = [t for t in toks if t.kind not in TRIVIA_KINDS]
    if not sig:
        return True
    if len(sig) == 1 and sig[0].kind in ("IDENT", "NUMBER", "CHAR"):
        return True
    # Balanced (...) already wrapped
    if sig[0].kind == "OP" and sig[0].text == "(" and sig[-1].kind == "OP" and sig[-1].text == ")":
        depth = 0
        wrapped = True
        for k, t in enumerate(sig):
            if t.kind == "OP" and t.text == "(":
                depth += 1
            elif t.kind == "OP" and t.text == ")":
                depth -= 1
                if depth == 0 and k != len(sig) - 1:
                    wrapped = False
                    break
        if wrapped:
            return True
    # Pure postfix chain: ident / field / index / call (no binary operators)
    p = b = 0
    for t in sig:
        if t.kind == "OP":
            if t.text == "(":
                p += 1
            elif t.text == ")":
                p -= 1
            elif t.text == "[":
                b += 1
            elif t.text == "]":
                b -= 1
            elif p == 0 and b == 0 and t.text not in (".", ".*"):
                return False
    return True


def wrap_if_needed(toks: Sequence[Token], line: int) -> List[Token]:
    trimmed = trim_tokens(toks)
    if is_simple_atom(trimmed):
        return trimmed
    return [Token("OP", "(", line)] + trimmed + [Token("OP", ")", line)]


# ---------------------------------------------------------------------------
# Transformation stats & checklist tracking
# ---------------------------------------------------------------------------

@dataclass
class TransformStats:
    imports_rewritten: int = 0
    imports_dropped: int = 0
    byte_strings: int = 0
    let_bindings: int = 0
    unions_to_enums: int = 0
    services_to_interfaces: int = 0
    impl_copy_stripped: int = 0
    moves_stripped: int = 0
    option_result_rewrites: int = 0
    numeric_rewrites: int = 0
    struct_literals_rewritten: int = 0
    array_types_rewritten: int = 0
    deref_rewrites: int = 0
    length_to_len: int = 0
    unit_returns_cleaned: int = 0
    if_while_parens: int = 0
    match_commas: int = 0
    semicolons_added: int = 0
    std_num_fns_used: Set[str] = field(default_factory=set)
    profile_num_names: Set[str] = field(default_factory=set)
    effect_fns: int = 0
    equal_impls: int = 0
    reserved_renamed: int = 0
    prototypes: int = 0
    interface_defaults: int = 0
    debug_impls: int = 0
    items_reordered: int = 0
    tests: List[str] = field(default_factory=list)
    manual_spots: Dict[str, List[int]] = field(default_factory=dict)

    def add_manual(self, category: str, line: int) -> None:
        self.manual_spots.setdefault(category, []).append(line)

    def total_rewrites(self) -> int:
        return (
            self.imports_rewritten
            + self.imports_dropped
            + self.byte_strings
            + self.let_bindings
            + self.unions_to_enums
            + self.services_to_interfaces
            + self.impl_copy_stripped
            + self.moves_stripped
            + self.option_result_rewrites
            + self.numeric_rewrites
            + self.struct_literals_rewritten
            + self.array_types_rewritten
            + self.deref_rewrites
            + self.length_to_len
            + self.unit_returns_cleaned
            + self.if_while_parens
            + self.match_commas
            + self.semicolons_added
        )


# ---------------------------------------------------------------------------
# Transformation passes
# ---------------------------------------------------------------------------

def detect_struct_length_field(tokens: Sequence[Token]) -> bool:
    """Return True if any struct in this file declares a field named `length:`."""
    n = len(tokens)
    i = 0
    while i < n:
        if tokens[i].kind == "IDENT" and tokens[i].text == "struct":
            j = next_sig(tokens, i + 1)
            # Scan forward to `{`
            while j is not None and not (tokens[j].kind == "OP" and tokens[j].text in ("{", ";")):
                j = next_sig(tokens, j + 1)
            if j is not None and tokens[j].text == "{":
                close = find_matching(tokens, j, "{", "}")
                if close is not None:
                    k = j + 1
                    while k < close:
                        if tokens[k].kind == "IDENT" and tokens[k].text == "length":
                            nxt = next_sig(tokens, k + 1)
                            if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text == ":":
                                return True
                        k += 1
                    i = close + 1
                    continue
        i += 1
    return False


def pass_imports(tokens: List[Token], stats: TransformStats, snake_imports: bool) -> List[Token]:
    """Rewrite `import silk.*` -> `std.*` / comments and optionally snake_case local imports."""
    out: List[Token] = []
    emitted_lines: Set[str] = set()
    n = len(tokens)
    i = 0

    while i < n:
        # Match line-start `[pub] import <mod.path> [{ ... }] [as Alias]`
        is_line_start = (i == 0) or (tokens[i - 1].kind == "NEWLINE") or (
            tokens[i - 1].kind == "WS" and (i == 1 or tokens[i - 2].kind == "NEWLINE")
        )
        if is_line_start and tokens[i].kind == "IDENT" and tokens[i].text in ("import", "pub"):
            start = i
            is_pub = False
            cur = i
            if tokens[cur].text == "pub":
                nxt = next_sig_same_line(tokens, cur + 1)
                if nxt is not None and tokens[nxt].kind == "IDENT" and tokens[nxt].text == "import":
                    is_pub = True
                    cur = nxt
                else:
                    out.append(tokens[i])
                    i += 1
                    continue

            # Collect until end of import statement (handle multiline `{ ... }` too).
            j = cur + 1
            brace_depth = 0
            while j < n:
                if tokens[j].kind == "OP" and tokens[j].text == "{":
                    brace_depth += 1
                elif tokens[j].kind == "OP" and tokens[j].text == "}":
                    brace_depth = max(0, brace_depth - 1)
                elif tokens[j].kind == "NEWLINE" and brace_depth == 0:
                    break
                j += 1

            stmt_tokens = tokens[start:j]
            # Parse module path tokens right after `import`
            p = cur + 1
            while p < j and tokens[p].kind == "WS":
                p += 1
            path_start = p
            path_parts: List[str] = []
            while p < j:
                if tokens[p].kind == "IDENT":
                    path_parts.append(tokens[p].text)
                    p += 1
                    if p < j and tokens[p].kind == "OP" and tokens[p].text == ".":
                        p += 1
                        continue
                    break
                break
            path_end = p
            mod_path = ".".join(path_parts)

            if mod_path.startswith("silk."):
                if mod_path in SILK_IMPORT_MAP:
                    mapped = SILK_IMPORT_MAP[mod_path]
                    if mapped is None:
                        stats.imports_dropped += 1
                        # Consume trailing newline too so we don't leave blank line bursts
                        if j < n and tokens[j].kind == "NEWLINE":
                            j += 1
                        # Also remove leading indentation on this line if any
                        if out and out[-1].kind == "WS":
                            out.pop()
                        i = j
                        continue
                    stats.imports_rewritten += 1
                    lines_to_emit = []
                    for line_str in mapped.split("\n"):
                        prefixed = ("pub " + line_str) if (is_pub and line_str.startswith("import ")) else line_str
                        if prefixed not in emitted_lines:
                            emitted_lines.add(prefixed)
                            lines_to_emit.append(prefixed)
                    if lines_to_emit:
                        out.extend(tokenize("\n".join(lines_to_emit)))
                        i = j
                    else:
                        if j < n and tokens[j].kind == "NEWLINE":
                            j += 1
                        if out and out[-1].kind == "WS":
                            out.pop()
                        i = j
                    continue
                else:
                    stats.imports_rewritten += 1
                    raw_text = detokenize(stmt_tokens).strip()
                    out.append(Token("LINE_COMMENT", f"// TODO(silk->silk): {raw_text}", tokens[start].line))
                    i = j
                    continue
            elif snake_imports and path_parts:
                new_parts = [camel_to_snake(seg) if any(c.isupper() for c in seg) else seg for seg in path_parts]
                if new_parts != path_parts:
                    stats.imports_rewritten += 1
                    out.extend(tokens[start:path_start])
                    out.extend(tokenize(".".join(new_parts)))
                    out.extend(tokens[path_end:j])
                    i = j
                    continue

        out.append(tokens[i])
        i += 1

    return out


def pass_strip_impl_copy(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Strip the original Silk `impl[<...>] Copy for <Type> {}` boilerplate."""
    out: List[Token] = []
    n = len(tokens)
    i = 0

    while i < n:
        if tokens[i].kind == "IDENT" and tokens[i].text == "impl":
            j = next_sig(tokens, i + 1)
            # Optional generic params `<...>`
            if j is not None and tokens[j].kind == "OP" and tokens[j].text == "<":
                close_ang = find_matching_angle(tokens, j)
                if close_ang is not None:
                    j = next_sig(tokens, close_ang + 1)
            if j is not None and tokens[j].kind == "IDENT" and tokens[j].text == "Copy":
                k = next_sig(tokens, j + 1)
                if k is not None and tokens[k].kind == "IDENT" and tokens[k].text == "for":
                    # Advance to `{` then matching `}`
                    m = k + 1
                    while m < n and not (tokens[m].kind == "OP" and tokens[m].text == "{"):
                        m += 1
                    if m < n:
                        close = find_matching(tokens, m, "{", "}")
                        if close is not None:
                            # Ensure empty body
                            inner = next_sig(tokens, m + 1)
                            if inner == close:
                                stats.impl_copy_stripped += 1
                                # Drop preceding horizontal whitespace on same line and trailing newline
                                if out and out[-1].kind == "WS":
                                    out.pop()
                                end = close + 1
                                while end < n and tokens[end].kind == "WS":
                                    end += 1
                                if end < n and tokens[end].kind == "NEWLINE":
                                    end += 1
                                # Also swallow one extra blank line if both sides are blank
                                if (
                                    end < n
                                    and tokens[end].kind == "NEWLINE"
                                    and out
                                    and out[-1].kind == "NEWLINE"
                                ):
                                    end += 1
                                i = end
                                continue
        out.append(tokens[i])
        i += 1

    return out


def pass_basic_tokens(tokens: List[Token], stats: TransformStats, has_length_field: bool,
                      self_length_field: bool = False) -> List[Token]:
    """Rewrite `b"..."`, `union`->`enum`, `service`->`interface`, `move`, `-> ()`, `return ()`, `[T; N]`, `.*`, `.length`."""
    out: List[Token] = []
    n = len(tokens)
    i = 0

    while i < n:
        tok = tokens[i]

        # 1. Byte strings: b"..." -> "..."
        if tok.kind == "BYTE_STR":
            stats.byte_strings += 1
            out.append(Token("STR", tok.text[1:], tok.line))
            i += 1
            continue

        # 2. `union Name` -> `enum Name` (at declaration position)
        if tok.kind == "IDENT" and tok.text == "union":
            prv = prev_sig(tokens, i)
            is_decl = prv is None or (
                (tokens[prv].kind == "IDENT" and tokens[prv].text == "pub")
                or (tokens[prv].kind == "OP" and tokens[prv].text in ("}", ";"))
                or (prv < i and any(t.kind == "NEWLINE" for t in tokens[prv:i]))
            )
            nxt = next_sig(tokens, i + 1)
            if is_decl and nxt is not None and tokens[nxt].kind == "IDENT":
                stats.unions_to_enums += 1
                out.append(Token("IDENT", "enum", tok.line))
                i += 1
                continue

        # 3. `service Name` -> `interface Name`
        if tok.kind == "IDENT" and tok.text == "service":
            nxt = next_sig(tokens, i + 1)
            if nxt is not None and tokens[nxt].kind == "IDENT":
                stats.services_to_interfaces += 1
                out.append(Token("IDENT", "interface", tok.line))
                i += 1
                continue

        # 4. Strip the original Silk `move ` keyword (but preserve `move ||` / `move effect`)
        if tok.kind == "IDENT" and tok.text == "move":
            nxt = next_sig(tokens, i + 1)
            if nxt is not None and not (
                (tokens[nxt].kind == "OP" and tokens[nxt].text in ("|", "||"))
                or (tokens[nxt].kind == "IDENT" and tokens[nxt].text == "effect")
            ):
                stats.moves_stripped += 1
                i += 1
                if i < n and tokens[i].kind == "WS":
                    i += 1
                continue

        # 5. Function void return `-> ()` -> omit
        if tok.kind == "OP" and tok.text == "->":
            p1 = next_sig(tokens, i + 1)
            if p1 is not None and tokens[p1].kind == "OP" and tokens[p1].text == "(":
                p2 = next_sig(tokens, p1 + 1)
                if p2 is not None and tokens[p2].kind == "OP" and tokens[p2].text == ")":
                    stats.unit_returns_cleaned += 1
                    # Drop single space before `->` if present
                    if out and out[-1].kind == "WS":
                        out.pop()
                    i = p2 + 1
                    continue

        # 6. `return ()` -> `return`
        if tok.kind == "IDENT" and tok.text == "return":
            p1 = next_sig_same_line(tokens, i + 1)
            if p1 is not None and tokens[p1].kind == "OP" and tokens[p1].text == "(":
                p2 = next_sig_same_line(tokens, p1 + 1)
                if p2 is not None and tokens[p2].kind == "OP" and tokens[p2].text == ")":
                    stats.unit_returns_cleaned += 1
                    out.append(tok)
                    i = p2 + 1
                    continue

        # 7. Fixed-size array type `[T; N]` -> `[N]T` (only when preceded by `:`, `->`, `<`, `,`, `&`, `mut`)
        if tok.kind == "OP" and tok.text == "[":
            prv = prev_sig(tokens, i)
            in_type_ctx = prv is not None and (
                (tokens[prv].kind == "OP" and tokens[prv].text in (":", "->", "<", ",", "&"))
                or (tokens[prv].kind == "IDENT" and tokens[prv].text == "mut")
            )
            if in_type_ctx:
                close = find_matching(tokens, i, "[", "]")
                if close is not None:
                    # Find top-level `;` inside `[...]`
                    semi_idx = None
                    depth = 0
                    for k in range(i + 1, close):
                        if tokens[k].kind == "OP":
                            if tokens[k].text in ("(", "[", "<"):
                                depth += 1
                            elif tokens[k].text in (")", "]", ">"):
                                depth -= 1
                            elif tokens[k].text == ";" and depth == 0:
                                semi_idx = k
                                break
                    if semi_idx is not None:
                        elem_toks = trim_tokens(tokens[i + 1 : semi_idx])
                        len_toks = trim_tokens(tokens[semi_idx + 1 : close])
                        is_type_start = bool(elem_toks) and (
                            elem_toks[0].kind == "IDENT"
                            or (elem_toks[0].kind == "OP" and elem_toks[0].text in ("&", "*", "[", "("))
                        )
                        if is_type_start and len_toks:
                            stats.array_types_rewritten += 1
                            out.append(Token("OP", "[", tok.line))
                            out.extend(len_toks)
                            out.append(Token("OP", "]", tok.line))
                            out.extend(elem_toks)
                            i = close + 1
                            continue

        # 8. `.length` -> `.len` (unless file declares a `length:` struct field, to avoid corrupting fields like Stream.length)
        if tok.kind == "OP" and tok.text == ".":
            nxt = next_sig_same_line(tokens, i + 1)
            call_after = next_sig_same_line(tokens, nxt + 1) if nxt is not None else None
            is_call = call_after is not None and tokens[call_after].kind == "OP" and tokens[call_after].text == "("
            prv_self = prev_sig(tokens, i)
            is_self_field = (
                self_length_field and prv_self is not None and tokens[prv_self].kind == "IDENT"
                and tokens[prv_self].text == "self"
            )
            if nxt is not None and tokens[nxt].kind == "IDENT" and tokens[nxt].text == "length" and not is_call \
                    and not is_self_field:
                if not has_length_field:
                    stats.length_to_len += 1
                    out.append(tok)
                    out.append(Token("IDENT", "len", tokens[nxt].line))
                    i = nxt + 1
                    continue
                else:
                    # Still safe for well-known slice variable names `bytes`, `left`, `right`, `slice`, `data`, `name`
                    prv = prev_sig(tokens, i)
                    if prv is not None and tokens[prv].kind == "IDENT" and tokens[prv].text in (
                        "bytes", "left", "right", "slice", "data", "name", "from", "to", "magnitude", "maximum",
                        "ctrlSlice", "slotSlice", "succSlice", "hashes", "controls", "slots",
                    ):
                        stats.length_to_len += 1
                        out.append(tok)
                        out.append(Token("IDENT", "len", tokens[nxt].line))
                        i = nxt + 1
                        continue
                    stats.add_manual("length_field_collision", tokens[nxt].line)

        # 9. The original Silk postfix deref `ident.*` -> `*ident` (and `&mut ident.*` -> `&mut *ident`)
        if tok.kind == "OP" and tok.text == ".*":
            # Walk back in `out` across simple identifier/field chain `a.b.c`
            k = len(out) - 1
            while k >= 0 and out[k].kind == "WS":
                k -= 1
            end_chain = k + 1
            while k >= 0 and out[k].kind == "IDENT":
                k -= 1
                if k >= 0 and out[k].kind == "OP" and out[k].text == ".":
                    k -= 1
                    continue
                break
            start_chain = k + 1
            if start_chain < end_chain:
                stats.deref_rewrites += 1
                out.insert(start_chain, Token("OP", "*", tok.line))
                i += 1
                continue

        out.append(tok)
        i += 1

    return out


def pass_option_result(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Rewrite the original Silk Option<T>.some/none/Some/None and Result<T,E>.succeed/fail/Success/Failure to Silk enum syntax."""
    out: List[Token] = []
    n = len(tokens)
    i = 0
    # Closing braces of `Some { value: <expr> }` literals that become `)`.
    close_as_paren: set = set()

    while i < n:
        tok = tokens[i]
        if i in close_as_paren:
            out.append(Token("OP", ")", tok.line))
            i += 1
            continue
        if tok.kind == "IDENT" and tok.text in ("Option", "Result"):
            kind_name = tok.text
            j = i + 1
            # Optional `<...>` generic arguments
            nxt = next_sig_same_line(tokens, j)
            if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text == "<":
                close_ang = find_matching_angle(tokens, nxt)
                if close_ang is None:
                    out.append(tok)
                    i += 1
                    continue
                j = close_ang + 1
            dot = next_sig_same_line(tokens, j)
            if dot is None or not (tokens[dot].kind == "OP" and tokens[dot].text == "."):
                out.append(tok)
                i += 1
                continue
            mem = next_sig_same_line(tokens, dot + 1)
            if mem is None or tokens[mem].kind != "IDENT":
                out.append(tok)
                i += 1
                continue
            member = tokens[mem].text

            # Option.none() / Option<T>.none() / Option<T>.None -> .None
            if kind_name == "Option" and member == "none":
                lp = next_sig_same_line(tokens, mem + 1)
                if lp is not None and tokens[lp].kind == "OP" and tokens[lp].text == "(":
                    rp = find_matching(tokens, lp, "(", ")")
                    if rp is not None and next_sig(tokens, lp + 1) == rp:
                        stats.option_result_rewrites += 1
                        out.append(Token("OP", ".", tok.line))
                        out.append(Token("IDENT", "None", tok.line))
                        i = rp + 1
                        continue
            if kind_name == "Option" and member == "None":
                stats.option_result_rewrites += 1
                out.append(Token("OP", ".", tok.line))
                out.append(Token("IDENT", "None", tok.line))
                i = mem + 1
                continue

            # Option<T>.some(x) -> .Some(x)
            if kind_name == "Option" and member == "some":
                lp = next_sig_same_line(tokens, mem + 1)
                if lp is not None and tokens[lp].kind == "OP" and tokens[lp].text == "(":
                    stats.option_result_rewrites += 1
                    out.append(Token("OP", ".", tok.line))
                    out.append(Token("IDENT", "Some", tok.line))
                    i = lp
                    continue

            # Option<T>.Some { value } or { value: x } -> .Some(value) or .Some(x)
            if kind_name == "Option" and member == "Some":
                lb = next_sig_same_line(tokens, mem + 1)
                if lb is not None and tokens[lb].kind == "OP" and tokens[lb].text == "{":
                    rb = find_matching(tokens, lb, "{", "}")
                    if rb is not None:
                        inner = [t for t in tokens[lb + 1 : rb] if t.kind not in TRIVIA_KINDS]
                        binding = None
                        if len(inner) == 1 and inner[0].kind == "IDENT":
                            binding = inner[0].text
                        elif (
                            len(inner) == 3
                            and inner[0].kind == "IDENT"
                            and inner[1].kind == "OP"
                            and inner[1].text == ":"
                            and inner[2].kind == "IDENT"
                        ):
                            binding = inner[2].text
                        if binding is not None:
                            stats.option_result_rewrites += 1
                            out.extend([
                                Token("OP", ".", tok.line),
                                Token("IDENT", "Some", tok.line),
                                Token("OP", "(", tok.line),
                                Token("IDENT", binding, tok.line),
                                Token("OP", ")", tok.line),
                            ])
                            i = rb + 1
                            continue
                        # `Some { value: <expression> }`: the expression is rewritten in turn.
                        sig = [k for k in range(lb + 1, rb) if tokens[k].kind not in TRIVIA_KINDS]
                        if (
                            len(sig) >= 3
                            and tokens[sig[0]].kind == "IDENT"
                            and tokens[sig[0]].text == "value"
                            and tokens[sig[1]].kind == "OP"
                            and tokens[sig[1]].text == ":"
                        ):
                            stats.option_result_rewrites += 1
                            out.extend([
                                Token("OP", ".", tok.line),
                                Token("IDENT", "Some", tok.line),
                                Token("OP", "(", tok.line),
                            ])
                            close_as_paren.add(rb)
                            i = sig[1] + 1
                            continue

            # Result<T, E>.succeed(x) -> .Ok(x)
            if kind_name == "Result" and member == "succeed":
                lp = next_sig_same_line(tokens, mem + 1)
                if lp is not None and tokens[lp].kind == "OP" and tokens[lp].text == "(":
                    stats.option_result_rewrites += 1
                    out.append(Token("OP", ".", tok.line))
                    out.append(Token("IDENT", "Ok", tok.line))
                    i = lp
                    continue

            # Result<T, E>.fail(e) / failResult(e) -> .Err(e)
            if kind_name == "Result" and member in ("fail", "failResult"):
                lp = next_sig_same_line(tokens, mem + 1)
                if lp is not None and tokens[lp].kind == "OP" and tokens[lp].text == "(":
                    stats.option_result_rewrites += 1
                    out.append(Token("OP", ".", tok.line))
                    out.append(Token("IDENT", "Err", tok.line))
                    i = lp
                    continue

            # Result<...>.Success { value[: x] } -> .Ok(x), Failure { error[: e] } -> .Err(e)
            if kind_name == "Result" and member in ("Success", "Succeeded", "Failure", "Failed"):
                silk_var = "Ok" if member in ("Success", "Succeeded") else "Err"
                lb = next_sig_same_line(tokens, mem + 1)
                if lb is not None and tokens[lb].kind == "OP" and tokens[lb].text == "{":
                    rb = find_matching(tokens, lb, "{", "}")
                    if rb is not None:
                        inner = [t for t in tokens[lb + 1 : rb] if t.kind not in TRIVIA_KINDS]
                        binding = None
                        if len(inner) == 1 and inner[0].kind == "IDENT":
                            binding = inner[0].text
                        elif (
                            len(inner) == 3
                            and inner[0].kind == "IDENT"
                            and inner[1].kind == "OP"
                            and inner[1].text == ":"
                            and inner[2].kind == "IDENT"
                        ):
                            binding = inner[2].text
                        if binding is not None:
                            stats.option_result_rewrites += 1
                            out.extend([
                                Token("OP", ".", tok.line),
                                Token("IDENT", silk_var, tok.line),
                                Token("OP", "(", tok.line),
                                Token("IDENT", binding, tok.line),
                                Token("OP", ")", tok.line),
                            ])
                            i = rb + 1
                            continue

        out.append(tok)
        i += 1

    return out


def pass_numeric_ops(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Rewrite the original Silk numeric constants (`usize.ZERO`), casts (`u32.toUsize`), and bit/wrapping ops recursively."""
    def rewrite_once(toks: List[Token]) -> Tuple[List[Token], bool]:
        out: List[Token] = []
        changed = False
        n = len(toks)
        i = 0

        while i < n:
            tok = toks[i]
            if tok.kind == "IDENT" and tok.text in NUM_TYPES:
                dot = next_sig_same_line(toks, i + 1)
                if dot is not None and toks[dot].kind == "OP" and toks[dot].text == ".":
                    mem = next_sig_same_line(toks, dot + 1)
                    if mem is not None and toks[mem].kind == "IDENT":
                        ty = tok.text
                        op = toks[mem].text

                        # 1. Constants: usize.ZERO / ONE / MAX, u32.MAX, etc.
                        if (ty, op) in NUM_CONST_MAP:
                            after = next_sig_same_line(toks, mem + 1)
                            if after is None or not (toks[after].kind == "OP" and toks[after].text == "("):
                                stats.numeric_rewrites += 1
                                changed = True
                                out.extend(tokenize(NUM_CONST_MAP[(ty, op)]))
                                i = mem + 1
                                continue

                        # 2. Calls: <ty>.<op>(...)
                        lp = next_sig_same_line(toks, mem + 1)
                        if lp is not None and toks[lp].kind == "OP" and toks[lp].text == "(":
                            rp = find_matching(toks, lp, "(", ")")
                            if rp is not None:
                                raw_args = split_top_level_args(toks, lp + 1, rp)
                                args = []
                                for a in raw_args:
                                    ra, a_changed = rewrite_once(a)
                                    if a_changed:
                                        changed = True
                                    args.append(ra)

                                # 2a. Casts: toX / wrappingToX
                                cast_dst = None
                                if op.startswith("to") and op[2:] in CAST_TARGET_MAP:
                                    cast_dst = CAST_TARGET_MAP[op[2:]]
                                elif op.startswith("wrappingTo") and op[10:] in CAST_TARGET_MAP:
                                    cast_dst = CAST_TARGET_MAP[op[10:]]
                                if cast_dst is not None and len(args) == 1:
                                    stats.numeric_rewrites += 1
                                    changed = True
                                    arg_toks = trim_tokens(args[0])
                                    out.append(Token("IDENT", f"@cast<{cast_dst}>", tok.line))
                                    out.append(Token("OP", "(", tok.line))
                                    out.extend(arg_toks)
                                    out.append(Token("OP", ")", tok.line))
                                    i = rp + 1
                                    continue

                                # 2b. Unary bitNot
                                if op == "bitNot" and len(args) == 1:
                                    stats.numeric_rewrites += 1
                                    changed = True
                                    arg_toks = wrap_if_needed(args[0], tok.line)
                                    out.append(Token("OP", "(", tok.line))
                                    out.append(Token("OP", "~", tok.line))
                                    out.extend(arg_toks)
                                    out.append(Token("OP", ")", tok.line))
                                    i = rp + 1
                                    continue

                                # 2c. Binary ops: bitAnd, bitOr, bitXor, shiftLeft, shiftRight, wrappingAdd/Sub/Mul
                                if op in BINARY_NUM_OP_MAP and len(args) == 2:
                                    sym = BINARY_NUM_OP_MAP[op]
                                    stats.numeric_rewrites += 1
                                    changed = True
                                    lhs = wrap_if_needed(args[0], tok.line)
                                    rhs = wrap_if_needed(args[1], tok.line)
                                    out.append(Token("OP", "(", tok.line))
                                    out.extend(lhs)
                                    out.append(Token("WS", " ", tok.line))
                                    out.append(Token("OP", sym, tok.line))
                                    out.append(Token("WS", " ", tok.line))
                                    out.extend(rhs)
                                    out.append(Token("OP", ")", tok.line))
                                    i = rp + 1
                                    continue

                                # 2d. std.num functions (rotateLeft, trailingZeros, f64.toBits, ...)
                                if (ty, op) in STD_NUM_FN_MAP:
                                    fn_name, arity, cast_u32 = STD_NUM_FN_MAP[(ty, op)]
                                    if len(args) == arity:
                                        stats.numeric_rewrites += 1
                                        stats.std_num_fns_used.add(fn_name)
                                        changed = True
                                        out.append(Token("IDENT", fn_name, tok.line))
                                        out.append(Token("OP", "(", tok.line))
                                        out.extend(trim_tokens(args[0]))
                                        if arity == 2:
                                            out.append(Token("OP", ",", tok.line))
                                            out.append(Token("WS", " ", tok.line))
                                            if cast_u32:
                                                rhs = wrap_if_needed(args[1], tok.line)
                                                if len(rhs) == 1 and rhs[0].kind == "NUMBER":
                                                    out.extend(rhs)
                                                else:
                                                    out.append(Token("IDENT", "@cast<u32>", tok.line))
                                                    out.append(Token("OP", "(", tok.line))
                                                    out.extend(trim_tokens(args[1]))
                                                    out.append(Token("OP", ")", tok.line))
                                            else:
                                                out.extend(trim_tokens(args[1]))
                                        out.append(Token("OP", ")", tok.line))
                                        i = rp + 1
                                        continue

            out.append(tok)
            i += 1
        return out, changed

    cur = tokens
    for _ in range(8):
        cur, changed = rewrite_once(cur)
        if not changed:
            break
    return cur


def pass_struct_literals(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Rewrite the original Silk struct literals `TypeName { a: x, b: y }` -> Silk compound literals `(TypeName){ .a = x, .b = y }`."""
    def is_struct_lit_pos(toks: Sequence[Token], idx: int) -> bool:
        prv = prev_sig(toks, idx)
        if prv is None:
            return False
        pt = toks[prv]
        # Expression-start contexts where a struct literal can appear
        if pt.kind == "IDENT" and pt.text in ("return", "move", "run", "else", "fail"):
            return True
        if pt.kind == "OP" and pt.text in ("=", ":=", "(", ",", "[", "=>", "?", ":", "{"):
            return True
        return False

    def chain_start(toks: Sequence[Token], idx: int) -> int:
        # `A.B` / `mod.A.B`: the literal position is judged at the start of the path.
        start = idx
        while True:
            d = prev_sig(toks, start)
            if d is None or not (toks[d].kind == "OP" and toks[d].text == "."):
                return start
            q = prev_sig(toks, d)
            if q is None or toks[q].kind != "IDENT":
                return start
            start = q

    def rewrite_once(toks: List[Token]) -> Tuple[List[Token], bool]:
        out: List[Token] = []
        changed = False
        n = len(toks)
        i = 0

        while i < n:
            tok = toks[i]
            if tok.kind == "IDENT" and tok.text[:1].isupper() and tok.text not in ("Option", "Result"):
                if is_struct_lit_pos(toks, chain_start(toks, i)):
                    lb = next_sig_same_line(toks, i + 1)
                    generic_end = None
                    if lb is not None and toks[lb].kind == "OP" and toks[lb].text == "<":
                        generic_end = find_matching_angle(toks, lb)
                        lb = next_sig_same_line(toks, generic_end + 1) if generic_end is not None else None
                    after_rb = None
                    if lb is not None and toks[lb].kind == "OP" and toks[lb].text == "{":
                        rb0 = find_matching(toks, lb, "{", "}")
                        after_rb = next_sig(toks, rb0 + 1) if rb0 is not None else None
                    # `Kind.Variant { a: x } =>` is a pattern with a field renaming, not a literal.
                    if after_rb is not None and toks[after_rb].kind == "OP" and toks[after_rb].text in ("=>", "|"):
                        lb = None
                    if lb is not None and toks[lb].kind == "OP" and toks[lb].text == "{":
                        rb = find_matching(toks, lb, "{", "}")
                        if rb is not None:
                            # Verify every top-level comma item inside `{ ... }` is `field: expr`
                            items = split_top_level_args(toks, lb + 1, rb)
                            valid_fields = bool(items)
                            for item in items:
                                sig = [t for t in item if t.kind not in TRIVIA_KINDS]
                                if len(sig) < 3 or sig[0].kind != "IDENT" or not (sig[1].kind == "OP" and sig[1].text == ":"):
                                    valid_fields = False
                                    break
                            if valid_fields:
                                # Rewrite inner tokens (preserve whitespace/newlines, replace each field's `name:` -> `.name =`)
                                stats.struct_literals_rewritten += 1
                                changed = True
                                out.append(tok)
                                if generic_end is not None:
                                    out.extend(toks[i + 1 : generic_end + 1])
                                out.append(Token("WS", " ", tok.line))
                                brace = Token("OP", "{", toks[lb].line)
                                LITERAL_BRACES.add(id(brace))
                                out.append(brace)
                                # Walk inside lb+1..rb at depth 0, converting each field's `ident` + `:` -> `.ident =`
                                inner_tokens = list(toks[lb + 1 : rb])
                                # First recursively transform nested struct literals inside field values
                                inner_tokens, _ = rewrite_once(inner_tokens)
                                p = b = c = 0
                                expecting_field = True
                                k = 0
                                while k < len(inner_tokens):
                                    it = inner_tokens[k]
                                    if p == 0 and b == 0 and c == 0 and expecting_field and it.kind == "IDENT":
                                        colon = next_sig_same_line(inner_tokens, k + 1)
                                        if colon is not None and inner_tokens[colon].kind == "OP" and inner_tokens[colon].text == ":":
                                            out.append(Token("OP", ".", it.line))
                                            out.append(it)
                                            out.append(Token("WS", " ", it.line))
                                            out.append(Token("OP", "=", inner_tokens[colon].line))
                                            expecting_field = False
                                            k = colon + 1
                                            continue
                                    if it.kind == "OP":
                                        if it.text == "(":
                                            p += 1
                                        elif it.text == ")":
                                            p -= 1
                                        elif it.text == "[":
                                            b += 1
                                        elif it.text == "]":
                                            b -= 1
                                        elif it.text == "{":
                                            c += 1
                                        elif it.text == "}":
                                            c -= 1
                                        elif it.text == "," and p == 0 and b == 0 and c == 0:
                                            expecting_field = True
                                    out.append(it)
                                    k += 1
                                out.append(toks[rb])
                                i = rb + 1
                                continue

            out.append(tok)
            i += 1
        return out, changed

    cur = tokens
    for _ in range(4):
        cur, changed = rewrite_once(cur)
        if not changed:
            break
    return cur


def pass_let_bindings(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Rewrite the original Silk `let [mut] x [: T] = expr` into Silk declarations."""
    out: List[Token] = []
    n = len(tokens)
    i = 0

    while i < n:
        tok = tokens[i]
        if tok.kind == "IDENT" and tok.text == "let":
            prv = prev_sig(tokens, i)
            if prv is not None and tokens[prv].kind == "IDENT" and tokens[prv].text in ("if", "while"):
                out.append(tok)
                i += 1
                continue

            cur = next_sig_same_line(tokens, i + 1)
            if cur is None:
                out.append(tok)
                i += 1
                continue

            is_mut = False
            if tokens[cur].kind == "IDENT" and tokens[cur].text == "mut":
                is_mut = True
                cur = next_sig_same_line(tokens, cur + 1)

            if cur is None or tokens[cur].kind != "IDENT":
                out.append(tok)
                i += 1
                continue

            name_idx = cur
            after_name = next_sig_same_line(tokens, name_idx + 1)
            if after_name is None:
                out.append(tok)
                i += 1
                continue

            if tokens[after_name].kind == "OP" and tokens[after_name].text == "=":
                stats.let_bindings += 1
                out.append(tokens[name_idx])
                out.append(Token("WS", " ", tok.line))
                out.append(Token("OP", ":=", tokens[after_name].line))
                i = after_name + 1
                continue

            if tokens[after_name].kind == "OP" and tokens[after_name].text == ":":
                stats.let_bindings += 1
                out.extend([Token("IDENT", "var", tok.line), Token("WS", " ", tok.line)])
                out.append(tokens[name_idx])
                i = name_idx + 1
                continue

        out.append(tok)
        i += 1

    return out


def pass_if_while_parens(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Wrap the original Silk `if cond {` / `while cond {` conditions in `(...)`."""
    out: List[Token] = []
    n = len(tokens)
    i = 0

    while i < n:
        tok = tokens[i]
        if tok.kind == "IDENT" and tok.text in ("if", "while"):
            prv = prev_sig(tokens, i)
            if tok.text == "if" and prv is not None and tokens[prv].kind == "IDENT" and tokens[prv].text == "static":
                out.append(tok)
                i += 1
                continue
            nxt = next_sig(tokens, i + 1)
            if nxt is None or (tokens[nxt].kind == "IDENT" and tokens[nxt].text == "let"):
                out.append(tok)
                i += 1
                continue

            p = b = 0
            brace_idx = None
            k = nxt
            while k < n:
                t = tokens[k]
                if t.kind == "OP":
                    if t.text == "(":
                        p += 1
                    elif t.text == ")":
                        p -= 1
                    elif t.text == "[":
                        b += 1
                    elif t.text == "]":
                        b -= 1
                    elif t.text == "{" and p == 0 and b == 0:
                        brace_idx = k
                        break
                    elif t.text == ";" and p == 0 and b == 0:
                        break
                k += 1

            if brace_idx is not None:
                cond_slice = tokens[nxt:brace_idx]
                cond_sig = [t for t in cond_slice if t.kind not in TRIVIA_KINDS]
                already_wrapped = False
                if (
                    cond_sig
                    and cond_sig[0].kind == "OP"
                    and cond_sig[0].text == "("
                    and cond_sig[-1].kind == "OP"
                    and cond_sig[-1].text == ")"
                ):
                    depth = 0
                    already_wrapped = True
                    for idx_c, tc in enumerate(cond_sig):
                        if tc.kind == "OP" and tc.text == "(":
                            depth += 1
                        elif tc.kind == "OP" and tc.text == ")":
                            depth -= 1
                            if depth == 0 and idx_c != len(cond_sig) - 1:
                                already_wrapped = False
                                break

                if not already_wrapped and cond_sig:
                    stats.if_while_parens += 1
                    last_sig_pos = brace_idx - 1
                    while last_sig_pos >= nxt and tokens[last_sig_pos].kind in TRIVIA_KINDS:
                        last_sig_pos -= 1
                    out.append(tok)
                    out.append(Token("WS", " ", tok.line))
                    out.append(Token("OP", "(", tok.line))
                    out.extend(tokens[nxt : last_sig_pos + 1])
                    out.append(Token("OP", ")", tokens[last_sig_pos].line))
                    out.extend(tokens[last_sig_pos + 1 : brace_idx])
                    i = brace_idx
                    continue

        out.append(tok)
        i += 1

    return out


def pass_match_commas_and_semicolons(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Add trailing `;` to struct/enum definitions, commas between match arms, and statement semicolons."""
    brace_kind: Dict[int, str] = {}
    brace_pair: Dict[int, int] = {}
    stack: List[Tuple[int, str]] = []

    for i, tok in enumerate(tokens):
        if tok.kind == "OP" and tok.text == "{" and id(tok) in LITERAL_BRACES:
            brace_kind[i] = "struct_lit"
            stack.append((i, "struct_lit"))
            continue
        if tok.kind == "OP" and tok.text == "{":
            kind = "other"
            p = prev_sig(tokens, i)
            if p is not None:
                # Check for compound literal `(Type){ ... }` first!
                if tokens[p].kind == "OP" and tokens[p].text == ")":
                    # Find matching `(`
                    lp = p
                    pd = 0
                    while lp >= 0:
                        if tokens[lp].kind == "OP" and tokens[lp].text == ")":
                            pd += 1
                        elif tokens[lp].kind == "OP" and tokens[lp].text == "(":
                            pd -= 1
                            if pd == 0:
                                break
                        lp -= 1
                    before_lp = prev_sig(tokens, lp) if lp >= 0 else None
                    # If preceded by `return`, `=`, `:=`, `(`, `,`, `=>`, etc., and NOT `if`/`while`/`for`/`fn`
                    if before_lp is not None and (
                        (tokens[before_lp].kind == "OP" and tokens[before_lp].text in ("=", ":=", "(", ",", "[", "=>"))
                        or (tokens[before_lp].kind == "IDENT" and tokens[before_lp].text in ("return",))
                    ):
                        kind = "struct_lit"
                        brace_kind[i] = kind
                        stack.append((i, kind))
                        continue

                scan = p
                header_kw = None
                paren_d = 0
                ang_d = 0
                steps = 0
                while scan is not None and steps < 60:
                    st = tokens[scan]
                    if st.kind == "OP":
                        if st.text == ")":
                            paren_d += 1
                        elif st.text == "(":
                            paren_d -= 1
                        elif st.text == ">":
                            ang_d += 1
                        elif st.text == "<":
                            ang_d -= 1
                        elif paren_d == 0 and ang_d == 0 and st.text in ("{", "}", ";", "=>", "=", ","):
                            if st.text == "=>":
                                header_kw = "match_arm_block"
                            break
                    elif st.kind == "IDENT" and paren_d == 0 and ang_d == 0:
                        if st.text in ("struct", "enum", "union"):
                            header_kw = "struct_enum"
                            break
                        if st.text == "match":
                            header_kw = "match"
                            break
                        if st.text in ("fn", "if", "else", "while", "for", "unsafe", "effect", "test"):
                            header_kw = "code"
                            break
                        if st.text in ("impl", "interface", "import"):
                            header_kw = st.text
                            break
                    scan = prev_sig(tokens, scan)
                    steps += 1

                if header_kw == "struct_enum":
                    kind = "struct_enum"
                elif header_kw == "match":
                    kind = "match"
                elif header_kw in ("code", "match_arm_block"):
                    kind = "code"
                elif header_kw in ("impl", "interface", "import"):
                    kind = header_kw
                else:
                    if stack and stack[-1][1] == "code":
                        if tokens[p].kind == "IDENT" and tokens[p].text[:1].isupper():
                            kind = "struct_lit"
                        else:
                            kind = "code"
            brace_kind[i] = kind
            stack.append((i, kind))
        elif tok.kind == "OP" and tok.text == "}":
            if stack:
                open_i, _ = stack.pop()
                brace_pair[open_i] = i
                brace_pair[i] = open_i

    insert_after: Dict[int, str] = {}

    # 1. Trailing `;` after `struct` / `enum` definitions
    for open_i, kind in brace_kind.items():
        if kind == "struct_enum" and open_i in brace_pair:
            close_i = brace_pair[open_i]
            nxt = next_sig(tokens, close_i + 1)
            if nxt is None or not (tokens[nxt].kind == "OP" and tokens[nxt].text == ";"):
                insert_after[close_i] = ";"
                stats.semicolons_added += 1

    # 2. Commas between arms inside `match { ... }`
    for open_i, kind in brace_kind.items():
        if kind != "match" or open_i not in brace_pair:
            continue
        close_i = brace_pair[open_i]
        k = open_i + 1
        while k < close_i:
            if tokens[k].kind == "OP" and tokens[k].text == "{" and k in brace_pair:
                k = brace_pair[k] + 1
                continue
            if tokens[k].kind == "OP" and tokens[k].text == "=>":
                arm_start = next_sig(tokens, k + 1)
                if arm_start is None or arm_start >= close_i:
                    break
                if tokens[arm_start].kind == "OP" and tokens[arm_start].text == "{" and arm_start in brace_pair:
                    arm_end = brace_pair[arm_start]
                else:
                    p = b = c = 0
                    m = arm_start
                    arm_end = arm_start
                    while m < close_i:
                        tm = tokens[m]
                        if tm.kind == "OP":
                            if tm.text == "(":
                                p += 1
                            elif tm.text == ")":
                                p -= 1
                            elif tm.text == "[":
                                b += 1
                            elif tm.text == "]":
                                b -= 1
                            elif tm.text == "{":
                                c += 1
                            elif tm.text == "}":
                                c -= 1
                            elif tm.text == "," and p == 0 and b == 0 and c == 0:
                                arm_end = m
                                break
                        elif tm.kind == "NEWLINE" and p == 0 and b == 0 and c == 0:
                            break
                        if tm.kind not in TRIVIA_KINDS:
                            arm_end = m
                        m += 1
                if not (tokens[arm_end].kind == "OP" and tokens[arm_end].text == ","):
                    nxt = next_sig(tokens, arm_end + 1)
                    if nxt is None or not (tokens[nxt].kind == "OP" and tokens[nxt].text == ","):
                        insert_after[arm_end] = ","
                        stats.match_commas += 1
                k = arm_end + 1
                continue
            k += 1

    # 3. Statement semicolons inside `code` blocks
    CONTINUATION_END_OPS = {
        "+", "-", "*", "/", "%", "&", "|", "^", "&&", "||",
        "==", "!=", "<", ">", "<=", ">=", "<<", ">>", "=", ":=",
        "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>=",
        ",", ".", "->", "=>", "|>", ":", "?", "{", ";", "(", "[",
    }
    CONTINUATION_START_OPS = {
        "+", "-", "*", "/", "%", "&&", "||", "==", "!=", "<=", ">=",
        "|>", ".", "?", ":", ")", "]", ",",
    }

    block_stack: List[Tuple[int, str]] = []
    paren_depth = 0
    bracket_depth = 0
    for i, tok in enumerate(tokens):
        closed_kind: Optional[str] = None
        if tok.kind == "OP":
            if tok.text == "{":
                block_stack.append((i, brace_kind.get(i, "other")))
            elif tok.text == "}":
                if block_stack:
                    _, closed_kind = block_stack.pop()
            elif tok.text == "(":
                paren_depth += 1
            elif tok.text == ")":
                paren_depth = max(0, paren_depth - 1)
            elif tok.text == "[":
                bracket_depth += 1
            elif tok.text == "]":
                bracket_depth = max(0, bracket_depth - 1)

        if paren_depth != 0 or bracket_depth != 0:
            continue

        is_stmt_boundary = False
        boundary_token = None
        if tok.kind == "NEWLINE":
            in_code = bool(block_stack) and block_stack[-1][1] == "code"
            if in_code:
                j = i - 1
                while j >= 0 and tokens[j].kind in ("WS", "LINE_COMMENT", "BLOCK_COMMENT"):
                    j -= 1
                if j >= 0 and tokens[j].kind != "NEWLINE":
                    is_stmt_boundary = True
                    boundary_token = j
        elif tok.kind == "OP" and tok.text == "}" and closed_kind == "code":
            # Only for closing an inline `code` block like `if (x) { return true }`!
            j = i - 1
            while j >= 0 and tokens[j].kind in ("WS", "BLOCK_COMMENT"):
                j -= 1
            if j >= 0 and tokens[j].kind not in ("NEWLINE", "LINE_COMMENT"):
                closes_value = (
                    tokens[j].kind == "OP" and tokens[j].text == "}"
                    and brace_kind.get(brace_pair.get(j, -1)) in ("match", "struct_lit")
                )
                if closes_value or not (tokens[j].kind == "OP" and tokens[j].text in ("{", ";", "}")):
                    is_stmt_boundary = True
                    boundary_token = j

        if not is_stmt_boundary or boundary_token is None:
            continue
        if boundary_token in insert_after:
            continue

        last = tokens[boundary_token]
        if last.kind == "OP":
            if last.text in CONTINUATION_END_OPS:
                continue
            if last.text == "}":
                open_b = brace_pair.get(boundary_token)
                if open_b is not None and brace_kind.get(open_b) in ("match", "struct_lit"):
                    nxt = next_sig(tokens, i + 1)
                    if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text == ";":
                        continue
                    insert_after[boundary_token] = ";"
                    stats.semicolons_added += 1
                continue
        if last.kind == "IDENT" and last.text in ("else", "mut", "const", "pub", "in"):
            continue

        nxt = next_sig(tokens, i + 1) if tok.kind == "NEWLINE" else None
        if nxt is not None:
            nt = tokens[nxt]
            # `*name = ..` / `*name.f = ..` on its own line is a dereference statement (the original Silk `name.* =`).
            deref_stmt = False
            if nt.kind == "OP" and nt.text == "*":
                k = next_sig(tokens, nxt + 1)
                while k is not None and (tokens[k].kind == "IDENT" or (tokens[k].kind == "OP" and tokens[k].text == ".")):
                    k = next_sig(tokens, k + 1)
                deref_stmt = k is not None and tokens[k].kind == "OP" and tokens[k].text in ("=", "+=", "-=", "*=", "/=")
            if nt.kind == "OP" and nt.text in CONTINUATION_START_OPS and not deref_stmt:
                continue
            if nt.kind == "OP" and nt.text == "{":
                continue

        insert_after[boundary_token] = ";"
        stats.semicolons_added += 1

    out: List[Token] = []
    for i, tok in enumerate(tokens):
        out.append(tok)
        if i in insert_after:
            out.append(Token("OP", insert_after[i], tok.line))
    return out



# ---------------------------------------------------------------------------
# css-layout profile: the rules of css_layout/PORTING.md
# ---------------------------------------------------------------------------
#
# These passes run after the generic ones. They turn effect functions into
# `Result<_, LayoutError>` functions with an explicit `alloc: AllocRef`, map
# `silk.num` calls to `num.silk`, rewrite `Equal` impls and give float literals
# the `f` suffix. See the PORTING.md checklist for the hand-finished form.

ERROR_VARIANTS: Dict[str, Tuple[str, bool]] = {
    # struct name: (LayoutError variant, has payload)
    "OutOfMemoryError": ("OutOfMemory", False),
    "GridError": ("Grid", False),
    "TextError": ("Text", True),
    "FragmentationError": ("Fragmentation", True),
    "InvalidBox": ("InvalidBox", True),
    "InvalidNode": ("InvalidNode", True),
    "AssertionError": ("Assertion", True),
}

# Original Silk `T.f(...)` -> num.silk function, by (type, member).
NUM_FN_NAMES = {
    "max", "min", "abs", "floor", "ceil", "round", "trunc", "sqrt", "copysign",
    "isNaN", "isFinite", "isInfinite", "leadingZeros", "trailingZeros",
}
NUM_CONST_NAMES: Dict[Tuple[str, str], str] = {
    ("f32", "INFINITY"): "f32Infinity()",
    ("f32", "NAN"): "f32Nan()",
    ("f32", "MAX"): "F32_MAX",
    ("f32", "MIN"): "F32_MIN",
    ("f32", "EPSILON"): "F32_EPSILON",
    ("u8", "MAX"): "U8_MAX",
    ("u16", "MAX"): "U16_MAX",
    ("u32", "MAX"): "U32_MAX",
    ("u64", "MAX"): "U64_MAX",
    ("usize", "MAX"): "USIZE_MAX",
    ("i32", "MAX"): "I32_MAX",
    ("i32", "MIN"): "I32_MIN",
}
C_RESERVED = {
    "auto", "register", "float", "double", "int", "char", "long", "short", "signed", "unsigned",
    "default", "case", "switch", "goto", "volatile", "restrict", "do", "sizeof",
}
INT_BITS = {"u8": 8, "u16": 16, "u32": 32, "u64": 64, "usize": 64, "i8": 8, "i16": 16, "i32": 32, "i64": 64, "isize": 64}


def conversion_is_exact(src: str, dst: str) -> bool:
    """Whether the original Silk `src.toDst` can never trap, so `@cast` is the same operation."""
    if src == dst:
        return True
    if dst in ("f32", "f64"):
        return src in INT_BITS or (src == "f32" and dst == "f64")
    if src in ("f32", "f64"):
        return False
    s_signed, d_signed = src.startswith("i"), dst.startswith("i")
    if not s_signed and not d_signed:
        return INT_BITS[dst] >= INT_BITS[src]
    if not s_signed and d_signed:
        return INT_BITS[dst] > INT_BITS[src]
    if s_signed and d_signed:
        return INT_BITS[dst] >= INT_BITS[src]
    return False


def pass_profile_text_pre(src: str) -> str:
    """Line-level rewrites that are simpler on text: attributes, aliases, enum backing."""
    src = src.replace("@inlineAlways", "[[gnu::always_inline]]")
    src = src.replace("@inlineNever", "[[gnu::noinline]]")
    # Silk has no size-optimization attribute ([[gnu::minsize]] parses but is ignored).
    src = re.sub(r"^(\s*)@optimizeSize\s*$", r"\1// the original Silk @optimizeSize: Silk has no equivalent attribute.", src, flags=re.M)
    src = re.sub(r"^(\s*)(pub\s+)?type\s+(\w+)(\s*<[^=]*>)?\s*=\s*(.+?)\s*$",
                 lambda m: f"{m.group(1)}{m.group(2) or ''}type {m.group(3)}{m.group(4) or ''} = {m.group(5)};",
                 src, flags=re.M)
    src = re.sub(r"\benum\s*\((u8|u16|u32)\)\s*(\w+)", r"enum \2 : \1", src)
    # Anonymous lifetimes are elided: `TextContext<'_, '_>` -> `TextContext`, `&'_ T` -> `&T`.
    src = re.sub(r"<'_(?:\s*,\s*'_)*>", "", src)
    src = re.sub(r"&'_ ", "&", src)
    # css-layout imports its sibling package `properties` as modules of the same package.
    src = re.sub(r"^((?:pub )?import )properties\.", r"\1", src, flags=re.M)
    # Reflection: `Reflect.fields<T>()` is `Type.fields<T>()`; a borrowed field is `&Type.field`.
    src = re.sub(r"static for (\w+) in Reflect\.fields<(\w+)>\(\) \{", r"static for (\1 in Type.fields<\2>()) {", src)
    src = re.sub(r"Reflect\.borrowField\(", "&Type.field(", src)
    src = re.sub(r"Intrinsic\.layoutOf<([^>]+)>\(\)\.bytes", r"Type.sizeOf<\1>()", src)
    src = re.sub(r"Intrinsic\.layoutOf<([^>]+)>\(\)\.align\w*", r"Type.alignOf<\1>()", src)
    src = src.replace("Intrinsic.trap(", "trap(")
    # Tests: a local system allocator replaces `Effect.provideMut<Allocator>`.
    src = re.sub(r"(?m)^(\s*)let mut (\w+) = Allocator\.systemAllocatorProvider\(\)\s*$",
                 r"\1let mut \2 = makeSystemAllocator()\n\1let alloc = AllocRef.from(&mut \2)", src)
    src = re.sub(r"\s*\|> Effect\.provideMut<Allocator>\(&mut \w+\)", "", src)
    src = src.replace("Testing.expect(", "expect(")
    return src


def pass_profile_num(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """`f32.max(a, b)` -> `f32Max(a, b)`, `f32.INFINITY` -> `f32Infinity()`, trapping
    conversions -> `f32ToU32(x)`. Runs before the generic numeric pass, which turns the
    exact conversions into `@cast`."""
    out: List[Token] = []
    n = len(tokens)
    i = 0
    while i < n:
        tok = tokens[i]
        if tok.kind == "IDENT" and tok.text in NUM_TYPES:
            prv = prev_sig(tokens, i)
            dot = next_sig_same_line(tokens, i + 1)
            if (prv is None or not (tokens[prv].kind == "OP" and tokens[prv].text == ".")) and dot is not None \
                    and tokens[dot].kind == "OP" and tokens[dot].text == ".":
                mem = next_sig_same_line(tokens, dot + 1)
                if mem is not None and tokens[mem].kind == "IDENT":
                    name = tokens[mem].text
                    key = (tok.text, name)
                    call = next_sig_same_line(tokens, mem + 1)
                    is_call = call is not None and tokens[call].kind == "OP" and tokens[call].text == "("
                    if key in NUM_CONST_NAMES and not is_call:
                        text = NUM_CONST_NAMES[key]
                        stats.profile_num_names.add(text.rstrip("()"))
                        out.extend(tokenize(text))
                        i = mem + 1
                        continue
                    if is_call and name in NUM_FN_NAMES:
                        fn = tok.text + name[0].upper() + name[1:]
                        stats.profile_num_names.add(fn)
                        out.append(Token("IDENT", fn, tok.line))
                        i = mem + 1
                        continue
                    if is_call and name.startswith("to") and name[2:] in CAST_TARGET_MAP:
                        dst = CAST_TARGET_MAP[name[2:]]
                        if not conversion_is_exact(tok.text, dst):
                            fn = tok.text + "To" + name[2:]
                            stats.profile_num_names.add(fn)
                            out.append(Token("IDENT", fn, tok.line))
                            i = mem + 1
                            continue
        out.append(tok)
        i += 1
    return out


def _signature_end(tokens: Sequence[Token], start: int) -> Tuple[int, bool]:
    """Index of the body `{` of the function header at `start`, or of the token that ends a
    bodiless interface method; and whether there is a body."""
    p = 0
    k = start
    n = len(tokens)
    while k < n:
        t = tokens[k]
        if t.kind == "OP":
            if t.text in ("(", "["):
                p += 1
            elif t.text in (")", "]"):
                p -= 1
            elif t.text == "{" and p == 0:
                return k, True
            elif t.text in (";", "}") and p == 0:
                return k, False
        elif t.kind == "NEWLINE" and p == 0:
            nxt = next_sig(tokens, k + 1)
            if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text in ("!", "?", "{", "->"):
                k += 1
                continue
            if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text == "|":
                k += 1
                continue
            return k, False
        k += 1
    return n, False


def _error_expr(expr: List[Token]) -> List[Token]:
    """`OutOfMemoryError {}` -> `LayoutError.OutOfMemory`; `TextError { .. }` ->
    `LayoutError.Text(TextError { .. })`."""
    sig = [t for t in expr if t.kind not in TRIVIA_KINDS]
    if sig and sig[0].kind == "IDENT" and sig[0].text in ERROR_VARIANTS:
        variant, payload = ERROR_VARIANTS[sig[0].text]
        line = sig[0].line
        if not payload:
            return tokenize(f"LayoutError.{variant}")
        return tokenize(f"LayoutError.{variant}(") + trim_tokens(expr) + [Token("OP", ")", line)]
    return tokenize("LayoutError.") + trim_tokens(expr)


def pass_profile_effects(tokens: List[Token], stats: TransformStats) -> List[Token]:
    """Effect functions: `effect fn f(a: A) -> T ! E1 | E2 ? &mut Allocator { .. }` becomes
    `fn f(alloc: AllocRef, a: A) -> Result<T, LayoutError> { .. }` with `return .Ok(..)`,
    `fail X` -> `return .Err(LayoutError.X)`, `run g(..)` -> `try g(alloc, ..)` and
    `drop run g(..)` -> `_ := try g(alloc, ..)`."""
    n = len(tokens)
    # Pass 1: find effect functions, their names and whether they take the allocator.
    no_alloc_names: Set[str] = {"expect"}
    for i, tok in enumerate(tokens):
        if tok.kind == "IDENT" and tok.text == "effect":
            f = next_sig(tokens, i + 1)
            if f is None or tokens[f].text != "fn":
                continue
            name = next_sig(tokens, f + 1)
            end, _ = _signature_end(tokens, f)
            header = detokenize(tokens[f:end])
            if "Allocator" not in header and name is not None:
                no_alloc_names.add(tokens[name].text)

    out: List[Token] = []
    i = 0
    # Stack of (close-brace index, has_alloc, has_error, unit_result) for effect bodies.
    bodies: List[Tuple[int, bool, bool, bool]] = []
    brace_depth_marks: List[int] = []
    while i < n:
        tok = tokens[i]
        if bodies and i == bodies[-1][0]:
            _, has_alloc, has_err, unit = bodies.pop()
            if has_err and unit:
                last = prev_sig(tokens, i)
                ends_in_return = False
                # Look back to the start of the last statement.
                k = last
                while k is not None and not (tokens[k].kind == "OP" and tokens[k].text in (";", "{", "}")):
                    k = prev_sig(tokens, k)
                if k is not None:
                    first = next_sig(tokens, k + 1)
                    if first is not None and tokens[first].kind == "IDENT" and tokens[first].text in ("return", "fail"):
                        ends_in_return = True
                if not ends_in_return:
                    indent = ""
                    while out and out[-1].kind == "WS":
                        indent = out.pop().text + indent
                    if out and out[-1].kind == "NEWLINE":
                        out.extend(tokenize(f"{indent}  return .Ok({{}});\n{indent}"))
                    else:
                        out.extend(tokenize(f" return .Ok({{}}); "))
            out.append(tok)
            i += 1
            continue

        if tok.kind == "IDENT" and tok.text == "test":
            e = next_sig(tokens, i + 1)
            if e is not None and tokens[e].kind == "IDENT" and tokens[e].text == "effect":
                name_at = next_sig(tokens, next_sig(tokens, e + 1) + 1)
                stats.tests.append(tokens[name_at].text)
                i = e
                continue
        if tok.kind == "IDENT" and tok.text == "effect":
            f = next_sig(tokens, i + 1)
            if f is not None and tokens[f].kind == "IDENT" and tokens[f].text == "fn":
                end, has_body = _signature_end(tokens, f)
                header = tokens[f:end]
                text = detokenize(header)
                # Split header into: before params, params, after params.
                lp = None
                for k in range(f, end):
                    if tokens[k].kind == "OP" and tokens[k].text == "(":
                        lp = k
                        break
                rp = find_matching(tokens, lp, "(", ")") if lp is not None else None
                if lp is None or rp is None:
                    out.append(tok)
                    i += 1
                    continue
                tail = tokens[rp + 1:end]
                tail_text = detokenize(tail)
                has_alloc = "Allocator" in tail_text
                bang = None
                ques = None
                arrow = None
                depth = 0
                for k in range(rp + 1, end):
                    t = tokens[k]
                    if t.kind == "OP" and t.text in ("<", "("):
                        depth += 1
                    elif t.kind == "OP" and t.text in (">", ")"):
                        depth -= 1
                    elif t.kind == "OP" and t.text == "->" and depth == 0 and arrow is None:
                        arrow = k
                    elif t.kind == "OP" and t.text == "!" and depth == 0 and bang is None:
                        bang = k
                    elif t.kind == "OP" and t.text == "?" and depth == 0 and ques is None:
                        ques = k
                stops = [x for x in (bang, ques) if x is not None]
                ret_end = min(stops) if stops else end
                ret = trim_tokens(tokens[arrow + 1:ret_end]) if arrow is not None else []
                ret_text = detokenize(ret).strip()
                unit = ret_text in ("", "()")
                has_err = bang is not None
                # Parameters, with `alloc: AllocRef` after a receiver.
                params = split_top_level_args(tokens, lp + 1, rp)
                param_texts = [detokenize(trim_tokens(p)) for p in params]
                if has_alloc:
                    insert_at = 0
                    if param_texts and ("Self" in param_texts[0].split(":", 1)[-1] or param_texts[0].startswith("self")):
                        insert_at = 1
                    param_texts.insert(insert_at, "alloc: AllocRef")
                stats.effect_fns += 1
                new_ret = ""
                if has_err:
                    new_ret = f" -> Result<{'Unit' if unit else ret_text}, LayoutError>"
                elif not unit:
                    new_ret = f" -> {ret_text}"
                new_header = detokenize(tokens[f:lp]) + "(" + ", ".join(param_texts) + ")" + new_ret
                out.extend(tokenize(new_header))
                if has_body:
                    out.append(Token("WS", " ", tok.line))
                    close = find_matching(tokens, end, "{", "}")
                    # A test makes its own allocator (`let alloc = AllocRef.from(..)`).
                    local_alloc = close is not None and "AllocRef.from(" in detokenize(tokens[end:close])
                    bodies.append((close if close is not None else n, has_alloc or local_alloc, has_err, unit))
                    i = end
                    continue
                out.append(Token("OP", ";", tok.line))
                i = end
                continue

        in_body = bool(bodies)
        has_alloc = bodies[-1][1] if bodies else False
        has_err = bodies[-1][2] if bodies else False

        # `return x` -> `return .Ok(x)` inside fallible effect bodies.
        if in_body and has_err and tok.kind == "IDENT" and tok.text == "return":
            k = i + 1
            p = b = c = 0
            stop = None
            while k < n:
                t = tokens[k]
                if t.kind == "OP":
                    if t.text in ("(", "["):
                        p += 1
                    elif t.text in (")", "]"):
                        if p == 0:
                            stop = k
                            break
                        p -= 1
                    elif t.text == "{":
                        c += 1
                    elif t.text == "}":
                        if c == 0:
                            stop = k
                            break
                        c -= 1
                    elif t.text in (";", ",") and p == 0 and c == 0:
                        stop = k
                        break
                elif t.kind == "NEWLINE" and p == 0 and c == 0:
                    nxt = next_sig(tokens, k + 1)
                    if nxt is None or not (tokens[nxt].kind == "OP" and tokens[nxt].text in CONT_START):
                        stop = k
                        break
                k += 1
            if stop is None:
                stop = n
            expr = trim_tokens(tokens[i + 1:stop])
            # The returned expression may itself hold `run` / `fail`: translate it recursively.
            expr = _rewrite_runs(expr, has_alloc, no_alloc_names)
            out.append(tok)
            if not expr or detokenize(expr).strip() == "()":
                out.extend(tokenize(" .Ok({})"))
            else:
                out.extend(tokenize(" .Ok("))
                out.extend(expr)
                out.append(Token("OP", ")", tok.line))
            i = stop
            continue

        if in_body and tok.kind == "IDENT" and tok.text == "fail":
            k = i + 1
            c = p = 0
            while k < n:
                t = tokens[k]
                if t.kind == "OP" and t.text in ("{", "("):
                    c += 1
                elif t.kind == "OP" and t.text in ("}", ")"):
                    if c == 0:
                        break
                    c -= 1
                elif c == 0 and ((t.kind == "OP" and t.text == ";") or t.kind == "NEWLINE"):
                    break
                k += 1
            expr = tokens[i + 1:k]
            out.extend(tokenize("return .Err("))
            out.extend(_error_expr(expr))
            out.append(Token("OP", ")", tok.line))
            i = k
            continue

        if tok.kind == "IDENT" and tok.text in ("run", "drop") and in_body:
            seg_end = i + 1
            # Hand the rest of the statement to the run rewriter.
            p = 0
            k = i
            while k < n:
                t = tokens[k]
                if t.kind == "OP" and t.text in ("(", "[", "{"):
                    p += 1
                elif t.kind == "OP" and t.text in (")", "]", "}"):
                    if p == 0:
                        break
                    p -= 1
                elif p == 0 and ((t.kind == "OP" and t.text in (";", ",")) or t.kind == "NEWLINE"):
                    break
                k += 1
            seg = _rewrite_runs(tokens[i:k], has_alloc, no_alloc_names)
            out.extend(seg)
            i = k
            continue

        out.append(tok)
        i += 1
    return out


CONT_START = {"+", "-", "*", "/", "%", "&&", "||", "==", "!=", "<=", ">=", "|>", ".", "?", ":", ")", "]"}


def _rewrite_runs(toks: List[Token], has_alloc: bool, no_alloc: Set[str]) -> List[Token]:
    """`run callee(args)` -> `try callee(alloc, args)`; `drop run x` -> `_ := try x`."""
    out: List[Token] = []
    n = len(toks)
    i = 0
    while i < n:
        t = toks[i]
        if t.kind == "IDENT" and t.text == "drop":
            nxt = next_sig(toks, i + 1)
            if nxt is not None and toks[nxt].kind == "IDENT" and toks[nxt].text == "run":
                out.extend(tokenize("_ := "))
                i = nxt
                continue
            # `drop x` of a plain value: Silk drops at scope end; keep a discard.
            if nxt is not None and toks[nxt].kind == "IDENT":
                out.extend(tokenize("_ := "))
                i = nxt
                continue
        if t.kind == "IDENT" and t.text == "run":
            # Callee chain up to the first `(` at depth 0.
            k = next_sig(toks, i + 1)
            start = k
            lp = None
            depth = 0
            while k is not None and k < n:
                tk = toks[k]
                if tk.kind == "OP" and tk.text == "<":
                    depth += 1
                elif tk.kind == "OP" and tk.text == ">":
                    depth -= 1
                elif tk.kind == "OP" and tk.text == "(" and depth == 0:
                    lp = k
                    break
                elif tk.kind == "OP" and tk.text not in (".", ",", "<", ">", "&", "'") and depth == 0:
                    break
                k += 1
            out.extend(tokenize("try "))
            if lp is None or start is None:
                i = i + 1
                if i < n and toks[i].kind == "WS":
                    i += 1
                continue
            callee = toks[start:lp]
            name_tok = [x for x in callee if x.kind == "IDENT"]
            name = name_tok[-1].text if name_tok else ""
            out.extend(callee)
            out.append(toks[lp])
            rp = find_matching(toks, lp, "(", ")")
            if has_alloc and name not in no_alloc:
                inner_empty = rp is not None and next_sig(toks, lp + 1) == rp
                out.extend(tokenize("alloc" if inner_empty else "alloc, "))
            # Arguments may hold further runs.
            if rp is not None:
                out.extend(_rewrite_runs(toks[lp + 1:rp], has_alloc, no_alloc))
                out.append(toks[rp])
                i = rp + 1
            else:
                i = lp + 1
            continue
        out.append(t)
        i += 1
    return out


def pass_profile_equal(src: str, stats: TransformStats) -> str:
    """`impl Equal for T { fn equals(left: &T, right: &T) ..` -> `self` and `other`;
    `&a == &b` -> `a.equals(&b)`."""
    lines = src.split("\n")
    out = []
    in_equals = False
    depth = 0
    for line in lines:
        m = re.match(r"^(\s*)fn equals\((\w+): &[\w<>]+, (\w+): &[\w<>]+\) -> bool \{(.*)$", line)
        if m:
            a, b = m.group(2), m.group(3)
            rest = m.group(4)
            line = f"{m.group(1)}fn equals(self: &Self, other: &Self) -> bool {{{rest}"
            in_equals = True
            names = (a, b)
            depth = 0
            stats.equal_impls += 1
        if in_equals:
            head, sep, body = line.partition("-> bool {") if m else ("", "", line)
            body = re.sub(rf"(?<![.\w]){names[0]}\b", "self", body)
            body = re.sub(rf"(?<![.\w]){names[1]}\b", "other", body)
            line = head + sep + body
            depth += line.count("{") - line.count("}")
            if depth <= 0:
                in_equals = False
        out.append(line)
    src = "\n".join(out)
    atom = r"[\w.]+(?:\[[^\]]*\])?(?:\.[\w.]+)?"
    src = re.sub(rf"&({atom}) == &({atom})", r"\1.equals(&\2)", src)
    src = re.sub(rf"&({atom}) != &({atom})", r"!\1.equals(&\2)", src)
    # A borrowed call result against a borrow: `self.get(i) == &style` (Silk would compare
    # the addresses).
    call = r"[\w.]+\([^()]*\)"
    src = re.sub(rf"({call}) == &({atom})", r"\1.equals(&\2)", src)
    src = re.sub(rf"({call}) != &({atom})", r"!\1.equals(&\2)", src)
    return src


def pass_profile_tokens_post(tokens: List[Token], stats: TransformStats, f32_literals: bool) -> List[Token]:
    """Float literal suffixes, `pub` on variant fields, `string` -> `str`, array literals."""
    out: List[Token] = []
    n = len(tokens)
    enum_body_close: Set[int] = set()
    in_enum_until = -1
    for i, tok in enumerate(tokens):
        if tok.kind == "IDENT" and tok.text == "enum":
            lb = i
            while lb < n and not (tokens[lb].kind == "OP" and tokens[lb].text in ("{", ";")):
                lb += 1
            if lb < n and tokens[lb].text == "{":
                rb = find_matching(tokens, lb, "{", "}")
                if rb is not None:
                    in_enum_until = max(in_enum_until, rb)
        if i < in_enum_until and tok.kind == "IDENT" and tok.text == "pub":
            prv = prev_sig(tokens, i)
            if prv is not None and tokens[prv].kind == "OP" and tokens[prv].text in ("{", ","):
                if i + 1 < n and tokens[i + 1].kind == "WS":
                    tokens[i + 1] = Token("WS", "", tok.line)
                continue
        if tok.kind == "IDENT" and (tok.text in C_RESERVED or re.fullmatch(r"[ui]\d+", tok.text) and tok.text not in NUM_TYPES
                                    and tok.text not in ("u1", "u128", "i128")):
            # C keywords and Silk's `u<N>` / `i<N>` type names cannot name a value: suffix `_`.
            prv = prev_sig(tokens, i)
            nxt = next_sig_same_line(tokens, i + 1)
            if not (tok.text in INT_BITS):
                out.append(Token("IDENT", tok.text + "_", tok.line))
                stats.reserved_renamed += 1
                continue
        if f32_literals and tok.kind == "NUMBER" and re.fullmatch(r"\d+\.\d+(?:[eE][-+]?\d+)?", tok.text):
            out.append(Token("NUMBER", tok.text + "f", tok.line))
            continue
        if tok.kind == "IDENT" and tok.text == "string":
            prv = prev_sig(tokens, i)
            if prv is not None and tokens[prv].kind == "OP" and tokens[prv].text in (":", "->", "<", ",", "&", "(", "[", "]") \
                    or (prv is not None and tokens[prv].kind == "IDENT" and tokens[prv].text == "mut"):
                out.append(Token("IDENT", "str", tok.line))
                continue
        if tok.kind == "OP" and tok.text == "[":
            prv = prev_sig(tokens, i)
            if prv is not None and ((tokens[prv].kind == "OP" and tokens[prv].text in ("=", "(", ",", ":=", "=>"))
                                    or (tokens[prv].kind == "IDENT" and tokens[prv].text == "return")):
                rb = find_matching(tokens, i, "[", "]")
                after = next_sig_same_line(tokens, rb + 1) if rb is not None else None
                inner = detokenize(tokens[i + 1:rb]) if rb is not None else ""
                if rb is not None and ";" not in inner and not (after is not None and tokens[after].kind == "IDENT"):
                    out.append(Token("OP", "{", tok.line))
                    tokens[rb] = Token("OP", "}", tokens[rb].line)
                    continue
        out.append(tok)
    return out


def pass_profile_prototypes(src: str, stats: TransformStats) -> str:
    """Silk resolves a free function only after its declaration (C order). A file-scope
    function used above its definition gets a prototype after the imports."""
    lines = src.split("\n")
    protos = []
    for li, ln in enumerate(lines):
        m = re.match(r"^((?:pub )?fn (\w+)(<'[^>]*>)?\(.*\)[^{]*?)\s*\{", ln)
        if not m or "<" in (m.group(3) or "") and "'" not in m.group(3):
            continue
        name = m.group(2)
        before = "\n".join(lines[:li])
        if re.search(rf"(?<![.\w]){name}\(", before):
            protos.append(m.group(1).rstrip() + ";")
    if not protos:
        return src
    last_import = -1
    for li, ln in enumerate(lines):
        if re.match(r"^(pub )?import ", ln):
            last_import = li
            if "{" in ln and "}" not in ln:
                k = li + 1
                while k < len(lines) and "}" not in lines[k]:
                    k += 1
                last_import = k
    stats.prototypes += len(protos)
    lines[last_import + 1:last_import + 1] = ["", "// Declared ahead of their first use (Silk resolves free functions in order)."] + protos
    return "\n".join(lines)


def _block_end(src: str, open_at: int) -> int:
    depth = 0
    k = open_at
    while k < len(src):
        if src[k] == "{":
            depth += 1
        elif src[k] == "}":
            depth -= 1
            if depth == 0:
                return k
        k += 1
    return len(src)


def pass_profile_items(src: str, stats: TransformStats) -> str:
    """Item-level rewrites: interface method receivers and defaults, `Debug` impls, and
    error structs, which live in `errors.silk` and are re-exported."""
    # Interfaces: the receiver is `self`; an original Silk default body becomes a comment.
    out = []
    pos = 0
    for m in re.finditer(r"(?m)^(pub )?interface \w+[^{]*\{", src):
        if m.start() < pos:
            continue
        end = _block_end(src, m.end() - 1)
        body = src[m.end():end]
        lines = body.split("\n")
        new_lines = []
        k = 0
        while k < len(lines):
            ln = lines[k]
            fm = re.match(r"^(\s*)((?:effect )?fn \w+(?:<[^>]*>)?\()(\w+)(: [^,)]*Self[^,)]*)(.*)$", ln)
            if fm and fm.group(3) != "self":
                ln = f"{fm.group(1)}{fm.group(2)}self{fm.group(4)}{fm.group(5)}"
            dm = re.match(r"^(\s*fn .*?\)(?: -> [^{]+?)?)\s*\{(.*)$", ln)
            if dm:
                # Collect the default body up to its closing brace.
                text = dm.group(2)
                depth = 1 + text.count("{") - text.count("}")
                body_lines = [text]
                while depth > 0 and k + 1 < len(lines):
                    k += 1
                    body_lines.append(lines[k])
                    depth += lines[k].count("{") - lines[k].count("}")
                default = "\n".join(b.strip() for b in body_lines).rstrip("}").strip()
                default = detokenize(pass_silk_statements(tokenize(default)))
                indent = re.match(r"^\s*", ln).group(0)
                new_lines.append(f"{dm.group(1)};")
                new_lines.append(f"{indent}// the original Silk default, which every impl now writes out:")
                new_lines.extend(f"{indent}//   {b}" for b in (default or "{}").split("\n"))
                stats.interface_defaults += 1
                k += 1
                continue
            if re.match(r"^\s*fn .*\)( -> .+)?\s*$", ln) and not ln.rstrip().endswith(";"):
                ln = ln.rstrip() + ";"
            new_lines.append(ln)
            k += 1
        out.append(src[pos:m.end()])
        out.append("\n".join(new_lines))
        pos = end
    out.append(src[pos:])
    src = "".join(out)
    # `impl Debug for T { .. Format.debugFields(self, "T", ..) }` -> std.fmt reflection.
    def debug_impl(m: "re.Match[str]") -> str:
        end = _block_end(src_ref[0], m.end() - 1)
        return m.group(0)
    pieces = []
    pos = 0
    for m in re.finditer(r"(?m)^impl(<[^>]*>)? Debug for ([\w<>', ]+) \{", src):
        end = _block_end(src, m.end() - 1)
        block = src[m.start():end + 1]
        if "debugFields" not in block:
            continue
        pieces.append(src[pos:m.start()])
        pieces.append(f"impl{m.group(1) or ''} Debug for {m.group(2)} {{\n"
                      f"  fn writeDebug(self: &Self, w: &mut dyn sink.Writer) -> Result<bool, IoError> {{ return writeVal(w, self); }}\n}}")
        pos = end + 1
        stats.debug_impls += 1
    pieces.append(src[pos:])
    src = "".join(pieces)
    if stats.debug_impls:
        src = src.replace("import std.fmt { Debug }", "import std.fmt { Debug, writeVal }")
    # Error structs are declared once, in errors.silk.
    for name in ERROR_VARIANTS:
        m = re.search(rf"(?m)^pub struct {name}\b[^\n]*\n", src)
        if not m:
            continue
        src = src[:m.start()] + src[m.end():]
        lines = src.split("\n")
        last = max((i for i, l in enumerate(lines) if re.match(r"^(pub )?import ", l)), default=-1)
        lines.insert(last + 1, f"pub import errors {{ {name} }}")
        src = "\n".join(lines)
        dm = re.search(rf"(?m)^impl Debug for {name} \{{", src)
        if dm:
            end = _block_end(src, dm.end() - 1)
            src = src[:dm.start()] + src[end + 2:]
    if "impl Debug" not in src and "impl<" not in src.replace("impl<'", ""):
        src = re.sub(r"(?m)^import std\.fmt \{ Debug(, writeVal)? \}\n", "", src)
        if "sink." not in src and "IoError" not in src.split("import std.io.sink", 1)[-1].split("\n", 1)[-1]:
            src = re.sub(r"(?m)^import std\.io\.sink as sink \{ IoError \}\n", "", src)
    return src


def _split_items(src: str) -> Tuple[List[str], List[Tuple[str, str]]]:
    """Split a module into its import header lines and top-level items, each item with the
    comments above it: (kind, text)."""
    lines = src.split("\n")
    header: List[str] = []
    k = 0
    pending: List[str] = []
    # Header: leading `//!`, blank lines and imports.
    while k < len(lines):
        ln = lines[k]
        if ln.startswith("//!") or ln.strip() == "" or re.match(r"^(pub |test )?import ", ln):
            header.append(ln)
            if re.match(r"^(pub )?import .*\{[^}]*$", ln):
                k += 1
                while k < len(lines) and "}" not in lines[k]:
                    header.append(lines[k])
                    k += 1
                if k < len(lines):
                    header.append(lines[k])
            k += 1
            continue
        if ln.startswith("//") and not ln.startswith("//!"):
            # A comment block belongs to the next item unless an import follows.
            j = k
            while j < len(lines) and lines[j].startswith("//"):
                j += 1
            if j < len(lines) and re.match(r"^(pub )?import ", lines[j]):
                header.extend(lines[k:j])
                k = j
                continue
        break
    items: List[Tuple[str, str]] = []
    cur: List[str] = []
    depth = 0
    kind = ""
    while k < len(lines):
        ln = lines[k]
        cur.append(ln)
        if depth == 0:
            m = re.match(r"^(?:\[\[[^\]]*\]\]\s*)?(?:pub )?(?:owned )?(struct|enum|type|const|fn|impl|interface|test)\b", ln)
            if m and not kind:
                kind = m.group(1)
        depth += ln.count("{") - ln.count("}")
        if depth <= 0 and kind and (ln.rstrip().endswith("}") or ln.rstrip().endswith(";")
                                   or ln.rstrip().endswith("};")):
            items.append((kind, "\n".join(cur)))
            cur = []
            kind = ""
            depth = 0
        k += 1
    if cur:
        items.append(("trailer", "\n".join(cur)))
    return header, items


def _item_name(kind: str, text: str) -> Optional[str]:
    code = "\n".join(l for l in text.split("\n") if not l.lstrip().startswith("//"))
    m = re.search(rf"\b{kind}\s+(\w+)", code)
    return m.group(1) if m else None


def pass_profile_order(src: str, stats: TransformStats) -> str:
    """Silk resolves types and constants in declaration order. Each item pulls the local types
    and constants it names in front of it; everything else keeps the upstream order."""
    header, items = _split_items(src)
    defs: Dict[str, int] = {}
    for idx, (kind, text) in enumerate(items):
        if kind in ("struct", "enum", "type", "const", "interface"):
            name = _item_name(kind, text)
            if name:
                defs[name] = idx
    def strip_comments(text: str) -> str:
        text = re.sub(r"//[^\n]*", "", text)
        return re.sub(r'"(?:[^"\\]|\\.)*"', '""', text)
    deps: Dict[int, List[int]] = {}
    for idx, (kind, text) in enumerate(items):
        code = strip_comments(text)
        if kind == "enum":
            # Variant names (`Text,` / `Box {` / `Number(`) are not references to types.
            head, brace, body = code.partition("{")
            code = head + brace + re.sub(r"(?<![:\w<])\s*\b\w+\s*(?=[,}({])", " ", body)
        own = _item_name(kind, text) if kind in ("struct", "enum", "type", "const", "interface") else None
        found = []
        for ident in re.findall(r"(?<![.\w])([A-Za-z_]\w*)", code):
            if ident in defs and ident != own and defs[ident] not in found:
                found.append(defs[ident])
        deps[idx] = found
    emitted: Set[int] = set()
    order: List[int] = []
    visiting: Set[int] = set()
    def emit(idx: int) -> None:
        if idx in emitted or idx in visiting:
            return
        visiting.add(idx)
        for d in deps[idx]:
            if d > idx or d not in emitted:
                if items[d][0] in ("struct", "enum", "type", "const", "interface"):
                    emit(d)
        visiting.discard(idx)
        emitted.add(idx)
        order.append(idx)
    for idx in range(len(items)):
        emit(idx)
    moved = sum(1 for pos, idx in enumerate(order) if idx != pos)
    if moved:
        stats.items_reordered += moved
    texts = [items[i][1] for i in order]
    kinds = [items[i][0] for i in order]
    # Free functions resolve in order too: a function used above its definition gets a
    # prototype just before the first item that calls it.
    before: Dict[int, List[str]] = {}
    for pos, (kind, text) in enumerate(zip(kinds, texts)):
        if kind != "fn":
            continue
        code = "\n".join(l for l in text.split("\n") if not l.lstrip().startswith("//"))
        m = re.search(r"^((?:pub )?fn (\w+)(<[^>]*>)?\([^{]*?)\s*\{", code, flags=re.M | re.S)
        if not m or (m.group(3) and "'" not in m.group(3)):
            continue
        name = m.group(2)
        for earlier in range(pos):
            if re.search(rf"(?<![.\w]){name}\(", strip_comments(texts[earlier])):
                before.setdefault(earlier, []).append(" ".join(m.group(1).split()) + ";")
                stats.prototypes += 1
                break
    result = []
    for pos, text in enumerate(texts):
        if pos in before:
            result.append("// Declared ahead of its first use: Silk resolves free functions in order.")
            result.extend(before[pos])
        result.append(text)
    return "\n".join(header + result)


def _balanced_end(text: str, start: int, open_ch: str, close_ch: str) -> int:
    """Index just past the bracket that closes the one at `start`, or -1."""
    depth = 0
    for k in range(start, len(text)):
        if text[k] == open_ch:
            depth += 1
        elif text[k] == close_ch:
            depth -= 1
            if depth == 0:
                return k + 1
    return -1


def _if_chain_to_ternary(line: str) -> str:
    m = re.search(r"(return|=|:=|=>)\s*if \(", line)
    if not m:
        # An if-expression as a call argument: `f(a, if (c) { x } else { y })`.
        m = re.search(r"([(,])\s*if \(", line)
    if not m or "else" not in line[m.end():]:
        return line
    pos = m.end() - 1
    parts: List[Tuple[str, str]] = []
    while True:
        cend = _balanced_end(line, pos, "(", ")")
        if cend < 0:
            return line
        cond = line[pos:cend]
        bm = re.match(r"\s*\{", line[cend:])
        if not bm:
            return line
        bstart = cend + bm.end() - 1
        bend = _balanced_end(line, bstart, "{", "}")
        if bend < 0:
            return line
        body = line[bstart + 1:bend - 1].strip().rstrip(";").strip()
        if "{" in body or ";" in body:
            return line
        parts.append((cond, body))
        em = re.match(r"\s*else if \(", line[bend:])
        if em:
            pos = bend + em.end() - 1
            continue
        em = re.match(r"\s*else\s*\{", line[bend:])
        if not em:
            return line
        estart = bend + em.end() - 1
        eend = _balanced_end(line, estart, "{", "}")
        if eend < 0:
            return line
        last = line[estart + 1:eend - 1].strip().rstrip(";").strip()
        if "{" in last or ";" in last:
            return line
        rest = line[eend:]
        break
    expr = " : ".join(f"{c} ? {b}" for c, b in parts) + f" : {last}"
    tail = rest.lstrip()
    if m.group(1) in ("(", ","):
        lead = m.group(1) + ("" if m.group(1) == "(" else " ")
        return _if_chain_to_ternary(line[:m.start()] + f"{lead}({expr})" + rest)
    if m.group(1) in ("return", "=", ":=") and not tail.startswith(";"):
        tail = ";" + tail
    return line[:m.start()] + f"{m.group(1)} {expr}" + tail


def _declared_names(path: Path) -> Set[str]:
    text = path.read_text(encoding="utf-8")
    names = set(re.findall(r"(?m)^\s*pub (?:owned )?(?:struct|enum|type|const|fn|interface) (\w+)", text))
    for group in re.findall(r"(?m)^pub import \w+ \{([^}]*)\}", text):
        names.update(n.strip() for n in group.split(",") if n.strip())
    return names


def pass_profile_split_imports(text: str) -> str:
    """Route imported names to `M_base` when the split module declares them."""
    if not MODULE_ROOT:
        return text
    root = Path(MODULE_ROOT)

    def route(m: "re.Match[str]") -> str:
        module, group = m.group(2), m.group(3)
        base = root / f"{module}_base.silk"
        if module.endswith("_base") or not base.exists():
            return m.group(0)
        lower = _declared_names(base)
        names = [n.strip() for n in group.split(",") if n.strip()]
        below = [n for n in names if n.split(" as ")[0].strip() in lower]
        above = [n for n in names if n not in below]
        out = []
        if below:
            out.append(f"{m.group(1)}import {module}_base {{ {', '.join(below)} }}")
        if above:
            out.append(f"{m.group(1)}import {module} {{ {', '.join(above)} }}")
        return "\n".join(out)

    return re.sub(r"(?m)^((?:pub )?)import (\w+) \{([^}]*)\}", route, text)


_PREC_TOK = re.compile(r'\s+|//[^\n]*|"(?:\\.|[^"\\])*"|\'(?:\\.|[^\'\\])*\'|@?[A-Za-z_]\w*|\d[\w.]*|==|!=|<=|>=|&&|\|\||:=|=>|->|<<|>>|[-+*/%&|^~!<>=(){}\[\],;:?.@]')
_PREC_CMP = {'==', '!=', '<=', '>=', '<', '>'}
_PREC_BIT = {'&', '|', '^'}
_PREC_STOP = {',', ';', '&&', '||', '?', ':', '=', ':=', '=>', 'return', 'if', 'while', '+=', '-=', '{', '}'}
def _operand_end(prev):
    return prev is not None and (re.match(r'[A-Za-z_\d]', prev) or prev in (')', ']'))
def fix_bitwise_precedence(text: str) -> str:
    """Silk binds `&`, `^`, `|` tighter than comparisons; C (and Silk) the other way round.
    Parenthesize the bitwise side of every comparison so Silk groups as the original Silk did."""
    toks = [(m.start(), m.end(), m.group()) for m in _PREC_TOK.finditer(text)]
    sig = [t for t in toks if not t[2].isspace() and not t[2].startswith('//')]
    n = len(sig)
    # depth and bracket matching
    match = {}; stack = []
    for i, (_, _, s) in enumerate(sig):
        if s in '([{': stack.append(i)
        elif s in ')]}' and stack:
            j = stack.pop(); match[i] = j; match[j] = i
    def is_cmp(i):
        s = sig[i][2]
        if s not in _PREC_CMP: return False
        if s in ('<', '>'):
            # generic brackets have no spaces around them
            a, b = sig[i][0], sig[i][1]
            return text[a-1:a] == ' ' and text[b:b+1] == ' '
        return True
    def is_bit(i):
        s = sig[i][2]
        if s not in _PREC_BIT: return False
        if s == '&':
            return i > 0 and _operand_end(sig[i-1][2]) and sig[i-1][2] not in ('mut', 'return')
        return True
    wraps = []
    for i in range(n):
        if not is_cmp(i): continue
        # left span
        j = i - 1; has = False
        while j >= 0:
            s = sig[j][2]
            if s in (')', ']') and j in match: 
                j = match[j] - 1; continue
            if s in ('(', '[', '{') or s in _PREC_STOP or is_cmp(j): break
            if is_bit(j): has = True
            j -= 1
        if has: wraps.append((sig[j+1][0], sig[i-1][1]))
        k = i + 1; has = False
        while k < n:
            s = sig[k][2]
            if s in ('(', '[') and k in match:
                k = match[k] + 1; continue
            if s in (')', ']', '}', '{') or s in _PREC_STOP or is_cmp(k): break
            if is_bit(k): has = True
            k += 1
        if has: wraps.append((sig[i+1][0], sig[k-1][1]))
    for a, b in sorted(set(wraps), key=lambda w: (-w[0], w[1])):
        text = text[:a] + '(' + text[a:b] + ')' + text[b:]
    return text


def pass_profile_text_post(src: str, stats: TransformStats) -> str:
    """Statement-level forms easiest on text: `return if (c) { a } else { b }` -> `?:`,
    `;` after file-scope `const`."""
    # Original Silk auto-dereferences a binding taken from `match &opt`. In Silk the binding is a reference,
    # so an `Option<&T>` field is matched by value: its payload is already a reference.
    # Array repeat `[x; N]` -> `{x, x, ...}` (Silk array literals are brace lists).
    def _repeat(m: "re.Match[str]") -> str:
        count = int(m.group(2))
        if count > 64:
            return m.group(0)
        stats.array_types_rewritten += 1
        return "{" + ", ".join([m.group(1).strip()] * count) + "}"
    src = re.sub(r"\[([^\[\];{}]+);\s*(\d+)\]", _repeat, src)
    # Single-line `if (a) { x } else if (b) { y } else { z }` value -> `(a) ? x : (b) ? y : z`.
    # An if-expression continued with `else` on following lines is joined first.
    prev = None
    while prev != src:
        prev = src
        src = re.sub(r"((?:return|=|:=|=>)[ \t]*if \([^\n]*\}[ \t]*)\n[ \t]*(else\b)", r"\1 \2", src)
    src = "\n".join(_if_chain_to_ternary(line) for line in src.split("\n"))
    # `x := s.arrayField` is const when `s` is a shared reference (compiler-bugs/
    # inferred_local_keeps_const); a typed local is a mutable copy.
    array_fields = dict(re.findall(r"\b(\w+): (\[\w+\][\w<>]+)[,;\n ]", src))
    def _typed_copy(m: "re.Match[str]") -> str:
        kind = array_fields.get(m.group(3))
        return f"{m.group(1)}var {m.group(2)}: {kind} = " if kind else m.group(0)
    src = re.sub(r"(?m)^(\s*)(\w+) := (?=[\w.]+\.(\w+);)", _typed_copy, src)
    # Original Silk `Slice.view(values, offset, length)` -> `sliceView(..)` from support.silk; an array
    # argument `&array` is lent as `array[..]`.
    src = re.sub(r"\bSlice\.view(<[^<>()]*>)?\(&(?:mut )?([\w.]+)\s*,", r"sliceView\1(\2[..],", src)
    src = re.sub(r"\bSlice\.view(<[^<>()]*>)?\(", r"sliceView\1(", src)
    # `x := try call() |> Effect.map(|v: ()| -> T { drop v; return A }) |> Effect.catch<E>(effect
    # |error: E| -> T { return B })` catches one LayoutError variant and passes the others on.
    def _catch(m: "re.Match[str]") -> str:
        ind, name, call, ok, err_type, err, caught = (m.group(k) for k in range(1, 8))
        variant = ERROR_VARIANTS.get(err_type, (err_type, True))[0]
        return (f"{ind}{name} := match {call} {{\n"
                f"{ind}  .Ok(_) => {ok},\n"
                f"{ind}  .Err(failure) => {{\n"
                f"{ind}    {err} := match failure {{\n"
                f"{ind}      .{variant}(value) => value,\n"
                f"{ind}      _ => {{ return .Err(failure); }},\n"
                f"{ind}    }};\n"
                f"{ind}    {caught}\n"
                f"{ind}  }},\n"
                f"{ind}}};")
    src = re.sub(
        r"(?m)^([ \t]*)(\w+) := try (.+?)\s*\|> Effect\.map\(\s*\|\w+: [^|]*\|\s*->\s*\w+\s*\{\s*_ := \w+;?\s*"
        r"return \.Ok\((.+?)\);?\s*\},?\s*\)\s*\|> Effect\.catch<(\w+)>\(\s*effect \|(\w+): \w+\|\s*->\s*\w+\s*\{\s*"
        r"return \.Ok\((.+?)\);?\s*\},?\s*\);",
        _catch, src)
    # Original Silk `drop expr` discards a value: `_ := expr;`.
    src = re.sub(r"(^|[{;]\s*|^\s+)drop (?!run\b)(?=[\w.(&*])", r"\1_ := ", src, flags=re.M)
    # A decimal literal above i64's range needs an unsigned suffix (C0012 otherwise).
    src = re.sub(r"(?<![\w.])(\d{19,20})(?![\w.])",
                 lambda m: m.group(1) + "u64" if int(m.group(1)) > 9223372036854775807 else m.group(1), src)
    ref_fields = set(re.findall(r"\b(\w+)\s*:\s*Option<&", src))
    for name in ref_fields:
        n = len(re.findall(rf"match &(self\.)?{name}\b", src))
        if n:
            src = re.sub(rf"match &((?:self\.)?{name})\b", r"match \1", src)
            stats.deref_rewrites += n
    src = re.sub(r"(return|=|:=|=>)\s*if \((.+?)\) \{ ([^{}]+?) \} else \{ ([^{}]+?) \}(;?)[ \t]*$",
                 lambda m: f"{m.group(1)} ({m.group(2)}) ? {m.group(3).rstrip(';').strip()} : {m.group(4).rstrip(';').strip()}"
                 + (";" if m.group(1) in ("return", "=", ":=") else m.group(5)),
                 src, flags=re.M)
    src = re.sub(r"^((?:pub )?const \w+\s*(?::[^=]+)?=[^;\n]+?)\s*$", r"\1;", src, flags=re.M)
    # A fixed array lent as a slice: `&labels` -> `labels[..]` for locals `labels: [N]T`.
    # Scoped per top-level item, so a list of the same name in another function stays `&mut name`.
    chunks = re.split(r"(?m)^(?=\S)", src)
    for ci, chunk in enumerate(chunks):
        for name in set(re.findall(r"(?m)^\s*(?:var )?(\w+): \[\w+\][\w<>]+ = ", chunk)):
            chunk = re.sub(rf"&(?:mut )?{name}\b(?![.\[(\w])", f"{name}[..]", chunk)
        chunks[ci] = chunk
    src = "".join(chunks)
    # `Intrinsic.replace(place, value)` is std.mem.ops `replace(&mut place, value)`.
    src = re.sub(r"\bIntrinsic\.replace\((?:&mut )?", "replace(&mut ", src)
    # Original Silk lends a reference parameter again with `&mut name`; in Silk the parameter already
    # is the reference.
    out_lines = []
    ref_params: Set[str] = set()
    for line in src.split("\n"):
        m = re.match(r"^\s*(?:pub )?(?:unsafe )?fn \w+[^(]*\((.*?)\)\s*(?:->[^{]*)?(\{.*)?$", line)
        head, body = "", line
        if m:
            ref_params = set(re.findall(r"(\w+): &", m.group(1))) - {"self"}
            head, body = (line[: m.start(2)], line[m.start(2):]) if m.group(2) else (line, "")
        if ref_params and body:
            for name in ref_params:
                body = re.sub(rf"(?<![&\w])&(?:mut )?{name}\b(?![.\[(\w])", name, body)
        out_lines.append(head + body)
    src = "\n".join(out_lines)
    # Silk calls take no trailing comma: `f(a,\n  b,\n)` -> `f(a,\n  b\n)`.
    src = re.sub(r",(\s*)\)", r"\1)", src)
    return src


PROFILE_IMPORTS: Dict[str, Optional[str]] = {
    "silk.collections.list": "import list { List }",
    "silk.mem.allocator": "import std.mem.allocator { AllocRef }\nimport errors { LayoutError, Unit }",
    "silk.core.equal": "import support { Equal }",
    "silk.core.reflect": None,
    "silk.core.effect": None,
    "silk.testing.testing": None,
    "silk.collections.hash": "import support { Hash }",
    "silk.collections.slice": None,
    "silk.geometry.point": "import support { Point2 }",
    "silk.geometry.size": "import support { Size2 }",
    "silk.geometry.insets": "import support { Insets }",
    "silk.geometry.corners": "import support { Corners }",
    "silk.color.rgba": "import support { Rgba }",
    "silk.text.format": "import std.fmt { Debug }",
    "silk.io.writer": "import std.io.sink as sink { IoError }",
    "silk.text.string": "import support { String }",
}


def apply_profile_imports() -> None:
    SILK_IMPORT_MAP.update(PROFILE_IMPORTS)


def collect_manual_checklist(tokens: Sequence[Token], stats: TransformStats) -> None:
    # The css-layout profile rewrites these forms itself; listing them would be noise.
    _profiled = PROFILE == "css-layout"
    """Scan translated tokens (ignoring comments/strings) and record remaining manual spots."""
    n = len(tokens)
    for i, tok in enumerate(tokens):
        if tok.kind in TRIVIA_KINDS or tok.kind in ("STR", "BYTE_STR", "CHAR"):
            if tok.kind == "LINE_COMMENT" and "TODO(silk->silk)" in tok.text:
                stats.add_manual("todo_imports", tok.line)
            continue

        # Multi-error `! A | B`
        if tok.kind == "OP" and tok.text == "!":
            prv = prev_sig(tokens, i)
            if prv is not None and (
                (tokens[prv].kind == "IDENT" and tokens[prv].text not in ("return", "if", "while"))
                or (tokens[prv].kind == "OP" and tokens[prv].text in (")", ">", "]"))
            ):
                k = i + 1
                while k < n and not (tokens[k].kind == "OP" and tokens[k].text in ("{", "?", ";")):
                    if tokens[k].kind == "OP" and tokens[k].text == "|":
                        stats.add_manual("multi_error_union", tok.line)
                        break
                    k += 1

        # Allocator effect `? &mut Allocator` or `OutOfMemoryError`
        if tok.kind == "IDENT" and tok.text in ("Allocator", "OutOfMemoryError"):
            _profiled or stats.add_manual("allocator_effect_to_allocref", tok.line)

        # `effect fn`
        if tok.kind == "IDENT" and tok.text == "effect":
            nxt = next_sig(tokens, i + 1)
            if nxt is not None and tokens[nxt].kind == "IDENT" and tokens[nxt].text == "fn":
                _profiled or stats.add_manual("effect_fn_review", tok.line)

        # `if let` / `while let`
        if tok.kind == "IDENT" and tok.text in ("if", "while"):
            nxt = next_sig(tokens, i + 1)
            if nxt is not None and tokens[nxt].kind == "IDENT" and tokens[nxt].text == "let":
                stats.add_manual("if_or_while_let", tok.line)

        # Original Silk `List<T>.` / `Bytes.` / `Slice.`
        if tok.kind == "IDENT" and tok.text in ("List", "Bytes", "Slice"):
            nxt = next_sig_same_line(tokens, i + 1)
            if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text in ("<", "."):
                _profiled or stats.add_manual("silk_collections_api", tok.line)

        # `drop expr`
        if tok.kind == "IDENT" and tok.text == "drop":
            prv = prev_sig(tokens, i)
            if prv is None or not (tokens[prv].kind == "IDENT" and tokens[prv].text == "fn"):
                _profiled or stats.add_manual("silk_drop_stmt", tok.line)

        # `Intrinsic.` / `Pointer.`
        if tok.kind == "IDENT" and tok.text in ("Intrinsic", "Pointer"):
            nxt = next_sig_same_line(tokens, i + 1)
            if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text == ".":
                stats.add_manual("silk_intrinsic_or_pointer", tok.line)

        # `return match` yielding string literals (Stage 0 Silk requires `match ... { A => { return "..."; }, }` for 16-byte str)
        if tok.kind == "IDENT" and tok.text == "return":
            nxt = next_sig_same_line(tokens, i + 1)
            if nxt is not None and tokens[nxt].kind == "IDENT" and tokens[nxt].text == "match":
                # Find `{` of match block
                k = nxt + 1
                while k < n and not (tokens[k].kind == "OP" and tokens[k].text == "{"):
                    k += 1
                if k < n:
                    rb = find_matching(tokens, k, "{", "}")
                    if rb is not None:
                        m = k + 1
                        while m < rb:
                            if tokens[m].kind == "OP" and tokens[m].text == "=>":
                                arm = next_sig(tokens, m + 1)
                                if arm is not None and tokens[arm].kind == "STR":
                                    stats.add_manual("match_expr_str_return", tok.line)
                                    break
                            m += 1

        # Remaining unconverted original Silk struct literals `TypeName { ... }` (excluding fn return types / decl headers)
        if tok.kind == "IDENT" and tok.text[:1].isupper() and tok.text not in ("Self", "Option", "Result"):
            nxt = next_sig_same_line(tokens, i + 1)
            if nxt is not None and tokens[nxt].kind == "OP" and tokens[nxt].text == "{":
                prv = prev_sig(tokens, i)
                is_header = prv is not None and (
                    (tokens[prv].kind == "IDENT" and tokens[prv].text in ("struct", "enum", "impl", "for", "interface", "mut", "import"))
                    or (tokens[prv].kind == "OP" and tokens[prv].text in ("->", "!", "?", "|", "&", "."))
                )
                if not is_header:
                    _profiled or stats.add_manual("silk_struct_literal", tok.line)


def pass_silk_statements(tokens: List[Token]) -> List[Token]:
    """Spell the passes' `x := e;` and `_ := e;` as the Silk statements `var x = e` and `_ = e`."""
    out: List[Token] = []
    for i, tok in enumerate(tokens):
        if tok.kind == "OP" and tok.text == ":=":
            name = len(out) - 1
            while out[name].kind == "WS":
                name -= 1
            if out[name].text != "_":
                out[name:name] = [Token("IDENT", "var", tok.line), Token("WS", " ", tok.line)]
            out.append(Token("OP", "=", tok.line))
            continue
        if tok.kind == "OP" and tok.text == ";":
            after = i + 1
            while after < len(tokens) and tokens[after].kind in ("WS", "LINE_COMMENT"):
                after += 1
            if after == len(tokens) or tokens[after].kind == "NEWLINE" or tokens[after].text == "}":
                continue
        out.append(tok)
    return out


def translate_silk_to_silk(src: str, snake_imports: bool = True) -> Tuple[str, TransformStats]:
    """Run all deterministic original Silk -> Silk passes on `src` and return `(silk_src, stats)`."""
    stats = TransformStats()
    profile = PROFILE == "css-layout"
    f32_literals = profile and not re.search(r"\bf64\b", src)
    if profile:
        apply_profile_imports()
        src = pass_profile_text_pre(src)
    tokens = tokenize(src)
    # The profile turns every `.length` that is not a call into `.len`: a struct field named
    # `length` then fails to compile and is fixed by hand, never silently.
    declares_length = detect_struct_length_field(tokens)
    has_length_field = declares_length and not profile

    tokens = pass_imports(tokens, stats, snake_imports=snake_imports)
    tokens = pass_strip_impl_copy(tokens, stats)
    # Under the profile, `self.length` stays a field when the file declares one.
    tokens = pass_basic_tokens(tokens, stats, has_length_field=has_length_field,
                               self_length_field=declares_length and profile)
    tokens = pass_option_result(tokens, stats)
    if profile:
        tokens = pass_profile_num(tokens, stats)
    tokens = pass_numeric_ops(tokens, stats)
    tokens = pass_struct_literals(tokens, stats)
    tokens = pass_let_bindings(tokens, stats)
    tokens = pass_if_while_parens(tokens, stats)
    tokens = pass_match_commas_and_semicolons(tokens, stats)
    if profile:
        tokens = pass_profile_effects(tokens, stats)
        tokens = pass_profile_tokens_post(tokens, stats, f32_literals)
        text = pass_profile_text_post(detokenize(tokens), stats)
        text = pass_profile_equal(text, stats)
        text = pass_profile_items(text, stats)
        extra = []
        if stats.profile_num_names:
            extra.append("import num { " + ", ".join(sorted(stats.profile_num_names)) + " }")
        if "AllocRef" in text and "import std.mem.allocator" not in text:
            extra.append("import std.mem.allocator { AllocRef }")
        if re.search(r"(?<![.\w@])trap\(", text) and "trap }" not in text:
            extra.append("import support { trap }")
        if re.search(r"(?<![.\w])replace\(&mut ", text) and "std.mem.ops" not in text:
            extra.append("import std.mem.ops { replace }")
        if re.search(r"(?<![.\w])sliceView\b", text) and "sliceView }" not in text:
            extra.append("import support { sliceView }")
        if "makeSystemAllocator()" in text and "std.mem.system" not in text:
            extra.append("import std.mem.system { makeSystemAllocator }")
        if re.search(r"(?<![.\w])expect\(", text) and "import testing" not in text:
            extra.append("import testing { expect, Runner }")
        if "LayoutError" in text and "import errors" not in text:
            extra.append("import errors { LayoutError, Unit }")
        if extra:
            lines = text.split("\n")
            last_import = -1
            for li, ln in enumerate(lines):
                if re.match(r"^(pub )?import ", ln) or (last_import >= 0 and li == last_import + 1 and ln.startswith("  ")):
                    last_import = li
                    # A multi-line `{ .. }` import continues to its closing brace.
                    if "{" in ln and "}" not in ln:
                        k = li + 1
                        while k < len(lines) and "}" not in lines[k]:
                            k += 1
                        last_import = k
            lines[last_import + 1:last_import + 1] = extra
            text = "\n".join(lines)
        text = pass_profile_split_imports(text)
        text = fix_bitwise_precedence(text)
        text = pass_profile_order(text, stats)
        if stats.tests:
            module = Path(CURRENT_SOURCE).stem if CURRENT_SOURCE else "module"
            runner = "run" + "".join(w[:1].upper() + w[1:] for w in module.split("_"))
            text = text.rstrip("\n") + "\n\n/// The tests of this file, in source order.\n"
            text += f"pub fn {runner}(runner: &mut Runner) {{\n"
            for t in stats.tests:
                text += f'  runner.check("{t}", {t}());\n'
            text += "}\n"
        tokens = tokenize(text)

    # Insert exact `import std.num { ... }` after file-level `//!` comments (never after `///` item docs!)
    if stats.std_num_fns_used:
        ins_at = 0
        while ins_at < len(tokens):
            tk = tokens[ins_at]
            if tk.kind in ("WS", "NEWLINE"):
                ins_at += 1
            elif tk.kind == "LINE_COMMENT" and tk.text.startswith("//!"):
                ins_at += 1
            elif tk.kind == "BLOCK_COMMENT":
                ins_at += 1
            else:
                break
        syms = ", ".join(sorted(stats.std_num_fns_used))
        imp_toks = tokenize(f"import std.num {{ {syms} }}\n")
        tokens = tokens[:ins_at] + imp_toks + tokens[ins_at:]

    tokens = pass_silk_statements(tokens)
    collect_manual_checklist(tokens, stats)
    return detokenize(tokens), stats


def format_checklist(label: str, stats: TransformStats) -> str:
    lines = [
        f"=== {label} ===",
        (
            f"  Rewrites ({stats.total_rewrites()}): "
            f"imports={stats.imports_rewritten}/{stats.imports_dropped}drop, "
            f"b\"\"={stats.byte_strings}, let={stats.let_bindings}, "
            f"union->enum={stats.unions_to_enums}, svc->iface={stats.services_to_interfaces}, "
            f"Copy={stats.impl_copy_stripped}, move={stats.moves_stripped}, "
            f"Opt/Res={stats.option_result_rewrites}, num={stats.numeric_rewrites}, "
            f"structLit={stats.struct_literals_rewritten}, "
            f"if/while()={stats.if_while_parens}, semi={stats.semicolons_added}, "
            f"match,={stats.match_commas}"
        ),
    ]
    if not stats.manual_spots:
        lines.append("  Manual checklist: NONE (clean mechanical pass!)")
    else:
        lines.append("  Manual checklist:")
        descriptions = {
            "multi_error_union": "Multi-error `! A | B` -> unify into single Silk error enum",
            "allocator_effect_to_allocref": "`? &mut Allocator` / `OutOfMemoryError` -> `AllocRef` + `Result<..., AllocError>`",
            "effect_fn_review": "`effect fn` -> plain `fn` if allocator-only",
            "if_or_while_let": "`if let` / `while let` -> rewrite to `match`",
            "silk_collections_api": "`List<T>.` / `Bytes.` / `Slice.` -> `Vec<T>` / `ByteBuf` / `&[T]` methods",
            "silk_struct_literal": "`Type { f: v }` -> `{ .f = v }` or `(Type){ .f = v }`",
            "silk_drop_stmt": "`drop x` -> remove (Silk uses automatic NLL Drop)",
            "silk_intrinsic_or_pointer": "`Intrinsic.` / `Pointer.` -> raw pointers / `std.encoding.endian`",
            "todo_imports": "`TODO(silk->silk)` unmapped imports",
            "length_field_collision": "`.length` kept due to struct `length:` field (check slice vs field)",
            "match_expr_str_return": "`return match` yielding `str` -> rewrite arms to `match { A => { return \"...\"; }, }` (Stage 0 fat-ptr match caveat)",
        }
        for cat in sorted(stats.manual_spots.keys()):
            lns = stats.manual_spots[cat]
            sample = ", ".join(str(x) for x in lns[:6])
            if len(lns) > 6:
                sample += f", ... (+{len(lns) - 6} more)"
            desc = descriptions.get(cat, cat)
            lines.append(f"    - [{len(lns):>3}] {desc} (lines: {sample})")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Built-in self-test
# ---------------------------------------------------------------------------

def run_self_test() -> int:
    sample = '''//! Doc comment mentioning let mut x = b"keep" and Option<u32>.some(1) and usize.ZERO
/* Block comment: union Foo, service Bar, impl Copy for Baz {} */
import silk.core.option { Option }
import silk.core.ownership { Copy }
import silk.num.usize
import silk.num.u64
import silk.collections.list { List }
import semantic.Target { Target }

/// An expression enum.
pub union Expr {
  Lit { val: u64 },
}

pub service Logger {
  fn log(self: &mut Self, msg: &[u8]) -> ()
}

pub struct Pair {
  pub a: u32,
  pub b: [u8; 32],
}

impl Copy for Pair {}

fn makePair(a: u32) -> Pair {
  return Pair { a: a, b: [0; 32] }
}

fn demo(bytes: &[u8], x: u32) -> Option<usize> {
  // comment: let y = b"untouched"
  let msg = "literal containing let mut z = b\\"raw\\" and usize.ONE"
  let tag = b"hello"
  let mut i = usize.ZERO
  let n: usize = bytes.length
  while i < n {
    let v = u64.bitOr(u64.shiftLeft(u32.toU64(x), 8), u64.rotateLeft(1, 13))
    if i == usize.MAX {
      return Option<usize>.none()
    }
    i = i + usize.ONE
  }
  return Option<usize>.some(move i)
}

fn retUnit(p: &mut u32) -> () {
  if p.* == 0 { return () }
  return ()
}
'''
    failures: List[str] = []

    def check(ok: bool, what: str) -> None:
        if not ok:
            failures.append(what)

    silk, stats = translate_silk_to_silk(sample)

    # Verify comments & string literals were NEVER modified
    check('//! Doc comment mentioning let mut x = b"keep" and Option<u32>.some(1) and usize.ZERO' in silk, '\'//! Doc comment mentioning let mut x = b"keep" and Option<u32>.some(1) and usize.ZERO\' in silk')
    check('/* Block comment: union Foo, service Bar, impl Copy for Baz {} */' in silk, "'/* Block comment: union Foo, service Bar, impl Copy for Baz {} */' in silk")
    check('// comment: let y = b"untouched"' in silk, '\'// comment: let y = b"untouched"\' in silk')
    check('var msg = "literal containing let mut z = b\\"raw\\" and usize.ONE"\n' in silk, "string in a declaration")

    # Verify core rewrites
    check("import silk.core.option" not in silk, '"import silk.core.option" not in silk')
    check("import silk.core.ownership" not in silk, '"import silk.core.ownership" not in silk')
    check("import list { List }" in silk, '"import std.collections.vec { Vec }" in silk')
    check("import semantic.target { Target }" in silk, '"import semantic.target { Target }" in silk')
    check("import std.num { rotl64 }\n" in silk, '"import std.num { rotl64 }\\n" in silk')
    check(silk.index("import std.num { rotl64 }") < silk.index("/// An expression enum."), 'silk.index("import std.num { rotl64 }") < silk.index("/// An expression enum.")')
    check("pub enum Expr {" in silk, '"pub enum Expr {" in silk')
    check("pub interface Logger {" in silk, '"pub interface Logger {" in silk')
    check("impl Copy for Pair" not in silk, '"impl Copy for Pair" not in silk')
    check("pub b: [32]u8," in silk, '"pub b: [32]u8," in silk')
    check("return Pair { .a = a, .b = {" + ", ".join(["0"] * 32) + "} }\n" in silk, "array repeat")
    check('var tag = "hello"\n' in silk, "byte string declaration")
    check("var i = (usize)0\n" in silk, "zero constant declaration")
    check("var n: usize = bytes.len\n" in silk, "typed declaration")
    check("while (i < n) {" in silk, '"while (i < n) {" in silk')
    check("if (i == USIZE_MAX) {" in silk, '"if (i == ~(usize)0) {" in silk')
    check("return .None\n" in silk, '"return .None" in silk')
    check("return .Some(i)\n" in silk, '"return .Some(i)" in silk')
    check("((@cast<u64>(x) << 8) | rotl64(1, 13))" in silk, '"(((u64)x << 8) | rotl64(1, 13))" in silk')
    check("fn retUnit(p: &mut u32) {" in silk, '"fn retUnit(p: &mut u32) {" in silk')
    check("if (*p == 0) { return }" in silk, '"if (*p == 0) { return }" in silk')
    check(";" not in silk, "statements end at line breaks")
    check(stats.total_rewrites() > 30, 'stats.total_rewrites() > 30')
    if failures:
        for what in failures:
            print("self-test FAILED:", what)
        print(silk)
        raise AssertionError(f"{len(failures)} self-test checks failed")

    print(f"silk_to_silk.py self-test PASSED ({stats.total_rewrites()} rewrites verified)")
    return 0


# ---------------------------------------------------------------------------
# CLI entrypoint
# ---------------------------------------------------------------------------

def prepare_plan_slice(slice_src: str, upstream_src: str) -> str:
    """A plan slice (plan/slices/M.silk) lists its target-module imports as `// import M { .. }`
    comments and has no stdlib imports. Turn those comments into imports and add the upstream
    file's stdlib imports and the local imports whose names the slice uses."""
    body = "\n".join(l for l in slice_src.splitlines() if not l.startswith("//"))
    have = set(n.strip() for g in re.findall(r"^// import \w+ \{(.*)\}", slice_src, re.M) for n in g.split(","))
    std: List[str] = []
    local: List[str] = []
    for line in upstream_src.splitlines():
        if line.startswith("import silk.") or line.startswith("import properties."):
            std.append(line)
            continue
        m = re.match(r"import (\w+) \{(.*)\}", line)
        if m:
            names = [n.strip() for n in m.group(2).split(",")
                     if n.strip() and n.strip() not in have
                     and re.search(r"\b" + re.escape(n.strip().split(" as ")[0]) + r"\b", body)]
            if names:
                local.append(f"import {m.group(1)} {{ {', '.join(names)} }}")
    out = [("import " + m.group(1)) if (m := re.match(r"// import (\w+ \{.*\})$", l)) else l
           for l in slice_src.splitlines()]
    return "\n".join(std + local) + "\n" + "\n".join(out) + "\n"


def main(argv: Sequence[str]) -> int:
    global CURRENT_SOURCE
    parser = argparse.ArgumentParser(description="Mechanical the original Silk -> Silk pre-translator.")
    parser.add_argument("input", nargs="?", help="Input .silk file or directory")
    parser.add_argument("-o", "--output", help="Output .silk file or directory (default: stdout for single file)")
    parser.add_argument("--no-snake-imports", action="store_true", help="Do not snake_case project module imports")
    parser.add_argument("--dry-run", action="store_true", help="Run translation & print checklist without writing files")
    parser.add_argument("--quiet", action="store_true", help="Suppress checklist output")
    parser.add_argument("--self-test", action="store_true", help="Run built-in unit self-test and exit")
    parser.add_argument("--upstream", help="With a plan slice as input: the upstream .silk file it was cut "
                        "from, whose stdlib and local imports the slice needs")
    parser.add_argument("--module-root", help="Directory of ported .silk modules, for `_base` import routing "
                        "(default: the output file's directory)")
    args = parser.parse_args(argv)
    global MODULE_ROOT
    if args.module_root:
        MODULE_ROOT = args.module_root
    elif args.output and args.output.endswith(".silk"):
        MODULE_ROOT = str(Path(args.output).parent)

    if args.self_test:
        return run_self_test()

    if not args.input:
        parser.error("input file or directory is required (or pass --self-test)")

    in_path = Path(args.input)
    if not in_path.exists():
        print(f"error: path does not exist: {in_path}", file=sys.stderr)
        return 1

    snake_imports = not args.no_snake_imports

    if in_path.is_file():
        src = in_path.read_text(encoding="utf-8")
        if args.upstream:
            src = prepare_plan_slice(src, Path(args.upstream).read_text(encoding="utf-8"))
        CURRENT_SOURCE = str(in_path)
        silk, stats = translate_silk_to_silk(src, snake_imports=snake_imports)
        if not args.dry_run:
            if args.output:
                out_path = Path(args.output)
                out_path.parent.mkdir(parents=True, exist_ok=True)
                out_path.write_text(silk, encoding="utf-8")
            else:
                sys.stdout.write(silk)
        if not args.quiet:
            print(format_checklist(str(in_path), stats), file=sys.stderr)
        return 0

    # Directory mode
    if not args.output and not args.dry_run:
        parser.error("-o/--output directory is required when input is a directory (or pass --dry-run)")

    original_files = sorted(in_path.rglob("*.silk"))
    if not original_files:
        print(f"warning: no .silk files found under {in_path}", file=sys.stderr)
        return 0

    total_files = 0
    total_lines = 0
    total_rewrites = 0
    out_root = Path(args.output) if args.output else None

    for sf in original_files:
        rel = sf.relative_to(in_path)
        out_name = camel_to_snake(sf.stem) + ".silk"
        src = sf.read_text(encoding="utf-8")
        CURRENT_SOURCE = str(sf)
        silk, stats = translate_silk_to_silk(src, snake_imports=snake_imports)
        total_files += 1
        total_lines += src.count("\n") + 1
        total_rewrites += stats.total_rewrites()

        if not args.dry_run and out_root is not None:
            dest = out_root / rel.parent / out_name
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_text(silk, encoding="utf-8")
        if not args.quiet:
            print(format_checklist(str(rel), stats), file=sys.stderr)

    if not args.quiet:
        print(
            f"\nSummary: {total_files} files, {total_lines} lines, {total_rewrites} mechanical rewrites.",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv[1:]))
