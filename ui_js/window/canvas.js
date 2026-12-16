// Adapted from ui-js/src/canvas2d.js for the embedded SilkJS VM.
function hypot(x,y) { return Math.sqrt(x*x+y*y); }
function tangent(x) { return Math.sin(x)/Math.cos(x); }
function atan2(y,x) { return native(2110,y,x); }
function acos(x) { return native(2111,x); }
const SIZE = 1, FILL_RECT = 2, CLEAR_RECT = 3, FILL_PATH = 4, STROKE_PATH = 5, FILL_TEXT = 6;
const PUT_PIXELS = 7, DRAW_PIXELS = 8, DRAW_CANVAS = 9, CLIP_MASK = 10, EFFECTS = 11;
const COMPOSITE = {
  "source-over": 0, "source-in": 1, "source-out": 2, "source-atop": 3, "destination-over": 4,
  "destination-in": 5, "destination-out": 6, "destination-atop": 7, lighter: 8, copy: 9, xor: 10,
  multiply: 11, screen: 12, overlay: 13, darken: 14, lighten: 15, "color-dodge": 16,
  "color-burn": 17, "hard-light": 18, "soft-light": 19, difference: 20, exclusion: 21, hue: 22,
  saturation: 23, color: 24, luminosity: 25,
};
const REPEAT = { repeat: 3, "repeat-x": 1, "repeat-y": 2, "no-repeat": 0, "": 3 };
const LINEAR = 1, RADIAL = 2, CONIC = 3, PATTERN = 4;
const MOVE = 0, LINE = 1, QUAD = 2, CUBIC = 3, CLOSE = 4;
const CAPS = { butt: 0, round: 1, square: 2 };
const JOINS = { miter: 0, round: 2, bevel: 3 };
const ALIGNS = { start: 0, left: 0, center: 1, end: 2, right: 2 };
const BASELINES = { alphabetic: 0, top: 1, hanging: 2, middle: 3, ideographic: 4, bottom: 5 };
const HUGE = 1e9;

// A single reusable stream avoids a JS object allocation per coordinate.
// null starts an opcode and node id. false prefixes an integer field.
// Other numeric fields are doubles. The native host frames each command.
const pending = [];
function send() {
  if (!pending.length) return;
  const ok = native(2100, pending);
  pending.length = 0;
  if (!ok) throw new Error("Invalid canvas command");
}
const wire = {
  u32(v) { pending.push(false,v >>> 0); },
  f64(v) { pending.push(+v); },
  str(text) { pending.push(String(text)); },
  known(text) { pending.push(String(text)); },
  raw(bytes) { pending.push(bytes.slice()); },
  rect(l,t,r,b) { pending.push(l,t,r,b); },
  color(c,alpha) { pending.push(c[0],c[1],c[2],c[3]*alpha); }
};
function command(op, id) {
  if (!pending.length) queueMicrotask(send);
  pending.push(null,op,id);
  return wire;
}

const colors = new Map();
function parseColor(text) {
  const key = String(text);
  let result = colors.get(key);
  if (!result) {
    result = native(2102, key);
    if (colors.size > 256) colors.clear();
    if (result) colors.set(key, result);
  }
  return result;
}
class CanvasGradient {
  constructor(kind, geometry) {
    this._kind = kind;
    this._geometry = geometry;
    this._stops = [];
  }
  addColorStop(offset, color) {
    offset = +offset;
    if (!(offset >= 0 && offset <= 1)) throw new RangeError("The offset is outside 0 to 1.");
    const parsed = parseColor(String(color));
    if (!parsed) throw new SyntaxError("'" + color + "' is not a color");
    let at = this._stops.length;
    while (at > 0 && this._stops[at - 1][0] > offset) at--;
    this._stops.splice(at, 0, [offset, parsed]);
  }
}
// `source` is a context (another canvas) or an ImageData.
class CanvasPattern {
  constructor(source, repeat) {
    this._source = source;
    this._repeat = repeat;
    this._matrix = IDENTITY;
  }
  setTransform(m) {
    if (m === undefined) this._matrix = IDENTITY;
    else this._matrix = [m.a ?? m.m11 ?? 1, m.b ?? m.m12 ?? 0, m.c ?? m.m21 ?? 0, m.d ?? m.m22 ?? 1, m.e ?? m.m41 ?? 0, m.f ?? m.m42 ?? 0];
  }
}
// The color a style paints, or null when it is a gradient or a pattern.
function paintOf(style) {
  if (style instanceof CanvasGradient || style instanceof CanvasPattern) return null;
  return parseColor(style) ?? [0, 0, 0, 1];
}

// CSS `font`: [style] [variant] [weight] [stretch] size[/line-height] family, as
// "style weight size families" for the host, or null when it is not a font.

function parseFont(text) {
  const words = String(text).trim().split(" ");
  let italic = false, weight = 400;
  const scales = { px: 1, pt: 4 / 3, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4, em: 10, rem: 16, "%": 0.1 };
  for (let i = 0; i + 1 < words.length; i++) {
    const word = words[i].toLowerCase().split("/")[0];
    if (word === "italic" || word === "oblique") italic = true;
    if (word === "bold" || word === "bolder") weight = 700;
    if (word === "lighter") weight = 300;
    if (+word >= 100 && +word <= 900) weight = +word;
    const value = parseFloat(word);
    if (!(value > 0)) continue;
    let j = 0;
    while (j < word.length && ("0123456789.").includes(word[j])) j++;
    const size = value * scales[word.slice(j)];
    if (Number.isFinite(size))
      return (italic ? "italic " : "normal ") + weight + " " + size + " " + words.slice(i+1).join(" ");
  }
  return null;
}
const DEFAULT_FONT = "10px sans-serif";

// A path as numbers: a verb and its points. Returns the number of segments appended.
function arcPoints(out, m, isId, cx, cy, rx, ry, rotation, start, end, counterclockwise, connect) {
  let sweep = end - start;
  const full = Math.PI * 2;
  if (!counterclockwise && sweep < 0) sweep = (sweep % full) + full;
  if (counterclockwise && sweep > 0) sweep = (sweep % full) - full;
  if (Math.abs(end - start) >= full) sweep = counterclockwise ? -full : full;
  const verb0 = connect ? LINE : MOVE;
  const hasRot = rotation !== 0;
  const cos = hasRot ? Math.cos(rotation) : 1;
  const sin = hasRot ? Math.sin(rotation) : 0;
  let a = Math.cos(start), b = Math.sin(start);
  let fx = rx * a, fy = ry * b;
  let x0 = hasRot ? cx + fx * cos - fy * sin : cx + fx;
  let y0 = hasRot ? cy + fx * sin + fy * cos : cy + fy;
  if (isId) {
    out.push(verb0, x0, y0);
  } else {
    out.push(verb0, m[0] * x0 + m[2] * y0 + m[4], m[1] * x0 + m[3] * y0 + m[5]);
  }
  const segments = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2) - 1e-9));
  const step = sweep / segments;
  const k = (4 / 3) * tangent(step / 4);
  let angle = start;
  const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5];
  for (let i = 0; i < segments; i++) {
    const next = angle + step;
    const c = Math.cos(next), d = Math.sin(next);
    const p1x = rx * (a - k * b), p1y = ry * (b + k * a);
    const p2x = rx * (c + k * d), p2y = ry * (d - k * c);
    const ex = rx * c, ey = ry * d;
    let r1x, r1y, r2x, r2y, r3x, r3y;
    if (hasRot) {
      r1x = cx + p1x * cos - p1y * sin; r1y = cy + p1x * sin + p1y * cos;
      r2x = cx + p2x * cos - p2y * sin; r2y = cy + p2x * sin + p2y * cos;
      r3x = cx + ex * cos - ey * sin;   r3y = cy + ex * sin + ey * cos;
    } else {
      r1x = cx + p1x; r1y = cy + p1y;
      r2x = cx + p2x; r2y = cy + p2y;
      r3x = cx + ex;  r3y = cy + ey;
    }
    if (isId) {
      out.push(CUBIC, r1x, r1y, r2x, r2y, r3x, r3y);
    } else {
      out.push(
        CUBIC,
        m0 * r1x + m2 * r1y + m4, m1 * r1x + m3 * r1y + m5,
        m0 * r2x + m2 * r2y + m4, m1 * r2x + m3 * r2y + m5,
        m0 * r3x + m2 * r3y + m4, m1 * r3x + m3 * r3y + m5,
      );
    }
    angle = next;
    a = c;
    b = d;
  }
  return segments + 1;
}
const apply = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
const IDENTITY = [1, 0, 0, 1, 0, 0];
const isIdentityMatrix = (m) => m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
const finite = (...values) => values.every((value) => Number.isFinite(value));

