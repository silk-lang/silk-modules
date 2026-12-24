import {
  // constructors and similar
  BigInt as BigIntCtor,
  Number as NumberCtor,

  // error constructors
  RangeError as RangeErrorCtor,

  // class static functions and methods
  ArrayPrototypeJoin,
  ArrayPrototypePush,
  MathAbs,
  NumberIsInteger,
  NumberIsSafeInteger
} from './primordials.mjs';

import { Call as Call } from '../shims/es-abstract.mjs';

import { assert } from './assert.mjs';
import { ApplyUnsignedRoundingMode, GetUnsignedRoundingMode } from './math.mjs';

import bigInt from '../shims/big-integer.mjs';

const NS_PER_SECOND = 1000000000n;

export class TimeDuration {
  static MAX = 9007199254740991999999999n;
  static ZERO = new TimeDuration(0n);

  constructor(totalNs) {
    assert(typeof totalNs !== 'number', 'big integer required');
    totalNs = bigInt(totalNs);
    this.totalNs = totalNs;
    assert(bigInt.abs(totalNs) <= TimeDuration.MAX, 'integer too big');

    this.sec = NumberCtor(totalNs / NS_PER_SECOND);
    this.subsec = NumberCtor(totalNs % NS_PER_SECOND);
    assert(NumberIsSafeInteger(this.sec), 'seconds too big');
    assert(MathAbs(this.subsec) <= 999_999_999, 'subseconds too big');
  }

  static #validateNew(totalNs, operation) {
    if (bigInt.abs(totalNs) > TimeDuration.MAX) {
      throw new RangeErrorCtor(`${operation} of duration time units cannot exceed ${TimeDuration.MAX} s`);
    }
    return new TimeDuration(totalNs);
  }

  static fromEpochNsDiff(epochNanosecondsFrom, epochNanosecondsTo) {
    const diff = bigInt(epochNanosecondsTo) - bigInt(epochNanosecondsFrom);
    // No extra validate step. Should instead fail assertion if too big
    return new TimeDuration(diff);
  }

  // The time of a duration's days and time units. Small fields add up
  // exactly as Numbers, which avoids most BigInt arithmetic.
  static fromDurationFields(h, min, s, ms, µs, ns, days) {
    const small = 1048576;
    if (
      MathAbs(days) < small && MathAbs(h) < small && MathAbs(min) < small && MathAbs(s) < small &&
      MathAbs(ms) < small && MathAbs(µs) < small && MathAbs(ns) < small
    ) {
      const seconds = days * 86400 + h * 3600 + min * 60 + s;
      const subseconds = ms * 1e6 + µs * 1e3 + ns;
      return new TimeDuration(BigIntCtor(seconds) * NS_PER_SECOND + BigIntCtor(subseconds));
    }
    return TimeDuration.fromComponents(h, min, s, ms, µs, ns).add24HourDays(days);
  }

  static fromComponents(h, min, s, ms, µs, ns) {
    const totalNs =
      bigInt(ns) +
      bigInt(µs) * 1000n +
      bigInt(ms) * 1000000n +
      bigInt(s) * NS_PER_SECOND +
      bigInt(min) * 60000000000n +
      bigInt(h) * 3600000000000n;
    return TimeDuration.#validateNew(totalNs, 'total');
  }

  abs() {
    return new TimeDuration(bigInt.abs(this.totalNs));
  }

  add(other) {
    return TimeDuration.#validateNew(this.totalNs + other.totalNs, 'sum');
  }

  add24HourDays(days) {
    assert(NumberIsInteger(days), 'days must be an integer');
    return TimeDuration.#validateNew(this.totalNs + bigInt(days) * 86400000000000n, 'sum');
  }

  addToEpochNs(epochNs) {
    return bigInt(epochNs) + this.totalNs;
  }

  cmp(other) {
    return bigInt.compare(this.totalNs, other.totalNs);
  }

  divmod(n) {
    assert(n !== 0, 'division by zero');
    n = bigInt(n);
    const q = NumberCtor(this.totalNs / n);
    const r = new TimeDuration(this.totalNs % n);
    return { quotient: q, remainder: r };
  }

  fdiv(n) {
    n = bigInt(n);
    assert(n !== 0n, 'division by zero');
    const quotient = this.totalNs / n;
    let remainder = this.totalNs % n;

    // Perform long division to calculate the fractional part of the quotient
    // remainder / n with more accuracy than 64-bit floating point division
    const precision = 50;
    const decimalDigits = [];
    let digit;
    const sign = (this.totalNs >= 0n ? 1 : -1) * (n < 0n ? -1 : 1);
    while (remainder !== 0n && decimalDigits.length < precision) {
      remainder = remainder * 10n;
      digit = remainder / n;
      remainder = remainder % n;
      Call(ArrayPrototypePush, decimalDigits, [MathAbs(NumberCtor(digit))]);
    }
    return sign * NumberCtor('' + bigInt.abs(quotient) + '.' + Call(ArrayPrototypeJoin, decimalDigits, ['']));
  }

  isZero() {
    return this.totalNs === 0n;
  }

  round(increment, mode) {
    increment = bigInt(increment);
    const quotient = this.totalNs / increment;
    const remainder = this.totalNs % increment;
    const sign = this.totalNs < 0n ? 'negative' : 'positive';
    const r1 = bigInt.abs(quotient) * increment;
    const r2 = r1 + increment;
    const cmp = bigInt.compare(bigInt.abs(remainder * 2n), increment);
    const even = quotient % 2n === 0n;
    const unsignedRoundingMode = GetUnsignedRoundingMode(mode, sign);
    const rounded = remainder === 0n ? r1 : ApplyUnsignedRoundingMode(r1, r2, cmp, even, unsignedRoundingMode);
    const result = sign === 'positive' ? rounded : -rounded;
    return TimeDuration.#validateNew(result, 'rounding');
  }

  sign() {
    return this.totalNs < 0n ? -1 : this.totalNs > 0n ? 1 : 0;
  }

  subtract(other) {
    return TimeDuration.#validateNew(this.totalNs - other.totalNs, 'difference');
  }
}
