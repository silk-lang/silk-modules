// Shared by the Node, web and embedded JS hosts. Adapted from
// @silkui/core constraint validation and numeric input algorithms.
// The embedded host compiles this factory only on the first complex input.
export function createFormSupport(ValidityState,isControlDisabled,isCandidateForConstraintValidation,radioGroupPeers) {
  const NUMERIC_OR_TEMPORAL_TYPES = ["number", "range", "date", "time", "datetime-local", "month", "week"];
  // Input types supporting `valueAsDate` (WHATWG §4.10.5.4 excludes datetime-local).
  const DATE_VALUE_TYPES = ["date", "time", "month", "week"];
  const SINGLE_LINE_TYPES = ["text", "search", "tel", "url", "email", "password"];
  // RFC 5322 / WHATWG §4.10.5.1.5 email regex.
  const EMAIL_RE = /^[a-zA-Z0-9.!#$%&'*+\/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;

  function sanitizeInputValue(type, value) {
    let s = String(value);
    if (SINGLE_LINE_TYPES.includes(type)) {
      s = s.replace(/[\r\n]/g, "");
      if (type === "email") {
        if (s.includes(",")) s = s.split(",").map((part) => part.trim()).join(",");
        else s = s.trim();
      } else if (type === "url") {
        s = s.trim();
      }
      return s;
    }
    if (type === "number") {
      const trimmed = s.trim();
      if (trimmed === "") return "";
      return Number.isFinite(Number(trimmed)) ? trimmed : "";
    }
    if (type === "color") return normalizeHexColor(s);
    return s;
  }

  function normalizeHexColor(raw) {
    const s = String(raw ?? "").trim().toLowerCase();
    return /^#[0-9a-f]{6}$/.test(s) ? s : "#000000";
  }

  // Date.UTC treats years 0–99 as offsets from 1900. Form dates use
  // proleptic Gregorian years, including years before 100.
  function utc(year,month,day,h=0,minute=0,second=0,ms=0) {
    if (year<1) return NaN;
    if (year>=100) return Date.UTC(year,month,day,h,minute,second,ms);
    const date=new Date(0);
    date.setUTCFullYear(year,month,day);
    date.setUTCHours(h,minute,second,ms);
    return date.getTime();
  }

  function isoWeek1MondayUtc(year) {
    const jan4 = utc(year,0,4);
    const dow = (new Date(jan4).getUTCDay() + 6) % 7; // Mon=0..Sun=6
    return jan4 - dow * 86400000;
  }

  function parseInputValueAsNumber(type, raw) {
    const s = String(raw ?? "").trim();
    if (!s) return NaN;
    if (type === "number" || type === "range") {
      const n = Number(s);
      return Number.isFinite(n) ? n : NaN;
    }
    if (type === "date") {
      const m = /^(\d{4,})-(\d{2})-(\d{2})$/.exec(s);
      if (!m) return NaN;
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      if (mo < 1 || mo > 12 || d < 1 || d > 31) return NaN;
      const ms = utc(y, mo - 1, d);
      const dt = new Date(ms);
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return NaN;
      return ms;
    }
    if (type === "time") {
      const m = /^(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(s);
      if (!m) return NaN;
      const h = Number(m[1]), mi = Number(m[2]), sec = m[3] ? Number(m[3]) : 0;
      const frac = m[4] ? Number(m[4].padEnd(3, "0")) : 0;
      if (h > 23 || mi > 59 || sec > 59) return NaN;
      return ((h * 60 + mi) * 60 + sec) * 1000 + frac;
    }
    if (type === "datetime-local") {
      const m = /^(\d{4,})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?$/.exec(s);
      if (!m) return NaN;
      const y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
      const h = Number(m[4]), mi = Number(m[5]), sec = m[6] ? Number(m[6]) : 0;
      const frac = m[7] ? Number(m[7].padEnd(3, "0")) : 0;
      if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || sec > 59) return NaN;
      const ms = utc(y, mo - 1, d, h, mi, sec, frac);
      const dt = new Date(ms);
      if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return NaN;
      return ms;
    }
    if (type === "month") {
      const m = /^(\d{4,})-(\d{2})$/.exec(s);
      if (!m) return NaN;
      const y = Number(m[1]), mo = Number(m[2]);
      if (y < 1 || mo < 1 || mo > 12) return NaN;
      return (y - 1970) * 12 + (mo - 1);
    }
    if (type === "week") {
      const m = /^(\d{4,})-W(\d{2})$/.exec(s);
      if (!m) return NaN;
      const y = Number(m[1]), w = Number(m[2]);
      if (y < 1 || w < 1 || w > 53) return NaN;
      const mon = isoWeek1MondayUtc(y) + (w - 1) * 7 * 86400000;
      if (w === 53 && mon >= isoWeek1MondayUtc(y + 1)) return NaN;
      return mon;
    }
    return NaN;
  }

  function pad2(n) { return String(n).padStart(2, "0"); }
  function pad4(n) { return String(n).padStart(4, "0"); }

  function formatNumberForInputType(type, n) {
    if (!Number.isFinite(n)) return "";
    if (type === "number" || type === "range") return String(Number(n.toPrecision(12)));
    if (type === "date") {
      const dt = new Date(n);
      return `${pad4(dt.getUTCFullYear())}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
    }
    if (type === "time") {
      const total = ((Math.trunc(n) % 86400000) + 86400000) % 86400000;
      const ms = total % 1000;
      const s = Math.floor(total / 1000) % 60;
      const mi = Math.floor(total / 60000) % 60;
      const h = Math.floor(total / 3600000);
      if (ms) return `${pad2(h)}:${pad2(mi)}:${pad2(s)}.${String(ms).padStart(3, "0").replace(/0+$/, "")}`;
      if (s) return `${pad2(h)}:${pad2(mi)}:${pad2(s)}`;
      return `${pad2(h)}:${pad2(mi)}`;
    }
    if (type === "datetime-local") {
      const dt = new Date(n);
      const datePart = `${pad4(dt.getUTCFullYear())}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
      const timePart = formatNumberForInputType("time", ((dt.getUTCHours() * 60 + dt.getUTCMinutes()) * 60 + dt.getUTCSeconds()) * 1000 + dt.getUTCMilliseconds());
      return `${datePart}T${timePart}`;
    }
    if (type === "month") {
      const total = Math.trunc(n);
      const y = 1970 + Math.floor(total / 12);
      const mo = ((total % 12) + 12) % 12 + 1;
      return `${pad4(y)}-${pad2(mo)}`;
    }
    if (type === "week") {
      const dt = new Date(n);
      const thu = new Date(utc(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
      thu.setUTCDate(thu.getUTCDate() + 3 - ((thu.getUTCDay() + 6) % 7));
      const weekYear = thu.getUTCFullYear();
      const w = 1 + Math.round((thu.getTime() - isoWeek1MondayUtc(weekYear)) / (7 * 86400000));
      return `${pad4(weekYear)}-W${pad2(w)}`;
    }
    return String(n);
  }

  // Step scale & default step per WHATWG §4.10.5.3.9.
  function stepScaleOf(type) {
    if (type === "date") return 86400000;
    if (type === "week") return 604800000;
    if (type === "time" || type === "datetime-local") return 1000;
    return 1;
  }
  function defaultStepOf(type) {
    if (type === "time" || type === "datetime-local") return 60;
    return 1;
  }
  function allowedValueStep(control) {
    const type = control.type;
    const raw = control.getAttribute("step");
    const scale = stepScaleOf(type);
    if (raw === null || raw.trim() === "") return defaultStepOf(type) * scale;
    if (raw.trim().toLowerCase() === "any") return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed) || parsed <= 0) return defaultStepOf(type) * scale;
    return parsed * scale;
  }
  function stepBaseOf(control) {
    const type = control.type;
    const minVal = parseInputValueAsNumber(type, control.getAttribute("min"));
    if (Number.isFinite(minVal)) return minVal;
    const defVal = parseInputValueAsNumber(type, control.getAttribute("value"));
    if (Number.isFinite(defVal)) return defVal;
    if (type === "week") return -259200000; // 1970-W01 Monday
    return 0;
  }

  function stepInputValue(control, delta) {
    const type = control.type;
    if (!NUMERIC_OR_TEMPORAL_TYPES.includes(type)) {
      throw domError("InvalidStateError", "This input element does not support stepUp/stepDown.");
    }
    const step = allowedValueStep(control);
    if (step === null) throw domError("InvalidStateError", "This input element has step=\"any\".");
    const min = parseInputValueAsNumber(type, control.getAttribute("min"));
    const max = parseInputValueAsNumber(type, control.getAttribute("max"));
    const base = stepBaseOf(control);
    let current = control.valueAsNumber;
    if (!Number.isFinite(current)) current = Number.isFinite(min) ? min : 0;
    let next;
    const rem = ((current - base) % step + step) % step;
    if (rem > 1e-9 && step - rem > 1e-9 && delta !== 0) {
      const snapped = delta > 0 ? current - rem + step : current - rem;
      next = snapped + (delta > 0 ? delta - 1 : delta + 1) * step;
    } else {
      next = current + delta * step;
    }
    if (Number.isFinite(min) && next < min) {
      next = min + Math.ceil((min - base) / step) * step - (min - base);
      if (next < min) next = min;
    }
    if (Number.isFinite(max) && next > max) {
      next = base + Math.floor((max - base) / step) * step;
      if (next > max) next = max;
    }
    control.value = formatNumberForInputType(type, next);
  }

  function isValidEmailValue(value, multiple) {
    if (!value) return true;
    const parts = multiple ? value.split(",").map((p) => p.trim()) : [value];
    return parts.every((part) => EMAIL_RE.test(part));
  }

  function isValidUrlValue(value) {
    if (!value) return true;
    try {
      new URL(value);
      return true;
    } catch {
      return /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/\S+$/.test(value);
    }
  }

  function computeValidity(control) {
    const customError = Boolean(control._error);
    if (!isCandidateForConstraintValidation(control)) {
      return new ValidityState({ customError });
    }
    let valueMissing = false;
    let typeMismatch = false;
    let patternMismatch = false;
    let tooLong = false;
    let tooShort = false;
    let rangeUnderflow = false;
    let rangeOverflow = false;
    let stepMismatch = false;
    const badInput = false;

    if (control.type === "checkbox" || control.type === "radio") {
      if (control.type === "checkbox") {
        valueMissing = control.required && !control.checked;
      } else if (control.type === "radio") {
        const peers = radioGroupPeers(control);
        const anyRequired = peers.some((p) => p.required && !isControlDisabled(p));
        const anyChecked = peers.some((p) => p.checked);
        valueMissing = anyRequired && !anyChecked;
      }
    } else if (control.type === "file") {
      valueMissing = control.required && (control.files || []).length === 0;
    } else if (control.localName === "select") {
      if (control.required) {
        const selected = control.selectedOptions;
        if (selected.length === 0) {
          valueMissing = true;
        } else if (!control.multiple && control.size <= 1) {
          // Placeholder label option check (WHATWG §4.10.7).
          const firstOpt = control.childNodes.find((c) => c.localName === "option") ?? null;
          if (firstOpt && firstOpt.value === "" && selected.length === 1 && selected[0] === firstOpt) {
            valueMissing = true;
          }
        }
      }
    } else if (control.localName === "input" || control.localName === "textarea") {
      const val = control.value;
      const t = control.type || "text";
      if (control.required && val === "") valueMissing = true;
      if (val !== "") {
        if (t === "email" && !isValidEmailValue(val, control.multiple)) typeMismatch = true;
        else if (t === "url" && !isValidUrlValue(val)) typeMismatch = true;

        if (control.localName !== "textarea" && (t === "text" || t === "search" || t === "tel" || t === "url" || t === "email" || t === "password")) {
          const pattern = control.getAttribute("pattern");
          if (pattern !== null && pattern !== "") {
            try {
              const re = new RegExp(`^(?:${pattern})$`, "v");
              if (!re.test(val)) patternMismatch = true;
            } catch {
              try {
                const re = new RegExp(`^(?:${pattern})$`, "u");
                if (!re.test(val)) patternMismatch = true;
              } catch {}
            }
          }
        }

        if (control._tested) {
          const minLen = control.minLength;
          const maxLen = control.maxLength;
          if (minLen >= 0 && val.length < minLen) tooShort = true;
          if (maxLen >= 0 && val.length > maxLen) tooLong = true;
        }

        if (NUMERIC_OR_TEMPORAL_TYPES.includes(t)) {
          const num = parseInputValueAsNumber(t, val);
          if (Number.isFinite(num)) {
            const min = parseInputValueAsNumber(t, control.getAttribute("min"));
            const max = parseInputValueAsNumber(t, control.getAttribute("max"));
            if (Number.isFinite(min) && num < min) rangeUnderflow = true;
            if (Number.isFinite(max) && num > max) rangeOverflow = true;
            const step = allowedValueStep(control);
            if (step !== null && step > 0) {
              const base = stepBaseOf(control);
              const rem = Math.abs((num - base) % step);
              const eps = Math.max(1e-9, Math.abs(step) * 1e-9);
              if (rem > eps && Math.abs(step - rem) > eps) stepMismatch = true;
            }
          }
        }
      }
    }
    return new ValidityState({
      valueMissing, typeMismatch, patternMismatch, tooLong, tooShort,
      rangeUnderflow, rangeOverflow, stepMismatch, badInput, customError,
    });
  }

  function validationMessageFor(control) {
    const v = computeValidity(control);
    if (v.valid) return "";
    if (v.customError) return control._error;
    if (v.valueMissing) return "Please fill out this field.";
    if (v.typeMismatch) return control.type === "email" ? "Please enter an email address." : "Please enter a URL.";
    if (v.patternMismatch) return "Please match the requested format.";
    if (v.tooShort) return `Please lengthen this text to ${control.minLength} characters or more.`;
    if (v.tooLong) return `Please shorten this text to ${control.maxLength} characters or fewer.`;
    if (v.rangeUnderflow) return `Value must be greater than or equal to ${control.getAttribute("min")}.`;
    if (v.rangeOverflow) return `Value must be less than or equal to ${control.getAttribute("max")}.`;
    if (v.stepMismatch) return "Please enter a valid value.";
    if (v.badInput) return "Please enter a valid value.";
    return "";
  }

  function domError(name,message) {
    const error=new Error(message);
    error.name=name;
    return error;
  }

  function sanitize(control,raw) {
    if (control.localName!=="input") return String(raw);
    return sanitizeInputValue(control.type || "text",raw);
  }

  function asNumber(control,n) {
    if (!NUMERIC_OR_TEMPORAL_TYPES.includes(control.type)) throw domError("InvalidStateError","This input does not support valueAsNumber");
    control.value=formatNumberForInputType(control.type,Number(n));
  }

  function asDate(control) {
    if (!DATE_VALUE_TYPES.includes(control.type)) return null;
    const n=control.valueAsNumber;
    if (!Number.isFinite(n)) return null;
    return new Date(control.type==="month" ? utc(1970+Math.floor(n/12),((n%12)+12)%12,1) : n);
  }

  function setDate(control,value) {
    if (!DATE_VALUE_TYPES.includes(control.type)) throw domError("InvalidStateError","This input does not support valueAsDate");
    if (!(value instanceof Date) || !Number.isFinite(value.getTime())) { control.value=""; return; }
    const n=control.type==="month" ? (value.getUTCFullYear()-1970)*12+value.getUTCMonth() : value.getTime();
    control.value=formatNumberForInputType(control.type,n);
  }

  return {
    compute:computeValidity, message:validationMessageFor, sanitize,
    parse:parseInputValueAsNumber, step:stepInputValue, asNumber, asDate, setDate
  };
}
