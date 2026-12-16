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
  const host = {
    platform: process.platform,
    SharedArrayBuffer,
    sharedArrayBufferByteLength: Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength').get,
    sharedArrayBufferGrow: SharedArrayBuffer.prototype.grow,
    osNative,
  };
  return host;
};
