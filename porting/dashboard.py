"""Build a self-contained searchable source, public declaration and test inventory."""
import argparse
import csv
from collections import defaultdict
import json
import re
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("sources", type=Path)
parser.add_argument("declarations", type=Path)
parser.add_argument("output", type=Path)
parser.add_argument("--tests", type=Path, help="optional CSV from porting/test_cases.py")
parser.add_argument("--companions", type=Path, help="optional CSV from porting/companions.py")
parser.add_argument("--backlog", type=Path, help="write one review queue row per manifest")
args = parser.parse_args()


def read(path, required=()):
    with path.open(encoding="utf-8", newline="") as stream:
        reader = csv.DictReader(stream)
        if not set(required).issubset(reader.fieldnames or ()):
            parser.error(f"missing inventory columns in {path}")
        return list(reader)


catalog = read(Path(__file__).with_name("catalog.csv"))
sources = read(args.sources)
decl = read(args.declarations)
pool = defaultdict(list)
for row in decl:
    pool[row["original_file"]].append([int(row["line"]), row["kind"], row["name"], row["same_name_locations"]])
files = defaultdict(list)
for row in sources:
    files[row["source_manifest"]].append([row["original_file"], pool[row["original_file"]]])
fields = ["package", "source_manifest", "coverage", "kind", "silk_directories"]
data = [[row[key] for key in fields] + [files[row["source_manifest"]]] for row in catalog]
if sum(len(row[-1]) for row in data) != len(sources):
    parser.error("the source inventory and catalog disagree")
if sum(len(file[-1]) for row in data for file in row[-1]) != len(decl):
    parser.error("the declaration list and source inventory disagree")

if args.tests:
    from test_cases import FIELDS

    tests = read(args.tests, FIELDS)
    source = {row["original_file"]: row for row in sources}
    seen = set()
    by_file = defaultdict(list)
    suites = {}
    stems = {}
    for case in tests:
        file, manifest = case["original_file"], case["source_manifest"]
        if file not in source or any(source[file][key] != case[key] for key in
                                    ("package", "source_manifest", "silk_directories")):
            parser.error(f"test and source inventories disagree for {file}")
        if not all(case[key] is not None for key in FIELDS) or not case["line"].isdecimal() or not case["name"]:
            parser.error(f"incomplete test entry for {file}")
        line = int(case["line"])
        if line < 1 or (file, line) in seen:
            parser.error(f"invalid or duplicate test location {file}:{line}")
        seen.add((file, line))
        if (suites.setdefault(manifest, case["test_files"]) != case["test_files"] or
                stems.setdefault(file, case["same_file_stem"]) != case["same_file_stem"]):
            parser.error(f"inconsistent Silk test locations for {file}")
        by_file[file].append([line, case["name"], case["same_name_locations"], case["suffix_locations"], case.get("reviewed_checks") or ""])
    for row in data:
        for item in row[-1]:
            item.extend([by_file[item[0]], stems.get(item[0], "")])
        row.append(suites.get(row[1], ""))


companions = defaultdict(list)
if args.companions:
    from companions import FIELDS

    manifests = {r["source_manifest"]: r for r in catalog}
    seen = set()
    for item in read(args.companions, FIELDS):
        path, owner = item["source_path"], item["source_manifest"]
        if not path or path.endswith(".silk") or path in seen or owner not in manifests:
            parser.error(f"invalid or duplicate companion entry for {path}")
        if any(item[k] != manifests[owner][k] for k in ("package", "silk_directories")):
            parser.error(f"companion and package inventories disagree for {path}")
        seen.add(path)
        companions[owner].append([path, item["category"], item["same_content"], item["object_id"]])


def subsystem(manifest):
    parts = manifest.split("/")
    if len(parts) == 1:
        return "Root"
    return "/".join(parts[:2]) if parts[0] == "lib" else parts[0]


