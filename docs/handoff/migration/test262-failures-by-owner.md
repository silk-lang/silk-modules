# Test262 failures by owner

Corpus d53ebc8b, QuickJS test262.conf, silk-modules main 0b9c30a plus PR 43 (LLVM -O3, release 687). Totals: {'pass': 40792, 'fail': 11824, 'skip': 901, 'crash': 6}. Regenerate with silkjs_test262/corpus.py.

## intl: 1092
Top directories: intl402/NumberFormat/prototype 155, intl402/DateTimeFormat/prototype 154, intl402/Locale/prototype 127, intl402/DurationFormat/prototype 81, intl402/ListFormat/prototype 49, intl402/RelativeTimeFormat/prototype 44, intl402/Intl/getCanonicalLocales 38, intl402/RelativeTimeFormat/constructor 34, intl402/ListFormat/constructor 29, intl402/Intl/supportedValuesOf 25, intl402/Collator/prototype 21, intl402/DisplayNames/prototype 20, intl402/Segmenter/constructor 12, intl402/BigInt/prototype 10, intl402/PluralRules/prototype 10
Top messages:
- 590 × TypeError
- 172 × TypeError: cannot read property of undefined
- 57 × ReferenceError: Temporal is not defined
- 23 × Throw: TestNError: Expected SameValue(«"undefined"», «"function"») to be true
- 18 × Unsupported JavaScript feature
- 14 × Throw: TestNError: Expected a RangeError but got a TypeError
- 14 × Throw: TypeError:  (Testing with Collator.)
- 9 × Throw: TestNError: The [[Class]] internal property of a built-in function must be "Functio
- 9 × Throw: TestNError: Expected a TestNError but got a TypeError
- 5 × RangeError
- 5 × Throw: TestNError: from toString Expected a TestNError but got a TypeError
- 5 × Throw: TestNError: Expected SameValue(«"N"», «"NE-N"») to be true
- 5 × Throw: TestNError: N (always) Expected SameValue(«"N"», «"+N"») to be true
- 5 × Throw: TestNError: -N.N Expected SameValue(«"-N"», «"N"») to be true
- 4 × Throw: TestNError: resolvedOptions should be an own property

## parser-vm: 1958
Top directories: annexB/language/eval-code 247, language/statements/class 181, language/expressions/class 140, language/expressions/dynamic-import 83, annexB/language/global-code 76, language/statements/await-using 70, annexB/language/function-code 57, language/expressions/object 55, language/statements/function 48, language/expressions/async-generator 47, language/expressions/compound-assignment 44, staging/sm/TypedArray 43, language/expressions/generators 32, staging/sm/class 31, language/expressions/arrow-function 29
Top messages:
- 181 × Throw: TestNError: Expected a TypeError to be thrown but no exception was thrown at all
- 141 × SyntaxError
- 96 × Throw: TestN: This statement should not be evaluated.
- 85 × ReferenceError: f is not defined
- 82 × Unsupported JavaScript feature
- 66 × Throw: TestNError: Expected a ReferenceError to be thrown but no exception was thrown at a
- 64 × TypeError
- 54 × Throw: TestNError: Expected SameValue(«"undefined"», «"function"») to be true
- 52 × TestN:AsyncTestFailure:TypeError:
- 51 × SyntaxError: Duplicate declaration
- 45 × Throw: TestNError: Expected SameValue(«N», «undefined») to be true
- 42 × Throw: TestNError: Expected a SyntaxError to be thrown but no exception was thrown at all
- 28 × Throw: TestNError: Expected SameValue(«"outside"», «"inside"») to be true
- 28 × Throw: TestNError: Expected SameValue(«false», «true») to be true
- 24 × Throw: TestNError: #N: scope.x === N. Actual: undefined

