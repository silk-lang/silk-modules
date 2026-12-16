// Small replacements for the es-abstract operations the reference
// implementation imports. They follow ECMA-262 and keep their own
// references to the intrinsics they use.
const apply = Reflect.apply;
const TypeErr = TypeError;
const NumberCtor = Number;
const StringCtor = String;
const ObjectCtor = Object;
const toPrimitiveSymbol = Symbol.toPrimitive;
const hasOwn = Object.prototype.hasOwnProperty;
const ownKeys = Reflect.ownKeys;
const getOwn = Reflect.getOwnPropertyDescriptor;
const floor = Math.floor;
const abs = Math.abs;
const isFiniteNumber = Number.isFinite;

export function Call(F, V, args) {
  if (typeof F !== 'function') throw new TypeErr('not a function');
  return apply(F, V, args === undefined ? [] : args);
}

export function Type(x) {
  if (x === null) return 'Null';
  switch (typeof x) {
    case 'undefined': return 'Undefined';
    case 'function': case 'object': return 'Object';
    case 'number': return 'Number';
    case 'boolean': return 'Boolean';
    case 'string': return 'String';
    case 'symbol': return 'Symbol';
    case 'bigint': return 'BigInt';
  }
}

function isObject(x) { return (typeof x === 'object' && x !== null) || typeof x === 'function'; }

export function GetMethod(O, P) {
  const func = O[P];
  if (func === undefined || func === null) return undefined;
  if (typeof func !== 'function') throw new TypeErr(`${StringCtor(P)} is not a function`);
  return func;
}

export function ToPrimitive(input, preferredType) {
  if (!isObject(input)) return input;
  const exotic = GetMethod(input, toPrimitiveSymbol);
  if (exotic !== undefined) {
    const hint = preferredType === StringCtor ? 'string' : preferredType === NumberCtor ? 'number' : 'default';
    const result = apply(exotic, input, [hint]);
    if (isObject(result)) throw new TypeErr('cannot convert object to primitive value');
    return result;
  }
  const order = preferredType === StringCtor ? ['toString', 'valueOf'] : ['valueOf', 'toString'];
  for (let i = 0; i < 2; i++) {
    const method = input[order[i]];
    if (typeof method === 'function') {
      const result = apply(method, input, []);
      if (!isObject(result)) return result;
    }
  }
  throw new TypeErr('cannot convert object to primitive value');
}

export function ToNumber(argument) {
  if (typeof argument === 'number') return argument;
  if (typeof argument === 'bigint') throw new TypeErr('cannot convert BigInt to number');
  if (typeof argument === 'symbol') throw new TypeErr('cannot convert Symbol to number');
  return NumberCtor(ToPrimitive(argument, NumberCtor));
}

export function ToString(argument) {
  if (typeof argument === 'symbol') throw new TypeErr('cannot convert Symbol to string');
  return StringCtor(argument);
}

export function ToObject(argument) {
  if (argument === null || argument === undefined) throw new TypeErr('cannot convert null or undefined to object');
  return ObjectCtor(argument);
}

export function IsIntegralNumber(argument) {
  if (typeof argument !== 'number' || !isFiniteNumber(argument)) return false;
  return floor(abs(argument)) === abs(argument);
}

export function HasOwnProperty(O, P) {
  return apply(hasOwn, O, [P]);
}

export function modulo(x, y) {
  const r = x % y;
  return r !== 0 && (r < 0) !== (y < 0) ? r + y : r === 0 ? 0 : r;
}

export function CopyDataProperties(target, source, excluded) {
  if (source === undefined || source === null) return target;
  const from = ToObject(source);
  const keys = ownKeys(from);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    let skip = false;
    if (excluded) for (let j = 0; j < excluded.length; j++) if (excluded[j] === key) { skip = true; break; }
    if (skip) continue;
    const desc = getOwn(from, key);
    if (desc !== undefined && desc.enumerable) target[key] = from[key];
  }
  return target;
}

export function GetIntrinsic(name) {
  throw new TypeErr(`unknown intrinsic ${name}`);
}
