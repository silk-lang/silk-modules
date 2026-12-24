// Compare the range-update cost independently of native rendering. Each
// edit pair restores the text and all endpoint offsets before the next run.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const noop=()=>{};
globalThis.__ui = { create:noop, append:noop, insertBefore:noop, remove:noop,
  setText:noop, root:noop, listen:noop, attribute:noop };
globalThis.__silkUI=noop;
const modulePath=process.argv[2] ? pathToFileURL(resolve(process.argv[2])) : new URL("../core.js",import.meta.url);
const core=await import(modulePath.href);
const leaves=[], ranges=[];
const root=core.createBox();
core.mount(root);
for (let i=0; i<512; i++) {
  const node=core.createText("abcdef");
  root.appendChild(node);
  leaves.push(node);
  const r=core.createRange();
  r.setStart(node,1);
  r.setEnd(node,5);
  ranges.push(r);
}
function measure() {
  const cpu=process.cpuUsage();
  for (let i=0; i<8; i++) for (const node of leaves) {
    node.insertData(0,"!");
    node.deleteData(0,1);
  }
  let checksum=0;
  for (const range of ranges) checksum+=range.endOffset+range.startOffset;
  const used=process.cpuUsage(cpu);
  if (checksum!==3072) throw Error("incorrect live endpoints: "+checksum);
  return (used.user+used.system)/1000;
}
measure();
const times=Array.from({length:7},measure).sort((a,b)=>a-b);
console.log(modulePath.pathname,{medianCpuMs:times[3],times,checksum:3072});
