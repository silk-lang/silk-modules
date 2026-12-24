// The codec runs in the native host. Queue notifications after the caller
// returns and invalidate jobs from earlier src assignments.
import { createElement } from "@silkui/core";
const host = globalThis.__ui;
const native = globalThis.__silkUI;
host.imageSource = function (image, uri) {
  if (image._requestedSrc === uri) return;
  send();
  const size = native(2200, image.nodeId, uri);
  image._requestedSrc = uri || "";
  const request = {};
  image._request = request;
  image.naturalWidth = size ? size[0] : 0;
  image.naturalHeight = size ? size[1] : 0;
  image.complete = !uri;
  if (!uri) return;
  queueMicrotask(() => {
    if (image._request !== request) return;
    image.complete = true;
    host.dispatch(size ? 17 : 18, image.nodeId, image.naturalWidth, image.naturalHeight);
    const handler = size ? image.onload : image.onerror;
    if (typeof handler === "function") handler.call(image, { type: size ? "load" : "error", target: image });
  });
};
host.imageDecode = function (image) {
  if (!image.naturalWidth) {
    const error = new Error("Image decoding failed");
    error.name = "EncodingError";
    return Promise.reject(error);
  }
  return Promise.resolve();
};
globalThis.Image = function (width, height) {
  const image = createElement("img");
  if (width !== undefined) { image.width = width; image.style.set({ width }); }
  if (height !== undefined) { image.height = height; image.style.set({ height }); }
  return image;
};
// Immutable snapshots of strings, byte buffers and other blobs.
class Blob {
  constructor(parts = [], options = {}) {
    const chunks = [];
    let size = 0;
    for (const part of parts) {
      let chunk;
      if (part instanceof Blob) chunk = part._bytes;
      else if (part instanceof ArrayBuffer) chunk = new Uint8Array(part);
      else if (ArrayBuffer.isView(part)) chunk = part;
      else chunk = new TextEncoder().encode(String(part));
      chunks.push(chunk);
      size += chunk.length;
    }
    const bytes = new Uint8Array(size);
    let at = 0;
    for (const chunk of chunks) { bytes.set(chunk,at); at += chunk.length; }
    this._bytes = bytes;
    this.size = size;
    this.type = String(options.type || "").toLowerCase();
  }
  arrayBuffer() { return Promise.resolve(this._bytes.slice().buffer); }
  bytes() { return Promise.resolve(this._bytes.slice()); }
  text() { return Promise.resolve(new TextDecoder().decode(this._bytes)); }
  slice(start, end, type) { return new Blob([this._bytes.subarray(start,end)], {type}); }
}
globalThis.Blob = Blob;
