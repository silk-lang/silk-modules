import {
  // constructors and similar
  Date as DateCtor,
  Map as MapCtor,
  Set as SetCtor,
  WeakMap as WeakMapCtor,

  // error constructors
  RangeError as RangeErrorCtor,
  TypeError as TypeErrorCtor,

  // class static functions and methods
  ArrayFrom,
  ArrayPrototypeFilter,
  ArrayPrototypeFind,
  ArrayPrototypeFindIndex,
  ArrayPrototypeForEach,
  ArrayPrototypeIncludes,
  ArrayPrototypeIndexOf,
  ArrayPrototypeSort,
  DatePrototypeToLocaleDateString,
  IntlDateTimeFormat,
  IntlDateTimeFormatPrototypeFormatToParts,
  JSONStringify,
  MapPrototypeEntries,
  MapPrototypeClear,
  MapPrototypeGet,
  MapPrototypeSet,
  MathAbs,
  MathFloor,
  MathRound,
  MathTrunc,
  MathMax,
  MathSign,
  ObjectAssign,
  ObjectEntries,
  ObjectHasOwn,
  RegExpPrototypeExec,
  SetPrototypeAdd,
  SetPrototypeValues,
  StringPrototypeEndsWith,
  StringPrototypeNormalize,
  StringPrototypeReplace,
  StringPrototypeSlice,
  StringPrototypeSplit,
  StringPrototypeStartsWith,
  StringPrototypeToLowerCase,
  SymbolIterator,
  WeakMapPrototypeGet,
  WeakMapPrototypeSet,
  MapIteratorPrototypeNext,
  SetIteratorPrototypeNext,

  // miscellaneous
  now
} from './primordials.mjs';

import { Call as Call } from '../shims/es-abstract.mjs';

import { assert, assertNotReached } from './assert.mjs';
import * as ES from './ecmascript.mjs';
import { DefineIntrinsic } from './intrinsicclass.mjs';
import { CreateMonthCode, ParseMonthCode } from './monthcode.mjs';
import * as NativeCalendar from '../native.mjs';

function arrayFromSet(src) {
  const valuesIterator = Call(SetPrototypeValues, src, []);
  const result = [];
  for (;;) {
    const step = Call(SetIteratorPrototypeNext, valuesIterator, []);
    if (step.done) return result;
    result[result.length] = step.value;
  }
}

function calendarDateWeekOfYear(id, isoDate) {
  // Supports only ISO8601 calendar; can be updated to add support for other calendars.
  // Returns undefined for calendars without a well-defined week calendar system.
  // eslint-disable-next-line max-len
  // Also see: https://github.com/unicode-org/icu/blob/ab72ab1d4a3c3f9beeb7d92b0c7817ca93dfdb04/icu4c/source/i18n/calendar.cpp#L1606
  if (id !== 'iso8601') return { week: undefined, year: undefined };
  const calendar = impl[id];
  let yow = isoDate.year;
  const { dayOfWeek, dayOfYear, daysInYear } = calendar.isoToDate(isoDate, {
    dayOfWeek: true,
    dayOfYear: true,
    daysInYear: true
  });
  const fdow = 1;
  const mdow = 4;

  // For both the input date and the first day of its calendar year, calculate the day of week
  // relative to first day of week in the relevant calendar (e.g., in iso8601, relative to Monday).
  var relDow = (dayOfWeek + 7 - fdow) % 7;
  // Assuming the year length is less than 7000 days.
  var relDowJan1 = (dayOfWeek - dayOfYear + 7001 - fdow) % 7;

  var woy = MathFloor((dayOfYear - 1 + relDowJan1) / 7);
  if (7 - relDowJan1 >= mdow) {
    ++woy;
  }

  // Adjust for weeks at the year end that overlap into the previous or next calendar year.
  if (woy == 0) {
    // Check for last week of previous year; if true, handle the case for
    // first week of next year
    const prevYearCalendar = calendar.isoToDate(calendar.dateAdd(isoDate, { years: -1 }, 'constrain'), {
      daysInYear: true
    });
    var prevDoy = dayOfYear + prevYearCalendar.daysInYear;
    woy = weekNumber(fdow, mdow, prevDoy, dayOfWeek);
    yow--;
  } else {
    // For it to be week 1 of the next year, dayOfYear must be >= lastDoy - 5
    //          L-5                  L
    // doy: 359 360 361 362 363 364 365 001
    // dow:      1   2   3   4   5   6   7
    var lastDoy = daysInYear;
    if (dayOfYear >= lastDoy - 5) {
      var lastRelDow = (relDow + lastDoy - dayOfYear) % 7;
      // lastRelDow must be non-negative because relDow is positive
      // and lastDoy >= dayOfYear
      assert(lastRelDow >= 0);
      if (6 - lastRelDow >= mdow && dayOfYear + 7 - relDow > lastDoy) {
        woy = 1;
        yow++;
      }
    }
  }
  return { week: woy, year: yow };
}

