#!/usr/bin/env python3
"""Generates the reader scenarios of scenarios.py as an original Silk oracle and as cases.silk.

1. Copy the original Silk screen_reader module somewhere outside the repository, point
   its silk.toml dependencies at the original accesskit packages, and add to
   its src/tests.silk a test that runs `oracle.runAll`.
2. python3 gen.py original > <copy>/src/oracle.silk
3. silk test --ignore-warnings > out.txt 2>&1 (lines starting with @@ are the
   the original Silk reader's answers: scenario|step|speech # requests #mode)
4. python3 gen.py silk out.txt > ../cases.silk
"""
import sys, copy
from scenarios import SCENARIOS

FLAG_PROPS = ['hidden', 'required', 'disabled', 'readOnly', 'modal', 'visited', 'atomic']

def bounds(spec):
    if 'row' not in spec: return None
    row = spec['row']; x = spec.get('x', 0.0)
    w = spec.get('w')
    if w is None:
        text = spec.get('value') or spec.get('label') or ''
        w = 8.0 * len(text.encode()) if spec['role'] in ('Label', 'TextRun') else 120.0
    top = row * 20.0
    return (float(x), top, float(x) + float(w), top + 16.0)

def original_str(s):
    return '"' + s.replace('\\', '\\\\').replace('"', '\\"') + '"'

silk_str = original_str

def original_node(nid, spec):
    o = []
    o.append(f'  let mut n{nid} = Node.make(Role.{spec["role"]})')
    for k, m in (('label', 'setLabel'), ('value', 'setValue'), ('description', 'setDescription'), ('placeholder', 'setPlaceholder')):
        if k in spec: o.append(f'  run n{nid}.{m}({original_str(spec[k])})')
    for k, m in (('level', 'setLevel'), ('pos', 'setPositionInSet'), ('size', 'setSizeOfSet'), ('rows', 'setRowCount'), ('cols', 'setColumnCount')):
        if k in spec: o.append(f'  run n{nid}.{m}({spec[k]})')
    if 'toggled' in spec: o.append(f'  run n{nid}.setToggled(Toggled.{spec["toggled"]})')
    if 'expanded' in spec: o.append(f'  run n{nid}.setExpanded({str(spec["expanded"]).lower()})')
    if 'selected' in spec: o.append(f'  run n{nid}.setSelected({str(spec["selected"]).lower()})')
    if 'live' in spec: o.append(f'  run n{nid}.setLive(Live.{spec["live"]})')
    if 'invalid' in spec: o.append(f'  run n{nid}.setInvalid(Invalid.True)')
    for f in FLAG_PROPS:
        if spec.get(f):
            m = 'setLiveAtomic' if f == 'atomic' else 'set' + f[0].upper() + f[1:]
            o.append(f'  n{nid}.{m}()')
    for act in spec.get('actions', []):
        o.append(f'  n{nid}.addAction(Action.{act})')
    for act in spec.get('childActions', []):
        o.append(f'  n{nid}.addChildAction(Action.{act})')
    if 'labelledBy' in spec:
        ids = ', '.join(f'NodeId.of({i})' for i in spec['labelledBy'])
        o.append(f'  run n{nid}.setLabelledBy(&[{ids}])')
    if 'active' in spec: o.append(f'  run n{nid}.setActiveDescendant(NodeId.of({spec["active"]}))')
    if 'lengths' in spec: o.append(f'  run n{nid}.setCharacterLengths(&[{", ".join(str(x) for x in spec["lengths"])}])')
    if 'words' in spec: o.append(f'  run n{nid}.setWordStarts(&[{", ".join(str(x) for x in spec["words"])}])')
    b = bounds(spec)
    if b: o.append(f'  run n{nid}.setBounds(Rect.make({b[0]}, {b[1]}, {b[2]}, {b[3]}))')
    for c in spec.get('kids', []):
        o.append(f'  run n{nid}.pushChild(NodeId.of({c}))')
    o.append(f'  run update.push(NodeId.of({nid}), move n{nid})')
    return o

