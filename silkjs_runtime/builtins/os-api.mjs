// node:os: every function Node 24 has, through the original library's os.
import os, { cpus, userInfo, devNull } from 'node:os';
const names = 'arch availableParallelism cpus endianness freemem getPriority homedir hostname loadavg machine networkInterfaces platform release setPriority tmpdir totalmem type uptime userInfo version'.split(' ');
const missing = names.filter(name => typeof os[name] !== 'function');
if (missing.length) throw new Error('os lacks ' + missing.join());
const [cpu] = cpus();
if (typeof cpu.model !== 'string' || typeof cpu.times.idle !== 'number') throw new Error('os.cpus shape');
if (typeof userInfo().username !== 'string' || devNull !== '/dev/null') throw new Error('os.userInfo or devNull');
console.log('os api passed');