function CompareSurpasses(sign, year, month, day, target) {
  // Optimization: monthCode is not used, instead month codes are compared
  // lexicographically in untilCalendar() before this function is called
  if (year !== target.year) {
    if (sign * (year - target.year) > 0) return true;
  } else if (month !== target.month) {
    if (sign * (month - target.month) > 0) return true;
  } else if (day !== target.day) {
    if (sign * (day - target.day) > 0) return true;
  }
  return false;
}

function ISODateSurpasses(sign, baseDate, years, months, isoDate2) {
  const y0 = baseDate.year + years;
  if (CompareSurpasses(sign, y0, baseDate.month, baseDate.day, isoDate2)) return true;
  if (months === 0) return false;
  const m0 = baseDate.month + months;
  const monthsAdded = ES.BalanceISOYearMonth(y0, m0);
  return CompareSurpasses(sign, monthsAdded.year, monthsAdded.month, baseDate.day, isoDate2);
  // Skip the weeks and days addition in the spec, as we currently optimize that
  // out in iso8601 date difference calculation
}

const impl = {};

impl['iso8601'] = {
  resolveFields(fields, type) {
    if ((type === 'date' || type === 'year-month') && fields.year === undefined) {
      throw new TypeErrorCtor('year is required');
    }
    if ((type === 'date' || type === 'month-day') && fields.day === undefined) {
      throw new TypeErrorCtor('day is required');
    }
    ObjectAssign(fields, resolveNonLunisolarMonth(fields, 'iso8601'));
  },
  dateToISO(fields, overflow) {
    return ES.RegulateISODate(fields.year, fields.month, fields.day, overflow);
  },
  monthDayToISOReferenceDate(fields, overflow) {
    const referenceISOYear = 1972;
    const { month, day } = ES.RegulateISODate(fields.year ?? referenceISOYear, fields.month, fields.day, overflow);
    return ES.CreateISODateRecordInfallible(referenceISOYear, month, day);
  },
  extraFields() {
    return [];
  },
  fieldKeysToIgnore(keys) {
    const result = new SetCtor();
    for (let ix = 0; ix < keys.length; ix++) {
      const key = keys[ix];
      Call(SetPrototypeAdd, result, [key]);
      if (key === 'month') {
        Call(SetPrototypeAdd, result, ['monthCode']);
      } else if (key === 'monthCode') {
        Call(SetPrototypeAdd, result, ['month']);
      }
    }
    return arrayFromSet(result);
  },
  dateAdd({ year, month, day }, { years = 0, months = 0, weeks = 0, days = 0 }, overflow) {
    year += years;
    month += months;
    ({ year, month } = ES.BalanceISOYearMonth(year, month));
    const intermediate = ES.RegulateISODate(year, month, day, overflow);
    days += 7 * weeks;
    return ES.AddDaysToISODate(intermediate, days);
  },
  dateUntil(one, two, largestUnit) {
    const sign = -ES.CompareISODate(one, two);
    // This case was checked in CalendarDateUntil
    assert(sign !== 0);

    let years = 0;
    let months = 0;
    if (largestUnit === 'year' || largestUnit === 'month') {
      const native = NativeCalendar.isoUntil(
        ES.ISODateToEpochDays(one.year, one.month, one.day),
        ES.ISODateToEpochDays(two.year, two.month, two.day),
        largestUnit === 'year' ? 0 : 1
      );
      if (native !== undefined) return { years: native[0], months: native[1], weeks: native[2], days: native[3] };
      // We can skip right to the neighbourhood of the correct number of years,
      // it'll be at least one less than two.year - one.year (unless it's zero)
      let candidateYears = two.year - one.year;
      if (candidateYears !== 0) candidateYears -= sign;
      // loops at most twice
      while (!ISODateSurpasses(sign, one, candidateYears, 0, two)) {
        years = candidateYears;
        candidateYears += sign;
      }

      let candidateMonths = sign;
      // loops at most 12 times
      while (!ISODateSurpasses(sign, one, years, candidateMonths, two)) {
        months = candidateMonths;
        candidateMonths += sign;
      }

      if (largestUnit === 'month') {
        months += years * 12;
        years = 0;
      }
    }

    const intermediate = ES.BalanceISOYearMonth(one.year + years, one.month + months);
    const constrained = ES.ConstrainISODate(intermediate.year, intermediate.month, one.day);

    let weeks = 0;
    let days =
      ES.ISODateToEpochDays(two.year, two.month, two.day) -
      ES.ISODateToEpochDays(constrained.year, constrained.month, constrained.day);

    if (largestUnit === 'week') {
      weeks = MathTrunc(days / 7);
      days %= 7;
    }

    return { years, months, weeks, days };
  },
  isoToDate({ year, month, day }, requestedFields) {
    // requestedFields parameter is not part of the spec text. It's an
    // illustration of one way implementations may choose to optimize this
    // operation.
    const date = {
      era: undefined,
      eraYear: undefined,
      year,
      month,
      day,
      daysInWeek: 7,
      monthsInYear: 12
    };
    if (requestedFields.monthCode) date.monthCode = CreateMonthCode(month, false);
    if (requestedFields.dayOfWeek) {
      // https://en.wikipedia.org/wiki/Determination_of_the_day_of_the_week#Disparate_variation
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
        days += ES.ISODaysInMonth(year, m);
      }
      date.dayOfYear = days;
    }
    if (requestedFields.weekOfYear) date.weekOfYear = calendarDateWeekOfYear('iso8601', { year, month, day });
    if (requestedFields.daysInMonth) date.daysInMonth = ES.ISODaysInMonth(year, month);
    if (requestedFields.daysInYear || requestedFields.inLeapYear) {
      date.inLeapYear = ES.LeapYear(year);
      date.daysInYear = date.inLeapYear ? 366 : 365;
    }
    return date;
  }
};

