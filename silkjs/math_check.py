"""Exercise the original Silk Math and exponentiation corpora on Direct and LLVM.

The power digest covers the little-endian words from the independent pinned
OpenLibm e_pow.c oracle in verify_number_power.py, including its ECMAScript
override. Other transcendental functions use the four-step bound from
verify_math_intrinsics.py only for finite, nonzero results.
"""
import ctypes
import ctypes.util
import hashlib
import math
import os
from pathlib import Path
import random
import struct
import subprocess
import tempfile


POWER_DIGEST = "f8f27273f2b74b004c906e6ea7a9931dbcffc0fbb05ab562b3ba48dd2e351c54"
NAMES = ('min max abs floor ceil round sqrt acos asin atan atan2 cos exp log pow sin '
         'tan trunc sign cosh sinh tanh acosh asinh atanh expm1 log1p log2 log10 cbrt '
         'hypot random f16round fround imul clz32 sumPrecise').split()
APPROXIMATED = {7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30}
# Adjacent encodings at reduction/domain/overflow boundaries plus deterministic
# unrestricted binary64 patterns. These are inputs, not implementation outputs.
BOUNDARIES = [
    0, 1, 0x000fffffffffffff, 0x0010000000000000, 0x3e30000000000000,
    0x3fe0000000000000, 0x3ff0000000000000, 0x3ff921fb54442d18,
    0x400921fb54442d18, 0x4000000000000000, 0x4045000000000000,
    0x40862e42fefa39ef, 0x408633ce8fb9f87d, 0x7e37e43c8800759c,
    0x7fefffffffffffff, 0x7ff0000000000000, 0x7ff8000000000123,
]
NUMBERS = sorted({(b + d) ^ sign for b in BOUNDARIES for d in (-1, 0, 1)
                  if 0 <= b + d < (1 << 63) for sign in (0, 1 << 63)})
_rng = random.Random(0x514A534D415448)
NUMBERS += [_rng.getrandbits(64) for _ in range(64)]
PAIRS = [(bits, NUMBERS[(i * 17 + 11) % len(NUMBERS)]) for i, bits in enumerate(NUMBERS)]
PAIRS += [(x, y) for x in (0, 1 << 63, 0x7ff0000000000000, 0xfff0000000000000)
          for y in (0, 1 << 63, 0x7ff0000000000000, 0xfff0000000000000)]


def bits(number):
    return struct.unpack('<Q', struct.pack('<d', number))[0]


def number(raw):
    return struct.unpack('<d', struct.pack('<Q', raw))[0]


def power_cases():
    values = [0, 1, 0x000fffffffffffff, 0x0010000000000000, 0x3fe0000000000000,
              0x3fefffffffffffff, 0x3ff0000000000000, 0x3ff0000000000001,
              0x3ff3988e00000000, 0x3ffbb67a00000000, 0x7fefffffffffffff,
              0x7ff0000000000000, 0x7ff8000000000000, 0x7ff8000000000042,
              0x7ff0000000000042]
    values += [bits(v) for v in (1.5, 2., 3., 4., 42., 2.**31, 2.**53, 2.**64)]
    values += [v | (1 << 63) for v in values[:]]
    exponents = [bits(v) for v in (0., -0., .5, -.5, 1., -1., 2., -2., 3., -3., 4., -4.,
                                  42., 1023., 1024., -1022., -1074., -1075.,
                                  2147483647., 2147483648., 2147483649.,
                                  2.**53 - 1., 2.**53, 2.**64, math.inf, -math.inf, math.nan)]
    exponents += [bits(math.nextafter(v, direction)) for v in (0.5, 1., 2.**31, 2.**64)
                  for direction in (-math.inf, math.inf)]
    cases = [(x, y) for x in values for y in exponents]
    # Adjacent interval thresholds and normal/subnormal/overflow transitions.
    for x in (0x3ff3988e00000000, 0x3ffbb67a00000000, bits(2.), bits(.5)):
        for delta in (-1, 0, 1):
            cases += [(x + delta, y) for y in exponents]
    rng = random.Random(0xFD11B)
    for _ in range(1024):
        x = rng.getrandbits(64)
        cases.append((x, rng.choice(exponents)))
        cases.append((x, rng.getrandbits(64)))
    return list(dict.fromkeys(cases))


def run(exe, cases):
    data = b''.join(struct.pack("=QQQ", *case) for case in cases)
    result = subprocess.check_output([exe], input=data, timeout=30)
    if len(result) != len(cases) * 8:
        raise SystemExit(f"{exe} returned a short result")
    return [word for word, in struct.iter_unpack("=Q", result)]


def check(exe):
    powers = [(14, x, y) for x, y in power_cases()]
    words = run(exe, powers)
    digest = hashlib.sha256(b''.join(struct.pack("<Q", w) for w in words)).hexdigest()
    if digest != POWER_DIGEST:
        raise SystemExit(f"{exe} power oracle mismatch {digest}")
    rng = random.Random()
    rng.setstate(_rng.getstate())
    cases = [(i, x, y) for i in sorted(APPROXIMATED) for x, y in PAIRS]
    cases += [(i, rng.getrandbits(64), rng.getrandbits(64))
              for i in sorted(APPROXIMATED) for _ in range(500)]
    libm = ctypes.CDLL(ctypes.util.find_library("m"))
    delta = []
    for (i, x, y), word in zip(cases, run(exe, cases)):
        a, b = number(x), number(y)
        name = NAMES[i]
        fn = getattr(libm, name)
        fn.restype = ctypes.c_double
        args = (a, b) if i in (10, 14, 30) else (a,)
        expected = fn(*(ctypes.c_double(v) for v in args))
        if i == 14 and abs(a) == 1 and not math.isfinite(b):
            expected = math.nan
        actual = number(word)
        if bits(expected) == word or math.isnan(expected) and math.isnan(actual):
            continue
        distance = abs(bits(expected) - word)
        if distance > 4 or any(v == 0 or not math.isfinite(v) for v in (expected, actual)):
            raise SystemExit(f"{name} {x:016x} {y:016x} expected {expected}, got {actual}")
        delta.append(distance)
    print(exe.name, len(powers), "exact power words,", len(cases),
          "Math cases,", len(delta), "rounded differences, maximum", max(delta, default=0))


def main():
    root = Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory() as tmp:
        for backend in ("direct", "llvm"):
            exe = Path(tmp) / backend
            subprocess.run([os.environ.get("SILK", "silk"), "--root", str(root),
                            f"--backend={backend}", "-O3", "-o", str(exe),
                            str(root / "math_check.silk")], check=True)
            check(exe)


if __name__ == "__main__":
    main()
