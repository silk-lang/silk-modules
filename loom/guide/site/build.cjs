// Bundle the upstream guide as ordinary files. The routes, source examples
// and support data all come from one version of the Silk UI documentation.
const {execFileSync} = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const base = path.resolve("build/wasm", process.argv[2] || "direct");
const docs = path.resolve(process.argv[3] || "../modules/silk-ui/docs");
const site = path.join(base,"site");
const guide = path.join(base,"guide");
const read = file => fs.readFileSync(path.join(docs,file),"utf8");
const manifest = read("src/pages.silk");
const pages = [];
const source = /path:\s*"([^"]+)",\s*guide:\s*(\w+),\s*section:\s*"([^"]*)",\s*source:\s*Source\.text\("([^"]+)"\)/g;
for (const [,url,category,section,file] of manifest.matchAll(source)) {
  const title = url === "/" ? "Silk UI" : read(file).match(/^# (.+)$/m)[1].replaceAll("`","");
  const group = section || ({NATIVE:"Native apps",TREE:"UI tree"})[category] || "Resources";
  const page = {url,title,group,file,category,section};
  if (url === "/") pages.unshift(page);
  else pages.push(page);
}
if (pages.length !== Number(manifest.match(/pub const COUNT: u32 = (\d+)/)[1]))
  throw new Error("Unrecognized page declaration in src/pages.silk");

const features = JSON.parse(read("caniuse/features.json")).features.concat(JSON.parse(read("caniuse/silk.json")));
const support = new Map();
for (const file of fs.readdirSync(path.join(docs,"caniuse/support")).filter(name => name.endsWith(".json"))) {
  for (const row of JSON.parse(read("caniuse/support/" + file))) {
    if (support.has(row.id)) throw new Error("Duplicate answer for " + row.id);
    support.set(row.id,row);
  }
}
function escape(text) {
  return String(text).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
}
const states = { y:"Works", a:"Partly", n:"Not yet", x:"Not for apps" };
function table(group) {
  let html = '<table class="support"><thead><tr><th>Feature</th><th>Silk UI</th></tr></thead><tbody>';
  for (const f of features.filter(f => f.group === group).sort((a,b) => a.title.localeCompare(b.title,"en"))) {
    const row = support.get(f.id) || {};
    const link = f.link || "https://caniuse.com/" + f.id;
    if (!link.startsWith("https://")) throw new Error("Unexpected link for " + f.id);
    html += '<tr id="' + escape(f.id) + '"><td><a href="' + escape(link) + '">' + escape(f.title) + '</a>';
    const versions = ["chrome","firefox","safari"].filter(k => f.browsers[k])
      .map(k => k[0].toUpperCase()+k.slice(1)+" "+escape(f.browsers[k]));
    if (versions.length) html += "<small>" + versions.join(" · ") + "</small>";
    if (f.description) html += "<details><summary>Details</summary>" + escape(f.description) + "</details>";
    html += '</td><td><strong class="status-' + escape(row.support || "unknown") + '">' +
      (states[row.support] || "Not checked") + "</strong>";
    if (row.note) html += "<div>" + escape(row.note).replace(/`([^`]+)`/g,"<code>$1</code>") + "</div>";
    html += "</td></tr>";
  }
  return html + "</tbody></table>";
}
fs.mkdirSync(site,{recursive:true});
for (const name of ["site.css","site.mjs"]) fs.copyFileSync(path.join(__dirname,name),path.join(site,name));
// The original's fonts and icon, with their licenses.
fs.cpSync(path.join(docs,"web/fonts"),path.join(site,"fonts"),{recursive:true});
fs.copyFileSync(path.join(docs,"web/favicon.svg"),path.join(site,"favicon.svg"));
const head = '<link rel="icon" href="/favicon.svg" type="image/svg+xml">' +
  '<link rel="preload" href="/fonts/inter-tight-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>' +
  '<link rel="preload" href="/fonts/jetbrains-mono-latin-wght-normal.woff2" as="font" type="font/woff2" crossorigin>' +
  // Before the first paint, so a chosen theme never flashes the other one.
  '<script>try{const t=localStorage.getItem("silk-ui-theme");if(t)document.documentElement.dataset.theme=t}catch{}</script>';
for (const name of fs.readdirSync(guide)) {
  if (name === "live") continue;
  const dir = name === "shots" ? site : path.join(site,"live");
  fs.cpSync(path.join(guide,name),path.join(dir,name),{recursive:true});
}
const guides = {CORE:0,NATIVE:1,TREE:2};
const links = pages.flatMap(p => [p.url,p.title,String(guides[p.category] ?? 3),p.section]);
function render(url,file,title) {
  return execFileSync(path.join(base,"render-guide"), [docs,url,file,title,...links],
    {encoding:"utf8", maxBuffer:4*1024*1024})
    .replace(/<div data-support="([^"]+)"><\/div>/g, (_,group) => table(group))
    .replace("</head>",head + "</head>")
    .replace("</body>",'<script type="module" src="/site.mjs"></script></body>');
}
for (const {file,url,title} of pages) {
  const target = path.join(site,url);
  fs.mkdirSync(target,{recursive:true});
  fs.writeFileSync(path.join(target,"index.html"),render(url,file,title));
}
// Like the original, a missing address gets a page of its own.
const missing = render("/404/","content/home.md","Page not found");
fs.mkdirSync(path.join(site,"404"),{recursive:true});
fs.writeFileSync(path.join(site,"404","index.html"),missing);
fs.writeFileSync(path.join(site,"404.html"),missing);
console.log("Rendered " + pages.length + " guide pages and " + features.length + " feature records in " + site);