const monthCodeInfo = {
  chinese: {
    additionalMonths: ['M01L', 'M02L', 'M03L', 'M04L', 'M05L', 'M06L', 'M07L', 'M08L', 'M09L', 'M10L', 'M11L', 'M12L']
  },
  coptic: {
    additionalMonths: ['M13'],
    cycleInfo: { years: 1, months: 13 }
  },
  dangi: {
    additionalMonths: ['M01L', 'M02L', 'M03L', 'M04L', 'M05L', 'M06L', 'M07L', 'M08L', 'M09L', 'M10L', 'M11L', 'M12L']
  },
  ethioaa: {
    additionalMonths: ['M13'],
    cycleInfo: { years: 1, months: 13 }
  },
  ethiopic: {
    additionalMonths: ['M13'],
    cycleInfo: { years: 1, months: 13 }
  },
  hebrew: {
    additionalMonths: ['M05L'],
    // Metonic cycle: 7 leap years every 19 years
    cycleInfo: { years: 19, months: 19 * 12 + 7 }
  }
};

function IsValidMonthCodeForCalendar(calendar, monthCode) {
  const { monthNumber, isLeapMonth } = ParseMonthCode(monthCode);
  if (!isLeapMonth && monthNumber >= 1 && monthNumber <= 12) return true;
  if (!ObjectHasOwn(monthCodeInfo, calendar)) return false;
  return Call(ArrayPrototypeIncludes, monthCodeInfo[calendar].additionalMonths, [monthCode]);
}

