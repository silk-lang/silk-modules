// process credentials, umask, memory and resource usage and their errors; the expected
// output is Node 24's on the same machine (uid and sizes are only typed).
const r=[];
r.push(typeof process.getuid(), process.geteuid()===process.getuid(), Array.isArray(process.getgroups()), typeof process.umask(), process.umask('022'), typeof process.ppid, process.ppid>0);
const m=process.memoryUsage(); r.push(Object.keys(m).join(), m.rss>1e6, typeof process.memoryUsage.rss());
r.push(Object.keys(process.resourceUsage()).length, typeof process.threadCpuUsage().user, typeof process.availableMemory(), typeof process.constrainedMemory());
try{process.setuid({})}catch(e){r.push(e.code)} try{process.umask('9')}catch(e){r.push(e.code)} try{process.setgid('nosuchgroupxyz')}catch(e){r.push(e.code,e.message)}
console.log(r.join(' '));
