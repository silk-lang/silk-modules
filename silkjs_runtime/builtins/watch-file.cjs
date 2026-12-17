// fs.watchFile takes its first stat when it is called (Node's is already on libuv's thread
// pool), so a change made in the same tick is reported; a missing file reports one zero change.
const fs = require('fs');
const os = require('os');
const path = require('path');
const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'watch-')), 'stamp');
fs.writeFileSync(file, 'first');
const timeout = setTimeout(() => { console.error('watchFile missed a same-tick change'); process.exit(1); }, 3000);
fs.watchFile(file, { interval: 50 }, (current, previous) => {
  fs.unwatchFile(file);
  if (current.size !== 6 || previous.size !== 5) { console.error('unexpected stats', current.size, previous.size); process.exit(1); }
  const missing = file + '.missing';
  fs.watchFile(missing, { interval: 50 }, (now, before) => {
    fs.unwatchFile(missing);
    clearTimeout(timeout);
    if (now.size !== 0 || now.mtimeMs !== 0 || before.mtimeMs !== 0) { console.error('missing file stats'); process.exit(1); }
    console.log('watchFile passed');
  });
});
fs.writeFileSync(file, 'second');
