# Native Temporal methods

Temporal starts as the bundled TC39 polyfill (`polyfill/`). Its methods are
being replaced one by one with engine functions written in Silk. The polyfill
stays as the fallback, so Test262 must pass at every step.

## How it fits together

- **Slots.** Every Temporal object is a VM object of kind `TEMPORAL_KIND`.
  Its internal slots live in a hidden array linked from `classBody`. Element 0
  is a bitmask of the slots that are present, and element n holds slot n. The
  ids are in `polyfill/slots.mjs` and are mirrored by the `TSLOT_*` constants
  in `runtime.silk`. The polyfill's `CreateSlots`, `HasSlot`, `GetSlot` and
  `SetSlot` call the engine. Native code uses `temporalHas`, `temporalGet`,
  `temporalPut` and `temporalAttach`.
- **Methods.** `installNative(target, { name: id, ... }, prototype)` in
  `native.mjs` replaces methods and getters with host functions. Each host
  function keeps the polyfill function as capture 0 and `prototype` as
  capture 1. The prototype is the intrinsic prototype the method creates
  objects with, such as `%Temporal.PlainDate.prototype%`. The function name,
  length and property attributes are copied from the polyfill.
- **Dispatch.** `temporalHost` calls `temporalMethod`, which dispatches on
  the method id. If a handler returns `.None`, the polyfill function runs
  with the same receiver and arguments. A handler that has already read a
  property bag from the first argument must not let the polyfill read it
  again. It stores a plain record of the values it read in
  `vm.temporalArgument` before returning `.None` (see
  `temporalDurationFields`).

## Rules for a native handler

1. Decline (return `.None`) before doing anything observable whenever the
   case is not handled natively: another calendar, options other than
   `undefined`, a receiver without the expected slots, and so on.
2. After an observable step (a property read, `ToNumber` or `ToString` on
   user values), either finish natively or decline through
   `vm.temporalArgument`. Never repeat an observable step.
3. Create results with the captured intrinsic prototype, never with the
   receiver's prototype.
4. Keep exact spec arithmetic. Use `calendar.silk`, `time_zone.silk` and the
   helpers beside `temporalNative`.

## Id ranges

| Ids | Type | Thread |
|---|---|---|
| 100-199 | PlainDate | foundation (template) |
| 200-299 | PlainTime | A |
| 300-399 | PlainDateTime | A |
| 400-499 | PlainYearMonth | A |
| 500-599 | PlainMonthDay | A |
| 600-699 | Instant | B |
| 700-799 | ZonedDateTime | B |
| 800-899 | Now | B |
| 900-999 | Duration | C |

Add each type's handler as its own function, like `temporalPlainDate`, and add
one line for its range in `temporalMethod`. That keeps merges between threads
small. By convention the last ten ids of a range (190-199 for PlainDate) are
static methods, installed on the constructor with `installNative(Class, ...)`.
Their receiver is the constructor, so they get their own handler
(`temporalPlainDateStatic`).

Methods that create an object of another type, such as `PlainDate.prototype.until`
returning a Duration, are installed at the end of `polyfill/temporal.mjs`, where
every class exists, with that type's prototype as capture 1.

## Shared helpers in runtime.silk

- **ISO_DATE slot.** Dates made natively store a packed number,
  `(year * 16 + month) * 32 + day`, instead of a `{year, month, day}` record.
  Script never sees it: reading the slot through the hook builds the record
  once and stores it back (`temporalMaterialize`). Native code must read the
  slot with `temporalIsoDate(vm, object, &mut [3]i64)`, which handles both
  forms, and never with `temporalGet` plus `getField`.
- `temporalFresh(vm, proto)`: a new Temporal object with its prototype linked
  directly. Every creator must start with it; `setPrototype` costs more than
  the rest of the object. The slot record grows only to the highest slot id
  set, so `temporalPut` can allocate (it returns a Result).
- `temporalIsoName(vm)`: the interned `"iso8601"` string, cached per string sweep.

- `temporalNewDate(vm, proto, y, m, d, calendar)`, `temporalNewDuration(vm, proto, &fields)`.
- `temporalDurationFields`: reads a Duration or a duration-like bag in spec order.
- `temporalDateArgument`: reads a PlainDate or a plain `YYYY-MM-DD` string
  without running script (1 ISO, 2 other calendar, 0 not handled).
- `temporalDateGetter`, `temporalWeekday`, `temporalIsoWeeks`: ISO calendar fields.
- `temporalCalendarKind` (calendar id to `calendar.silk` kind, -1 unknown),
  `temporalCalendarGetter(vm, id, kind, epochDay)`: the same getters for every
  other calendar; `temporalSameCalendar`.
- `temporalDate`, `temporalDigits`: ISO text formatting.
- **Options.** `temporalReadOptions(vm, options, &mut TemporalOptions)` reads
  every option key (`TEMPORAL_OPTION_KEYS`) only when no read can run script:
  `undefined`, or an ordinary non-proxy object whose option keys are own data
  properties or absent, with a null prototype or an `%Object.prototype%` that
  has none of the keys. It returns false otherwise, before anything
  observable; decline then. Parse with `temporalOptionUnit`,
  `temporalOptionMode`, `temporalOptionIncrement`, `temporalOptionDigits` and
  `temporalOptionChoice`. They return the value, `timeOps.NONE` when absent, or
  `TEMPORAL_OPTION_INVALID` for anything the polyfill must convert or reject
  (decline on that too). Because the read is unobservable, read options
  before a duration bag even where the spec reads them after it.
  `temporalCleanRead(vm, bag, keys, out)` is the same check for any property
  bag (`with`, `from`, `toPlainDate` arguments).