## regexp: 38
Top directories: built-ins/RegExp/prototype 19, staging/sm/RegExp 6, built-ins/RegExpStringIteratorPrototype/next 3, built-ins/String/prototype 3, built-ins/RegExp/match-indices 2, built-ins/RegExp/S15.10.5_A2_T2.js 1, built-ins/RegExp/named-groups 1, built-ins/RegExp/prop-desc.js 1, built-ins/RegExpStringIteratorPrototype/Symbol.toStringTag.js 1, built-ins/RegExpStringIteratorPrototype/ancestry.js 1
Top messages:
- 9 × Throw: TestNError: cross-realm RegExp.prototype Expected a TypeError to be thrown but no e
- 3 × Throw: TestNError: Expected SameValue(«N», «N») to be true
- 2 × Throw: TestNError: Expected SameValue(«[object Object]», «[object Object]») to be true
- 2 × Throw: TestNError: Expected SameValue(«false», «true») to be true
- 1 × Throw: TestNError: The value of RegExp.indicator is expected to be N Expected SameValue(«u
- 1 × Throw: TestNError: RegExp should be an own property
- 1 × Throw: TestNError: Expected SameValue(«"dotAll"», «"get dotAll"») to be true
- 1 × Throw: TestNError: name descriptor value should be get flags; name value should be get fla
- 1 × Throw: TestNError: name descriptor value should be get global; name value should be get gl
- 1 × Throw: TestNError: Expected SameValue(«"hasIndices"», «"get hasIndices"») to be true
- 1 × Throw: TestNError: name descriptor value should be get ignoreCase; name value should be ge
- 1 × Throw: TestNError: name descriptor value should be get multiline; name value should be get
- 1 × Throw: TestNError: name descriptor value should be get source; name value should be get so
- 1 × Throw: TestNError: name descriptor value should be get sticky; name value should be get st
- 1 × Throw: TestNError: name descriptor value should be get unicode; name value should be get u

## standard-objects: 2113
Top directories: built-ins/TypedArray/prototype 412, built-ins/Array/prototype 243, built-ins/Array/fromAsync 91, built-ins/AsyncDisposableStack/prototype 91, built-ins/DataView/prototype 86, built-ins/DisposableStack/prototype 80, built-ins/ArrayBuffer/prototype 68, built-ins/Function/prototype 53, built-ins/Object/prototype 46, built-ins/SharedArrayBuffer/prototype 44, built-ins/Uint8Array/prototype 40, built-ins/TypedArrayConstructors/internals 28, built-ins/TypedArrayConstructors/ctors-bigint 25, built-ins/TypedArrayConstructors/from 25, built-ins/Object/getOwnPropertyDescriptor 24
Top messages:
- 166 × Unsupported JavaScript feature
- 159 × TypeError
- 152 × Throw: TypeError: Expected a byte buffer (Testing with BigIntNArray and makeArray.)
- 93 × TypeError: cannot read property of undefined
- 91 × Throw: TestNError: Expected a TypeError to be thrown but no exception was thrown at all
- 89 × ReferenceError: DisposableStack is not defined
- 72 × ReferenceError: AsyncDisposableStack is not defined
- 46 × Throw: TestNError: length descriptor value should be N; length value should be N
- 42 × Throw: TestNError: Expected a TypeError to be thrown but no exception was thrown at all (T
- 38 × RangeError
- 28 × TestN:AsyncTestFailure:ReferenceError: AsyncDisposableStack is not defined
- 26 × Throw: TestNError: Expected a TestNError to be thrown but no exception was thrown at all (
- 23 × strict mode: Throw: TestNError: Expected a TypeError to be thrown but no exception was thr
- 23 × ReferenceError: encodeURI is not defined
- 23 × ReferenceError: encodeURIComponent is not defined

## temporal: 6629
Top directories: built-ins/Temporal/ZonedDateTime 901, built-ins/Temporal/PlainDateTime 773, built-ins/Temporal/PlainDate 652, intl402/Temporal/ZonedDateTime 568, built-ins/Temporal/Duration 540, built-ins/Temporal/PlainYearMonth 509, built-ins/Temporal/PlainTime 493, intl402/Temporal/PlainDate 493, intl402/Temporal/PlainDateTime 483, built-ins/Temporal/Instant 467, intl402/Temporal/PlainYearMonth 327, built-ins/Temporal/PlainMonthDay 199, intl402/Temporal/PlainMonthDay 90, built-ins/Temporal/Now 66, intl402/Temporal/Duration 21
Top messages:
- 6078 × ReferenceError: Temporal is not defined
- 119 × Throw: TestNError: Calling as constructor Expected a TypeError but got a ReferenceError
- 56 × Throw: TestNError: Expected a RangeError but got a ReferenceError
- 23 × TypeError
- 18 × Throw: TestNError: reject minus zero as extended year Expected a RangeError but got a Refe
- 17 × Throw: TestNError: Expected a TypeError but got a ReferenceError
- 15 × Throw: TestNError: empty string is not a valid calendar ID Expected a RangeError but got a
- 8 × Throw: TestNError: no argument Expected a TypeError but got a ReferenceError
- 8 × Throw: TestNError: Expected a TestNError but got a ReferenceError
- 8 × Throw: TestNError: Missing year throws TypeError before month/monthCode conflict throws Ra
- 7 × Throw: TestNError: TypeError on wrong options type object Expected a TypeError but got a R
- 7 × Throw: TestNError: bare date-time string is not a time zone Expected a RangeError but got 
- 7 × Throw: TestNError: null does not convert to a valid ISO string Expected a TypeError but go
- 7 × Throw: TestNError: variant minus sign: N-N-NTN:N:N.N−N:N Expected a RangeError but got a R
- 7 × Throw: TestNError: no more than N decimal places are allowed Expected a RangeError but got
