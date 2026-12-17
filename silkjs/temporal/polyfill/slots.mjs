import {

  // class static functions and methods
  ObjectCreate,
} from './primordials.mjs';


// Instant
export const EPOCHNANOSECONDS = 'slot-epochNanoSeconds';

// DateTime, Date, Time, YearMonth, MonthDay
export const ISO_DATE = 'slot-iso-date';
export const ISO_DATE_TIME = 'slot-iso-date-time';
export const TIME = 'slot-time';
export const CALENDAR = 'slot-calendar';
// Date, YearMonth, and MonthDay all have the same slots, disambiguation needed:
export const DATE_BRAND = 'slot-date-brand';
export const YEAR_MONTH_BRAND = 'slot-year-month-brand';
export const MONTH_DAY_BRAND = 'slot-month-day-brand';

// ZonedDateTime
export const TIME_ZONE = 'slot-time-zone';

// Duration
export const YEARS = 'slot-years';
export const MONTHS = 'slot-months';
export const WEEKS = 'slot-weeks';
export const DAYS = 'slot-days';
export const HOURS = 'slot-hours';
export const MINUTES = 'slot-minutes';
export const SECONDS = 'slot-seconds';
export const MILLISECONDS = 'slot-milliseconds';
export const MICROSECONDS = 'slot-microseconds';
export const NANOSECONDS = 'slot-nanoseconds';

// Intl.DateTimeFormat
export const ORIGINAL = 'slot-original';

// Slots live in a private field stamped onto each Temporal object, which
// is invisible to reflection and much cheaper than a WeakMap lookup.
class Stamp {
  constructor(o) {
    return o;
  }
}
class Slots extends Stamp {
  #slots;
  constructor(o, record) {
    super(o);
    this.#slots = record;
  }
  static get(o) {
    return #slots in o ? o.#slots : undefined;
  }
}
const getSlots = Slots.get;
export function CreateSlots(container) {
  new Slots(container, ObjectCreate(null));
}
function GetSlots(container) {
  return getSlots(container);
}
export function HasSlot(container, ...ids) {
  if (!container || 'object' !== typeof container) return false;
  const myslots = getSlots(container);
  if (!myslots) return false;
  for (let i = 0; i < ids.length; i++) if (!(ids[i] in myslots)) return false;
  return true;
}
export function GetSlot(container, id) {
  return getSlots(container)[id];
}
export function SetSlot(container, id, value) {
  getSlots(container)[id] = value;
}
