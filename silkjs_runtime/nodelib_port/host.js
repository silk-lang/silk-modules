'use strict';
// `internal/host` for the original library: the native functions its modules call, over this
// runtime's own operations. The original builds it in runtime/bootstrap.js from
// globalThis.__silkNative and the silk:host/std and silk:host/os modules. Members are added as
// the modules that need them move to the original library; a module that reads a member this
// object lacks sees undefined, as it would in a build without that service.
module.exports = function create(native, builtins, telemetry, process, internalRequire) {
  const host = {
    platform: process.platform,
    SharedArrayBuffer,
    sharedArrayBufferByteLength: Object.getOwnPropertyDescriptor(SharedArrayBuffer.prototype, 'byteLength').get,
    sharedArrayBufferGrow: SharedArrayBuffer.prototype.grow,
  };
  return host;
};