// The path methods of a context and of `Path2D`, which keep points in device pixels under
// `_transform()` and remember the last point in user space for arcTo.
class PathMethods {
  _begin() {
    this._points = [];
    this._segments = 0;
    this._box = null;
    this._open = false;
    this._lastX = 0;
    this._lastY = 0;
    this._firstX = 0;
    this._firstY = 0;
  }
  moveTo(x, y) {
    if (!(Number.isFinite(x) && Number.isFinite(y))) return;
    const pts = this._points;
    if (this._isIdentity()) {
      pts.push(MOVE, x, y);
    } else {
      const m = this._transform();
      pts.push(MOVE, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    }
    this._segments++;
    this._open = true;
    this._lastX = this._firstX = x;
    this._lastY = this._firstY = y;
  }
  lineTo(x, y) {
    if (!(Number.isFinite(x) && Number.isFinite(y))) return;
    const verb = this._open ? LINE : MOVE;
    const pts = this._points;
    if (this._isIdentity()) {
      pts.push(verb, x, y);
    } else {
      const m = this._transform();
      pts.push(verb, m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    }
    this._segments++;
    if (!this._open) {
      this._firstX = x;
      this._firstY = y;
      this._open = true;
    }
    this._lastX = x;
    this._lastY = y;
  }
  quadraticCurveTo(x1, y1, x, y) {
    if (!(Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x) && Number.isFinite(y))) return;
    if (!this._open) this.moveTo(x1, y1);
    const pts = this._points;
    if (this._isIdentity()) {
      pts.push(QUAD, x1, y1, x, y);
    } else {
      const m = this._transform();
      pts.push(QUAD, m[0] * x1 + m[2] * y1 + m[4], m[1] * x1 + m[3] * y1 + m[5], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]);
    }
    this._segments++;
    this._lastX = x;
    this._lastY = y;
  }
  bezierCurveTo(x1, y1, x2, y2, x, y) {
    if (!(Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2) && Number.isFinite(x) && Number.isFinite(y))) return;
    if (!this._open) this.moveTo(x1, y1);
    const pts = this._points;
    if (this._isIdentity()) {
      pts.push(CUBIC, x1, y1, x2, y2, x, y);
    } else {
      const m = this._transform();
      pts.push(
        CUBIC,
        m[0] * x1 + m[2] * y1 + m[4], m[1] * x1 + m[3] * y1 + m[5],
        m[0] * x2 + m[2] * y2 + m[4], m[1] * x2 + m[3] * y2 + m[5],
        m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5],
      );
    }
    this._segments++;
    this._lastX = x;
    this._lastY = y;
  }
  closePath() {
    if (!this._open) return;
    const fx = this._firstX, fy = this._firstY;
    this._lastX = fx;
    this._lastY = fy;
    const pts = this._points;
    if (this._isIdentity()) {
      pts.push(CLOSE, MOVE, fx, fy);
    } else {
      const m = this._transform();
      pts.push(CLOSE, MOVE, m[0] * fx + m[2] * fy + m[4], m[1] * fx + m[3] * fy + m[5]);
    }
    this._segments += 2;
  }
  // As moveTo, three lineTo and closePath. A path that is only this rectangle under an
  // axis-aligned transform keeps it in `_box`, so clip() need not find it in the points.
  rect(x, y, w, h) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h))) return;
    const points = this._points;
    const empty = points.length === 0;
    let x0, y0, x1, y1, x2, y2, x3, y3;
    const isId = this._isIdentity();
    let m = IDENTITY;
    if (isId) {
      x0 = x; y0 = y;
      x1 = x + w; y1 = y;
      x2 = x + w; y2 = y + h;
      x3 = x; y3 = y + h;
    } else {
      m = this._transform();
      const xw = x + w, yh = y + h;
      x0 = m[0] * x + m[2] * y + m[4];  y0 = m[1] * x + m[3] * y + m[5];
      x1 = m[0] * xw + m[2] * y + m[4]; y1 = m[1] * xw + m[3] * y + m[5];
      x2 = m[0] * xw + m[2] * yh + m[4]; y2 = m[1] * xw + m[3] * yh + m[5];
      x3 = m[0] * x + m[2] * yh + m[4]; y3 = m[1] * x + m[3] * yh + m[5];
    }
    points.push(MOVE, x0, y0, LINE, x1, y1, LINE, x2, y2, LINE, x3, y3, CLOSE, MOVE, x0, y0);
    this._segments += 6;
    this._open = true;
    this._lastX = this._firstX = x;
    this._lastY = this._firstY = y;
    if (empty && (isId || (m[1] === 0 && m[2] === 0)) && w !== 0 && h !== 0) {
      this._box = [Math.min(x0, x2), Math.min(y0, y2), Math.max(x0, x2), Math.max(y0, y2)];
      this._boxLength = points.length;
    }
  }
  roundRect(x, y, w, h, radii = 0) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h))) return;
    const list = Array.isArray(radii) ? radii : [radii];
    const r = list.map((value) => (typeof value === "object" && value !== null ? +value.x || 0 : +value || 0));
    const [tl, tr, br, bl] = r.length === 1 ? [r[0], r[0], r[0], r[0]] : r.length === 2 ? [r[0], r[1], r[0], r[1]] : r.length === 3 ? [r[0], r[1], r[2], r[1]] : r;
    const limit = Math.min(Math.abs(w), Math.abs(h)) / 2;
    const c = (value) => Math.min(Math.max(value, 0), limit);
    this.moveTo(x + c(tl), y);
    this.arcTo(x + w, y, x + w, y + h, c(tr));
    this.arcTo(x + w, y + h, x, y + h, c(br));
    this.arcTo(x, y + h, x, y, c(bl));
    this.arcTo(x, y, x + w, y, c(tl));
    this.closePath();
  }
  arc(x, y, radius, start, end, counterclockwise = false) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(radius) && Number.isFinite(start) && Number.isFinite(end))) return;
    if (radius < 0) throw new RangeError("The radius is negative.");
    this._segments += arcPoints(this._points, this._transform(), this._isIdentity(), x, y, radius, radius, 0, start, end, counterclockwise, this._open);
    if (!this._open) {
      this._firstX = x + radius * Math.cos(start);
      this._firstY = y + radius * Math.sin(start);
      this._open = true;
    }
    this._lastX = x + radius * Math.cos(end);
    this._lastY = y + radius * Math.sin(end);
  }
  ellipse(x, y, rx, ry, rotation, start, end, counterclockwise = false) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(rx) && Number.isFinite(ry) && Number.isFinite(rotation) && Number.isFinite(start) && Number.isFinite(end))) return;
    if (rx < 0 || ry < 0) throw new RangeError("The radius is negative.");
    this._segments += arcPoints(this._points, this._transform(), this._isIdentity(), x, y, rx, ry, rotation, start, end, counterclockwise, this._open);
    if (!this._open) {
      const cos0 = Math.cos(rotation), sin0 = Math.sin(rotation);
      const sx = rx * Math.cos(start), sy = ry * Math.sin(start);
      this._firstX = x + sx * cos0 - sy * sin0;
      this._firstY = y + sx * sin0 + sy * cos0;
      this._open = true;
    }
    const cos = Math.cos(rotation), sin = Math.sin(rotation);
    const px = rx * Math.cos(end), py = ry * Math.sin(end);
    this._lastX = x + px * cos - py * sin;
    this._lastY = y + px * sin + py * cos;
  }
  arcTo(x1, y1, x2, y2, radius) {
    if (!(Number.isFinite(x1) && Number.isFinite(y1) && Number.isFinite(x2) && Number.isFinite(y2) && Number.isFinite(radius))) return;
    if (!this._open) this.moveTo(x1, y1);
    const x0 = this._lastX, y0 = this._lastY;
    const ax = x0 - x1, ay = y0 - y1, bx = x2 - x1, by = y2 - y1;
    const la = hypot(ax, ay), lb = hypot(bx, by);
    const cross = ax * by - ay * bx;
    if (radius === 0 || la === 0 || lb === 0 || Math.abs(cross) < 1e-9) {
      this.lineTo(x1, y1);
      return;
    }
    const angle = acos(Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb))));
    const distance = radius / tangent(angle / 2);
    const t0x = x1 + (ax / la) * distance, t0y = y1 + (ay / la) * distance;
    const t1x = x1 + (bx / lb) * distance, t1y = y1 + (by / lb) * distance;
    const ux = ax / la + bx / lb, uy = ay / la + by / lb;
    const lu = hypot(ux, uy);
    const center = radius / Math.sin(angle / 2);
    const cx = x1 + (ux / lu) * center, cy = y1 + (uy / lu) * center;
    const start = atan2(t0y - cy, t0x - cx);
    const end = atan2(t1y - cy, t1x - cx);
    this.lineTo(t0x, t0y);
    this._segments += arcPoints(this._points, this._transform(), this._isIdentity(), cx, cy, radius, radius, 0, start, end, cross > 0, true);
    this._lastX = t1x;
    this._lastY = t1y;
  }
};

