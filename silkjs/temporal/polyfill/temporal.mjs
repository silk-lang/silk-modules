import './calendar.mjs';
import { installNative } from '../native.mjs';
import { PlainDate as PlainDateClass } from './plaindate.mjs';
import { Duration as DurationClass } from './duration.mjs';
import { PlainTime as PlainTimeClass } from './plaintime.mjs';
import { PlainDateTime as PlainDateTimeClass } from './plaindatetime.mjs';
import { PlainYearMonth as PlainYearMonthClass } from './plainyearmonth.mjs';
import { PlainMonthDay as PlainMonthDayClass } from './plainmonthday.mjs';
import { ZonedDateTime as ZonedDateTimeClass } from './zoneddatetime.mjs';
export { Instant } from './instant.mjs';
export { PlainDate } from './plaindate.mjs';
export { PlainDateTime } from './plaindatetime.mjs';
export { Duration } from './duration.mjs';
export { PlainMonthDay } from './plainmonthday.mjs';
export { Now } from './now.mjs';
export { PlainTime } from './plaintime.mjs';
export { PlainYearMonth } from './plainyearmonth.mjs';
export { ZonedDateTime } from './zoneddatetime.mjs';


// Native methods whose results are of another Temporal type are installed
// here, once every class exists. Ids as in silkjs/temporal/NATIVE.md.
installNative(PlainDateClass.prototype, { until: 121, since: 122 }, DurationClass.prototype);
installNative(PlainTimeClass.prototype, { until: 213, since: 214 }, DurationClass.prototype);
installNative(PlainDateTimeClass.prototype, { until: 321, since: 322 }, DurationClass.prototype);
installNative(PlainDateTimeClass.prototype, { toPlainDate: 339 }, PlainDateClass.prototype);
installNative(PlainDateTimeClass.prototype, { toPlainTime: 340 }, PlainTimeClass.prototype);
installNative(PlainYearMonthClass.prototype, { until: 421, since: 422 }, DurationClass.prototype);
installNative(PlainYearMonthClass.prototype, { toPlainDate: 416 }, PlainDateClass.prototype);
installNative(PlainMonthDayClass.prototype, { toPlainDate: 507 }, PlainDateClass.prototype);
installNative(PlainDateClass.prototype, { toPlainDateTime: 124 }, PlainDateTimeClass.prototype);
installNative(PlainDateClass.prototype, { toPlainYearMonth: 125 }, PlainYearMonthClass.prototype);
installNative(PlainDateClass.prototype, { toPlainMonthDay: 126 }, PlainMonthDayClass.prototype);
installNative(PlainDateClass.prototype, { toZonedDateTime: 127 }, ZonedDateTimeClass.prototype);
import './exactnative.mjs';
