// Calls, opcodes and attribute names ported from ui-js-web/browser/js-host.js.
/** Opcodes of the calls, as ../src/wire.silk reads them. */
export const OP = {
  create: 1, append: 2, insertBefore: 3, root: 4, setText: 5, listen: 6, style: 7, clearStyle: 8,
  attribute: 9, valueRange: 10, focus: 11, remove: 12, destroy: 13, scrollTo: 14, select: 15,
  fontFamily: 16, defineIcon: 17, source: 18, release: 19, keyframe: 20, keyframes: 21,
  richText: 22, mark: 23, atomStyle: 24, format: 25, insertAtom: 26, styleSheet: 27, load: 28,
  capture: 29, svgInsert: 30, svgRemove: 31, svgAttribute: 32, surface: 33, canvasFrame: 34,
  virtualList: 35, virtualItems: 36, clearVirtualList: 37, listenPassive: 38,
};

// The attribute names the tree has besides `role` and `aria-*` (ui-js-calls `attributeOf`):
// any other throws a TypeError, as in a window.
export const ATTRIBUTES = new Set([
  'element', 'tabIndex', 'disabled', 'focusTrap', 'multiline', 'readOnly', 'checked', 'selected', 'expanded',
  'indeterminate', 'label', 'testId', 'inert', 'id', 'class', 'className', 'lang', 'dir', 'placeholder', 'href', 'transition', 'cursor',
]);
// HTML attributes the tree keeps as text for selectors (ui-protocol's `isHtmlAttribute`).
for (const name of [
  'abbr', 'accept', 'accept-charset', 'accesskey', 'action', 'align', 'allow', 'allowfullscreen', 'async',
  'autocapitalize', 'autocomplete', 'autocorrect', 'autofocus', 'autoplay', 'bgcolor', 'border', 'charset',
  'cite', 'color', 'cols', 'content', 'contenteditable', 'controls', 'coords', 'crossorigin', 'datetime',
  'decoding', 'default', 'defer', 'dirname', 'download', 'draggable', 'enctype', 'enterkeyhint', 'face',
  'for', 'form', 'formaction', 'formmethod', 'formnovalidate', 'formtarget', 'frameborder', 'headers',
  'height', 'hidden', 'high', 'hreflang', 'http-equiv', 'inputmode', 'integrity', 'is', 'itemprop',
  'itemscope', 'itemtype', 'kind', 'list', 'loading', 'loop', 'low', 'max', 'maxlength', 'media', 'method',
  'min', 'minlength', 'multiple', 'muted', 'name', 'nomodule', 'novalidate', 'open', 'optimum', 'pattern',
  'ping', 'playsinline', 'popover', 'popovertarget', 'poster', 'preload', 'readonly', 'referrerpolicy', 'rel',
  'required', 'reversed', 'rows', 'sandbox', 'scope', 'scrolling', 'shape', 'size', 'sizes', 'slot',
  'spellcheck', 'srcdoc', 'srclang', 'srcset', 'step', 'summary', 'target', 'title', 'translate', 'type',
  'usemap', 'valign', 'width', 'wrap', 'xmlns', 'part', 'nowrap',
]) ATTRIBUTES.add(name);

const encoder = new TextEncoder();


/** The calls the page made since the wasm last took them. */
export class Calls {
  bytes = new Uint8Array(1 << 16);
  view = new DataView(this.bytes.buffer);
  length = 0;

  reserve(more) {
    if (this.length + more <= this.bytes.length) return;
    let size = this.bytes.length * 2;
    while (size < this.length + more) size *= 2;
    const bytes = new Uint8Array(size);
    bytes.set(this.bytes.subarray(0, this.length));
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer);
  }

  op(code, id) {
    this.reserve(5);
    this.bytes[this.length] = code;
    this.view.setUint32(this.length + 1, id >>> 0, true);
    this.length += 5;
  }

  byte(value) {
    this.reserve(1);
    this.bytes[this.length++] = value;
  }

  u32(value) {
    this.reserve(4);
    this.view.setUint32(this.length, value >>> 0, true);
    this.length += 4;
  }

  f64(value) {
    this.reserve(8);
    this.view.setFloat64(this.length, Number(value) || 0, true);
    this.length += 8;
  }

  text(value) {
    const string = value == null ? '' : String(value);
    // UTF-8 takes at most three bytes per UTF-16 unit.
    this.reserve(4 + string.length * 3);
    const { written } = encoder.encodeInto(string, this.bytes.subarray(this.length + 4));
    this.view.setUint32(this.length, written, true);
    this.length += 4 + written;
  }

  // An attribute value as ui-js-calls `Arg` takes it.
  value(value) {
    if (typeof value === 'number') { this.byte(1); this.f64(value); }
    else if (typeof value === 'string') { this.byte(2); this.text(value); }
    else if (value === false) this.byte(3);
    else if (value == null) this.byte(0);
    else this.byte(4);
  }
}

// silkui.role.Role in protocol order. First supported token wins.
const roles = 'none generic button link checkbox radio textbox heading paragraph list listitem image dialog menu menuitem tab tablist tabpanel toolbar navigation main form group slider switch listbox option tooltip alert alertdialog status log timer progressbar separator combobox searchbox spinbutton table rowgroup row cell columnheader rowheader grid gridcell tree treegrid treeitem menubar menuitemcheckbox menuitemradio radiogroup region banner contentinfo complementary search article figure document application note scrollbar feed meter'.split(' ');
export function roleOf(value, unknown = 0) {
  for (const token of value.split(/\s+/)) {
    if (token === 'presentation') return 0;
    const index = roles.indexOf(token);
    if (index >= 0) return index;
  }
  return unknown;
}