def silk_node(nid, spec):
    o = []
    o.append(f'  var n{nid} = Node.make(a, Role.{spec["role"]})')
    for k, m in (('label', 'setLabel'), ('value', 'setValue'), ('description', 'setDescription'), ('placeholder', 'setPlaceholder')):
        if k in spec: o.append(f'  try n{nid}.{m}({silk_str(spec[k])})')
    for k, m in (('level', 'setLevel'), ('pos', 'setPositionInSet'), ('size', 'setSizeOfSet'), ('rows', 'setRowCount'), ('cols', 'setColumnCount')):
        if k in spec: o.append(f'  try n{nid}.{m}({spec[k]})')
    if 'toggled' in spec: o.append(f'  try n{nid}.setToggled(Toggled.{spec["toggled"]})')
    if 'expanded' in spec: o.append(f'  try n{nid}.setExpanded({str(spec["expanded"]).lower()})')
    if 'selected' in spec: o.append(f'  try n{nid}.setSelected({str(spec["selected"]).lower()})')
    if 'live' in spec: o.append(f'  try n{nid}.setLive(Live.{spec["live"]})')
    if 'invalid' in spec: o.append(f'  try n{nid}.setInvalid(Invalid.True)')
    for f in FLAG_PROPS:
        if spec.get(f):
            m = 'setLiveAtomic' if f == 'atomic' else 'set' + f[0].upper() + f[1:]
            o.append(f'  n{nid}.{m}()')
    for act in spec.get('actions', []):
        o.append(f'  n{nid}.addAction(Action.{act})')
    for act in spec.get('childActions', []):
        o.append(f'  n{nid}.addChildAction(Action.{act})')
    if 'labelledBy' in spec:
        ids = spec['labelledBy']
        o.append(f'  var by{nid}: [{len(ids)}]u64 = {{ {", ".join(str(i) for i in ids)} }}')
        o.append(f'  try n{nid}.setLabelledBy(by{nid}[..])')
    if 'active' in spec: o.append(f'  try n{nid}.setActiveDescendant({spec["active"]})')
    if 'lengths' in spec:
        l = spec['lengths']
        o.append(f'  var lengths{nid}: [{len(l)}]u8 = {{ {", ".join(str(x) for x in l)} }}')
        o.append(f'  try n{nid}.setCharacterLengths(lengths{nid}[..])')
    if 'words' in spec:
        l = spec['words']
        o.append(f'  var words{nid}: [{len(l)}]u8 = {{ {", ".join(str(x) for x in l)} }}')
        o.append(f'  try n{nid}.setWordStarts(words{nid}[..])')
    b = bounds(spec)
    if b: o.append(f'  try n{nid}.setBounds(Rect.make({b[0]}, {b[1]}, {b[2]}, {b[3]}))')
    kids = spec.get('kids', [])
    if kids:
        o.append(f'  var kids{nid}: [{len(kids)}]u64 = {{ {", ".join(str(c) for c in kids)} }}')
        o.append(f'  try n{nid}.setChildren(kids{nid}[..])')
    o.append(f'  try update.push({nid}, n{nid})')
    return o

MODS = {'shift': 1, 'control': 2, 'alt': 4, 'meta': 8}

def mods_value(mods):
    v = 0
    for m in mods.split('+') if mods else []:
        v |= MODS[m]
    return v

def expand(scenario):
    """Yields (kind, data) steps with page states resolved."""
    page = copy.deepcopy(scenario['page'])
    out = []
    for step in scenario['steps']:
        kind = step[0]
        if kind == 'full':
            focus = step[1]
            for nid, changes in (step[2] if len(step) > 2 else {}).items():
                page[nid].update(changes)
            out.append(('update', focus, copy.deepcopy(sorted(page.items())), True))
        elif kind == 'set':
            focus = step[1]
            nodes = []
            for nid, changes in step[2].items():
                if changes is None:
                    continue
                if nid not in page:
                    page[nid] = {}
                for k, v in changes.items():
                    if v is None: page[nid].pop(k, None)
                    else: page[nid][k] = v
                nodes.append((nid, copy.deepcopy(page[nid])))
            out.append(('update', focus, nodes, False))
        else:
            out.append(step)
    return out