def work_notes():
    # Keep one human-maintained account of subsystem limits in README.md.
    source = Path(__file__).with_name("README.md").read_text(encoding="utf-8")
    table = source.split("## Remaining work by subsystem", 1)[1].split("\n## ", 1)[0]
    notes = {}
    for line in table.splitlines():
        if not line.startswith(("| `", "| Root,")):
            continue
        _, title, _, note, _ = line.split("|")
        key = title.strip().strip("`") if title.strip().startswith("`") else "Root"
        if key in notes or not note.strip():
            parser.error(f"missing or duplicate work note for {key}")
        notes[key] = re.sub(r"\[([^]]+)\]\([^)]+\)", r"\1", note.strip()).replace("`", "")
    return notes


notes = work_notes()
areas = {r[1]: subsystem(r[1]) for r in data}
for key in areas.values():
    if key not in notes:
        parser.error(f"no subsystem work note for {key}")

if args.backlog:
    if not (args.tests and args.companions):
        parser.error("--backlog requires both --tests and --companions")
    with args.backlog.open("w", newline="", encoding="utf-8") as stream:
        writer = csv.writer(stream)
        writer.writerow(["subsystem", *fields, "original_files", "other_entries", "public_declarations",
                         "no_same_name_candidate", "named_tests", "reviewed_test_mappings",
                         "unreviewed_tests", "subsystem_notes"])
        for name, manifest, status, kind, dirs, items, _ in data:
            key = areas[manifest]
            declarations = [d for item in items for d in item[1]]
            cases = [case for item in items for case in item[2]]
            reviewed = sum(bool(case[4]) for case in cases)
            writer.writerow([key, name, manifest, status, kind, dirs, len(items), len(companions.get(manifest, ())),
                             len(declarations), sum(not d[3] for d in declarations), len(cases),
                             reviewed, len(cases) - reviewed, notes[key]])


html = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>the original Silk to Silk · Port inventory</title>
<style>
*{box-sizing:border-box}[hidden]{display:none!important}#views{margin-bottom:14px}#out{overflow-wrap:anywhere}select,input{max-width:100%}body{margin:0;background:#f6f7f5;color:#182722;font:15px/1.5 system-ui,sans-serif}
main{width:min(1140px,94%);margin:38px auto}h1{font-size:clamp(28px,5vw,46px);margin:0;letter-spacing:-.04em}
p{margin:6px 0 16px;max-width:90ch}small,.dim{color:#51605e}button,input,select{font:inherit;color:inherit;background:white;border:1px solid #c5d0ca;border-radius:8px;padding:8px 13px}
button{cursor:pointer}button[aria-pressed=true]{background:#154f43;color:white;border-color:#154f43}
nav,section{display:flex;flex-wrap:wrap;gap:8px;align-items:center}section{margin:16px 0}input{flex:1;min-width:min(220px,100%)}
summary{cursor:pointer;overflow-wrap:anywhere}summary:hover,a:hover{color:#087362}
#out>details{background:white;border:1px solid #dee4e0;border-radius:10px;padding:13px 15px;margin-bottom:8px}
.tag{display:inline-block;font-size:12px;padding:2px 9px;margin:0 10px 0 0;border-radius:4px;color:#444d55;background:#eef0f4}
.partial{background:#dcefe9;color:#125646}.ported{background:#d6ead2;color:#1d4d14}.open{background:#fbeacb;color:#734410}
.meta{float:right;font-size:13px;color:#51605e}code,td,summary{overflow-wrap:anywhere}code{font:13px ui-monospace,monospace}
a{color:#135953}article{padding:10px 0 6px 18px}article details{padding:7px 0;border-top:1px solid #e4e9e5}
table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{padding:5px 10px;text-align:left;border-bottom:1px solid #eee;font-size:13px}th:first-child{width:35%}label{cursor:pointer}
@media(max-width:680px){.meta{float:none;display:block;margin-left:18px}article{padding-left:4px}main{margin:18px auto}}
</style>
<main><small>SILK MODULES · f87d615</small><h1>Port inventory</h1>
<p>TOTALS</p>
<p>A partial port has a Silk counterpart with outstanding work or verification. Filter by package type, then expand a file to compare public names. Links open the pinned original Silk source.</p>
<section aria-label="Review scope">
<select id="area" aria-label="Subsystem"><option value="">All subsystems</option></select>
<button id="review" hidden>Review unmapped tests</button><button id="reset">Reset filters</button>
</section>
<p id="work" hidden></p>
<nav id="views" aria-label="Inventory view" hidden><button id="declarations">Public declarations</button><button id="tests">the original Silk tests</button><button id="companions">Other tracked files</button></nav>
<nav id="filters" aria-label="Package types"></nav>
<section><input type="search" id="search" aria-label="Search" placeholder="Find a package, source path or declaration">
<select id="order" aria-label="Sort"><option>Most the original Silk files</option><option>Most declarations</option><option>Package name</option></select>
<select id="locations" aria-label="Silk test locations" hidden>
<option value="all">All tests</option>
<option value="reviewed">Reviewed suite mapping</option><option value="unreviewed">No reviewed mapping</option><option value="exact">Same function name</option>
<option value="suffix">Test suffix removed</option><option value="stem">Same file stem</option>
<option value="none">No function or file name candidate</option><option value="no-suite">No mapped Silk test file</option></select>
<select id="category" aria-label="File type" hidden><option value="">All file types</option></select>
<select id="bytes" aria-label="Content match" hidden><option value="">All contents</option><option value="same">Identical in Silk</option><option value="different">No identical copy</option></select>
<label id="missingLabel"><input type="checkbox" id="missing" style="min-width:auto"> Only declarations without a name match</label></section>
<p class="dim" id="count" aria-live="polite"></p>
<p class="dim" id="testNote" hidden>Reviewed mappings link whole files or individual tests to Silk checks. A missing mapping means the comparison is still open. Each test links to its original Silk declaration. Silk locations come from mapped test files. A function or file name may point to a helper or an unrelated check. These results do not measure port coverage or test outcomes.</p>
<p class="dim" id="declarationNote">Candidate locations have the same declaration kind and name. Renames can leave empty results. A name match alone cannot verify behavior or performance.</p>
<p class="dim" id="companionNote" hidden>Files are grouped by the nearest manifest. A Git object match shows identical bytes or a shared submodule revision. Rewritten code and generated fixtures can have different bytes. A matching file may still need integration.</p>
<div id="out"></div></main>
<script>
const data=DATA;
const others=OTHERS;
const notes=NOTES;
const areas=AREAS;
const hasOthers=Object.keys(others).length>0;
const hasTests=data.some(row=>row.length>6);
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{let n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
function link(path,line){
 const n=el('a',line?'L'+line:path);
 n.href='https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/'+path.split('/').map(encodeURIComponent).join('/')+(line?'#L'+line:'');
 n.target='_blank';n.rel='noopener';return n
}
let selected='all',tests=false,companions=false;
for(const key of Object.keys(notes).sort()){
 const b=el('option',key);
 b.value=key;$('area').append(b)
}
function scoped(path){return !$('area').value || areas[path]===$('area').value}
$('review').hidden=!hasTests;
$('review').onclick=()=>{
 selected='all';$('locations').value='unreviewed';$('order').selectedIndex=1;
 $('search').value='';view('tests')
};
$('reset').onclick=()=>{
 selected='all';$('area').value='';$('locations').value='all';$('order').selectedIndex=0;
 $('category').value=$('bytes').value=$('search').value='';$('missing').checked=false;
 view('declarations')
};
$('area').onchange=()=>{
 selected='all';view(tests?'tests':companions?'companions':'declarations')
};
for(const type of [...new Set(Object.values(others).flat().map(item=>item[1]))].sort()){
 $('category').append(el('option',type))
}
for(let s of ['all',...new Set(data.map(row=>row[3]))]){
 let b=el('button');
 b.dataset.status=s;b.onclick=()=>{selected=s;update()};$('filters').append(b)
}
function view(mode){
 tests=mode==='tests';companions=mode==='companions';
 for(const b of $('filters').children){
  const s=b.dataset.status;
  const n=data.filter(r=>scoped(r[1])&&(s==='all'||r[3]===s)&&(companions?!!others[r[1]]:!tests||r[5].some(file=>file[2].length))).length;
  b.textContent=s[0].toUpperCase()+s.slice(1)+'  '+n;
 }
 $('declarations').setAttribute('aria-pressed',!tests&&!companions);
 $('companions').setAttribute('aria-pressed',companions);
 $('category').hidden=$('bytes').hidden=$('companionNote').hidden=!companions;
 $('order').options[0].textContent=companions?'Most files':'Most the original Silk files';
 $('tests').setAttribute('aria-pressed',tests);
 $('missingLabel').hidden=tests||companions;$('locations').hidden=!tests;
 $('declarationNote').hidden=tests||companions;$('testNote').hidden=!tests;
 $('order').options[1].textContent=companions?'Most identical copies':tests?'Most tests':'Most declarations';
 $('search').placeholder=companions?'Find a package, path or Git object':tests?'Find a package, test or source path':'Find a package, source path or declaration';
 update()
}
function matchesLocation(row,stem,suites){
 switch($('locations').value){
  case 'reviewed':return !!row[4];
  case 'unreviewed':return !row[4];
  case 'exact':return !!row[2];
  case 'suffix':return !!row[3];
  case 'stem':return !!stem;
  case 'none':return !row[2]&&!row[3]&&!stem;
  case 'no-suite':return !suites;
  default:return true;
 }
}
function table(file,entries){
 const t=el('table'),h=el('tr');
 h.append(el('th',tests?'Silk test':'Silk declaration'),el('th',tests?'Silk function locations':'Silk candidates'));t.append(h);
 for(let row of entries){
  const tr=el('tr'),l=el('td'),right=el('td',undefined,'dim');
  l.append(link(file,row[0]),el('code',' '+(tests?row[1]:row[1]+' '+row[2])));
  if(tests){
   if(row[4])right.append(el('strong','Reviewed suite · '+row[4]));
   if(row[2])right.append(el('div','Same name · '+row[2]));
   if(row[3])right.append(el('div','Test suffix removed · '+row[3]));
   if(!row[2]&&!row[3]&&!row[4])right.textContent='No function name candidate'
  }else right.textContent=row[3]||'No same-name candidate';
  tr.append(l,right);t.append(tr)
 }
 return t
}
function label(n,plural){return n+' '+(String(n)==='1'?plural.slice(0,-1):plural)}
function groupFor(r,unit){
 const group=el('details'),head=el('summary');
 head.append(el('span',r.s,'tag '+r.s),el('b',r.name),el('span',label(r.files.length,'files')+' · '+(companions?r.n+' identical':label(r.n,unit)),'meta'));
 group.append(head);
 group.ontoggle=()=>{
  if(!group.open||group.children.length>1)return;
  const a=el('article');group.append(a);a.append(link(r.path),el('p',r.dirs?'Silk directories · '+r.dirs:'No mapped directory · '+r.kind,'dim'));
  if(companions){
   const t=el('table'),head=el('tr');
   head.append(el('th','Upstream path'),el('th','Identical in Silk'));t.append(head);
   for(const [path,type,copy,oid] of r.files){
    const row=el('tr'),src=el('td');
    src.append(link(path),el('div',type+' · '+oid.slice(0,12),'dim'));
    row.append(src,el('td',copy||'No identical copy','dim'));t.append(row)
   }
   a.append(t);return
  }
  if(tests){
   if(r.suites){
    const list=el('details',undefined,'suites');
    list.append(el('summary','Silk test files in mapped directories · '+r.suites.split(' ').length),...r.suites.split(' ').map(path=>el('div',path,'dim')));
    a.append(list)
   }else a.append(el('p','No named Silk test files found in the mapped directories.','dim'))
  }
  for(const [file,entries,stem] of r.files){
   const item=el('details');item.append(el('summary',file+' · '+entries.length));a.append(item);
   item.ontoggle=()=>{
    if(!item.open||item.children.length>1)return;
    item.append(link(file));
    if(tests&&stem)item.append(el('p','Same file stem · '+stem,'dim'));
    item.append(table(file,entries))
   }
  }
 };
 return group
}
function update(){
 const area=$('area').value;
 $('work').hidden=!area;$('work').textContent=notes[area]||'';
 for(let b of $('filters').children)b.setAttribute('aria-pressed',selected===b.dataset.status);
 const q=$('search').value.toLowerCase().trim(),missing=$('missing').checked;
 const matches=x=>x.toLowerCase().includes(q);
 let rows=[],totalFiles=0,total=0;
 for(const [name,path,s,kind,dirs,all,suites] of data){
  if(!scoped(path)||(selected!=='all'&&kind!==selected))continue;
  const wide=matches(name+' '+path+' '+dirs)||(tests&&matches(suites));
  if(companions){
   const type=$('category').value,content=$('bytes').value;
   const files=(others[path]||[]).filter(row=>(!type||type===row[1])&&(!content||!!row[2]===(content==='same'))&&(wide||row.some(matches)));
   if(files.length){
    const n=files.filter(row=>row[2]).length;
    totalFiles+=files.length;total+=n;rows.push({name,path,s,kind,dirs,files,n})
   }
   continue
  }
  let files=[],n=0;
  for(const [file,decl,cases,stem] of all){
   const keep=wide||matches(file);
   const chosen=tests?cases.filter(d=>matchesLocation(d,stem,suites)&&(keep||matches(file+':'+d[0])||matches(stem)||matches(d[1])||matches(d[2])||matches(d[3])||matches(d[4])))
                     :decl.filter(d=>(!missing||!d[3])&&(keep||matches(d[2])));
   if(chosen.length||(!tests&&keep&&!missing)){files.push([file,chosen,stem]);n+=chosen.length}
  }
  if(!files.length&&(tests||!wide||missing))continue;
  totalFiles+=files.length;total+=n;rows.push({name,path,s,kind,dirs,files,n,suites});
 }
 const order=$('order').selectedIndex,unit=tests?'tests':'declarations';
 rows.sort((a,b)=>(order===0?b.files.length-a.files.length:order===1?b.n-a.n:0)||a.name.localeCompare(b.name));
 $('count').textContent=label(rows.length,'manifests')+' · '+label(companions?totalFiles.toLocaleString('en'):totalFiles,'files')+' · '+(companions?total.toLocaleString('en')+' identical':label(total.toLocaleString('en'),unit));
 $('out').replaceChildren(...rows.map(r=>groupFor(r,unit)));
}
$('views').hidden=!hasTests&&!hasOthers;
$('tests').hidden=!hasTests;$('companions').hidden=!hasOthers;
$('companions').onclick=()=>view('companions');
$('category').onchange=$('bytes').onchange=update;
$('tests').onclick=()=>view('tests');$('declarations').onclick=()=>view('declarations');
$('search').oninput=update;$('locations').onchange=update;$('missing').onchange=update;$('order').onchange=update;view('declarations');
</script></html>"""
totals = f"{len(data):,} manifests · {len(sources):,} the original Silk files · {len(decl):,} public declaration lines"
payload = json.dumps(data, separators=(",", ":")).replace("<", "\\u003c")
if args.tests:
    reviewed = sum(bool(t.get("reviewed_checks")) for t in tests)
    totals += f" · {len(tests):,} the original Silk test declarations · {len(tests)-reviewed:,} without reviewed mappings"
if args.companions:
    totals += f" · {sum(map(len, companions.values())):,} other tracked entries"
for key, obj in (("NOTES", notes), ("AREAS", areas)):
    html = html.replace("=" + key + ";", "=" + json.dumps(obj).replace("<", "\\u003c") + ";", 1)
other_payload = json.dumps(companions, separators=(",", ":")).replace("<", "\\u003c")
html = html.replace("TOTALS", totals).replace("=OTHERS;", "=" + other_payload + ";")
args.output.write_text(html.replace("=DATA;", "=" + payload + ";", 1), encoding="utf-8")
