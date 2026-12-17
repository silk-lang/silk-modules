'use strict';
// Differential runtime workloads. Usage: <runtime> workloads.cjs <case> [scratch-dir]
// Prints one line: {"case": ..., "check": <deterministic result>, "ns": <timed region>}.
// Setup stays outside the timed region. Every case loops enough to take tens of ms.
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const [name, scratch] = process.argv.slice(2);
const now = () => process.hrtime.bigint();
function seeded(n) {
  let s = 0x2545f491; const b = Buffer.alloc(n);
  for (let i = 0; i < n; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; b[i] = s & 0xff; }
  return b;
}
const TEXT = Buffer.from('id=99 level=warning service=worker request=aa309b code=408 end\n'.repeat(4400)).subarray(0, 262144);
const JSONTEXT = Buffer.from(JSON.stringify(Array.from({ length: 3000 }, (_, i) => ({ id: i, name: 'item' + i, tags: ['a', 'b', String(i % 7)], price: i * 1.25, ok: i % 3 === 0 }))));
const RANDOM = seeded(262144);
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 16);

function loop(runs, fn) {
  const first = fn(0); // warmup, and tells a synchronous case from an asynchronous one
  if (!first || typeof first.then !== 'function') {
    let acc = 0;
    const t = now();
    for (let i = 0; i < runs; i++) acc += fn(i);
    return [acc, now() - t];
  }
  return first.then(async () => {
    let acc = 0;
    const t = now();
    for (let i = 0; i < runs; i++) acc += await fn(i);
    return [acc, now() - t];
  });
}

