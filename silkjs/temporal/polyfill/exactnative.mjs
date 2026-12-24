// Engine methods for Temporal.Instant (ids 600-699), ZonedDateTime
// (700-799) and Now (800-899); see ../NATIVE.md and temporalInstant,
// temporalZonedDateTime and temporalNow in runtime.silk. This module runs
// after every Temporal class is defined, so it can name their prototypes.
import { installNative } from '../native.mjs';
import { Instant } from './instant.mjs';
import { ZonedDateTime } from './zoneddatetime.mjs';
import { Duration } from './duration.mjs';
import { PlainDate } from './plaindate.mjs';
import { PlainTime } from './plaintime.mjs';
import { PlainDateTime } from './plaindatetime.mjs';
import { Now } from './now.mjs';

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
