const mode = process.argv[2];
let sum = 0;
if (mode === 'graph' || mode === 'general') {
  const shared = { id: 7 };
  const src = { nested: [shared, shared, { value: 10 }], shared };
  src.self = src;
  for (let i = 0; i < 1000; i++) {
    const copy = mode === 'graph' ? structuredClone(src) : structuredClone(src, {});
    if (
      copy === src ||
      copy.self !== copy ||
      copy.shared === shared ||
      copy.shared !== copy.nested[0] ||
      copy.nested[0] !== copy.nested[1]
    )
      throw new Error('Bad graph');
    sum += copy.shared.id + copy.nested[2].value;
  }
} else {
  let buffer = new ArrayBuffer(256 * 1024);
  new Uint8Array(buffer)[0] = 7;
  for (let i = 0; i < 128; i++) {
    const prev = buffer;
    buffer = mode === 'move' ? structuredClone(prev, { transfer: [prev] }) : structuredClone(prev);
    if (prev.byteLength !== (mode === 'move' ? 0 : 262144) || buffer === prev)
      throw new Error('Bad buffer');
    sum += new Uint8Array(buffer)[0];
  }
}
console.log(sum);
