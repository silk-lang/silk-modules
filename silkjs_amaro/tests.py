#!/usr/bin/env python3
"""Exercise only checked-in, trusted SilkJS TypeScript test inputs."""
import base64
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parent
PROGRAM = Path(sys.argv[1]) if len(sys.argv)>1 else ROOT / '.silk-cache/out/amaro'
CASES = json.loads((ROOT / "reference.json").read_text())["cases"]


def run(script):
    with tempfile.TemporaryDirectory() as tmp:
        path = Path(tmp) / 'test.mjs'
        path.write_text(script)
        result = subprocess.run([PROGRAM, path], stdout=subprocess.PIPE, text=True, timeout=30)
        if result.returncode:
            print(result.stdout)
            result.check_returncode()
        return [json.loads(line) for line in result.stdout.splitlines()]


prefix = """import {stripTypeScriptTypes as strip,createRequire} from 'node:module';
if(typeof createRequire!=='function'||require('module').stripTypeScriptTypes!==strip)
  throw new Error('module provider mismatch');
if(process.versions.amaro!=='1.1.11')throw new Error('Amaro release mismatch');
"""
program = prefix + 'const cases='+json.dumps(CASES, ensure_ascii=False)+""";
for (const c of cases) {
  try {
    console.log(JSON.stringify({output:strip(c.source,c.options)}));
  } catch(e) {
    console.log(JSON.stringify({error:{code:e.code,name:e.name},message:e.message}));
  }
}
"""
rows = run(program)
assert len(rows) == len(CASES)
executed = 0
for case, row in zip(CASES, rows):
    name = case["name"]
    assert row.get("error") == case.get("error"), (name,row)
    if "error" in row:
        continue
    output = row["output"]
    if "output" in case:
        assert output == case["output"], (name,output)
    options = case.get("options",{})
    if options.get("sourceMap"):
        data = output.split('\n\n//# sourceMappingURL=data:application/json;base64,')[1]
        source_map = json.loads(base64.b64decode(data,validate=True))
        assert source_map["version"] == 3 and source_map["sources"][0] == options.get("sourceUrl",""), name
        assert '//# sourceURL=' not in output
    elif options.get("sourceUrl"):
        assert output.endswith('//# sourceURL='+options["sourceUrl"]), name
    if case.get("execute"):
        actual = run('(function(module,exports){\n'+output+'\nconsole.log(JSON.stringify(module.exports));\n})({exports:{}},{});')
        assert actual == [case['result']], (name,actual)
        executed += 1
print(f"{len(rows)} TypeScript goldens passed, including {executed} execution checks")
checks = run(prefix + r"""
let coerced=false;
try { strip({toString(){coerced=true;return ''}}); } catch (e) { console.log(JSON.stringify([e.code,coerced])) }
const accesses=[];
strip('',{
  get sourceMap(){accesses.push('sourceMap');return false},
  get sourceUrl(){accesses.push('sourceUrl');return ''},
  get mode(){accesses.push('mode');return 'strip'}
});
console.log(JSON.stringify(accesses));
const sentinel=new Error('sentinel');
try { strip('',{get sourceMap(){throw sentinel}}); } catch(e) { console.log(e===sentinel) }
console.log(JSON.stringify([strip('',{mode:undefined,sourceMap:undefined,sourceUrl:undefined}),strip('',{extra:true})]));
try { strip('',()=>{}); } catch(e) { console.log(JSON.stringify(e.code)) }
globalThis.sentinel=0;
strip('globalThis.sentinel=1;');
console.log(globalThis.sentinel);
try { strip('enum Answer { Yes = 42 }',{sourceUrl:'diagnostic.ts'}) } catch(e) {
  console.log(JSON.stringify([e.code,e.stack.includes('diagnostic.ts:1'),e.stack.includes('enum Answer')]))
}
""")
assert checks == [
    ["ERR_INVALID_ARG_TYPE", False], ["sourceMap","sourceUrl","mode"], True,
    ["",""], "ERR_INVALID_ARG_TYPE", 0, ["ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX", True, True],
], checks
print("Getter order, validation, diagnostics and no-execution checks passed")
