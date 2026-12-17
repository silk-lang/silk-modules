'use strict';
// Loads modules of the original SilkJS runtime's JavaScript library (nodelib/) inside this
// runtime. Mirrors internalRequire in the original runtime/bootstrap.js: each module runs once,
// as a factory taking (module, exports, require, process), and `internal/host` is the host
// object the library expects, built here over this runtime's native operations.
module.exports = function install(native, builtins, telemetry, process) {
  // The engine answers Array.isArray without an own property; primordials copy own keys.
  if (!Object.hasOwn(Array, 'isArray'))
    Object.defineProperty(Array, 'isArray', { value: Array.isArray, writable: true, configurable: true });
  const factories = new Map();
  const modules = new Map();
  const host = require('internal/silk/host')(native, builtins, telemetry, process, internalRequire);
  const known = new Set(native('nodeLibNames'));
  function resolve(request, parent) {
    if (request.startsWith('node:')) request = request.slice(5);
    if (request.startsWith('.')) {
      let base = parent.slice(0, Math.max(0, parent.lastIndexOf('/')));
      for (const part of request.split('/')) {
        if (part === '..') base = base.slice(0, Math.max(0, base.lastIndexOf('/')));
        else if (part !== '.' && part) base += (base ? '/' : '') + part;
      }
      request = base;
    }
    if (request.endsWith('.js')) request = request.slice(0, -3);
    return request;
  }
  function internalRequire(request, parent = '') {
    const name = resolve(request, parent);
    if (name === 'internal/host') return host;
    const cached = modules.get(name);
    if (cached) return cached.exports;
    if (!known.has(name)) throw Object.assign(new Error('Unknown builtin: ' + name), { code: 'ERR_UNKNOWN_BUILTIN_MODULE' });
    let factory = factories.get(name);
    if (factory === undefined) {
      factory = native('nodeLibCompile', name)();
      factories.set(name, factory);
    }
    const module = { exports: {} };
    modules.set(name, module);
    try { factory(module, module.exports, child => internalRequire(child, name), process); }
    catch (error) { modules.delete(name); throw error; }
    return module.exports;
  }
  return { require: internalRequire, has: name => known.has(resolve(name, '')), host };
};
