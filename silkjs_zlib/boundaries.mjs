// Extra cases for the host byte-range bridge and the Web Streams adapters.
import zlib, { crc32, deflateSync, inflateSync, gzipSync } from 'node:zlib';
const record = (...items) => console.log(JSON.stringify(items));
const original = Buffer.from('prefixHello, world!suffix');
const view = new DataView(original.buffer, original.byteOffset + 6, 13);
const back = inflateSync(deflateSync(view));
record('range', back.toString(), crc32(view, 0xffffffff), crc32(back, 0xffffffff));
const dictionary = Buffer.from('Hello, world!');
const decoder = zlib.createInflate({dictionary});
const packed = deflateSync(back, {dictionary});
dictionary.fill(0);
decoder.end(packed);
record('dictionary', Buffer.concat(await decoder.toArray()).toString());
for (const format of ['gzip', 'deflate', 'deflate-raw', 'brotli']) {
  const compressed = new Blob([back, ':', back]).stream().pipeThrough(new CompressionStream(format));
  const body = new Response(compressed.pipeThrough(new DecompressionStream(format)));
  record(format, await body.text(), body.bodyUsed);
}
for (const [format, encode] of [['gzip', gzipSync], ['brotli', zlib.brotliCompressSync]]) {
  const bytes = encode(back);
  const broken = [bytes.subarray(0, -1), Buffer.concat([bytes, Buffer.from([1])])];
  if (format === 'gzip') broken.push(Buffer.concat([bytes, bytes]));
  for (const data of broken) {
    try {
      const source = new Blob([data]).stream().pipeThrough(new DecompressionStream(format));
      await new Response(source).arrayBuffer();
      record(format, 'accepted');
    } catch (e) { record(format, e.name, e.code, e.cause?.code); }
  }
}