class Path2D {
  constructor(path) {
    this._begin();
    if (path instanceof Path2D) {
      this._points = path._points.slice();
      this._segments = path._segments;
      this._open = path._open;
      this._lastX = path._lastX;
      this._lastY = path._lastY;
      this._firstX = path._firstX;
      this._firstY = path._firstY;
    }
  }
  _transform() {
    return IDENTITY;
  }
  _isIdentity() {
    return true;
  }
  addPath(path, transform) {
    if (!(path instanceof Path2D)) return;
    const m = transform ? [transform.a ?? 1, transform.b ?? 0, transform.c ?? 0, transform.d ?? 1, transform.e ?? 0, transform.f ?? 0] : IDENTITY;
    this._points.push(...mapPoints(path._points, m));
    this._segments += path._segments;
  }
}

// `points` (made under the identity) under `m`.
function mapPoints(points, m) {
  const out = [];
  let i = 0;
  while (i < points.length) {
    const verb = points[i++];
    out.push(verb);
    const count = verb === MOVE || verb === LINE ? 1 : verb === QUAD ? 2 : verb === CUBIC ? 3 : 0;
    for (let k = 0; k < count; k++) {
      const q = apply(m, [points[i], points[i + 1]]);
      out.push(q[0], q[1]);
      i += 2;
    }
  }
  return out;
}
function segmentCount(points) {
  let count = 0;
  let i = 0;
  while (i < points.length) {
    const verb = points[i++];
    i += verb === MOVE || verb === LINE ? 2 : verb === QUAD ? 4 : verb === CUBIC ? 6 : 0;
    count++;
  }
  return count;
}
function boundsOf(points) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  let i = 0;
  while (i < points.length) {
    const verb = points[i++];
    const count = verb === MOVE || verb === LINE ? 1 : verb === QUAD ? 2 : verb === CUBIC ? 3 : 0;
    for (let k = 0; k < count; k++) {
      x0 = Math.min(x0, points[i]);
      x1 = Math.max(x1, points[i]);
      y0 = Math.min(y0, points[i + 1]);
      y1 = Math.max(y1, points[i + 1]);
      i += 2;
    }
  }
  return x0 <= x1 ? [x0, y0, x1, y1] : [0, 0, 0, 0];
}

class ImageData {
  constructor(dataOrWidth, widthOrHeight, height) {
    if (typeof dataOrWidth === "number") {
      this.width = dataOrWidth >>> 0;
      this.height = widthOrHeight >>> 0;
      if (!this.width || !this.height || this.width*this.height > 16777216) throw new RangeError("Invalid image dimensions");
      this.data = new Uint8ClampedArray(this.width*this.height*4);
    } else {
      this.data = dataOrWidth;
      this.width = widthOrHeight >>> 0;
      this.height = height ?? this.data.length / 4 / this.width;
    }
    this.colorSpace = "srgb";
  }
}

class TextMetrics {
  constructor(values) {
    const [width, ascent, descent, left, right, inkAscent, inkDescent] = values;
    this.width = width;
    this.actualBoundingBoxLeft = left;
    this.actualBoundingBoxRight = right;
    this.actualBoundingBoxAscent = inkAscent;
    this.actualBoundingBoxDescent = inkDescent;
    this.fontBoundingBoxAscent = ascent;
    this.fontBoundingBoxDescent = descent;
    this.emHeightAscent = ascent;
    this.emHeightDescent = descent;
    this.alphabeticBaseline = 0;
    this.hangingBaseline = ascent * 0.8;
    this.ideographicBaseline = -descent;
  }
}

const matrix = (m) => {
  const value = typeof DOMMatrix === "function" ? new DOMMatrix(m) : {};
  if (typeof DOMMatrix !== "function") {
    { const values = m; value.a = values[0]; value.b = values[1]; value.c = values[2]; value.d = values[3]; value.e = values[4]; value.f = values[5]; }
    { const values = m; value.m11 = values[0]; value.m12 = values[1]; value.m21 = values[2]; value.m22 = values[3]; value.m41 = values[4]; value.m42 = values[5]; }
    value.is2D = true;
    value.isIdentity = m[0] === 1 && m[1] === 0 && m[2] === 0 && m[3] === 1 && m[4] === 0 && m[5] === 0;
  }
  return value;
};
const multiply = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];