def gen_original():
    o = []
    o.append('''//! Generated oracle scenarios: prints what the reader says.
import accesskit.lib { ActionRequest, Node, NodeId, Role, Action, TreeInfo, TreeUpdate, Toggled, Live, Rect, Invalid }
import reader { Reader, Utterance }
import flavor { Flavor, appendNumber }
import silk.num.u64
import command { Command, Kind }
import silk.collections.list { List }
import silk.core.option { Option }
import silk.core.effect { Effect }
import silk.mem.allocator { Allocator, OutOfMemoryError }
import silk.num.usize
import silk.text.string { String }
import silk.testing.testing { Testing, AssertionError }
import silk.io.writer_native { StderrWriter }

effect fn heard(reader: &mut Reader, out: &mut String) -> ()
  ! OutOfMemoryError
  ? &mut Allocator {
  let mut said = List<Utterance>.make()
  run reader.takeSpeech(&mut said)
  let mut i: usize = 0
  let mut first = true
  while i < said.length() {
    let u = &said.asSlice()[i]
    if !first {
      run out.append(" | ")
    }
    first = false
    if String.byteLength(u.text.view()) == 0 {
      run out.append("<stop>")
    } else {
      if !u.interrupt {
        run out.append("~")
      }
      run out.append(u.text.view())
    }
    i = i + 1
  }
}

effect fn requests(reader: &mut Reader, out: &mut String) -> ()
  ! OutOfMemoryError
  ? &mut Allocator {
  let mut list = List<ActionRequest>.make()
  run reader.takeRequests(&mut list)
  let mut i: usize = 0
  while i < list.length() {
    let r = &list.asSlice()[i]
    if i > 0 {
      run out.append(", ")
    }
    run out.append(match r.action {
      Action.Focus => "Focus"
      Action.Click => "Click"
      Action.ScrollIntoView => "Scroll"
      _ => "Other"
    })
    run out.append(" ")
    run appendNumber(&mut out, u64.toUsize(r.targetNode.value))
    i = i + 1
  }
}

effect fn emit(case: string, step: usize, text: string) -> ()
  ! OutOfMemoryError
  ? &mut Allocator {
  StderrWriter.print("@@{}|{}|{}\\n", &.(case, step, text))
}
''')
    for name, sc in SCENARIOS.items():
        steps = expand(sc)
        for si, st in enumerate(steps):
            o.append(f'effect fn {name}Step{si}(r: &mut Reader) -> ()\n  ! OutOfMemoryError\n  ? &mut Allocator {{')
            o.append(f'  let mut out = String.make()')
            kind = st[0]
            if kind == 'update':
                _, focus, nodes, full = st
                o.append(f'  let mut update = TreeUpdate.make(NodeId.of({focus}))')
                if full: o.append(f'  update.tree = Option.Some {{ value: TreeInfo.make(NodeId.of(1)) }}')
                for nid, spec in nodes:
                    o += original_node(nid, spec)
                o.append(f'  run r.update(move update)')
            elif kind == 'key':
                code = st[1]; mods = mods_value(st[2] if len(st) > 2 else ''); text = st[3] if len(st) > 3 else ''
                o.append(f'  let taken = run r.key({original_str(text)}, {original_str(code)}, {mods}, true)')
                o.append(f'  drop run r.key({original_str(text)}, {original_str(code)}, {mods}, false)')
                o.append(f'  run out.append(if taken {{ "T " }} else {{ "F " }})')
            elif kind == 'down':
                code = st[1]; mods = mods_value(st[2] if len(st) > 2 else '')
                o.append(f'  let taken = run r.key("", {original_str(code)}, {mods}, true)')
                o.append(f'  run out.append(if taken {{ "T " }} else {{ "F " }})')
            elif kind == 'up':
                code = st[1]; mods = mods_value(st[2] if len(st) > 2 else '')
                o.append(f'  let taken = run r.key("", {original_str(code)}, {mods}, false)')
                o.append(f'  run out.append(if taken {{ "T " }} else {{ "F " }})')
            elif kind == 'perform':
                o.append(f'  run r.perform({st[1]})')
            elif kind == 'spoken':
                o.append(f'  run r.spoken()')
            elif kind == 'flavor':
                o.append(f'  run r.setFlavor(Flavor.{st[1]})')
            o.append(f'  run heard(&mut r, &mut out)')
            o.append(f'  run out.append(" # ")')
            o.append(f'  run requests(&mut r, &mut out)')
            o.append(f'  run out.append(if r.focusMode() {{ " #F" }} else {{ " #B" }})')
            o.append(f'  run emit("{name}", {si}, out.view())')
            o.append('}\n')
        o.append(f'effect fn run_{name}() -> ()\n  ! OutOfMemoryError\n  ? &mut Allocator {{')
        o.append(f'  let mut r = Reader.make(Flavor.{sc["flavor"]})')
        for si in range(len(steps)):
            o.append(f'  run {name}Step{si}(&mut r)')
        o.append('}\n')
    o.append('pub effect fn runAll() -> ()\n  ! OutOfMemoryError\n  ? &mut Allocator {')
    for name in SCENARIOS:
        o.append(f'  run run_{name}()')
    o.append('}\n')
    return '\n'.join(o)

def silk_escape(s):
    return silk_str(s)

