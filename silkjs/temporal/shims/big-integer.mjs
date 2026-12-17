// The subset of the big-integer API the reference implementation uses,
// backed by native BigInt. Division truncates toward zero like the library.
const BigIntCtor = BigInt;
const NumberCtor = Number;
const StringCtor = String;
const SyntaxErr = SyntaxError;
const RangeErr = RangeError;
const isInteger = Number.isInteger;
const getPrototypeOf = Object.getPrototypeOf;

class Big {
  constructor(value) { this.value = value; }
  add(n) { return new Big(this.value + raw(n)); }
  plus(n) { return new Big(this.value + raw(n)); }
  subtract(n) { return new Big(this.value - raw(n)); }
  minus(n) { return new Big(this.value - raw(n)); }
  multiply(n) { return new Big(this.value * raw(n)); }
  times(n) { return new Big(this.value * raw(n)); }
  divide(n) { return new Big(this.value / raw(n)); }
  divmod(n) {
    const d = raw(n);
    return { quotient: new Big(this.value / d), remainder: new Big(this.value % d) };
  }
  mod(n) { return new Big(this.value % raw(n)); }
  abs() { return this.value < 0n ? new Big(-this.value) : this; }
  negate() { return new Big(-this.value); }
  compare(n) { const o = raw(n); return this.value < o ? -1 : this.value > o ? 1 : 0; }
  lt(n) { return this.value < raw(n); }
  lesser(n) { return this.value < raw(n); }
  leq(n) { return this.value <= raw(n); }
  greater(n) { return this.value > raw(n); }
  gt(n) { return this.value > raw(n); }
  geq(n) { return this.value >= raw(n); }
  equals(n) { return this.value === raw(n); }
  eq(n) { return this.value === raw(n); }
  isZero() { return this.value === 0n; }
  isNegative() { return this.value < 0n; }
  isEven() { return this.value % 2n === 0n; }
  toJSNumber() { return NumberCtor(this.value); }
  valueOf() { return NumberCtor(this.value); }
  toString() { return StringCtor(this.value); }
}
const BigPrototype = Big.prototype;

function raw(n) {
  if (typeof n === 'bigint') return n;
  if (typeof n === 'number') {
    if (!isInteger(n)) throw new RangeErr('Invalid integer: ' + n);
    return BigIntCtor(n);
  }
  if (typeof n === 'string') {
    try { return BigIntCtor(n); } catch (e) { throw new SyntaxErr('Invalid integer: ' + n); }
  }
  if (n instanceof Big) return n.value;
  return BigIntCtor(n);
}

export default function bigInt(n) {
  if (n !== null && typeof n === 'object' && getPrototypeOf(n) === BigPrototype) return n;
  return new Big(raw(n === undefined ? 0 : n));
}
bigInt.zero = new Big(0n);
bigInt.one = new Big(1n);
bigInt.isInstance = (x) => x !== null && typeof x === 'object' && getPrototypeOf(x) === BigPrototype;
bigInt.min = (a, b) => { const x = bigInt(a), y = bigInt(b); return x.value <= y.value ? x : y; };
bigInt.max = (a, b) => { const x = bigInt(a), y = bigInt(b); return x.value >= y.value ? x : y; };
