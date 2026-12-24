// The same compiled Silk module runs in a private worker instance. No
// shared-memory or cross-origin isolation headers are needed.
onmessage = ({ data: module }) => {
  const { exports: guest } = new WebAssembly.Instance(module);
  let count = 0;
  for (let i = 0; i < 100; i++) {
    count += guest.prime_segment(i);
    postMessage({ name: "progress", value: i + 1 });
  }
  postMessage({ name: "answer", value: count });
  close();
};