def gen_silk(expected):
    o = []
    o.append('''// Scenarios checked against the original Silk reader: each step's speech, action
// requests and mode, exactly as the original says them. Generated from the
// scenario list used to run the original Silk oracle (see README).
import accesskit { Node, ActionRequest, Action, TreeUpdate, Role, Toggled, Live, Invalid, Rect }
import lib { Flavor, Reader, Utterance, Kind, Command }
import std.collections.vec { Vec }
import std.collections.bytes { ByteBuf }
import std.mem.allocator { AllocRef }
import std.mem.layout { AllocError }
import std.text { eq }
import std.io

fn record(a: AllocRef, r: &mut Reader, out: &mut ByteBuf) -> Result<bool, AllocError> {
  var said = Vec<Utterance>.new(a)
  try r.takeSpeech(&mut said)
  for (var i: usize = 0; i < said.len(); i++) {
    var u = &said.asSlice()[i]
    if (i > 0) try out.pushStr(" | ")
    if (u.text.len() == 0) try out.pushStr("<stop>")
    else {
      if (!u.interrupt) try out.pushStr("~")
      try out.pushStr(u.text.asStr())
    }
  }
  try out.pushStr(" # ")
  var requests = Vec<ActionRequest>.new(a)
  try r.takeRequests(&mut requests)
  for (var i: usize = 0; i < requests.len(); i++) {
    var q = requests.asSlice()[i]
    if (i > 0) try out.pushStr(", ")
    try out.pushStr(match q.action { .Focus => "Focus", .Click => "Click", .ScrollIntoView => "Scroll", _ => "Other" })
    try out.push(32)
    try out.pushU64(q.targetNode)
  }
  return out.pushStr(r.focusMode() ? " #F" : " #B")
}

fn verify(name: str, step: usize, got: &ByteBuf, expected: str) -> bool {
  if (eq(got.asStr(), expected)) return true
  io.eprint(name)
  io.eprint(" step ")
  var b: [20]u8 = {}
  var n = step
  var k: usize = 20
  while (true) { k--
    b[k] = @cast<u8>(48 + n % 10)
    n /= 10
    if (n == 0) break }
  io.eprintln(@cast<str>(b[k..]))
  io.eprint("  said     ")
  io.eprintln(got.asStr())
  io.eprint("  expected ")
  io.eprintln(expected)
  return false
}
''')
    names = []
    for name, sc in SCENARIOS.items():
        steps = expand(sc)
        names.append(name)
        o.append(f'fn {name}(a: AllocRef) -> Result<usize, AllocError> {{')
        o.append(f'  var r = Reader.make(a, Flavor.{sc["flavor"]})')
        o.append(f'  var failed: usize = 0')
        o.append(f'  var out = ByteBuf.new(a)')
        for si, st in enumerate(steps):
            o.append(f'  {{')
            o.append(f'  out.clear()')
            kind = st[0]
            if kind == 'update':
                _, focus, nodes, full = st
                o.append(f'  var update = TreeUpdate.make(a, {focus})')
                if full: o.append(f'  update.tree = .Some({{ .root = 1 }})')
                for nid, spec in nodes:
                    o += silk_node(nid, spec)
                o.append(f'  _ = try r.update(update)')
            elif kind in ('key', 'down', 'up'):
                code = st[1]; mods = mods_value(st[2] if len(st) > 2 else ''); text = st[3] if (kind == 'key' and len(st) > 3) else ''
                if kind == 'key':
                    o.append(f'  var taken = try r.key({silk_str(text)}, {silk_str(code)}, {mods}, true)')
                    o.append(f'  _ = try r.key({silk_str(text)}, {silk_str(code)}, {mods}, false)')
                else:
                    o.append(f'  var taken = try r.key("", {silk_str(code)}, {mods}, {"true" if kind == "down" else "false"})')
                o.append(f'  try out.pushStr(taken ? "T " : "F ")')
            elif kind == 'perform':
                cmd = st[1].replace('Command.', '.')
                # Original Silk struct variants to Silk tuple variants
                cmd = cmd.replace('Jump { kind: Kind.', 'Jump(Kind.').replace(', forward: ', ', ').replace(' }', ')')
                cmd = cmd.replace('ElementsList { kind: Kind.', 'ElementsList(Kind.')
                cmd = cmd.replace('TableMove { rows: ', 'TableMove(').replace(', columns: ', ', ')
                o.append(f'  try r.perform({cmd})')
            elif kind == 'spoken':
                o.append(f'  try r.spoken()')
            elif kind == 'flavor':
                o.append(f'  try r.setFlavor(Flavor.{st[1]})')
            o.append(f'  try record(a, &mut r, &mut out)')
            exp = expected[(name, si)]
            o.append(f'  if (!verify("{name}", {si}, &out, {silk_str(exp)})) failed++')
            o.append(f'  }}')
        o.append(f'  return .Ok(failed)')
        o.append('}\n')
    o.append('/// The number of scenario steps where the reader differs from the original Silk.')
    o.append('pub fn checkScenarios(a: AllocRef) -> Result<usize, AllocError> {')
    o.append('  var failed: usize = 0')
    for n in names:
        o.append(f'  failed += try {n}(a)')
    o.append('  return .Ok(failed)')
    o.append('}')
    return '\n'.join(o) + '\n'

if __name__ == '__main__':
    if sys.argv[1] == 'original':
        print(gen_original())
    else:
        expected = {}
        for line in open(sys.argv[2], encoding='utf-8'):
            if not line.startswith('@@'): continue
            body = line[2:].rstrip('\n')
            case, step, text = body.split('|', 2)
            expected[(case, int(step))] = text
        sys.stdout.write(gen_silk(expected))
