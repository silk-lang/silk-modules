#!/usr/bin/env python3
"""Generate builtins/inspect.silk from the original runtime's Node util.inspect.

usage: python3 tools/inspect_gen.py [path/to/ext/node/internal/util/inspect.js]

The source is Node 24's lib/internal/util/inspect.js as the original SilkJS
runtime adapted it. Its requires are replaced by a small preamble over this
runtime's natives (see PREAMBLE); the rest of the file is kept as is so it can
be regenerated when the original changes.
"""
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
DEFAULT = os.path.join(HERE, '..', '..', '..', 'modules', 'silkjs', 'modules', 'runtime',
                       'ext', 'node', 'internal', 'util', 'inspect.js')
OUT = os.path.join(HERE, '..', 'builtins', 'inspect.silk')

PREAMBLE = r"""
const require = (id) => builtins[id];
const primordials = (() => {
  const call = Function.prototype.call;
  const uncurryThis = (fn) => call.bind(fn);
  const TypedArray = Object.getPrototypeOf(Uint8Array);
  const statics = { Array, JSON, Math, Number, Object, Reflect, Symbol };
  function protoOf(name) { return name === 'TypedArray' ? TypedArray.prototype : globalThis[name].prototype; }
  function getter(proto, key) { return uncurryThis(Object.getOwnPropertyDescriptor(proto, key).get); }
  const lower = (s) => s[0].toLowerCase() + s.slice(1);
  const special = {
    uncurryThis, globalThis, TypedArray,
    SafeMap: Map, SafeSet: Set,
    SafeStringIterator: function SafeStringIterator(s) { return String.prototype[Symbol.iterator].call(s); },
    ArrayPrototypePushApply: (array, items) => Array.prototype.push.apply(array, items),
    MapPrototypeGetSize: getter(Map.prototype, 'size'),
    SetPrototypeGetSize: getter(Set.prototype, 'size'),
    TypedArrayPrototypeGetLength: getter(TypedArray.prototype, 'length'),
    TypedArrayPrototypeGetSymbolToStringTag: getter(TypedArray.prototype, Symbol.toStringTag),
  };
  function resolve(name) {
    if (name in special) return special[name];
    let m = /^([A-Z][A-Za-z]*?)Prototype(Symbol)?([A-Z]\w*)$/.exec(name);
    if (m && (m[1] in globalThis || m[1] === 'TypedArray')) {
      const proto = protoOf(m[1]);
      return uncurryThis(m[2] ? proto[Symbol[lower(m[3])]] : proto[lower(m[3])]);
    }
    m = /^([A-Z][A-Za-z]*?)Prototype$/.exec(name);
    if (m) return protoOf(m[1]);
    m = /^Symbol([A-Z]\w*)$/.exec(name);
    if (m && typeof Symbol[lower(m[1])] === 'symbol') return Symbol[lower(m[1])];
    if (name in globalThis) return globalThis[name];
    m = /^(Array|JSON|Math|Number|Object|Reflect|Symbol)([A-Z]\w*)$/.exec(name);
    if (m) return statics[m[1]][m[1] === 'JSON' ? lower(m[2]) : lower(m[2])];
    throw new Error('inspect: no primordial ' + name);
  }
  return new Proxy({}, { get: (_, name) => resolve(name) });
})();
const kPending = 0;
const kRejected = 2;
const ALL_PROPERTIES = 0;
const ONLY_ENUMERABLE = 2;
const SKIP_SYMBOLS = 16;
function getProxyDetails(value, showProxy = true) {
  if (!native('isProxy', value)) return undefined;
  const details = native('inspectDetails', value);
  if (details === null) return showProxy ? [null, null] : null;
  return showProxy ? details : details[0];
}
const arrayIndexRegExp = /^(?:0|[1-9][0-9]*)$/;
function isArrayIndex(key) {
  return typeof key === 'string' && key.length <= 10 && arrayIndexRegExp.test(key) && +key < 4294967295;
}
function getOwnNonIndexProperties(value, filter) {
  const onlyEnumerable = (filter & ONLY_ENUMERABLE) !== 0;
  const skipSymbols = (filter & SKIP_SYMBOLS) !== 0;
  const keys = Reflect.ownKeys(value);
  let start = 0;
  if ((Array.isArray(value) || primordials.TypedArrayPrototypeGetSymbolToStringTag(value) !== undefined) &&
      !native('isProxy', value)) {
    let end = keys.length;
    while (start < end) {
      const middle = (start + end) >>> 1;
      if (isArrayIndex(keys[middle])) start = middle + 1;
      else end = middle;
    }
  }
  const result = [];
  for (let i = start; i < keys.length; i++) {
    const key = keys[i];
    if ((typeof key === 'symbol' ? !skipSymbols : !isArrayIndex(key)) &&
        (!onlyEnumerable || Object.prototype.propertyIsEnumerable.call(value, key))) result.push(key);
  }
  return result;
}
function getPromiseDetails(promise) {
  const record = native('promise', promise, undefined);
  if (record === undefined) return undefined;
  return record.state === kPending ? [kPending] : [record.state, record.value];
}
function previewEntries(value, isIterator) {
  if (isIterator) return helpers.telemetry.iteratorPreview?.(value) ?? [[], false];
  const preview = native('inspectDetails', value);
  if (preview === undefined || native('isProxy', value)) return isIterator ? [[], false] : [];
  return isIterator ? preview : preview[0];
}
function internalGetConstructorName(value) {
  for (let obj = value; obj !== null; obj = Object.getPrototypeOf(obj)) {
    const descriptor = Object.getOwnPropertyDescriptor(obj, 'constructor');
    if (descriptor !== undefined && typeof descriptor.value === 'function' && descriptor.value.name !== '')
      return String(descriptor.value.name);
  }
  return '';
}
function getExternalValue() {
  throw Object.assign(new TypeError('The value is not an External'), { code: 'ERR_INVALID_ARG_TYPE' });
}
const customInspectSymbol = Symbol.for('nodejs.util.inspect.custom');
const colorRegExp = /\u001b\[\d\d?m/g;
const removeColors = (str) => String.prototype.replace.call(str, colorRegExp, '');
const types = builtins.util.types;
const {
  isAsyncFunction, isGeneratorFunction, isAnyArrayBuffer, isArrayBuffer, isArgumentsObject,
  isBoxedPrimitive, isDataView, isExternal, isMap, isMapIterator, isModuleNamespaceObject,
  isNativeError, isPromise, isSet, isSetIterator, isWeakMap, isWeakSet, isRegExp, isDate,
  isTypedArray, isStringObject, isNumberObject, isBooleanObject, isBigIntObject,
} = types;
const isError = (e) => isNativeError(e) || Function.prototype[Symbol.hasInstance].call(Error, e);
function join(output, separator) {
  let str = '';
  if (output.length !== 0) {
    const lastIndex = output.length - 1;
    for (let i = 0; i < lastIndex; i++) { str += output[i]; str += separator; }
    str += output[lastIndex];
  }
  return str;
}
let maxStackMessage, maxStackName;
function isStackOverflowError(err) {
  if (maxStackMessage === undefined) {
    try { function overflowStack() { overflowStack(); } overflowStack(); }
    catch (e) { maxStackMessage = e.message; maxStackName = e.name; }
  }
  return err && err.name === maxStackName && err.message === maxStackMessage;
}
function assert(value, message) {
  if (!value) throw Object.assign(new Error(message || 'Assertion failed'), { code: 'ERR_INTERNAL_ASSERTION' });
}
let builtinNames;
const builtinExists = (id) => (builtinNames ??= new Set(require('module').builtinModules)).has(id) || id.startsWith('internal/');
const builtinLoaded = () => true;
const kValidateObjectAllowArray = 1;
function invalidType(name, expected, value) {
  const shown = value === null ? 'null' : typeof value === 'object' || typeof value === 'function' ?
    'an instance of ' + (value.constructor?.name || 'Object') : 'type ' + typeof value + ' (' + String(value) + ')';
  return Object.assign(new TypeError('The "' + name + '" argument must be of type ' + expected + '. Received ' + shown),
    { code: 'ERR_INVALID_ARG_TYPE' });
}
function validateObject(value, name, options) {
  const allowArray = (options & kValidateObjectAllowArray) !== 0;
  if (value === null || (typeof value !== 'object' && typeof value !== 'function') || (!allowArray && Array.isArray(value)))
    throw invalidType(name, 'object', value);
}
function validateString(value, name) {
  if (typeof value !== 'string') throw invalidType(name, 'string', value);
}
// East Asian wide and fullwidth characters count as two columns.
function wideWidth(str) {
  let width = 0;
  for (const char of str) {
    const code = char.codePointAt(0);
    if (isZeroWidthCodePoint(code)) continue;
    width += (code >= 0x1100 && (code <= 0x115f || code === 0x2329 || code === 0x232a ||
      (code >= 0x2e80 && code <= 0xa4cf && code !== 0x303f) || (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) || (code >= 0xfe30 && code <= 0xfe6f) ||
      (code >= 0xff00 && code <= 0xff60) || (code >= 0xffe0 && code <= 0xffe6) ||
      (code >= 0x1f300 && code <= 0x1f64f) || (code >= 0x1f900 && code <= 0x1f9ff) ||
      (code >= 0x20000 && code <= 0x3fffd))) ? 2 : 1;
  }
  return width;
}
"""


