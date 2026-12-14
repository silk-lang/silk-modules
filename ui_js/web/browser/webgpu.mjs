// Some software adapters cannot share a WebGPU canvas with a 2D compositor.
// Keep rendering on the application's own GPUDevice and stage the last
// completed picture. At most one map is outstanding, even on a slow device.
export function readbackContext(host, record, node, surface, resized) {
  const sink = surface.getContext('2d');
  if (!sink) return null;
  let config, texture, pending = false, requested = false;
  function clear() {
    texture?.destroy();
    texture = undefined;
    sink.clearRect(0,0,surface.width,surface.height);
    host.touch();
  }
  async function copy() {
    const source = texture;
    const {device,format} = config;
    const {width,height} = source;
    const bytesPerRow = Math.ceil(width / 64) * 256;
    const buffer = device.createBuffer({size:bytesPerRow*height, usage:GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ});
    try {
      const commands = device.createCommandEncoder();
      commands.copyTextureToBuffer({texture:source}, {buffer,bytesPerRow}, {width,height});
      device.queue.submit([commands.finish()]);
      await buffer.mapAsync(GPUMapMode.READ);
      if (texture !== source || host.nodes.get(record.id) !== record) return;
      const image = new ImageData(width,height);
      const data = new Uint8Array(buffer.getMappedRange());
      for (let y=0;y<height;y++) {
        const start = y*bytesPerRow;
        image.data.set(data.subarray(start,start+width*4), y*width*4);
      }
      if (format === 'bgra8unorm') {
        const pixels = image.data;
        for (let i=0;i<pixels.length;i+=4) {
          const red = pixels[i+2];
          pixels[i+2] = pixels[i];
          pixels[i] = red;
        }
      }
      sink.putImageData(image,0,0);
      host.touch();
    } finally { buffer.destroy(); }
  }
  function schedule() {
    requested = true;
    if (pending) return;
    pending = true;
    requestAnimationFrame(async () => {
      requested = false;
      try {
        if (texture && host.nodes.get(record.id) === record) await copy();
      } finally {
        pending = false;
        if (requested) schedule();
      }
    });
  }
  return {
    canvas:node,
    configure(options) {
      if (!['rgba8unorm','bgra8unorm'].includes(options.format)) throw new TypeError('Expected an 8-bit RGBA or BGRA canvas format');
      clear();
      config = {...options};
    },
    unconfigure() { clear(); config = undefined; },
    getConfiguration() { return config ? {...config} : null; },
    getCurrentTexture() {
      if (!config) throw new DOMException('WebGPU canvas is not configured','InvalidStateError');
      texture ??= config.device.createTexture({
        size:[surface.width,surface.height],
        format:config.format,
        usage:(config.usage ?? GPUTextureUsage.RENDER_ATTACHMENT) | GPUTextureUsage.COPY_SRC,
        viewFormats:config.viewFormats || [],
      });
      schedule();
      return texture;
    },
    _resized() { clear(); resized(); },
  };
}
