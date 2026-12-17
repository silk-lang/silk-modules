'use strict';
// The runtime collects while it runs: memory stays bounded across many
// awaits, and native callbacks (HTTP parsers) survive the collections.
const assert = require('assert');
const http = require('http');
const v8 = require('v8');
const used = () => v8.getHeapStatistics().used_heap_size;

async function churn(n) { let keep = 0; for (let i = 0; i < n; i++) keep += (await { i }).i & 1; return keep; }

(async () => {
  await churn(30000);
  const before = used();
  for (let r = 0; r < 3; r++) await churn(60000);
  const grown = used() - before;
  assert(grown < 64 * 1048576, 'heap grew by ' + grown);

  const server = http.createServer((req, res) => res.end('ok ' + req.url));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const agent = new http.Agent({ keepAlive: true });
  for (let i = 0; i < 8; i++) {
    const body = await new Promise((resolve, reject) => {
      http.get({ port: server.address().port, host: '127.0.0.1', path: '/' + i, agent }, (res) => {
        let text = ''; res.setEncoding('utf8');
        res.on('data', (d) => { text += d; }); res.on('end', () => resolve(text));
      }).on('error', reject);
    });
    assert.strictEqual(body, 'ok /' + i);
    await churn(30000);
  }
  agent.destroy();
  server.close();
  console.log('collections keep memory bounded and parsers alive');
})();
