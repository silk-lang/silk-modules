// Keep setup and VM startup outside timed regions. Each round processes
// 32 MiB of uncompressed data. Checksum and byte totals are observables.
const z = require('node:zlib');
const source = Buffer.from('id=99 level=warning service=worker request=aa309b code=408 end\n'.repeat(4400)).subarray(0, 262144);
const gzip = z.gzipSync(source);
const runs = 128;
function test(name, fn, data) {
  fn(data);
  let sum = 0;
  const start = performance.now();
  for (let i = 0; i < runs; i++) {
    const value = fn(data);
    sum += typeof value === 'number' ? value : value.length;
  }
  const ms = performance.now() - start;
  console.log(JSON.stringify([name, sum, runs * source.length * 1000 / 1048576 / ms]));
}
test('gzip', z.gzipSync, source);
test('gunzip', z.gunzipSync, gzip);
test('crc32', z.crc32, source);
