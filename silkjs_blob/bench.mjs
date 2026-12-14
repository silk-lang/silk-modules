const task = process.argv[2];
const chunk = Buffer.alloc(131072, 65);
const source = new Blob([chunk, chunk]);
let checksum = 0;
for (let i = 0; i < 128; i++) {
  if (task === 'compose') {
    const value = new Blob([source, chunk, 'end'], { type: 'TEXT/X' });
    checksum += value.size + value.type.length;
  } else if (task === 'slice') {
    const value = source.slice(i, i + 196608, 'TEXT/X');
    checksum += value.size + value.type.length;
  } else if (task === 'read') {
    const buffer = await source.arrayBuffer();
    const bytes = new Uint8Array(buffer);
    checksum += buffer.byteLength + bytes[i] + bytes[buffer.byteLength - 1];
  } else if (task === 'stream') {
    const reader = source.stream().getReader();
    while (true) {
      const item = await reader.read();
      if (item.done) break;
      checksum += item.value.length;
    }
    reader.releaseLock();
  } else throw new Error('Unknown task');
}
console.log(task, checksum);
