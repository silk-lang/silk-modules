"""Build a self-contained searchable source and public declaration inventory."""
import argparse
import csv
from collections import defaultdict
import json
from pathlib import Path

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("sources", type=Path)
parser.add_argument("declarations", type=Path)
parser.add_argument("output", type=Path)
args = parser.parse_args()


def read(path):
    with path.open(encoding="utf-8", newline="") as stream:
        return list(csv.DictReader(stream))


catalog = read(Path(__file__).with_name("catalog.csv"))
sources = read(args.sources)
decl = read(args.declarations)
pool = defaultdict(list)
for row in decl:
    pool[row["silk_file"]].append([int(row["line"]), row["kind"], row["name"], row["same_name_locations"]])
files = defaultdict(list)
for row in sources:
    files[row["source_manifest"]].append([row["silk_file"], pool[row["silk_file"]]])
fields = ["package", "source_manifest", "coverage", "kind", "vel_directories"]
data = [[row[key] for key in fields] + [files[row["source_manifest"]]] for row in catalog]
if sum(len(row[-1]) for row in data) != len(sources):
    parser.error("the source inventory and catalog disagree")
if sum(len(file[-1]) for row in data for file in row[-1]) != len(decl):
    parser.error("the declaration list and source inventory disagree")

html = """<!doctype html>
<html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>Silk to Vel · Port inventory</title>
<style>
*{box-sizing:border-box}body{margin:0;background:#f6f7f5;color:#182722;font:15px/1.5 system-ui,sans-serif}
main{width:min(1140px,94%);margin:38px auto}h1{font-size:clamp(28px,5vw,46px);margin:0;letter-spacing:-.04em}
p{margin:6px 0 16px;max-width:90ch}small,.dim{color:#51605e}button,input,select{font:inherit;color:inherit;background:white;border:1px solid #c5d0ca;border-radius:8px;padding:8px 13px}
button{cursor:pointer}button[aria-pressed=true]{background:#154f43;color:white;border-color:#154f43}
nav,section{display:flex;flex-wrap:wrap;gap:8px;align-items:center}section{margin:16px 0}input{flex:1;min-width:220px}
summary{cursor:pointer;overflow-wrap:anywhere}summary:hover,a:hover{color:#087362}
#out>details{background:white;border:1px solid #dee4e0;border-radius:10px;padding:13px 15px;margin-bottom:8px}
.tag{display:inline-block;font-size:12px;padding:2px 9px;margin:0 10px 0 0;border-radius:4px;color:#444d55;background:#eef0f4}
.partial{background:#dcefe9;color:#125646}.open{background:#fbeacb;color:#734410}
.meta{float:right;font-size:13px;color:#51605e}code,td,summary{overflow-wrap:anywhere}code{font:13px ui-monospace,monospace}
a{color:#135953}article{padding:10px 0 6px 18px}article details{padding:7px 0;border-top:1px solid #e4e9e5}
table{width:100%;border-collapse:collapse;table-layout:fixed}td,th{padding:5px 10px;text-align:left;border-bottom:1px solid #eee;font-size:13px}th:first-child{width:35%}label{cursor:pointer}
@media(max-width:680px){.meta{float:none;display:block;margin-left:18px}article{padding-left:4px}main{margin:18px auto}}
</style>
<main><small>SILK MODULES · f87d615</small><h1>Port inventory</h1>
<p>TOTALS</p>
<p>A partial port has a Vel counterpart with outstanding work or verification. Filter by package type, then expand a file to compare public names. Links open the pinned Silk source.</p>
<nav id="filters" aria-label="Package types"></nav>
<section><input type="search" id="search" aria-label="Search" placeholder="Find a package, source path or declaration">
<select id="order" aria-label="Sort"><option>Most Silk files</option><option>Most declarations</option><option>Package name</option></select>
<label><input type="checkbox" id="missing" style="min-width:auto"> Only declarations without a name match</label></section>
<p class="dim" id="count" aria-live="polite"></p>
<p class="dim">Candidate locations have the same declaration kind and name. Renames can leave empty results. A name match alone cannot verify behavior or performance.</p>
<div id="out"></div></main>
<script>
const data=DATA;
const $=id=>document.getElementById(id);
const el=(tag,txt,cls)=>{let n=document.createElement(tag);if(txt!==undefined)n.textContent=txt;if(cls)n.className=cls;return n};
function link(path,line){let n=el('a',line?'L'+line:path);n.href='https://github.com/silk-lang/modules/blob/f87d6157f4d38a09894a14c2003acfd984765eb7/'+path+(line?'#L'+line:'');n.target='_blank';n.rel='noopener';return n}
let selected='all';
for(let s of ['all',...new Set(data.map(row=>row[3]))]){
 let b=el('button',s[0].toUpperCase()+s.slice(1)+'  '+data.filter(r=>s==='all'||r[3]===s).length);
 b.dataset.status=s;b.onclick=()=>{selected=s;update()};$('filters').append(b)
}
function update(){
 for(let b of $('filters').children)b.setAttribute('aria-pressed',selected===b.dataset.status);
 let q=$('search').value.toLowerCase().trim(),missing=$('missing').checked;
 const matches=x=>x.toLowerCase().includes(q);
 let rows=[],totalFiles=0,totalDecl=0;
 for(let [name,path,s,kind,dirs,all] of data){
  if(selected!=='all'&&kind!==selected)continue;
  const wide=matches(name+' '+path+' '+dirs);let files=[],n=0;
  for(let [file,decl] of all){
   const keep=wide||matches(file);
   let chosen=decl.filter(d=>(!missing||!d[3])&&(keep||matches(d[2])));
   if(chosen.length||(keep&&!missing)){files.push([file,chosen]);n+=chosen.length}
  }
  if(!files.length&&(!wide||missing))continue;
  totalFiles+=files.length;totalDecl+=n;rows.push({name,path,s,kind,dirs,files,n});
 }
 rows.sort((a,b)=>[$('order').selectedIndex===0?b.files.length-a.files.length:0,$('order').selectedIndex===1?b.n-a.n:0].find(x=>x)||a.name.localeCompare(b.name));
 $('count').textContent=rows.length+' manifests · '+totalFiles+' files · '+totalDecl.toLocaleString('en')+' declarations';
 $('out').replaceChildren();
 for(let r of rows){
  let group=el('details'),head=el('summary');
  head.append(el('span',r.s,'tag '+r.s),el('b',r.name),el('span',r.files.length+' files · '+r.n+' declarations','meta'));
  group.append(head);$('out').append(group);
  group.ontoggle=()=>{
   if(!group.open||group.children.length>1)return;
   let a=el('article');group.append(a);a.append(link(r.path),el('p',r.dirs?'Vel directories · '+r.dirs:'No mapped directory · '+r.kind,'dim'));
   for(let [file,decl] of r.files){
    let item=el('details');item.append(el('summary',file+' · '+decl.length));a.append(item);
    item.ontoggle=()=>{
     if(!item.open||item.children.length>1)return;
     let t=el('table');item.append(link(file),t);
     let h=el('tr');h.append(el('th','Silk declaration'),el('th','Vel candidates'));t.append(h);
     for(let [line,kind,name,hits] of decl){
      let tr=el('tr'),l=el('td');l.append(link(file,line),el('code',' '+kind+' '+name));
      tr.append(l,el('td',hits||'No same-name candidate','dim'));t.append(tr)
     }
    }
   }
  }
 }
}
$('search').oninput=update;$('missing').onchange=update;$('order').onchange=update;update();
</script></html>"""
totals = f"{len(data):,} manifests · {len(sources):,} Silk files · {len(decl):,} public declaration lines"
payload = json.dumps(data, separators=(",", ":")).replace("<", "\\u003c")
args.output.write_text(html.replace("TOTALS", totals).replace("=DATA;", "=" + payload + ";"), encoding="utf-8")