const cases = {
  // node:zlib. Output bytes of the encoders are checked by round trip, not compared, because
  // equivalent encoders may choose different matches.
  'gzip-text': () => loop(32, () => zlib.gunzipSync(zlib.gzipSync(TEXT)).length),
  'gzip-json': () => loop(32, () => zlib.gunzipSync(zlib.gzipSync(JSONTEXT, { level: 9 })).length),
  'deflate-random': () => loop(16, () => zlib.inflateRawSync(zlib.deflateRawSync(RANDOM, { level: 1 })).length),
  'gunzip-text': () => { const z = zlib.gzipSync(TEXT); return loop(128, () => zlib.gunzipSync(z).length); },
  'inflate-json': () => { const z = zlib.deflateSync(JSONTEXT); return loop(64, () => zlib.inflateSync(z).length); },
  'gzip-stream-1k': () => {
    const z = zlib.gzipSync(TEXT);
    return loop(8, () => {
      const g = zlib.createGunzip(); let n = 0;
      for (let i = 0; i < z.length; i += 1024) g.write(z.subarray(i, i + 1024));
      g.end();
      return new Promise((done) => { g.on('data', (c) => { n += c.length; }); g.on('end', () => done(n)); });
    });
  },
  'crc32': () => loop(256, () => zlib.crc32(TEXT)),
  'brotli-text': () => loop(8, () => zlib.brotliDecompressSync(zlib.brotliCompressSync(TEXT, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 5 } })).length),
  'zstd-text': () => loop(32, () => zlib.zstdDecompressSync(zlib.zstdCompressSync(TEXT)).length),
  'zstd-json': () => { const z = zlib.zstdCompressSync(JSONTEXT); return loop(128, () => zlib.zstdDecompressSync(z).length); },
  // Hashing and ciphers
  'sha256-4m': () => { const b = Buffer.concat(Array(16).fill(RANDOM)); return loop(8, () => parseInt(hash(b), 16) % 1000); },
  'hmac-small': () => loop(5000, (i) => crypto.createHmac('sha256', 'key').update('message ' + i).digest()[0]),
  'aes-gcm': () => {
    const key = Buffer.alloc(32, 7), iv = Buffer.alloc(12, 3);
    return loop(32, () => {
      const c = crypto.createCipheriv('aes-256-gcm', key, iv);
      const out = Buffer.concat([c.update(RANDOM), c.final()]);
      return out[100] + c.getAuthTag()[0];
    });
  },
    // Buffers, text and JSON
  'base64': () => loop(64, () => Buffer.from(RANDOM.toString('base64'), 'base64').length),
  'hex': () => loop(32, () => Buffer.from(RANDOM.toString('hex'), 'hex')[77]),
  'utf8-decode': () => loop(64, () => new TextDecoder().decode(TEXT).length),
  'json-roundtrip': () => { const s = JSONTEXT.toString(); return loop(16, () => JSON.stringify(JSON.parse(s)).length); },
  // Web APIs
  'blob-read': () => {
    const chunk = Buffer.alloc(131072, 65); const source = new Blob([chunk, chunk]);
    return loop(64, async (i) => { const b = new Uint8Array(await source.arrayBuffer()); return b.length + b[i]; });
  },
  'blob-stream': () => {
    const chunk = Buffer.alloc(131072, 65); const source = new Blob([chunk, chunk]);
    return loop(64, async () => { let n = 0; for await (const c of source.stream()) n += c.length; return n; });
  },
  'structured-clone': () => {
    const shared = { id: 7 }; const src = { nested: [shared, shared, { value: 10, list: Array.from({ length: 100 }, (_, i) => i) }], shared }; src.self = src;
    return loop(2000, () => { const c = structuredClone(src); return c.shared.id + c.nested[2].list[99]; });
  },
  'url-parse': () => loop(8000, (i) => { const u = new URL('../items' + (i % 8) + '?a=1&a=3#end', 'https://example.com:443/store/index'); return u.hostname.length + u.pathname.length + u.searchParams.get('a').length; }),
  'text-encoder': () => loop(64, () => new TextEncoder().encode(TEXT.toString('latin1')).length),
  // Event loop
  'set-immediate': () => {
    const turns = 100000;
    return loop(1, () => new Promise((done) => { let n = 0; const f = () => (++n < turns ? setImmediate(f) : done(n)); setImmediate(f); }));
  },
  'promise-chain': () => loop(1, async () => { let n = 0; for (let i = 0; i < 200000; i++) n += await i % 3; return n; }),
  'timers-zero': () => loop(1, () => new Promise((done) => { let n = 0; const f = () => (++n < 200 ? setTimeout(f, 0) : done(n)); setTimeout(f, 0); })),
  'event-emitter': () => { const E = require('node:events'); const e = new E(); let n = 0; e.on('x', (v) => { n += v; }); return loop(1, () => { for (let i = 0; i < 100000; i++) e.emit('x', i & 7); return n; }); },
  // Processes and files
  'spawn-sync': () => loop(40, () => spawnSync('/bin/echo', ['hi']).stdout.length),
  'fs-write-read': () => {
    const file = path.join(scratch, 'fs-' + process.pid + '.bin');
    const big = Buffer.concat(Array(32).fill(RANDOM)); // 8 MiB
    const r = loop(8, () => { fs.writeFileSync(file, big); return fs.readFileSync(file)[12345]; });
    fs.unlinkSync(file); return r;
  },
  'fs-stream-read': () => {
    const file = path.join(scratch, 'stream-' + process.pid + '.bin');
    fs.writeFileSync(file, Buffer.concat(Array(128).fill(RANDOM))); // 32 MiB
    return loop(2, () => new Promise((done) => { let n = 0; fs.createReadStream(file).on('data', (c) => { n += c.length; }).on('end', () => done(n)); }))
      .then((r) => { fs.unlinkSync(file); return r; });
  },
  'fs-stat-many': () => loop(1, () => { let n = 0; for (let i = 0; i < 20000; i++) n += fs.statSync(__filename).size > 0 ? 1 : 0; return n; }),
  // node:sqlite
  'sqlite-insert': () => {
    const { DatabaseSync } = require('node:sqlite');
    return loop(4, () => {
      const db = new DatabaseSync(':memory:');
      db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, v REAL)');
      const ins = db.prepare('INSERT INTO t (name, v) VALUES (?, ?)');
      db.exec('BEGIN'); for (let i = 0; i < 20000; i++) ins.run('n' + i, i * 0.5); db.exec('COMMIT');
      const row = db.prepare('SELECT count(*) AS c, sum(v) AS s FROM t').get();
      db.close(); return row.c + row.s;
    });
  },
  'sqlite-select': () => {
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT, v REAL)');
    const ins = db.prepare('INSERT INTO t (name, v) VALUES (?, ?)');
    db.exec('BEGIN'); for (let i = 0; i < 5000; i++) ins.run('n' + i, i * 0.5); db.exec('COMMIT');
    const all = db.prepare('SELECT * FROM t');
    return loop(16, () => { const rows = all.all(); return rows.length + rows[4999].v; });
  },
  'sqlite-exec-many': () => { const { DatabaseSync } = require('node:sqlite'); const db = new DatabaseSync(':memory:'); const sql = 'select 1;'.repeat(4000); return loop(16, () => { db.exec(sql); return 1; }); },
};

const fn = cases[name];
if (!fn) { console.error('unknown case ' + name + '; cases: ' + Object.keys(cases).join(' ')); process.exit(2); }
Promise.resolve(fn()).then(([acc, ns]) => {
  console.log(JSON.stringify({ case: name, check: String(acc), ns: Number(ns) }));
});
