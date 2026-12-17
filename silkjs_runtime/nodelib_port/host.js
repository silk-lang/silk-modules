'use strict';
// `internal/host` for the original library: the native functions its modules call, over this
// runtime's own operations. The original builds it in runtime/bootstrap.js from
// globalThis.__silkNative and the silk:host/std and silk:host/os modules. Members are added as
// the modules that need them move to the original library; a module that reads a member this
// object lacks sees undefined, as it would in a build without that service.
// The libuv call each os operation fails as, for the error's syscall.
const osSyscalls = {
  hostname: 'uv_os_gethostname', homedir: 'uv_os_homedir', uptime: 'uv_uptime', userInfo: 'uv_os_get_passwd',
  uname: 'uv_os_uname', cpus: 'uv_cpu_info', networkInterfaces: 'uv_interface_addresses',
  getPriority: 'uv_os_getpriority', setPriority: 'uv_os_setpriority', execPath: 'uv_exepath',
};

module.exports = function create(native, builtins, telemetry, process, internalRequire) {
  // libuv's [name, message] for an error number, from the runtime's error table.
  let errorMap;
  const describe = errno => {
    errorMap ??= builtins.util.getSystemErrorMap();
    return errorMap.get(errno) ?? ['UNKNOWN', 'unknown error'];
  };
  // The original's os natives (src/ext/os_native.silk): each takes the operation and its
  // argument array. A failed call throws libuv's error for it, with errno, code and syscall.
  function osNative(op, args) {
    op = String(op);
    let [first, second] = args ?? [];
    let text;
    if (op === 'reportWrite') text = String(second);
    else if (op === 'setgroups') text = Array.from(first, Number).join(',');
    else if (typeof first === 'string') text = first;
    if (op === 'umask' && first === undefined) first = NaN;
    if (op === 'execve') throw new TypeError('execve is not available in this runtime');
    const result = native('osNative', op, typeof first === 'number' ? first : undefined,
      typeof second === 'number' ? second : undefined, text);
    if (result === undefined) throw new TypeError('unknown native OS operation');
    if (typeof result === 'number') {
      const [code, message] = describe(result);
      const syscall = osSyscalls[op] ?? op;
      throw Object.assign(new Error(`${code}: ${message}, ${syscall}`), { errno: result, code, syscall });
    }
    return JSON.parse(result);
  }
  // The original's Buffer codec (src/ext/buffer_codec.silk, numbered operations) over this
  // runtime's Buffer, on a Buffer view of the caller's bytes.
  const RuntimeBuffer = globalThis.Buffer;
  const view = bytes => RuntimeBuffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const writeKinds = { 1: 'utf8', 2: 'utf16le', 5: 'latin1' };
  const readKinds = { 3: 'utf8', 4: 'utf16le', 6: 'latin1', 7: 'ascii', 10: 'base64', 11: 'base64url', 12: 'hex' };
  function wellFormedUtf8(bytes, start, end) {
    for (let i = start; i < end;) {
      const b = bytes[i];
      if (b < 0x80) { i++; continue; }
      let n, min;
      if (b >= 0xc2 && b <= 0xdf) { n = 1; min = 0x80; }
      else if (b >= 0xe0 && b <= 0xef) { n = 2; min = 0x800; }
      else if (b >= 0xf0 && b <= 0xf4) { n = 3; min = 0x10000; }
      else return false;
      if (i + n >= end) return false;
      let c = b & (0x3f >> n);
      for (let k = 1; k <= n; k++) {
        const x = bytes[i + k];
        if ((x & 0xc0) !== 0x80) return false;
        c = (c << 6) | (x & 0x3f);
      }
      if (c < min || c > 0x10ffff || (c >= 0xd800 && c <= 0xdfff)) return false;
      i += n + 1;
    }
    return true;
  }
  function bufferCodec(operation, a, b, c, d) {
    if (operation === 0) return RuntimeBuffer.byteLength(String(a), 'utf8');
    if (writeKinds[operation]) return view(b).write(a, c, d, writeKinds[operation]);
    if (readKinds[operation]) return view(a).toString(readKinds[operation], b, c);
    if (operation === 8 || operation === 9) return undefined;
    const end = Math.min(c, a.length);
    if (operation === 13) return wellFormedUtf8(a, b, end);
    if (operation === 14) { for (let i = b; i < end; i++) if (a[i] > 0x7f) return false; return true; }
    if (operation === 15) {
      for (let i = b; i < end; i++) a[i] ^= (d >>> (24 - ((i - b) & 3) * 8)) & 0xff;
      return undefined;
    }
    throw new TypeError(`unknown buffer codec operation ${operation}`);
  }
  const host = {
    bufferCodec,
    // Native fast paths for buffer methods (operation numbers as bufferCodec's): this runtime
    // answers every call with the JavaScript implementation.
    bufferOperation: (operation, fallback) =>
      operation === 67 ? (buffer, offset, length) => new fallback(buffer, offset, length) : fallback,
    zeroFillBuffers: false,
    platform: process.platform,
    arch: process.arch,
    // The engine's brand checks (util/types reads them per call).
    types: builtins['util/types'] ?? builtins.util.types,
    SharedArrayBuffer,
    sharedArrayBufferByteLength: Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength').get,
    sharedArrayBufferGrow: SharedArrayBuffer.prototype.grow,
    osNative,
    // internal/error_stack's shared state (the original installs its own CallSite machinery;
    // this runtime keeps the engine's stack formatting, so only the registries are needed).
    errorStackState: {
      records: new WeakMap(), captured: new WeakMap(), rootError: Error, formatting: false,
      overrides: new WeakMap(), kIsNodeError: Symbol('kIsNodeError'), frames: new WeakMap(),
      // V8's default Error.prepareStackTrace: the error's header, then one line per frame.
      defaultPrepare(error, trace) {
        let header;
        try { header = Error.prototype.toString.call(error); } catch { header = '<error>'; }
        return trace.length ? header + '\n    at ' + trace.join('\n    at ') : header;
      },
    },
    // internalBinding('util').privateSymbols. V8's are hidden from reflection; these are
    // ordinary symbols until the engine has host private names.
    privateSymbols: {
      __proto__: null,
      arrow_message_private_symbol: Symbol('node:arrowMessage'),
      decorated_private_symbol: Symbol('node:decorated'),
    },
    // This runtime is built with every service.
    hasService: service => typeof service === 'string',
    // No startup snapshots are built: the callbacks are kept and never run.
    startupSnapshot: {
      isBuildingSnapshotBuffer: new Uint8Array([0]),
      setSerializeCallback() {}, setDeserializeCallback() {}, setDeserializeMainFunction() {},
    },
    // libuv's error table as [errno, name, message, ...].
    utilErrorMap() {
      errorMap ??= builtins.util.getSystemErrorMap();
      const entries = [];
      for (const [errno, [name, message]] of errorMap) entries.push(errno, name, message);
      return entries;
    },
    // V8 shows no frames for a binding; this runtime's stack still lists the calling module.
    hideFrames() {},
    utilErrorMessage(errno) {
      errorMap ??= builtins.util.getSystemErrorMap();
      return errorMap.get(errno)?.[1] ?? `Unknown system error ${errno}`;
    },
    pendingDeprecation: process.execArgv.includes('--pending-deprecation'),
    errorArrows: new WeakMap(),
    decoratedErrors: new WeakSet(),
    clearRegExpStatics: () => { RegExp.prototype.exec.call(/(?:)/, ''); },
  };
  // Built-in modules publish to diagnostics channels through these; diagnostics_channel sets
  // host.diagnosticsChannel when it loads.
  host.diagnostics = {
    publish(name, message) {
      const dc = host.diagnosticsChannel;
      if (dc !== undefined && dc.hasSubscribers(name)) dc.channel(name).publish(message);
    },
    tracing(name) {
      const dc = host.diagnosticsChannel;
      if (dc === undefined) return undefined;
      const channels = dc.tracingChannel(name);
      return channels.hasSubscribers ? channels : undefined;
    },
    watchers: new Map(),
    watch(name, callback) { this.watchers.set(name, callback); },
    status(name, active) { const callback = this.watchers.get(name); if (callback !== undefined) callback(active); },
  };
  return host;
};
