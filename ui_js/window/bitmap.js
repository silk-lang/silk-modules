// Adapted from @silkui/core image-bitmap.js. Keep snapshots in native storage
// for drawImage. Materialize straight RGBA bytes only for an explicit read.
const made = {};
let nextBitmap = 2147483648;
function invalidImage() {
  const err = new Error("The image is missing, closed or invalid");
  err.name = "InvalidStateError";
  return err;
}
class ImageBitmap {
  constructor(token, id, pair) {
    if (token !== made) throw new TypeError("ImageBitmap requires createImageBitmap");
    this.nodeId = id;
    this.width = pair[0];
    this.height = pair[1];
    this._bitmap = true;
    this.closed = false;
  }
  get _pixels() {
    if (this.closed) return null;
    return new ImageData(rgba(2101, this.nodeId, 0, 0, this.width, this.height), this.width, this.height);
  }
  close() {
    if (this.closed) return;
    send();
    native(2105, this.nodeId);
    this.closed = true;
    this.width = 0;
    this.height = 0;
  }
}
function snapshot(image, args) {
  send();
  if (!image || image.closed) throw invalidImage();
  const temp = ++nextBitmap;
  let source = image.nodeId;
  let size;
  if (image._kind === 5 && !image._ctx) { image.getContext("2d"); send(); }
  if (source) size = native(2203,source);
  else {
    source = temp;
    if (image.data) size = native(2202, temp, image.data, image.width, image.height);
    else size = native(2200, temp, image._bytes || image.src || image);
  }
  if (!size) throw invalidImage();
  if (source === temp && args.length === 0) return new ImageBitmap(made,temp,size);
  let result;
  try { result = resize(source,size,args); }
  catch (error) {
    if (source === temp) native(2105,temp);
    throw error;
  }
  if (source === temp) native(2105,temp);
  return result;
}
function resize(source,size,args) {
  let x = 0, y = 0, w = size[0], h = size[1];
  let options = args[0] || {};
  if (args.length >= 4) {
    options = args[4] || {};
    x = Math.trunc(args[0]);
    y = Math.trunc(args[1]);
    w = Math.trunc(args[2]);
    h = Math.trunc(args[3]);
    if (!w || !h || !Number.isFinite(w) || !Number.isFinite(h))
      throw new RangeError("Invalid crop dimensions");
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
  }
  const ow = options.resizeWidth;
  const oh = options.resizeHeight;
  if (ow === 0 || oh === 0) throw invalidImage();
  const width = ow || (oh ? Math.max(1,Math.round(w*oh/h)) : w);
  const height = oh || (ow ? Math.max(1,Math.round(h*ow/w)) : h);
  const id = ++nextBitmap;
  const result = native(2201,id,source,x,y,w,h,width,height,
    options.resizeQuality === "pixelated", options.imageOrientation === "flipY");
  if (!result) throw invalidImage();
  return new ImageBitmap(made,id,result);
}
globalThis.ImageBitmap = ImageBitmap;
globalThis.createImageBitmap = function (image, ...args) {
  try { return Promise.resolve(snapshot(image,args)); }
  catch (error) { return Promise.reject(error); }
};
