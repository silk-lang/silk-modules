// The subset of the big-integer API the reference implementation uses,
// backed by native BigInt. Division truncates toward zero like the library.
const BigIntCtor = BigInt;
const NumberCtor = Number;
const StringCtor = String;
const SyntaxErr = SyntaxError;
const RangeErr = RangeError;
const isInteger = Number.isInteger;

function raw(n) {
  if (typeof n === 'bigint') return n;
  if (typeof n === 'number') {
    if (!isInteger(n)) throw new RangeErr('Invalid integer: ' + n);
    return BigIntCtor(n);
  }
  if (typeof n === 'string') {
    try { return BigIntCtor(n); } catch (e) { throw new SyntaxErr('Invalid integer: ' + n); }
  }
  return BigIntCtor(n);
}

export default function bigInt(n) {
  return typeof n === 'bigint' ? n : raw(n === undefined ? 0 : n);
}
bigInt.zero = 0n;
bigInt.one = 1n;
bigInt.isInstance = (x) => typeof x === 'bigint';
bigInt.min = (a, b) => (a <= b ? a : b);
bigInt.max = (a, b) => (a >= b ? a : b);
bigInt.abs = (a) => (a < 0n ? -a : a);
bigInt.compare = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
