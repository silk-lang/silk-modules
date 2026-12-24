(() => {
  var __defProp = Object.defineProperty;
  var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };

  // .bundle/shims/es-abstract.mjs
  var apply = Reflect.apply;
  var TypeErr = TypeError;
  var NumberCtor = Number;
  var StringCtor = String;
  var ObjectCtor = Object;
  var toPrimitiveSymbol = Symbol.toPrimitive;
  var hasOwn = Object.prototype.hasOwnProperty;
  var ownKeys = Reflect.ownKeys;
  var getOwn = Reflect.getOwnPropertyDescriptor;
  var floor = Math.floor;
  var abs = Math.abs;
  var isFiniteNumber = Number.isFinite;
  function Call(F, V, args) {
    if (typeof F !== "function") throw new TypeErr("not a function");
    return apply(F, V, args === void 0 ? [] : args);
  }
  __name(Call, "Call");
  function Type(x) {
    if (x === null) return "Null";
    switch (typeof x) {
      case "undefined":
        return "Undefined";
      case "function":
      case "object":
        return "Object";
      case "number":
        return "Number";
      case "boolean":
        return "Boolean";
      case "string":
        return "String";
      case "symbol":
        return "Symbol";
      case "bigint":
        return "BigInt";
    }
  }
  __name(Type, "Type");
  function isObject(x) {
    return typeof x === "object" && x !== null || typeof x === "function";
  }
  __name(isObject, "isObject");
  function GetMethod(O, P) {
    const func = O[P];
    if (func === void 0 || func === null) return void 0;
    if (typeof func !== "function") throw new TypeErr(`${StringCtor(P)} is not a function`);
    return func;
  }
  __name(GetMethod, "GetMethod");
  function ToPrimitive(input, preferredType) {
    if (!isObject(input)) return input;
    const exotic = GetMethod(input, toPrimitiveSymbol);
    if (exotic !== void 0) {
      const hint = preferredType === StringCtor ? "string" : preferredType === NumberCtor ? "number" : "default";
      const result = apply(exotic, input, [hint]);
      if (isObject(result)) throw new TypeErr("cannot convert object to primitive value");
      return result;
    }
    const order = preferredType === StringCtor ? ["toString", "valueOf"] : ["valueOf", "toString"];
    for (let i = 0; i < 2; i++) {
      const method = input[order[i]];
      if (typeof method === "function") {
        const result = apply(method, input, []);
        if (!isObject(result)) return result;
      }
    }
    throw new TypeErr("cannot convert object to primitive value");
  }
  __name(ToPrimitive, "ToPrimitive");
  function ToNumber(argument) {
    if (typeof argument === "number") return argument;
    if (typeof argument === "bigint") throw new TypeErr("cannot convert BigInt to number");
    if (typeof argument === "symbol") throw new TypeErr("cannot convert Symbol to number");
    return NumberCtor(ToPrimitive(argument, NumberCtor));
  }
  __name(ToNumber, "ToNumber");
  function ToString(argument) {
    if (typeof argument === "symbol") throw new TypeErr("cannot convert Symbol to string");
    return StringCtor(argument);
  }
  __name(ToString, "ToString");
  function ToObject(argument) {
    if (argument === null || argument === void 0) throw new TypeErr("cannot convert null or undefined to object");
    return ObjectCtor(argument);
  }
  __name(ToObject, "ToObject");
  function IsIntegralNumber(argument) {
    if (typeof argument !== "number" || !isFiniteNumber(argument)) return false;
    return floor(abs(argument)) === abs(argument);
  }
  __name(IsIntegralNumber, "IsIntegralNumber");
  function HasOwnProperty(O, P) {
    return apply(hasOwn, O, [P]);
  }
  __name(HasOwnProperty, "HasOwnProperty");
  function modulo(x, y) {
    const r = x % y;
    return r !== 0 && r < 0 !== y < 0 ? r + y : r === 0 ? 0 : r;
  }
  __name(modulo, "modulo");
  function CopyDataProperties(target, source, excluded) {
    if (source === void 0 || source === null) return target;
    const from = ToObject(source);
    const keys = ownKeys(from);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      let skip = false;
      if (excluded) {
        for (let j = 0; j < excluded.length; j++) if (excluded[j] === key) {
          skip = true;
          break;
        }
      }
      if (skip) continue;
      const desc = getOwn(from, key);
      if (desc !== void 0 && desc.enumerable) target[key] = from[key];
    }
    return target;
  }
  __name(CopyDataProperties, "CopyDataProperties");
  function GetIntrinsic(name) {
    throw new TypeErr(`unknown intrinsic ${name}`);
  }
  __name(GetIntrinsic, "GetIntrinsic");

  // .bundle/polyfill/primordials.mjs
  var { isFinite, isNaN, parseFloat, parseInt } = globalThis;
  var {
    Array,
    BigInt: BigInt2,
    Date,
    Function,
    Map: Map2,
    Number: Number2,
    Object: Object2,
    Promise: Promise2,
    RegExp,
    Set,
    String: String2,
    Symbol: Symbol2,
    WeakMap,
    WeakSet: WeakSet2
  } = globalThis;
  var { Error: Error2, RangeError: RangeError2, SyntaxError: SyntaxError2, TypeError: TypeError2 } = globalThis;
  var { Intl, JSON, Math: Math2, Reflect: Reflect2 } = globalThis;
  var {
    assign: ObjectAssign,
    create: ObjectCreate,
    getOwnPropertyDescriptor: ObjectGetOwnPropertyDescriptor,
    getOwnPropertyNames: ObjectGetOwnPropertyNames,
    defineProperty: ObjectDefineProperty,
    defineProperties: ObjectDefineProperties,
    entries: ObjectEntries,
    hasOwn: ObjectHasOwn,
    keys: ObjectKeys
  } = Object2;
  var {
    from: ArrayFrom,
    prototype: {
      filter: ArrayPrototypeFilter,
      every: ArrayPrototypeEvery,
      find: ArrayPrototypeFind,
      findIndex: ArrayPrototypeFindIndex,
      flatMap: ArrayPrototypeFlatMap,
      forEach: ArrayPrototypeForEach,
      includes: ArrayPrototypeIncludes,
      indexOf: ArrayPrototypeIndexOf,
      join: ArrayPrototypeJoin,
      map: ArrayPrototypeMap,
      push: ArrayPrototypePush,
      reduce: ArrayPrototypeReduce,
      slice: ArrayPrototypeSlice,
      sort: ArrayPrototypeSort
    }
  } = Array;
  var {
    now: DateNow,
    prototype: {
      getTime: DatePrototypeGetTime,
      getUTCFullYear: DatePrototypeGetUTCFullYear,
      getUTCMonth: DatePrototypeGetUTCMonth,
      getUTCDate: DatePrototypeGetUTCDate,
      getUTCHours: DatePrototypeGetUTCHours,
      getUTCMinutes: DatePrototypeGetUTCMinutes,
      getUTCSeconds: DatePrototypeGetUTCSeconds,
      getUTCMilliseconds: DatePrototypeGetUTCMilliseconds,
      setUTCFullYear: DatePrototypeSetUTCFullYear,
      setUTCMonth: DatePrototypeSetUTCMonth,
      setUTCDate: DatePrototypeSetUTCDate,
      setUTCHours: DatePrototypeSetUTCHours,
      setUTCMinutes: DatePrototypeSetUTCMinutes,
      setUTCSeconds: DatePrototypeSetUTCSeconds,
      setUTCMilliseconds: DatePrototypeSetUTCMilliseconds,
      toLocaleDateString: DatePrototypeToLocaleDateString,
      valueOf: DatePrototypeValueOf
    }
  } = Date;
  var {
    supportedValuesOf: IntlSupportedValuesOf,
    DateTimeFormat: IntlDateTimeFormat,
    DurationFormat: IntlDurationFormat,
    NumberFormat: IntlNumberFormat
  } = Intl;
  var { get: IntlDateTimeFormatPrototypeGetFormat } = ObjectGetOwnPropertyDescriptor(IntlDateTimeFormat?.prototype || ObjectCreate(null), "format") || ObjectCreate(null);
  var {
    formatRange: IntlDateTimeFormatPrototypeFormatRange,
    formatRangeToParts: IntlDateTimeFormatPrototypeFormatRangeToParts,
    formatToParts: IntlDateTimeFormatPrototypeFormatToParts,
    resolvedOptions: IntlDateTimeFormatPrototypeResolvedOptions
  } = IntlDateTimeFormat?.prototype || ObjectCreate(null);
  var IntlDurationFormatPrototype = IntlDurationFormat?.prototype ?? ObjectCreate(null);
  var {
    format: IntlDurationFormatPrototypeFormat,
    formatToParts: IntlDurationFormatPrototypeFormatToParts,
    resolvedOptions: IntlDurationFormatPrototypeResolvedOptions
  } = IntlDurationFormatPrototype;
  var { get: IntlNumberFormatPrototypeGetFormat } = ObjectGetOwnPropertyDescriptor(IntlNumberFormat?.prototype || ObjectCreate(null), "format") || ObjectCreate(null);
  var { stringify: JSONStringify } = JSON;
  var {
    prototype: { clear: MapPrototypeClear, entries: MapPrototypeEntries, get: MapPrototypeGet, has: MapPrototypeHas, set: MapPrototypeSet }
  } = Map2;
  var {
    abs: MathAbs,
    ceil: MathCeil,
    floor: MathFloor,
    log10: MathLog10,
    max: MathMax,
    min: MathMin,
    round: MathRound,
    sign: MathSign,
    trunc: MathTrunc
  } = Math2;
  var {
    MAX_SAFE_INTEGER: NumberMaxSafeInteger,
    isFinite: NumberIsFinite,
    isInteger: NumberIsInteger,
    isNaN: NumberIsNaN,
    isSafeInteger: NumberIsSafeInteger,
    parseInt: NumberParseInt,
    prototype: { toPrecision: NumberPrototypeToPrecision, toString: NumberPrototypeToString }
  } = Number2;
  var {
    prototype: { exec: RegExpPrototypeExec, test: RegExpPrototypeTest }
  } = RegExp;
  var {
    prototype: { add: SetPrototypeAdd, has: SetPrototypeHas, values: SetPrototypeValues }
  } = Set;
  var {
    fromCharCode: StringFromCharCode,
    prototype: {
      charCodeAt: StringPrototypeCharCodeAt,
      endsWith: StringPrototypeEndsWith,
      indexOf: StringPrototypeIndexOf,
      match: StringPrototypeMatch,
      normalize: StringPrototypeNormalize,
      padStart: StringPrototypePadStart,
      repeat: StringPrototypeRepeat,
      replace: StringPrototypeReplace,
      slice: StringPrototypeSlice,
      split: StringPrototypeSplit,
      startsWith: StringPrototypeStartsWith,
      toLowerCase: StringPrototypeToLowerCase,
      toUpperCase: StringPrototypeToUpperCase
    }
  } = String2;
  var { iterator: SymbolIterator, for: SymbolFor, toStringTag: SymbolToStringTag } = Symbol2;
  var {
    prototype: { get: WeakMapPrototypeGet, set: WeakMapPrototypeSet }
  } = WeakMap;
  var MapIterator = Call(MapPrototypeEntries, new Map2(), []);
  var MapIteratorPrototypeNext = MapIterator.next;
  var SetIterator = Call(SetPrototypeValues, new Set(), []);
  var SetIteratorPrototypeNext = SetIterator.next;
  var { console, performance } = globalThis;
  var { log, warn } = console;
  var now = performance && performance.now ? performance.now.bind(performance) : Date.now;

  // .bundle/polyfill/temporal.mjs
  var temporal_exports = {};
  __export(temporal_exports, {
    Duration: () => Duration,
    Instant: () => Instant,
    Now: () => Now,
    PlainDate: () => PlainDate,
    PlainDateTime: () => PlainDateTime,
    PlainMonthDay: () => PlainMonthDay,
    PlainTime: () => PlainTime,
    PlainYearMonth: () => PlainYearMonth,
    ZonedDateTime: () => ZonedDateTime
  });

  // .bundle/polyfill/assert.mjs
  function assertNotReached(message) {
    const reason = message ? ` because ${message}` : "";
    throw new Error2(`assertion failure: code should not be reached${reason}`);
  }
  __name(assertNotReached, "assertNotReached");

  // .bundle/native.mjs
  var hook = globalThis.__temporal;
  delete globalThis.__temporal;
  var MapCtor = Map;
  var mapGet = Map.prototype.get;
  var mapSet = Map.prototype.set;
  var apply2 = Reflect.apply;
  var toLowerCase = String.prototype.toLowerCase;
  var zones = new MapCtor();
  function lookupZone(identifier) {
    const key = apply2(toLowerCase, identifier, []);
    let entry = apply2(mapGet, zones, [key]);
    if (entry === void 0) {
      const index = hook("find", identifier);
      if (index < 0) return void 0;
      const zone = hook("zoneOf", index);
      entry = { identifier: hook("name", index), primaryIdentifier: hook("name", zone), zone };
      apply2(mapSet, zones, [key, entry]);
    }
    return entry;
  }
  __name(lookupZone, "lookupZone");
  function zoneIndex(identifier) {
    const entry = lookupZone(identifier);
    return entry === void 0 ? -1 : entry.zone;
  }
  __name(zoneIndex, "zoneIndex");
  function offsetSeconds(identifier, seconds) {
    return hook("offset", zoneIndex(identifier), seconds);
  }
  __name(offsetSeconds, "offsetSeconds");
  function nextTransitionSeconds(identifier, seconds) {
    return hook("next", zoneIndex(identifier), seconds);
  }
  __name(nextTransitionSeconds, "nextTransitionSeconds");
  function previousTransitionSeconds(identifier, seconds) {
    return hook("previous", zoneIndex(identifier), seconds);
  }
  __name(previousTransitionSeconds, "previousTransitionSeconds");
  function localZone() {
    return hook("local");
  }
  __name(localZone, "localZone");
  function nowNanoseconds() {
    return hook("now");
  }
  __name(nowNanoseconds, "nowNanoseconds");
  function calendar(op, a, b, c, d, e, f) {
    return hook(op, a, b, c, d, e, f);
  }
  __name(calendar, "calendar");
  function asciiLowercase(str) {
    return hook("lower", str);
  }
  __name(asciiLowercase, "asciiLowercase");
  function parseDateTime(str) {
    return hook("parseDateTime", str);
  }
  __name(parseDateTime, "parseDateTime");
  function isoParts(epochNanoseconds, offsetNanoseconds) {
    return hook("isoParts", epochNanoseconds, offsetNanoseconds);
  }
  __name(isoParts, "isoParts");
  function format(year, month, day, hour2, minute2, second2, subSecondNanoseconds, precision) {
    const digits = precision === "auto" ? -1 : precision === "minute" ? -2 : precision;
    return hook("format", year, month, day, hour2, minute2, second2, subSecondNanoseconds, digits);
  }
  __name(format, "format");
  function isoUntil(oneEpochDays, twoEpochDays, unitCode) {
    return hook("isoUntil", oneEpochDays, twoEpochDays, unitCode);
  }
  __name(isoUntil, "isoUntil");
  var temporalSlots = hook;
  var defineProperty = Object.defineProperty;
  var getOwnPropertyDescriptor = Object.getOwnPropertyDescriptor;
  function installNative(target, entries, prototype = void 0) {
    for (const key in entries) {
      const desc = getOwnPropertyDescriptor(target, key);
      if (desc === void 0) continue;
      if (desc.get !== void 0) desc.get = hook("native", entries[key], desc.get, prototype);
      else desc.value = hook("native", entries[key], desc.value, prototype);
      defineProperty(target, key, desc);
    }
  }
  __name(installNative, "installNative");
  function nativeFunction(id, fallback) {
    return hook("native", id, fallback, void 0);
  }
  __name(nativeFunction, "nativeFunction");
  function setLength(constructor, length) {
    defineProperty(constructor, "length", { value: length, writable: false, enumerable: false, configurable: true });
  }
  __name(setLength, "setLength");

  // .bundle/polyfill/slots.mjs
  var EPOCHNANOSECONDS = 1;
  var ISO_DATE = 2;
  var ISO_DATE_TIME = 3;
  var TIME = 4;
  var CALENDAR = 5;
  var DATE_BRAND = 6;
  var YEAR_MONTH_BRAND = 7;
  var MONTH_DAY_BRAND = 8;
  var TIME_ZONE = 9;
  var YEARS = 10;
  var MONTHS = 11;
  var WEEKS = 12;
  var DAYS = 13;
  var HOURS = 14;
  var MINUTES = 15;
  var SECONDS = 16;
  var MILLISECONDS = 17;
  var MICROSECONDS = 18;
  var NANOSECONDS = 19;
  var ORIGINAL = 20;
  var slots = temporalSlots;
  function CreateSlots(container) {
    if (!slots("create", container)) throw new TypeError2("cannot create Temporal object");
  }
  __name(CreateSlots, "CreateSlots");
  function HasSlot(container, ...ids) {
    let mask = 0;
    for (let i = 0; i < ids.length; i++) mask |= 1 << ids[i];
    return slots("has", container, mask);
  }
  __name(HasSlot, "HasSlot");
  function GetSlot(container, id) {
    return slots("get", container, id);
  }
  __name(GetSlot, "GetSlot");
  function SetSlot(container, id, value) {
    slots("set", container, id, value);
  }
  __name(SetSlot, "SetSlot");

  // .bundle/polyfill/intrinsicclass.mjs
  var INTRINSICS = {};
  var customUtilInspectFormatters = {
    ["Intl.DateTimeFormat"](depth, options, inspect) {
      return inspect(GetSlot(this, ORIGINAL), { depth, ...options });
    },
    ["Temporal.Duration"](depth, options) {
      const descr = options.stylize(this._repr_, "special");
      if (depth < 1) return descr;
      const entries = [];
      const props = [
        "years",
        "months",
        "weeks",
        "days",
        "hours",
        "minutes",
        "seconds",
        "milliseconds",
        "microseconds",
        "nanoseconds"
      ];
      for (let i = 0; i < props.length; i++) {
        const prop = props[i];
        if (this[prop] !== 0) Call(ArrayPrototypePush, entries, [`  ${prop}: ${options.stylize(this[prop], "number")}`]);
      }
      return descr + " {\n" + Call(ArrayPrototypeJoin, entries, [",\n"]) + "\n}";
    }
  };
  function defaultUtilInspectFormatter(depth, options) {
    return options.stylize(this._repr_, "special");
  }
  __name(defaultUtilInspectFormatter, "defaultUtilInspectFormatter");
  function MakeIntrinsicClass(Class, name) {
    ObjectDefineProperty(Class.prototype, SymbolToStringTag, {
      value: name,
      writable: false,
      enumerable: false,
      configurable: true
    });
    if (typeof __debug__ !== "undefined" && __debug__) {
      ObjectDefineProperty(Class.prototype, SymbolFor("nodejs.util.inspect.custom"), {
        value: customUtilInspectFormatters[name] || defaultUtilInspectFormatter,
        writable: false,
        enumerable: false,
        configurable: true
      });
    }
    const staticNames = ObjectGetOwnPropertyNames(Class);
    for (let i = 0; i < staticNames.length; i++) {
      const prop = staticNames[i];
      const desc = ObjectGetOwnPropertyDescriptor(Class, prop);
      if (!desc.configurable || !desc.enumerable) continue;
      desc.enumerable = false;
      ObjectDefineProperty(Class, prop, desc);
    }
    const protoNames = ObjectGetOwnPropertyNames(Class.prototype);
    for (let i = 0; i < protoNames.length; i++) {
      const prop = protoNames[i];
      const desc = ObjectGetOwnPropertyDescriptor(Class.prototype, prop);
      if (!desc.configurable || !desc.enumerable) continue;
      desc.enumerable = false;
      ObjectDefineProperty(Class.prototype, prop, desc);
    }
    DefineIntrinsic(name, Class);
    DefineIntrinsic(`${name}.prototype`, Class.prototype);
  }
  __name(MakeIntrinsicClass, "MakeIntrinsicClass");
  function DefineIntrinsic(name, value) {
    const key = `%${name}%`;
    if (INTRINSICS[key] !== void 0) throw new Error(`intrinsic ${name} already exists`);
    INTRINSICS[key] = value;
  }
  __name(DefineIntrinsic, "DefineIntrinsic");
  function GetIntrinsic2(intrinsic) {
    return intrinsic in INTRINSICS ? INTRINSICS[intrinsic] : GetIntrinsic(intrinsic);
  }
  __name(GetIntrinsic2, "GetIntrinsic");

  // .bundle/polyfill/math.mjs
  function TruncatingDivModByPowerOf10(x, p) {
    if (x === 0) return { div: x, mod: x };
    const sign2 = MathSign(x);
    x = MathAbs(x);
    const xDigits = MathTrunc(1 + MathLog10(x));
    if (p >= xDigits) return { div: sign2 * 0, mod: sign2 * x };
    if (p === 0) return { div: sign2 * x, mod: sign2 * 0 };
    const xStr = Call(NumberPrototypeToPrecision, x, [xDigits]);
    const div = sign2 * NumberParseInt(Call(StringPrototypeSlice, xStr, [0, xDigits - p]), 10);
    const mod = sign2 * NumberParseInt(Call(StringPrototypeSlice, xStr, [xDigits - p]), 10);
    return { div, mod };
  }
  __name(TruncatingDivModByPowerOf10, "TruncatingDivModByPowerOf10");
  function FMAPowerOf10(x, p, z) {
    if (x === 0) return z;
    const sign2 = MathSign(x);
    x = MathAbs(x);
    z = MathAbs(z);
    const xStr = Call(NumberPrototypeToPrecision, x, [MathTrunc(1 + MathLog10(x))]);
    if (z === 0) return sign2 * NumberParseInt(xStr + Call(StringPrototypeRepeat, "0", [p]), 10);
    const zStr = Call(NumberPrototypeToPrecision, z, [MathTrunc(1 + MathLog10(z))]);
    const resStr = xStr + Call(StringPrototypePadStart, zStr, [p, "0"]);
    return sign2 * NumberParseInt(resStr, 10);
  }
  __name(FMAPowerOf10, "FMAPowerOf10");
  function GetUnsignedRoundingMode(mode, sign2) {
    const index = +(sign2 === "negative");
    switch (mode) {
      case "ceil":
        return ["infinity", "zero"][index];
      case "floor":
        return ["zero", "infinity"][index];
      case "expand":
        return "infinity";
      case "trunc":
        return "zero";
      case "halfCeil":
        return ["half-infinity", "half-zero"][index];
      case "halfFloor":
        return ["half-zero", "half-infinity"][index];
      case "halfExpand":
        return "half-infinity";
      case "halfTrunc":
        return "half-zero";
      case "halfEven":
        return "half-even";
    }
  }
  __name(GetUnsignedRoundingMode, "GetUnsignedRoundingMode");
  function ApplyUnsignedRoundingMode(r1, r2, cmp, evenCardinality, unsignedRoundingMode) {
    if (unsignedRoundingMode === "zero") return r1;
    if (unsignedRoundingMode === "infinity") return r2;
    if (cmp < 0) return r1;
    if (cmp > 0) return r2;
    if (unsignedRoundingMode === "half-zero") return r1;
    if (unsignedRoundingMode === "half-infinity") return r2;
    return evenCardinality ? r1 : r2;
  }
  __name(ApplyUnsignedRoundingMode, "ApplyUnsignedRoundingMode");

  // .bundle/polyfill/monthcode.mjs
  var digitsForMonthNumber = [];
  for (let i = 0; i < 100; i++) digitsForMonthNumber[i] = i < 10 ? `0${i}` : `${i}`;
  function ParseMonthCode(argument) {
    const value = ToPrimitive(argument, String2);
    if (typeof value !== "string") throw new TypeError2("month code must be a string");
    const digits = Call(StringPrototypeSlice, value, [1, 3]);
    const monthNumber = digits.length === 2 ? +digits | 0 : -1;
    const isLeapMonth = value.length === 4;
    if (!(monthNumber >= 0) || digits !== digitsForMonthNumber[monthNumber] || value[0] !== "M" || (isLeapMonth ? value[3] !== "L" : value.length !== 3 || monthNumber === 0)) {
      throw new RangeError2(`bad month code ${value}; must match M01-M99 or M00L-M99L`);
    }
    return { monthNumber, isLeapMonth };
  }
  __name(ParseMonthCode, "ParseMonthCode");
  function CreateMonthCode(monthNumber, isLeapMonth) {
    const numberPart = Call(StringPrototypePadStart, `${monthNumber}`, [2, "0"]);
    return isLeapMonth ? `M${numberPart}L` : `M${numberPart}`;
  }
  __name(CreateMonthCode, "CreateMonthCode");

  // .bundle/shims/big-integer.mjs
  var BigIntCtor = BigInt;
  var SyntaxErr = SyntaxError;
  var RangeErr = RangeError;
  var isInteger = Number.isInteger;
  function raw(n) {
    if (typeof n === "bigint") return n;
    if (typeof n === "number") {
      if (!isInteger(n)) throw new RangeErr("Invalid integer: " + n);
      return BigIntCtor(n);
    }
    if (typeof n === "string") {
      try {
        return BigIntCtor(n);
      } catch (e) {
        throw new SyntaxErr("Invalid integer: " + n);
      }
    }
    return BigIntCtor(n);
  }
  __name(raw, "raw");
  function bigInt(n) {
    return typeof n === "bigint" ? n : raw(n === void 0 ? 0 : n);
  }
  __name(bigInt, "bigInt");
  bigInt.zero = 0n;
  bigInt.one = 1n;
  bigInt.isInstance = (x) => typeof x === "bigint";
  bigInt.min = (a, b) => a <= b ? a : b;
  bigInt.max = (a, b) => a >= b ? a : b;
  bigInt.abs = (a) => a < 0n ? -a : a;
  bigInt.compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;

  // .bundle/polyfill/timeduration.mjs
  var NS_PER_SECOND = 1000000000n;
  var TimeDuration = class _TimeDuration {
    static {
      __name(this, "TimeDuration");
    }
    static MAX = 9007199254740991999999999n;
    static ZERO = new _TimeDuration(0n);
    constructor(totalNs) {
      0;
      totalNs = bigInt(totalNs);
      this.totalNs = totalNs;
      0;
      this.sec = Number2(totalNs / NS_PER_SECOND);
      this.subsec = Number2(totalNs % NS_PER_SECOND);
      0;
      0;
    }
    static #validateNew(totalNs, operation) {
      if (bigInt.abs(totalNs) > _TimeDuration.MAX) {
        throw new RangeError2(`${operation} of duration time units cannot exceed ${_TimeDuration.MAX} s`);
      }
      return new _TimeDuration(totalNs);
    }
    static fromEpochNsDiff(epochNanosecondsFrom, epochNanosecondsTo) {
      const diff = bigInt(epochNanosecondsTo) - bigInt(epochNanosecondsFrom);
      return new _TimeDuration(diff);
    }
    // The time of a duration's days and time units. Small fields add up
    // exactly as Numbers, which avoids most BigInt arithmetic.
    static fromDurationFields(h, min, s, ms, \u00B5s, ns, days) {
      const small = 1048576;
      if (MathAbs(days) < small && MathAbs(h) < small && MathAbs(min) < small && MathAbs(s) < small && MathAbs(ms) < small && MathAbs(\u00B5s) < small && MathAbs(ns) < small) {
        const seconds = days * 86400 + h * 3600 + min * 60 + s;
        const subseconds2 = ms * 1e6 + \u00B5s * 1e3 + ns;
        return new _TimeDuration(BigInt2(seconds) * NS_PER_SECOND + BigInt2(subseconds2));
      }
      return _TimeDuration.fromComponents(h, min, s, ms, \u00B5s, ns).add24HourDays(days);
    }
    static fromComponents(h, min, s, ms, \u00B5s, ns) {
      const totalNs = bigInt(ns) + bigInt(\u00B5s) * 1000n + bigInt(ms) * 1000000n + bigInt(s) * NS_PER_SECOND + bigInt(min) * 60000000000n + bigInt(h) * 3600000000000n;
      return _TimeDuration.#validateNew(totalNs, "total");
    }
    abs() {
      return new _TimeDuration(bigInt.abs(this.totalNs));
    }
    add(other) {
      return _TimeDuration.#validateNew(this.totalNs + other.totalNs, "sum");
    }
    add24HourDays(days) {
      0;
      return _TimeDuration.#validateNew(this.totalNs + bigInt(days) * 86400000000000n, "sum");
    }
    addToEpochNs(epochNs) {
      return bigInt(epochNs) + this.totalNs;
    }
    cmp(other) {
      return bigInt.compare(this.totalNs, other.totalNs);
    }
    divmod(n) {
      0;
      n = bigInt(n);
      const q = Number2(this.totalNs / n);
      const r = new _TimeDuration(this.totalNs % n);
      return { quotient: q, remainder: r };
    }
    fdiv(n) {
      n = bigInt(n);
      0;
      const quotient = this.totalNs / n;
      let remainder = this.totalNs % n;
      const precision = 50;
      const decimalDigits = [];
      let digit;
      const sign2 = (this.totalNs >= 0n ? 1 : -1) * (n < 0n ? -1 : 1);
      while (remainder !== 0n && decimalDigits.length < precision) {
        remainder = remainder * 10n;
        digit = remainder / n;
        remainder = remainder % n;
        Call(ArrayPrototypePush, decimalDigits, [MathAbs(Number2(digit))]);
      }
      return sign2 * Number2("" + bigInt.abs(quotient) + "." + Call(ArrayPrototypeJoin, decimalDigits, [""]));
    }
    isZero() {
      return this.totalNs === 0n;
    }
    round(increment, mode) {
      increment = bigInt(increment);
      const quotient = this.totalNs / increment;
      const remainder = this.totalNs % increment;
      const sign2 = this.totalNs < 0n ? "negative" : "positive";
      const r1 = bigInt.abs(quotient) * increment;
      const r2 = r1 + increment;
      const cmp = bigInt.compare(bigInt.abs(remainder * 2n), increment);
      const even = quotient % 2n === 0n;
      const unsignedRoundingMode = GetUnsignedRoundingMode(mode, sign2);
      const rounded = remainder === 0n ? r1 : ApplyUnsignedRoundingMode(r1, r2, cmp, even, unsignedRoundingMode);
      const result = sign2 === "positive" ? rounded : -rounded;
      return _TimeDuration.#validateNew(result, "rounding");
    }
    sign() {
      return this.totalNs < 0n ? -1 : this.totalNs > 0n ? 1 : 0;
    }
    subtract(other) {
      return _TimeDuration.#validateNew(this.totalNs - other.totalNs, "difference");
    }
  };

  // .bundle/polyfill/regex.mjs
  var offsetIdentifierNoCapture = /(?:[+-](?:[01][0-9]|2[0-3])(?::?[0-5][0-9])?)/;
  var tzComponent = /[A-Za-z._][A-Za-z._0-9+-]*/;
  var timeZoneID = new RegExp(
    `(?:${offsetIdentifierNoCapture.source}|(?:${tzComponent.source})(?:\\/(?:${tzComponent.source}))*)`
  );
  var yearpart = /(?:[+-]\d{6}|\d{4})/;
  var monthpart = /(?:0[1-9]|1[0-2])/;
  var daypart = /(?:0[1-9]|[12]\d|3[01])/;
  var datesplit = new RegExp(
    Call(
      ArrayPrototypeJoin,
      [
        `(?<yearpart>${yearpart.source})`,
        `(?:-(?<monthpart>${monthpart.source})-`,
        `(?<daypart>${daypart.source})|`,
        `(?<monthpart>${monthpart.source})(?<daypart>${daypart.source}))`
      ],
      [""]
    )
  );
  var sep = /:/;
  var timesecond = new RegExp("(?<second>\\d{2})");
  var fraction = new RegExp("(?:[.,](?<fraction>\\d{1,9}))");
  var secondspart = new RegExp(`(?:${timesecond.source})(?:${fraction.source})?`);
  var hourminutesecondNoSep = new RegExp(`(?<hour>\\d{2})(?:(?<minute>\\d{2}))?(?:${secondspart.source})?`);
  var hourminutesecondSep = new RegExp(
    `(?<hour>\\d{2})(?:${sep.source}(?<minute>\\d{2}))?(?:${sep.source}${secondspart.source})?`
  );
  var timesplit = new RegExp(`(?:(?:${hourminutesecondSep.source})|(?:${hourminutesecondNoSep.source}))`);
  var sign = /[+-]/;
  var hour = /[01][0-9]|2[0-3]/;
  var minute = /[0-5][0-9]/;
  var second = minute;
  var subseconds = /(?:[.,](?<offsetSubseconds>\d{1,9})?)/;
  var optionalMinSecWithSep = new RegExp(
    Call(
      ArrayPrototypeJoin,
      [
        `(?:${sep.source})(?<offsetMinute>${minute.source})`,
        `(?:${sep.source}(?<offsetSecond>${second.source})${subseconds.source}?)?`
      ],
      [""]
    )
  );
  var optionalMinSecNoSep = new RegExp(
    `(?<offsetMinute>${minute.source})(?:(?<offsetSecond>${second.source})${subseconds.source}?)?`
  );
  var optionalMinSec = new RegExp(`(?:${optionalMinSecWithSep.source})|(?:${optionalMinSecNoSep.source})`);
  var offsetWithParts = new RegExp(
    `^(?<offsetSign>${sign.source})(?<offsetHour>${hour.source})(?:${optionalMinSec.source})?$`
  );
  var offset = new RegExp(`(?<offset>(?:${sign.source})(?:${hour.source})(?:${optionalMinSec.source})?)`);
  var offsetpart = new RegExp(`(?<z>[zZ])|${offset.source}?`);
  var offsetIdentifier = /([+-])([01][0-9]|2[0-3])(?::?([0-5][0-9])?)?/;
  var annotation = /\[(!)?([a-z_][a-z0-9_-]*)=([A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\]/g;
  var zoneddatetime = new RegExp(
    Call(
      ArrayPrototypeJoin,
      [
        `^${datesplit.source}`,
        `(?:(?:[tT]|\\s+)${timesplit.source}(?:${offsetpart.source})?)?`,
        `(?:\\[!?(?<timeZoneID>${timeZoneID.source})\\])?`,
        `(?<annotation>(?:${annotation.source})*)$`
      ],
      [""]
    )
  );
  var time = new RegExp(
    Call(
      ArrayPrototypeJoin,
      [
        `^[tT]?${timesplit.source}`,
        `(?:${offsetpart.source})?`,
        `(?:\\[!?((?<timeZoneID>${timeZoneID.source}))\\])?`,
        `(?<annotation>(?:${annotation.source})*)$`
      ],
      [""]
    )
  );
  var yearmonth = new RegExp(
    `^(${yearpart.source})-?(${monthpart.source})(?:\\[!?${timeZoneID.source}\\])?((?:${annotation.source})*)$`
  );
  var monthday = new RegExp(
    `^(?:--)?(${monthpart.source})-?(${daypart.source})(?:\\[!?${timeZoneID.source}\\])?((?:${annotation.source})*)$`
  );
  var numberWithOptionalFraction = /(\d+)(?:[.,](\d{1,9}))?/;
  var durationDate = /(?:(\d+)Y)?(?:(\d+)M)?(?:(\d+)W)?(?:(\d+)D)?/;
  var durationTime = new RegExp(
    Call(
      ArrayPrototypeJoin,
      [
        `(?:${numberWithOptionalFraction.source}H)?`,
        `(?:${numberWithOptionalFraction.source}M)?`,
        `(?:${numberWithOptionalFraction.source}S)?`
      ],
      [""]
    )
  );
  var duration = new RegExp(`^([+-])?P${durationDate.source}(?:T(?!$)${durationTime.source})?$`, "i");

  // .bundle/polyfill/ecmascript.mjs
  var MILLISECONDS_PER_DAY = 864e5;
  var NANOSECONDS_PER_DAY = MILLISECONDS_PER_DAY * 1e6;
  var NANOSECONDS_PER_HOUR = 36e11;
  var NANOSECONDS_PER_MINUTE = 6e10;
  var NANOSECONDS_PER_SECOND = 1e9;
  var NANOSECONDS_PER_MILLISECOND = 1e6;
  var NANOSECONDS_PER_MICROSECOND = 1e3;
  var MS_MAX = MILLISECONDS_PER_DAY * 1e8;
  var DAY_NS = 86400000000000n;
  var NS_MIN = DAY_NS * -100000000n;
  var NS_MAX = DAY_NS * 100000000n;
  var DATETIME_NS_MIN = NS_MIN - DAY_NS + 1n;
  var DATETIME_NS_MAX = NS_MAX + DAY_NS - 1n;
  var YEAR_MIN = -271821;
  var YEAR_MAX = 275760;
  var BEFORE_FIRST_DST = ISODateToEpochDays(1847, 1, 1) * MILLISECONDS_PER_DAY;
  var BUILTIN_CALENDAR_IDS = [
    "iso8601",
    "hebrew",
    "islamic-umalqura",
    "islamic-tbla",
    "islamic-civil",
    "islamicc",
    "persian",
    "ethiopic",
    "ethioaa",
    "ethiopic-amete-alem",
    "coptic",
    "chinese",
    "dangi",
    "roc",
    "indian",
    "buddhist",
    "japanese",
    "gregory"
  ];
  var ICU_LEGACY_TIME_ZONE_IDS = new Set([
    "ACT",
    "AET",
    "AGT",
    "ART",
    "AST",
    "BET",
    "BST",
    "CAT",
    "CNT",
    "CST",
    "CTT",
    "EAT",
    "ECT",
    "IET",
    "IST",
    "JST",
    "MIT",
    "NET",
    "NST",
    "PLT",
    "PNT",
    "PRT",
    "PST",
    "SST",
    "VST"
  ]);
  function SnapToInteger(arg, nonIntHandling, property = "value", minimum = -Infinity, maximum = Infinity) {
    if (typeof arg === "number" && arg - arg === 0) {
      let mv2 = arg === 0 ? 0 : arg;
      if (nonIntHandling === "truncate") mv2 = MathTrunc(mv2);
      else if (mv2 % 1 !== 0) throw new RangeError2(`'${property}' must be an integer, not ${arg}`);
      if (mv2 < minimum) throw new RangeError2(`'${property}' cannot be less than ${minimum}`);
      if (mv2 > maximum) throw new RangeError2(`'${property}' cannot be greater than ${maximum}`);
      return mv2;
    }
    const number = ToNumber(arg);
    if (NumberIsNaN(number) || !NumberIsFinite(number)) {
      throw new RangeError2(`'${property}' cannot be Infinity or NaN`);
    }
    let mv = number === 0 ? 0 : number;
    if (nonIntHandling === "truncate") mv = MathTrunc(mv);
    if (!IsIntegralNumber(mv)) throw new RangeError2(`'${property}' must be an integer, not ${arg}`);
    if (mv < minimum) throw new RangeError2(`'${property}' cannot be less than ${minimum}`);
    if (mv > maximum) throw new RangeError2(`'${property}' cannot be greater than ${maximum}`);
    return mv;
  }
  __name(SnapToInteger, "SnapToInteger");
  function RequireString(value) {
    if (Type(value) !== "String") {
      throw new TypeError2(`expected a string, not ${String2(value)}`);
    }
    return value;
  }
  __name(RequireString, "RequireString");
  var CALENDAR_FIELD_KEYS = [
    "era",
    "eraYear",
    "year",
    "month",
    "monthCode",
    "day",
    "hour",
    "minute",
    "second",
    "millisecond",
    "microsecond",
    "nanosecond",
    "offset",
    "timeZone"
  ];
  var TEMPORAL_UNITS = [
    ["years", "year"],
    ["months", "month"],
    ["weeks", "week"],
    ["days", "day", NANOSECONDS_PER_DAY],
    ["hours", "hour", NANOSECONDS_PER_HOUR],
    ["minutes", "minute", NANOSECONDS_PER_MINUTE],
    ["seconds", "second", NANOSECONDS_PER_SECOND],
    ["milliseconds", "millisecond", NANOSECONDS_PER_MILLISECOND],
    ["microseconds", "microsecond", NANOSECONDS_PER_MICROSECOND],
    ["nanoseconds", "nanosecond", 1]
  ];
  var SINGULAR_FOR = new Map2(TEMPORAL_UNITS);
  var UNITS_DESCENDING = Call(ArrayPrototypeMap, TEMPORAL_UNITS, [([, s]) => s]);
  var NS_PER_TIME_UNIT = new Map2(Call(ArrayPrototypeFlatMap, TEMPORAL_UNITS, [([, s, l]) => l ? [[s, l]] : []]));
  var DURATION_FIELDS = [
    "days",
    "hours",
    "microseconds",
    "milliseconds",
    "minutes",
    "months",
    "nanoseconds",
    "seconds",
    "weeks",
    "years"
  ];
  function IsTemporalInstant(item) {
    return HasSlot(item, EPOCHNANOSECONDS) && !HasSlot(item, TIME_ZONE, CALENDAR);
  }
  __name(IsTemporalInstant, "IsTemporalInstant");
  function IsTemporalDuration(item) {
    return HasSlot(item, YEARS, MONTHS, DAYS, HOURS, MINUTES, SECONDS, MILLISECONDS, MICROSECONDS, NANOSECONDS);
  }
  __name(IsTemporalDuration, "IsTemporalDuration");
  function IsTemporalDate(item) {
    return HasSlot(item, DATE_BRAND);
  }
  __name(IsTemporalDate, "IsTemporalDate");
  function IsTemporalTime(item) {
    return HasSlot(item, TIME);
  }
  __name(IsTemporalTime, "IsTemporalTime");
  function IsTemporalDateTime(item) {
    return HasSlot(item, ISO_DATE_TIME);
  }
  __name(IsTemporalDateTime, "IsTemporalDateTime");
  function IsTemporalYearMonth(item) {
    return HasSlot(item, YEAR_MONTH_BRAND);
  }
  __name(IsTemporalYearMonth, "IsTemporalYearMonth");
  function IsTemporalMonthDay(item) {
    return HasSlot(item, MONTH_DAY_BRAND);
  }
  __name(IsTemporalMonthDay, "IsTemporalMonthDay");
  function IsTemporalZonedDateTime(item) {
    return HasSlot(item, EPOCHNANOSECONDS, TIME_ZONE, CALENDAR);
  }
  __name(IsTemporalZonedDateTime, "IsTemporalZonedDateTime");
  function RejectTemporalLikeObject(item) {
    if (HasSlot(item, CALENDAR) || HasSlot(item, TIME_ZONE)) {
      throw new TypeError2("with() does not support a calendar or timeZone property");
    }
    if (IsTemporalTime(item)) {
      throw new TypeError2("with() does not accept Temporal.PlainTime, use withPlainTime() instead");
    }
    if (item.calendar !== void 0) {
      throw new TypeError2("with() does not support a calendar property");
    }
    if (item.timeZone !== void 0) {
      throw new TypeError2("with() does not support a timeZone property");
    }
  }
  __name(RejectTemporalLikeObject, "RejectTemporalLikeObject");
  function FormatCalendarAnnotation(id, showCalendar) {
    if (showCalendar === "never") return "";
    if (showCalendar === "auto" && id === "iso8601") return "";
    const flag = showCalendar === "critical" ? "!" : "";
    return `[${flag}u-ca=${id}]`;
  }
  __name(FormatCalendarAnnotation, "FormatCalendarAnnotation");
  function processAnnotations(annotations) {
    let calendar2;
    let calendarWasCritical = false;
    let match;
    annotation.lastIndex = 0;
    while (match = Call(RegExpPrototypeExec, annotation, [annotations])) {
      const { 1: critical, 2: key, 3: value } = match;
      if (key === "u-ca") {
        if (calendar2 === void 0) {
          calendar2 = value;
          calendarWasCritical = critical === "!";
        } else if (critical === "!" || calendarWasCritical) {
          throw new RangeError2(
            `Invalid annotations in ${annotations}: more than one u-ca present with critical flag`
          );
        }
      } else if (critical === "!") {
        throw new RangeError2(`Unrecognized annotation: !${key}=${value}`);
      }
    }
    return calendar2;
  }
  __name(processAnnotations, "processAnnotations");
  function ParseISODateTime(isoString) {
    const fast = parseDateTime(isoString);
    if (fast !== void 0) {
      const year2 = fast[0];
      const month2 = fast[1];
      const day2 = fast[2];
      if (year2 === 0 && isoString[0] === "-") throw new RangeError2(`invalid RFC 9557 string: ${isoString}`);
      const annotations = fast[11];
      const calendar3 = annotations === "" ? void 0 : processAnnotations(annotations);
      if (!IsValidISODate(year2, month2, day2)) throw new RangeError2(`${isoString} is not a valid date`);
      let time3 = "start-of-day";
      if (fast[3]) {
        let second3 = fast[6];
        if (second3 === 60) second3 = 59;
        let millisecond2 = 0;
        let microsecond2 = 0;
        let nanosecond2 = 0;
        if (fast[7] !== void 0) {
          const fraction3 = fast[7] + "000000000";
          millisecond2 = +Call(StringPrototypeSlice, fraction3, [0, 3]);
          microsecond2 = +Call(StringPrototypeSlice, fraction3, [3, 6]);
          nanosecond2 = +Call(StringPrototypeSlice, fraction3, [6, 9]);
        }
        time3 = CreateTimeRecord(fast[4], fast[5], second3, millisecond2, microsecond2, nanosecond2);
      }
      return { year: year2, month: month2, day: day2, time: time3, tzAnnotation: fast[10], offset: fast[8], z: fast[9], calendar: calendar3 };
    }
    const match = Call(RegExpPrototypeExec, zoneddatetime, [isoString]);
    if (!match) throw new RangeError2(`invalid RFC 9557 string: ${isoString}`);
    const calendar2 = processAnnotations(match.groups.annotation);
    let yearString = match.groups.yearpart;
    if (yearString === "-000000") throw new RangeError2(`invalid RFC 9557 string: ${isoString}`);
    const year = +yearString;
    const month = +match.groups.monthpart;
    const day = +match.groups.daypart;
    0;
    const hasTime = match.groups.hour !== void 0;
    const hasMinute = match.groups.minute !== void 0;
    const hasSecond = match.groups.second !== void 0;
    const hasFraction = match.groups.fraction !== void 0;
    if (hasFraction && (!hasSecond || !hasMinute && hasTime)) {
      throw new RangeError2(`invalid RFC 9557 string: ${isoString}, only seconds may be fractional`);
    }
    const hour2 = +(match.groups.hour ?? 0);
    const minute2 = +(match.groups.minute ?? 0);
    let second2 = +(match.groups.second ?? 0);
    if (second2 === 60) second2 = 59;
    const fraction2 = (match.groups.fraction ?? "") + "000000000";
    const millisecond = +Call(StringPrototypeSlice, fraction2, [0, 3]);
    const microsecond = +Call(StringPrototypeSlice, fraction2, [3, 6]);
    const nanosecond = +Call(StringPrototypeSlice, fraction2, [6, 9]);
    let offset2;
    let z = false;
    if (match.groups.z) {
      offset2 = void 0;
      z = true;
    } else if (match.groups.offset) {
      offset2 = match.groups.offset;
    }
    const tzAnnotation = match.groups.timeZoneID;
    if (!IsValidISODate(year, month, day)) throw new RangeError2(`${isoString} is not a valid date`);
    const time2 = hasTime ? CreateTimeRecord(hour2, minute2, second2, millisecond, microsecond, nanosecond) : "start-of-day";
    return {
      year,
      month,
      day,
      time: time2,
      tzAnnotation,
      offset: offset2,
      z,
      calendar: calendar2
    };
  }
  __name(ParseISODateTime, "ParseISODateTime");
  function ParseTemporalInstantString(isoString) {
    const result = ParseISODateTime(isoString);
    if (!result.z && !result.offset) throw new RangeError2("Temporal.Instant requires a time zone offset");
    return result;
  }
  __name(ParseTemporalInstantString, "ParseTemporalInstantString");
  function ParseTemporalZonedDateTimeString(isoString) {
    const result = ParseISODateTime(isoString);
    if (!result.tzAnnotation) throw new RangeError2("Temporal.ZonedDateTime requires a time zone ID in brackets");
    return result;
  }
  __name(ParseTemporalZonedDateTimeString, "ParseTemporalZonedDateTimeString");
  function ParseTemporalDateTimeString(isoString) {
    return ParseISODateTime(isoString);
  }
  __name(ParseTemporalDateTimeString, "ParseTemporalDateTimeString");
  function ParseTemporalDateString(isoString) {
    return ParseISODateTime(isoString);
  }
  __name(ParseTemporalDateString, "ParseTemporalDateString");
  function ParseTemporalTimeString(isoString) {
    const match = Call(RegExpPrototypeExec, time, [isoString]);
    let hour2, minute2, second2, millisecond, microsecond, nanosecond, calendar2;
    if (match) {
      calendar2 = processAnnotations(match.groups.annotation);
      const hasFraction = match.groups.fraction !== void 0;
      const hasSecond = match.groups.second !== void 0;
      const hasMinute = match.groups.minute !== void 0;
      const hasHour = match.groups.hour !== void 0;
      if (hasFraction && (!hasSecond || !hasMinute && hasHour)) {
        throw new RangeError2(`invalid RFC 9557 string: ${isoString}, only seconds may be fractional`);
      }
      hour2 = +match.groups.hour;
      0;
      minute2 = +(match.groups.minute ?? 0);
      second2 = +(match.groups.second ?? 0);
      if (second2 === 60) second2 = 59;
      const fraction2 = (match.groups.fraction ?? "") + "000000000";
      millisecond = +Call(StringPrototypeSlice, fraction2, [0, 3]);
      microsecond = +Call(StringPrototypeSlice, fraction2, [3, 6]);
      nanosecond = +Call(StringPrototypeSlice, fraction2, [6, 9]);
      if (match.groups.z) throw new RangeError2("Z designator not supported for PlainTime");
      if (!IsValidTime(hour2, minute2, second2, millisecond, microsecond, nanosecond)) {
        throw new RangeError2(`invalid RFC 9557 string: ${isoString}, time components invalid`);
      }
    } else {
      const { time: time2, z } = ParseISODateTime(isoString);
      if (time2 === "start-of-day") throw new RangeError2(`time is missing in string: ${isoString}`);
      if (z) throw new RangeError2("Z designator not supported for PlainTime");
      ({ hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond } = time2);
    }
    if (Call(RegExpPrototypeTest, /[tT ][0-9][0-9]/, [isoString])) {
      return { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond, calendar: calendar2 };
    }
    try {
      ParseTemporalMonthDayString(isoString);
    } catch {
      try {
        ParseTemporalYearMonthString(isoString);
      } catch {
        return { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond, calendar: calendar2 };
      }
    }
    throw new RangeError2(`invalid RFC 9557 time-only string ${isoString}; may need a T prefix`);
  }
  __name(ParseTemporalTimeString, "ParseTemporalTimeString");
  function ParseTemporalYearMonthString(isoString) {
    const match = Call(RegExpPrototypeExec, yearmonth, [isoString]);
    let year, month, calendar2, referenceISODay;
    if (match) {
      calendar2 = processAnnotations(match[3]);
      let yearString = match[1];
      if (yearString === "-000000") throw new RangeError2(`invalid RFC 9557 string: ${isoString}`);
      year = +yearString;
      month = +match[2];
      referenceISODay = 1;
      if (calendar2 !== void 0) {
        calendar2 = ASCIILowercase(calendar2);
        if (calendar2 !== "iso8601") {
          throw new RangeError2("YYYY-MM format is only valid with iso8601 calendar");
        }
      }
      0;
    } else {
      let z;
      ({ year, month, calendar: calendar2, day: referenceISODay, z } = ParseISODateTime(isoString));
      if (z) throw new RangeError2("Z designator not supported for PlainYearMonth");
    }
    return { year, month, calendar: calendar2, referenceISODay };
  }
  __name(ParseTemporalYearMonthString, "ParseTemporalYearMonthString");
  function ParseTemporalMonthDayString(isoString) {
    const match = Call(RegExpPrototypeExec, monthday, [isoString]);
    let month, day, calendar2, referenceISOYear;
    if (match) {
      calendar2 = processAnnotations(match[3]);
      month = +match[1];
      day = +match[2];
      referenceISOYear = 1972;
      if (calendar2 !== void 0) {
        calendar2 = ASCIILowercase(calendar2);
        if (calendar2 !== "iso8601") {
          throw new RangeError2("MM-DD format is only valid with iso8601 calendar");
        }
      }
      if (!IsValidISODate(referenceISOYear, month, day)) {
        throw new RangeError2(`${isoString} invalid for MM-DD format`);
      }
    } else {
      let z;
      ({ month, day, calendar: calendar2, year: referenceISOYear, z } = ParseISODateTime(isoString));
      if (z) throw new RangeError2("Z designator not supported for PlainMonthDay");
    }
    return { month, day, calendar: calendar2, referenceISOYear };
  }
  __name(ParseTemporalMonthDayString, "ParseTemporalMonthDayString");
  var TIMEZONE_IDENTIFIER = new RegExp(`^${timeZoneID.source}$`, "i");
  var OFFSET_IDENTIFIER = new RegExp(`^${offsetIdentifier.source}$`);
  function throwBadTimeZoneStringError(timeZoneString) {
    const msg = Call(RegExpPrototypeTest, OFFSET, [timeZoneString]) ? "Seconds not allowed in offset time zone" : "Invalid time zone";
    throw new RangeError2(`${msg}: ${timeZoneString}`);
  }
  __name(throwBadTimeZoneStringError, "throwBadTimeZoneStringError");
  function ParseTimeZoneIdentifier(identifier) {
    if (!Call(RegExpPrototypeTest, TIMEZONE_IDENTIFIER, [identifier])) {
      throwBadTimeZoneStringError(identifier);
    }
    if (Call(RegExpPrototypeTest, OFFSET_IDENTIFIER, [identifier])) {
      const offsetNanoseconds = ParseDateTimeUTCOffset(identifier);
      return { offsetMinutes: offsetNanoseconds / NANOSECONDS_PER_MINUTE };
    }
    return { tzName: identifier };
  }
  __name(ParseTimeZoneIdentifier, "ParseTimeZoneIdentifier");
  function ParseTemporalTimeZoneStringRaw(timeZoneString) {
    if (Call(RegExpPrototypeTest, TIMEZONE_IDENTIFIER, [timeZoneString])) {
      return { tzAnnotation: timeZoneString, offset: void 0, z: false };
    }
    try {
      const { tzAnnotation, offset: offset2, z } = ParseISODateTime(timeZoneString);
      if (z || tzAnnotation || offset2) {
        return { tzAnnotation, offset: offset2, z };
      }
    } catch {
    }
    throwBadTimeZoneStringError(timeZoneString);
  }
  __name(ParseTemporalTimeZoneStringRaw, "ParseTemporalTimeZoneStringRaw");
  function ParseTemporalTimeZoneString(stringIdent) {
    const { tzAnnotation, offset: offset2, z } = ParseTemporalTimeZoneStringRaw(stringIdent);
    if (tzAnnotation) return ParseTimeZoneIdentifier(tzAnnotation);
    if (z) return ParseTimeZoneIdentifier("UTC");
    if (offset2) return ParseTimeZoneIdentifier(offset2);
    assertNotReached();
  }
  __name(ParseTemporalTimeZoneString, "ParseTemporalTimeZoneString");
  function ParseTemporalDurationStringRaw(isoString) {
    const match = Call(RegExpPrototypeExec, duration, [isoString]);
    if (!match) throw new RangeError2(`invalid duration: ${isoString}`);
    if (Call(ArrayPrototypeEvery, match, [(part, i) => i < 2 || part === void 0])) {
      throw new RangeError2(`invalid duration: ${isoString}`);
    }
    const sign2 = match[1] === "-" ? -1 : 1;
    const years = match[2] === void 0 ? 0 : SnapToInteger(match[2], "truncate") * sign2;
    const months = match[3] === void 0 ? 0 : SnapToInteger(match[3], "truncate") * sign2;
    const weeks = match[4] === void 0 ? 0 : SnapToInteger(match[4], "truncate") * sign2;
    const days = match[5] === void 0 ? 0 : SnapToInteger(match[5], "truncate") * sign2;
    const hours = match[6] === void 0 ? 0 : SnapToInteger(match[6], "truncate") * sign2;
    let fHours = match[7];
    let minutesStr = match[8];
    let fMinutes = match[9];
    let secondsStr = match[10];
    let fSeconds = match[11];
    let minutes = 0;
    let seconds = 0;
    let excessNanoseconds = 0;
    if (fHours !== void 0) {
      if (minutesStr ?? fMinutes ?? secondsStr ?? fSeconds ?? false) {
        throw new RangeError2("only the smallest unit can be fractional");
      }
      excessNanoseconds = SnapToInteger(Call(StringPrototypeSlice, fHours + "000000000", [0, 9]), "truncate") * 3600 * sign2;
    } else {
      minutes = minutesStr === void 0 ? 0 : SnapToInteger(minutesStr, "truncate") * sign2;
      if (fMinutes !== void 0) {
        if (secondsStr ?? fSeconds ?? false) {
          throw new RangeError2("only the smallest unit can be fractional");
        }
        excessNanoseconds = SnapToInteger(Call(StringPrototypeSlice, fMinutes + "000000000", [0, 9]), "truncate") * 60 * sign2;
      } else {
        seconds = secondsStr === void 0 ? 0 : SnapToInteger(secondsStr, "truncate") * sign2;
        if (fSeconds !== void 0) {
          excessNanoseconds = SnapToInteger(Call(StringPrototypeSlice, fSeconds + "000000000", [0, 9]), "truncate") * sign2;
        }
      }
    }
    const nanoseconds = excessNanoseconds % NANOSECONDS_PER_MICROSECOND;
    const microseconds = MathTrunc(excessNanoseconds / NANOSECONDS_PER_MICROSECOND) % 1e3;
    const milliseconds = MathTrunc(excessNanoseconds / NANOSECONDS_PER_MILLISECOND) % 1e3;
    seconds += MathTrunc(excessNanoseconds / NANOSECONDS_PER_SECOND) % 60;
    minutes += MathTrunc(excessNanoseconds / NANOSECONDS_PER_MINUTE);
    RejectDuration(years, months, weeks, days, hours, minutes, seconds, milliseconds, microseconds, nanoseconds);
    return { years, months, weeks, days, hours, minutes, seconds, milliseconds, microseconds, nanoseconds };
  }
  __name(ParseTemporalDurationStringRaw, "ParseTemporalDurationStringRaw");
  function ParseTemporalDurationString(isoString) {
    const { years, months, weeks, days, hours, minutes, seconds, milliseconds, microseconds, nanoseconds } = ParseTemporalDurationStringRaw(isoString);
    const TemporalDuration = GetIntrinsic2("%Temporal.Duration%");
    return new TemporalDuration(
      years,
      months,
      weeks,
      days,
      hours,
      minutes,
      seconds,
      milliseconds,
      microseconds,
      nanoseconds
    );
  }
  __name(ParseTemporalDurationString, "ParseTemporalDurationString");
  function RegulateISODate(year, month, day, overflow) {
    if (overflow === "constrain") {
      month = ConstrainToRange(month, 1, 12);
      const daysInMonth = ISODaysInMonth(year, month);
      day = ConstrainToRange(day, 1, daysInMonth);
      return CreateISODateRecordInfallible(year, month, day);
    }
    return CreateISODateRecord(year, month, day);
  }
  __name(RegulateISODate, "RegulateISODate");
  function RegulateTime(hour2, minute2, second2, millisecond, microsecond, nanosecond, overflow) {
    if (overflow === "constrain") {
      hour2 = ConstrainToRange(hour2, 0, 23);
      minute2 = ConstrainToRange(minute2, 0, 59);
      second2 = ConstrainToRange(second2, 0, 59);
      millisecond = ConstrainToRange(millisecond, 0, 999);
      microsecond = ConstrainToRange(microsecond, 0, 999);
      nanosecond = ConstrainToRange(nanosecond, 0, 999);
      return CreateTimeRecordInfallible(hour2, minute2, second2, millisecond, microsecond, nanosecond);
    }
    return CreateTimeRecord(hour2, minute2, second2, millisecond, microsecond, nanosecond);
  }
  __name(RegulateTime, "RegulateTime");
  function ToTemporalPartialDurationRecord(temporalDurationLike) {
    if (Type(temporalDurationLike) !== "Object") {
      throw new TypeError2("invalid duration-like");
    }
    const result = {
      years: void 0,
      months: void 0,
      weeks: void 0,
      days: void 0,
      hours: void 0,
      minutes: void 0,
      seconds: void 0,
      milliseconds: void 0,
      microseconds: void 0,
      nanoseconds: void 0
    };
    let any = false;
    for (let index = 0; index < DURATION_FIELDS.length; index++) {
      const property = DURATION_FIELDS[index];
      const value = temporalDurationLike[property];
      if (value !== void 0) {
        any = true;
        result[property] = SnapToInteger(value, "reject", property);
      }
    }
    if (!any) {
      throw new TypeError2("invalid duration-like");
    }
    return result;
  }
  __name(ToTemporalPartialDurationRecord, "ToTemporalPartialDurationRecord");
  function AdjustDateDurationRecord(dateDuration, newDays, newWeeks, newMonths) {
    0;
    const months = newMonths ?? dateDuration.months;
    const weeks = newWeeks ?? dateDuration.weeks;
    RejectDuration(dateDuration.years, months, weeks, newDays, 0, 0, 0, 0, 0, 0);
    return {
      years: dateDuration.years,
      months,
      weeks,
      days: newDays
    };
  }
  __name(AdjustDateDurationRecord, "AdjustDateDurationRecord");
  function ZeroDateDuration() {
    return { years: 0, months: 0, weeks: 0, days: 0 };
  }
  __name(ZeroDateDuration, "ZeroDateDuration");
  function MidnightTimeRecord() {
    return { deltaDays: 0, hour: 0, minute: 0, second: 0, millisecond: 0, microsecond: 0, nanosecond: 0 };
  }
  __name(MidnightTimeRecord, "MidnightTimeRecord");
  function NoonTimeRecord() {
    return { deltaDays: 0, hour: 12, minute: 0, second: 0, millisecond: 0, microsecond: 0, nanosecond: 0 };
  }
  __name(NoonTimeRecord, "NoonTimeRecord");
  function validateStringValue(property, value, allowedValues) {
    if (!Call(ArrayPrototypeIncludes, allowedValues, [value])) {
      throw new RangeError2(
        `${property} must be one of ${Call(ArrayPrototypeJoin, allowedValues, [", "])}, not ${value}`
      );
    }
  }
  __name(validateStringValue, "validateStringValue");
  function GetTemporalOverflowOption(options) {
    const value = options.overflow;
    if (value === void 0) return "constrain";
    const stringValue = ToString(value);
    validateStringValue("overflow", stringValue, ["constrain", "reject"]);
    return stringValue;
  }
  __name(GetTemporalOverflowOption, "GetTemporalOverflowOption");
  function GetTemporalDisambiguationOption(options) {
    const value = options.disambiguation;
    if (value === void 0) return "compatible";
    const stringValue = ToString(value);
    validateStringValue("disambiguation", stringValue, ["compatible", "earlier", "later", "reject"]);
    return stringValue;
  }
  __name(GetTemporalDisambiguationOption, "GetTemporalDisambiguationOption");
  function GetRoundingModeOption(options, fallback) {
    const value = options.roundingMode;
    if (value === void 0) return fallback;
    const stringValue = ToString(value);
    validateStringValue("roundingMode", stringValue, [
      "ceil",
      "floor",
      "expand",
      "trunc",
      "halfCeil",
      "halfFloor",
      "halfExpand",
      "halfTrunc",
      "halfEven"
    ]);
    return stringValue;
  }
  __name(GetRoundingModeOption, "GetRoundingModeOption");
  function NegateRoundingMode(roundingMode) {
    switch (roundingMode) {
      case "ceil":
        return "floor";
      case "floor":
        return "ceil";
      case "halfCeil":
        return "halfFloor";
      case "halfFloor":
        return "halfCeil";
      default:
        return roundingMode;
    }
  }
  __name(NegateRoundingMode, "NegateRoundingMode");
  function GetTemporalOffsetOption(options, fallback) {
    const value = options.offset;
    if (value === void 0) return fallback;
    const stringValue = ToString(value);
    validateStringValue("offset", stringValue, ["prefer", "use", "ignore", "reject"]);
    return stringValue;
  }
  __name(GetTemporalOffsetOption, "GetTemporalOffsetOption");
  function GetTemporalShowCalendarNameOption(options) {
    const value = options.calendarName;
    if (value === void 0) return "auto";
    const stringValue = ToString(value);
    validateStringValue("calendarName", stringValue, ["auto", "always", "never", "critical"]);
    return stringValue;
  }
  __name(GetTemporalShowCalendarNameOption, "GetTemporalShowCalendarNameOption");
  function GetTemporalShowTimeZoneNameOption(options) {
    const value = options.timeZoneName;
    if (value === void 0) return "auto";
    const stringValue = ToString(value);
    validateStringValue("timeZoneName", stringValue, ["auto", "never", "critical"]);
    return stringValue;
  }
  __name(GetTemporalShowTimeZoneNameOption, "GetTemporalShowTimeZoneNameOption");
  function GetTemporalShowOffsetOption(options) {
    const value = options.offset;
    if (value === void 0) return "auto";
    const stringValue = ToString(value);
    validateStringValue("offset", stringValue, ["auto", "never"]);
    return stringValue;
  }
  __name(GetTemporalShowOffsetOption, "GetTemporalShowOffsetOption");
  function GetDirectionOption(options) {
    const value = options.direction;
    if (value === void 0) throw new RangeError2("'direction' option is required");
    const stringValue = ToString(value);
    validateStringValue("direction", stringValue, ["next", "previous"]);
    return stringValue;
  }
  __name(GetDirectionOption, "GetDirectionOption");
  function GetRoundingIncrementOption(options) {
    let increment = options.roundingIncrement;
    if (increment === void 0) return 1;
    return SnapToInteger(increment, "truncate", "roundingIncrement", 1, 1e9);
  }
  __name(GetRoundingIncrementOption, "GetRoundingIncrementOption");
  function ValidateTemporalRoundingIncrement(increment, dividend, inclusive) {
    const maximum = inclusive ? dividend : dividend - 1;
    if (increment > maximum) {
      throw new RangeError2(`roundingIncrement must be at least 1 and less than ${maximum}, not ${increment}`);
    }
    if (dividend % increment !== 0) {
      throw new RangeError2(`Rounding increment must divide evenly into ${dividend}`);
    }
  }
  __name(ValidateTemporalRoundingIncrement, "ValidateTemporalRoundingIncrement");
  function GetTemporalFractionalSecondDigitsOption(options) {
    let digitsValue = options.fractionalSecondDigits;
    if (digitsValue === void 0) return "auto";
    if (Type(digitsValue) !== "Number") {
      const digitsString = ToString(digitsValue);
      if (digitsString !== "auto") {
        throw new RangeError2(`fractionalSecondDigits must be 'auto' or 0 through 9, not ${digitsString}`);
      }
      return "auto";
    }
    const digitCount = MathFloor(digitsValue);
    if (!NumberIsFinite(digitCount) || digitCount < 0 || digitCount > 9) {
      throw new RangeError2(`fractionalSecondDigits must be 'auto' or 0 through 9, not ${digitsValue}`);
    }
    return digitCount;
  }
  __name(GetTemporalFractionalSecondDigitsOption, "GetTemporalFractionalSecondDigitsOption");
  function ToSecondsStringPrecisionRecord(smallestUnit, precision) {
    switch (smallestUnit) {
      case "minute":
        return { precision: "minute", unit: "minute", increment: 1 };
      case "second":
        return { precision: 0, unit: "second", increment: 1 };
      case "millisecond":
        return { precision: 3, unit: "millisecond", increment: 1 };
      case "microsecond":
        return { precision: 6, unit: "microsecond", increment: 1 };
      case "nanosecond":
        return { precision: 9, unit: "nanosecond", increment: 1 };
      default:
    }
    switch (precision) {
      case "auto":
        return { precision, unit: "nanosecond", increment: 1 };
      case 0:
        return { precision, unit: "second", increment: 1 };
      case 1:
      case 2:
      case 3:
        return { precision, unit: "millisecond", increment: 10 ** (3 - precision) };
      case 4:
      case 5:
      case 6:
        return { precision, unit: "microsecond", increment: 10 ** (6 - precision) };
      case 7:
      case 8:
      case 9:
        return { precision, unit: "nanosecond", increment: 10 ** (9 - precision) };
    }
  }
  __name(ToSecondsStringPrecisionRecord, "ToSecondsStringPrecisionRecord");
  var REQUIRED = Symbol2("~required~");
  var UNIT_OPTION_STRINGS;
  function unitOptionStrings() {
    if (UNIT_OPTION_STRINGS === void 0) {
      const allowedStrings = [];
      for (let index = 0; index < TEMPORAL_UNITS.length; index++) {
        const unitInfo = TEMPORAL_UNITS[index];
        const plural = unitInfo[0];
        const singular = unitInfo[1];
        Call(ArrayPrototypePush, allowedStrings, [singular, plural]);
      }
      Call(ArrayPrototypePush, allowedStrings, ["auto"]);
      UNIT_OPTION_STRINGS = allowedStrings;
    }
    return UNIT_OPTION_STRINGS;
  }
  __name(unitOptionStrings, "unitOptionStrings");
  function GetTemporalUnitValuedOption(options, key, requiredOrUndefined = void 0) {
    const value = options[key];
    if (value === void 0) {
      if (requiredOrUndefined === REQUIRED) throw new RangeError2(`'${key}' option is required`);
      return void 0;
    }
    let retval = ToString(value);
    if (retval === "auto") return "auto";
    validateStringValue(key, retval, unitOptionStrings());
    if (Call(MapPrototypeHas, SINGULAR_FOR, [retval])) retval = Call(MapPrototypeGet, SINGULAR_FOR, [retval]);
    return retval;
  }
  __name(GetTemporalUnitValuedOption, "GetTemporalUnitValuedOption");
  function ValidateTemporalUnitValue(value, unitGroup, extraValues = []) {
    if (value === void 0) return;
    if (Call(ArrayPrototypeIncludes, extraValues, [value])) return;
    for (let index = 0; index < TEMPORAL_UNITS.length; index++) {
      const unitInfo = TEMPORAL_UNITS[index];
      const plural = unitInfo[1];
      if (value !== plural) continue;
      if (IsDateUnit(value) && (unitGroup === "date" || unitGroup === "datetime")) return;
      if (IsTimeUnit(value) && (unitGroup === "time" || unitGroup === "datetime")) return;
    }
    throw new RangeError2(`${value} not allowed as a ${unitGroup} unit`);
  }
  __name(ValidateTemporalUnitValue, "ValidateTemporalUnitValue");
  function GetTemporalRelativeToOption(options) {
    const relativeTo = options.relativeTo;
    if (relativeTo === void 0) return {};
    let offsetBehaviour = "option";
    let matchMinutes = false;
    let isoDate, time2, calendar2, timeZone, offset2;
    if (Type(relativeTo) === "Object") {
      if (IsTemporalZonedDateTime(relativeTo)) {
        return { zonedRelativeTo: relativeTo };
      }
      if (IsTemporalDate(relativeTo)) return { plainRelativeTo: relativeTo };
      if (IsTemporalDateTime(relativeTo)) {
        return {
          plainRelativeTo: CreateTemporalDate(GetSlot(relativeTo, ISO_DATE_TIME).isoDate, GetSlot(relativeTo, CALENDAR))
        };
      }
      calendar2 = GetTemporalCalendarIdentifierWithISODefault(relativeTo);
      const fields = PrepareCalendarFields(
        calendar2,
        relativeTo,
        "date-fields",
        "time-fields-with-time-zone-and-offset",
        "no-required-fields"
      );
      ({ isoDate, time: time2 } = InterpretTemporalDateTimeFields(calendar2, fields, "constrain"));
      ({ offset: offset2, timeZone } = fields);
      if (offset2 === void 0) offsetBehaviour = "wall";
    } else {
      let tzAnnotation, z, year, month, day;
      ({ year, month, day, time: time2, calendar: calendar2, tzAnnotation, offset: offset2, z } = ParseISODateTime(RequireString(relativeTo)));
      if (tzAnnotation) {
        timeZone = ToTemporalTimeZoneIdentifier(tzAnnotation);
        if (z) {
          offsetBehaviour = "exact";
        } else if (!offset2) {
          offsetBehaviour = "wall";
        }
        matchMinutes = true;
        if (offset2) {
          const offsetParseResult = Call(RegExpPrototypeExec, OFFSET_WITH_PARTS, [offset2]);
          0;
          const offsetSecondsPart = offsetParseResult.groups.offsetSecond;
          if (offsetSecondsPart) matchMinutes = false;
        }
      } else if (z) {
        throw new RangeError2(
          "Z designator not supported for PlainDate relativeTo; either remove the Z or add a bracketed time zone"
        );
      }
      if (!calendar2) calendar2 = "iso8601";
      calendar2 = CanonicalizeCalendar(calendar2);
      isoDate = CreateISODateRecordInfallible(year, month, day);
    }
    if (timeZone === void 0) {
      return { plainRelativeTo: CreateTemporalDate(isoDate, calendar2) };
    }
    const offsetNs = offsetBehaviour === "option" ? ParseDateTimeUTCOffset(offset2) : 0;
    const epochNanoseconds = InterpretISODateTimeOffset(
      isoDate,
      time2,
      offsetBehaviour,
      offsetNs,
      timeZone,
      "compatible",
      "reject",
      matchMinutes
    );
    return { zonedRelativeTo: CreateTemporalZonedDateTime(epochNanoseconds, timeZone, calendar2) };
  }
  __name(GetTemporalRelativeToOption, "GetTemporalRelativeToOption");
  function DefaultTemporalLargestUnit(duration2) {
    if (GetSlot(duration2, YEARS) !== 0) return "year";
    if (GetSlot(duration2, MONTHS) !== 0) return "month";
    if (GetSlot(duration2, WEEKS) !== 0) return "week";
    if (GetSlot(duration2, DAYS) !== 0) return "day";
    if (GetSlot(duration2, HOURS) !== 0) return "hour";
    if (GetSlot(duration2, MINUTES) !== 0) return "minute";
    if (GetSlot(duration2, SECONDS) !== 0) return "second";
    if (GetSlot(duration2, MILLISECONDS) !== 0) return "millisecond";
    if (GetSlot(duration2, MICROSECONDS) !== 0) return "microsecond";
    return "nanosecond";
  }
  __name(DefaultTemporalLargestUnit, "DefaultTemporalLargestUnit");
  function LargerOfTwoTemporalUnits(xUnit, yUnit) {
    if (xUnit === "year" || yUnit === "year") return "year";
    if (xUnit === "month" || yUnit === "month") return "month";
    if (xUnit === "week" || yUnit === "week") return "week";
    if (xUnit === "day" || yUnit === "day") return "day";
    if (xUnit === "hour" || yUnit === "hour") return "hour";
    if (xUnit === "minute" || yUnit === "minute") return "minute";
    if (xUnit === "second" || yUnit === "second") return "second";
    if (xUnit === "millisecond" || yUnit === "millisecond") return "millisecond";
    if (xUnit === "microsecond" || yUnit === "microsecond") return "microsecond";
    return "nanosecond";
  }
  __name(LargerOfTwoTemporalUnits, "LargerOfTwoTemporalUnits");
  function IsCalendarUnit(unit) {
    return unit === "year" || unit === "month" || unit === "week";
  }
  __name(IsCalendarUnit, "IsCalendarUnit");
  function IsDateUnit(unit) {
    return IsCalendarUnit(unit) || unit === "day";
  }
  __name(IsDateUnit, "IsDateUnit");
  function IsTimeUnit(unit) {
    return !IsDateUnit(unit);
  }
  __name(IsTimeUnit, "IsTimeUnit");
  function calendarImplForID(calendar2) {
    return GetIntrinsic2("%calendarImpl%")(calendar2);
  }
  __name(calendarImplForID, "calendarImplForID");
  function calendarImplForObj(temporalObj) {
    return GetIntrinsic2("%calendarImpl%")(GetSlot(temporalObj, CALENDAR));
  }
  __name(calendarImplForObj, "calendarImplForObj");
  function ISODateToFields(calendar2, isoDate, type = "date") {
    const fields = ObjectCreate(null);
    const calendarImpl2 = calendarImplForID(calendar2);
    const calendarDate = calendarImpl2.isoToDate(isoDate, { year: true, monthCode: true, day: true });
    fields.monthCode = calendarDate.monthCode;
    if (type === "month-day" || type === "date") {
      fields.day = calendarDate.day;
    }
    if (type === "year-month" || type === "date") {
      fields.year = calendarDate.year;
    }
    return fields;
  }
  __name(ISODateToFields, "ISODateToFields");
  function PrepareCalendarFields(calendar2, bag, calendarFields, nonCalendarFields, requiredFields) {
    let propertyNames;
    switch (calendarFields) {
      case "date-fields":
        propertyNames = ["day", "month", "monthCode", "year"];
        break;
      case "year-month-fields":
        propertyNames = ["month", "monthCode", "year"];
        break;
      case "only-day":
        propertyNames = ["day"];
        break;
      case "only-year":
        propertyNames = ["year"];
        break;
      /* c8 ignore next 2 */
      default:
        assertNotReached(`invalid calendarFields ${calendarFields}`);
    }
    const extraFieldNames = calendarImplForID(calendar2).extraFields(propertyNames);
    switch (nonCalendarFields) {
      case "time-fields-with-time-zone-and-offset":
        Call(ArrayPrototypePush, propertyNames, ["timeZone"]);
      // fallthrough
      case "time-fields-with-offset":
        Call(ArrayPrototypePush, propertyNames, ["offset"]);
      //fallthrough
      case "time-fields":
        Call(ArrayPrototypePush, propertyNames, ["hour", "microsecond", "millisecond", "minute", "nanosecond", "second"]);
        break;
      case "no-non-calendar-fields":
        break;
      /* c8 ignore next 2 */
      default:
        assertNotReached(`invalid nonCalendarFields ${nonCalendarFields}`);
    }
    Call(ArrayPrototypePush, propertyNames, extraFieldNames);
    const result = ObjectCreate(null);
    if (requiredFields !== "partial") {
      result.hour = 0;
      result.minute = 0;
      result.second = 0;
      result.millisecond = 0;
      result.microsecond = 0;
      result.nanosecond = 0;
    }
    let anyPresent = false;
    Call(ArrayPrototypeSort, propertyNames, []);
    for (let index = 0; index < propertyNames.length; index++) {
      const property = propertyNames[index];
      const value = bag[property];
      if (value === void 0) {
        if (requiredFields === "time-zone" && property === "timeZone") {
          throw new TypeError2("required property 'timeZone' missing or undefined");
        }
      } else {
        anyPresent = true;
        switch (property) {
          case "eraYear":
          case "year":
          case "hour":
          case "minute":
          case "second":
          case "millisecond":
          case "microsecond":
          case "nanosecond":
            result[property] = SnapToInteger(value, "truncate", property);
            break;
          case "month":
          case "day":
            result[property] = SnapToInteger(value, "truncate", property, 1);
            break;
          case "era":
            result.era = ToString(value);
            break;
          case "timeZone":
            result.timeZone = ToTemporalTimeZoneIdentifier(value);
            break;
          case "monthCode":
            {
              const parsed = ParseMonthCode(value);
              result.monthCode = CreateMonthCode(parsed.monthNumber, parsed.isLeapMonth);
            }
            break;
          case "offset":
            {
              const offset2 = ToPrimitive(value, String2);
              RequireString(offset2);
              ParseDateTimeUTCOffset(offset2);
              result.offset = offset2;
            }
            break;
          /* c8 ignore next 2 */
          default:
            assertNotReached(`wrong property ${property}`);
        }
      }
    }
    if (requiredFields === "partial" && !anyPresent) {
      throw new TypeError2("no supported properties found");
    }
    return result;
  }
  __name(PrepareCalendarFields, "PrepareCalendarFields");
  function ToTemporalTimeRecord(bag, completeness = "complete") {
    const fields = ["hour", "microsecond", "millisecond", "minute", "nanosecond", "second"];
    let any = false;
    const result = ObjectCreate(null);
    for (let index = 0; index < fields.length; index++) {
      const field = fields[index];
      const value = bag[field];
      if (value !== void 0) {
        result[field] = SnapToInteger(value, "truncate", field);
        any = true;
      } else if (completeness === "complete") {
        result[field] = 0;
      }
    }
    if (!any) throw new TypeError2("invalid time-like");
    return result;
  }
  __name(ToTemporalTimeRecord, "ToTemporalTimeRecord");
  function ToTemporalDate(item, options = void 0) {
    if (Type(item) === "Object") {
      if (IsTemporalDate(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalDate(GetSlot(item, ISO_DATE), GetSlot(item, CALENDAR));
      }
      if (IsTemporalZonedDateTime(item)) {
        const isoDateTime = GetISODateTimeFor(GetSlot(item, TIME_ZONE), GetSlot(item, EPOCHNANOSECONDS));
        GetTemporalOverflowOption(GetOptionsObject(options));
        const isoDate3 = isoDateTime.isoDate;
        return CreateTemporalDate(isoDate3, GetSlot(item, CALENDAR));
      }
      if (IsTemporalDateTime(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalDate(GetSlot(item, ISO_DATE_TIME).isoDate, GetSlot(item, CALENDAR));
      }
      const calendar3 = GetTemporalCalendarIdentifierWithISODefault(item);
      const fields = PrepareCalendarFields(calendar3, item, "date-fields", "no-non-calendar-fields", "no-required-fields");
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      const isoDate2 = CalendarDateFromFields(calendar3, fields, overflow);
      return CreateTemporalDate(isoDate2, calendar3);
    }
    let { year, month, day, calendar: calendar2, z } = ParseTemporalDateString(RequireString(item));
    if (z) throw new RangeError2("Z designator not supported for PlainDate");
    if (!calendar2) calendar2 = "iso8601";
    calendar2 = CanonicalizeCalendar(calendar2);
    GetTemporalOverflowOption(GetOptionsObject(options));
    const isoDate = CreateISODateRecordInfallible(year, month, day);
    return CreateTemporalDate(isoDate, calendar2);
  }
  __name(ToTemporalDate, "ToTemporalDate");
  function InterpretTemporalDateTimeFields(calendar2, fields, overflow) {
    const isoDate = CalendarDateFromFields(calendar2, fields, overflow);
    const time2 = RegulateTime(
      fields.hour,
      fields.minute,
      fields.second,
      fields.millisecond,
      fields.microsecond,
      fields.nanosecond,
      overflow
    );
    return { isoDate, time: time2 };
  }
  __name(InterpretTemporalDateTimeFields, "InterpretTemporalDateTimeFields");
  function ToTemporalDateTime(item, options = void 0) {
    let isoDate, time2, calendar2;
    if (Type(item) === "Object") {
      if (IsTemporalDateTime(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalDateTime(GetSlot(item, ISO_DATE_TIME), GetSlot(item, CALENDAR));
      }
      if (IsTemporalZonedDateTime(item)) {
        const isoDateTime = GetISODateTimeFor(GetSlot(item, TIME_ZONE), GetSlot(item, EPOCHNANOSECONDS));
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalDateTime(isoDateTime, GetSlot(item, CALENDAR));
      }
      if (IsTemporalDate(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalDateTime(
          { isoDate: GetSlot(item, ISO_DATE), time: MidnightTimeRecord() },
          GetSlot(item, CALENDAR)
        );
      }
      calendar2 = GetTemporalCalendarIdentifierWithISODefault(item);
      const fields = PrepareCalendarFields(calendar2, item, "date-fields", "time-fields", "no-required-fields");
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      ({ isoDate, time: time2 } = InterpretTemporalDateTimeFields(calendar2, fields, overflow));
    } else {
      let z, year, month, day;
      ({ year, month, day, time: time2, calendar: calendar2, z } = ParseTemporalDateTimeString(RequireString(item)));
      if (z) throw new RangeError2("Z designator not supported for PlainDateTime");
      if (time2 === "start-of-day") time2 = MidnightTimeRecord();
      if (!calendar2) calendar2 = "iso8601";
      calendar2 = CanonicalizeCalendar(calendar2);
      GetTemporalOverflowOption(GetOptionsObject(options));
      isoDate = CreateISODateRecordInfallible(year, month, day);
    }
    return CreateTemporalDateTime({ isoDate, time: time2 }, calendar2);
  }
  __name(ToTemporalDateTime, "ToTemporalDateTime");
  function ToTemporalDuration(item) {
    const TemporalDuration = GetIntrinsic2("%Temporal.Duration%");
    if (IsTemporalDuration(item)) {
      return new TemporalDuration(
        GetSlot(item, YEARS),
        GetSlot(item, MONTHS),
        GetSlot(item, WEEKS),
        GetSlot(item, DAYS),
        GetSlot(item, HOURS),
        GetSlot(item, MINUTES),
        GetSlot(item, SECONDS),
        GetSlot(item, MILLISECONDS),
        GetSlot(item, MICROSECONDS),
        GetSlot(item, NANOSECONDS)
      );
    }
    if (Type(item) !== "Object") {
      return ParseTemporalDurationString(RequireString(item));
    }
    const result = {
      years: 0,
      months: 0,
      weeks: 0,
      days: 0,
      hours: 0,
      minutes: 0,
      seconds: 0,
      milliseconds: 0,
      microseconds: 0,
      nanoseconds: 0
    };
    let partial = ToTemporalPartialDurationRecord(item);
    for (let index = 0; index < DURATION_FIELDS.length; index++) {
      const property = DURATION_FIELDS[index];
      const value = partial[property];
      if (value !== void 0) {
        result[property] = value;
      }
    }
    return new TemporalDuration(
      result.years,
      result.months,
      result.weeks,
      result.days,
      result.hours,
      result.minutes,
      result.seconds,
      result.milliseconds,
      result.microseconds,
      result.nanoseconds
    );
  }
  __name(ToTemporalDuration, "ToTemporalDuration");
  function ToTemporalInstant(item) {
    const TemporalInstant = GetIntrinsic2("%Temporal.Instant%");
    if (Type(item) === "Object") {
      if (IsTemporalInstant(item) || IsTemporalZonedDateTime(item)) {
        return new TemporalInstant(GetSlot(item, EPOCHNANOSECONDS));
      }
      item = ToPrimitive(item, String2);
    }
    const { year, month, day, time: time2, offset: offset2, z } = ParseTemporalInstantString(RequireString(item));
    0;
    const { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond } = time2;
    const offsetNanoseconds = z ? 0 : ParseDateTimeUTCOffset(offset2);
    const balanced = BalanceISODateTime(
      year,
      month,
      day,
      hour2,
      minute2,
      second2,
      millisecond,
      microsecond,
      nanosecond - offsetNanoseconds
    );
    ValidateISODaysRange(balanced.isoDate);
    const epochNanoseconds = GetUTCEpochNanoseconds(balanced);
    ValidateEpochNanoseconds(epochNanoseconds);
    return new TemporalInstant(epochNanoseconds);
  }
  __name(ToTemporalInstant, "ToTemporalInstant");
  function ToTemporalMonthDay(item, options = void 0) {
    if (Type(item) === "Object") {
      if (IsTemporalMonthDay(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalMonthDay(GetSlot(item, ISO_DATE), GetSlot(item, CALENDAR));
      }
      let calendar3;
      if (HasSlot(item, CALENDAR)) {
        calendar3 = GetSlot(item, CALENDAR);
      } else {
        calendar3 = item.calendar;
        if (calendar3 === void 0) calendar3 = "iso8601";
        calendar3 = ToTemporalCalendarIdentifier(calendar3);
      }
      const fields = PrepareCalendarFields(calendar3, item, "date-fields", "no-non-calendar-fields", "no-required-fields");
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      const isoDate2 = CalendarMonthDayFromFields(calendar3, fields, overflow);
      return CreateTemporalMonthDay(isoDate2, calendar3);
    }
    let { month, day, referenceISOYear, calendar: calendar2 } = ParseTemporalMonthDayString(RequireString(item));
    if (calendar2 === void 0) calendar2 = "iso8601";
    calendar2 = CanonicalizeCalendar(calendar2);
    GetTemporalOverflowOption(GetOptionsObject(options));
    if (calendar2 === "iso8601") {
      const isoCalendarReferenceYear = 1972;
      const isoDate2 = CreateISODateRecordInfallible(isoCalendarReferenceYear, month, day);
      return CreateTemporalMonthDay(isoDate2, calendar2);
    }
    let isoDate = CreateISODateRecordInfallible(referenceISOYear, month, day);
    RejectDateRange(isoDate);
    const result = ISODateToFields(calendar2, isoDate, "month-day");
    isoDate = CalendarMonthDayFromFields(calendar2, result, "constrain");
    return CreateTemporalMonthDay(isoDate, calendar2);
  }
  __name(ToTemporalMonthDay, "ToTemporalMonthDay");
  function ToTemporalTime(item, options = void 0) {
    let time2;
    if (Type(item) === "Object") {
      if (IsTemporalTime(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalTime(GetSlot(item, TIME));
      }
      if (IsTemporalDateTime(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalTime(GetSlot(item, ISO_DATE_TIME).time);
      }
      if (IsTemporalZonedDateTime(item)) {
        const isoDateTime = GetISODateTimeFor(GetSlot(item, TIME_ZONE), GetSlot(item, EPOCHNANOSECONDS));
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalTime(isoDateTime.time);
      }
      const { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond } = ToTemporalTimeRecord(item);
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      time2 = RegulateTime(hour2, minute2, second2, millisecond, microsecond, nanosecond, overflow);
    } else {
      time2 = ParseTemporalTimeString(RequireString(item));
      GetTemporalOverflowOption(GetOptionsObject(options));
    }
    return CreateTemporalTime(time2);
  }
  __name(ToTemporalTime, "ToTemporalTime");
  function ToTimeRecordOrMidnight(item) {
    if (item === void 0) return MidnightTimeRecord();
    return GetSlot(ToTemporalTime(item), TIME);
  }
  __name(ToTimeRecordOrMidnight, "ToTimeRecordOrMidnight");
  function ToTemporalYearMonth(item, options = void 0) {
    if (Type(item) === "Object") {
      if (IsTemporalYearMonth(item)) {
        GetTemporalOverflowOption(GetOptionsObject(options));
        return CreateTemporalYearMonth(GetSlot(item, ISO_DATE), GetSlot(item, CALENDAR));
      }
      const calendar3 = GetTemporalCalendarIdentifierWithISODefault(item);
      const fields = PrepareCalendarFields(
        calendar3,
        item,
        "year-month-fields",
        "no-non-calendar-fields",
        "no-required-fields"
      );
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      const isoDate2 = CalendarYearMonthFromFields(calendar3, fields, overflow);
      return CreateTemporalYearMonth(isoDate2, calendar3);
    }
    let { year, month, referenceISODay, calendar: calendar2 } = ParseTemporalYearMonthString(RequireString(item));
    if (calendar2 === void 0) calendar2 = "iso8601";
    calendar2 = CanonicalizeCalendar(calendar2);
    GetTemporalOverflowOption(GetOptionsObject(options));
    let isoDate = CreateISODateRecordInfallible(year, month, referenceISODay);
    const result = ISODateToFields(calendar2, isoDate, "year-month");
    isoDate = CalendarYearMonthFromFields(calendar2, result, "constrain");
    return CreateTemporalYearMonth(isoDate, calendar2);
  }
  __name(ToTemporalYearMonth, "ToTemporalYearMonth");
  function InterpretISODateTimeOffset(isoDate, time2, offsetBehaviour, offsetNs, timeZone, disambiguation, offsetOpt, matchMinute) {
    if (time2 === "start-of-day") {
      0;
      0;
      return GetStartOfDay(timeZone, isoDate);
    }
    const dt = { isoDate, time: time2 };
    if (offsetBehaviour === "wall" || offsetOpt === "ignore") {
      return GetEpochNanosecondsFor(timeZone, dt, disambiguation);
    }
    if (offsetBehaviour === "exact" || offsetOpt === "use") {
      const balanced = BalanceISODateTime(
        isoDate.year,
        isoDate.month,
        isoDate.day,
        time2.hour,
        time2.minute,
        time2.second,
        time2.millisecond,
        time2.microsecond,
        time2.nanosecond - offsetNs
      );
      ValidateISODaysRange(balanced.isoDate);
      const epochNs = GetUTCEpochNanoseconds(balanced);
      ValidateEpochNanoseconds(epochNs);
      return epochNs;
    }
    ValidateISODaysRange(isoDate);
    const utcEpochNs = GetUTCEpochNanoseconds(dt);
    const possibleEpochNs = GetPossibleEpochNanoseconds(timeZone, dt);
    for (let index = 0; index < possibleEpochNs.length; index++) {
      const candidate = possibleEpochNs[index];
      const candidateOffset = Number2(utcEpochNs - candidate);
      const roundedCandidateOffset = RoundNumberToIncrement(candidateOffset, NANOSECONDS_PER_MINUTE, "halfExpand");
      if (candidateOffset === offsetNs || matchMinute && roundedCandidateOffset === offsetNs) {
        return candidate;
      }
    }
    if (offsetOpt === "reject") {
      const offsetStr = FormatUTCOffsetNanoseconds(offsetNs);
      const dtStr = ISODateTimeToString(dt, "iso8601", "auto");
      throw new RangeError2(`Offset ${offsetStr} is invalid for ${dtStr} in ${timeZone}`);
    }
    return DisambiguatePossibleEpochNanoseconds(possibleEpochNs, timeZone, dt, disambiguation);
  }
  __name(InterpretISODateTimeOffset, "InterpretISODateTimeOffset");
  function ToTemporalZonedDateTime(item, options = void 0) {
    let isoDate, time2, timeZone, offset2, calendar2;
    let matchMinute = false;
    let hasUTCDesignator = false;
    let disambiguation, offsetOpt;
    if (Type(item) === "Object") {
      if (IsTemporalZonedDateTime(item)) {
        const resolvedOptions3 = GetOptionsObject(options);
        GetTemporalDisambiguationOption(resolvedOptions3);
        GetTemporalOffsetOption(resolvedOptions3, "reject");
        GetTemporalOverflowOption(resolvedOptions3);
        return CreateTemporalZonedDateTime(
          GetSlot(item, EPOCHNANOSECONDS),
          GetSlot(item, TIME_ZONE),
          GetSlot(item, CALENDAR)
        );
      }
      calendar2 = GetTemporalCalendarIdentifierWithISODefault(item);
      const fields = PrepareCalendarFields(
        calendar2,
        item,
        "date-fields",
        "time-fields-with-time-zone-and-offset",
        "time-zone"
      );
      ({ offset: offset2, timeZone } = fields);
      const resolvedOptions2 = GetOptionsObject(options);
      disambiguation = GetTemporalDisambiguationOption(resolvedOptions2);
      offsetOpt = GetTemporalOffsetOption(resolvedOptions2, "reject");
      const overflow = GetTemporalOverflowOption(resolvedOptions2);
      ({ isoDate, time: time2 } = InterpretTemporalDateTimeFields(calendar2, fields, overflow));
    } else {
      let tzAnnotation, z, year, month, day;
      ({ year, month, day, time: time2, tzAnnotation, offset: offset2, z, calendar: calendar2 } = ParseTemporalZonedDateTimeString(
        RequireString(item)
      ));
      timeZone = ToTemporalTimeZoneIdentifier(tzAnnotation);
      if (z) hasUTCDesignator = true;
      if (!calendar2) calendar2 = "iso8601";
      calendar2 = CanonicalizeCalendar(calendar2);
      matchMinute = true;
      if (offset2) {
        const offsetParseResult = Call(RegExpPrototypeExec, OFFSET_WITH_PARTS, [offset2]);
        0;
        const offsetSecondsPart = offsetParseResult.groups.offsetSecond;
        if (offsetSecondsPart) matchMinute = false;
      }
      const resolvedOptions2 = GetOptionsObject(options);
      disambiguation = GetTemporalDisambiguationOption(resolvedOptions2);
      offsetOpt = GetTemporalOffsetOption(resolvedOptions2, "reject");
      GetTemporalOverflowOption(resolvedOptions2);
      isoDate = CreateISODateRecordInfallible(year, month, day);
    }
    let offsetBehaviour = "option";
    if (hasUTCDesignator) {
      offsetBehaviour = "exact";
    } else if (!offset2) {
      offsetBehaviour = "wall";
    }
    let offsetNs = 0;
    if (offsetBehaviour === "option") offsetNs = ParseDateTimeUTCOffset(offset2);
    const epochNanoseconds = InterpretISODateTimeOffset(
      isoDate,
      time2,
      offsetBehaviour,
      offsetNs,
      timeZone,
      disambiguation,
      offsetOpt,
      matchMinute
    );
    return CreateTemporalZonedDateTime(epochNanoseconds, timeZone, calendar2);
  }
  __name(ToTemporalZonedDateTime, "ToTemporalZonedDateTime");
  function CreateTemporalDateSlots(result, isoDate, calendar2) {
    RejectDateRange(isoDate);
    CreateSlots(result);
    SetSlot(result, ISO_DATE, isoDate);
    SetSlot(result, CALENDAR, calendar2);
    SetSlot(result, DATE_BRAND, true);
    if (typeof __debug__ !== "undefined" && __debug__) {
      const repr = TemporalDateToString(result, "auto");
      ObjectDefineProperty(result, "_repr_", {
        value: `Temporal.PlainDate <${repr}>`,
        writable: false,
        enumerable: false,
        configurable: false
      });
    }
  }
  __name(CreateTemporalDateSlots, "CreateTemporalDateSlots");
  function CreateTemporalDate(isoDate, calendar2 = "iso8601") {
    const TemporalPlainDate = GetIntrinsic2("%Temporal.PlainDate%");
    const result = ObjectCreate(TemporalPlainDate.prototype);
    CreateTemporalDateSlots(result, isoDate, calendar2);
    return result;
  }
  __name(CreateTemporalDate, "CreateTemporalDate");
  function CreateTemporalDateTimeSlots(result, isoDateTime, calendar2) {
    RejectDateTimeRange(isoDateTime);
    CreateSlots(result);
    SetSlot(result, ISO_DATE_TIME, isoDateTime);
    SetSlot(result, CALENDAR, calendar2);
    if (typeof __debug__ !== "undefined" && __debug__) {
      let repr = ISODateTimeToString(isoDateTime, calendar2, "auto");
      ObjectDefineProperty(result, "_repr_", {
        value: `Temporal.PlainDateTime <${repr}>`,
        writable: false,
        enumerable: false,
        configurable: false
      });
    }
  }
  __name(CreateTemporalDateTimeSlots, "CreateTemporalDateTimeSlots");
  function CreateTemporalDateTime(isoDateTime, calendar2 = "iso8601") {
    const TemporalPlainDateTime = GetIntrinsic2("%Temporal.PlainDateTime%");
    const result = ObjectCreate(TemporalPlainDateTime.prototype);
    CreateTemporalDateTimeSlots(result, isoDateTime, calendar2);
    return result;
  }
  __name(CreateTemporalDateTime, "CreateTemporalDateTime");
  function CreateTemporalMonthDaySlots(result, isoDate, calendar2) {
    RejectDateRange(isoDate);
    CreateSlots(result);
    SetSlot(result, ISO_DATE, isoDate);
    SetSlot(result, CALENDAR, calendar2);
    SetSlot(result, MONTH_DAY_BRAND, true);
    if (typeof __debug__ !== "undefined" && __debug__) {
      const repr = TemporalMonthDayToString(result, "auto");
      ObjectDefineProperty(result, "_repr_", {
        value: `Temporal.PlainMonthDay <${repr}>`,
        writable: false,
        enumerable: false,
        configurable: false
      });
    }
  }
  __name(CreateTemporalMonthDaySlots, "CreateTemporalMonthDaySlots");
  function CreateTemporalMonthDay(isoDate, calendar2) {
    const TemporalPlainMonthDay = GetIntrinsic2("%Temporal.PlainMonthDay%");
    const result = ObjectCreate(TemporalPlainMonthDay.prototype);
    CreateTemporalMonthDaySlots(result, isoDate, calendar2);
    return result;
  }
  __name(CreateTemporalMonthDay, "CreateTemporalMonthDay");
  function CreateTemporalTimeSlots(result, time2) {
    CreateSlots(result);
    SetSlot(result, TIME, time2);
    if (typeof __debug__ !== "undefined" && __debug__) {
      ObjectDefineProperty(result, "_repr_", {
        value: `Temporal.PlainTime <${TimeRecordToString(time2, "auto")}>`,
        writable: false,
        enumerable: false,
        configurable: false
      });
    }
  }
  __name(CreateTemporalTimeSlots, "CreateTemporalTimeSlots");
  function CreateTemporalTime(time2) {
    const TemporalPlainTime = GetIntrinsic2("%Temporal.PlainTime%");
    const result = ObjectCreate(TemporalPlainTime.prototype);
    CreateTemporalTimeSlots(result, time2);
    return result;
  }
  __name(CreateTemporalTime, "CreateTemporalTime");
  function CreateTemporalYearMonthSlots(result, isoDate, calendar2) {
    RejectYearMonthRange(isoDate);
    CreateSlots(result);
    SetSlot(result, ISO_DATE, isoDate);
    SetSlot(result, CALENDAR, calendar2);
    SetSlot(result, YEAR_MONTH_BRAND, true);
    if (typeof __debug__ !== "undefined" && __debug__) {
      const repr = TemporalYearMonthToString(result, "auto");
      ObjectDefineProperty(result, "_repr_", {
        value: `Temporal.PlainYearMonth <${repr}>`,
        writable: false,
        enumerable: false,
        configurable: false
      });
    }
  }
  __name(CreateTemporalYearMonthSlots, "CreateTemporalYearMonthSlots");
  function CreateTemporalYearMonth(isoDate, calendar2) {
    const TemporalPlainYearMonth = GetIntrinsic2("%Temporal.PlainYearMonth%");
    const result = ObjectCreate(TemporalPlainYearMonth.prototype);
    CreateTemporalYearMonthSlots(result, isoDate, calendar2);
    return result;
  }
  __name(CreateTemporalYearMonth, "CreateTemporalYearMonth");
  function CreateTemporalZonedDateTimeSlots(result, epochNanoseconds, timeZone, calendar2) {
    ValidateEpochNanoseconds(epochNanoseconds);
    CreateSlots(result);
    SetSlot(result, EPOCHNANOSECONDS, epochNanoseconds);
    SetSlot(result, TIME_ZONE, timeZone);
    SetSlot(result, CALENDAR, calendar2);
    if (typeof __debug__ !== "undefined" && __debug__) {
      const repr = TemporalZonedDateTimeToString(result, "auto");
      ObjectDefineProperty(result, "_repr_", {
        value: `Temporal.ZonedDateTime <${repr}>`,
        writable: false,
        enumerable: false,
        configurable: false
      });
    }
  }
  __name(CreateTemporalZonedDateTimeSlots, "CreateTemporalZonedDateTimeSlots");
  function CreateTemporalZonedDateTime(epochNanoseconds, timeZone, calendar2 = "iso8601") {
    const TemporalZonedDateTime = GetIntrinsic2("%Temporal.ZonedDateTime%");
    const result = ObjectCreate(TemporalZonedDateTime.prototype);
    CreateTemporalZonedDateTimeSlots(result, epochNanoseconds, timeZone, calendar2);
    return result;
  }
  __name(CreateTemporalZonedDateTime, "CreateTemporalZonedDateTime");
  function CalendarFieldKeysPresent(fields) {
    return Call(ArrayPrototypeFilter, CALENDAR_FIELD_KEYS, [(key) => fields[key] !== void 0]);
  }
  __name(CalendarFieldKeysPresent, "CalendarFieldKeysPresent");
  function CalendarMergeFields(calendar2, fields, additionalFields) {
    const additionalKeys = CalendarFieldKeysPresent(additionalFields);
    const overriddenKeys = calendarImplForID(calendar2).fieldKeysToIgnore(additionalKeys);
    const merged = ObjectCreate(null);
    const fieldsKeys = CalendarFieldKeysPresent(fields);
    for (let ix = 0; ix < CALENDAR_FIELD_KEYS.length; ix++) {
      let propValue = void 0;
      const key = CALENDAR_FIELD_KEYS[ix];
      if (Call(ArrayPrototypeIncludes, fieldsKeys, [key]) && !Call(ArrayPrototypeIncludes, overriddenKeys, [key])) {
        propValue = fields[key];
      }
      if (Call(ArrayPrototypeIncludes, additionalKeys, [key])) {
        propValue = additionalFields[key];
      }
      if (propValue !== void 0) merged[key] = propValue;
    }
    return merged;
  }
  __name(CalendarMergeFields, "CalendarMergeFields");
  function CalendarDateAdd(calendar2, isoDate, dateDuration, overflow) {
    const result = calendarImplForID(calendar2).dateAdd(isoDate, dateDuration, overflow);
    RejectDateRange(result);
    return result;
  }
  __name(CalendarDateAdd, "CalendarDateAdd");
  function CalendarDateUntil(calendar2, isoDate, isoOtherDate, largestUnit) {
    if (CompareISODate(isoDate, isoOtherDate) === 0) {
      return { years: 0, months: 0, weeks: 0, days: 0 };
    }
    return calendarImplForID(calendar2).dateUntil(isoDate, isoOtherDate, largestUnit);
  }
  __name(CalendarDateUntil, "CalendarDateUntil");
  function ToTemporalCalendarIdentifier(calendarLike) {
    if (Type(calendarLike) === "Object") {
      if (HasSlot(calendarLike, CALENDAR)) return GetSlot(calendarLike, CALENDAR);
    }
    const identifier = RequireString(calendarLike);
    try {
      return CanonicalizeCalendar(identifier);
    } catch {
    }
    let calendar2;
    try {
      ({ calendar: calendar2 } = ParseISODateTime(identifier));
    } catch {
      try {
        ({ calendar: calendar2 } = ParseTemporalTimeString(identifier));
      } catch {
        try {
          ({ calendar: calendar2 } = ParseTemporalYearMonthString(identifier));
        } catch {
          ({ calendar: calendar2 } = ParseTemporalMonthDayString(identifier));
        }
      }
    }
    if (!calendar2) calendar2 = "iso8601";
    return CanonicalizeCalendar(calendar2);
  }
  __name(ToTemporalCalendarIdentifier, "ToTemporalCalendarIdentifier");
  function GetTemporalCalendarIdentifierWithISODefault(item) {
    if (HasSlot(item, CALENDAR)) return GetSlot(item, CALENDAR);
    const { calendar: calendar2 } = item;
    if (calendar2 === void 0) return "iso8601";
    return ToTemporalCalendarIdentifier(calendar2);
  }
  __name(GetTemporalCalendarIdentifierWithISODefault, "GetTemporalCalendarIdentifierWithISODefault");
  function CalendarEquals(one, two) {
    return CanonicalizeCalendar(one) === CanonicalizeCalendar(two);
  }
  __name(CalendarEquals, "CalendarEquals");
  function CalendarDateFromFields(calendar2, fields, overflow) {
    const calendarImpl2 = calendarImplForID(calendar2);
    calendarImpl2.resolveFields(fields, "date");
    const result = calendarImpl2.dateToISO(fields, overflow);
    RejectDateRange(result);
    return result;
  }
  __name(CalendarDateFromFields, "CalendarDateFromFields");
  function CalendarYearMonthFromFields(calendar2, fields, overflow) {
    const calendarImpl2 = calendarImplForID(calendar2);
    calendarImpl2.resolveFields(fields, "year-month");
    fields.day = 1;
    const result = calendarImpl2.dateToISO(fields, overflow);
    RejectYearMonthRange(result);
    return result;
  }
  __name(CalendarYearMonthFromFields, "CalendarYearMonthFromFields");
  function CalendarMonthDayFromFields(calendar2, fields, overflow) {
    const calendarImpl2 = calendarImplForID(calendar2);
    calendarImpl2.resolveFields(fields, "month-day");
    const result = calendarImpl2.monthDayToISOReferenceDate(fields, overflow);
    RejectDateRange(result);
    return result;
  }
  __name(CalendarMonthDayFromFields, "CalendarMonthDayFromFields");
  function ToTemporalTimeZoneIdentifier(temporalTimeZoneLike) {
    if (Type(temporalTimeZoneLike) === "Object") {
      if (IsTemporalZonedDateTime(temporalTimeZoneLike)) return GetSlot(temporalTimeZoneLike, TIME_ZONE);
    }
    const timeZoneString = RequireString(temporalTimeZoneLike);
    if (timeZoneString === "UTC") return "UTC";
    const { tzName, offsetMinutes } = ParseTemporalTimeZoneString(timeZoneString);
    if (offsetMinutes !== void 0) {
      return FormatOffsetTimeZoneIdentifier(offsetMinutes);
    }
    const record = GetAvailableNamedTimeZoneIdentifier(tzName);
    if (!record) throw new RangeError2(`Unrecognized time zone ${tzName}`);
    return record.identifier;
  }
  __name(ToTemporalTimeZoneIdentifier, "ToTemporalTimeZoneIdentifier");
  function TimeZoneEquals(one, two) {
    if (one === two) return true;
    if (!IsOffsetTimeZoneIdentifier(one) && !IsOffsetTimeZoneIdentifier(two)) {
      const idRecord1 = GetAvailableNamedTimeZoneIdentifier(one);
      const idRecord2 = GetAvailableNamedTimeZoneIdentifier(two);
      0;
      0;
      return idRecord1.primaryIdentifier === idRecord2.primaryIdentifier;
    }
    0;
    return false;
  }
  __name(TimeZoneEquals, "TimeZoneEquals");
  function GetOffsetNanosecondsFor(timeZone, epochNs) {
    const offsetMinutes = ParseTimeZoneIdentifier(timeZone).offsetMinutes;
    if (offsetMinutes !== void 0) return offsetMinutes * NANOSECONDS_PER_MINUTE;
    return GetNamedTimeZoneOffsetNanoseconds(timeZone, epochNs);
  }
  __name(GetOffsetNanosecondsFor, "GetOffsetNanosecondsFor");
  function FormatUTCOffsetNanoseconds(offsetNs) {
    const sign2 = offsetNs < 0 ? "-" : "+";
    const absoluteNs = MathAbs(offsetNs);
    const hour2 = MathFloor(absoluteNs / NANOSECONDS_PER_HOUR);
    const minute2 = MathFloor(absoluteNs / NANOSECONDS_PER_MINUTE) % 60;
    const second2 = MathFloor(absoluteNs / NANOSECONDS_PER_SECOND) % 60;
    const subSecondNs = absoluteNs % NANOSECONDS_PER_SECOND;
    const precision = second2 === 0 && subSecondNs === 0 ? "minute" : "auto";
    const timeString = FormatTimeString(hour2, minute2, second2, subSecondNs, precision);
    return `${sign2}${timeString}`;
  }
  __name(FormatUTCOffsetNanoseconds, "FormatUTCOffsetNanoseconds");
  function ISODateTimeFromParts(p) {
    return {
      isoDate: { year: p[0], month: p[1], day: p[2] },
      time: { hour: p[3], minute: p[4], second: p[5], millisecond: p[6], microsecond: p[7], nanosecond: p[8], deltaDays: 0 }
    };
  }
  __name(ISODateTimeFromParts, "ISODateTimeFromParts");
  function GetISODateTimeFor(timeZone, epochNs) {
    const offsetNs = GetOffsetNanosecondsFor(timeZone, epochNs);
    return ISODateTimeFromParts(isoParts(epochNs, offsetNs));
  }
  __name(GetISODateTimeFor, "GetISODateTimeFor");
  function GetEpochNanosecondsFor(timeZone, isoDateTime, disambiguation) {
    const possibleEpochNs = GetPossibleEpochNanoseconds(timeZone, isoDateTime);
    return DisambiguatePossibleEpochNanoseconds(possibleEpochNs, timeZone, isoDateTime, disambiguation);
  }
  __name(GetEpochNanosecondsFor, "GetEpochNanosecondsFor");
  function DisambiguatePossibleEpochNanoseconds(possibleEpochNs, timeZone, isoDateTime, disambiguation) {
    const numInstants = possibleEpochNs.length;
    if (numInstants === 1) return possibleEpochNs[0];
    if (numInstants) {
      switch (disambiguation) {
        case "compatible":
        // fall through because 'compatible' means 'earlier' for "fall back" transitions
        case "earlier":
          return possibleEpochNs[0];
        case "later":
          return possibleEpochNs[numInstants - 1];
        case "reject": {
          throw new RangeError2("multiple instants found");
        }
      }
    }
    if (disambiguation === "reject") throw new RangeError2("multiple instants found");
    const utcns = GetUTCEpochNanoseconds(isoDateTime);
    const dayBefore = utcns - DAY_NS;
    ValidateEpochNanoseconds(dayBefore);
    const offsetBefore = GetOffsetNanosecondsFor(timeZone, dayBefore);
    const dayAfter = utcns + DAY_NS;
    ValidateEpochNanoseconds(dayAfter);
    const offsetAfter = GetOffsetNanosecondsFor(timeZone, dayAfter);
    const nanoseconds = offsetAfter - offsetBefore;
    0;
    switch (disambiguation) {
      case "earlier": {
        const timeDuration = TimeDuration.fromComponents(0, 0, 0, 0, 0, -nanoseconds);
        const earlierTime = AddTime(isoDateTime.time, timeDuration);
        const earlierDate = AddDaysToISODate(isoDateTime.isoDate, earlierTime.deltaDays);
        const earlier = { isoDate: earlierDate, time: earlierTime };
        return GetPossibleEpochNanoseconds(timeZone, earlier)[0];
      }
      case "compatible":
      // fall through because 'compatible' means 'later' for "spring forward" transitions
      case "later": {
        const timeDuration = TimeDuration.fromComponents(0, 0, 0, 0, 0, nanoseconds);
        const laterTime = AddTime(isoDateTime.time, timeDuration);
        const laterDate = AddDaysToISODate(isoDateTime.isoDate, laterTime.deltaDays);
        const later = { isoDate: laterDate, time: laterTime };
        const possible = GetPossibleEpochNanoseconds(timeZone, later);
        return possible[possible.length - 1];
      }
      case "reject":
        assertNotReached("reject handled earlier");
    }
    assertNotReached(`invalid disambiguation value ${disambiguation}`);
  }
  __name(DisambiguatePossibleEpochNanoseconds, "DisambiguatePossibleEpochNanoseconds");
  function GetPossibleEpochNanoseconds(timeZone, isoDateTime) {
    if (timeZone === "UTC") {
      ValidateISODaysRange(isoDateTime.isoDate);
      const epochNs = GetUTCEpochNanoseconds(isoDateTime);
      ValidateEpochNanoseconds(epochNs);
      return [epochNs];
    }
    const offsetMinutes = ParseTimeZoneIdentifier(timeZone).offsetMinutes;
    if (offsetMinutes !== void 0) {
      const balanced = BalanceISODateTime(
        isoDateTime.isoDate.year,
        isoDateTime.isoDate.month,
        isoDateTime.isoDate.day,
        isoDateTime.time.hour,
        isoDateTime.time.minute - offsetMinutes,
        isoDateTime.time.second,
        isoDateTime.time.millisecond,
        isoDateTime.time.microsecond,
        isoDateTime.time.nanosecond
      );
      ValidateISODaysRange(balanced.isoDate);
      const epochNs = GetUTCEpochNanoseconds(balanced);
      ValidateEpochNanoseconds(epochNs);
      return [epochNs];
    }
    return GetNamedTimeZoneEpochNanoseconds(timeZone, isoDateTime);
  }
  __name(GetPossibleEpochNanoseconds, "GetPossibleEpochNanoseconds");
  function GetStartOfDay(timeZone, isoDate) {
    const isoDateTime = { isoDate, time: MidnightTimeRecord() };
    const possibleEpochNs = GetPossibleEpochNanoseconds(timeZone, isoDateTime);
    if (possibleEpochNs.length) return possibleEpochNs[0];
    0;
    const utcns = GetUTCEpochNanoseconds(isoDateTime);
    const dayBefore = utcns - DAY_NS;
    ValidateEpochNanoseconds(dayBefore);
    return GetNamedTimeZoneNextTransition(timeZone, dayBefore);
  }
  __name(GetStartOfDay, "GetStartOfDay");
  function ToZeroPaddedDecimalString(n, minLength) {
    if (minLength === 2 && n >= 0 && n < 100) return n < 10 ? "0" + n : "" + n;
    const s = String2(n);
    return Call(StringPrototypePadStart, s, [minLength, "0"]);
  }
  __name(ToZeroPaddedDecimalString, "ToZeroPaddedDecimalString");
  function ISOYearString(year) {
    let yearString;
    if (year < 0 || year > 9999) {
      const sign2 = year < 0 ? "-" : "+";
      const yearNumber = MathAbs(year);
      yearString = sign2 + ToZeroPaddedDecimalString(yearNumber, 6);
    } else {
      yearString = ToZeroPaddedDecimalString(year, 4);
    }
    return yearString;
  }
  __name(ISOYearString, "ISOYearString");
  function ISODateTimePartString(part) {
    return ToZeroPaddedDecimalString(part, 2);
  }
  __name(ISODateTimePartString, "ISODateTimePartString");
  function FormatFractionalSeconds(subSecondNanoseconds, precision) {
    let fraction2;
    if (precision === "auto") {
      if (subSecondNanoseconds === 0) return "";
      const fractionFullPrecision = ToZeroPaddedDecimalString(subSecondNanoseconds, 9);
      fraction2 = Call(StringPrototypeReplace, fractionFullPrecision, [/0+$/, ""]);
    } else {
      if (precision === 0) return "";
      const fractionFullPrecision = ToZeroPaddedDecimalString(subSecondNanoseconds, 9);
      fraction2 = Call(StringPrototypeSlice, fractionFullPrecision, [0, precision]);
    }
    return `.${fraction2}`;
  }
  __name(FormatFractionalSeconds, "FormatFractionalSeconds");
  function FormatTimeString(hour2, minute2, second2, subSecondNanoseconds, precision) {
    return format(void 0, void 0, void 0, hour2, minute2, second2, subSecondNanoseconds, precision);
  }
  __name(FormatTimeString, "FormatTimeString");
  function TemporalInstantToString(instant2, timeZone, precision) {
    let outputTimeZone = timeZone;
    if (outputTimeZone === void 0) outputTimeZone = "UTC";
    const epochNs = GetSlot(instant2, EPOCHNANOSECONDS);
    const iso = GetISODateTimeFor(outputTimeZone, epochNs);
    const dateTimeString = ISODateTimeToString(iso, "iso8601", precision, "never");
    let timeZoneString = "Z";
    if (timeZone !== void 0) {
      const offsetNs = GetOffsetNanosecondsFor(outputTimeZone, epochNs);
      timeZoneString = FormatDateTimeUTCOffsetRounded(offsetNs);
    }
    return `${dateTimeString}${timeZoneString}`;
  }
  __name(TemporalInstantToString, "TemporalInstantToString");
  function formatAsDecimalNumber(num) {
    if (num <= NumberMaxSafeInteger) return Call(NumberPrototypeToString, num, [10]);
    return "" + bigInt(num);
  }
  __name(formatAsDecimalNumber, "formatAsDecimalNumber");
  function TemporalDurationToString(duration2, precision) {
    const years = GetSlot(duration2, YEARS);
    const months = GetSlot(duration2, MONTHS);
    const weeks = GetSlot(duration2, WEEKS);
    const days = GetSlot(duration2, DAYS);
    const hours = GetSlot(duration2, HOURS);
    const minutes = GetSlot(duration2, MINUTES);
    const sign2 = DurationSign(duration2);
    let datePart = "";
    if (years !== 0) datePart += `${formatAsDecimalNumber(MathAbs(years))}Y`;
    if (months !== 0) datePart += `${formatAsDecimalNumber(MathAbs(months))}M`;
    if (weeks !== 0) datePart += `${formatAsDecimalNumber(MathAbs(weeks))}W`;
    if (days !== 0) datePart += `${formatAsDecimalNumber(MathAbs(days))}D`;
    let timePart = "";
    if (hours !== 0) timePart += `${formatAsDecimalNumber(MathAbs(hours))}H`;
    if (minutes !== 0) timePart += `${formatAsDecimalNumber(MathAbs(minutes))}M`;
    const secondsDuration = TimeDuration.fromComponents(
      0,
      0,
      GetSlot(duration2, SECONDS),
      GetSlot(duration2, MILLISECONDS),
      GetSlot(duration2, MICROSECONDS),
      GetSlot(duration2, NANOSECONDS)
    );
    if (!secondsDuration.isZero() || Call(
      ArrayPrototypeIncludes,
      ["second", "millisecond", "microsecond", "nanosecond"],
      [DefaultTemporalLargestUnit(duration2)]
    ) || precision !== "auto") {
      const secondsPart = formatAsDecimalNumber(MathAbs(secondsDuration.sec));
      const subSecondsPart = FormatFractionalSeconds(MathAbs(secondsDuration.subsec), precision);
      timePart += `${secondsPart}${subSecondsPart}S`;
    }
    let result = `${sign2 < 0 ? "-" : ""}P${datePart}`;
    if (timePart) result = `${result}T${timePart}`;
    return result;
  }
  __name(TemporalDurationToString, "TemporalDurationToString");
  function ISODateToString({ year, month, day }) {
    return format(year, month, day);
  }
  __name(ISODateToString, "ISODateToString");
  function TemporalDateToString(date, showCalendar = "auto") {
    const dateString = ISODateToString(GetSlot(date, ISO_DATE));
    const calendar2 = FormatCalendarAnnotation(GetSlot(date, CALENDAR), showCalendar);
    return dateString + calendar2;
  }
  __name(TemporalDateToString, "TemporalDateToString");
  function TimeRecordToString({ hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond }, precision) {
    const subSecondNanoseconds = millisecond * 1e6 + microsecond * 1e3 + nanosecond;
    return FormatTimeString(hour2, minute2, second2, subSecondNanoseconds, precision);
  }
  __name(TimeRecordToString, "TimeRecordToString");
  function ISODateTimeToString(isoDateTime, calendar2, precision, showCalendar = "auto") {
    const {
      isoDate: { year, month, day },
      time: { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond }
    } = isoDateTime;
    const subSecondNanoseconds = millisecond * 1e6 + microsecond * 1e3 + nanosecond;
    const text = format(year, month, day, hour2, minute2, second2, subSecondNanoseconds, precision);
    return text + FormatCalendarAnnotation(calendar2, showCalendar);
  }
  __name(ISODateTimeToString, "ISODateTimeToString");
  function TemporalMonthDayToString(monthDay, showCalendar = "auto") {
    const { year, month, day } = GetSlot(monthDay, ISO_DATE);
    const monthString = ISODateTimePartString(month);
    const dayString = ISODateTimePartString(day);
    let resultString = `${monthString}-${dayString}`;
    const calendar2 = GetSlot(monthDay, CALENDAR);
    if (showCalendar === "always" || showCalendar === "critical" || calendar2 !== "iso8601") {
      const yearString = ISOYearString(year);
      resultString = `${yearString}-${resultString}`;
    }
    const calendarString = FormatCalendarAnnotation(calendar2, showCalendar);
    if (calendarString) resultString += calendarString;
    return resultString;
  }
  __name(TemporalMonthDayToString, "TemporalMonthDayToString");
  function TemporalYearMonthToString(yearMonth, showCalendar = "auto") {
    const { year, month, day } = GetSlot(yearMonth, ISO_DATE);
    const yearString = ISOYearString(year);
    const monthString = ISODateTimePartString(month);
    let resultString = `${yearString}-${monthString}`;
    const calendar2 = GetSlot(yearMonth, CALENDAR);
    if (showCalendar === "always" || showCalendar === "critical" || calendar2 !== "iso8601") {
      const dayString = ISODateTimePartString(day);
      resultString += `-${dayString}`;
    }
    const calendarString = FormatCalendarAnnotation(calendar2, showCalendar);
    if (calendarString) resultString += calendarString;
    return resultString;
  }
  __name(TemporalYearMonthToString, "TemporalYearMonthToString");
  function TemporalZonedDateTimeToString(zdt, precision, showCalendar = "auto", showTimeZone = "auto", showOffset = "auto", options = void 0) {
    let epochNs = GetSlot(zdt, EPOCHNANOSECONDS);
    if (options) {
      const { unit, increment, roundingMode } = options;
      epochNs = RoundTemporalInstant(epochNs, increment, unit, roundingMode);
    }
    const tz = GetSlot(zdt, TIME_ZONE);
    const offsetNs = GetOffsetNanosecondsFor(tz, epochNs);
    const iso = GetISODateTimeFor(tz, epochNs);
    let dateTimeString = ISODateTimeToString(iso, "iso8601", precision, "never");
    if (showOffset !== "never") {
      dateTimeString += FormatDateTimeUTCOffsetRounded(offsetNs);
    }
    if (showTimeZone !== "never") {
      const flag = showTimeZone === "critical" ? "!" : "";
      dateTimeString += `[${flag}${tz}]`;
    }
    dateTimeString += FormatCalendarAnnotation(GetSlot(zdt, CALENDAR), showCalendar);
    return dateTimeString;
  }
  __name(TemporalZonedDateTimeToString, "TemporalZonedDateTimeToString");
  function IsOffsetTimeZoneIdentifier(string) {
    return Call(RegExpPrototypeTest, OFFSET_IDENTIFIER, [string]);
  }
  __name(IsOffsetTimeZoneIdentifier, "IsOffsetTimeZoneIdentifier");
  function ParseDateTimeUTCOffset(string) {
    const match = Call(RegExpPrototypeExec, OFFSET_WITH_PARTS, [string]);
    if (!match) {
      throw new RangeError2(`invalid time zone offset: ${string}; must match \xB1HH:MM[:SS.SSSSSSSSS]`);
    }
    const sign2 = match.groups.offsetSign === "-" ? -1 : 1;
    const hours = +match.groups.offsetHour;
    const minutes = +(match.groups.offsetMinute || 0);
    const seconds = +(match.groups.offsetSecond || 0);
    const nanoseconds = +Call(StringPrototypeSlice, (match.groups.offsetSubseconds || 0) + "000000000", [0, 9]);
    const offsetNanoseconds = sign2 * (((hours * 60 + minutes) * 60 + seconds) * NANOSECONDS_PER_SECOND + nanoseconds);
    return offsetNanoseconds;
  }
  __name(ParseDateTimeUTCOffset, "ParseDateTimeUTCOffset");
  var isTZIDSep = ObjectAssign(ObjectCreate(null), { "/": true, "-": true, _: true });
  function GetAvailableNamedTimeZoneIdentifier(identifier) {
    const entry = lookupZone(identifier);
    if (entry === void 0) return void 0;
    return { identifier: entry.identifier, primaryIdentifier: entry.primaryIdentifier };
  }
  __name(GetAvailableNamedTimeZoneIdentifier, "GetAvailableNamedTimeZoneIdentifier");
  function floorSeconds(epochNanoseconds) {
    const ns = bigInt(epochNanoseconds);
    const quotient = Number2(ns / 1000000000n);
    return ns % 1000000000n < 0n ? quotient - 1 : quotient;
  }
  __name(floorSeconds, "floorSeconds");
  function ceilSeconds(epochNanoseconds) {
    const ns = bigInt(epochNanoseconds);
    const quotient = Number2(ns / 1000000000n);
    return ns % 1000000000n > 0n ? quotient + 1 : quotient;
  }
  __name(ceilSeconds, "ceilSeconds");
  function GetNamedTimeZoneOffsetNanoseconds(id, epochNanoseconds) {
    if (id === "UTC") return 0;
    return offsetSeconds(id, floorSeconds(epochNanoseconds)) * 1e9;
  }
  __name(GetNamedTimeZoneOffsetNanoseconds, "GetNamedTimeZoneOffsetNanoseconds");
  function FormatOffsetTimeZoneIdentifier(offsetMinutes) {
    const sign2 = offsetMinutes < 0 ? "-" : "+";
    const absoluteMinutes = MathAbs(offsetMinutes);
    const hour2 = MathFloor(absoluteMinutes / 60);
    const minute2 = absoluteMinutes % 60;
    const timeString = FormatTimeString(hour2, minute2, 0, 0, "minute");
    return `${sign2}${timeString}`;
  }
  __name(FormatOffsetTimeZoneIdentifier, "FormatOffsetTimeZoneIdentifier");
  function FormatDateTimeUTCOffsetRounded(offsetNanoseconds) {
    offsetNanoseconds = RoundNumberToIncrement(offsetNanoseconds, NANOSECONDS_PER_MINUTE, "halfExpand");
    return FormatOffsetTimeZoneIdentifier(offsetNanoseconds / NANOSECONDS_PER_MINUTE);
  }
  __name(FormatDateTimeUTCOffsetRounded, "FormatDateTimeUTCOffsetRounded");
  function GetUTCEpochNanoseconds(isoDateTime) {
    const {
      isoDate: { year, month, day },
      time: { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond }
    } = isoDateTime;
    const epochDays = ISODateToEpochDays(year, month, day);
    const nanosecondOfDay = hour2 * 36e11 + minute2 * 6e10 + second2 * 1e9 + millisecond * 1e6 + microsecond * 1e3 + nanosecond;
    return BigInt2(epochDays) * DAY_NS + BigInt2(nanosecondOfDay);
  }
  __name(GetUTCEpochNanoseconds, "GetUTCEpochNanoseconds");
  function GetISOPartsFromEpoch(epochNanoseconds) {
    const p = isoParts(bigInt(epochNanoseconds), 0);
    return {
      epochMilliseconds: p[9],
      isoDate: { year: p[0], month: p[1], day: p[2] },
      time: { hour: p[3], minute: p[4], second: p[5], millisecond: p[6], microsecond: p[7], nanosecond: p[8] }
    };
  }
  __name(GetISOPartsFromEpoch, "GetISOPartsFromEpoch");
  function GetNamedTimeZoneDateTimeParts(id, epochNanoseconds) {
    const offsetNs = GetNamedTimeZoneOffsetNanoseconds(id, epochNanoseconds);
    return ISODateTimeFromParts(isoParts(bigInt(epochNanoseconds), offsetNs));
  }
  __name(GetNamedTimeZoneDateTimeParts, "GetNamedTimeZoneDateTimeParts");
  function GetNamedTimeZoneNextTransition(id, epochNanoseconds) {
    if (id === "UTC") return null;
    const seconds = nextTransitionSeconds(id, floorSeconds(epochNanoseconds));
    if (seconds === null) return null;
    const result = BigInt2(seconds) * 1000000000n;
    return result > NS_MAX ? null : result;
  }
  __name(GetNamedTimeZoneNextTransition, "GetNamedTimeZoneNextTransition");
  function GetNamedTimeZonePreviousTransition(id, epochNanoseconds) {
    if (id === "UTC") return null;
    const seconds = previousTransitionSeconds(id, ceilSeconds(epochNanoseconds));
    if (seconds === null) return null;
    const result = BigInt2(seconds) * 1000000000n;
    return result < NS_MIN ? null : result;
  }
  __name(GetNamedTimeZonePreviousTransition, "GetNamedTimeZonePreviousTransition");
  function GetNamedTimeZoneEpochNanoseconds(id, isoDateTime) {
    let ns = GetUTCEpochNanoseconds(isoDateTime);
    let nsEarlier = ns - DAY_NS;
    if (nsEarlier < NS_MIN) nsEarlier = NS_MIN;
    let nsLater = ns + DAY_NS;
    if (nsLater > NS_MAX) nsLater = NS_MAX;
    const earlierOffsetNs = GetNamedTimeZoneOffsetNanoseconds(id, nsEarlier);
    const laterOffsetNs = GetNamedTimeZoneOffsetNanoseconds(id, nsLater);
    const found = earlierOffsetNs === laterOffsetNs ? [earlierOffsetNs] : [earlierOffsetNs, laterOffsetNs];
    const candidates = Call(ArrayPrototypeMap, found, [
      (offsetNanoseconds) => {
        const epochNanoseconds = ns - BigInt2(offsetNanoseconds);
        const parts = GetNamedTimeZoneDateTimeParts(id, epochNanoseconds);
        if (CompareISODateTime(isoDateTime, parts) !== 0) return void 0;
        ValidateEpochNanoseconds(epochNanoseconds);
        return epochNanoseconds;
      }
    ]);
    return Call(ArrayPrototypeFilter, candidates, [(x) => x !== void 0]);
  }
  __name(GetNamedTimeZoneEpochNanoseconds, "GetNamedTimeZoneEpochNanoseconds");
  function LeapYear(year) {
    0;
    const isDiv4 = year % 4 === 0;
    const isDiv100 = year % 100 === 0;
    const isDiv400 = year % 400 === 0;
    return isDiv4 && (!isDiv100 || isDiv400);
  }
  __name(LeapYear, "LeapYear");
  var ISO_MONTH_DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  function ISODaysInMonth(year, month) {
    if (month === 2) return LeapYear(year) ? 29 : 28;
    return ISO_MONTH_DAYS[month - 1];
  }
  __name(ISODaysInMonth, "ISODaysInMonth");
  function DurationSign(duration2) {
    const fields = [
      GetSlot(duration2, YEARS),
      GetSlot(duration2, MONTHS),
      GetSlot(duration2, WEEKS),
      GetSlot(duration2, DAYS),
      GetSlot(duration2, HOURS),
      GetSlot(duration2, MINUTES),
      GetSlot(duration2, SECONDS),
      GetSlot(duration2, MILLISECONDS),
      GetSlot(duration2, MICROSECONDS),
      GetSlot(duration2, NANOSECONDS)
    ];
    for (let index = 0; index < fields.length; index++) {
      const prop = fields[index];
      if (prop !== 0) return prop < 0 ? -1 : 1;
    }
    return 0;
  }
  __name(DurationSign, "DurationSign");
  function DateDurationSign(dateDuration) {
    if (dateDuration.years < 0) return -1;
    if (dateDuration.years > 0) return 1;
    if (dateDuration.months < 0) return -1;
    if (dateDuration.months > 0) return 1;
    if (dateDuration.weeks < 0) return -1;
    if (dateDuration.weeks > 0) return 1;
    if (dateDuration.days < 0) return -1;
    if (dateDuration.days > 0) return 1;
    return 0;
  }
  __name(DateDurationSign, "DateDurationSign");
  function InternalDurationSign(duration2) {
    const dateSign = DateDurationSign(duration2.date);
    if (dateSign !== 0) return dateSign;
    return duration2.time.sign();
  }
  __name(InternalDurationSign, "InternalDurationSign");
  function BalanceISOYearMonth(year, month) {
    0;
    month -= 1;
    year += MathFloor(month / 12);
    month %= 12;
    if (month < 0) month += 12;
    month += 1;
    return { year, month };
  }
  __name(BalanceISOYearMonth, "BalanceISOYearMonth");
  function ISODateFromEpochDays(epochDays) {
    const z = epochDays + 719468;
    const era = MathFloor(z / 146097);
    const doe = z - era * 146097;
    const yoe = MathFloor((doe - MathFloor(doe / 1460) + MathFloor(doe / 36524) - MathFloor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + MathFloor(yoe / 4) - MathFloor(yoe / 100));
    const mp = MathFloor((5 * doy + 2) / 153);
    const day = doy - MathFloor((153 * mp + 2) / 5) + 1;
    const month = mp < 10 ? mp + 3 : mp - 9;
    return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
  }
  __name(ISODateFromEpochDays, "ISODateFromEpochDays");
  function AddDaysToISODate(isoDate, days) {
    if (MathAbs(days) < 2 ** 40) {
      return ISODateFromEpochDays(ISODateToEpochDays(isoDate.year, isoDate.month, isoDate.day + days));
    }
    let day = isoDate.day + days;
    let { year, month } = BalanceISOYearMonth(isoDate.year, isoDate.month);
    const daysIn400YearCycle = 400 * 365 + 97;
    if (MathAbs(day) > daysIn400YearCycle) {
      const nCycles = MathTrunc(day / daysIn400YearCycle);
      year += 400 * nCycles;
      day -= nCycles * daysIn400YearCycle;
    }
    let daysInYear = 0;
    let testYear = month > 2 ? year : year - 1;
    while (daysInYear = LeapYear(testYear) ? 366 : 365, day < -daysInYear) {
      year -= 1;
      testYear -= 1;
      day += daysInYear;
    }
    testYear += 1;
    while (daysInYear = LeapYear(testYear) ? 366 : 365, day > daysInYear) {
      year += 1;
      testYear += 1;
      day -= daysInYear;
    }
    while (day < 1) {
      ({ year, month } = BalanceISOYearMonth(year, month - 1));
      day += ISODaysInMonth(year, month);
    }
    while (day > ISODaysInMonth(year, month)) {
      day -= ISODaysInMonth(year, month);
      ({ year, month } = BalanceISOYearMonth(year, month + 1));
    }
    return CreateISODateRecordInfallible(year, month, day);
  }
  __name(AddDaysToISODate, "AddDaysToISODate");
  function BalanceISODateTime(year, month, day, hour2, minute2, second2, millisecond, microsecond, nanosecond) {
    const time2 = BalanceTime(hour2, minute2, second2, millisecond, microsecond, nanosecond);
    const isoDate = AddDaysToISODate({ year, month, day }, time2.deltaDays);
    return { isoDate, time: time2 };
  }
  __name(BalanceISODateTime, "BalanceISODateTime");
  function BalanceTime(hour2, minute2, second2, millisecond, microsecond, nanosecond) {
    let div;
    ({ div, mod: nanosecond } = TruncatingDivModByPowerOf10(nanosecond, 3));
    microsecond += div;
    if (nanosecond < 0) {
      microsecond -= 1;
      nanosecond += 1e3;
    }
    ({ div, mod: microsecond } = TruncatingDivModByPowerOf10(microsecond, 3));
    millisecond += div;
    if (microsecond < 0) {
      millisecond -= 1;
      microsecond += 1e3;
    }
    second2 += MathTrunc(millisecond / 1e3);
    millisecond %= 1e3;
    if (millisecond < 0) {
      second2 -= 1;
      millisecond += 1e3;
    }
    minute2 += MathTrunc(second2 / 60);
    second2 %= 60;
    if (second2 < 0) {
      minute2 -= 1;
      second2 += 60;
    }
    hour2 += MathTrunc(minute2 / 60);
    minute2 %= 60;
    if (minute2 < 0) {
      hour2 -= 1;
      minute2 += 60;
    }
    let deltaDays = MathTrunc(hour2 / 24);
    hour2 %= 24;
    if (hour2 < 0) {
      deltaDays -= 1;
      hour2 += 24;
    }
    deltaDays += 0;
    hour2 += 0;
    minute2 += 0;
    second2 += 0;
    millisecond += 0;
    microsecond += 0;
    nanosecond += 0;
    return CreateTimeRecordInfallible(hour2, minute2, second2, millisecond, microsecond, nanosecond, deltaDays);
  }
  __name(BalanceTime, "BalanceTime");
  function DateDurationDays(dateDuration, plainRelativeTo) {
    const yearsMonthsWeeksDuration = AdjustDateDurationRecord(dateDuration, 0);
    if (DateDurationSign(yearsMonthsWeeksDuration) === 0) return dateDuration.days;
    const isoDate = GetSlot(plainRelativeTo, ISO_DATE);
    const later = CalendarDateAdd(GetSlot(plainRelativeTo, CALENDAR), isoDate, yearsMonthsWeeksDuration, "constrain");
    const epochDaysEarlier = ISODateToEpochDays(isoDate.year, isoDate.month, isoDate.day);
    const epochDaysLater = ISODateToEpochDays(later.year, later.month, later.day);
    const yearsMonthsWeeksInDays = epochDaysLater - epochDaysEarlier;
    return dateDuration.days + yearsMonthsWeeksInDays;
  }
  __name(DateDurationDays, "DateDurationDays");
  function CreateNegatedTemporalDuration(duration2) {
    const TemporalDuration = GetIntrinsic2("%Temporal.Duration%");
    return new TemporalDuration(
      -GetSlot(duration2, YEARS),
      -GetSlot(duration2, MONTHS),
      -GetSlot(duration2, WEEKS),
      -GetSlot(duration2, DAYS),
      -GetSlot(duration2, HOURS),
      -GetSlot(duration2, MINUTES),
      -GetSlot(duration2, SECONDS),
      -GetSlot(duration2, MILLISECONDS),
      -GetSlot(duration2, MICROSECONDS),
      -GetSlot(duration2, NANOSECONDS)
    );
  }
  __name(CreateNegatedTemporalDuration, "CreateNegatedTemporalDuration");
  function ConstrainToRange(value, min, max) {
    return MathMin(max, MathMax(min, value));
  }
  __name(ConstrainToRange, "ConstrainToRange");
  function ConstrainISODate(year, month, day) {
    month = ConstrainToRange(month, 1, 12);
    day = ConstrainToRange(day, 1, ISODaysInMonth(year, month));
    return { year, month, day };
  }
  __name(ConstrainISODate, "ConstrainISODate");
  function RejectToRange(value, min, max) {
    if (value < min || value > max) throw new RangeError2(`value out of range: ${min} <= ${value} <= ${max}`);
  }
  __name(RejectToRange, "RejectToRange");
  function IsValidISODate(year, month, day) {
    if (month < 1 || month > 12) return false;
    const daysInMonth = ISODaysInMonth(year, month);
    return day >= 1 && day <= daysInMonth;
  }
  __name(IsValidISODate, "IsValidISODate");
  function CreateISODateRecord(year, month, day) {
    if (!IsValidISODate(year, month, day)) throw new RangeError2(`${year}-${month}-${day} is not a valid ISO date`);
    return { year, month, day };
  }
  __name(CreateISODateRecord, "CreateISODateRecord");
  function CreateISODateRecordInfallible(year, month, day) {
    0;
    return { year, month, day };
  }
  __name(CreateISODateRecordInfallible, "CreateISODateRecordInfallible");
  function IsValidTime(hour2, minute2, second2, millisecond, microsecond, nanosecond) {
    if (hour2 < 0 || hour2 > 23) return false;
    if (minute2 < 0 || minute2 > 59) return false;
    if (second2 < 0 || second2 > 59) return false;
    if (millisecond < 0 || millisecond > 999) return false;
    if (microsecond < 0 || microsecond > 999) return false;
    if (nanosecond < 0 || nanosecond > 999) return false;
    return true;
  }
  __name(IsValidTime, "IsValidTime");
  function CreateTimeRecord(hour2, minute2, second2, millisecond, microsecond, nanosecond, deltaDays = 0) {
    if (!IsValidTime(hour2, minute2, second2, millisecond, microsecond, nanosecond)) {
      throw new RangeError2(
        `${hour2}, ${minute2}, ${second2}, ${millisecond}, ${microsecond}, ${nanosecond} is not a valid time`
      );
    }
    return { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond, deltaDays };
  }
  __name(CreateTimeRecord, "CreateTimeRecord");
  function CreateTimeRecordInfallible(hour2, minute2, second2, millisecond, microsecond, nanosecond, deltaDays = 0) {
    0;
    return { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond, deltaDays };
  }
  __name(CreateTimeRecordInfallible, "CreateTimeRecordInfallible");
  function RejectDateRange(isoDate) {
    const days = ISODateToEpochDays(isoDate.year, isoDate.month, isoDate.day);
    if (!(days >= -100000001 && days <= 1e8)) {
      const dateString = ISODateToString(isoDate);
      throw new RangeError2(`${dateString} is outside of supported range`);
    }
  }
  __name(RejectDateRange, "RejectDateRange");
  function ISODateTimeWithinLimits(isoDateTime) {
    const { year, month, day } = isoDateTime.isoDate;
    const days = ISODateToEpochDays(year, month, day);
    if (days > -100000001 && days <= 1e8) return true;
    if (days !== -100000001) return false;
    const { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond } = isoDateTime.time;
    return hour2 + minute2 + second2 + millisecond + microsecond + nanosecond > 0;
  }
  __name(ISODateTimeWithinLimits, "ISODateTimeWithinLimits");
  function RejectDateTimeRange(isoDateTime) {
    if (!ISODateTimeWithinLimits(isoDateTime)) {
      const dateTimeString = ISODateTimeToString(isoDateTime, "iso8601", "auto", "never");
      throw new RangeError2(`${dateTimeString} is outside of supported range`);
    }
  }
  __name(RejectDateTimeRange, "RejectDateTimeRange");
  function AssertISODateTimeWithinLimits(isoDateTime) {
    0;
  }
  __name(AssertISODateTimeWithinLimits, "AssertISODateTimeWithinLimits");
  function IsWithinEpochNanosecondsInterval(epochNanoseconds) {
    return !(epochNanoseconds < NS_MIN || epochNanoseconds > NS_MAX);
  }
  __name(IsWithinEpochNanosecondsInterval, "IsWithinEpochNanosecondsInterval");
  function ValidateEpochNanoseconds(epochNanoseconds) {
    if (!IsWithinEpochNanosecondsInterval(epochNanoseconds)) {
      throw new RangeError2("date/time value is outside of supported range");
    }
  }
  __name(ValidateEpochNanoseconds, "ValidateEpochNanoseconds");
  function RejectYearMonthRange({ year, month }) {
    RejectToRange(year, YEAR_MIN, YEAR_MAX);
    if (year === YEAR_MIN) {
      RejectToRange(month, 4, 12);
    } else if (year === YEAR_MAX) {
      RejectToRange(month, 1, 9);
    }
  }
  __name(RejectYearMonthRange, "RejectYearMonthRange");
  function RejectDuration(y, mon, w, d, h, min, s, ms, \u00B5s, ns) {
    const small = 2147483648;
    if (y >= 0 && mon >= 0 && w >= 0 && d >= 0 && h >= 0 && min >= 0 && s >= 0 && ms >= 0 && \u00B5s >= 0 && ns >= 0 && y < small && mon < small && w < small && d < small && h < small && min < small && s < small && ms < small && \u00B5s < small && ns < small || y <= 0 && mon <= 0 && w <= 0 && d <= 0 && h <= 0 && min <= 0 && s <= 0 && ms <= 0 && \u00B5s <= 0 && ns <= 0 && y > -small && mon > -small && w > -small && d > -small && h > -small && min > -small && s > -small && ms > -small && \u00B5s > -small && ns > -small) {
      return;
    }
    let sign2 = 0;
    const fields = [y, mon, w, d, h, min, s, ms, \u00B5s, ns];
    for (let index = 0; index < fields.length; index++) {
      const prop = fields[index];
      0;
      const propSign = MathSign(prop);
      if (propSign !== 0) {
        if (sign2 !== 0 && propSign !== sign2) throw new RangeError2("mixed-sign values not allowed as duration fields");
        sign2 = propSign;
      }
    }
    if (MathAbs(y) >= 2 ** 32 || MathAbs(mon) >= 2 ** 32 || MathAbs(w) >= 2 ** 32) {
      throw new RangeError2("years, months, and weeks must be < 2\xB3\xB2");
    }
    const msResult = TruncatingDivModByPowerOf10(ms, 3);
    const \u00B5sResult = TruncatingDivModByPowerOf10(\u00B5s, 6);
    const nsResult = TruncatingDivModByPowerOf10(ns, 9);
    const remainderSec = TruncatingDivModByPowerOf10(msResult.mod * 1e6 + \u00B5sResult.mod * 1e3 + nsResult.mod, 9).div;
    const totalSec = d * 86400 + h * 3600 + min * 60 + s + msResult.div + \u00B5sResult.div + nsResult.div + remainderSec;
    if (!NumberIsSafeInteger(totalSec)) {
      throw new RangeError2("total of duration time units cannot exceed 9007199254740991.999999999 s");
    }
  }
  __name(RejectDuration, "RejectDuration");
  function ToInternalDurationRecord(duration2) {
    const date = {
      years: GetSlot(duration2, YEARS),
      months: GetSlot(duration2, MONTHS),
      weeks: GetSlot(duration2, WEEKS),
      days: GetSlot(duration2, DAYS)
    };
    const time2 = TimeDuration.fromComponents(
      GetSlot(duration2, HOURS),
      GetSlot(duration2, MINUTES),
      GetSlot(duration2, SECONDS),
      GetSlot(duration2, MILLISECONDS),
      GetSlot(duration2, MICROSECONDS),
      GetSlot(duration2, NANOSECONDS)
    );
    return { date, time: time2 };
  }
  __name(ToInternalDurationRecord, "ToInternalDurationRecord");
  function ToInternalDurationRecordWith24HourDays(duration2) {
    const time2 = TimeDuration.fromDurationFields(
      GetSlot(duration2, HOURS),
      GetSlot(duration2, MINUTES),
      GetSlot(duration2, SECONDS),
      GetSlot(duration2, MILLISECONDS),
      GetSlot(duration2, MICROSECONDS),
      GetSlot(duration2, NANOSECONDS),
      GetSlot(duration2, DAYS)
    );
    const date = {
      years: GetSlot(duration2, YEARS),
      months: GetSlot(duration2, MONTHS),
      weeks: GetSlot(duration2, WEEKS),
      days: 0
    };
    return { date, time: time2 };
  }
  __name(ToInternalDurationRecordWith24HourDays, "ToInternalDurationRecordWith24HourDays");
  function ToDateDurationRecordWithoutTime(duration2) {
    const internalDuration = ToInternalDurationRecordWith24HourDays(duration2);
    const days = MathTrunc(internalDuration.time.sec / 86400);
    RejectDuration(
      internalDuration.date.years,
      internalDuration.date.months,
      internalDuration.date.weeks,
      days,
      0,
      0,
      0,
      0,
      0,
      0
    );
    return { ...internalDuration.date, days };
  }
  __name(ToDateDurationRecordWithoutTime, "ToDateDurationRecordWithoutTime");
  function TemporalDurationFromInternal(internalDuration, largestUnit) {
    const sign2 = internalDuration.time.sign();
    let nanoseconds = internalDuration.time.abs().subsec;
    let microseconds = 0;
    let milliseconds = 0;
    let seconds = internalDuration.time.abs().sec;
    let minutes = 0;
    let hours = 0;
    let days = 0;
    switch (largestUnit) {
      case "year":
      case "month":
      case "week":
      case "day":
        microseconds = MathTrunc(nanoseconds / 1e3);
        nanoseconds %= 1e3;
        milliseconds = MathTrunc(microseconds / 1e3);
        microseconds %= 1e3;
        seconds += MathTrunc(milliseconds / 1e3);
        milliseconds %= 1e3;
        minutes = MathTrunc(seconds / 60);
        seconds %= 60;
        hours = MathTrunc(minutes / 60);
        minutes %= 60;
        days = MathTrunc(hours / 24);
        hours %= 24;
        break;
      case "hour":
        microseconds = MathTrunc(nanoseconds / 1e3);
        nanoseconds %= 1e3;
        milliseconds = MathTrunc(microseconds / 1e3);
        microseconds %= 1e3;
        seconds += MathTrunc(milliseconds / 1e3);
        milliseconds %= 1e3;
        minutes = MathTrunc(seconds / 60);
        seconds %= 60;
        hours = MathTrunc(minutes / 60);
        minutes %= 60;
        break;
      case "minute":
        microseconds = MathTrunc(nanoseconds / 1e3);
        nanoseconds %= 1e3;
        milliseconds = MathTrunc(microseconds / 1e3);
        microseconds %= 1e3;
        seconds += MathTrunc(milliseconds / 1e3);
        milliseconds %= 1e3;
        minutes = MathTrunc(seconds / 60);
        seconds %= 60;
        break;
      case "second":
        microseconds = MathTrunc(nanoseconds / 1e3);
        nanoseconds %= 1e3;
        milliseconds = MathTrunc(microseconds / 1e3);
        microseconds %= 1e3;
        seconds += MathTrunc(milliseconds / 1e3);
        milliseconds %= 1e3;
        break;
      case "millisecond":
        microseconds = MathTrunc(nanoseconds / 1e3);
        nanoseconds %= 1e3;
        milliseconds = FMAPowerOf10(seconds, 3, MathTrunc(microseconds / 1e3));
        microseconds %= 1e3;
        seconds = 0;
        break;
      case "microsecond":
        microseconds = FMAPowerOf10(seconds, 6, MathTrunc(nanoseconds / 1e3));
        nanoseconds %= 1e3;
        seconds = 0;
        break;
      case "nanosecond":
        nanoseconds = FMAPowerOf10(seconds, 9, nanoseconds);
        seconds = 0;
        break;
      default:
        assertNotReached();
    }
    const TemporalDuration = GetIntrinsic2("%Temporal.Duration%");
    return new TemporalDuration(
      internalDuration.date.years,
      internalDuration.date.months,
      internalDuration.date.weeks,
      internalDuration.date.days + sign2 * days,
      sign2 * hours,
      sign2 * minutes,
      sign2 * seconds,
      sign2 * milliseconds,
      sign2 * microseconds,
      sign2 * nanoseconds
    );
  }
  __name(TemporalDurationFromInternal, "TemporalDurationFromInternal");
  function CombineDateAndTimeDuration(dateDuration, timeDuration) {
    const dateSign = DateDurationSign(dateDuration);
    const timeSign = timeDuration.sign();
    0;
    return { date: dateDuration, time: timeDuration };
  }
  __name(CombineDateAndTimeDuration, "CombineDateAndTimeDuration");
  function ISODateToEpochDays(year, month, day) {
    const resolvedYear = year + MathFloor((month - 1) / 12);
    const resolvedMonth = modulo(month - 1, 12) + 1;
    let shiftedYear = resolvedYear;
    let shiftedMonth = resolvedMonth - 3;
    if (shiftedMonth < 0) {
      shiftedYear--;
      shiftedMonth += 12;
    }
    0;
    const cycle = MathFloor(shiftedYear / 400);
    const yearOfCycle = modulo(shiftedYear, 400);
    0;
    const dayOfYear = MathTrunc((153 * shiftedMonth + 2) / 5) + day - 1;
    0;
    const dayOfCycle = yearOfCycle * 365 + MathTrunc(yearOfCycle / 4) - MathTrunc(yearOfCycle / 100) + dayOfYear;
    0;
    return cycle * 146097 + dayOfCycle - 719468;
  }
  __name(ISODateToEpochDays, "ISODateToEpochDays");
  function ValidateISODaysRange({ year, month, day }) {
    if (MathAbs(ISODateToEpochDays(year, month, day)) > 1e8) {
      throw new RangeError2(`date/time value ${year}-${month}-${day} is outside the supported range`);
    }
  }
  __name(ValidateISODaysRange, "ValidateISODaysRange");
  function DifferenceTime(time1, time2) {
    const hours = time2.hour - time1.hour;
    const minutes = time2.minute - time1.minute;
    const seconds = time2.second - time1.second;
    const milliseconds = time2.millisecond - time1.millisecond;
    const microseconds = time2.microsecond - time1.microsecond;
    const nanoseconds = time2.nanosecond - time1.nanosecond;
    const timeDuration = TimeDuration.fromComponents(hours, minutes, seconds, milliseconds, microseconds, nanoseconds);
    0;
    return timeDuration;
  }
  __name(DifferenceTime, "DifferenceTime");
  function DifferenceEpochNanoseconds(epochNanosecondsFrom, epochNanosecondsTo, increment, smallestUnit, roundingMode) {
    let timeDuration = TimeDuration.fromEpochNsDiff(epochNanosecondsFrom, epochNanosecondsTo);
    timeDuration = RoundTimeDuration(timeDuration, increment, smallestUnit, roundingMode);
    return CombineDateAndTimeDuration(ZeroDateDuration(), timeDuration);
  }
  __name(DifferenceEpochNanoseconds, "DifferenceEpochNanoseconds");
  function DifferenceISODateTime(isoDateTime1, isoDateTime2, calendar2, largestUnit) {
    AssertISODateTimeWithinLimits(isoDateTime1);
    AssertISODateTimeWithinLimits(isoDateTime2);
    let timeDuration = DifferenceTime(isoDateTime1.time, isoDateTime2.time);
    const timeSign = timeDuration.sign();
    const dateSign = CompareISODate(isoDateTime1.isoDate, isoDateTime2.isoDate);
    let adjustedDate = isoDateTime2.isoDate;
    if (dateSign === timeSign) {
      adjustedDate = AddDaysToISODate(adjustedDate, timeSign);
      timeDuration = timeDuration.add24HourDays(-timeSign);
    }
    const dateLargestUnit = LargerOfTwoTemporalUnits("day", largestUnit);
    const dateDifference = CalendarDateUntil(calendar2, isoDateTime1.isoDate, adjustedDate, dateLargestUnit);
    if (largestUnit !== dateLargestUnit) {
      timeDuration = timeDuration.add24HourDays(dateDifference.days);
      dateDifference.days = 0;
    }
    return CombineDateAndTimeDuration(dateDifference, timeDuration);
  }
  __name(DifferenceISODateTime, "DifferenceISODateTime");
  function DifferenceZonedDateTime(epochNanosecondsFrom, epochNanosecondsTo, timeZone, calendar2, largestUnit) {
    const nsDiff = epochNanosecondsTo - epochNanosecondsFrom;
    if (nsDiff === 0n) return { date: ZeroDateDuration(), time: TimeDuration.ZERO };
    const sign2 = nsDiff < 0n ? 1 : -1;
    const isoDtStart = GetISODateTimeFor(timeZone, epochNanosecondsFrom);
    const isoDtEnd = GetISODateTimeFor(timeZone, epochNanosecondsTo);
    if (isoDtStart.isoDate.year === isoDtEnd.isoDate.year && isoDtStart.isoDate.month === isoDtEnd.isoDate.month && isoDtStart.isoDate.day === isoDtEnd.isoDate.day) {
      const timeDuration2 = new TimeDuration(nsDiff);
      return { date: ZeroDateDuration(), time: timeDuration2 };
    }
    let dayCorrection = 0;
    let intermediateDateTime;
    let maxDayCorrection = sign2 === -1 ? 2 : 1;
    let timeDuration = DifferenceTime(isoDtStart.time, isoDtEnd.time);
    if (timeDuration.sign() === sign2) {
      dayCorrection++;
    }
    for (; dayCorrection <= maxDayCorrection; dayCorrection++) {
      const intermediateDate = AddDaysToISODate(isoDtEnd.isoDate, dayCorrection * sign2);
      intermediateDateTime = { isoDate: intermediateDate, time: isoDtStart.time };
      const intermediateNs = GetEpochNanosecondsFor(timeZone, intermediateDateTime, "compatible");
      timeDuration = TimeDuration.fromEpochNsDiff(intermediateNs, epochNanosecondsTo);
      if (timeDuration.sign() !== sign2) {
        break;
      }
    }
    0;
    const dateLargestUnit = LargerOfTwoTemporalUnits("day", largestUnit);
    const dateDifference = CalendarDateUntil(calendar2, isoDtStart.isoDate, intermediateDateTime.isoDate, dateLargestUnit);
    return CombineDateAndTimeDuration(dateDifference, timeDuration);
  }
  __name(DifferenceZonedDateTime, "DifferenceZonedDateTime");
  function ComputeNudgeWindow(sign2, duration2, originEpochNs, isoDateTime, timeZone, calendar2, increment, unit, additionalShift) {
    let r1, r2, startDuration, endDuration;
    switch (unit) {
      case "year": {
        const years = RoundNumberToIncrement(duration2.date.years, increment, "trunc");
        r1 = !additionalShift ? years : years + increment * sign2;
        r2 = r1 + increment * sign2;
        startDuration = { years: r1, months: 0, weeks: 0, days: 0 };
        endDuration = { ...startDuration, years: r2 };
        break;
      }
      case "month": {
        const months = RoundNumberToIncrement(duration2.date.months, increment, "trunc");
        r1 = !additionalShift ? months : months + increment * sign2;
        r2 = r1 + increment * sign2;
        startDuration = AdjustDateDurationRecord(duration2.date, 0, 0, r1);
        endDuration = AdjustDateDurationRecord(duration2.date, 0, 0, r2);
        break;
      }
      case "week": {
        const yearsMonths = AdjustDateDurationRecord(duration2.date, 0, 0);
        const weeksStart = CalendarDateAdd(calendar2, isoDateTime.isoDate, yearsMonths, "constrain");
        const weeksEnd = AddDaysToISODate(weeksStart, duration2.date.days);
        const untilResult = CalendarDateUntil(calendar2, weeksStart, weeksEnd, "week");
        const weeks = RoundNumberToIncrement(duration2.date.weeks + untilResult.weeks, increment, "trunc");
        r1 = weeks;
        r2 = weeks + increment * sign2;
        startDuration = AdjustDateDurationRecord(duration2.date, 0, r1);
        endDuration = AdjustDateDurationRecord(duration2.date, 0, r2);
        break;
      }
      case "day": {
        const days = RoundNumberToIncrement(duration2.date.days, increment, "trunc");
        r1 = days;
        r2 = days + increment * sign2;
        startDuration = AdjustDateDurationRecord(duration2.date, r1);
        endDuration = AdjustDateDurationRecord(duration2.date, r2);
        break;
      }
      default:
        assertNotReached();
    }
    if (sign2 === 1) 0;
    if (sign2 === -1) 0;
    let startEpochNs;
    if (DateDurationSign(startDuration) === 0) {
      startEpochNs = originEpochNs;
    } else {
      const start = CalendarDateAdd(calendar2, isoDateTime.isoDate, startDuration, "constrain");
      const startDateTime = { isoDate: start, time: isoDateTime.time };
      startEpochNs = timeZone ? GetEpochNanosecondsFor(timeZone, startDateTime, "compatible") : GetUTCEpochNanoseconds(startDateTime);
    }
    const end = CalendarDateAdd(calendar2, isoDateTime.isoDate, endDuration, "constrain");
    const endDateTime = { isoDate: end, time: isoDateTime.time };
    const endEpochNs = timeZone ? GetEpochNanosecondsFor(timeZone, endDateTime, "compatible") : GetUTCEpochNanoseconds(endDateTime);
    return { r1, r2, startEpochNs, endEpochNs, startDuration, endDuration };
  }
  __name(ComputeNudgeWindow, "ComputeNudgeWindow");
  function NudgeToCalendarUnit(sign2, duration2, originEpochNs, destEpochNs, isoDateTime, timeZone, calendar2, increment, unit, roundingMode) {
    var didExpandCalendarUnit = false;
    let nudgeWindow = ComputeNudgeWindow(
      sign2,
      duration2,
      originEpochNs,
      isoDateTime,
      timeZone,
      calendar2,
      increment,
      unit,
      false
    );
    var { r1, r2, startEpochNs, endEpochNs, startDuration, endDuration } = nudgeWindow;
    if (sign2 === 1) {
      if (!(nudgeWindow.startEpochNs <= destEpochNs && destEpochNs <= nudgeWindow.endEpochNs)) {
        nudgeWindow = ComputeNudgeWindow(
          sign2,
          duration2,
          originEpochNs,
          isoDateTime,
          timeZone,
          calendar2,
          increment,
          unit,
          true
        );
        0;
        didExpandCalendarUnit = true;
      }
    } else if (sign2 == -1) {
      if (!(nudgeWindow.endEpochNs <= destEpochNs && destEpochNs <= nudgeWindow.startEpochNs)) {
        nudgeWindow = ComputeNudgeWindow(
          sign2,
          duration2,
          originEpochNs,
          isoDateTime,
          timeZone,
          calendar2,
          increment,
          unit,
          true
        );
        0;
        didExpandCalendarUnit = true;
      }
    }
    ({ r1, r2, startEpochNs, endEpochNs, startDuration, endDuration } = nudgeWindow);
    0;
    const numerator = TimeDuration.fromEpochNsDiff(startEpochNs, destEpochNs);
    const denominator = TimeDuration.fromEpochNsDiff(startEpochNs, endEpochNs);
    const unsignedRoundingMode = GetUnsignedRoundingMode(roundingMode, sign2 < 0 ? "negative" : "positive");
    const cmp = numerator.add(numerator).abs().subtract(denominator.abs()).sign();
    const even = MathAbs(r1) / increment % 2 === 0;
    const roundedUnit = numerator.isZero() ? MathAbs(r1) : !numerator.cmp(denominator) ? MathAbs(r2) : ApplyUnsignedRoundingMode(MathAbs(r1), MathAbs(r2), cmp, even, unsignedRoundingMode);
    let total = null;
    if (increment === 1) {
      const fakeNumerator = new TimeDuration(denominator.totalNs * BigInt2(r1) + numerator.totalNs * BigInt2(sign2));
      total = fakeNumerator.fdiv(denominator.totalNs);
      0;
    }
    didExpandCalendarUnit ||= roundedUnit === MathAbs(r2);
    duration2 = { date: roundedUnit == MathAbs(r2) ? endDuration : startDuration, time: TimeDuration.ZERO };
    const nudgeResult = {
      duration: duration2,
      nudgedEpochNs: didExpandCalendarUnit ? endEpochNs : startEpochNs,
      didExpandCalendarUnit
    };
    return { nudgeResult, total };
  }
  __name(NudgeToCalendarUnit, "NudgeToCalendarUnit");
  function NudgeToZonedTime(sign2, duration2, isoDateTime, timeZone, calendar2, increment, unit, roundingMode) {
    const start = CalendarDateAdd(calendar2, isoDateTime.isoDate, duration2.date, "constrain");
    const startDateTime = { isoDate: start, time: isoDateTime.time };
    const endDate = AddDaysToISODate(start, sign2);
    const endDateTime = { isoDate: endDate, time: isoDateTime.time };
    const startEpochNs = GetEpochNanosecondsFor(timeZone, startDateTime, "compatible");
    const endEpochNs = GetEpochNanosecondsFor(timeZone, endDateTime, "compatible");
    const daySpan = TimeDuration.fromEpochNsDiff(startEpochNs, endEpochNs);
    if (daySpan.sign() !== sign2) throw new RangeError2("time zone returned inconsistent Instants");
    const unitIncrement = Call(MapPrototypeGet, NS_PER_TIME_UNIT, [unit]) * increment;
    let roundedTimeDuration = duration2.time.round(unitIncrement, roundingMode);
    const beyondDaySpan = roundedTimeDuration.subtract(daySpan);
    const didRoundBeyondDay = beyondDaySpan.sign() !== -sign2;
    let dayDelta, nudgedEpochNs;
    if (didRoundBeyondDay) {
      dayDelta = sign2;
      roundedTimeDuration = beyondDaySpan.round(unitIncrement, roundingMode);
      nudgedEpochNs = roundedTimeDuration.addToEpochNs(endEpochNs);
    } else {
      dayDelta = 0;
      nudgedEpochNs = roundedTimeDuration.addToEpochNs(startEpochNs);
    }
    const dateDuration = AdjustDateDurationRecord(duration2.date, duration2.date.days + dayDelta);
    const resultDuration = CombineDateAndTimeDuration(dateDuration, roundedTimeDuration);
    return {
      duration: resultDuration,
      nudgedEpochNs,
      didExpandCalendarUnit: didRoundBeyondDay
    };
  }
  __name(NudgeToZonedTime, "NudgeToZonedTime");
  function NudgeToDayOrTime(duration2, destEpochNs, largestUnit, increment, smallestUnit, roundingMode) {
    const timeDuration = duration2.time.add24HourDays(duration2.date.days);
    const unitLength = Call(MapPrototypeGet, NS_PER_TIME_UNIT, [smallestUnit]);
    const roundedTime = timeDuration.round(BigInt2(increment) * BigInt2(unitLength), roundingMode);
    const diffTime = roundedTime.subtract(timeDuration);
    const { quotient: wholeDays } = timeDuration.divmod(NANOSECONDS_PER_DAY);
    const { quotient: roundedWholeDays } = roundedTime.divmod(NANOSECONDS_PER_DAY);
    const didExpandDays = MathSign(roundedWholeDays - wholeDays) === timeDuration.sign();
    const nudgedEpochNs = diffTime.addToEpochNs(destEpochNs);
    let days = 0;
    let remainder = roundedTime;
    if (IsDateUnit(largestUnit)) {
      days = roundedWholeDays;
      remainder = roundedTime.add(TimeDuration.fromComponents(-roundedWholeDays * 24, 0, 0, 0, 0, 0));
    }
    const dateDuration = AdjustDateDurationRecord(duration2.date, days);
    return {
      duration: { date: dateDuration, time: remainder },
      nudgedEpochNs,
      didExpandCalendarUnit: didExpandDays
    };
  }
  __name(NudgeToDayOrTime, "NudgeToDayOrTime");
  function BubbleRelativeDuration(sign2, duration2, nudgedEpochNs, isoDateTime, timeZone, calendar2, largestUnit, smallestUnit) {
    if (smallestUnit === largestUnit) return duration2;
    const largestUnitIndex = Call(ArrayPrototypeIndexOf, UNITS_DESCENDING, [largestUnit]);
    const smallestUnitIndex = Call(ArrayPrototypeIndexOf, UNITS_DESCENDING, [smallestUnit]);
    for (let unitIndex = smallestUnitIndex - 1; unitIndex >= largestUnitIndex; unitIndex--) {
      const unit = UNITS_DESCENDING[unitIndex];
      if (unit === "week" && largestUnit !== "week") {
        continue;
      }
      let endDuration;
      switch (unit) {
        case "year": {
          const years = duration2.date.years + sign2;
          endDuration = { years, months: 0, weeks: 0, days: 0 };
          break;
        }
        case "month": {
          const months = duration2.date.months + sign2;
          endDuration = AdjustDateDurationRecord(duration2.date, 0, 0, months);
          break;
        }
        case "week": {
          const weeks = duration2.date.weeks + sign2;
          endDuration = AdjustDateDurationRecord(duration2.date, 0, weeks);
          break;
        }
        default:
          assertNotReached();
      }
      const end = CalendarDateAdd(calendar2, isoDateTime.isoDate, endDuration, "constrain");
      const endDateTime = { isoDate: end, time: isoDateTime.time };
      let endEpochNs;
      if (timeZone) {
        endEpochNs = GetEpochNanosecondsFor(timeZone, endDateTime, "compatible");
      } else {
        endEpochNs = GetUTCEpochNanoseconds(endDateTime);
      }
      const didExpandToEnd = bigInt.compare(nudgedEpochNs, endEpochNs) !== -sign2;
      if (didExpandToEnd) {
        duration2 = { date: endDuration, time: TimeDuration.ZERO };
      } else {
        break;
      }
    }
    return duration2;
  }
  __name(BubbleRelativeDuration, "BubbleRelativeDuration");
  function RoundRelativeDuration(duration2, originEpochNs, destEpochNs, isoDateTime, timeZone, calendar2, largestUnit, increment, smallestUnit, roundingMode) {
    const irregularLengthUnit = IsCalendarUnit(smallestUnit) || timeZone && smallestUnit === "day";
    const sign2 = InternalDurationSign(duration2) < 0 ? -1 : 1;
    let nudgeResult;
    if (irregularLengthUnit) {
      ({ nudgeResult } = NudgeToCalendarUnit(
        sign2,
        duration2,
        originEpochNs,
        destEpochNs,
        isoDateTime,
        timeZone,
        calendar2,
        increment,
        smallestUnit,
        roundingMode
      ));
    } else if (timeZone) {
      nudgeResult = NudgeToZonedTime(
        sign2,
        duration2,
        isoDateTime,
        timeZone,
        calendar2,
        increment,
        smallestUnit,
        roundingMode
      );
    } else {
      nudgeResult = NudgeToDayOrTime(duration2, destEpochNs, largestUnit, increment, smallestUnit, roundingMode);
    }
    duration2 = nudgeResult.duration;
    if (nudgeResult.didExpandCalendarUnit && smallestUnit !== "week") {
      duration2 = BubbleRelativeDuration(
        sign2,
        duration2,
        nudgeResult.nudgedEpochNs,
        // The destEpochNs after expanding/contracting
        isoDateTime,
        timeZone,
        calendar2,
        largestUnit,
        // where to STOP bubbling
        LargerOfTwoTemporalUnits(smallestUnit, "day")
        // where to START bubbling-up from
      );
    }
    return duration2;
  }
  __name(RoundRelativeDuration, "RoundRelativeDuration");
  function TotalRelativeDuration(duration2, originEpochNs, destEpochNs, isoDateTime, timeZone, calendar2, unit) {
    if (IsCalendarUnit(unit) || timeZone && unit === "day") {
      const sign2 = InternalDurationSign(duration2) < 0 ? -1 : 1;
      return NudgeToCalendarUnit(
        sign2,
        duration2,
        originEpochNs,
        destEpochNs,
        isoDateTime,
        timeZone,
        calendar2,
        1,
        unit,
        "trunc"
      ).total;
    }
    const timeDuration = duration2.time.add24HourDays(duration2.date.days);
    return TotalTimeDuration(timeDuration, unit);
  }
  __name(TotalRelativeDuration, "TotalRelativeDuration");
  function DifferencePlainDateTimeWithRounding(isoDateTime1, isoDateTime2, calendar2, largestUnit, roundingIncrement, smallestUnit, roundingMode) {
    if (CompareISODateTime(isoDateTime1, isoDateTime2) == 0) {
      return { date: ZeroDateDuration(), time: TimeDuration.ZERO };
    }
    RejectDateTimeRange(isoDateTime1);
    RejectDateTimeRange(isoDateTime2);
    const duration2 = DifferenceISODateTime(isoDateTime1, isoDateTime2, calendar2, largestUnit);
    if (smallestUnit === "nanosecond" && roundingIncrement === 1) return duration2;
    const originEpochNs = GetUTCEpochNanoseconds(isoDateTime1);
    const destEpochNs = GetUTCEpochNanoseconds(isoDateTime2);
    return RoundRelativeDuration(
      duration2,
      originEpochNs,
      destEpochNs,
      isoDateTime1,
      null,
      calendar2,
      largestUnit,
      roundingIncrement,
      smallestUnit,
      roundingMode
    );
  }
  __name(DifferencePlainDateTimeWithRounding, "DifferencePlainDateTimeWithRounding");
  function DifferencePlainDateTimeWithTotal(isoDateTime1, isoDateTime2, calendar2, unit) {
    if (CompareISODateTime(isoDateTime1, isoDateTime2) == 0) return 0;
    RejectDateTimeRange(isoDateTime1);
    RejectDateTimeRange(isoDateTime2);
    const duration2 = DifferenceISODateTime(isoDateTime1, isoDateTime2, calendar2, unit);
    if (unit === "nanosecond") return Number2(duration2.time.totalNs);
    const originEpochNs = GetUTCEpochNanoseconds(isoDateTime1);
    const destEpochNs = GetUTCEpochNanoseconds(isoDateTime2);
    return TotalRelativeDuration(duration2, originEpochNs, destEpochNs, isoDateTime1, null, calendar2, unit);
  }
  __name(DifferencePlainDateTimeWithTotal, "DifferencePlainDateTimeWithTotal");
  function DifferenceZonedDateTimeWithRounding(ns1, ns2, timeZone, calendar2, largestUnit, roundingIncrement, smallestUnit, roundingMode) {
    if (IsTimeUnit(largestUnit)) {
      return DifferenceEpochNanoseconds(ns1, ns2, roundingIncrement, smallestUnit, roundingMode);
    }
    const duration2 = DifferenceZonedDateTime(ns1, ns2, timeZone, calendar2, largestUnit);
    if (smallestUnit === "nanosecond" && roundingIncrement === 1) return duration2;
    const dateTime2 = GetISODateTimeFor(timeZone, ns1);
    return RoundRelativeDuration(
      duration2,
      ns1,
      ns2,
      dateTime2,
      timeZone,
      calendar2,
      largestUnit,
      roundingIncrement,
      smallestUnit,
      roundingMode
    );
  }
  __name(DifferenceZonedDateTimeWithRounding, "DifferenceZonedDateTimeWithRounding");
  function DifferenceZonedDateTimeWithTotal(epochNanosecondsFrom, epochNanosecondsTo, timeZone, calendar2, unit) {
    if (IsTimeUnit(unit)) {
      return TotalTimeDuration(TimeDuration.fromEpochNsDiff(epochNanosecondsFrom, epochNanosecondsTo), unit);
    }
    const duration2 = DifferenceZonedDateTime(epochNanosecondsFrom, epochNanosecondsTo, timeZone, calendar2, unit);
    const dateTime2 = GetISODateTimeFor(timeZone, epochNanosecondsFrom);
    return TotalRelativeDuration(duration2, epochNanosecondsFrom, epochNanosecondsTo, dateTime2, timeZone, calendar2, unit);
  }
  __name(DifferenceZonedDateTimeWithTotal, "DifferenceZonedDateTimeWithTotal");
  function GetDifferenceSettings(op, options, group, disallowed, fallbackSmallest, smallestLargestDefaultUnit) {
    const allowedUnits = Call(
      ArrayPrototypeFilter,
      ["years", "months", "weeks", "days", "hours", "minutes", "seconds", "milliseconds", "microseconds", "nanoseconds"],
      [
        (unit) => (group === "datetime" || group === "date" && IsDateUnit(unit) || group === "time" && IsTimeUnit(unit)) && !Call(ArrayPrototypeIncludes, disallowed, [unit])
      ]
    );
    let largestUnit = GetTemporalUnitValuedOption(options, "largestUnit");
    const roundingIncrement = GetRoundingIncrementOption(options);
    let roundingMode = GetRoundingModeOption(options, "trunc");
    let smallestUnit = GetTemporalUnitValuedOption(options, "smallestUnit");
    ValidateTemporalUnitValue(largestUnit, group, ["auto"]);
    if (!largestUnit) largestUnit = "auto";
    if (Call(ArrayPrototypeIncludes, disallowed, [largestUnit])) {
      throw new RangeError2(
        `largestUnit must be one of ${Call(ArrayPrototypeJoin, allowedUnits, [", "])}, not ${largestUnit}`
      );
    }
    if (op === "since") roundingMode = NegateRoundingMode(roundingMode);
    ValidateTemporalUnitValue(smallestUnit, group);
    if (!smallestUnit) smallestUnit = fallbackSmallest;
    if (Call(ArrayPrototypeIncludes, disallowed, [smallestUnit])) {
      throw new RangeError2(
        `smallestUnit must be one of ${Call(ArrayPrototypeJoin, allowedUnits, [", "])}, not ${smallestUnit}`
      );
    }
    const defaultLargestUnit = LargerOfTwoTemporalUnits(smallestLargestDefaultUnit, smallestUnit);
    if (largestUnit === "auto") largestUnit = defaultLargestUnit;
    if (LargerOfTwoTemporalUnits(largestUnit, smallestUnit) !== largestUnit) {
      throw new RangeError2(`largestUnit ${largestUnit} cannot be smaller than smallestUnit ${smallestUnit}`);
    }
    const MAX_DIFFERENCE_INCREMENTS = {
      hour: 24,
      minute: 60,
      second: 60,
      millisecond: 1e3,
      microsecond: 1e3,
      nanosecond: 1e3
    };
    const maximum = MAX_DIFFERENCE_INCREMENTS[smallestUnit];
    if (maximum !== void 0) ValidateTemporalRoundingIncrement(roundingIncrement, maximum, false);
    return { largestUnit, roundingIncrement, roundingMode, smallestUnit };
  }
  __name(GetDifferenceSettings, "GetDifferenceSettings");
  function DifferenceTemporalInstant(operation, instant2, other, options) {
    other = ToTemporalInstant(other);
    const resolvedOptions2 = GetOptionsObject(options);
    const settings = GetDifferenceSettings(operation, resolvedOptions2, "time", [], "nanosecond", "second");
    const onens = GetSlot(instant2, EPOCHNANOSECONDS);
    const twons = GetSlot(other, EPOCHNANOSECONDS);
    const duration2 = DifferenceEpochNanoseconds(
      onens,
      twons,
      settings.roundingIncrement,
      settings.smallestUnit,
      settings.roundingMode
    );
    let result = TemporalDurationFromInternal(duration2, settings.largestUnit);
    if (operation === "since") result = CreateNegatedTemporalDuration(result);
    return result;
  }
  __name(DifferenceTemporalInstant, "DifferenceTemporalInstant");
  function DifferenceTemporalPlainDate(operation, plainDate, other, options) {
    other = ToTemporalDate(other);
    const calendar2 = GetSlot(plainDate, CALENDAR);
    const otherCalendar = GetSlot(other, CALENDAR);
    if (!CalendarEquals(calendar2, otherCalendar)) {
      throw new RangeError2(`cannot compute difference between dates of ${calendar2} and ${otherCalendar} calendars`);
    }
    const resolvedOptions2 = GetOptionsObject(options);
    const settings = GetDifferenceSettings(operation, resolvedOptions2, "date", [], "day", "day");
    const Duration2 = GetIntrinsic2("%Temporal.Duration%");
    const isoDate = GetSlot(plainDate, ISO_DATE);
    const isoOther = GetSlot(other, ISO_DATE);
    if (CompareISODate(isoDate, isoOther) === 0) return new Duration2();
    const dateDifference = CalendarDateUntil(calendar2, isoDate, isoOther, settings.largestUnit);
    let duration2 = { date: dateDifference, time: TimeDuration.ZERO };
    const roundingIsNoop = settings.smallestUnit === "day" && settings.roundingIncrement === 1;
    if (!roundingIsNoop) {
      const isoDateTime = { isoDate, time: MidnightTimeRecord() };
      const isoDateTimeOther = { isoDate: isoOther, time: MidnightTimeRecord() };
      const originEpochNs = GetUTCEpochNanoseconds(isoDateTime);
      const destEpochNs = GetUTCEpochNanoseconds(isoDateTimeOther);
      duration2 = RoundRelativeDuration(
        duration2,
        originEpochNs,
        destEpochNs,
        isoDateTime,
        null,
        calendar2,
        settings.largestUnit,
        settings.roundingIncrement,
        settings.smallestUnit,
        settings.roundingMode
      );
    }
    let result = TemporalDurationFromInternal(duration2, "day");
    if (operation === "since") result = CreateNegatedTemporalDuration(result);
    return result;
  }
  __name(DifferenceTemporalPlainDate, "DifferenceTemporalPlainDate");
  function DifferenceTemporalPlainDateTime(operation, plainDateTime, other, options) {
    other = ToTemporalDateTime(other);
    const calendar2 = GetSlot(plainDateTime, CALENDAR);
    const otherCalendar = GetSlot(other, CALENDAR);
    if (!CalendarEquals(calendar2, otherCalendar)) {
      throw new RangeError2(`cannot compute difference between dates of ${calendar2} and ${otherCalendar} calendars`);
    }
    const resolvedOptions2 = GetOptionsObject(options);
    const settings = GetDifferenceSettings(operation, resolvedOptions2, "datetime", [], "nanosecond", "day");
    const Duration2 = GetIntrinsic2("%Temporal.Duration%");
    const isoDateTime1 = GetSlot(plainDateTime, ISO_DATE_TIME);
    const isoDateTime2 = GetSlot(other, ISO_DATE_TIME);
    if (CompareISODateTime(isoDateTime1, isoDateTime2) === 0) return new Duration2();
    const duration2 = DifferencePlainDateTimeWithRounding(
      isoDateTime1,
      isoDateTime2,
      calendar2,
      settings.largestUnit,
      settings.roundingIncrement,
      settings.smallestUnit,
      settings.roundingMode
    );
    let result = TemporalDurationFromInternal(duration2, settings.largestUnit);
    if (operation === "since") result = CreateNegatedTemporalDuration(result);
    return result;
  }
  __name(DifferenceTemporalPlainDateTime, "DifferenceTemporalPlainDateTime");
  function DifferenceTemporalPlainTime(operation, plainTime, other, options) {
    other = ToTemporalTime(other);
    const resolvedOptions2 = GetOptionsObject(options);
    const settings = GetDifferenceSettings(operation, resolvedOptions2, "time", [], "nanosecond", "hour");
    let timeDuration = DifferenceTime(GetSlot(plainTime, TIME), GetSlot(other, TIME));
    timeDuration = RoundTimeDuration(
      timeDuration,
      settings.roundingIncrement,
      settings.smallestUnit,
      settings.roundingMode
    );
    const duration2 = CombineDateAndTimeDuration(ZeroDateDuration(), timeDuration);
    let result = TemporalDurationFromInternal(duration2, settings.largestUnit);
    if (operation === "since") result = CreateNegatedTemporalDuration(result);
    return result;
  }
  __name(DifferenceTemporalPlainTime, "DifferenceTemporalPlainTime");
  function DifferenceTemporalPlainYearMonth(operation, yearMonth, other, options) {
    other = ToTemporalYearMonth(other);
    const calendar2 = GetSlot(yearMonth, CALENDAR);
    const otherCalendar = GetSlot(other, CALENDAR);
    if (!CalendarEquals(calendar2, otherCalendar)) {
      throw new RangeError2(`cannot compute difference between months of ${calendar2} and ${otherCalendar} calendars`);
    }
    const resolvedOptions2 = GetOptionsObject(options);
    const settings = GetDifferenceSettings(operation, resolvedOptions2, "date", ["week", "day"], "month", "year");
    const Duration2 = GetIntrinsic2("%Temporal.Duration%");
    if (CompareISODate(GetSlot(yearMonth, ISO_DATE), GetSlot(other, ISO_DATE)) == 0) {
      return new Duration2();
    }
    const thisFields = ISODateToFields(calendar2, GetSlot(yearMonth, ISO_DATE), "year-month");
    thisFields.day = 1;
    const thisDate = CalendarDateFromFields(calendar2, thisFields, "constrain");
    const otherFields = ISODateToFields(calendar2, GetSlot(other, ISO_DATE), "year-month");
    otherFields.day = 1;
    const otherDate = CalendarDateFromFields(calendar2, otherFields, "constrain");
    const dateDifference = CalendarDateUntil(calendar2, thisDate, otherDate, settings.largestUnit);
    let duration2 = { date: AdjustDateDurationRecord(dateDifference, 0, 0), time: TimeDuration.ZERO };
    if (settings.smallestUnit !== "month" || settings.roundingIncrement !== 1) {
      const isoDateTime = { isoDate: thisDate, time: MidnightTimeRecord() };
      const isoDateTimeOther = { isoDate: otherDate, time: MidnightTimeRecord() };
      const originEpochNs = GetUTCEpochNanoseconds(isoDateTime);
      const destEpochNs = GetUTCEpochNanoseconds(isoDateTimeOther);
      duration2 = RoundRelativeDuration(
        duration2,
        originEpochNs,
        destEpochNs,
        isoDateTime,
        null,
        calendar2,
        settings.largestUnit,
        settings.roundingIncrement,
        settings.smallestUnit,
        settings.roundingMode
      );
    }
    let result = TemporalDurationFromInternal(duration2, "day");
    if (operation === "since") result = CreateNegatedTemporalDuration(result);
    return result;
  }
  __name(DifferenceTemporalPlainYearMonth, "DifferenceTemporalPlainYearMonth");
  function DifferenceTemporalZonedDateTime(operation, zonedDateTime, other, options) {
    other = ToTemporalZonedDateTime(other);
    const calendar2 = GetSlot(zonedDateTime, CALENDAR);
    const otherCalendar = GetSlot(other, CALENDAR);
    if (!CalendarEquals(calendar2, otherCalendar)) {
      throw new RangeError2(`cannot compute difference between dates of ${calendar2} and ${otherCalendar} calendars`);
    }
    const resolvedOptions2 = GetOptionsObject(options);
    const settings = GetDifferenceSettings(operation, resolvedOptions2, "datetime", [], "nanosecond", "hour");
    const ns1 = GetSlot(zonedDateTime, EPOCHNANOSECONDS);
    const ns2 = GetSlot(other, EPOCHNANOSECONDS);
    const Duration2 = GetIntrinsic2("%Temporal.Duration%");
    let result;
    if (IsTimeUnit(settings.largestUnit)) {
      const duration2 = DifferenceEpochNanoseconds(
        ns1,
        ns2,
        settings.roundingIncrement,
        settings.smallestUnit,
        settings.roundingMode
      );
      result = TemporalDurationFromInternal(duration2, settings.largestUnit);
    } else {
      const timeZone = GetSlot(zonedDateTime, TIME_ZONE);
      if (!TimeZoneEquals(timeZone, GetSlot(other, TIME_ZONE))) {
        throw new RangeError2(
          "When calculating difference between time zones, largestUnit must be 'hours' or smaller because day lengths can vary between time zones due to DST or time zone offset changes."
        );
      }
      if (ns1 === ns2) return new Duration2();
      const duration2 = DifferenceZonedDateTimeWithRounding(
        ns1,
        ns2,
        timeZone,
        calendar2,
        settings.largestUnit,
        settings.roundingIncrement,
        settings.smallestUnit,
        settings.roundingMode
      );
      result = TemporalDurationFromInternal(duration2, "hour");
    }
    if (operation === "since") result = CreateNegatedTemporalDuration(result);
    return result;
  }
  __name(DifferenceTemporalZonedDateTime, "DifferenceTemporalZonedDateTime");
  function AddTime({ hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond }, timeDuration) {
    const minutes = Math.trunc(timeDuration.sec / 60);
    const seconds = timeDuration.sec - minutes * 60;
    return BalanceTime(
      hour2,
      minute2 + minutes,
      second2 + seconds,
      millisecond,
      microsecond,
      nanosecond + timeDuration.subsec
    );
  }
  __name(AddTime, "AddTime");
  function AddInstant(epochNanoseconds, timeDuration) {
    const result = timeDuration.addToEpochNs(epochNanoseconds);
    ValidateEpochNanoseconds(result);
    return result;
  }
  __name(AddInstant, "AddInstant");
  function AddZonedDateTime(epochNs, timeZone, calendar2, duration2, overflow = "constrain") {
    if (DateDurationSign(duration2.date) === 0) return AddInstant(epochNs, duration2.time);
    const dt = GetISODateTimeFor(timeZone, epochNs);
    const addedDate = CalendarDateAdd(calendar2, dt.isoDate, duration2.date, overflow);
    const dtIntermediate = { isoDate: addedDate, time: dt.time };
    const intermediateNs = GetEpochNanosecondsFor(timeZone, dtIntermediate, "compatible");
    return AddInstant(intermediateNs, duration2.time);
  }
  __name(AddZonedDateTime, "AddZonedDateTime");
  function AddDurations(operation, duration2, other) {
    other = ToTemporalDuration(other);
    if (operation === "subtract") other = CreateNegatedTemporalDuration(other);
    const largestUnit1 = DefaultTemporalLargestUnit(duration2);
    const largestUnit2 = DefaultTemporalLargestUnit(other);
    const largestUnit = LargerOfTwoTemporalUnits(largestUnit1, largestUnit2);
    if (IsCalendarUnit(largestUnit)) {
      throw new RangeError2(
        "For years, months, or weeks arithmetic, use date arithmetic relative to a starting point"
      );
    }
    const d1 = ToInternalDurationRecordWith24HourDays(duration2);
    const d2 = ToInternalDurationRecordWith24HourDays(other);
    const result = CombineDateAndTimeDuration(ZeroDateDuration(), d1.time.add(d2.time));
    return TemporalDurationFromInternal(result, largestUnit);
  }
  __name(AddDurations, "AddDurations");
  function AddDurationToInstant(operation, instant2, durationLike) {
    let duration2 = ToTemporalDuration(durationLike);
    if (operation === "subtract") duration2 = CreateNegatedTemporalDuration(duration2);
    const largestUnit = DefaultTemporalLargestUnit(duration2);
    if (IsDateUnit(largestUnit)) {
      throw new RangeError2(
        `Duration field ${largestUnit} not supported by Temporal.Instant. Try Temporal.ZonedDateTime instead.`
      );
    }
    const internalDuration = ToInternalDurationRecordWith24HourDays(duration2);
    const ns = AddInstant(GetSlot(instant2, EPOCHNANOSECONDS), internalDuration.time);
    const Instant2 = GetIntrinsic2("%Temporal.Instant%");
    return new Instant2(ns);
  }
  __name(AddDurationToInstant, "AddDurationToInstant");
  function AddDurationToDate(operation, plainDate, durationLike, options) {
    const calendar2 = GetSlot(plainDate, CALENDAR);
    let duration2 = ToTemporalDuration(durationLike);
    if (operation === "subtract") duration2 = CreateNegatedTemporalDuration(duration2);
    const dateDuration = ToDateDurationRecordWithoutTime(duration2);
    const resolvedOptions2 = GetOptionsObject(options);
    const overflow = GetTemporalOverflowOption(resolvedOptions2);
    const addedDate = CalendarDateAdd(calendar2, GetSlot(plainDate, ISO_DATE), dateDuration, overflow);
    return CreateTemporalDate(addedDate, calendar2);
  }
  __name(AddDurationToDate, "AddDurationToDate");
  function AddDurationToDateTime(operation, dateTime2, durationLike, options) {
    let duration2 = ToTemporalDuration(durationLike);
    if (operation === "subtract") duration2 = CreateNegatedTemporalDuration(duration2);
    const resolvedOptions2 = GetOptionsObject(options);
    const overflow = GetTemporalOverflowOption(resolvedOptions2);
    const calendar2 = GetSlot(dateTime2, CALENDAR);
    const internalDuration = ToInternalDurationRecordWith24HourDays(duration2);
    const isoDateTime = GetSlot(dateTime2, ISO_DATE_TIME);
    const timeResult = AddTime(isoDateTime.time, internalDuration.time);
    const dateDuration = AdjustDateDurationRecord(internalDuration.date, timeResult.deltaDays);
    RejectDuration(dateDuration.years, dateDuration.months, dateDuration.weeks, dateDuration.days, 0, 0, 0, 0, 0, 0);
    const addedDate = CalendarDateAdd(calendar2, isoDateTime.isoDate, dateDuration, overflow);
    return CreateTemporalDateTime({ isoDate: addedDate, time: timeResult }, calendar2);
  }
  __name(AddDurationToDateTime, "AddDurationToDateTime");
  function AddDurationToTime(operation, temporalTime, durationLike) {
    let duration2 = ToTemporalDuration(durationLike);
    if (operation === "subtract") duration2 = CreateNegatedTemporalDuration(duration2);
    const internalDuration = ToInternalDurationRecordWith24HourDays(duration2);
    const { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond } = AddTime(
      GetSlot(temporalTime, TIME),
      internalDuration.time
    );
    const time2 = RegulateTime(hour2, minute2, second2, millisecond, microsecond, nanosecond, "reject");
    return CreateTemporalTime(time2);
  }
  __name(AddDurationToTime, "AddDurationToTime");
  function AddDurationToYearMonth(operation, yearMonth, durationLike, options) {
    let duration2 = ToTemporalDuration(durationLike);
    if (operation === "subtract") duration2 = CreateNegatedTemporalDuration(duration2);
    const internalDuration = ToInternalDurationRecord(duration2);
    const resolvedOptions2 = GetOptionsObject(options);
    const overflow = GetTemporalOverflowOption(resolvedOptions2);
    const durationToAdd = internalDuration.date;
    if (durationToAdd.weeks !== 0 || durationToAdd.days !== 0 || !internalDuration.time.isZero()) {
      throw new RangeError2("only years and months can be added to Temporal.PlainYearMonth");
    }
    const calendar2 = GetSlot(yearMonth, CALENDAR);
    const fields = ISODateToFields(calendar2, GetSlot(yearMonth, ISO_DATE), "year-month");
    fields.day = 1;
    const date = CalendarDateFromFields(calendar2, fields, "constrain");
    const addedDate = CalendarDateAdd(calendar2, date, durationToAdd, overflow);
    const addedDateFields = ISODateToFields(calendar2, addedDate, "year-month");
    const isoDate = CalendarYearMonthFromFields(calendar2, addedDateFields, overflow);
    return CreateTemporalYearMonth(isoDate, calendar2);
  }
  __name(AddDurationToYearMonth, "AddDurationToYearMonth");
  function AddDurationToZonedDateTime(operation, zonedDateTime, durationLike, options) {
    let duration2 = ToTemporalDuration(durationLike);
    if (operation === "subtract") duration2 = CreateNegatedTemporalDuration(duration2);
    const resolvedOptions2 = GetOptionsObject(options);
    const overflow = GetTemporalOverflowOption(resolvedOptions2);
    const timeZone = GetSlot(zonedDateTime, TIME_ZONE);
    const calendar2 = GetSlot(zonedDateTime, CALENDAR);
    const internalDuration = ToInternalDurationRecord(duration2);
    const epochNanoseconds = AddZonedDateTime(
      GetSlot(zonedDateTime, EPOCHNANOSECONDS),
      timeZone,
      calendar2,
      internalDuration,
      overflow
    );
    return CreateTemporalZonedDateTime(epochNanoseconds, timeZone, calendar2);
  }
  __name(AddDurationToZonedDateTime, "AddDurationToZonedDateTime");
  function RoundNumberToIncrement(quantity, increment, mode) {
    const quotient = MathTrunc(quantity / increment);
    const remainder = quantity % increment;
    const sign2 = quantity < 0 ? "negative" : "positive";
    const r1 = MathAbs(quotient);
    const r2 = r1 + 1;
    const cmp = ComparisonResult(MathAbs(remainder * 2) - increment);
    const even = r1 % 2 === 0;
    const unsignedRoundingMode = GetUnsignedRoundingMode(mode, sign2);
    const rounded = remainder === 0 ? r1 : ApplyUnsignedRoundingMode(r1, r2, cmp, even, unsignedRoundingMode);
    return increment * (sign2 === "positive" ? rounded : -rounded);
  }
  __name(RoundNumberToIncrement, "RoundNumberToIncrement");
  function RoundNumberToIncrementAsIfPositive(quantity, increment, mode) {
    increment = bigInt(increment);
    const quotient = quantity / increment;
    const remainder = quantity % increment;
    const unsignedRoundingMode = GetUnsignedRoundingMode(mode, "positive");
    let r1, r2;
    if (quantity < 0n) {
      r1 = quotient - 1n;
      r2 = quotient;
    } else {
      r1 = quotient;
      r2 = quotient + 1n;
    }
    const cmp = bigInt.compare(bigInt.abs(remainder * 2n), increment) * (quantity < 0n ? -1 : 1);
    const rounded = remainder === 0n ? quotient : ApplyUnsignedRoundingMode(r1, r2, cmp, r1 % 2n === 0n, unsignedRoundingMode);
    return rounded * increment;
  }
  __name(RoundNumberToIncrementAsIfPositive, "RoundNumberToIncrementAsIfPositive");
  function RoundTemporalInstant(epochNs, increment, unit, roundingMode) {
    const incrementNs = Call(MapPrototypeGet, NS_PER_TIME_UNIT, [unit]) * increment;
    return RoundNumberToIncrementAsIfPositive(epochNs, incrementNs, roundingMode);
  }
  __name(RoundTemporalInstant, "RoundTemporalInstant");
  function RoundISODateTime(isoDateTime, increment, unit, roundingMode) {
    AssertISODateTimeWithinLimits(isoDateTime);
    const time2 = RoundTime(isoDateTime.time, increment, unit, roundingMode);
    const isoDate = AddDaysToISODate(isoDateTime.isoDate, time2.deltaDays);
    return { isoDate, time: time2 };
  }
  __name(RoundISODateTime, "RoundISODateTime");
  function RoundTime({ hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond }, increment, unit, roundingMode) {
    let quantity = 0;
    switch (unit) {
      case "day":
      case "hour":
        quantity = hour2 * NANOSECONDS_PER_HOUR;
      // fallthrough
      case "minute":
        quantity += minute2 * NANOSECONDS_PER_MINUTE;
      // fallthrough
      case "second":
        quantity += second2 * NANOSECONDS_PER_SECOND;
      // fallthrough
      case "millisecond":
        quantity += millisecond * NANOSECONDS_PER_MILLISECOND;
      // fallthrough
      case "microsecond":
        quantity += microsecond * NANOSECONDS_PER_MICROSECOND;
      // fallthrough
      case "nanosecond":
        quantity += nanosecond;
    }
    const nsPerUnit = Call(MapPrototypeGet, NS_PER_TIME_UNIT, [unit]);
    const result = RoundNumberToIncrement(quantity, nsPerUnit * increment, roundingMode) / nsPerUnit;
    switch (unit) {
      case "day":
        return CreateTimeRecordInfallible(0, 0, 0, 0, 0, 0, result);
      case "hour":
        return BalanceTime(result, 0, 0, 0, 0, 0);
      case "minute":
        return BalanceTime(hour2, result, 0, 0, 0, 0);
      case "second":
        return BalanceTime(hour2, minute2, result, 0, 0, 0);
      case "millisecond":
        return BalanceTime(hour2, minute2, second2, result, 0, 0);
      case "microsecond":
        return BalanceTime(hour2, minute2, second2, millisecond, result, 0);
      case "nanosecond":
        return BalanceTime(hour2, minute2, second2, millisecond, microsecond, result);
    }
  }
  __name(RoundTime, "RoundTime");
  function RoundTimeDuration(timeDuration, increment, unit, roundingMode) {
    const divisor = Call(MapPrototypeGet, NS_PER_TIME_UNIT, [unit]);
    return timeDuration.round(BigInt2(divisor) * BigInt2(increment), roundingMode);
  }
  __name(RoundTimeDuration, "RoundTimeDuration");
  function TotalTimeDuration(timeDuration, unit) {
    const divisor = Call(MapPrototypeGet, NS_PER_TIME_UNIT, [unit]);
    return timeDuration.fdiv(divisor);
  }
  __name(TotalTimeDuration, "TotalTimeDuration");
  function CompareISODate(isoDate1, isoDate2) {
    if (isoDate1.year !== isoDate2.year) return ComparisonResult(isoDate1.year - isoDate2.year);
    if (isoDate1.month !== isoDate2.month) return ComparisonResult(isoDate1.month - isoDate2.month);
    if (isoDate1.day !== isoDate2.day) return ComparisonResult(isoDate1.day - isoDate2.day);
    return 0;
  }
  __name(CompareISODate, "CompareISODate");
  function CompareTimeRecord(time1, time2) {
    if (time1.hour !== time2.hour) return ComparisonResult(time1.hour - time2.hour);
    if (time1.minute !== time2.minute) return ComparisonResult(time1.minute - time2.minute);
    if (time1.second !== time2.second) return ComparisonResult(time1.second - time2.second);
    if (time1.millisecond !== time2.millisecond) return ComparisonResult(time1.millisecond - time2.millisecond);
    if (time1.microsecond !== time2.microsecond) return ComparisonResult(time1.microsecond - time2.microsecond);
    if (time1.nanosecond !== time2.nanosecond) return ComparisonResult(time1.nanosecond - time2.nanosecond);
    return 0;
  }
  __name(CompareTimeRecord, "CompareTimeRecord");
  function CompareISODateTime(isoDateTime1, isoDateTime2) {
    const dateResult = CompareISODate(isoDateTime1.isoDate, isoDateTime2.isoDate);
    if (dateResult !== 0) return dateResult;
    return CompareTimeRecord(isoDateTime1.time, isoDateTime2.time);
  }
  __name(CompareISODateTime, "CompareISODateTime");
  function epochNsToMs(epochNanoseconds, mode) {
    const ns = bigInt(epochNanoseconds);
    let epochMilliseconds = Number2(ns / 1000000n);
    const remainder = ns % 1000000n;
    if (mode === "floor" && remainder < 0n) epochMilliseconds -= 1;
    if (mode === "ceil" && remainder > 0n) epochMilliseconds += 1;
    return epochMilliseconds;
  }
  __name(epochNsToMs, "epochNsToMs");
  function BigIntIfAvailable(wrapper) {
    return wrapper;
  }
  __name(BigIntIfAvailable, "BigIntIfAvailable");
  function ToBigInt(arg) {
    if (bigInt.isInstance(arg)) {
      return arg;
    }
    const prim = ToPrimitive(arg, Number2);
    switch (typeof prim) {
      case "undefined":
      case "object":
      case "number":
      case "symbol":
        throw new TypeError2(`cannot convert ${typeof arg} to bigint`);
      case "string":
        if (!Call(StringPrototypeMatch, prim, [/^\s*(?:[+-]?\d+\s*)?$/])) {
          throw new SyntaxError2("invalid BigInt syntax");
        }
      // eslint: no-fallthrough: false
      case "bigint":
        try {
          return bigInt(prim);
        } catch (e) {
          if (e instanceof Error2 && Call(StringPrototypeStartsWith, e.message, ["Invalid integer"])) {
            throw new SyntaxError2(e.message);
          }
          throw e;
        }
      case "boolean":
        if (prim) {
          return bigInt(1);
        } else {
          return bigInt.zero;
        }
    }
  }
  __name(ToBigInt, "ToBigInt");
  function SystemUTCEpochNanoSeconds() {
    const result = bigInt(nowNanoseconds());
    return bigInt.min(NS_MAX, bigInt.max(NS_MIN, result));
  }
  __name(SystemUTCEpochNanoSeconds, "SystemUTCEpochNanoSeconds");
  function DefaultTimeZone() {
    return localZone();
  }
  __name(DefaultTimeZone, "DefaultTimeZone");
  function ComparisonResult(value) {
    return value < 0 ? -1 : value > 0 ? 1 : value;
  }
  __name(ComparisonResult, "ComparisonResult");
  function GetOptionsObject(options) {
    if (options === void 0) return ObjectCreate(null);
    if (Type(options) === "Object") return options;
    throw new TypeError2(
      `Options parameter must be an object, not ${options === null ? "null" : `a ${typeof options}`}`
    );
  }
  __name(GetOptionsObject, "GetOptionsObject");
  function CanonicalizeCalendar(id) {
    id = ASCIILowercase(id);
    if (!Call(ArrayPrototypeIncludes, BUILTIN_CALENDAR_IDS, [id])) {
      throw new RangeError2(`invalid calendar identifier ${id}`);
    }
    switch (id) {
      case "ethiopic-amete-alem":
        return "ethioaa";
      // case 'gregorian':
      // (Skip 'gregorian'. It isn't a valid identifier as it's a single
      // subcomponent longer than 8 letters. It can only be used with the old
      // @key=value syntax.)
      case "islamicc":
        return "islamic-civil";
    }
    return id;
  }
  __name(CanonicalizeCalendar, "CanonicalizeCalendar");
  function ASCIILowercase(str) {
    return asciiLowercase(str);
  }
  __name(ASCIILowercase, "ASCIILowercase");
  function ValueOfThrows(constructorName) {
    const compareCode = constructorName === "PlainMonthDay" ? "Temporal.PlainDate.compare(obj1.toPlainDate(year), obj2.toPlainDate(year))" : `Temporal.${constructorName}.compare(obj1, obj2)`;
    throw new TypeError2(
      `Do not use built-in arithmetic operators with Temporal objects. When comparing, use ${compareCode}, not obj1 > obj2. When coercing to strings, use \`\${obj}\` or String(obj), not '' + obj. When coercing to numbers, use properties or methods of the object, not \`+obj\`. When concatenating with strings, use \`\${str}\${obj}\` or str.concat(obj), not str + obj. In React, coerce to a string before rendering a Temporal object.`
    );
  }
  __name(ValueOfThrows, "ValueOfThrows");
  var OFFSET = new RegExp(`^${offset.source}$`);
  var OFFSET_WITH_PARTS = new RegExp(`^${offsetWithParts.source}$`);

  // .bundle/polyfill/calendar.mjs
  function arrayFromSet(src) {
    const valuesIterator = Call(SetPrototypeValues, src, []);
    const result = [];
    for (; ; ) {
      const step = Call(SetIteratorPrototypeNext, valuesIterator, []);
      if (step.done) return result;
      result[result.length] = step.value;
    }
  }
  __name(arrayFromSet, "arrayFromSet");
  function calendarDateWeekOfYear(id, isoDate) {
    if (id !== "iso8601") return { week: void 0, year: void 0 };
    const calendar2 = impl[id];
    let yow = isoDate.year;
    const { dayOfWeek, dayOfYear, daysInYear } = calendar2.isoToDate(isoDate, {
      dayOfWeek: true,
      dayOfYear: true,
      daysInYear: true
    });
    const fdow = 1;
    const mdow = 4;
    var relDow = (dayOfWeek + 7 - fdow) % 7;
    var relDowJan1 = (dayOfWeek - dayOfYear + 7001 - fdow) % 7;
    var woy = MathFloor((dayOfYear - 1 + relDowJan1) / 7);
    if (7 - relDowJan1 >= mdow) {
      ++woy;
    }
    if (woy == 0) {
      const prevYearCalendar = calendar2.isoToDate(calendar2.dateAdd(isoDate, { years: -1 }, "constrain"), {
        daysInYear: true
      });
      var prevDoy = dayOfYear + prevYearCalendar.daysInYear;
      woy = weekNumber(fdow, mdow, prevDoy, dayOfWeek);
      yow--;
    } else {
      var lastDoy = daysInYear;
      if (dayOfYear >= lastDoy - 5) {
        var lastRelDow = (relDow + lastDoy - dayOfYear) % 7;
        0;
        if (6 - lastRelDow >= mdow && dayOfYear + 7 - relDow > lastDoy) {
          woy = 1;
          yow++;
        }
      }
    }
    return { week: woy, year: yow };
  }
  __name(calendarDateWeekOfYear, "calendarDateWeekOfYear");
  function CompareSurpasses(sign2, year, month, day, target) {
    if (year !== target.year) {
      if (sign2 * (year - target.year) > 0) return true;
    } else if (month !== target.month) {
      if (sign2 * (month - target.month) > 0) return true;
    } else if (day !== target.day) {
      if (sign2 * (day - target.day) > 0) return true;
    }
    return false;
  }
  __name(CompareSurpasses, "CompareSurpasses");
  function ISODateSurpasses(sign2, baseDate, years, months, isoDate2) {
    const y0 = baseDate.year + years;
    if (CompareSurpasses(sign2, y0, baseDate.month, baseDate.day, isoDate2)) return true;
    if (months === 0) return false;
    const m0 = baseDate.month + months;
    const monthsAdded = BalanceISOYearMonth(y0, m0);
    return CompareSurpasses(sign2, monthsAdded.year, monthsAdded.month, baseDate.day, isoDate2);
  }
  __name(ISODateSurpasses, "ISODateSurpasses");
  var impl = {};
  impl["iso8601"] = {
    resolveFields(fields, type) {
      if ((type === "date" || type === "year-month") && fields.year === void 0) {
        throw new TypeError2("year is required");
      }
      if ((type === "date" || type === "month-day") && fields.day === void 0) {
        throw new TypeError2("day is required");
      }
      ObjectAssign(fields, resolveNonLunisolarMonth(fields, "iso8601"));
    },
    dateToISO(fields, overflow) {
      return RegulateISODate(fields.year, fields.month, fields.day, overflow);
    },
    monthDayToISOReferenceDate(fields, overflow) {
      const referenceISOYear = 1972;
      const { month, day } = RegulateISODate(fields.year ?? referenceISOYear, fields.month, fields.day, overflow);
      return CreateISODateRecordInfallible(referenceISOYear, month, day);
    },
    extraFields() {
      return [];
    },
    fieldKeysToIgnore(keys) {
      const result = new Set();
      for (let ix = 0; ix < keys.length; ix++) {
        const key = keys[ix];
        Call(SetPrototypeAdd, result, [key]);
        if (key === "month") {
          Call(SetPrototypeAdd, result, ["monthCode"]);
        } else if (key === "monthCode") {
          Call(SetPrototypeAdd, result, ["month"]);
        }
      }
      return arrayFromSet(result);
    },
    dateAdd({ year, month, day }, { years = 0, months = 0, weeks = 0, days = 0 }, overflow) {
      year += years;
      month += months;
      ({ year, month } = BalanceISOYearMonth(year, month));
      const intermediate = RegulateISODate(year, month, day, overflow);
      days += 7 * weeks;
      return AddDaysToISODate(intermediate, days);
    },
    dateUntil(one, two, largestUnit) {
      const sign2 = -CompareISODate(one, two);
      0;
      let years = 0;
      let months = 0;
      if (largestUnit === "year" || largestUnit === "month") {
        const native = isoUntil(
          ISODateToEpochDays(one.year, one.month, one.day),
          ISODateToEpochDays(two.year, two.month, two.day),
          largestUnit === "year" ? 0 : 1
        );
        if (native !== void 0) return { years: native[0], months: native[1], weeks: native[2], days: native[3] };
        let candidateYears = two.year - one.year;
        if (candidateYears !== 0) candidateYears -= sign2;
        while (!ISODateSurpasses(sign2, one, candidateYears, 0, two)) {
          years = candidateYears;
          candidateYears += sign2;
        }
        let candidateMonths = sign2;
        while (!ISODateSurpasses(sign2, one, years, candidateMonths, two)) {
          months = candidateMonths;
          candidateMonths += sign2;
        }
        if (largestUnit === "month") {
          months += years * 12;
          years = 0;
        }
      }
      const intermediate = BalanceISOYearMonth(one.year + years, one.month + months);
      const constrained = ConstrainISODate(intermediate.year, intermediate.month, one.day);
      let weeks = 0;
      let days = ISODateToEpochDays(two.year, two.month, two.day) - ISODateToEpochDays(constrained.year, constrained.month, constrained.day);
      if (largestUnit === "week") {
        weeks = MathTrunc(days / 7);
        days %= 7;
      }
      return { years, months, weeks, days };
    },
    isoToDate({ year, month, day }, requestedFields) {
      const date = {
        era: void 0,
        eraYear: void 0,
        year,
        month,
        day,
        daysInWeek: 7,
        monthsInYear: 12
      };
      if (requestedFields.monthCode) date.monthCode = CreateMonthCode(month, false);
      if (requestedFields.dayOfWeek) {
        const shiftedMonth = month + (month < 3 ? 10 : -2);
        const shiftedYear = year - (month < 3 ? 1 : 0);
        const century = MathFloor(shiftedYear / 100);
        const yearInCentury = shiftedYear - century * 100;
        const monthTerm = MathFloor(2.6 * shiftedMonth - 0.2);
        const yearTerm = yearInCentury + MathFloor(yearInCentury / 4);
        const centuryTerm = MathFloor(century / 4) - 2 * century;
        const dow = (day + monthTerm + yearTerm + centuryTerm) % 7;
        date.dayOfWeek = dow + (dow <= 0 ? 7 : 0);
      }
      if (requestedFields.dayOfYear) {
        let days = day;
        for (let m = month - 1; m > 0; m--) {
          days += ISODaysInMonth(year, m);
        }
        date.dayOfYear = days;
      }
      if (requestedFields.weekOfYear) date.weekOfYear = calendarDateWeekOfYear("iso8601", { year, month, day });
      if (requestedFields.daysInMonth) date.daysInMonth = ISODaysInMonth(year, month);
      if (requestedFields.daysInYear || requestedFields.inLeapYear) {
        date.inLeapYear = LeapYear(year);
        date.daysInYear = date.inLeapYear ? 366 : 365;
      }
      return date;
    }
  };
  var monthCodeInfo = {
    chinese: {
      additionalMonths: ["M01L", "M02L", "M03L", "M04L", "M05L", "M06L", "M07L", "M08L", "M09L", "M10L", "M11L", "M12L"]
    },
    coptic: {
      additionalMonths: ["M13"],
      cycleInfo: { years: 1, months: 13 }
    },
    dangi: {
      additionalMonths: ["M01L", "M02L", "M03L", "M04L", "M05L", "M06L", "M07L", "M08L", "M09L", "M10L", "M11L", "M12L"]
    },
    ethioaa: {
      additionalMonths: ["M13"],
      cycleInfo: { years: 1, months: 13 }
    },
    ethiopic: {
      additionalMonths: ["M13"],
      cycleInfo: { years: 1, months: 13 }
    },
    hebrew: {
      additionalMonths: ["M05L"],
      // Metonic cycle: 7 leap years every 19 years
      cycleInfo: { years: 19, months: 19 * 12 + 7 }
    }
  };
  function IsValidMonthCodeForCalendar(calendar2, monthCode) {
    const { monthNumber, isLeapMonth } = ParseMonthCode(monthCode);
    if (!isLeapMonth && monthNumber >= 1 && monthNumber <= 12) return true;
    if (!ObjectHasOwn(monthCodeInfo, calendar2)) return false;
    return Call(ArrayPrototypeIncludes, monthCodeInfo[calendar2].additionalMonths, [monthCode]);
  }
  __name(IsValidMonthCodeForCalendar, "IsValidMonthCodeForCalendar");
  function resolveNonLunisolarMonth(calendarDate, calendar2, overflow = void 0) {
    let { month, monthCode } = calendarDate;
    if (monthCode === void 0) {
      if (month === void 0) throw new TypeError2("Either month or monthCode are required");
      const monthsPerYear = 12 + (ObjectHasOwn(monthCodeInfo, calendar2) ? monthCodeInfo[calendar2].additionalMonths.length : 0);
      if (overflow === "reject") RejectToRange(month, 1, monthsPerYear);
      if (overflow === "constrain") month = ConstrainToRange(month, 1, monthsPerYear);
      monthCode = CreateMonthCode(month, false);
    } else {
      if (!IsValidMonthCodeForCalendar(calendar2, monthCode)) {
        throw new RangeError2(`Invalid monthCode: ${monthCode} does not exist in calendar ${calendar2}`);
      }
      const { monthNumber } = ParseMonthCode(monthCode);
      if (month !== void 0 && month !== monthNumber) {
        throw new RangeError2(`monthCode ${monthCode} and month ${month} must match if both are present`);
      }
      month = monthNumber;
    }
    return { ...calendarDate, month, monthCode };
  }
  __name(resolveNonLunisolarMonth, "resolveNonLunisolarMonth");
  function weekNumber(firstDayOfWeek, minimalDaysInFirstWeek, desiredDay, dayOfWeek) {
    var periodStartDayOfWeek = (dayOfWeek - firstDayOfWeek - desiredDay + 1) % 7;
    if (periodStartDayOfWeek < 0) periodStartDayOfWeek += 7;
    var weekNo = MathFloor((desiredDay + periodStartDayOfWeek - 1) / 7);
    if (7 - periodStartDayOfWeek >= minimalDaysInFirstWeek) {
      ++weekNo;
    }
    return weekNo;
  }
  __name(weekNumber, "weekNumber");
  var eraInfoEntries = {
    buddhist: ObjectEntries({
      be: {}
    }),
    coptic: ObjectEntries({
      am: {}
    }),
    ethioaa: ObjectEntries({
      aa: { aliases: ["mundi"] }
    }),
    ethiopic: ObjectEntries({
      am: { aliases: ["incar"] },
      aa: { aliases: ["mundi"] }
    }),
    gregory: ObjectEntries({
      ce: { aliases: ["ad"] },
      bce: { aliases: ["bc"] }
    }),
    hebrew: ObjectEntries({
      am: {}
    }),
    indian: ObjectEntries({
      shaka: {}
    }),
    "islamic-civil": ObjectEntries({
      ah: {},
      bh: {}
    }),
    "islamic-tbla": ObjectEntries({
      ah: {},
      bh: {}
    }),
    "islamic-umalqura": ObjectEntries({
      ah: {},
      bh: {}
    }),
    japanese: ObjectEntries({
      reiwa: {},
      heisei: {},
      showa: {},
      taisho: {},
      meiji: {},
      ce: { aliases: ["ad"] },
      bce: { aliases: ["bc"] }
    }),
    persian: ObjectEntries({
      ap: {}
    }),
    roc: ObjectEntries({
      roc: { aliases: ["minguo"] },
      broc: { aliases: ["before-roc", "minguo-qian"] }
    })
  };
  function CalendarSupportsEra(calendar2) {
    return ObjectHasOwn(eraInfoEntries, calendar2);
  }
  __name(CalendarSupportsEra, "CalendarSupportsEra");
  function CanonicalizeEraInCalendar(calendar2, era) {
    const entries = eraInfoEntries[calendar2];
    for (let ix = 0; ix < entries.length; ix++) {
      const canonicalName = entries[ix][0];
      if (era === canonicalName) return era;
      const info = entries[ix][1];
      if (info.aliases && Call(ArrayPrototypeIncludes, info.aliases, [era])) return canonicalName;
    }
    return void 0;
  }
  __name(CanonicalizeEraInCalendar, "CanonicalizeEraInCalendar");
  var ERA_NAMES = [
    "ce",
    "bce",
    "be",
    "am",
    "aa",
    "shaka",
    "ap",
    "ah",
    "bh",
    "roc",
    "broc",
    "meiji",
    "taisho",
    "showa",
    "heisei",
    "reiwa"
  ];
  var UNIT_CODES = { year: 0, month: 1, week: 2, day: 3 };
  function isoFromEpochDays(epochDays) {
    const z = epochDays + 719468;
    const era = MathFloor(z / 146097);
    const doe = z - era * 146097;
    const yoe = MathFloor((doe - MathFloor(doe / 1460) + MathFloor(doe / 36524) - MathFloor(doe / 146096)) / 365);
    const doy = doe - (365 * yoe + MathFloor(yoe / 4) - MathFloor(yoe / 100));
    const mp = MathFloor((5 * doy + 2) / 153);
    const day = doy - MathFloor((153 * mp + 2) / 5) + 1;
    const month = mp < 10 ? mp + 3 : mp - 9;
    const year = yoe + era * 400 + (month <= 2 ? 1 : 0);
    return { year, month, day };
  }
  __name(isoFromEpochDays, "isoFromEpochDays");
  function epochDaysOf(isoDate) {
    return ISODateToEpochDays(isoDate.year, isoDate.month, isoDate.day);
  }
  __name(epochDaysOf, "epochDaysOf");
  function nativeFailure(result, what) {
    if (result === "month") return new RangeError2(`${what}: month out of range`);
    if (result === "day") return new RangeError2(`${what}: day out of range`);
    return new RangeError2(`${what}: date outside the supported range`);
  }
  __name(nativeFailure, "nativeFailure");
  function nativeDays(result, what) {
    if (typeof result !== "number") throw nativeFailure(result, what);
    return result;
  }
  __name(nativeDays, "nativeDays");
  var nativeDateCache = new Map2();
  var nativeDateCacheSize = 0;
  function nativeDate(kind, epochDays) {
    const key = kind * 1e9 + epochDays;
    let date = Call(MapPrototypeGet, nativeDateCache, [key]);
    if (date !== void 0) return date;
    const result = calendar("calDate", kind, epochDays);
    if (typeof result !== "string" || result === "month" || result === "day" || result === "range") {
      throw nativeFailure(result, "date");
    }
    const p = Call(StringPrototypeSplit, result, [","]);
    const era = +p[5];
    date = {
      year: +p[0],
      month: +p[1],
      monthNumber: +p[2],
      leap: p[3] === "1",
      day: +p[4],
      era: era < 0 ? void 0 : ERA_NAMES[era],
      eraYear: era < 0 ? void 0 : +p[6],
      dayOfYear: +p[7],
      daysInMonth: +p[8],
      daysInYear: +p[9],
      monthsInYear: +p[10],
      inLeapYear: p[11] === "1"
    };
    if (nativeDateCacheSize >= 4096) {
      Call(MapPrototypeClear, nativeDateCache, []);
      nativeDateCacheSize = 0;
    }
    Call(MapPrototypeSet, nativeDateCache, [key, date]);
    nativeDateCacheSize++;
    return date;
  }
  __name(nativeDate, "nativeDate");
  function makeNativeImpl(id) {
    const kind = calendar("calendar", id);
    const supportsEra = CalendarSupportsEra(id);
    const lunisolar = id === "hebrew" || id === "chinese" || id === "dangi";
    const erasBeginMidYear = id === "japanese";
    return {
      id,
      kind,
      extraFields(fields) {
        if (supportsEra && Call(ArrayPrototypeIncludes, fields, ["year"])) {
          return ["era", "eraYear"];
        }
        return [];
      },
      resolveFields(fields, type) {
        if ((type === "date" || type === "year-month") && fields.year === void 0) {
          if (!supportsEra) {
            throw new TypeError2("year is required");
          } else if (fields.era === void 0 || fields.eraYear === void 0) {
            throw new TypeError2("year (or era and eraYear) are required");
          }
        }
        if ((type === "date" || type === "month-day") && fields.day === void 0) {
          throw new TypeError2("day is required");
        }
        if (type === "month-day" && fields.month !== void 0 && fields.year === void 0) {
          if (!supportsEra) {
            throw new TypeError2("when month is present, year is required");
          } else if (fields.era === void 0 || fields.eraYear === void 0) {
            throw new TypeError2("when month is present, year (or era and eraYear) are required");
          }
        }
        if (fields.month === void 0 && fields.monthCode === void 0) {
          throw new TypeError2("Either month or monthCode are required");
        }
        if (supportsEra) {
          if (fields.era === void 0 !== (fields.eraYear === void 0)) {
            throw new TypeError2("era and eraYear must be provided together");
          }
          if (fields.era !== void 0) {
            const era = CanonicalizeEraInCalendar(id, fields.era);
            if (era === void 0) throw new RangeError2(`era ${fields.era} is not valid for calendar ${id}`);
            const year = calendar(
              "calYearOfEra",
              kind,
              Call(ArrayPrototypeIndexOf, ERA_NAMES, [era]),
              fields.eraYear
            );
            if (year === void 0) throw new RangeError2(`eraYear ${fields.eraYear} is out of range`);
            if (fields.year !== void 0 && fields.year !== year) {
              throw new RangeError2(`year ${fields.year} does not match era ${era} and eraYear ${fields.eraYear}`);
            }
            fields.year = year;
          }
        }
        if (fields.monthCode !== void 0) {
          if (!IsValidMonthCodeForCalendar(id, fields.monthCode)) {
            throw new RangeError2(`Invalid monthCode: ${fields.monthCode} does not exist in calendar ${id}`);
          }
          if (fields.month !== void 0) {
            const { monthNumber, isLeapMonth } = ParseMonthCode(fields.monthCode);
            let month = monthNumber;
            if (lunisolar) {
              month = 0;
              if (fields.year !== void 0) {
                const found = calendar("calMonth", kind, fields.year, monthNumber, isLeapMonth ? 1 : 0);
                if (found === void 0) throw new RangeError2(`year ${fields.year} is out of range`);
                month = found;
              }
            }
            if (month !== 0 && month !== fields.month) {
              throw new RangeError2(`monthCode ${fields.monthCode} and month ${fields.month} must match if both are present`);
            }
          }
        }
      },
      dateToISO(fields, overflow) {
        return isoFromEpochDays(this.epochDaysFromFields(fields, overflow));
      },
      epochDaysFromFields(fields, overflow) {
        const constrain = overflow === "reject" ? 0 : 1;
        if (fields.monthCode !== void 0) {
          const { monthNumber, isLeapMonth } = ParseMonthCode(fields.monthCode);
          const result2 = calendar(
            "calFromCode",
            kind,
            fields.year,
            monthNumber,
            isLeapMonth ? 1 : 0,
            fields.day,
            constrain
          );
          return nativeDays(result2, `${id} date`);
        }
        const result = calendar("calFromFields", kind, fields.year, fields.month, fields.day, constrain);
        return nativeDays(result, `${id} date`);
      },
      monthDayToISOReferenceDate(fields, overflow) {
        let monthNumber, isLeapMonth, day;
        if (fields.year !== void 0) {
          const date = nativeDate(kind, this.epochDaysFromFields(fields, overflow));
          monthNumber = date.monthNumber;
          isLeapMonth = date.leap;
          day = date.day;
        } else {
          ({ monthNumber, isLeapMonth } = ParseMonthCode(fields.monthCode));
          day = fields.day;
        }
        const constrain = overflow === "reject" ? 0 : 1;
        const result = calendar("calMonthDay", kind, monthNumber, isLeapMonth ? 1 : 0, day, constrain);
        if (result === void 0) {
          throw new RangeError2(`no reference year for ${CreateMonthCode(monthNumber, isLeapMonth)}-${day} in ${id}`);
        }
        return isoFromEpochDays(result);
      },
      fieldKeysToIgnore(keys) {
        const result = new Set();
        for (let ix = 0; ix < keys.length; ix++) {
          const key = keys[ix];
          Call(SetPrototypeAdd, result, [key]);
          switch (key) {
            case "era":
              Call(SetPrototypeAdd, result, ["eraYear"]);
              Call(SetPrototypeAdd, result, ["year"]);
              break;
            case "eraYear":
              Call(SetPrototypeAdd, result, ["era"]);
              Call(SetPrototypeAdd, result, ["year"]);
              break;
            case "year":
              Call(SetPrototypeAdd, result, ["era"]);
              Call(SetPrototypeAdd, result, ["eraYear"]);
              break;
            case "month":
              Call(SetPrototypeAdd, result, ["monthCode"]);
              if (erasBeginMidYear) {
                Call(SetPrototypeAdd, result, ["era"]);
                Call(SetPrototypeAdd, result, ["eraYear"]);
              }
              break;
            case "monthCode":
              Call(SetPrototypeAdd, result, ["month"]);
              if (erasBeginMidYear) {
                Call(SetPrototypeAdd, result, ["era"]);
                Call(SetPrototypeAdd, result, ["eraYear"]);
              }
              break;
            case "day":
              if (erasBeginMidYear) {
                Call(SetPrototypeAdd, result, ["era"]);
                Call(SetPrototypeAdd, result, ["eraYear"]);
              }
              break;
          }
        }
        return arrayFromSet(result);
      },
      dateAdd(isoDate, { years = 0, months = 0, weeks = 0, days = 0 }, overflow) {
        const constrain = overflow === "reject" ? 0 : 1;
        const result = calendar(
          "calAdd",
          kind,
          epochDaysOf(isoDate),
          years,
          months,
          weeks * 7 + days,
          constrain
        );
        return isoFromEpochDays(nativeDays(result, `${id} date arithmetic`));
      },
      dateUntil(one, two, largestUnit) {
        if (largestUnit === "week" || largestUnit === "day") {
          let weeks = 0;
          let days = epochDaysOf(two) - epochDaysOf(one);
          if (largestUnit === "week") {
            weeks = MathTrunc(days / 7);
            days %= 7;
          }
          return { years: 0, months: 0, weeks, days };
        }
        const result = calendar("calUntil", kind, epochDaysOf(one), epochDaysOf(two), UNIT_CODES[largestUnit]);
        if (typeof result !== "string" || result === "range") throw nativeFailure(result, `${id} difference`);
        const p = Call(StringPrototypeSplit, result, [","]);
        return { years: +p[0], months: +p[1], weeks: +p[2], days: +p[3] };
      },
      isoToDate(isoDate, requestedFields) {
        const date = nativeDate(kind, epochDaysOf(isoDate));
        const result = {
          era: date.era,
          eraYear: date.eraYear,
          year: date.year,
          month: date.month,
          monthCode: CreateMonthCode(date.monthNumber, date.leap),
          day: date.day,
          daysInWeek: 7,
          dayOfYear: date.dayOfYear,
          daysInMonth: date.daysInMonth,
          daysInYear: date.daysInYear,
          monthsInYear: date.monthsInYear,
          inLeapYear: date.inLeapYear
        };
        if (requestedFields.dayOfWeek) {
          result.dayOfWeek = impl["iso8601"].isoToDate(isoDate, { dayOfWeek: true }).dayOfWeek;
        }
        if (requestedFields.weekOfYear) result.weekOfYear = calendarDateWeekOfYear(id, isoDate);
        return result;
      }
    };
  }
  __name(makeNativeImpl, "makeNativeImpl");
  impl["hebrew"] = makeNativeImpl("hebrew");
  impl["islamic-umalqura"] = makeNativeImpl("islamic-umalqura");
  impl["islamic-tbla"] = makeNativeImpl("islamic-tbla");
  impl["islamic-civil"] = makeNativeImpl("islamic-civil");
  impl["islamicc"] = makeNativeImpl("islamic-civil");
  impl["persian"] = makeNativeImpl("persian");
  impl["ethiopic"] = makeNativeImpl("ethiopic");
  impl["ethioaa"] = makeNativeImpl("ethioaa");
  impl["coptic"] = makeNativeImpl("coptic");
  impl["chinese"] = makeNativeImpl("chinese");
  impl["dangi"] = makeNativeImpl("dangi");
  impl["roc"] = makeNativeImpl("roc");
  impl["indian"] = makeNativeImpl("indian");
  impl["buddhist"] = makeNativeImpl("buddhist");
  impl["japanese"] = makeNativeImpl("japanese");
  impl["gregory"] = makeNativeImpl("gregory");
  function calendarImpl(calendar2) {
    return impl[calendar2];
  }
  __name(calendarImpl, "calendarImpl");
  DefineIntrinsic("calendarImpl", calendarImpl);

  // .bundle/engine_intl.mjs
  var handshake = globalThis.__intlTemporal;
  delete globalThis.__intlTemporal;
  var engine;
  function connect(api) {
    if (handshake !== void 0) engine = handshake(api);
  }
  __name(connect, "connect");
  function present() {
    return handshake !== void 0;
  }
  __name(present, "present");
  function available() {
    return engine !== void 0;
  }
  __name(available, "available");
  function localeString(item, locales, options) {
    return engine(item, locales, options);
  }
  __name(localeString, "localeString");

  // .bundle/polyfill/intl.mjs
  var intl_exports = {};
  __export(intl_exports, {
    CreateDateTimeFormat: () => CreateDateTimeFormat,
    DateTimeFormat: () => DateTimeFormat,
    ModifiedIntlDurationFormatPrototypeFormat: () => ModifiedIntlDurationFormatPrototypeFormat
  });
  var DATE = Symbol2("date");
  var YM = Symbol2("ym");
  var MD = Symbol2("md");
  var TIME_FMT = Symbol2("time");
  var DATETIME = Symbol2("datetime");
  var INST = Symbol2("instant");
  var TZ_CANONICAL = Symbol2("timezone-canonical");
  var TZ_ORIGINAL = Symbol2("timezone-original");
  var CAL_ID = Symbol2("calendar-id");
  var LOCALE = Symbol2("locale");
  var OPTIONS = Symbol2("options");
  function getSlotLazy(obj, slot) {
    let val = GetSlot(obj, slot);
    if (typeof val === "function") {
      val = new IntlDateTimeFormat(GetSlot(obj, LOCALE), val(GetSlot(obj, OPTIONS)));
      SetSlot(obj, slot, val);
    }
    return val;
  }
  __name(getSlotLazy, "getSlotLazy");
  function findPart(parts, expectedType) {
    for (let ix = 0; ix < parts.length; ix++) {
      if (parts[ix].type === expectedType) return parts[ix].value;
    }
    assertNotReached("findPart() should only be used when the part is expected");
  }
  __name(findPart, "findPart");
  function adjustRenderedDay(polyfilledFormatter, realFormatter, originalEpochMs, renderedValue, dayAdjust) {
    if (dayAdjust === 0) return renderedValue;
    let day = +renderedValue;
    if (!NumberIsNaN(day)) return String2(day - dayAdjust);
    const options = Call(IntlDateTimeFormatPrototypeResolvedOptions, realFormatter, []);
    const originalNumberingSystem = options.numberingSystem;
    options.numberingSystem = "latn";
    const parseableFormatter = new IntlDateTimeFormat("en", options);
    const parseableParts = Call(IntlDateTimeFormatPrototypeFormatToParts, parseableFormatter, [originalEpochMs]);
    const parseableDay = findPart(parseableParts, "day");
    day = +parseableDay;
    const numberFormatter = new IntlNumberFormat(GetSlot(polyfilledFormatter, LOCALE), {
      numberingSystem: originalNumberingSystem
    });
    const boundFormat = Call(IntlNumberFormatPrototypeGetFormat, numberFormatter, []);
    return Call(boundFormat, numberFormatter, [day - dayAdjust]);
  }
  __name(adjustRenderedDay, "adjustRenderedDay");
  function adjustRenderedWeekday(polyfilledFormatter, realFormatter, originalEpochMs, renderedValue, dayAdjust) {
    if (dayAdjust === 0) return renderedValue;
    const options = Call(IntlDateTimeFormatPrototypeResolvedOptions, realFormatter, []);
    const zdt = CreateTemporalZonedDateTime(bigInt(originalEpochMs) * 1000000n, options.timeZone);
    options.timeZone = "UTC";
    const weekdayFormatter = new IntlDateTimeFormat(GetSlot(polyfilledFormatter, LOCALE), options);
    const weekdayParts = Call(IntlDateTimeFormatPrototypeFormatToParts, weekdayFormatter, [
      (zdt.dayOfWeek - dayAdjust - 4) * MILLISECONDS_PER_DAY
    ]);
    return findPart(weekdayParts, "weekday");
  }
  __name(adjustRenderedWeekday, "adjustRenderedWeekday");
  function internalCreateDateTimeFormat(dtf, locale, options, required) {
    const hasOptions = typeof options !== "undefined";
    if (hasOptions) {
      const props = [
        ["localeMatcher", "string", ["lookup", "best fit"]],
        ["calendar", "string", null],
        ["numberingSystem", "string", null],
        ["hour12", "boolean"],
        ["hourCycle", "string", ["h11", "h12", "h23", "h24"]],
        ["timeZone", "string", null],
        ["weekday", "string", ["narrow", "short", "long"]],
        ["era", "string", ["narrow", "short", "long"]],
        ["year", "string", ["2-digit", "numeric"]],
        ["month", "string", ["2-digit", "numeric", "narrow", "short", "long"]],
        ["day", "string", ["2-digit", "numeric"]],
        ["dayPeriod", "string", ["narrow", "short", "long"]],
        ["hour", "string", ["2-digit", "numeric"]],
        ["minute", "string", ["2-digit", "numeric"]],
        ["second", "string", ["2-digit", "numeric"]],
        ["fractionalSecondDigits", "number", 1, 3],
        ["timeZoneName", "string", ["short", "long", "shortOffset", "longOffset", "shortGeneric", "longGeneric"]],
        ["formatMatcher", "string", ["basic", "best fit"]],
        ["dateStyle", "string", ["full", "long", "medium", "short"]],
        ["timeStyle", "string", ["full", "long", "medium", "short"]]
      ];
      options = ToObject(options);
      const newOptions = ObjectCreate(null);
      for (let i = 0; i < props.length; i++) {
        const entry = props[i];
        const prop = entry[0];
        let value = options[prop];
        if (value !== void 0) {
          const conversionHint = entry[1];
          switch (conversionHint) {
            case "string":
              {
                value = ToString(value);
                const allowed = entry[2];
                if (allowed !== null && !Call(ArrayPrototypeIncludes, allowed, [value])) {
                  throw new RangeError(`Value ${value} out of range for Intl.DateTimeFormat options property ${prop}`);
                }
              }
              break;
            case "number":
              {
                value = ToNumber(value);
                const minimum = entry[2];
                const maximum = entry[3];
                if (!NumberIsFinite(value) || value < minimum || value > maximum) {
                  throw new RangeError(`${prop} value is out of range`);
                }
              }
              break;
            case "boolean":
          }
          newOptions[prop] = value;
        }
      }
      options = newOptions;
    } else {
      options = ObjectCreate(null);
    }
    let original = new IntlDateTimeFormat(locale, options);
    let ro = Call(IntlDateTimeFormatPrototypeResolvedOptions, original, []);
    const fallbacks = [
      ["islamic", "islamic-tbla"],
      ["islamic-rgsa", "islamic-umalqura"]
    ];
    for (let ix = 0; ix < fallbacks.length; ix++) {
      const id = fallbacks[ix][0];
      const substitute = fallbacks[ix][1];
      if (ro.calendar === id) {
        options.calendar = substitute;
        warn(
          `"${id}" calendar ID does not specify the calendar algorithm. "${substitute}" was used. Please specify one of "islamic-umalqura", "islamic-tbla", or "islamic-civil" explicitly.`
        );
        original = new IntlDateTimeFormat(locale, options);
        ro = Call(IntlDateTimeFormatPrototypeResolvedOptions, original, []);
      }
    }
    CreateSlots(dtf);
    if (hasOptions) {
      const clonedResolved = ObjectAssign(ObjectCreate(null), ro);
      for (const prop in clonedResolved) {
        if (!HasOwnProperty(options, prop)) delete clonedResolved[prop];
      }
      clonedResolved.hour12 = options.hour12;
      clonedResolved.hourCycle = options.hourCycle;
      SetSlot(dtf, OPTIONS, clonedResolved);
    } else {
      SetSlot(dtf, OPTIONS, options);
    }
    SetSlot(dtf, LOCALE, ro.locale);
    SetSlot(dtf, ORIGINAL, original);
    SetSlot(dtf, TZ_CANONICAL, ro.timeZone);
    SetSlot(dtf, CAL_ID, ro.calendar);
    if (options.dateStyle !== void 0 || options.timeStyle !== void 0) {
      if (options.dateStyle !== void 0) {
        if (required === "time") {
          throw new TypeError2("toLocaleString of Temporal.PlainTime does not support dateStyle option");
        }
        SetSlot(dtf, DATE, dateAmend);
        SetSlot(dtf, YM, yearMonthAmend);
        SetSlot(dtf, MD, monthDayAmend);
      } else {
        SetSlot(dtf, DATE, null);
        SetSlot(dtf, YM, null);
        SetSlot(dtf, MD, null);
      }
      if (options.timeStyle !== void 0) {
        if (required === "date") {
          throw new TypeError2("toLocaleString of a Temporal date type does not support timeStyle option");
        }
        SetSlot(dtf, TIME_FMT, timeAmend);
      } else {
        SetSlot(dtf, TIME_FMT, null);
      }
    } else {
      SetSlot(dtf, DATE, dateAmend);
      SetSlot(dtf, YM, yearMonthAmend);
      SetSlot(dtf, MD, monthDayAmend);
      SetSlot(dtf, TIME_FMT, timeAmend);
    }
    SetSlot(dtf, DATETIME, datetimeAmend);
    SetSlot(dtf, INST, instantAmend);
    const timeZoneOption = hasOptions ? options.timeZone : void 0;
    if (timeZoneOption === void 0) {
      SetSlot(dtf, TZ_ORIGINAL, ro.timeZone);
    } else {
      const id = ToString(timeZoneOption);
      if (id.startsWith("\u2212")) {
        throw new RangeError("Unicode minus (U+2212) is not supported in time zone offsets");
      }
      SetSlot(dtf, TZ_ORIGINAL, ToTemporalTimeZoneIdentifier(id));
    }
  }
  __name(internalCreateDateTimeFormat, "internalCreateDateTimeFormat");
  var DateTimeFormatImpl = class {
    static {
      __name(this, "DateTimeFormatImpl");
    }
    constructor(locales = void 0, options = void 0) {
      internalCreateDateTimeFormat(this, locales, options, "any");
    }
    get format() {
      if (!HasSlot(this, ORIGINAL)) throw new TypeError2("invalid receiver");
      const boundFormat = /* @__PURE__ */ __name((...args) => Call(format2, this, args), "boundFormat");
      ObjectDefineProperties(boundFormat, {
        length: { value: 1, enumerable: false, writable: false, configurable: true },
        name: { value: "", enumerable: false, writable: false, configurable: true }
      });
      return boundFormat;
    }
    formatRange(a, b) {
      if (!HasSlot(this, ORIGINAL)) throw new TypeError2("invalid receiver");
      return Call(formatRange, this, [a, b]);
    }
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    formatToParts(datetime, ...rest) {
      if (!HasSlot(this, ORIGINAL)) throw new TypeError2("invalid receiver");
      const args = Call(ArrayPrototypeSlice, arguments, []);
      return Call(formatToParts, this, args);
    }
    formatRangeToParts(a, b) {
      if (!HasSlot(this, ORIGINAL)) throw new TypeError2("invalid receiver");
      return Call(formatRangeToParts, this, [a, b]);
    }
    resolvedOptions() {
      if (!HasSlot(this, ORIGINAL)) throw new TypeError2("invalid receiver");
      return Call(resolvedOptions, this, []);
    }
  };
  if (!("formatToParts" in IntlDateTimeFormat.prototype)) {
    delete DateTimeFormatImpl.prototype.formatToParts;
  }
  if (!("formatRangeToParts" in IntlDateTimeFormat.prototype)) {
    delete DateTimeFormatImpl.prototype.formatRangeToParts;
  }
  function DateTimeFormat(locales = void 0, options = void 0) {
    return new DateTimeFormatImpl(locales, options);
  }
  __name(DateTimeFormat, "DateTimeFormat");
  DateTimeFormatImpl.prototype.constructor = DateTimeFormat;
  ObjectDefineProperty(DateTimeFormat, "prototype", {
    value: DateTimeFormatImpl.prototype,
    writable: false,
    enumerable: false,
    configurable: false
  });
  DateTimeFormat.supportedLocalesOf = IntlDateTimeFormat.supportedLocalesOf;
  MakeIntrinsicClass(DateTimeFormat, "Intl.DateTimeFormat");
  function CreateDateTimeFormat(locales, options, required) {
    const instance = Object.create(DateTimeFormat.prototype);
    internalCreateDateTimeFormat(instance, locales, options, required);
    return instance;
  }
  __name(CreateDateTimeFormat, "CreateDateTimeFormat");
  function resolvedOptions() {
    const resolved = Call(IntlDateTimeFormatPrototypeResolvedOptions, GetSlot(this, ORIGINAL), []);
    resolved.timeZone = GetSlot(this, TZ_ORIGINAL);
    return resolved;
  }
  __name(resolvedOptions, "resolvedOptions");
  function format2(datetime, ...rest) {
    let { epochNs, formatter, dayAdjust = 0 } = extractOverrides(datetime, this);
    let formatArgs;
    if (formatter) {
      formatArgs = [epochNsToMs(epochNs, "floor")];
    } else {
      formatter = GetSlot(this, ORIGINAL);
      formatArgs = Call(ArrayPrototypeSlice, arguments, []);
    }
    if (dayAdjust === 0) {
      const boundFormat = Call(IntlDateTimeFormatPrototypeGetFormat, formatter, []);
      return Call(boundFormat, formatter, formatArgs);
    }
    const parts = Call(IntlDateTimeFormatPrototypeFormatToParts, formatter, formatArgs);
    let result = "";
    for (let ix = 0; ix < parts.length; ix++) {
      const { type, value } = parts[ix];
      if (type === "day") {
        result += adjustRenderedDay(this, formatter, formatArgs[0], value, dayAdjust);
      } else if (type === "weekday") {
        result += adjustRenderedWeekday(this, formatter, formatArgs[0], value, dayAdjust);
      } else {
        result += value;
      }
    }
    return result;
  }
  __name(format2, "format");
  function formatToParts(datetime, ...rest) {
    let { epochNs, formatter, dayAdjust = 0 } = extractOverrides(datetime, this);
    let formatArgs;
    if (formatter) {
      formatArgs = [epochNsToMs(epochNs, "floor")];
    } else {
      formatter = GetSlot(this, ORIGINAL);
      formatArgs = Call(ArrayPrototypeSlice, arguments, []);
    }
    const parts = Call(IntlDateTimeFormatPrototypeFormatToParts, formatter, formatArgs);
    if (dayAdjust !== 0) {
      for (let ix = 0; ix < parts.length; ix++) {
        const { type, value } = parts[ix];
        if (type === "day") {
          parts[ix].value = adjustRenderedDay(this, formatter, formatArgs[0], value, dayAdjust);
        } else if (type === "weekday") {
          parts[ix].value = adjustRenderedWeekday(this, formatter, formatArgs[0], value, dayAdjust);
        }
      }
    }
    return parts;
  }
  __name(formatToParts, "formatToParts");
  function formatRange(a, b) {
    if (a === void 0 || b === void 0) {
      throw new TypeError2("Intl.DateTimeFormat.formatRange requires two values");
    }
    a = toDateTimeFormattable(a);
    b = toDateTimeFormattable(b);
    let formatArgs = [a, b];
    let formatter;
    let aDayAdjust = 0;
    let bDayAdjust = 0;
    if (isFormattableTemporalObject(a) || isFormattableTemporalObject(b)) {
      if (!sameTemporalType(a, b)) {
        throw new TypeError2("Intl.DateTimeFormat.formatRange accepts two values of the same type");
      }
      const aRecord = extractOverrides(a, this);
      const bRecord = extractOverrides(b, this);
      0;
      formatter = aRecord.formatter;
      formatArgs = [epochNsToMs(aRecord.epochNs, "floor"), epochNsToMs(bRecord.epochNs, "floor")];
      aDayAdjust = aRecord.dayAdjust ?? 0;
      bDayAdjust = bRecord.dayAdjust ?? 0;
    } else {
      formatter = GetSlot(this, ORIGINAL);
    }
    if (aDayAdjust !== 0 || bDayAdjust !== 0) {
      const parts = Call(IntlDateTimeFormatPrototypeFormatRangeToParts, formatter, formatArgs);
      let result = "";
      for (let ix = 0; ix < parts.length; ix++) {
        const { type, value, source } = parts[ix];
        const isStart = source === "startRange";
        if (type === "day") {
          result += adjustRenderedDay(
            this,
            formatter,
            formatArgs[isStart ? 0 : 1],
            value,
            isStart ? aDayAdjust : bDayAdjust
          );
        } else if (type === "weekday") {
          result += adjustRenderedWeekday(
            this,
            formatter,
            formatArgs[isStart ? 0 : 1],
            value,
            isStart ? aDayAdjust : bDayAdjust
          );
        } else {
          result += value;
        }
      }
      return result;
    }
    return Call(IntlDateTimeFormatPrototypeFormatRange, formatter, formatArgs);
  }
  __name(formatRange, "formatRange");
  function formatRangeToParts(a, b) {
    if (a === void 0 || b === void 0) {
      throw new TypeError2("Intl.DateTimeFormat.formatRange requires two values");
    }
    a = toDateTimeFormattable(a);
    b = toDateTimeFormattable(b);
    let formatArgs = [a, b];
    let formatter;
    let aDayAdjust = 0;
    let bDayAdjust = 0;
    if (isFormattableTemporalObject(a) || isFormattableTemporalObject(b)) {
      if (!sameTemporalType(a, b)) {
        throw new TypeError2("Intl.DateTimeFormat.formatRangeToParts accepts two values of the same type");
      }
      const aRecord = extractOverrides(a, this);
      const bRecord = extractOverrides(b, this);
      0;
      formatter = aRecord.formatter;
      formatArgs = [epochNsToMs(aRecord.epochNs, "floor"), epochNsToMs(bRecord.epochNs, "floor")];
      aDayAdjust = aRecord.dayAdjust ?? 0;
      bDayAdjust = bRecord.dayAdjust ?? 0;
    } else {
      formatter = GetSlot(this, ORIGINAL);
    }
    const parts = Call(IntlDateTimeFormatPrototypeFormatRangeToParts, formatter, formatArgs);
    if (aDayAdjust !== 0 || bDayAdjust !== 0) {
      for (let ix = 0; ix < parts.length; ix++) {
        const { type, value, source } = parts[ix];
        const isStart = source === "startRange";
        if (type === "day") {
          parts[ix].value = adjustRenderedDay(
            this,
            formatter,
            formatArgs[isStart ? 0 : 1],
            value,
            isStart ? aDayAdjust : bDayAdjust
          );
        } else if (type === "weekday") {
          parts[ix].value = adjustRenderedWeekday(
            this,
            formatter,
            formatArgs[isStart ? 0 : 1],
            value,
            isStart ? aDayAdjust : bDayAdjust
          );
        }
      }
    }
    return parts;
  }
  __name(formatRangeToParts, "formatRangeToParts");
  function amend(options = {}, amended = {}) {
    options = ObjectAssign({}, options);
    const props = [
      "era",
      "year",
      "month",
      "day",
      "hour",
      "minute",
      "second",
      "weekday",
      "dayPeriod",
      "timeZoneName",
      "dateStyle",
      "timeStyle"
    ];
    for (let i = 0; i < props.length; i++) {
      const opt = props[i];
      options[opt] = opt in amended ? amended[opt] : options[opt];
      if (options[opt] === false || options[opt] === void 0) delete options[opt];
    }
    return options;
  }
  __name(amend, "amend");
  function timeAmend(originalOptions) {
    const options = amend(originalOptions, {
      era: false,
      year: false,
      month: false,
      day: false,
      weekday: false,
      timeZoneName: false,
      dateStyle: false
    });
    if (options.timeStyle === "long" || options.timeStyle === "full") {
      delete options.timeStyle;
      ObjectAssign(options, { hour: "numeric", minute: "2-digit", second: "2-digit" });
    }
    if (!hasTimeOptions(options)) {
      if (hasAnyDateTimeOptions(originalOptions)) {
        throw new TypeError2(`cannot format Temporal.PlainTime with options [${ObjectKeys(originalOptions)}]`);
      }
      ObjectAssign(options, {
        hour: "numeric",
        minute: "numeric",
        second: "numeric"
      });
    }
    options.timeZone = "UTC";
    return options;
  }
  __name(timeAmend, "timeAmend");
  function yearMonthAmend(originalOptions) {
    const dateStyleHacks = {
      short: { year: "2-digit", month: "numeric" },
      medium: { year: "numeric", month: "short" },
      long: { year: "numeric", month: "long" },
      full: { year: "numeric", month: "long" }
    };
    const options = amend(originalOptions, {
      day: false,
      hour: false,
      minute: false,
      second: false,
      weekday: false,
      dayPeriod: false,
      timeZoneName: false,
      timeStyle: false
    });
    if ("dateStyle" in options) {
      const style = options.dateStyle;
      delete options.dateStyle;
      ObjectAssign(options, dateStyleHacks[style]);
    }
    if (!("year" in options || "month" in options)) {
      if (hasAnyDateTimeOptions(originalOptions)) {
        throw new TypeError2(`cannot format PlainYearMonth with options [${ObjectKeys(originalOptions)}]`);
      }
      ObjectAssign(options, { year: "numeric", month: "numeric" });
    }
    options.timeZone = "UTC";
    return options;
  }
  __name(yearMonthAmend, "yearMonthAmend");
  function monthDayAmend(originalOptions) {
    const dateStyleHacks = {
      short: { month: "numeric", day: "numeric" },
      medium: { month: "short", day: "numeric" },
      long: { month: "long", day: "numeric" },
      full: { month: "long", day: "numeric" }
    };
    const options = amend(originalOptions, {
      era: false,
      year: false,
      hour: false,
      minute: false,
      second: false,
      weekday: false,
      dayPeriod: false,
      timeZoneName: false,
      timeStyle: false
    });
    if ("dateStyle" in options) {
      const style = options.dateStyle;
      delete options.dateStyle;
      ObjectAssign(options, dateStyleHacks[style]);
    }
    if (!("month" in options || "day" in options)) {
      if (hasAnyDateTimeOptions(originalOptions)) {
        throw new TypeError2(`cannot format PlainMonthDay with options [${ObjectKeys(originalOptions)}]`);
      }
      ObjectAssign(options, { month: "numeric", day: "numeric" });
    }
    options.timeZone = "UTC";
    return options;
  }
  __name(monthDayAmend, "monthDayAmend");
  function dateAmend(originalOptions) {
    const options = amend(originalOptions, {
      hour: false,
      minute: false,
      second: false,
      dayPeriod: false,
      timeZoneName: false,
      timeStyle: false
    });
    if (!hasDateOptions(options)) {
      if (hasAnyDateTimeOptions(originalOptions)) {
        throw new TypeError2(`cannot format PlainDate with options [${ObjectKeys(originalOptions)}]`);
      }
      ObjectAssign(options, {
        year: "numeric",
        month: "numeric",
        day: "numeric"
      });
    }
    options.timeZone = "UTC";
    return options;
  }
  __name(dateAmend, "dateAmend");
  function datetimeAmend(originalOptions) {
    const options = amend(originalOptions, { timeZoneName: false });
    if (options.timeStyle === "long" || options.timeStyle === "full") {
      delete options.timeStyle;
      ObjectAssign(options, { hour: "numeric", minute: "2-digit", second: "2-digit" });
      if (options.dateStyle) {
        const dateStyleHacks = {
          short: { year: "numeric", month: "numeric", day: "numeric" },
          medium: { year: "numeric", month: "short", day: "numeric" },
          long: { year: "numeric", month: "long", day: "numeric" },
          full: { year: "numeric", month: "long", day: "numeric", weekday: "long" }
        };
        ObjectAssign(options, dateStyleHacks[options.dateStyle]);
        delete options.dateStyle;
      }
    }
    if (!hasTimeOptions(options) && !hasDateOptions(options)) {
      if (hasAnyDateTimeOptions(originalOptions)) {
        throw new TypeError2(`cannot format PlainDateTime with options [${ObjectKeys(originalOptions)}]`);
      }
      ObjectAssign(options, {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric"
      });
    }
    options.timeZone = "UTC";
    return options;
  }
  __name(datetimeAmend, "datetimeAmend");
  function instantAmend(options) {
    if (!hasTimeOptions(options) && !hasDateOptions(options)) {
      options = ObjectAssign({}, options, {
        year: "numeric",
        month: "numeric",
        day: "numeric",
        hour: "numeric",
        minute: "numeric",
        second: "numeric"
      });
    }
    return options;
  }
  __name(instantAmend, "instantAmend");
  function hasDateOptions(options) {
    return "year" in options || "month" in options || "day" in options || "weekday" in options || "dateStyle" in options;
  }
  __name(hasDateOptions, "hasDateOptions");
  function hasTimeOptions(options) {
    return "hour" in options || "minute" in options || "second" in options || "timeStyle" in options || "dayPeriod" in options || "fractionalSecondDigits" in options;
  }
  __name(hasTimeOptions, "hasTimeOptions");
  function hasAnyDateTimeOptions(originalOptions) {
    return hasDateOptions(originalOptions) || hasTimeOptions(originalOptions);
  }
  __name(hasAnyDateTimeOptions, "hasAnyDateTimeOptions");
  function isFormattableTemporalObject(obj) {
    return IsTemporalDate(obj) || IsTemporalTime(obj) || IsTemporalDateTime(obj) || IsTemporalZonedDateTime(obj) || IsTemporalYearMonth(obj) || IsTemporalMonthDay(obj) || IsTemporalInstant(obj);
  }
  __name(isFormattableTemporalObject, "isFormattableTemporalObject");
  function toDateTimeFormattable(value) {
    if (isFormattableTemporalObject(value)) return value;
    return ToNumber(value);
  }
  __name(toDateTimeFormattable, "toDateTimeFormattable");
  function sameTemporalType(x, y) {
    if (!isFormattableTemporalObject(x) || !isFormattableTemporalObject(y)) return false;
    if (IsTemporalTime(x) && !IsTemporalTime(y)) return false;
    if (IsTemporalDate(x) && !IsTemporalDate(y)) return false;
    if (IsTemporalDateTime(x) && !IsTemporalDateTime(y)) return false;
    if (IsTemporalZonedDateTime(x) && !IsTemporalZonedDateTime(y)) return false;
    if (IsTemporalYearMonth(x) && !IsTemporalYearMonth(y)) return false;
    if (IsTemporalMonthDay(x) && !IsTemporalMonthDay(y)) return false;
    if (IsTemporalInstant(x) && !IsTemporalInstant(y)) return false;
    return true;
  }
  __name(sameTemporalType, "sameTemporalType");
  function getAdjustedEpochNanoseconds(isoDateTime) {
    const epochNs = GetUTCEpochNanoseconds(isoDateTime);
    try {
      ValidateEpochNanoseconds(epochNs);
    } catch (e) {
      if (!(e instanceof RangeError2)) throw e;
      const minAdjust = MathCeil(Number2(bigInt.abs(epochNs) - NS_MAX) / NANOSECONDS_PER_DAY);
      const dayAdjust = minAdjust * (epochNs >= 0n ? -1 : 1);
      return {
        dayAdjust,
        epochNs: epochNs + bigInt(dayAdjust) * 86400000000000n
      };
    }
    return { dayAdjust: 0, epochNs };
  }
  __name(getAdjustedEpochNanoseconds, "getAdjustedEpochNanoseconds");
  function extractOverrides(temporalObj, main) {
    if (IsTemporalTime(temporalObj)) {
      const isoDateTime = {
        isoDate: { year: 1970, month: 1, day: 1 },
        time: GetSlot(temporalObj, TIME)
      };
      const formatter = getSlotLazy(main, TIME_FMT);
      if (!formatter) throw new TypeError2("cannot format PlainTime with only date options");
      return {
        epochNs: GetUTCEpochNanoseconds(isoDateTime),
        formatter
      };
    }
    if (IsTemporalYearMonth(temporalObj)) {
      const calendar2 = GetSlot(temporalObj, CALENDAR);
      const mainCalendar = GetSlot(main, CAL_ID);
      if (calendar2 !== mainCalendar) {
        throw new RangeError2(
          `cannot format PlainYearMonth with calendar ${calendar2} in locale with calendar ${mainCalendar}`
        );
      }
      const isoDateTime = { isoDate: GetSlot(temporalObj, ISO_DATE), time: NoonTimeRecord() };
      const formatter = getSlotLazy(main, YM);
      if (!formatter) throw new TypeError2("cannot format PlainYearMonth with only time options");
      const { epochNs, dayAdjust } = getAdjustedEpochNanoseconds(isoDateTime);
      return {
        epochNs,
        formatter,
        dayAdjust
      };
    }
    if (IsTemporalMonthDay(temporalObj)) {
      const calendar2 = GetSlot(temporalObj, CALENDAR);
      const mainCalendar = GetSlot(main, CAL_ID);
      if (calendar2 !== mainCalendar) {
        throw new RangeError2(
          `cannot format PlainMonthDay with calendar ${calendar2} in locale with calendar ${mainCalendar}`
        );
      }
      const isoDateTime = { isoDate: GetSlot(temporalObj, ISO_DATE), time: NoonTimeRecord() };
      const formatter = getSlotLazy(main, MD);
      if (!formatter) throw new TypeError2("cannot format PlainMonthDay with only time options");
      return {
        epochNs: GetUTCEpochNanoseconds(isoDateTime),
        formatter
      };
    }
    if (IsTemporalDate(temporalObj)) {
      const calendar2 = GetSlot(temporalObj, CALENDAR);
      const mainCalendar = GetSlot(main, CAL_ID);
      if (calendar2 !== "iso8601" && calendar2 !== mainCalendar) {
        throw new RangeError2(
          `cannot format PlainDate with calendar ${calendar2} in locale with calendar ${mainCalendar}`
        );
      }
      const isoDateTime = { isoDate: GetSlot(temporalObj, ISO_DATE), time: NoonTimeRecord() };
      const formatter = getSlotLazy(main, DATE);
      if (!formatter) throw new TypeError2("cannot format PlainDate with only time options");
      const { epochNs, dayAdjust } = getAdjustedEpochNanoseconds(isoDateTime);
      return {
        epochNs,
        formatter,
        dayAdjust
      };
    }
    if (IsTemporalDateTime(temporalObj)) {
      const calendar2 = GetSlot(temporalObj, CALENDAR);
      const mainCalendar = GetSlot(main, CAL_ID);
      if (calendar2 !== "iso8601" && calendar2 !== mainCalendar) {
        throw new RangeError2(
          `cannot format PlainDateTime with calendar ${calendar2} in locale with calendar ${mainCalendar}`
        );
      }
      const isoDateTime = GetSlot(temporalObj, ISO_DATE_TIME);
      const { epochNs, dayAdjust } = getAdjustedEpochNanoseconds(isoDateTime);
      return {
        epochNs,
        formatter: getSlotLazy(main, DATETIME),
        dayAdjust
      };
    }
    if (IsTemporalZonedDateTime(temporalObj)) {
      throw new TypeError2(
        "Temporal.ZonedDateTime not supported in DateTimeFormat methods. Use toLocaleString() instead."
      );
    }
    if (IsTemporalInstant(temporalObj)) {
      return {
        epochNs: GetSlot(temporalObj, EPOCHNANOSECONDS),
        formatter: getSlotLazy(main, INST)
      };
    }
    return {};
  }
  __name(extractOverrides, "extractOverrides");
  function temporalDurationToCompatibilityRecord(duration2) {
    const record = ObjectCreate(null);
    record.years = GetSlot(duration2, YEARS);
    record.months = GetSlot(duration2, MONTHS);
    record.weeks = GetSlot(duration2, WEEKS);
    record.days = GetSlot(duration2, DAYS);
    record.hours = GetSlot(duration2, HOURS);
    record.minutes = GetSlot(duration2, MINUTES);
    record.seconds = GetSlot(duration2, SECONDS);
    record.milliseconds = GetSlot(duration2, MILLISECONDS);
    record.microseconds = GetSlot(duration2, MICROSECONDS);
    record.nanoseconds = GetSlot(duration2, NANOSECONDS);
    return record;
  }
  __name(temporalDurationToCompatibilityRecord, "temporalDurationToCompatibilityRecord");
  function ModifiedIntlDurationFormatPrototypeFormat(durationLike) {
    Call(IntlDurationFormatPrototypeResolvedOptions, this);
    const duration2 = ToTemporalDuration(durationLike);
    const record = temporalDurationToCompatibilityRecord(duration2);
    return Call(IntlDurationFormatPrototypeFormat, this, [record]);
  }
  __name(ModifiedIntlDurationFormatPrototypeFormat, "ModifiedIntlDurationFormatPrototypeFormat");
  if (IntlDurationFormatPrototype && !present()) {
    IntlDurationFormatPrototype.format = ModifiedIntlDurationFormatPrototypeFormat;
    IntlDurationFormatPrototype.formatToParts = /* @__PURE__ */ __name(function formatToParts2(durationLike) {
      Call(IntlDurationFormatPrototypeResolvedOptions, this);
      const duration2 = ToTemporalDuration(durationLike);
      const record = temporalDurationToCompatibilityRecord(duration2);
      return Call(IntlDurationFormatPrototypeFormatToParts, this, [record]);
    }, "formatToParts");
  }

  // .bundle/polyfill/plaindate.mjs
  var PlainDate = class {
    static {
      __name(this, "PlainDate");
    }
    constructor(isoYear, isoMonth, isoDay, calendar2 = "iso8601") {
      const year = SnapToInteger(isoYear, "truncate", "isoYear");
      const month = SnapToInteger(isoMonth, "truncate", "isoMonth");
      const day = SnapToInteger(isoDay, "truncate", "isoDay");
      calendar2 = calendar2 === void 0 ? "iso8601" : RequireString(calendar2);
      calendar2 = CanonicalizeCalendar(calendar2);
      const isoDate = CreateISODateRecord(year, month, day);
      CreateTemporalDateSlots(this, isoDate, calendar2);
    }
    get calendarId() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, CALENDAR);
    }
    get era() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { era: true }).era;
    }
    get eraYear() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { eraYear: true }).eraYear;
    }
    get year() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { year: true }).year;
    }
    get month() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { month: true }).month;
    }
    get monthCode() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { monthCode: true }).monthCode;
    }
    get day() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { day: true }).day;
    }
    get dayOfWeek() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { dayOfWeek: true }).dayOfWeek;
    }
    get dayOfYear() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { dayOfYear: true }).dayOfYear;
    }
    get weekOfYear() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { weekOfYear: true }).weekOfYear.week;
    }
    get yearOfWeek() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { weekOfYear: true }).weekOfYear.year;
    }
    get daysInWeek() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { daysInWeek: true }).daysInWeek;
    }
    get daysInMonth() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { daysInMonth: true }).daysInMonth;
    }
    get daysInYear() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { daysInYear: true }).daysInYear;
    }
    get monthsInYear() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { monthsInYear: true }).monthsInYear;
    }
    get inLeapYear() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { inLeapYear: true }).inLeapYear;
    }
    with(temporalDateLike, options = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      if (Type(temporalDateLike) !== "Object") {
        throw new TypeError2("invalid argument");
      }
      RejectTemporalLikeObject(temporalDateLike);
      const calendar2 = GetSlot(this, CALENDAR);
      let fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE));
      const partialDate = PrepareCalendarFields(
        calendar2,
        temporalDateLike,
        "date-fields",
        "no-non-calendar-fields",
        "partial"
      );
      fields = CalendarMergeFields(calendar2, fields, partialDate);
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      const isoDate = CalendarDateFromFields(calendar2, fields, overflow);
      return CreateTemporalDate(isoDate, calendar2);
    }
    withCalendar(calendar2) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      calendar2 = ToTemporalCalendarIdentifier(calendar2);
      const { year, month, day } = GetSlot(this, ISO_DATE);
      return CreateTemporalDate({ year, month, day }, calendar2);
    }
    add(temporalDurationLike, options = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      return AddDurationToDate("add", this, temporalDurationLike, options);
    }
    subtract(temporalDurationLike, options = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      return AddDurationToDate("subtract", this, temporalDurationLike, options);
    }
    until(other, options = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainDate("until", this, other, options);
    }
    since(other, options = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainDate("since", this, other, options);
    }
    equals(other) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      other = ToTemporalDate(other);
      if (CompareISODate(GetSlot(this, ISO_DATE), GetSlot(other, ISO_DATE)) !== 0) return false;
      return CalendarEquals(GetSlot(this, CALENDAR), GetSlot(other, CALENDAR));
    }
    toString(options = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const showCalendar = GetTemporalShowCalendarNameOption(resolvedOptions2);
      return TemporalDateToString(this, showCalendar);
    }
    toJSON() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      return TemporalDateToString(this);
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      return CreateDateTimeFormat(locales, options, "date").format(this);
    }
    valueOf() {
      ValueOfThrows("PlainDate");
    }
    toPlainDateTime(temporalTime = void 0) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const time2 = ToTimeRecordOrMidnight(temporalTime);
      const isoDateTime = { isoDate: GetSlot(this, ISO_DATE), time: time2 };
      return CreateTemporalDateTime(isoDateTime, GetSlot(this, CALENDAR));
    }
    toZonedDateTime(item) {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      let timeZone, temporalTime;
      if (Type(item) === "Object") {
        const timeZoneLike = item.timeZone;
        if (timeZoneLike === void 0) {
          timeZone = ToTemporalTimeZoneIdentifier(item);
        } else {
          timeZone = ToTemporalTimeZoneIdentifier(timeZoneLike);
          temporalTime = item.plainTime;
        }
      } else {
        timeZone = ToTemporalTimeZoneIdentifier(item);
      }
      const isoDate = GetSlot(this, ISO_DATE);
      let epochNs;
      if (temporalTime === void 0) {
        epochNs = GetStartOfDay(timeZone, isoDate);
      } else {
        temporalTime = ToTemporalTime(temporalTime);
        const isoDateTime = { isoDate, time: GetSlot(temporalTime, TIME) };
        epochNs = GetEpochNanosecondsFor(timeZone, isoDateTime, "compatible");
      }
      return CreateTemporalZonedDateTime(epochNs, timeZone, GetSlot(this, CALENDAR));
    }
    toPlainYearMonth() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const calendar2 = GetSlot(this, CALENDAR);
      const fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE));
      const isoDate = CalendarYearMonthFromFields(calendar2, fields, "constrain");
      return CreateTemporalYearMonth(isoDate, calendar2);
    }
    toPlainMonthDay() {
      if (!IsTemporalDate(this)) throw new TypeError2("invalid receiver");
      const calendar2 = GetSlot(this, CALENDAR);
      const fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE));
      const isoDate = CalendarMonthDayFromFields(calendar2, fields, "constrain");
      return CreateTemporalMonthDay(isoDate, calendar2);
    }
    static from(item, options = void 0) {
      return ToTemporalDate(item, options);
    }
    static compare(one, two) {
      one = ToTemporalDate(one);
      two = ToTemporalDate(two);
      return CompareISODate(GetSlot(one, ISO_DATE), GetSlot(two, ISO_DATE));
    }
  };
  MakeIntrinsicClass(PlainDate, "Temporal.PlainDate");
  installNative(
    PlainDate.prototype,
    {
      year: 100,
      month: 101,
      day: 102,
      calendarId: 103,
      toString: 104,
      toJSON: 105,
      add: 106,
      subtract: 107,
      equals: 108,
      monthCode: 109,
      dayOfWeek: 110,
      dayOfYear: 111,
      weekOfYear: 112,
      yearOfWeek: 113,
      daysInWeek: 114,
      daysInMonth: 115,
      daysInYear: 116,
      monthsInYear: 117,
      inLeapYear: 118,
      era: 119,
      eraYear: 120,
      with: 123
    },
    PlainDate.prototype
  );
  installNative(PlainDate, { compare: 190, from: 191 }, PlainDate.prototype);

  // .bundle/polyfill/duration.mjs
  var Duration = class _Duration {
    static {
      __name(this, "Duration");
    }
    constructor(years = 0, months = 0, weeks = 0, days = 0, hours = 0, minutes = 0, seconds = 0, milliseconds = 0, microseconds = 0, nanoseconds = 0) {
      if (temporalSlots("duration", this, years, months, weeks, days, hours, minutes, seconds, milliseconds, microseconds, nanoseconds)) {
        return;
      }
      if (typeof years === "number" && years % 1 === 0 && typeof months === "number" && months % 1 === 0 && typeof weeks === "number" && weeks % 1 === 0 && typeof days === "number" && days % 1 === 0 && typeof hours === "number" && hours % 1 === 0 && typeof minutes === "number" && minutes % 1 === 0 && typeof seconds === "number" && seconds % 1 === 0 && typeof milliseconds === "number" && milliseconds % 1 === 0 && typeof microseconds === "number" && microseconds % 1 === 0 && typeof nanoseconds === "number" && nanoseconds % 1 === 0) {
        years += 0;
        months += 0;
        weeks += 0;
        days += 0;
        hours += 0;
        minutes += 0;
        seconds += 0;
        milliseconds += 0;
        microseconds += 0;
        nanoseconds += 0;
      } else {
        years = SnapToInteger(years, "reject", "years");
        months = SnapToInteger(months, "reject", "months");
        weeks = SnapToInteger(weeks, "reject", "weeks");
        days = SnapToInteger(days, "reject", "days");
        hours = SnapToInteger(hours, "reject", "hours");
        minutes = SnapToInteger(minutes, "reject", "minutes");
        seconds = SnapToInteger(seconds, "reject", "seconds");
        milliseconds = SnapToInteger(milliseconds, "reject", "milliseconds");
        microseconds = SnapToInteger(microseconds, "reject", "microseconds");
        nanoseconds = SnapToInteger(nanoseconds, "reject", "nanoseconds");
      }
      RejectDuration(years, months, weeks, days, hours, minutes, seconds, milliseconds, microseconds, nanoseconds);
      CreateSlots(this);
      SetSlot(this, YEARS, years);
      SetSlot(this, MONTHS, months);
      SetSlot(this, WEEKS, weeks);
      SetSlot(this, DAYS, days);
      SetSlot(this, HOURS, hours);
      SetSlot(this, MINUTES, minutes);
      SetSlot(this, SECONDS, seconds);
      SetSlot(this, MILLISECONDS, milliseconds);
      SetSlot(this, MICROSECONDS, microseconds);
      SetSlot(this, NANOSECONDS, nanoseconds);
      if (typeof __debug__ !== "undefined" && __debug__) {
        ObjectDefineProperty(this, "_repr_", {
          value: `Temporal.Duration <${TemporalDurationToString(this, "auto")}>`,
          writable: false,
          enumerable: false,
          configurable: false
        });
      }
    }
    get years() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, YEARS);
    }
    get months() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, MONTHS);
    }
    get weeks() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, WEEKS);
    }
    get days() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, DAYS);
    }
    get hours() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, HOURS);
    }
    get minutes() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, MINUTES);
    }
    get seconds() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, SECONDS);
    }
    get milliseconds() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, MILLISECONDS);
    }
    get microseconds() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, MICROSECONDS);
    }
    get nanoseconds() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, NANOSECONDS);
    }
    get sign() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return DurationSign(this);
    }
    get blank() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return DurationSign(this) === 0;
    }
    with(durationLike) {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      const partialDuration = ToTemporalPartialDurationRecord(durationLike);
      const {
        years = GetSlot(this, YEARS),
        months = GetSlot(this, MONTHS),
        weeks = GetSlot(this, WEEKS),
        days = GetSlot(this, DAYS),
        hours = GetSlot(this, HOURS),
        minutes = GetSlot(this, MINUTES),
        seconds = GetSlot(this, SECONDS),
        milliseconds = GetSlot(this, MILLISECONDS),
        microseconds = GetSlot(this, MICROSECONDS),
        nanoseconds = GetSlot(this, NANOSECONDS)
      } = partialDuration;
      return new _Duration(years, months, weeks, days, hours, minutes, seconds, milliseconds, microseconds, nanoseconds);
    }
    negated() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return CreateNegatedTemporalDuration(this);
    }
    abs() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return new _Duration(
        MathAbs(GetSlot(this, YEARS)),
        MathAbs(GetSlot(this, MONTHS)),
        MathAbs(GetSlot(this, WEEKS)),
        MathAbs(GetSlot(this, DAYS)),
        MathAbs(GetSlot(this, HOURS)),
        MathAbs(GetSlot(this, MINUTES)),
        MathAbs(GetSlot(this, SECONDS)),
        MathAbs(GetSlot(this, MILLISECONDS)),
        MathAbs(GetSlot(this, MICROSECONDS)),
        MathAbs(GetSlot(this, NANOSECONDS))
      );
    }
    add(other) {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return AddDurations("add", this, other);
    }
    subtract(other) {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return AddDurations("subtract", this, other);
    }
    round(roundTo) {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      if (roundTo === void 0) throw new TypeError2("options parameter is required");
      const existingLargestUnit = DefaultTemporalLargestUnit(this);
      if (Type(roundTo) === "String") {
        const stringParam = roundTo;
        roundTo = ObjectCreate(null);
        roundTo.smallestUnit = stringParam;
      } else {
        roundTo = GetOptionsObject(roundTo);
      }
      let largestUnit = GetTemporalUnitValuedOption(roundTo, "largestUnit");
      let { plainRelativeTo, zonedRelativeTo } = GetTemporalRelativeToOption(roundTo);
      const roundingIncrement = GetRoundingIncrementOption(roundTo);
      const roundingMode = GetRoundingModeOption(roundTo, "halfExpand");
      let smallestUnit = GetTemporalUnitValuedOption(roundTo, "smallestUnit");
      ValidateTemporalUnitValue(smallestUnit, "datetime");
      let smallestUnitPresent = true;
      if (!smallestUnit) {
        smallestUnitPresent = false;
        smallestUnit = "nanosecond";
      }
      const defaultLargestUnit = LargerOfTwoTemporalUnits(existingLargestUnit, smallestUnit);
      let largestUnitPresent = true;
      if (!largestUnit) {
        largestUnitPresent = false;
        largestUnit = defaultLargestUnit;
      }
      if (largestUnit === "auto") largestUnit = defaultLargestUnit;
      if (!smallestUnitPresent && !largestUnitPresent) {
        throw new RangeError2("at least one of smallestUnit or largestUnit is required");
      }
      if (LargerOfTwoTemporalUnits(largestUnit, smallestUnit) !== largestUnit) {
        throw new RangeError2(`largestUnit ${largestUnit} cannot be smaller than smallestUnit ${smallestUnit}`);
      }
      const maximumIncrements = {
        hour: 24,
        minute: 60,
        second: 60,
        millisecond: 1e3,
        microsecond: 1e3,
        nanosecond: 1e3
      };
      const maximum = maximumIncrements[smallestUnit];
      if (maximum !== void 0) ValidateTemporalRoundingIncrement(roundingIncrement, maximum, false);
      if (roundingIncrement > 1 && IsDateUnit(smallestUnit) && largestUnit !== smallestUnit) {
        throw new RangeError2("For calendar units with roundingIncrement > 1, use largestUnit = smallestUnit");
      }
      if (zonedRelativeTo) {
        let duration2 = ToInternalDurationRecord(this);
        const timeZone = GetSlot(zonedRelativeTo, TIME_ZONE);
        const calendar2 = GetSlot(zonedRelativeTo, CALENDAR);
        const relativeEpochNs = GetSlot(zonedRelativeTo, EPOCHNANOSECONDS);
        const targetEpochNs = AddZonedDateTime(relativeEpochNs, timeZone, calendar2, duration2);
        duration2 = DifferenceZonedDateTimeWithRounding(
          relativeEpochNs,
          targetEpochNs,
          timeZone,
          calendar2,
          largestUnit,
          roundingIncrement,
          smallestUnit,
          roundingMode
        );
        if (IsDateUnit(largestUnit)) largestUnit = "hour";
        return TemporalDurationFromInternal(duration2, largestUnit);
      }
      if (plainRelativeTo) {
        let duration2 = ToInternalDurationRecordWith24HourDays(this);
        const targetTime = AddTime(MidnightTimeRecord(), duration2.time);
        const isoRelativeToDate = GetSlot(plainRelativeTo, ISO_DATE);
        const calendar2 = GetSlot(plainRelativeTo, CALENDAR);
        const dateDuration = AdjustDateDurationRecord(duration2.date, targetTime.deltaDays);
        const targetDate = CalendarDateAdd(calendar2, isoRelativeToDate, dateDuration, "constrain");
        const isoDateTime = { isoDate: isoRelativeToDate, time: MidnightTimeRecord() };
        const targetDateTime = { isoDate: targetDate, time: targetTime };
        duration2 = DifferencePlainDateTimeWithRounding(
          isoDateTime,
          targetDateTime,
          calendar2,
          largestUnit,
          roundingIncrement,
          smallestUnit,
          roundingMode
        );
        return TemporalDurationFromInternal(duration2, largestUnit);
      }
      if (IsCalendarUnit(existingLargestUnit)) {
        throw new RangeError2(`a starting point is required for ${existingLargestUnit}s balancing`);
      }
      if (IsCalendarUnit(largestUnit)) {
        throw new RangeError2(`a starting point is required for ${largestUnit}s balancing`);
      }
      0;
      let internalDuration = ToInternalDurationRecordWith24HourDays(this);
      if (smallestUnit === "day") {
        const rounded = RoundTimeDuration(internalDuration.time, roundingIncrement, "day", roundingMode);
        const { quotient: days } = rounded.divmod(NANOSECONDS_PER_DAY);
        const dateDuration = { years: 0, months: 0, weeks: 0, days };
        internalDuration = CombineDateAndTimeDuration(dateDuration, TimeDuration.ZERO);
      } else {
        const timeDuration = RoundTimeDuration(internalDuration.time, roundingIncrement, smallestUnit, roundingMode);
        internalDuration = CombineDateAndTimeDuration(ZeroDateDuration(), timeDuration);
      }
      return TemporalDurationFromInternal(internalDuration, largestUnit);
    }
    total(totalOf) {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      if (totalOf === void 0) throw new TypeError2("options argument is required");
      if (Type(totalOf) === "String") {
        const stringParam = totalOf;
        totalOf = ObjectCreate(null);
        totalOf.unit = stringParam;
      } else {
        totalOf = GetOptionsObject(totalOf);
      }
      let { plainRelativeTo, zonedRelativeTo } = GetTemporalRelativeToOption(totalOf);
      const unit = GetTemporalUnitValuedOption(totalOf, "unit", REQUIRED);
      ValidateTemporalUnitValue(unit, "datetime");
      if (zonedRelativeTo) {
        const duration3 = ToInternalDurationRecord(this);
        const timeZone = GetSlot(zonedRelativeTo, TIME_ZONE);
        const calendar2 = GetSlot(zonedRelativeTo, CALENDAR);
        const relativeEpochNs = GetSlot(zonedRelativeTo, EPOCHNANOSECONDS);
        const targetEpochNs = AddZonedDateTime(relativeEpochNs, timeZone, calendar2, duration3);
        return DifferenceZonedDateTimeWithTotal(relativeEpochNs, targetEpochNs, timeZone, calendar2, unit);
      }
      if (plainRelativeTo) {
        const duration3 = ToInternalDurationRecordWith24HourDays(this);
        let targetTime = AddTime(MidnightTimeRecord(), duration3.time);
        const isoRelativeToDate = GetSlot(plainRelativeTo, ISO_DATE);
        const calendar2 = GetSlot(plainRelativeTo, CALENDAR);
        const dateDuration = AdjustDateDurationRecord(duration3.date, targetTime.deltaDays);
        const targetDate = CalendarDateAdd(calendar2, isoRelativeToDate, dateDuration, "constrain");
        const isoDateTime = { isoDate: isoRelativeToDate, time: MidnightTimeRecord() };
        const targetDateTime = { isoDate: targetDate, time: targetTime };
        return DifferencePlainDateTimeWithTotal(isoDateTime, targetDateTime, calendar2, unit);
      }
      const largestUnit = DefaultTemporalLargestUnit(this);
      if (IsCalendarUnit(largestUnit)) {
        throw new RangeError2(`a starting point is required for ${largestUnit}s total`);
      }
      if (IsCalendarUnit(unit)) {
        throw new RangeError2(`a starting point is required for ${unit}s total`);
      }
      const duration2 = ToInternalDurationRecordWith24HourDays(this);
      return TotalTimeDuration(duration2.time, unit);
    }
    toString(options = void 0) {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const digits = GetTemporalFractionalSecondDigitsOption(resolvedOptions2);
      const roundingMode = GetRoundingModeOption(resolvedOptions2, "trunc");
      const smallestUnit = GetTemporalUnitValuedOption(resolvedOptions2, "smallestUnit");
      ValidateTemporalUnitValue(smallestUnit, "time");
      if (smallestUnit === "hour" || smallestUnit === "minute") {
        throw new RangeError2('smallestUnit must be a time unit other than "hours" or "minutes"');
      }
      const { precision, unit, increment } = ToSecondsStringPrecisionRecord(smallestUnit, digits);
      if (unit === "nanosecond" && increment === 1) return TemporalDurationToString(this, precision);
      const largestUnit = DefaultTemporalLargestUnit(this);
      let internalDuration = ToInternalDurationRecord(this);
      const timeDuration = RoundTimeDuration(internalDuration.time, increment, unit, roundingMode);
      internalDuration = CombineDateAndTimeDuration(internalDuration.date, timeDuration);
      const roundedDuration = TemporalDurationFromInternal(
        internalDuration,
        LargerOfTwoTemporalUnits(largestUnit, "second")
      );
      return TemporalDurationToString(roundedDuration, precision);
    }
    toJSON() {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      return TemporalDurationToString(this, "auto");
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalDuration(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      if (typeof IntlDurationFormat === "function") {
        const formatter = new IntlDurationFormat(locales, options);
        return Call(ModifiedIntlDurationFormatPrototypeFormat, formatter, [this]);
      }
      warn("Temporal.Duration.prototype.toLocaleString() requires Intl.DurationFormat.");
      return TemporalDurationToString(this, "auto");
    }
    valueOf() {
      ValueOfThrows("Duration");
    }
    static from(item) {
      return ToTemporalDuration(item);
    }
    static compare(one, two, options = void 0) {
      one = ToTemporalDuration(one);
      two = ToTemporalDuration(two);
      const resolvedOptions2 = GetOptionsObject(options);
      const { plainRelativeTo, zonedRelativeTo } = GetTemporalRelativeToOption(resolvedOptions2);
      if (GetSlot(one, YEARS) === GetSlot(two, YEARS) && GetSlot(one, MONTHS) === GetSlot(two, MONTHS) && GetSlot(one, WEEKS) === GetSlot(two, WEEKS) && GetSlot(one, DAYS) === GetSlot(two, DAYS) && GetSlot(one, HOURS) === GetSlot(two, HOURS) && GetSlot(one, MINUTES) === GetSlot(two, MINUTES) && GetSlot(one, SECONDS) === GetSlot(two, SECONDS) && GetSlot(one, MILLISECONDS) === GetSlot(two, MILLISECONDS) && GetSlot(one, MICROSECONDS) === GetSlot(two, MICROSECONDS) && GetSlot(one, NANOSECONDS) === GetSlot(two, NANOSECONDS)) {
        return 0;
      }
      const largestUnit1 = DefaultTemporalLargestUnit(one);
      const largestUnit2 = DefaultTemporalLargestUnit(two);
      const duration1 = ToInternalDurationRecord(one);
      const duration2 = ToInternalDurationRecord(two);
      if (zonedRelativeTo && (IsDateUnit(largestUnit1) || IsDateUnit(largestUnit2))) {
        const timeZone = GetSlot(zonedRelativeTo, TIME_ZONE);
        const calendar2 = GetSlot(zonedRelativeTo, CALENDAR);
        const epochNs = GetSlot(zonedRelativeTo, EPOCHNANOSECONDS);
        const after1 = AddZonedDateTime(epochNs, timeZone, calendar2, duration1);
        const after2 = AddZonedDateTime(epochNs, timeZone, calendar2, duration2);
        return bigInt.compare(after1, after2);
      }
      let d1 = duration1.date.days;
      let d2 = duration2.date.days;
      if (IsCalendarUnit(largestUnit1) || IsCalendarUnit(largestUnit2)) {
        if (!plainRelativeTo) {
          throw new RangeError2("A starting point is required for years, months, or weeks comparison");
        }
        d1 = DateDurationDays(duration1.date, plainRelativeTo);
        d2 = DateDurationDays(duration2.date, plainRelativeTo);
      }
      const timeDuration1 = duration1.time.add24HourDays(d1);
      const timeDuration2 = duration2.time.add24HourDays(d2);
      return timeDuration1.cmp(timeDuration2);
    }
  };
  MakeIntrinsicClass(Duration, "Temporal.Duration");
  installNative(
    Duration.prototype,
    {
      years: 900,
      months: 901,
      weeks: 902,
      days: 903,
      hours: 904,
      minutes: 905,
      seconds: 906,
      milliseconds: 907,
      microseconds: 908,
      nanoseconds: 909,
      sign: 910,
      blank: 911,
      with: 912,
      negated: 913,
      abs: 914,
      add: 915,
      subtract: 916,
      round: 917,
      total: 918,
      toString: 919,
      toJSON: 920
    },
    Duration.prototype
  );
  installNative(Duration, { from: 990, compare: 991 }, Duration.prototype);

  // .bundle/polyfill/plaintime.mjs
  var initTime = nativeFunction(299, () => false);
  var PlainTime = class _PlainTime {
    static {
      __name(this, "PlainTime");
    }
    constructor(isoHour, isoMinute, isoSecond, isoMillisecond, isoMicrosecond, isoNanosecond) {
      if (initTime(this, isoHour, isoMinute, isoSecond, isoMillisecond, isoMicrosecond, isoNanosecond)) return;
      if (isoHour === void 0) isoHour = 0;
      if (isoMinute === void 0) isoMinute = 0;
      if (isoSecond === void 0) isoSecond = 0;
      if (isoMillisecond === void 0) isoMillisecond = 0;
      if (isoMicrosecond === void 0) isoMicrosecond = 0;
      if (isoNanosecond === void 0) isoNanosecond = 0;
      const hour2 = SnapToInteger(isoHour, "truncate", "hour");
      const minute2 = SnapToInteger(isoMinute, "truncate", "minute");
      const second2 = SnapToInteger(isoSecond, "truncate", "second");
      const millisecond = SnapToInteger(isoMillisecond, "truncate", "millisecond");
      const microsecond = SnapToInteger(isoMicrosecond, "truncate", "microsecond");
      const nanosecond = SnapToInteger(isoNanosecond, "truncate", "nanosecond");
      const time2 = CreateTimeRecord(hour2, minute2, second2, millisecond, microsecond, nanosecond);
      CreateTemporalTimeSlots(this, time2);
    }
    get hour() {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, TIME).hour;
    }
    get minute() {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, TIME).minute;
    }
    get second() {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, TIME).second;
    }
    get millisecond() {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, TIME).millisecond;
    }
    get microsecond() {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, TIME).microsecond;
    }
    get nanosecond() {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, TIME).nanosecond;
    }
    with(temporalTimeLike, options = void 0) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      if (Type(temporalTimeLike) !== "Object") {
        throw new TypeError2("invalid argument");
      }
      RejectTemporalLikeObject(temporalTimeLike);
      const partialTime = ToTemporalTimeRecord(temporalTimeLike, "partial");
      const fields = ToTemporalTimeRecord(this);
      let { hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond } = ObjectAssign(fields, partialTime);
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      ({ hour: hour2, minute: minute2, second: second2, millisecond, microsecond, nanosecond } = RegulateTime(
        hour2,
        minute2,
        second2,
        millisecond,
        microsecond,
        nanosecond,
        overflow
      ));
      return new _PlainTime(hour2, minute2, second2, millisecond, microsecond, nanosecond);
    }
    add(temporalDurationLike) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return AddDurationToTime("add", this, temporalDurationLike);
    }
    subtract(temporalDurationLike) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return AddDurationToTime("subtract", this, temporalDurationLike);
    }
    until(other, options = void 0) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainTime("until", this, other, options);
    }
    since(other, options = void 0) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainTime("since", this, other, options);
    }
    round(roundTo) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      if (roundTo === void 0) throw new TypeError2("options parameter is required");
      if (Type(roundTo) === "String") {
        const stringParam = roundTo;
        roundTo = ObjectCreate(null);
        roundTo.smallestUnit = stringParam;
      } else {
        roundTo = GetOptionsObject(roundTo);
      }
      const roundingIncrement = GetRoundingIncrementOption(roundTo);
      const roundingMode = GetRoundingModeOption(roundTo, "halfExpand");
      const smallestUnit = GetTemporalUnitValuedOption(roundTo, "smallestUnit", REQUIRED);
      ValidateTemporalUnitValue(smallestUnit, "time");
      const MAX_INCREMENTS = {
        hour: 24,
        minute: 60,
        second: 60,
        millisecond: 1e3,
        microsecond: 1e3,
        nanosecond: 1e3
      };
      ValidateTemporalRoundingIncrement(roundingIncrement, MAX_INCREMENTS[smallestUnit], false);
      const time2 = RoundTime(GetSlot(this, TIME), roundingIncrement, smallestUnit, roundingMode);
      return CreateTemporalTime(time2);
    }
    equals(other) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      other = ToTemporalTime(other);
      return CompareTimeRecord(GetSlot(this, TIME), GetSlot(other, TIME)) === 0;
    }
    toString(options = void 0) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const digits = GetTemporalFractionalSecondDigitsOption(resolvedOptions2);
      const roundingMode = GetRoundingModeOption(resolvedOptions2, "trunc");
      const smallestUnit = GetTemporalUnitValuedOption(resolvedOptions2, "smallestUnit");
      ValidateTemporalUnitValue(smallestUnit, "time");
      if (smallestUnit === "hour") throw new RangeError2('smallestUnit must be a time unit other than "hour"');
      const { precision, unit, increment } = ToSecondsStringPrecisionRecord(smallestUnit, digits);
      const time2 = RoundTime(GetSlot(this, TIME), increment, unit, roundingMode);
      return TimeRecordToString(time2, precision);
    }
    toJSON() {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      return TimeRecordToString(GetSlot(this, TIME), "auto");
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalTime(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      return CreateDateTimeFormat(locales, options, "time").format(this);
    }
    valueOf() {
      ValueOfThrows("PlainTime");
    }
    static from(item, options = void 0) {
      return ToTemporalTime(item, options);
    }
    static compare(one, two) {
      one = ToTemporalTime(one);
      two = ToTemporalTime(two);
      return CompareTimeRecord(GetSlot(one, TIME), GetSlot(two, TIME));
    }
  };
  setLength(PlainTime, 0);
  MakeIntrinsicClass(PlainTime, "Temporal.PlainTime");
  installNative(
    PlainTime.prototype,
    {
      hour: 200,
      minute: 201,
      second: 202,
      millisecond: 203,
      microsecond: 204,
      nanosecond: 205,
      toString: 206,
      toJSON: 207,
      add: 208,
      subtract: 209,
      with: 210,
      equals: 211,
      round: 212
    },
    PlainTime.prototype
  );
  installNative(PlainTime, { compare: 290, from: 291 }, PlainTime.prototype);

  // .bundle/polyfill/plaindatetime.mjs
  var initDateTime = nativeFunction(399, () => false);
  var PlainDateTime = class {
    static {
      __name(this, "PlainDateTime");
    }
    constructor(isoYear, isoMonth, isoDay, hour2, minute2, second2, millisecond, microsecond, nanosecond, calendar2) {
      if (initDateTime(this, isoYear, isoMonth, isoDay, hour2, minute2, second2, millisecond, microsecond, nanosecond, calendar2)) return;
      if (hour2 === void 0) hour2 = 0;
      if (minute2 === void 0) minute2 = 0;
      if (second2 === void 0) second2 = 0;
      if (millisecond === void 0) millisecond = 0;
      if (microsecond === void 0) microsecond = 0;
      if (nanosecond === void 0) nanosecond = 0;
      if (calendar2 === void 0) calendar2 = "iso8601";
      const year = SnapToInteger(isoYear, "truncate", "isoYear");
      const month = SnapToInteger(isoMonth, "truncate", "isoMonth");
      const day = SnapToInteger(isoDay, "truncate", "isoDay");
      hour2 = SnapToInteger(hour2, "truncate", "hour");
      minute2 = SnapToInteger(minute2, "truncate", "minute");
      second2 = SnapToInteger(second2, "truncate", "second");
      millisecond = SnapToInteger(millisecond, "truncate", "millisecond");
      microsecond = SnapToInteger(microsecond, "truncate", "microsecond");
      nanosecond = SnapToInteger(nanosecond, "truncate", "nanosecond");
      calendar2 = RequireString(calendar2);
      calendar2 = CanonicalizeCalendar(calendar2);
      const isoDate = CreateISODateRecord(year, month, day);
      const time2 = CreateTimeRecord(hour2, minute2, second2, millisecond, microsecond, nanosecond);
      CreateTemporalDateTimeSlots(this, { isoDate, time: time2 }, calendar2);
    }
    get calendarId() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, CALENDAR);
    }
    get year() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { year: true }).year;
    }
    get month() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { month: true }).month;
    }
    get monthCode() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { monthCode: true }).monthCode;
    }
    get day() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { day: true }).day;
    }
    get hour() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, ISO_DATE_TIME).time.hour;
    }
    get minute() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, ISO_DATE_TIME).time.minute;
    }
    get second() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, ISO_DATE_TIME).time.second;
    }
    get millisecond() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, ISO_DATE_TIME).time.millisecond;
    }
    get microsecond() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, ISO_DATE_TIME).time.microsecond;
    }
    get nanosecond() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, ISO_DATE_TIME).time.nanosecond;
    }
    get era() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { era: true }).era;
    }
    get eraYear() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { eraYear: true }).eraYear;
    }
    get dayOfWeek() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { dayOfWeek: true }).dayOfWeek;
    }
    get dayOfYear() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { dayOfYear: true }).dayOfYear;
    }
    get weekOfYear() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { weekOfYear: true }).weekOfYear.week;
    }
    get yearOfWeek() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { weekOfYear: true }).weekOfYear.year;
    }
    get daysInWeek() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { daysInWeek: true }).daysInWeek;
    }
    get daysInYear() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { daysInYear: true }).daysInYear;
    }
    get daysInMonth() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { daysInMonth: true }).daysInMonth;
    }
    get monthsInYear() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { monthsInYear: true }).monthsInYear;
    }
    get inLeapYear() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE_TIME).isoDate;
      return calendarImplForObj(this).isoToDate(isoDate, { inLeapYear: true }).inLeapYear;
    }
    with(temporalDateTimeLike, options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      if (Type(temporalDateTimeLike) !== "Object") {
        throw new TypeError2("invalid argument");
      }
      RejectTemporalLikeObject(temporalDateTimeLike);
      const calendar2 = GetSlot(this, CALENDAR);
      let fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE_TIME).isoDate);
      const isoDateTime = GetSlot(this, ISO_DATE_TIME);
      fields = { ...fields, ...isoDateTime.time };
      const partialDateTime = PrepareCalendarFields(
        calendar2,
        temporalDateTimeLike,
        "date-fields",
        "time-fields",
        "partial"
      );
      fields = CalendarMergeFields(calendar2, fields, partialDateTime);
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      const newDateTime = InterpretTemporalDateTimeFields(calendar2, fields, overflow);
      return CreateTemporalDateTime(newDateTime, calendar2);
    }
    withPlainTime(temporalTime = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const time2 = ToTimeRecordOrMidnight(temporalTime);
      const isoDateTime = { isoDate: GetSlot(this, ISO_DATE_TIME).isoDate, time: time2 };
      return CreateTemporalDateTime(isoDateTime, GetSlot(this, CALENDAR));
    }
    withCalendar(calendar2) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      calendar2 = ToTemporalCalendarIdentifier(calendar2);
      const {
        isoDate: { year, month, day },
        time: time2
      } = GetSlot(this, ISO_DATE_TIME);
      return CreateTemporalDateTime({ isoDate: { year, month, day }, time: time2 }, calendar2);
    }
    add(temporalDurationLike, options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return AddDurationToDateTime("add", this, temporalDurationLike, options);
    }
    subtract(temporalDurationLike, options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return AddDurationToDateTime("subtract", this, temporalDurationLike, options);
    }
    until(other, options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainDateTime("until", this, other, options);
    }
    since(other, options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainDateTime("since", this, other, options);
    }
    round(roundTo) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      if (roundTo === void 0) throw new TypeError2("options parameter is required");
      if (Type(roundTo) === "String") {
        const stringParam = roundTo;
        roundTo = ObjectCreate(null);
        roundTo.smallestUnit = stringParam;
      } else {
        roundTo = GetOptionsObject(roundTo);
      }
      const roundingIncrement = GetRoundingIncrementOption(roundTo);
      const roundingMode = GetRoundingModeOption(roundTo, "halfExpand");
      const smallestUnit = GetTemporalUnitValuedOption(roundTo, "smallestUnit", REQUIRED);
      ValidateTemporalUnitValue(smallestUnit, "time", ["day"]);
      const maximumIncrements = {
        day: 1,
        hour: 24,
        minute: 60,
        second: 60,
        millisecond: 1e3,
        microsecond: 1e3,
        nanosecond: 1e3
      };
      const maximum = maximumIncrements[smallestUnit];
      const inclusive = maximum === 1;
      ValidateTemporalRoundingIncrement(roundingIncrement, maximum, inclusive);
      const isoDateTime = GetSlot(this, ISO_DATE_TIME);
      if (roundingIncrement === 1 && smallestUnit === "nanosecond") {
        return CreateTemporalDateTime(isoDateTime, GetSlot(this, CALENDAR));
      }
      const result = RoundISODateTime(isoDateTime, roundingIncrement, smallestUnit, roundingMode);
      return CreateTemporalDateTime(result, GetSlot(this, CALENDAR));
    }
    equals(other) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      other = ToTemporalDateTime(other);
      if (CompareISODateTime(GetSlot(this, ISO_DATE_TIME), GetSlot(other, ISO_DATE_TIME)) !== 0) return false;
      return CalendarEquals(GetSlot(this, CALENDAR), GetSlot(other, CALENDAR));
    }
    toString(options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const showCalendar = GetTemporalShowCalendarNameOption(resolvedOptions2);
      const digits = GetTemporalFractionalSecondDigitsOption(resolvedOptions2);
      const roundingMode = GetRoundingModeOption(resolvedOptions2, "trunc");
      const smallestUnit = GetTemporalUnitValuedOption(resolvedOptions2, "smallestUnit");
      ValidateTemporalUnitValue(smallestUnit, "time");
      if (smallestUnit === "hour") throw new RangeError2('smallestUnit must be a time unit other than "hour"');
      const { precision, unit, increment } = ToSecondsStringPrecisionRecord(smallestUnit, digits);
      const result = RoundISODateTime(GetSlot(this, ISO_DATE_TIME), increment, unit, roundingMode);
      RejectDateTimeRange(result);
      return ISODateTimeToString(result, GetSlot(this, CALENDAR), precision, showCalendar);
    }
    toJSON() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return ISODateTimeToString(GetSlot(this, ISO_DATE_TIME), GetSlot(this, CALENDAR), "auto");
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      return new DateTimeFormat(locales, options).format(this);
    }
    valueOf() {
      ValueOfThrows("PlainDateTime");
    }
    toZonedDateTime(temporalTimeZoneLike, options = void 0) {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      const timeZone = ToTemporalTimeZoneIdentifier(temporalTimeZoneLike);
      const resolvedOptions2 = GetOptionsObject(options);
      const disambiguation = GetTemporalDisambiguationOption(resolvedOptions2);
      const epochNs = GetEpochNanosecondsFor(timeZone, GetSlot(this, ISO_DATE_TIME), disambiguation);
      return CreateTemporalZonedDateTime(epochNs, timeZone, GetSlot(this, CALENDAR));
    }
    toPlainDate() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return CreateTemporalDate(GetSlot(this, ISO_DATE_TIME).isoDate, GetSlot(this, CALENDAR));
    }
    toPlainTime() {
      if (!IsTemporalDateTime(this)) throw new TypeError2("invalid receiver");
      return CreateTemporalTime(GetSlot(this, ISO_DATE_TIME).time);
    }
    static from(item, options = void 0) {
      return ToTemporalDateTime(item, options);
    }
    static compare(one, two) {
      one = ToTemporalDateTime(one);
      two = ToTemporalDateTime(two);
      return CompareISODateTime(GetSlot(one, ISO_DATE_TIME), GetSlot(two, ISO_DATE_TIME));
    }
  };
  setLength(PlainDateTime, 3);
  MakeIntrinsicClass(PlainDateTime, "Temporal.PlainDateTime");
  installNative(
    PlainDateTime.prototype,
    {
      year: 300,
      month: 301,
      day: 302,
      calendarId: 303,
      toString: 304,
      toJSON: 305,
      add: 306,
      subtract: 307,
      equals: 308,
      monthCode: 309,
      dayOfWeek: 310,
      dayOfYear: 311,
      weekOfYear: 312,
      yearOfWeek: 313,
      daysInWeek: 314,
      daysInMonth: 315,
      daysInYear: 316,
      monthsInYear: 317,
      inLeapYear: 318,
      era: 319,
      eraYear: 320,
      hour: 330,
      minute: 331,
      second: 332,
      millisecond: 333,
      microsecond: 334,
      nanosecond: 335,
      with: 336,
      withPlainTime: 337,
      round: 338
    },
    PlainDateTime.prototype
  );
  installNative(PlainDateTime, { compare: 390, from: 391 }, PlainDateTime.prototype);

  // .bundle/polyfill/plainyearmonth.mjs
  var initYearMonth = nativeFunction(499, () => false);
  var PlainYearMonth = class {
    static {
      __name(this, "PlainYearMonth");
    }
    constructor(isoYear, isoMonth, calendar2, referenceISODay) {
      if (initYearMonth(this, isoYear, isoMonth, calendar2, referenceISODay)) return;
      if (calendar2 === void 0) calendar2 = "iso8601";
      if (referenceISODay === void 0) referenceISODay = 1;
      const year = SnapToInteger(isoYear, "truncate", "isoYear");
      const month = SnapToInteger(isoMonth, "truncate", "isoMonth");
      calendar2 = RequireString(calendar2);
      calendar2 = CanonicalizeCalendar(calendar2);
      const day = SnapToInteger(referenceISODay, "truncate", "referenceISODay");
      const isoDate = CreateISODateRecord(year, month, day);
      CreateTemporalYearMonthSlots(this, isoDate, calendar2);
    }
    get year() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { year: true }).year;
    }
    get month() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { month: true }).month;
    }
    get monthCode() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { monthCode: true }).monthCode;
    }
    get calendarId() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, CALENDAR);
    }
    get era() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { era: true }).era;
    }
    get eraYear() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { eraYear: true }).eraYear;
    }
    get daysInMonth() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { daysInMonth: true }).daysInMonth;
    }
    get daysInYear() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { daysInYear: true }).daysInYear;
    }
    get monthsInYear() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { monthsInYear: true }).monthsInYear;
    }
    get inLeapYear() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { inLeapYear: true }).inLeapYear;
    }
    with(temporalYearMonthLike, options = void 0) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      if (Type(temporalYearMonthLike) !== "Object") {
        throw new TypeError2("invalid argument");
      }
      RejectTemporalLikeObject(temporalYearMonthLike);
      const calendar2 = GetSlot(this, CALENDAR);
      let fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE), "year-month");
      const partialYearMonth = PrepareCalendarFields(
        calendar2,
        temporalYearMonthLike,
        "year-month-fields",
        "no-non-calendar-fields",
        "partial"
      );
      fields = CalendarMergeFields(calendar2, fields, partialYearMonth);
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      const isoDate = CalendarYearMonthFromFields(calendar2, fields, overflow);
      return CreateTemporalYearMonth(isoDate, calendar2);
    }
    add(temporalDurationLike, options = void 0) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      return AddDurationToYearMonth("add", this, temporalDurationLike, options);
    }
    subtract(temporalDurationLike, options = void 0) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      return AddDurationToYearMonth("subtract", this, temporalDurationLike, options);
    }
    until(other, options = void 0) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainYearMonth("until", this, other, options);
    }
    since(other, options = void 0) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalPlainYearMonth("since", this, other, options);
    }
    equals(other) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      other = ToTemporalYearMonth(other);
      if (CompareISODate(GetSlot(this, ISO_DATE), GetSlot(other, ISO_DATE)) !== 0) return false;
      return CalendarEquals(GetSlot(this, CALENDAR), GetSlot(other, CALENDAR));
    }
    toString(options = void 0) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const showCalendar = GetTemporalShowCalendarNameOption(resolvedOptions2);
      return TemporalYearMonthToString(this, showCalendar);
    }
    toJSON() {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      return TemporalYearMonthToString(this);
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      return CreateDateTimeFormat(locales, options, "date").format(this);
    }
    valueOf() {
      ValueOfThrows("PlainYearMonth");
    }
    toPlainDate(item) {
      if (!IsTemporalYearMonth(this)) throw new TypeError2("invalid receiver");
      if (Type(item) !== "Object") throw new TypeError2("argument should be an object");
      const calendar2 = GetSlot(this, CALENDAR);
      const fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE), "year-month");
      const inputFields = PrepareCalendarFields(
        calendar2,
        item,
        "only-day",
        "no-non-calendar-fields",
        "no-required-fields"
      );
      const mergedFields = CalendarMergeFields(calendar2, fields, inputFields);
      const isoDate = CalendarDateFromFields(calendar2, mergedFields, "constrain");
      return CreateTemporalDate(isoDate, calendar2);
    }
    static from(item, options = void 0) {
      return ToTemporalYearMonth(item, options);
    }
    static compare(one, two) {
      one = ToTemporalYearMonth(one);
      two = ToTemporalYearMonth(two);
      return CompareISODate(GetSlot(one, ISO_DATE), GetSlot(two, ISO_DATE));
    }
  };
  setLength(PlainYearMonth, 2);
  MakeIntrinsicClass(PlainYearMonth, "Temporal.PlainYearMonth");
  installNative(
    PlainYearMonth.prototype,
    {
      year: 400,
      month: 401,
      monthCode: 402,
      calendarId: 403,
      toString: 404,
      toJSON: 405,
      add: 406,
      subtract: 407,
      equals: 408,
      era: 409,
      eraYear: 410,
      daysInMonth: 411,
      daysInYear: 412,
      monthsInYear: 413,
      inLeapYear: 414,
      with: 415
    },
    PlainYearMonth.prototype
  );
  installNative(PlainYearMonth, { compare: 490, from: 491 }, PlainYearMonth.prototype);

  // .bundle/polyfill/plainmonthday.mjs
  var initMonthDay = nativeFunction(599, () => false);
  var PlainMonthDay = class {
    static {
      __name(this, "PlainMonthDay");
    }
    constructor(isoMonth, isoDay, calendar2, referenceISOYear) {
      if (initMonthDay(this, isoMonth, isoDay, calendar2, referenceISOYear)) return;
      if (calendar2 === void 0) calendar2 = "iso8601";
      if (referenceISOYear === void 0) referenceISOYear = 1972;
      const month = SnapToInteger(isoMonth, "truncate", "isoMonth");
      const day = SnapToInteger(isoDay, "truncate", "isoDay");
      calendar2 = RequireString(calendar2);
      calendar2 = CanonicalizeCalendar(calendar2);
      const year = SnapToInteger(referenceISOYear, "truncate", "referenceISOYear");
      const isoDate = CreateISODateRecord(year, month, day);
      CreateTemporalMonthDaySlots(this, isoDate, calendar2);
    }
    get monthCode() {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { monthCode: true }).monthCode;
    }
    get day() {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      const isoDate = GetSlot(this, ISO_DATE);
      return calendarImplForObj(this).isoToDate(isoDate, { day: true }).day;
    }
    get calendarId() {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, CALENDAR);
    }
    with(temporalMonthDayLike, options = void 0) {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      if (Type(temporalMonthDayLike) !== "Object") {
        throw new TypeError2("invalid argument");
      }
      RejectTemporalLikeObject(temporalMonthDayLike);
      const calendar2 = GetSlot(this, CALENDAR);
      let fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE), "month-day");
      const partialMonthDay = PrepareCalendarFields(
        calendar2,
        temporalMonthDayLike,
        "date-fields",
        "no-non-calendar-fields",
        "partial"
      );
      fields = CalendarMergeFields(calendar2, fields, partialMonthDay);
      const overflow = GetTemporalOverflowOption(GetOptionsObject(options));
      const isoDate = CalendarMonthDayFromFields(calendar2, fields, overflow);
      return CreateTemporalMonthDay(isoDate, calendar2);
    }
    equals(other) {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      other = ToTemporalMonthDay(other);
      if (CompareISODate(GetSlot(this, ISO_DATE), GetSlot(other, ISO_DATE)) !== 0) return false;
      return CalendarEquals(GetSlot(this, CALENDAR), GetSlot(other, CALENDAR));
    }
    toString(options = void 0) {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const showCalendar = GetTemporalShowCalendarNameOption(resolvedOptions2);
      return TemporalMonthDayToString(this, showCalendar);
    }
    toJSON() {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      return TemporalMonthDayToString(this);
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      return CreateDateTimeFormat(locales, options, "date").format(this);
    }
    valueOf() {
      ValueOfThrows("PlainMonthDay");
    }
    toPlainDate(item) {
      if (!IsTemporalMonthDay(this)) throw new TypeError2("invalid receiver");
      if (Type(item) !== "Object") throw new TypeError2("argument should be an object");
      const calendar2 = GetSlot(this, CALENDAR);
      const fields = ISODateToFields(calendar2, GetSlot(this, ISO_DATE), "month-day");
      const inputFields = PrepareCalendarFields(
        calendar2,
        item,
        "only-year",
        "no-non-calendar-fields",
        "no-required-fields"
      );
      let mergedFields = CalendarMergeFields(calendar2, fields, inputFields);
      const isoDate = CalendarDateFromFields(calendar2, mergedFields, "constrain");
      return CreateTemporalDate(isoDate, calendar2);
    }
    static from(item, options = void 0) {
      return ToTemporalMonthDay(item, options);
    }
  };
  setLength(PlainMonthDay, 2);
  MakeIntrinsicClass(PlainMonthDay, "Temporal.PlainMonthDay");
  installNative(
    PlainMonthDay.prototype,
    { monthCode: 500, day: 501, calendarId: 502, toString: 503, toJSON: 504, equals: 505, with: 506 },
    PlainMonthDay.prototype
  );
  installNative(PlainMonthDay, { from: 591 }, PlainMonthDay.prototype);

  // .bundle/polyfill/zoneddatetime.mjs
  var initZoned = nativeFunction(799, () => false);
  var customResolvedOptions = DateTimeFormat.prototype.resolvedOptions;
  var ZonedDateTime = class _ZonedDateTime {
    static {
      __name(this, "ZonedDateTime");
    }
    constructor(epochNanoseconds, timeZone, calendar2 = "iso8601") {
      if (initZoned(this, epochNanoseconds, timeZone, calendar2)) return;
      if (arguments.length < 1) {
        throw new TypeError2("missing argument: epochNanoseconds is required");
      }
      epochNanoseconds = ToBigInt(epochNanoseconds);
      timeZone = RequireString(timeZone);
      const { tzName, offsetMinutes } = ParseTimeZoneIdentifier(timeZone);
      if (offsetMinutes === void 0) {
        const record = GetAvailableNamedTimeZoneIdentifier(tzName);
        if (!record) throw new RangeError2(`unknown time zone ${tzName}`);
        timeZone = record.identifier;
      } else {
        timeZone = FormatOffsetTimeZoneIdentifier(offsetMinutes);
      }
      calendar2 = RequireString(calendar2);
      calendar2 = CanonicalizeCalendar(calendar2);
      CreateTemporalZonedDateTimeSlots(this, epochNanoseconds, timeZone, calendar2);
    }
    get calendarId() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, CALENDAR);
    }
    get timeZoneId() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return GetSlot(this, TIME_ZONE);
    }
    get year() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { year: true }).year;
    }
    get month() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { month: true }).month;
    }
    get monthCode() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { monthCode: true }).monthCode;
    }
    get day() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { day: true }).day;
    }
    get hour() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return dateTime(this).time.hour;
    }
    get minute() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return dateTime(this).time.minute;
    }
    get second() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return dateTime(this).time.second;
    }
    get millisecond() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return dateTime(this).time.millisecond;
    }
    get microsecond() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return dateTime(this).time.microsecond;
    }
    get nanosecond() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return dateTime(this).time.nanosecond;
    }
    get era() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { era: true }).era;
    }
    get eraYear() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { eraYear: true }).eraYear;
    }
    get epochMilliseconds() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const value = GetSlot(this, EPOCHNANOSECONDS);
      return epochNsToMs(value, "floor");
    }
    get epochNanoseconds() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return BigIntIfAvailable(GetSlot(this, EPOCHNANOSECONDS));
    }
    get dayOfWeek() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { dayOfWeek: true }).dayOfWeek;
    }
    get dayOfYear() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { dayOfYear: true }).dayOfYear;
    }
    get weekOfYear() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { weekOfYear: true }).weekOfYear.week;
    }
    get yearOfWeek() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { weekOfYear: true }).weekOfYear.year;
    }
    get hoursInDay() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const timeZone = GetSlot(this, TIME_ZONE);
      const today = dateTime(this).isoDate;
      const tomorrow = AddDaysToISODate(today, 1);
      const todayNs = GetStartOfDay(timeZone, today);
      const tomorrowNs = GetStartOfDay(timeZone, tomorrow);
      const diff = TimeDuration.fromEpochNsDiff(todayNs, tomorrowNs);
      return TotalTimeDuration(diff, "hour");
    }
    get daysInWeek() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { daysInWeek: true }).daysInWeek;
    }
    get daysInMonth() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { daysInMonth: true }).daysInMonth;
    }
    get daysInYear() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { daysInYear: true }).daysInYear;
    }
    get monthsInYear() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { monthsInYear: true }).monthsInYear;
    }
    get inLeapYear() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return calendarImplForObj(this).isoToDate(dateTime(this).isoDate, { inLeapYear: true }).inLeapYear;
    }
    get offset() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const offsetNs = GetOffsetNanosecondsFor(GetSlot(this, TIME_ZONE), GetSlot(this, EPOCHNANOSECONDS));
      return FormatUTCOffsetNanoseconds(offsetNs);
    }
    get offsetNanoseconds() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return GetOffsetNanosecondsFor(GetSlot(this, TIME_ZONE), GetSlot(this, EPOCHNANOSECONDS));
    }
    with(temporalZonedDateTimeLike, options = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      if (Type(temporalZonedDateTimeLike) !== "Object") {
        throw new TypeError2("invalid zoned-date-time-like");
      }
      RejectTemporalLikeObject(temporalZonedDateTimeLike);
      const calendar2 = GetSlot(this, CALENDAR);
      const timeZone = GetSlot(this, TIME_ZONE);
      const epochNs = GetSlot(this, EPOCHNANOSECONDS);
      const offsetNs = GetOffsetNanosecondsFor(timeZone, epochNs);
      const isoDateTime = dateTime(this);
      let fields = ISODateToFields(calendar2, isoDateTime.isoDate);
      fields = {
        ...fields,
        ...isoDateTime.time,
        offset: FormatUTCOffsetNanoseconds(offsetNs)
      };
      const partialZonedDateTime = PrepareCalendarFields(
        calendar2,
        temporalZonedDateTimeLike,
        "date-fields",
        "time-fields-with-offset",
        "partial"
      );
      fields = CalendarMergeFields(calendar2, fields, partialZonedDateTime);
      const resolvedOptions2 = GetOptionsObject(options);
      const disambiguation = GetTemporalDisambiguationOption(resolvedOptions2);
      const offset2 = GetTemporalOffsetOption(resolvedOptions2, "prefer");
      const overflow = GetTemporalOverflowOption(resolvedOptions2);
      const newDateTime = InterpretTemporalDateTimeFields(calendar2, fields, overflow);
      const newOffsetNs = ParseDateTimeUTCOffset(fields.offset);
      const epochNanoseconds = InterpretISODateTimeOffset(
        newDateTime.isoDate,
        newDateTime.time,
        "option",
        newOffsetNs,
        timeZone,
        disambiguation,
        offset2,
        /* matchMinute = */
        false
      );
      return CreateTemporalZonedDateTime(epochNanoseconds, timeZone, calendar2);
    }
    withPlainTime(temporalTime = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const timeZone = GetSlot(this, TIME_ZONE);
      const calendar2 = GetSlot(this, CALENDAR);
      const iso = dateTime(this).isoDate;
      let epochNs;
      if (temporalTime === void 0) {
        epochNs = GetStartOfDay(timeZone, iso);
      } else {
        temporalTime = ToTemporalTime(temporalTime);
        const dt = { isoDate: iso, time: GetSlot(temporalTime, TIME) };
        epochNs = GetEpochNanosecondsFor(timeZone, dt, "compatible");
      }
      return CreateTemporalZonedDateTime(epochNs, timeZone, calendar2);
    }
    withTimeZone(timeZone) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      timeZone = ToTemporalTimeZoneIdentifier(timeZone);
      return CreateTemporalZonedDateTime(GetSlot(this, EPOCHNANOSECONDS), timeZone, GetSlot(this, CALENDAR));
    }
    withCalendar(calendar2) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      calendar2 = ToTemporalCalendarIdentifier(calendar2);
      return CreateTemporalZonedDateTime(GetSlot(this, EPOCHNANOSECONDS), GetSlot(this, TIME_ZONE), calendar2);
    }
    add(temporalDurationLike, options = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return AddDurationToZonedDateTime("add", this, temporalDurationLike, options);
    }
    subtract(temporalDurationLike, options = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return AddDurationToZonedDateTime("subtract", this, temporalDurationLike, options);
    }
    until(other, options = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalZonedDateTime("until", this, other, options);
    }
    since(other, options = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalZonedDateTime("since", this, other, options);
    }
    round(roundTo) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      if (roundTo === void 0) throw new TypeError2("options parameter is required");
      if (Type(roundTo) === "String") {
        const stringParam = roundTo;
        roundTo = ObjectCreate(null);
        roundTo.smallestUnit = stringParam;
      } else {
        roundTo = GetOptionsObject(roundTo);
      }
      const roundingIncrement = GetRoundingIncrementOption(roundTo);
      const roundingMode = GetRoundingModeOption(roundTo, "halfExpand");
      const smallestUnit = GetTemporalUnitValuedOption(roundTo, "smallestUnit", REQUIRED);
      ValidateTemporalUnitValue(smallestUnit, "time", ["day"]);
      const maximumIncrements = {
        day: 1,
        hour: 24,
        minute: 60,
        second: 60,
        millisecond: 1e3,
        microsecond: 1e3,
        nanosecond: 1e3
      };
      const maximum = maximumIncrements[smallestUnit];
      const inclusive = maximum === 1;
      ValidateTemporalRoundingIncrement(roundingIncrement, maximum, inclusive);
      if (smallestUnit === "nanosecond" && roundingIncrement === 1) {
        return CreateTemporalZonedDateTime(
          GetSlot(this, EPOCHNANOSECONDS),
          GetSlot(this, TIME_ZONE),
          GetSlot(this, CALENDAR)
        );
      }
      const timeZone = GetSlot(this, TIME_ZONE);
      let thisNs = GetSlot(this, EPOCHNANOSECONDS);
      const iso = dateTime(this);
      let epochNanoseconds;
      if (smallestUnit === "day") {
        const dateStart = iso.isoDate;
        const dateEnd = AddDaysToISODate(dateStart, 1);
        const startNs = GetStartOfDay(timeZone, dateStart);
        0;
        const endNs = GetStartOfDay(timeZone, dateEnd);
        if (thisNs >= endNs) thisNs = endNs - 1n;
        const dayLengthNs = endNs - startNs;
        const dayProgressNs = TimeDuration.fromEpochNsDiff(startNs, thisNs);
        const roundedDayNs = dayProgressNs.round(dayLengthNs, roundingMode);
        epochNanoseconds = roundedDayNs.addToEpochNs(startNs);
      } else {
        const roundedDateTime = RoundISODateTime(iso, roundingIncrement, smallestUnit, roundingMode);
        const offsetNs = GetOffsetNanosecondsFor(timeZone, thisNs);
        epochNanoseconds = InterpretISODateTimeOffset(
          roundedDateTime.isoDate,
          roundedDateTime.time,
          "option",
          offsetNs,
          timeZone,
          "compatible",
          "prefer",
          /* matchMinute = */
          false
        );
      }
      return CreateTemporalZonedDateTime(epochNanoseconds, timeZone, GetSlot(this, CALENDAR));
    }
    equals(other) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      other = ToTemporalZonedDateTime(other);
      const one = GetSlot(this, EPOCHNANOSECONDS);
      const two = GetSlot(other, EPOCHNANOSECONDS);
      if (one !== two) return false;
      if (!TimeZoneEquals(GetSlot(this, TIME_ZONE), GetSlot(other, TIME_ZONE))) return false;
      return CalendarEquals(GetSlot(this, CALENDAR), GetSlot(other, CALENDAR));
    }
    toString(options = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const showCalendar = GetTemporalShowCalendarNameOption(resolvedOptions2);
      const digits = GetTemporalFractionalSecondDigitsOption(resolvedOptions2);
      const showOffset = GetTemporalShowOffsetOption(resolvedOptions2);
      const roundingMode = GetRoundingModeOption(resolvedOptions2, "trunc");
      const smallestUnit = GetTemporalUnitValuedOption(resolvedOptions2, "smallestUnit");
      const showTimeZone = GetTemporalShowTimeZoneNameOption(resolvedOptions2);
      ValidateTemporalUnitValue(smallestUnit, "time");
      if (smallestUnit === "hour") throw new RangeError2('smallestUnit must be a time unit other than "hour"');
      const { precision, unit, increment } = ToSecondsStringPrecisionRecord(smallestUnit, digits);
      return TemporalZonedDateTimeToString(this, precision, showCalendar, showTimeZone, showOffset, {
        unit,
        increment,
        roundingMode
      });
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      const resolvedOptions2 = GetOptionsObject(options);
      const optionsCopy = ObjectCreate(null);
      CopyDataProperties(optionsCopy, resolvedOptions2, ["timeZone"]);
      if (resolvedOptions2.timeZone !== void 0) {
        throw new TypeError2("ZonedDateTime toLocaleString does not accept a timeZone option");
      }
      if (optionsCopy.year === void 0 && optionsCopy.month === void 0 && optionsCopy.day === void 0 && optionsCopy.era === void 0 && optionsCopy.weekday === void 0 && optionsCopy.dateStyle === void 0 && optionsCopy.hour === void 0 && optionsCopy.minute === void 0 && optionsCopy.second === void 0 && optionsCopy.fractionalSecondDigits === void 0 && optionsCopy.timeStyle === void 0 && optionsCopy.dayPeriod === void 0 && optionsCopy.timeZoneName === void 0) {
        optionsCopy.timeZoneName = "short";
      }
      optionsCopy.timeZone = GetSlot(this, TIME_ZONE);
      const formatter = new DateTimeFormat(locales, optionsCopy);
      const localeCalendarIdentifier = Call(customResolvedOptions, formatter, []).calendar;
      const calendarIdentifier = GetSlot(this, CALENDAR);
      if (calendarIdentifier !== "iso8601" && localeCalendarIdentifier !== "iso8601" && !CalendarEquals(localeCalendarIdentifier, calendarIdentifier)) {
        throw new RangeError2(
          `cannot format ZonedDateTime with calendar ${calendarIdentifier} in locale with calendar ${localeCalendarIdentifier}`
        );
      }
      const Instant2 = GetIntrinsic2("%Temporal.Instant%");
      return formatter.format(new Instant2(GetSlot(this, EPOCHNANOSECONDS)));
    }
    toJSON() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return TemporalZonedDateTimeToString(this, "auto");
    }
    valueOf() {
      ValueOfThrows("ZonedDateTime");
    }
    startOfDay() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const timeZone = GetSlot(this, TIME_ZONE);
      const isoDate = dateTime(this).isoDate;
      const epochNanoseconds = GetStartOfDay(timeZone, isoDate);
      return CreateTemporalZonedDateTime(epochNanoseconds, timeZone, GetSlot(this, CALENDAR));
    }
    getTimeZoneTransition(directionParam) {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const timeZone = GetSlot(this, TIME_ZONE);
      if (directionParam === void 0) throw new TypeError2("options parameter is required");
      if (Type(directionParam) === "String") {
        const stringParam = directionParam;
        directionParam = ObjectCreate(null);
        directionParam.direction = stringParam;
      } else {
        directionParam = GetOptionsObject(directionParam);
      }
      const direction = GetDirectionOption(directionParam);
      0;
      if (IsOffsetTimeZoneIdentifier(timeZone) || timeZone === "UTC") {
        return null;
      }
      const thisEpochNanoseconds = GetSlot(this, EPOCHNANOSECONDS);
      const epochNanoseconds = direction === "next" ? GetNamedTimeZoneNextTransition(timeZone, thisEpochNanoseconds) : GetNamedTimeZonePreviousTransition(timeZone, thisEpochNanoseconds);
      return epochNanoseconds === null ? null : new _ZonedDateTime(epochNanoseconds, timeZone, GetSlot(this, CALENDAR));
    }
    toInstant() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      const TemporalInstant = GetIntrinsic2("%Temporal.Instant%");
      return new TemporalInstant(GetSlot(this, EPOCHNANOSECONDS));
    }
    toPlainDate() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return CreateTemporalDate(dateTime(this).isoDate, GetSlot(this, CALENDAR));
    }
    toPlainTime() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return CreateTemporalTime(dateTime(this).time);
    }
    toPlainDateTime() {
      if (!IsTemporalZonedDateTime(this)) throw new TypeError2("invalid receiver");
      return CreateTemporalDateTime(dateTime(this), GetSlot(this, CALENDAR));
    }
    static from(item, options = void 0) {
      return ToTemporalZonedDateTime(item, options);
    }
    static compare(one, two) {
      one = ToTemporalZonedDateTime(one);
      two = ToTemporalZonedDateTime(two);
      const ns1 = GetSlot(one, EPOCHNANOSECONDS);
      const ns2 = GetSlot(two, EPOCHNANOSECONDS);
      if (ns1 < ns2) return -1;
      if (ns1 > ns2) return 1;
      return 0;
    }
  };
  MakeIntrinsicClass(ZonedDateTime, "Temporal.ZonedDateTime");
  function dateTime(zdt) {
    return GetISODateTimeFor(GetSlot(zdt, TIME_ZONE), GetSlot(zdt, EPOCHNANOSECONDS));
  }
  __name(dateTime, "dateTime");

  // .bundle/polyfill/instant.mjs
  var initInstant = nativeFunction(699, () => false);
  var Instant = class _Instant {
    static {
      __name(this, "Instant");
    }
    constructor(epochNanoseconds) {
      if (initInstant(this, epochNanoseconds)) return;
      if (arguments.length < 1) {
        throw new TypeError2("missing argument: epochNanoseconds is required");
      }
      const ns = ToBigInt(epochNanoseconds);
      ValidateEpochNanoseconds(ns);
      CreateSlots(this);
      SetSlot(this, EPOCHNANOSECONDS, ns);
      if (typeof __debug__ !== "undefined" && __debug__) {
        const iso = GetISOPartsFromEpoch(ns);
        const repr = ISODateTimeToString(iso, "iso8601", "auto", "never") + "Z";
        ObjectDefineProperty(this, "_repr_", {
          value: `${this[SymbolToStringTag]} <${repr}>`,
          writable: false,
          enumerable: false,
          configurable: false
        });
      }
    }
    get epochMilliseconds() {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      const value = bigInt(GetSlot(this, EPOCHNANOSECONDS));
      return epochNsToMs(value, "floor");
    }
    get epochNanoseconds() {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      return BigIntIfAvailable(GetSlot(this, EPOCHNANOSECONDS));
    }
    add(temporalDurationLike) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      return AddDurationToInstant("add", this, temporalDurationLike);
    }
    subtract(temporalDurationLike) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      return AddDurationToInstant("subtract", this, temporalDurationLike);
    }
    until(other, options = void 0) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalInstant("until", this, other, options);
    }
    since(other, options = void 0) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      return DifferenceTemporalInstant("since", this, other, options);
    }
    round(roundTo) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      if (roundTo === void 0) throw new TypeError2("options parameter is required");
      if (Type(roundTo) === "String") {
        const stringParam = roundTo;
        roundTo = ObjectCreate(null);
        roundTo.smallestUnit = stringParam;
      } else {
        roundTo = GetOptionsObject(roundTo);
      }
      const roundingIncrement = GetRoundingIncrementOption(roundTo);
      const roundingMode = GetRoundingModeOption(roundTo, "halfExpand");
      const smallestUnit = GetTemporalUnitValuedOption(roundTo, "smallestUnit", REQUIRED);
      ValidateTemporalUnitValue(smallestUnit, "time");
      const maximumIncrements = {
        hour: 24,
        minute: 1440,
        second: 86400,
        millisecond: 864e5,
        microsecond: 864e8,
        nanosecond: 864e11
      };
      ValidateTemporalRoundingIncrement(roundingIncrement, maximumIncrements[smallestUnit], true);
      const ns = GetSlot(this, EPOCHNANOSECONDS);
      const roundedNs = RoundTemporalInstant(ns, roundingIncrement, smallestUnit, roundingMode);
      return new _Instant(roundedNs);
    }
    equals(other) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      other = ToTemporalInstant(other);
      const one = GetSlot(this, EPOCHNANOSECONDS);
      const two = GetSlot(other, EPOCHNANOSECONDS);
      return one === two;
    }
    toString(options = void 0) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      const resolvedOptions2 = GetOptionsObject(options);
      const digits = GetTemporalFractionalSecondDigitsOption(resolvedOptions2);
      const roundingMode = GetRoundingModeOption(resolvedOptions2, "trunc");
      const smallestUnit = GetTemporalUnitValuedOption(resolvedOptions2, "smallestUnit");
      let timeZone = resolvedOptions2.timeZone;
      ValidateTemporalUnitValue(smallestUnit, "time");
      if (smallestUnit === "hour") throw new RangeError2('smallestUnit must be a time unit other than "hour"');
      if (timeZone !== void 0) timeZone = ToTemporalTimeZoneIdentifier(timeZone);
      const { precision, unit, increment } = ToSecondsStringPrecisionRecord(smallestUnit, digits);
      const ns = GetSlot(this, EPOCHNANOSECONDS);
      const roundedNs = RoundTemporalInstant(ns, increment, unit, roundingMode);
      const roundedInstant = new _Instant(roundedNs);
      return TemporalInstantToString(roundedInstant, timeZone, precision);
    }
    toJSON() {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      return TemporalInstantToString(this, void 0, "auto");
    }
    toLocaleString(locales = void 0, options = void 0) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      if (available()) return localeString(this, locales, options);
      return new DateTimeFormat(locales, options).format(this);
    }
    valueOf() {
      ValueOfThrows("Instant");
    }
    toZonedDateTimeISO(timeZone) {
      if (!IsTemporalInstant(this)) throw new TypeError2("invalid receiver");
      timeZone = ToTemporalTimeZoneIdentifier(timeZone);
      return CreateTemporalZonedDateTime(GetSlot(this, EPOCHNANOSECONDS), timeZone, "iso8601");
    }
    static fromEpochMilliseconds(epochMilliseconds) {
      epochMilliseconds = ToNumber(epochMilliseconds);
      const epochNanoseconds = bigInt(epochMilliseconds) * 1000000n;
      ValidateEpochNanoseconds(epochNanoseconds);
      return new _Instant(epochNanoseconds);
    }
    static fromEpochNanoseconds(epochNanoseconds) {
      epochNanoseconds = ToBigInt(epochNanoseconds);
      ValidateEpochNanoseconds(epochNanoseconds);
      return new _Instant(epochNanoseconds);
    }
    static from(item) {
      return ToTemporalInstant(item);
    }
    static compare(one, two) {
      one = ToTemporalInstant(one);
      two = ToTemporalInstant(two);
      one = GetSlot(one, EPOCHNANOSECONDS);
      two = GetSlot(two, EPOCHNANOSECONDS);
      if (one < two) return -1;
      if (one > two) return 1;
      return 0;
    }
  };
  MakeIntrinsicClass(Instant, "Temporal.Instant");

  // .bundle/polyfill/now.mjs
  function SystemDateTime(timeZone) {
    return GetISODateTimeFor(timeZone, SystemUTCEpochNanoSeconds());
  }
  __name(SystemDateTime, "SystemDateTime");
  var instant = /* @__PURE__ */ __name(() => {
    const Instant2 = GetIntrinsic2("%Temporal.Instant%");
    return new Instant2(SystemUTCEpochNanoSeconds());
  }, "instant");
  var plainDateTimeISO = /* @__PURE__ */ __name((temporalTimeZoneLike = DefaultTimeZone()) => {
    const timeZone = ToTemporalTimeZoneIdentifier(temporalTimeZoneLike);
    const isoDateTime = SystemDateTime(timeZone);
    return CreateTemporalDateTime(isoDateTime, "iso8601");
  }, "plainDateTimeISO");
  var zonedDateTimeISO = /* @__PURE__ */ __name((temporalTimeZoneLike = DefaultTimeZone()) => {
    const timeZone = ToTemporalTimeZoneIdentifier(temporalTimeZoneLike);
    return CreateTemporalZonedDateTime(SystemUTCEpochNanoSeconds(), timeZone, "iso8601");
  }, "zonedDateTimeISO");
  var plainDateISO = /* @__PURE__ */ __name((temporalTimeZoneLike = DefaultTimeZone()) => {
    const timeZone = ToTemporalTimeZoneIdentifier(temporalTimeZoneLike);
    const isoDateTime = SystemDateTime(timeZone);
    return CreateTemporalDate(isoDateTime.isoDate, "iso8601");
  }, "plainDateISO");
  var plainTimeISO = /* @__PURE__ */ __name((temporalTimeZoneLike = DefaultTimeZone()) => {
    const timeZone = ToTemporalTimeZoneIdentifier(temporalTimeZoneLike);
    const isoDateTime = SystemDateTime(timeZone);
    return CreateTemporalTime(isoDateTime.time);
  }, "plainTimeISO");
  var timeZoneId = /* @__PURE__ */ __name(() => {
    return DefaultTimeZone();
  }, "timeZoneId");
  var Now = {
    instant,
    plainDateTimeISO,
    plainDateISO,
    plainTimeISO,
    timeZoneId,
    zonedDateTimeISO
  };
  ObjectDefineProperty(Now, SymbolToStringTag, {
    value: "Temporal.Now",
    writable: false,
    enumerable: false,
    configurable: true
  });

  // .bundle/polyfill/exactnative.mjs
  installNative(
    Instant.prototype,
    {
      epochMilliseconds: 600,
      epochNanoseconds: 601,
      toString: 602,
      toJSON: 603,
      add: 604,
      subtract: 605,
      round: 608,
      equals: 609
    },
    Instant.prototype
  );
  installNative(Instant.prototype, { until: 606, since: 607 }, Duration.prototype);
  installNative(Instant.prototype, { toZonedDateTimeISO: 610 }, ZonedDateTime.prototype);
  installNative(
    Instant,
    { fromEpochMilliseconds: 620, fromEpochNanoseconds: 621, from: 622, compare: 623 },
    Instant.prototype
  );
  installNative(
    ZonedDateTime.prototype,
    {
      calendarId: 700,
      timeZoneId: 701,
      year: 702,
      month: 703,
      monthCode: 704,
      day: 705,
      hour: 706,
      minute: 707,
      second: 708,
      millisecond: 709,
      microsecond: 710,
      nanosecond: 711,
      era: 712,
      eraYear: 713,
      epochMilliseconds: 714,
      epochNanoseconds: 715,
      dayOfWeek: 716,
      dayOfYear: 717,
      weekOfYear: 718,
      yearOfWeek: 719,
      hoursInDay: 720,
      daysInWeek: 721,
      daysInMonth: 722,
      daysInYear: 723,
      monthsInYear: 724,
      inLeapYear: 725,
      offset: 726,
      offsetNanoseconds: 727,
      withTimeZone: 730,
      withPlainTime: 731,
      add: 732,
      subtract: 733,
      round: 734,
      equals: 735,
      toString: 736,
      toJSON: 737,
      startOfDay: 738,
      getTimeZoneTransition: 739,
      with: 746
    },
    ZonedDateTime.prototype
  );
  installNative(ZonedDateTime.prototype, { until: 740, since: 741 }, Duration.prototype);
  installNative(ZonedDateTime.prototype, { toInstant: 742 }, Instant.prototype);
  installNative(ZonedDateTime.prototype, { toPlainDate: 743 }, PlainDate.prototype);
  installNative(ZonedDateTime.prototype, { toPlainTime: 744 }, PlainTime.prototype);
  installNative(ZonedDateTime.prototype, { toPlainDateTime: 745 }, PlainDateTime.prototype);
  installNative(ZonedDateTime, { from: 750, compare: 751 }, ZonedDateTime.prototype);
  installNative(Now, { instant: 800, timeZoneId: 805 }, Instant.prototype);
  installNative(Now, { zonedDateTimeISO: 801 }, ZonedDateTime.prototype);
  installNative(Now, { plainDateTimeISO: 802 }, PlainDateTime.prototype);
  installNative(Now, { plainDateISO: 803 }, PlainDate.prototype);
  installNative(Now, { plainTimeISO: 804 }, PlainTime.prototype);

  // .bundle/polyfill/temporal.mjs
  installNative(PlainDate.prototype, { until: 121, since: 122 }, Duration.prototype);
  installNative(PlainTime.prototype, { until: 213, since: 214 }, Duration.prototype);
  installNative(PlainDateTime.prototype, { until: 321, since: 322 }, Duration.prototype);
  installNative(PlainDateTime.prototype, { toPlainDate: 339 }, PlainDate.prototype);
  installNative(PlainDateTime.prototype, { toPlainTime: 340 }, PlainTime.prototype);
  installNative(PlainYearMonth.prototype, { until: 421, since: 422 }, Duration.prototype);
  installNative(PlainYearMonth.prototype, { toPlainDate: 416 }, PlainDate.prototype);
  installNative(PlainMonthDay.prototype, { toPlainDate: 507 }, PlainDate.prototype);
  installNative(PlainDate.prototype, { toPlainDateTime: 124 }, PlainDateTime.prototype);
  installNative(PlainDate.prototype, { toPlainYearMonth: 125 }, PlainYearMonth.prototype);
  installNative(PlainDate.prototype, { toPlainMonthDay: 126 }, PlainMonthDay.prototype);
  installNative(PlainDate.prototype, { toZonedDateTime: 127 }, ZonedDateTime.prototype);

  // .bundle/polyfill/legacydate.mjs
  var LegacyDateImpl = class {
    static {
      __name(this, "LegacyDateImpl");
    }
    toTemporalInstant() {
      const epochNanoseconds = bigInt(Call(DatePrototypeValueOf, this, [])) * 1000000n;
      return new Instant(BigIntIfAvailable(epochNanoseconds));
    }
  };
  var toTemporalInstant = LegacyDateImpl.prototype.toTemporalInstant;

  // .bundle/polyfill/shim.mjs
  ObjectDefineProperty(globalThis, "Temporal", {
    value: {},
    writable: true,
    enumerable: false,
    configurable: true
  });
  copy(globalThis.Temporal, temporal_exports);
  ObjectDefineProperty(globalThis.Temporal, SymbolToStringTag, {
    value: "Temporal",
    writable: false,
    enumerable: false,
    configurable: true
  });
  copy(globalThis.Temporal.Now, Now);
  connect({
    kind(item) {
      if (IsTemporalInstant(item)) return 1;
      if (IsTemporalDate(item)) return 3;
      if (IsTemporalDateTime(item)) return 4;
      if (IsTemporalTime(item)) return 5;
      if (IsTemporalYearMonth(item)) return 6;
      if (IsTemporalMonthDay(item)) return 7;
      if (IsTemporalZonedDateTime(item)) return 8;
      if (IsTemporalDuration(item)) return 9;
      return 2;
    },
    fields(item) {
      if (IsTemporalTime(item)) {
        const time2 = GetSlot(item, TIME);
        return [1970, 1, 1, time2.hour, time2.minute, time2.second, time2.millisecond];
      }
      if (IsTemporalDateTime(item)) {
        const { isoDate: isoDate2, time: time2 } = GetSlot(item, ISO_DATE_TIME);
        return [isoDate2.year, isoDate2.month, isoDate2.day, time2.hour, time2.minute, time2.second, time2.millisecond];
      }
      const isoDate = GetSlot(item, ISO_DATE);
      return [isoDate.year, isoDate.month, isoDate.day, 12, 0, 0, 0];
    },
    epochMs(item) {
      return epochNsToMs(GetSlot(item, EPOCHNANOSECONDS), "floor");
    },
    calendar(item) {
      return GetSlot(item, CALENDAR);
    },
    timeZone(item) {
      return GetSlot(item, TIME_ZONE);
    },
    duration(item) {
      return [
        GetSlot(item, YEARS),
        GetSlot(item, MONTHS),
        GetSlot(item, WEEKS),
        GetSlot(item, DAYS),
        GetSlot(item, HOURS),
        GetSlot(item, MINUTES),
        GetSlot(item, SECONDS),
        GetSlot(item, MILLISECONDS),
        GetSlot(item, MICROSECONDS),
        GetSlot(item, NANOSECONDS)
      ];
    }
  });
  ObjectDefineProperty(globalThis.Date.prototype, "toTemporalInstant", {
    value: toTemporalInstant,
    writable: true,
    enumerable: false,
    configurable: true
  });
  function copy(target, source) {
    const props = ObjectGetOwnPropertyNames(source);
    for (let i = 0; i < props.length; i++) {
      const prop = props[i];
      ObjectDefineProperty(target, prop, {
        value: source[prop],
        writable: true,
        enumerable: false,
        configurable: true
      });
    }
  }
  __name(copy, "copy");
  var types = [
    globalThis.Temporal.Instant,
    globalThis.Temporal.PlainDate,
    globalThis.Temporal.PlainDateTime,
    globalThis.Temporal.Duration,
    globalThis.Temporal.PlainMonthDay,
    // globalThis.Temporal.Now, // plain object (not a constructor), so no `prototype`
    globalThis.Temporal.PlainTime,
    globalThis.Temporal.PlainYearMonth,
    globalThis.Temporal.ZonedDateTime
  ];
  for (let i = 0; i < types.length; i++) {
    const type = types[i];
    const descriptor = ObjectGetOwnPropertyDescriptor(type, "prototype");
    if (descriptor.configurable || descriptor.enumerable || descriptor.writable) {
      descriptor.configurable = false;
      descriptor.enumerable = false;
      descriptor.writable = false;
      ObjectDefineProperty(type, "prototype", descriptor);
    }
  }
})();
