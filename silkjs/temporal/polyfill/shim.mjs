// This is an alternate entry point that polyfills Temporal onto the global
// object. This is used only for the browser playground and the test262 tests.
// See the note in index.mjs.

import {
  ObjectDefineProperty,
  ObjectGetOwnPropertyDescriptor,
  ObjectGetOwnPropertyNames,
  SymbolToStringTag
} from './primordials.mjs';

import * as Temporal from './temporal.mjs';
import * as Intl from './intl.mjs';
import { toTemporalInstant } from './legacydate.mjs';
import * as ES from './ecmascript.mjs';
import {
  GetSlot,
  CALENDAR,
  EPOCHNANOSECONDS,
  ISO_DATE,
  ISO_DATE_TIME,
  TIME,
  TIME_ZONE,
  YEARS,
  MONTHS,
  WEEKS,
  DAYS,
  HOURS,
  MINUTES,
  SECONDS,
  MILLISECONDS,
  MICROSECONDS,
  NANOSECONDS
} from './slots.mjs';
import { connect as connectEngineIntl } from '../engine_intl.mjs';

ObjectDefineProperty(globalThis, 'Temporal', {
  value: {},
  writable: true,
  enumerable: false,
  configurable: true
});
copy(globalThis.Temporal, Temporal);
ObjectDefineProperty(globalThis.Temporal, SymbolToStringTag, {
  value: 'Temporal',
  writable: false,
  enumerable: false,
  configurable: true
});
copy(globalThis.Temporal.Now, Temporal.Now);
// The engine's own Intl.DateTimeFormat stays in place. When the engine's Intl
// prelude is present, it formats Temporal objects with these internal reads,
// and Temporal's toLocaleString methods go through it. Otherwise they use the
// polyfill's wrapper.
connectEngineIntl({
  kind(item) {
    if (ES.IsTemporalInstant(item)) return 1;
    if (ES.IsTemporalDate(item)) return 3;
    if (ES.IsTemporalDateTime(item)) return 4;
    if (ES.IsTemporalTime(item)) return 5;
    if (ES.IsTemporalYearMonth(item)) return 6;
    if (ES.IsTemporalMonthDay(item)) return 7;
    if (ES.IsTemporalZonedDateTime(item)) return 8;
    if (ES.IsTemporalDuration(item)) return 9;
    return 2;
  },
  fields(item) {
    if (ES.IsTemporalTime(item)) {
      const time = GetSlot(item, TIME);
      return [1970, 1, 1, time.hour, time.minute, time.second, time.millisecond];
    }
    if (ES.IsTemporalDateTime(item)) {
      const { isoDate, time } = GetSlot(item, ISO_DATE_TIME);
      return [isoDate.year, isoDate.month, isoDate.day, time.hour, time.minute, time.second, time.millisecond];
    }
    const isoDate = GetSlot(item, ISO_DATE);
    return [isoDate.year, isoDate.month, isoDate.day, 12, 0, 0, 0];
  },
  epochMs(item) {
    return ES.epochNsToMs(GetSlot(item, EPOCHNANOSECONDS), 'floor');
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
ObjectDefineProperty(globalThis.Date.prototype, 'toTemporalInstant', {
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

// Work around https://github.com/babel/babel/issues/2025.
const types = [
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
  const descriptor = ObjectGetOwnPropertyDescriptor(type, 'prototype');
  if (descriptor.configurable || descriptor.enumerable || descriptor.writable) {
    descriptor.configurable = false;
    descriptor.enumerable = false;
    descriptor.writable = false;
    ObjectDefineProperty(type, 'prototype', descriptor);
  }
}

export { Temporal, Intl, toTemporalInstant };