# lib/buffer.js Buffer.prototype[customInspectSymbol], installed with the inspector.
BUFFER_INSPECT = r"""
if (typeof Buffer === 'function' && !ObjectPrototypeHasOwnProperty(Buffer.prototype, customInspectSymbol)) {
  Buffer.prototype[customInspectSymbol] = function inspect(recurseTimes, ctx) {
    const max = require('buffer').INSPECT_MAX_BYTES ?? 50;
    const actualMax = MathMin(max, this.length);
    const remaining = this.length - max;
    let str = RegExpPrototypeSymbolReplace(/(.{2})/g, hexSlice(this, 0, actualMax), '$1 ').trim();
    if (remaining > 0) str += ` ... ${remaining} more byte${remaining > 1 ? 's' : ''}`;
    if (ctx) {
      let extras = false;
      const filter = ctx.showHidden ? ALL_PROPERTIES : ONLY_ENUMERABLE;
      const obj = { __proto__: null };
      ArrayPrototypeForEach(getOwnNonIndexProperties(this, filter), (key) => { extras = true; obj[key] = this[key]; });
      if (extras) {
        if (this.length !== 0) str += ', ';
        str += StringPrototypeSlice(inspect(obj, { ...ctx, breakLength: Infinity, compact: true }), 27, -2);
      }
    }
    return `<${this.constructor.name} ${str}>`;
  };
  Buffer.prototype.inspect = Buffer.prototype[customInspectSymbol];
}
"""


