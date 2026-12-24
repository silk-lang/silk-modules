import { TypeError as TypeErrorCtor } from './primordials.mjs';
import { temporalSlots } from '../native.mjs';

// Slots are stored natively on each Temporal object, so engine code can read
// and create Temporal objects directly. Ids are small integers (1 to 23);
// keep them in sync with TEMPORAL_SLOTS in runtime.silk.

// Instant
export const EPOCHNANOSECONDS = 1;

// DateTime, Date, Time, YearMonth, MonthDay
export const ISO_DATE = 2;
export const ISO_DATE_TIME = 3;
export const TIME = 4;
export const CALENDAR = 5;
// Date, YearMonth, and MonthDay all have the same slots, disambiguation needed:
export const DATE_BRAND = 6;
export const YEAR_MONTH_BRAND = 7;
export const MONTH_DAY_BRAND = 8;

// ZonedDateTime
export const TIME_ZONE = 9;

// Duration
export const YEARS = 10;
export const MONTHS = 11;
export const WEEKS = 12;
export const DAYS = 13;
export const HOURS = 14;
export const MINUTES = 15;
export const SECONDS = 16;
export const MILLISECONDS = 17;
export const MICROSECONDS = 18;
export const NANOSECONDS = 19;

// Intl.DateTimeFormat
export const ORIGINAL = 20;

const slots = temporalSlots;

export function CreateSlots(container) {
  if (!slots('create', container)) throw new TypeErrorCtor('cannot create Temporal object');
}
export function HasSlot(container, ...ids) {
  let mask = 0;
  for (let i = 0; i < ids.length; i++) mask |= 1 << ids[i];
  return slots('has', container, mask);
}
export function GetSlot(container, id) {
  return slots('get', container, id);
}
export function SetSlot(container, id, value) {
  slots('set', container, id, value);
}
