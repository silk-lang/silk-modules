// The engine's Intl prelude formats Temporal objects. It leaves a hidden
// __intlTemporal handshake on the global object next to __temporal; take it
// once and remove it. connect() hands over brand checks and slot reads that
// user code cannot replace, and gets back the toLocaleString implementation.
const handshake = globalThis.__intlTemporal;
delete globalThis.__intlTemporal;

let engine;

export function connect(api) {
  if (handshake !== undefined) engine = handshake(api);
}

// Whether the engine's Intl will format Temporal objects, known before connect().
export function present() {
  return handshake !== undefined;
}

export function available() {
  return engine !== undefined;
}

// Temporal.*.prototype.toLocaleString for a receiver that passed its brand check.
export function localeString(item, locales, options) {
  return engine(item, locales, options);
}