function initialState(width, height) {
  return {
    transform: IDENTITY,
    identity: true,
    inverse: IDENTITY,
    clip: [0, 0, width, height],
    // Clips that are not rectangles, in device pixels: [{ points, rule }], and their number.
    clipPaths: [],
    clipId: 0,
    shadow: [0, 0, 0, 0],
    fillStyle: "#000000",
    fill: [0, 0, 0, 1],
    strokeStyle: "#000000",
    stroke: [0, 0, 0, 1],
    globalAlpha: 1,
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    miterLimit: 10,
    lineDash: [],
    lineDashOffset: 0,
    font: DEFAULT_FONT,
    fontKey: parseFont(DEFAULT_FONT),
    textAlign: "start",
    textBaseline: "alphabetic",
    direction: "inherit",
    globalCompositeOperation: "source-over",
    imageSmoothingEnabled: true,
    imageSmoothingQuality: "low",
    shadowBlur: 0,
    shadowColor: "rgba(0, 0, 0, 0)",
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    filter: "none",
    letterSpacing: "0px",
    wordSpacing: "0px",
    fontKerning: "auto",
    fontStretch: "normal",
    fontVariantCaps: "normal",
    textRendering: "auto",
  };
}

const PLAIN = ["globalAlpha", "lineWidth", "miterLimit", "lineDashOffset", "shadowBlur", "shadowOffsetX", "shadowOffsetY"];
const WORDS = {
  lineCap: CAPS, lineJoin: JOINS, textAlign: ALIGNS, textBaseline: BASELINES,
  direction: { ltr: 1, rtl: 1, inherit: 1 }, imageSmoothingQuality: { low: 1, medium: 1, high: 1 },
  fontKerning: { auto: 1, normal: 1, none: 1 }, textRendering: { auto: 1, optimizeSpeed: 1, optimizeLegibility: 1, geometricPrecision: 1 },
};

class CanvasRenderingContext2D {
  constructor(canvas, options) {
    this.canvas = canvas;
    this._alpha = !options || options.alpha !== false;
    this._node = canvas.nodeId;
    this._reset();
  }
  _reset() {
    const width = Math.max(1, this.canvas.width | 0);
    const height = Math.max(1, this.canvas.height | 0);
    this._state = initialState(width, height);
    this._stack = [];
    // The clip whose mask the host keeps for this canvas.
    this._sentClip = 0;
    this._begin();
    const w = command(SIZE, this._node);
    w.u32(width);
    w.u32(height);
    w.u32(this._alpha ? 0 : 1);
  }
  // The canvas's width or height was set: the bitmap and the state start again.
  _resized() {
    this._reset();
  }
  _transform() {
    return this._state.transform;
  }
  _isIdentity() {
    return this._state.identity;
  }
  getContextAttributes() {
    return { alpha: this._alpha, desynchronized: false, colorSpace: "srgb", willReadFrequently: false };
  }
  reset() {
    this._reset();
  }
  isContextLost() {
    return false;
  }

  save() {
    this._stack.push(this._state);
    this._state = Object.assign({}, this._state);
  }
  restore() {
    if (this._stack.length) this._state = this._stack.pop();
  }

  get fillStyle() {
    return this._state.fillStyle;
  }
  set fillStyle(value) {
    if (typeof value === "string") {
      if (value === this._state.fillStyle) return;
      const parsed = parseColor(value);
      if (!parsed) return;
      this._state.fillStyle = value;
      this._state.fill = parsed;
      return;
    }
    if (value instanceof CanvasGradient || value instanceof CanvasPattern) {
      this._state.fillStyle = value;
      this._state.fill = null;
      return;
    }
    const str = String(value);
    if (str === this._state.fillStyle) return;
    const parsed = parseColor(str);
    if (!parsed) return;
    this._state.fillStyle = str;
    this._state.fill = parsed;
  }
  get strokeStyle() {
    return this._state.strokeStyle;
  }
  set strokeStyle(value) {
    if (typeof value === "string") {
      if (value === this._state.strokeStyle) return;
      const parsed = parseColor(value);
      if (!parsed) return;
      this._state.strokeStyle = value;
      this._state.stroke = parsed;
      return;
    }
    if (value instanceof CanvasGradient || value instanceof CanvasPattern) {
      this._state.strokeStyle = value;
      this._state.stroke = null;
      return;
    }
    const str = String(value);
    if (str === this._state.strokeStyle) return;
    const parsed = parseColor(str);
    if (!parsed) return;
    this._state.strokeStyle = str;
    this._state.stroke = parsed;
  }
  get font() {
    return this._state.font;
  }
  set font(value) {
    const str = typeof value === "string" ? value : String(value);
    if (str === this._state.font) return;
    const parsed = parseFont(str);
    if (!parsed) return;
    this._state.font = str;
    this._state.fontKey = parsed;
  }

  setLineDash(segments) {
    const values = segments.map(n=>+n);
    if (values.some((value) => !Number.isFinite(value) || value < 0)) return;
    this._state.lineDash = values.length % 2 ? [...values,...values] : values;
  }
  getLineDash() {
    return this._state.lineDash.slice();
  }