/**
 * Safely merge a month, monthCode pair into an integer month.
 * If both are present, make sure they match.
 * This logic doesn't work for lunisolar calendars!
 * */
function resolveNonLunisolarMonth(calendarDate, calendar, overflow = undefined) {
  let { month, monthCode } = calendarDate;
  if (monthCode === undefined) {
    if (month === undefined) throw new TypeErrorCtor('Either month or monthCode are required');
    // The ISO calendar uses the default (undefined) value because it does
    // constrain/reject after this method returns. Non-ISO calendars, however,
    // rely on this function to constrain/reject out-of-range `month` values.
    const monthsPerYear =
      12 + (ObjectHasOwn(monthCodeInfo, calendar) ? monthCodeInfo[calendar].additionalMonths.length : 0);
    if (overflow === 'reject') ES.RejectToRange(month, 1, monthsPerYear);
    if (overflow === 'constrain') month = ES.ConstrainToRange(month, 1, monthsPerYear);
    monthCode = CreateMonthCode(month, false);
  } else {
    if (!IsValidMonthCodeForCalendar(calendar, monthCode)) {
      throw new RangeErrorCtor(`Invalid monthCode: ${monthCode} does not exist in calendar ${calendar}`);
    }
    const { monthNumber } = ParseMonthCode(monthCode);
    if (month !== undefined && month !== monthNumber) {
      throw new RangeErrorCtor(`monthCode ${monthCode} and month ${month} must match if both are present`);
    }
    month = monthNumber;
  }
  return { ...calendarDate, month, monthCode };
}

function weekNumber(firstDayOfWeek, minimalDaysInFirstWeek, desiredDay, dayOfWeek) {
  var periodStartDayOfWeek = (dayOfWeek - firstDayOfWeek - desiredDay + 1) % 7;
  if (periodStartDayOfWeek < 0) periodStartDayOfWeek += 7;
  var weekNo = MathFloor((desiredDay + periodStartDayOfWeek - 1) / 7);
  if (7 - periodStartDayOfWeek >= minimalDaysInFirstWeek) {
    ++weekNo;
  }
  return weekNo;
}

// Note: other built-in calendars than iso8601 are not part of the Temporal
// proposal for ECMA-262. An implementation of these calendars is present in
// this polyfill in order to validate the Temporal API and to get early feedback
// about non-ISO calendars. However, non-ISO calendar implementation is subject
// to change because these calendars are implementation-defined.

const eraInfoEntries = {
  buddhist: ObjectEntries({
    be: {}
  }),
  coptic: ObjectEntries({
    am: {}
  }),
  ethioaa: ObjectEntries({
    aa: { aliases: ['mundi'] }
  }),
  ethiopic: ObjectEntries({
    am: { aliases: ['incar'] },
    aa: { aliases: ['mundi'] }
  }),
  gregory: ObjectEntries({
    ce: { aliases: ['ad'] },
    bce: { aliases: ['bc'] }
  }),
  hebrew: ObjectEntries({
    am: {}
  }),
  indian: ObjectEntries({
    shaka: {}
  }),
  'islamic-civil': ObjectEntries({
    ah: {},
    bh: {}
  }),
  'islamic-tbla': ObjectEntries({
    ah: {},
    bh: {}
  }),
  'islamic-umalqura': ObjectEntries({
    ah: {},
    bh: {}
  }),
  japanese: ObjectEntries({
    reiwa: {},
    heisei: {},
    showa: {},
    taisho: {},
    meiji: {},
    ce: { aliases: ['ad'] },
    bce: { aliases: ['bc'] }
  }),
  persian: ObjectEntries({
    ap: {}
  }),
  roc: ObjectEntries({
    roc: { aliases: ['minguo'] },
    broc: { aliases: ['before-roc', 'minguo-qian'] }
  })
};