def convert(text):
    start = text.index("const primordials = require('internal/per_context/primordials');")
    end_marker = "} = require('internal/validators');\n"
    end = text.index(end_marker) + len(end_marker)
    head = text[:start]
    body = text[end:]
    # The destructured primordials list stays: it reads from the shim above.
    prim_start = text.index('const {', start)
    prim_end = text.index('} = primordials;', prim_start) + len('} = primordials;')
    prims = text[prim_start:prim_end]
    body = body.replace("internalUrl ??= require('internal/url');",
                        "internalUrl ??= { URL: globalThis.URL, pathToFileURL: require('url').pathToFileURL };")
    body = body.replace("if (internalUrl === undefined && !builtinLoaded('internal/url')) return false;", '')
    body = body.replace("icuWidth ??= require('internal/readline/width').getStringWidth;", 'icuWidth ??= wideWidth;')
    body = re.sub(r"module\.exports = \{", BUFFER_INSPECT + 'return {', body)
    # The module's own bindings (Function, Map, ...) shadow the globals the
    # preamble needs, so the module runs in a block of its own.
    return head + PREAMBLE + '{\n' + prims + '\n' + body + '\n}'


def silk_string(js):
    out = ['// Generated by tools/inspect_gen.py from the original runtime\'s',
           '// ext/node/internal/util/inspect.js (Node 24). Do not edit by hand.',
           'pub const SOURCE: str =',
           '  "(function(native,builtins,helpers){\\n"']
    for line in js.split('\n'):
        stripped = line.strip()
        if stripped.startswith('//'):
            continue
        esc = line.replace('\\', '\\\\').replace('"', '\\"')
        out.append('  "' + esc + '\\n"')
    out.append('  "})\\n"')
    return '\n'.join(out) + '\n'


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else DEFAULT
    with open(src, encoding='utf-8') as f:
        text = f.read()
    js = convert(text)
    with open(OUT, 'w', encoding='utf-8') as f:
        f.write(silk_string(js))
    print('wrote', os.path.relpath(OUT), len(js), 'bytes of JavaScript')


if __name__ == '__main__':
    main()