- `temporal_time.silk` (`timeOps`): unit codes 0 year ... 9 nanosecond (slot
  order), rounding modes 0 ceil ... 8 halfEven, `roundToIncrement` on i64,
  and time-of-day split/join in nanoseconds.
- `temporalDifferenceSettings`: GetDifferenceSettings for a unit range.
- `temporalStringPrecision`: the toString precision options.
- `temporalTimeArgument`, `temporalDateTimeArgument`, `temporalYearMonthArgument`,
  `temporalMonthDayArgument`: read an argument of that type, or a plain ISO
  string of it, without running script.
- `temporalNewTime`, `temporalNewDateTime`, `temporalNewBranded` (YearMonth,
  MonthDay) create objects.

## Done so far

- PlainDate: every getter, `with` (ISO), `toString`, `toJSON`, `add`/`subtract` with default
  options, `equals`, `until`/`since` with default options, `compare`, and
  `from` for PlainDate values and plain `YYYY-MM-DD` strings. Getters, `toString`, `add`/`subtract`, `equals` and
  `until`/`since` work in every calendar. Options: `overflow` for `add`/`subtract`/`from`,
  `largestUnit` for `until`/`since` (rounding still goes to the polyfill), `calendarName` for `toString`.
- PlainTime: every getter, `toString`, `toJSON`, `add`, `subtract`, `with`,
  `equals`, `round`, `until`, `since`, `compare`, `from`, with options.
- PlainDateTime: every getter, `toString`, `toJSON`, `add`, `subtract`, `with`,
  `withPlainTime`, `equals`, `round`, `until`/`since` (rounding only when
  largestUnit is day or smaller), `toPlainDate`, `toPlainTime`, `compare`, `from`.
- PlainYearMonth: every getter, `toString`, `toJSON`, `add`, `subtract`, `with`,
  `equals`, `until`/`since` without rounding, `toPlainDate`, `compare`, `from`.
- PlainDate conversions `toPlainDateTime` (124), `toPlainYearMonth` (125), `toPlainMonthDay` (126) are installed in temporal.mjs.
- PlainMonthDay: every getter, `toString`, `toJSON`, `with` (without `year`),
  `equals`, `toPlainDate`, `from` (bags without `year`).
- Duration (ids 900-999, `runtime.silk` end of file, pure helpers in
  `silkjs/temporal_duration.silk`): the constructor (hook op `duration`), every
  getter, `sign`, `blank`, `with`, `negated`, `abs`, `add`, `subtract`, `round`,
  `total`, `toString`, `toJSON`, `from` and `compare`, with options and
  `relativeTo` given as a PlainDate, an ISO PlainDateTime or a plain date/time
  string without offset or zone. ZonedDateTime `relativeTo`, minute precision
  and non-ISO calendars fall back to the polyfill. Time durations use i128
  nanoseconds; `total` divides with correct rounding like QuickJS.
  The polyfill's `TruncatingDivModByPowerOf10` mis-splits values such as
  `1e24`, so it rejects some valid durations; the native path accepts them
  (spec and the original engine agree). Keep that in mind when diffing.
- Arguments: Temporal objects, plain ISO strings without offset, `Z`, time
  zone or annotations, and property bags that `temporalCleanRead` accepts.
  ISO calendar only. Everything else falls back to the polyfill.
- Instant, ZonedDateTime and Now (ids 600-899): installed in
  `polyfill/exactnative.mjs`, handled by `temporalInstant`, `temporalZonedDateTime`
  and `temporalNow`. Pure helpers (exact time, rounding, units, zone lookup,
  disambiguation, offset parsing and formatting, ISO week) live in
  `silkjs/temporal_zoned.silk` (imported as `tz`). The Instant and ZonedDateTime
  constructors call `temporalSlots('instant' | 'zoned', ...)` (hook ops of the same
  name in `temporalNative`) to fill slots natively. Covered: getters, toString with
  options, add/subtract, round, equals, with, until/since in time units,
  getTimeZoneTransition, toInstant/toPlain*, from/compare, startOfDay, hoursInDay,
  Now.*, and PlainDate.prototype.toZonedDateTime (127, installed at the end of
  temporal.mjs). ZonedDateTime until/since with date units run natively in any
  calendar (`temporalZonedUntil`, ports of DifferenceZonedDateTime and the
  zoned RoundRelativeDuration). Constructors use nativeFunction ids 699/799.
  `time_zone.silk` caches decoded transition tables per zone (binary search).
  A handler that read an option or duration bag and then declines must hand the
  polyfill the already-read record (`temporalDeclineDuration`), or Test262
  order-of-operations tests see the bag read twice.

## Checks

- `python3 builtins.py RUNNER --test262 T --quickjs Q --only Temporal intl402/Temporal --jobs 3`
  in `silkjs_test262` must report 0 failures.
- Compare outputs with the original engine
  (`silkjs-engine --experimental`, built from `modules/silkjs/modules/engine`).
- Measure in the runtime CLI at `-O3` against the original engine.