function CalendarSupportsEra(calendar) {
  return ObjectHasOwn(eraInfoEntries, calendar);
}

function CanonicalizeEraInCalendar(calendar, era) {
  const entries = eraInfoEntries[calendar];
  for (let ix = 0; ix < entries.length; ix++) {
    const canonicalName = entries[ix][0];
    if (era === canonicalName) return era;
    const info = entries[ix][1];
    if (info.aliases && Call(ArrayPrototypeIncludes, info.aliases, [era])) return canonicalName;
  }
  return undefined;
}

// Non-ISO calendars are computed by the engine (see silkjs/calendar.silk)
// through the hidden __temporal hook. Dates cross as days since 1970-01-01.

const ERA_NAMES = [
  'ce', 'bce', 'be', 'am', 'aa', 'shaka', 'ap', 'ah', 'bh', 'roc', 'broc',
  'meiji', 'taisho', 'showa', 'heisei', 'reiwa'
];
const UNIT_CODES = { year: 0, month: 1, week: 2, day: 3 };

function isoFromEpochDays(epochDays) {
  // Howard Hinnant's civil_from_days.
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

function epochDaysOf(isoDate) {
  return ES.ISODateToEpochDays(isoDate.year, isoDate.month, isoDate.day);
}

function nativeFailure(result, what) {
  if (result === 'month') return new RangeErrorCtor(`${what}: month out of range`);
  if (result === 'day') return new RangeErrorCtor(`${what}: day out of range`);
  return new RangeErrorCtor(`${what}: date outside the supported range`);
}

function nativeDays(result, what) {
  if (typeof result !== 'number') throw nativeFailure(result, what);
  return result;
}

const nativeDateCache = new MapCtor();
let nativeDateCacheSize = 0;

// The calendar fields of the date on `epochDays`.
function nativeDate(kind, epochDays) {
  const key = kind * 1e9 + epochDays;
  let date = Call(MapPrototypeGet, nativeDateCache, [key]);
  if (date !== undefined) return date;
  const result = NativeCalendar.calendar('calDate', kind, epochDays);
  if (typeof result !== 'string' || result === 'month' || result === 'day' || result === 'range') {
    throw nativeFailure(result, 'date');
  }
  const p = Call(StringPrototypeSplit, result, [',']);
  const era = +p[5];
  date = {
    year: +p[0],
    month: +p[1],
    monthNumber: +p[2],
    leap: p[3] === '1',
    day: +p[4],
    era: era < 0 ? undefined : ERA_NAMES[era],
    eraYear: era < 0 ? undefined : +p[6],
    dayOfYear: +p[7],
    daysInMonth: +p[8],
    daysInYear: +p[9],
    monthsInYear: +p[10],
    inLeapYear: p[11] === '1'
  };
  if (nativeDateCacheSize >= 4096) {
    Call(MapPrototypeClear, nativeDateCache, []);
    nativeDateCacheSize = 0;
  }
  Call(MapPrototypeSet, nativeDateCache, [key, date]);
  nativeDateCacheSize++;
  return date;
}

function makeNativeImpl(id) {
  const kind = NativeCalendar.calendar('calendar', id);
  const supportsEra = CalendarSupportsEra(id);
  const lunisolar = id === 'hebrew' || id === 'chinese' || id === 'dangi';
  const erasBeginMidYear = id === 'japanese';
  return {
    id,
    kind,
    extraFields(fields) {
      if (supportsEra && Call(ArrayPrototypeIncludes, fields, ['year'])) {
        return ['era', 'eraYear'];
      }
      return [];
    },
    resolveFields(fields, type) {
      if ((type === 'date' || type === 'year-month') && fields.year === undefined) {
        if (!supportsEra) {
          throw new TypeErrorCtor('year is required');
        } else if (fields.era === undefined || fields.eraYear === undefined) {
          throw new TypeErrorCtor('year (or era and eraYear) are required');
        }
      }
      if ((type === 'date' || type === 'month-day') && fields.day === undefined) {
        throw new TypeErrorCtor('day is required');
      }
      if (type === 'month-day' && fields.month !== undefined && fields.year === undefined) {
        if (!supportsEra) {
          throw new TypeErrorCtor('when month is present, year is required');
        } else if (fields.era === undefined || fields.eraYear === undefined) {
          throw new TypeErrorCtor('when month is present, year (or era and eraYear) are required');
        }
      }
      if (fields.month === undefined && fields.monthCode === undefined) {
        throw new TypeErrorCtor('Either month or monthCode are required');
      }
      if (supportsEra) {
        if ((fields.era === undefined) !== (fields.eraYear === undefined)) {
          throw new TypeErrorCtor('era and eraYear must be provided together');
        }
        if (fields.era !== undefined) {
          const era = CanonicalizeEraInCalendar(id, fields.era);
          if (era === undefined) throw new RangeErrorCtor(`era ${fields.era} is not valid for calendar ${id}`);
          const year = NativeCalendar.calendar(
            'calYearOfEra',
            kind,
            Call(ArrayPrototypeIndexOf, ERA_NAMES, [era]),
            fields.eraYear
          );
          if (year === undefined) throw new RangeErrorCtor(`eraYear ${fields.eraYear} is out of range`);
          if (fields.year !== undefined && fields.year !== year) {
            throw new RangeErrorCtor(`year ${fields.year} does not match era ${era} and eraYear ${fields.eraYear}`);
          }
          fields.year = year;
        }
      }
      if (fields.monthCode !== undefined) {
        if (!IsValidMonthCodeForCalendar(id, fields.monthCode)) {
          throw new RangeErrorCtor(`Invalid monthCode: ${fields.monthCode} does not exist in calendar ${id}`);
        }
        if (fields.month !== undefined) {
          const { monthNumber, isLeapMonth } = ParseMonthCode(fields.monthCode);
          let month = monthNumber;
          if (lunisolar) {
            month = 0;
            if (fields.year !== undefined) {
              const found = NativeCalendar.calendar('calMonth', kind, fields.year, monthNumber, isLeapMonth ? 1 : 0);
              if (found === undefined) throw new RangeErrorCtor(`year ${fields.year} is out of range`);
              month = found;
            }
          }
          if (month !== 0 && month !== fields.month) {
            throw new RangeErrorCtor(`monthCode ${fields.monthCode} and month ${fields.month} must match if both are present`);
          }
        }
      }
    },
    dateToISO(fields, overflow) {
      return isoFromEpochDays(this.epochDaysFromFields(fields, overflow));
    },
    epochDaysFromFields(fields, overflow) {
      const constrain = overflow === 'reject' ? 0 : 1;
      if (fields.monthCode !== undefined) {
        const { monthNumber, isLeapMonth } = ParseMonthCode(fields.monthCode);
        const result = NativeCalendar.calendar(
          'calFromCode',
          kind,
          fields.year,
          monthNumber,
          isLeapMonth ? 1 : 0,
          fields.day,
          constrain
        );
        return nativeDays(result, `${id} date`);
      }
      const result = NativeCalendar.calendar('calFromFields', kind, fields.year, fields.month, fields.day, constrain);
      return nativeDays(result, `${id} date`);
    },
    monthDayToISOReferenceDate(fields, overflow) {
      let monthNumber, isLeapMonth, day;
      if (fields.year !== undefined) {
        const date = nativeDate(kind, this.epochDaysFromFields(fields, overflow));
        monthNumber = date.monthNumber;
        isLeapMonth = date.leap;
        day = date.day;
      } else {
        ({ monthNumber, isLeapMonth } = ParseMonthCode(fields.monthCode));
        day = fields.day;
      }
      const constrain = overflow === 'reject' ? 0 : 1;
      const result = NativeCalendar.calendar('calMonthDay', kind, monthNumber, isLeapMonth ? 1 : 0, day, constrain);
      if (result === undefined) {
        throw new RangeErrorCtor(`no reference year for ${CreateMonthCode(monthNumber, isLeapMonth)}-${day} in ${id}`);
      }
      return isoFromEpochDays(result);
    },
    fieldKeysToIgnore(keys) {
      const result = new SetCtor();
      for (let ix = 0; ix < keys.length; ix++) {
        const key = keys[ix];
        Call(SetPrototypeAdd, result, [key]);
        switch (key) {
          case 'era':
            Call(SetPrototypeAdd, result, ['eraYear']);
            Call(SetPrototypeAdd, result, ['year']);
            break;
          case 'eraYear':
            Call(SetPrototypeAdd, result, ['era']);
            Call(SetPrototypeAdd, result, ['year']);
            break;
          case 'year':
            Call(SetPrototypeAdd, result, ['era']);
            Call(SetPrototypeAdd, result, ['eraYear']);
            break;
          case 'month':
            Call(SetPrototypeAdd, result, ['monthCode']);
            // See https://github.com/tc39/proposal-temporal/issues/1784
            if (erasBeginMidYear) {
              Call(SetPrototypeAdd, result, ['era']);
              Call(SetPrototypeAdd, result, ['eraYear']);
            }
            break;
          case 'monthCode':
            Call(SetPrototypeAdd, result, ['month']);
            if (erasBeginMidYear) {
              Call(SetPrototypeAdd, result, ['era']);
              Call(SetPrototypeAdd, result, ['eraYear']);
            }
            break;
          case 'day':
            if (erasBeginMidYear) {
              Call(SetPrototypeAdd, result, ['era']);
              Call(SetPrototypeAdd, result, ['eraYear']);
            }
            break;
        }
      }
      return arrayFromSet(result);
    },
    dateAdd(isoDate, { years = 0, months = 0, weeks = 0, days = 0 }, overflow) {
      const constrain = overflow === 'reject' ? 0 : 1;
      const result = NativeCalendar.calendar(
        'calAdd',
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
      if (largestUnit === 'week' || largestUnit === 'day') {
        let weeks = 0;
        let days = epochDaysOf(two) - epochDaysOf(one);
        if (largestUnit === 'week') {
          weeks = MathTrunc(days / 7);
          days %= 7;
        }
        return { years: 0, months: 0, weeks, days };
      }
      const result = NativeCalendar.calendar('calUntil', kind, epochDaysOf(one), epochDaysOf(two), UNIT_CODES[largestUnit]);
      if (typeof result !== 'string' || result === 'range') throw nativeFailure(result, `${id} difference`);
      const p = Call(StringPrototypeSplit, result, [',']);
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
        result.dayOfWeek = impl['iso8601'].isoToDate(isoDate, { dayOfWeek: true }).dayOfWeek;
      }
      if (requestedFields.weekOfYear) result.weekOfYear = calendarDateWeekOfYear(id, isoDate);
      return result;
    }
  };
}

impl['hebrew'] = makeNativeImpl('hebrew');
impl['islamic-umalqura'] = makeNativeImpl('islamic-umalqura');
impl['islamic-tbla'] = makeNativeImpl('islamic-tbla');
impl['islamic-civil'] = makeNativeImpl('islamic-civil');
impl['islamicc'] = makeNativeImpl('islamic-civil');
impl['persian'] = makeNativeImpl('persian');
impl['ethiopic'] = makeNativeImpl('ethiopic');
impl['ethioaa'] = makeNativeImpl('ethioaa');
impl['coptic'] = makeNativeImpl('coptic');
impl['chinese'] = makeNativeImpl('chinese');
impl['dangi'] = makeNativeImpl('dangi');
impl['roc'] = makeNativeImpl('roc');
impl['indian'] = makeNativeImpl('indian');
impl['buddhist'] = makeNativeImpl('buddhist');
impl['japanese'] = makeNativeImpl('japanese');
impl['gregory'] = makeNativeImpl('gregory');

function calendarImpl(calendar) {
  return impl[calendar];
}
// Probably not what the intrinsics mechanism was intended for, but view this as
// an export of calendarImpl while avoiding circular dependencies
DefineIntrinsic('calendarImpl', calendarImpl);