  // Transforms.
  setTransform(a, b, c, d, e, f) {
    if (typeof a === "object" && a !== null) { const m = a; a=m.a??1; b=m.b??0; c=m.c??0; d=m.d??1; e=m.e??0; f=m.f??0; }
    else if (a === undefined) {
      this._state.transform = IDENTITY;
      this._state.identity = true;
      this._state.inverse = IDENTITY;
      return;
    }
    if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d) && Number.isFinite(e) && Number.isFinite(f))) return;
    const m = [+a, +b, +c, +d, +e, +f];
    const id = isIdentityMatrix(m);
    this._state.transform = id ? IDENTITY : m;
    this._state.identity = id;
    this._state.inverse = id ? IDENTITY : undefined;
  }
  getTransform() {
    return matrix(this._state.transform);
  }
  resetTransform() {
    this._state.transform = IDENTITY;
    this._state.identity = true;
    this._state.inverse = IDENTITY;
  }
  transform(a, b, c, d, e, f) {
    if (!(Number.isFinite(a) && Number.isFinite(b) && Number.isFinite(c) && Number.isFinite(d) && Number.isFinite(e) && Number.isFinite(f))) return;
    const m = multiply(this._state.transform, [a, b, c, d, e, f]);
    const id = isIdentityMatrix(m);
    this._state.transform = id ? IDENTITY : m;
    this._state.identity = id;
    this._state.inverse = id ? IDENTITY : undefined;
  }
  translate(x, y) {
    this.transform(1, 0, 0, 1, x, y);
  }
  scale(x, y) {
    this.transform(x, 0, 0, y, 0, 0);
  }
  rotate(angle) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    this.transform(cos, sin, -sin, cos, 0, 0);
  }

  // Paths.
  beginPath() {
    this._begin();
  }
  // The points of `path` (a Path2D) under the current transform, or the current path.
  _pointsOf(path) {
    return path instanceof Path2D ? mapPoints(path._points, this._state.transform) : this._points;
  }
  _clipped(w) {
    const clip = this._state.clip;
    w.rect(clip[0], clip[1], clip[2], clip[3]);
    return w;
  }
  // Sends what the next draw needs beyond a color over the bitmap: the clip mask, and EFFECTS
  // (`style` a gradient or pattern, a shadow, another operation). Returns the alpha the draw's
  // own colors carry (EFFECTS carries globalAlpha), or -1 when nothing would be drawn.
  // `op` overrides the composite operation with no shadow and no globalAlpha (clearRect).
  _effects(style, op) {
    const s = this._state;
    const clip = s.clip;
    if (!(clip[0] < clip[2] && clip[1] < clip[3])) return -1;
    const masked = s.clipPaths.length > 0;
    const painted = typeof style === "object" && style !== null && (style instanceof CanvasGradient || style instanceof CanvasPattern);
    if (op === undefined && !masked && !painted && s.shadow[3] === 0 && s.globalCompositeOperation === "source-over") {
      return s.globalAlpha;
    }
    const plain = op !== undefined;
    if (op === undefined) op = COMPOSITE[s.globalCompositeOperation];
    if (masked && this._sentClip !== s.clipId) {
      const w = this._clipped(command(CLIP_MASK, this._node));
      w.u32(s.clipPaths.length);
      for (const pair of s.clipPaths) {
        const points = pair.points, rule = pair.rule;
        w.u32(rule);
        writePath(w, points);
      }
      this._sentClip = s.clipId;
    }
    const shadow = !plain && s.shadow[3] > 0 && (s.shadowBlur > 0 || s.shadowOffsetX !== 0 || s.shadowOffsetY !== 0);
    if (!masked && !shadow && op === 0 && !painted) return s.globalAlpha;
    let inverse = null;
    if (painted) {
      inverse = invert(style instanceof CanvasPattern ? multiply(s.transform, style._matrix) : s.transform);
      if (!inverse) return -1;
    }
    const w = this._clipped(command(EFFECTS, this._node));
    w.u32(op);
    w.f64(plain ? 1 : s.globalAlpha);
    w.u32(masked ? 1 : 0);
    w.u32(s.imageSmoothingEnabled ? 1 : 0);
    w.color(shadow ? s.shadow : [0, 0, 0, 0], 1);
    w.f64(s.shadowBlur);
    w.f64(s.shadowOffsetX);
    w.f64(s.shadowOffsetY);
    if (!painted) {
      w.u32(0);
      return 1;
    }
    w.u32(style instanceof CanvasGradient ? style._kind : PATTERN);
    for (const value of inverse) w.f64(value);
    if (style instanceof CanvasGradient) {
      for (let i = 0; i < 6; i++) w.f64(style._geometry[i] ?? 0);
      w.u32(style._stops.length);
      for (const pair of style._stops) {
        const offset = pair[0], color = pair[1];
        w.f64(offset);
        w.color(color, 1);
      }
    } else {
      const image = style._source;
      w.u32(REPEAT[style._repeat]);
      w.u32(image.width);
      w.u32(image.height);

      w.raw(image.data);
    }
    return 1;
  }
  _strokeStyle(w) {
    const s = this._state;
    const dashLen = s.lineDash.length;

    const v = w;
    v.f64(+s.lineWidth);
    v.u32(CAPS[s.lineCap]);
    v.u32(JOINS[s.lineJoin]);
    v.f64(+s.miterLimit);
    v.u32(dashLen);

    if (dashLen > 0) {
      const dash = s.lineDash;
      for (let i = 0; i < dashLen; i++) {
        v.f64(+dash[i]);

      }
    }
    v.f64(+s.lineDashOffset);
  }
  fill(path, rule) {
    if (typeof path === "string") { const values = [undefined, path]; path = values[0]; rule = values[1]; }
    const isPath2d = path instanceof Path2D;
    const points = isPath2d ? path._points : this._points;
    if (!points.length) return;
    const s = this._state;
    const alpha = this._effects(s.fillStyle);
    if (alpha < 0) return;
    const w = command(FILL_PATH, this._node);

    const v = w;
    const clip = s.clip;
    const rgba = s.fill ?? WHITE;
    v.f64(clip[0]);
    v.f64(clip[1]);
    v.f64(clip[2]);
    v.f64(clip[3]);
    v.f64(rgba[0]);
    v.f64(rgba[1]);
    v.f64(rgba[2]);
    v.f64(rgba[3] * alpha);
    v.u32(rule === "evenodd" ? 1 : 0);

    if (isPath2d && !s.identity) {
      writeMappedPath(w, points, path._segments, s.transform);
    } else {
      writePath(w, points, isPath2d ? path._segments : this._segments);
    }
  }
  // The path goes in user space with the transform, so the line width, dashes and joins follow
  // the transform as a browser strokes them.
  stroke(path) {
    const isPath2d = path instanceof Path2D;
    const points = isPath2d ? path._points : this._points;
    if (!points.length) return;
    const s = this._state;
    let inverse = s.inverse;
    if (inverse === undefined) {
      inverse = invert(s.transform);
      s.inverse = inverse;
    }
    if (!inverse) return;
    const alpha = this._effects(s.strokeStyle);
    if (alpha < 0) return;
    const w = command(STROKE_PATH, this._node);

    const v = w;
    const clip = s.clip;
    const rgba = s.stroke ?? WHITE;
    v.f64(clip[0]);
    v.f64(clip[1]);
    v.f64(clip[2]);
    v.f64(clip[3]);
    v.f64(rgba[0]);
    v.f64(rgba[1]);
    v.f64(rgba[2]);
    v.f64(rgba[3] * alpha);
    v.u32(0);

    this._strokeStyle(w);

    const m = s.transform;
    v.f64(m[0]);
    v.f64(m[1]);
    v.f64(m[2]);
    v.f64(m[3]);
    v.f64(m[4]);
    v.f64(m[5]);

    if (isPath2d || s.identity) {
      // Path2D points are already in user space; current path under identity is also in user space.
      writePath(w, points, isPath2d ? path._segments : this._segments);
    } else {
      writeMappedPath(w, points, this._segments, inverse);
    }
  }
  clip(path, rule) {
    if (typeof path === "string") { const values = [undefined, path]; path = values[0]; rule = values[1]; }
    const points = this._pointsOf(path);
    const rect = !(path instanceof Path2D) && this._box && this._boxLength === points.length ? this._box : rectOf(points);
    const bounds = rect ?? boundsOf(points);
    const s = this._state;
    const clip = s.clip;
    s.clip = [Math.max(clip[0], bounds[0]), Math.max(clip[1], bounds[1]), Math.min(clip[2], bounds[2]), Math.min(clip[3], bounds[3])];
    if (!rect) {
      s.clipPaths = [...s.clipPaths, { points: points.slice(), rule: rule === "evenodd" ? 1 : 0 }];
      s.clipId = ++clipCount;
    }
  }
  // `x`, `y` are in canvas pixels, as the points are.
  isPointInPath(path, x, y, rule) {
    if (!(path instanceof Path2D)) { const values = [undefined, path, x, y]; path = values[0]; x = values[1]; y = values[2]; rule = values[3]; }
    if (!finite(x, y)) return false;
    const lines = flatten(this._pointsOf(path));
    let winding = 0;
    for (let i = 0; i < lines.length; i += 4) {
      const [x0, y0, x1, y1] = [lines[i], lines[i + 1], lines[i + 2], lines[i + 3]];
      if ((y0 <= y) !== (y1 <= y)) {
        const cross = x0 + ((y - y0) / (y1 - y0)) * (x1 - x0);
        if (cross > x) winding += y1 > y0 ? 1 : -1;
      }
    }
    return rule === "evenodd" ? winding % 2 !== 0 : winding !== 0;
  }
  isPointInStroke(path, x, y) {
    if (!(path instanceof Path2D)) { const values = [undefined, path, x]; path = values[0]; x = values[1]; y = values[2]; }
    if (!finite(x, y)) return false;
    const m = this._state.transform;
    const half = (this._state.lineWidth * (Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1)) / 2;
    const lines = flatten(this._pointsOf(path));
    for (let i = 0; i < lines.length; i += 4) {
      const [x0, y0, x1, y1] = [lines[i], lines[i + 1], lines[i + 2], lines[i + 3]];
      const dx = x1 - x0, dy = y1 - y0;
      const length = dx * dx + dy * dy;
      const t = length ? Math.max(0, Math.min(1, ((x - x0) * dx + (y - y0) * dy) / length)) : 0;
      if (hypot(x - (x0 + t * dx), y - (y0 + t * dy)) <= half) return true;
    }
    return false;
  }

  // Rectangles.
  _axisAligned() {
    const m = this._state.transform;
    return m[1] === 0 && m[2] === 0;
  }
  _deviceRect(x, y, w, h) {
    const m = this._state.transform;
    const a = apply(m, [x, y]), b = apply(m, [x + w, y + h]);
    return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
  }
  fillRect(x, y, w, h) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h)) || w === 0 || h === 0) return;
    const s = this._state;
    const m = s.transform;
    if (!s.identity && (m[1] !== 0 || m[2] !== 0)) {
      const path = new Path2D();
      path.rect(x, y, w, h);
      return this.fill(path);
    }
    const alpha = this._effects(s.fillStyle);
    if (alpha < 0) return;
    let ax, ay, bx, by;
    if (s.identity) {
      ax = x; ay = y; bx = x + w; by = y + h;
    } else {
      ax = m[0] * x + m[4]; ay = m[3] * y + m[5];
      bx = m[0] * (x + w) + m[4]; by = m[3] * (y + h) + m[5];
    }
    command(FILL_RECT, this._node);
    const clip = s.clip;
    const c = s.fill ?? WHITE;
    pending.push(clip[0], clip[1], clip[2], clip[3],
      c[0], c[1], c[2], c[3]*alpha, ax < bx ? ax : bx, ay < by ? ay : by,
      ax > bx ? ax : bx, ay > by ? ay : by);
  }
  strokeRect(x, y, w, h) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h))) return;
    const path = new Path2D();
    path.rect(x, y, w, h);
    this.stroke(path);
  }
  clearRect(x, y, w, h) {
    if (!(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(w) && Number.isFinite(h)) || w === 0 || h === 0) return;
    const s = this._state;
    const m = s.transform;
    if ((s.identity || (m[1] === 0 && m[2] === 0)) && !s.clipPaths.length) {
      let ax, ay, bx, by;
      if (s.identity) {
        ax = x; ay = y; bx = x + w; by = y + h;
      } else {
        ax = m[0] * x + m[4]; ay = m[3] * y + m[5];
        bx = m[0] * (x + w) + m[4]; by = m[3] * (y + h) + m[5];
      }
      command(CLEAR_RECT, this._node);
      const clip = s.clip;
      pending.push(clip[0], clip[1], clip[2], clip[3],
        ax < bx ? ax : bx, ay < by ? ay : by,
        ax > bx ? ax : bx, ay > by ? ay : by);
      return;
    }
    // Erased as a fill that takes away what it covers.
    if (this._effects(null, COMPOSITE["destination-out"]) < 0) return;
    const writer = this._clipped(command(FILL_PATH, this._node));
    writer.color([0, 0, 0, 1], 1);
    writer.u32(0);
    writeMappedPath(writer, [MOVE, x, y, LINE, x + w, y, LINE, x + w, y + h, LINE, x, y + h, CLOSE], 5, m);
  }

  // Text.
  fillText(text, x, y, maxWidth) {
    this._text(text, x, y, maxWidth, false);
  }
  strokeText(text, x, y, maxWidth) {
    this._text(text, x, y, maxWidth, true);
  }
  _text(text, x, y, maxWidth, stroke) {
    if (!(Number.isFinite(x) && Number.isFinite(y))) return;
    const s = this._state;
    const alpha = this._effects(stroke ? s.strokeStyle : s.fillStyle);
    if (alpha < 0) return;
    const w = this._clipped(command(FILL_TEXT, this._node));
    w.color((stroke ? s.stroke : s.fill) ?? WHITE, alpha);
    w.known(s.fontKey);
    text = String(text);
    w.str(String(text));
    w.f64(x);
    w.f64(y);
    for (const value of s.transform) w.f64(value);
    w.u32(ALIGNS[s.direction === "rtl" && (s.textAlign === "start" || s.textAlign === "end") ? (s.textAlign === "start" ? "end" : "start") : s.textAlign]);
    w.u32(BASELINES[s.textBaseline]);
    w.f64(maxWidth === undefined || !Number.isFinite(+maxWidth) ? -1 : Math.max(0, +maxWidth));
    w.u32(stroke ? 1 : 0);
    if (stroke) this._strokeStyle(w);
  }
  measureText(text) {
    return new TextMetrics(native(2106, this._state.fontKey, String(text)));
  }

  // Images.
  createImageData(width, height) {
    if (typeof width === "object") return new ImageData(width.width, width.height);
    return new ImageData(Math.abs(width) | 0, Math.abs(height) | 0);
  }
  getImageData(x, y, w, h) {
    send();
    x = x | 0; y = y | 0; w = w | 0; h = h | 0;
    if (w < 0) { x += w; w = -w; }
    if (h < 0) { y += h; h = -h; }
    const data = rgba(2101, this._node, x, y, w, h);
    if (!data) throw new RangeError("Invalid read dimensions");
    return new ImageData(data, w, h);
  }
  putImageData(image, x, y, dirtyX = 0, dirtyY = 0, dirtyWidth = image.width, dirtyHeight = image.height) {
    const writer = command(PUT_PIXELS, this._node);
    const x0 = x + Math.max(0, dirtyX), y0 = y + Math.max(0, dirtyY);
    writer.rect(x0, y0, Math.min(x + image.width, x0 + dirtyWidth), Math.min(y + image.height, y0 + dirtyHeight));
    writer.f64(x);
    writer.f64(y);
    writer.u32(image.width);
    writer.u32(image.height);

    writer.raw(image.data);
  }
  drawImage(image, ...args) {
    const source = imageSource(image);
    if (!source) return;
    const { width, height } = source;
    let sx = 0, sy = 0, sw = width, sh = height, dx, dy, dw, dh;
    if (args.length <= 2) { const values = [args[0], args[1], width, height]; dx = values[0]; dy = values[1]; dw = values[2]; dh = values[3]; }
    else if (args.length <= 4) { const values = args; dx = values[0]; dy = values[1]; dw = values[2]; dh = values[3]; }
    else { const values = args; sx = values[0]; sy = values[1]; sw = values[2]; sh = values[3]; dx = values[4]; dy = values[5]; dw = values[6]; dh = values[7]; }
    if (!finite(sx, sy, sw, sh, dx, dy, dw, dh) || sw === 0 || sh === 0 || dw === 0 || dh === 0) return;
    if (sw < 0) { const values = [sx + sw, -sw]; sx = values[0]; sw = values[1]; }
    if (sh < 0) { const values = [sy + sh, -sh]; sy = values[0]; sh = values[1]; }
    if (dw < 0) { const values = [dx + dw, -dw]; dx = values[0]; dw = values[1]; }
    if (dh < 0) { const values = [dy + dh, -dh]; dy = values[0]; dh = values[1]; }
    const alpha = this._effects(null);
    if (alpha < 0) return;
    const context = source.context;
    const w = this._clipped(command(context ? DRAW_CANVAS : DRAW_PIXELS, this._node));
    w.f64(alpha);
    w.rect(sx, sy, sx + sw, sy + sh);
    w.rect(dx, dy, dx + dw, dy + dh);
    for (const value of this._state.transform) w.f64(value);
    w.u32(this._state.imageSmoothingEnabled ? 1 : 0);
    if (context) {
      w.u32(context._node);
    } else {
      w.u32(source.width);
      w.u32(source.height);

      w.raw(source.data);
    }
  }

  createLinearGradient(x0, y0, x1, y1) {
    if (!finite(x0, y0, x1, y1)) throw new TypeError("The gradient's points are not finite.");
    return new CanvasGradient(LINEAR, [x0, y0, x1, y1]);
  }
  createRadialGradient(x0, y0, r0, x1, y1, r1) {
    if (!finite(x0, y0, r0, x1, y1, r1)) throw new TypeError("The gradient's circles are not finite.");
    if (r0 < 0 || r1 < 0) throw new RangeError("The radius is negative.");
    return new CanvasGradient(RADIAL, [x0, y0, r0, x1, y1, r1]);
  }
  createConicGradient(angle, x, y) {
    if (!finite(angle, x, y)) throw new TypeError("The gradient's center is not finite.");
    return new CanvasGradient(CONIC, [angle, x, y]);
  }
  // A canvas's pixels are taken as they are now, as a browser does.
  createPattern(image, repetition) {
    const repeat = repetition === null || repetition === undefined ? "repeat" : String(repetition);
    if (REPEAT[repeat] === undefined) throw new SyntaxError("'" + repeat + "' is not a pattern repetition");
    const source = imageSource(image);
    if (!source || !source.width || !source.height) return null;
    const pixels = source.context ? source.context.getImageData(0, 0, source.width, source.height) : source;
    return new CanvasPattern(pixels, repeat);
  }
  drawFocusIfNeeded() {}
  scrollPathIntoView() {}
  _set(name, v) {
    if (PLAIN.includes(name)) {
      v = +v;
      if (!Number.isFinite(v)) return;
      if (name === "globalAlpha" && (v < 0 || v > 1)) return;
      if ((name === "lineWidth" || name === "miterLimit") && v <= 0) return;
    } else if (name === "imageSmoothingEnabled") v = !!v;
    else {
      v = String(v);
      if (WORDS[name] && WORDS[name][v] === undefined) return;
      if (name === "globalCompositeOperation" && COMPOSITE[v] === undefined) return;
      if (name === "shadowColor") {
        const parsed = parseColor(v);
        if (!parsed) return;
        this._state.shadow = parsed;
      }
    }
    this._state[name] = v;
  }
  get globalAlpha() { return this._state.globalAlpha; }
  set globalAlpha(v) { this._set("globalAlpha", v); }
  get lineWidth() { return this._state.lineWidth; }
  set lineWidth(v) { this._set("lineWidth", v); }
  get miterLimit() { return this._state.miterLimit; }
  set miterLimit(v) { this._set("miterLimit", v); }
  get lineDashOffset() { return this._state.lineDashOffset; }
  set lineDashOffset(v) { this._set("lineDashOffset", v); }
  get shadowBlur() { return this._state.shadowBlur; }
  set shadowBlur(v) { this._set("shadowBlur", v); }
  get shadowOffsetX() { return this._state.shadowOffsetX; }
  set shadowOffsetX(v) { this._set("shadowOffsetX", v); }
  get shadowOffsetY() { return this._state.shadowOffsetY; }
  set shadowOffsetY(v) { this._set("shadowOffsetY", v); }
  get lineCap() { return this._state.lineCap; }
  set lineCap(v) { this._set("lineCap", v); }
  get lineJoin() { return this._state.lineJoin; }
  set lineJoin(v) { this._set("lineJoin", v); }
  get textAlign() { return this._state.textAlign; }
  set textAlign(v) { this._set("textAlign", v); }
  get textBaseline() { return this._state.textBaseline; }
  set textBaseline(v) { this._set("textBaseline", v); }
  get direction() { return this._state.direction; }
  set direction(v) { this._set("direction", v); }
  get imageSmoothingQuality() { return this._state.imageSmoothingQuality; }
  set imageSmoothingQuality(v) { this._set("imageSmoothingQuality", v); }
  get fontKerning() { return this._state.fontKerning; }
  set fontKerning(v) { this._set("fontKerning", v); }
  get textRendering() { return this._state.textRendering; }
  set textRendering(v) { this._set("textRendering", v); }
  get globalCompositeOperation() { return this._state.globalCompositeOperation; }
  set globalCompositeOperation(v) { this._set("globalCompositeOperation", v); }
  get imageSmoothingEnabled() { return this._state.imageSmoothingEnabled; }
  set imageSmoothingEnabled(v) { this._set("imageSmoothingEnabled", v); }
  get shadowColor() { return this._state.shadowColor; }
  set shadowColor(v) { this._set("shadowColor", v); }
  get filter() { return this._state.filter; }
  set filter(v) { this._set("filter", v); }
  get letterSpacing() { return this._state.letterSpacing; }
  set letterSpacing(v) { this._set("letterSpacing", v); }
  get wordSpacing() { return this._state.wordSpacing; }
  set wordSpacing(v) { this._set("wordSpacing", v); }
  get fontStretch() { return this._state.fontStretch; }
  set fontStretch(v) { this._set("fontStretch", v); }
  get fontVariantCaps() { return this._state.fontVariantCaps; }
  set fontVariantCaps(v) { this._set("fontVariantCaps", v); }
}
const WHITE = [1, 1, 1, 1];
let clipCount = 0;
function invert(m) {
  const det = m[0] * m[3] - m[1] * m[2];
  if (!det || !Number.isFinite(det)) return null;
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}
// What drawImage and createPattern take: another 2D canvas, or pixels such as ImageData or
// an ImageBitmap's (`createImageBitmap` in @silkui/core/globals).
function imageSource(image) {
  if (!image) return null;
  if (image._kind === 3 || image._bitmap) {
    if (image.closed) throw new Error("The image bitmap is closed");
    const width = image._bitmap ? image.width : image.naturalWidth;
    const height = image._bitmap ? image.height : image.naturalHeight;
    if (!width || !height) return null;
    const id = image.nodeId;
    const context = {
      _node: id,
      getImageData(x,y,w,h) { send(); return new ImageData(rgba(2101,id,x,y,w,h),w,h); }
    };
    return { context, width, height };
  }
  if (image._kind === 5) {
    const context = image.getContext("2d");
    if (context) return { context, width:image.width, height:image.height };
  }
  if (image.data && image.width && image.height) return image;
  return null;
}
// The rectangle a path is, when it is one rectangle with sides along the axes.
function rectOf(points) {
  const xs = [], ys = [];
  let i = 0;
  while (i < points.length) {
    const verb = points[i++];
    if (verb === QUAD || verb === CUBIC) return null;
    if (verb === CLOSE) continue;
    if (verb === MOVE && xs.length) {
      // closePath starts the next subpath at the first point; anything after it is more.
      if (i + 2 < points.length) return null;
      break;
    }
    xs.push(points[i]);
    ys.push(points[i + 1]);
    i += 2;
  }
  if (xs.length === 5 && xs[4] === xs[0] && ys[4] === ys[0]) {
    xs.pop();
    ys.pop();
  }
  if (xs.length !== 4) return null;
  for (let k = 0; k < 4; k++) {
    const n = (k + 1) % 4;
    if (xs[k] !== xs[n] && ys[k] !== ys[n]) return null;
  }
  const sides = xs[0] === xs[1] ? xs[1] !== xs[2] && ys[1] === ys[2] : ys[1] !== ys[2] && xs[1] === xs[2];
  if (!sides) return null;
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
// The path as line segments [x0, y0, x1, y1, ...], each subpath closed.
function flatten(points) {
  const out = [];
  let x = 0, y = 0, sx = 0, sy = 0;
  const to = (nx, ny) => {
    out.push(x, y, nx, ny);
    { const values = [nx, ny]; x = values[0]; y = values[1]; }
  };
  let i = 0;
  while (i < points.length) {
    const verb = points[i++];
    if (verb === MOVE) {
      if (x !== sx || y !== sy) to(sx, sy);
      { const values = [points[i], points[i + 1], points[i], points[i + 1]]; x = values[0]; y = values[1]; sx = values[2]; sy = values[3]; }
      i += 2;
    } else if (verb === LINE) {
      to(points[i], points[i + 1]);
      i += 2;
    } else if (verb === QUAD || verb === CUBIC) {
      const p = points.slice(i, i + (verb === QUAD ? 4 : 6));
      i += p.length;
      const [x0, y0] = [x, y];
      for (let k = 1; k <= 16; k++) {
        const t = k / 16, u = 1 - t;
        if (verb === QUAD) to(u * u * x0 + 2 * u * t * p[0] + t * t * p[2], u * u * y0 + 2 * u * t * p[1] + t * t * p[3]);
        else to(u * u * u * x0 + 3 * u * u * t * p[0] + 3 * u * t * t * p[2] + t * t * t * p[4], u * u * u * y0 + 3 * u * u * t * p[1] + 3 * u * t * t * p[3] + t * t * t * p[5]);
      }
    } else if (verb === CLOSE) {
      to(sx, sy);
    }
  }
  if (x !== sx || y !== sy) to(sx, sy);
  return out;
}

function writePath(w, points, segCount) {
  const count = segCount !== undefined ? segCount : segmentCount(points);
  const len = points.length;

  const v = w;

  v.u32(count);

  let i = 0;
  while (i < len) {
    const verb = points[i++];
    v.u32(verb);

    if (verb === MOVE || verb === LINE) {
      v.f64(points[i]);
      v.f64(points[i + 1]);

      i += 2;
    } else if (verb === QUAD) {
      v.f64(points[i]);
      v.f64(points[i + 1]);
      v.f64(points[i + 2]);
      v.f64(points[i + 3]);

      i += 4;
    } else if (verb === CUBIC) {
      v.f64(points[i]);
      v.f64(points[i + 1]);
      v.f64(points[i + 2]);
      v.f64(points[i + 3]);
      v.f64(points[i + 4]);
      v.f64(points[i + 5]);

      i += 6;
    }
  }

}

function writeMappedPath(w, points, segCount, m) {
  const count = segCount !== undefined ? segCount : segmentCount(points);
  const len = points.length;

  const v = w;

  v.u32(count);

  const m0 = m[0], m1 = m[1], m2 = m[2], m3 = m[3], m4 = m[4], m5 = m[5];
  let i = 0;
  if (m1 === 0 && m2 === 0) {
    while (i < len) {
      const verb = points[i++];
      v.u32(verb);

      if (verb === MOVE || verb === LINE) {
        v.f64(m0 * points[i] + m4);
        v.f64(m3 * points[i + 1] + m5);

        i += 2;
      } else if (verb === QUAD) {
        v.f64(m0 * points[i] + m4);
        v.f64(m3 * points[i + 1] + m5);
        v.f64(m0 * points[i + 2] + m4);
        v.f64(m3 * points[i + 3] + m5);

        i += 4;
      } else if (verb === CUBIC) {
        v.f64(m0 * points[i] + m4);
        v.f64(m3 * points[i + 1] + m5);
        v.f64(m0 * points[i + 2] + m4);
        v.f64(m3 * points[i + 3] + m5);
        v.f64(m0 * points[i + 4] + m4);
        v.f64(m3 * points[i + 5] + m5);

        i += 6;
      }
    }
  } else {
    while (i < len) {
      const verb = points[i++];
      v.u32(verb);

      const pairs = verb === MOVE || verb === LINE ? 1 : verb === QUAD ? 2 : verb === CUBIC ? 3 : 0;
      for (let k = 0; k < pairs; k++) {
        const px = points[i], py = points[i + 1];
        v.f64(m0 * px + m2 * py + m4);
        v.f64(m1 * px + m3 * py + m5);

        i += 2;
      }
    }
  }

}

Object.setPrototypeOf(Path2D.prototype, PathMethods.prototype);
Object.setPrototypeOf(CanvasRenderingContext2D.prototype, PathMethods.prototype);
host.canvasContext = function(canvas, type, options) {
  if (type === "webgpu" && !canvas._ctx && host.gpuContext) return host.gpuContext(canvas);
  if (type !== "2d" || canvas._gpuContext) return null;
  if (!canvas._ctx) {
    canvas._ctx = new CanvasRenderingContext2D(canvas, options);
  }
  return canvas._ctx;
};
Object.assign(globalThis, { CanvasRenderingContext2D, Path2D, ImageData, TextMetrics, CanvasGradient, CanvasPattern });
function rgba(op,id,x,y,w,h) {
  const data = native(op,id,x,y,w,h);
  if (!data) return null;
  Object.setPrototypeOf(data,ArrayBuffer.prototype);
  return new Uint8ClampedArray(data);
}
function pngBlob(buffer) {
  Object.setPrototypeOf(buffer,ArrayBuffer.prototype);
  const blob = Object.create(Blob.prototype);
  blob.type = "image/png";
  blob.size = buffer.byteLength;
  blob._bytes = new Uint8Array(buffer);
  return blob;
}
host.canvasUrl = function(canvas) {
  if (!canvas.width || !canvas.height) return "data:,";
  canvas.getContext("2d");
  send();
  return native(2104, canvas.nodeId) || "data:,";
};
host.canvasBlob = function(canvas,fn) {
  if (typeof fn !== "function") throw new TypeError("Canvas.toBlob requires a callback");
  canvas.getContext("2d");
  send();
  const bytes = canvas.width && canvas.height && native(2103, canvas.nodeId);
  queueMicrotask(() => fn(bytes ? pngBlob(bytes) : null));
};
