"""Cross-build native adapter tests. Execute installed-platform tests on request."""
import argparse
import os
from pathlib import Path
import platform
import shutil
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
OUT = ROOT.parent / "build" / "accesskit"
SILK = Path(shutil.which(os.environ.get("SILK", "silk")) or ROOT.parent / "build/selfhost/bin/silk").resolve()


def objects(directory, cache, target):
    # The Silk object target emits one translation unit per module. Use an
    # empty cache so that a previous build cannot leave duplicate definitions.
    subprocess.run([SILK, "build", "--target", target, "--cache-dir", cache, "-O2"],
                   cwd=directory, check=True)
    units = sorted((cache / "compiler" / "llvm-obj").glob("*.o"))
    if not units:
        raise RuntimeError(f"No Silk object files produced in {cache}")
    return units


def windows(run):
    directory = ROOT / "windows"
    native = directory / "native"
    exe = OUT / "accesskit-windows.exe"
    cc = [os.environ.get("ZIG", "zig"), "cc", "-target", "x86_64-windows-gnu", "-O2"]
    with TemporaryDirectory(dir=OUT) as temp:
        cache = Path(temp)
        units = objects(directory, cache, "native")
        bridge = cache / "uia.obj"
        subprocess.run([*cc, "-ffreestanding", "-fno-stack-protector", "-fno-builtin",
                        "-Wextra", "-Werror", "-Wno-unused-parameter",
                        "-c", native / "uia.c", "-o", bridge], check=True)
        subprocess.run([*cc, bridge, native / "mingw.c", *units,
                        "-luiautomationcore", "-loleaut32", "-luser32", "-o", exe], check=True)
    print("Linked", exe)
    if run:
        if platform.system() != "Windows":
            raise RuntimeError(f"Run {exe} on Windows to exercise UI Automation")
        subprocess.run([exe], check=True, timeout=60)


def macos(run):
    directory = ROOT / "macos"
    for arch, target in [("arm64", "native"), ("x86_64", "native-intel")]:
        with TemporaryDirectory(dir=OUT) as temp:
            units = objects(directory, Path(temp), target)
            print(f"Compiled {len(units)} Silk objects for macOS {arch}")
            if platform.system() == "Darwin":
                exe = OUT / f"accesskit-macos-{arch}"
                subprocess.run(["xcrun", "clang", "-arch", arch, "-mmacosx-version-min=11.0",
                                "-fobjc-arc", "-fblocks", "-O2", directory / "native" / "adapter.m",
                                *units, "-framework", "Cocoa", "-o", exe], check=True)
                print("Linked", exe)
                if run and arch == platform.machine():
                    subprocess.run([exe], check=True, timeout=60)
    if run and platform.system() != "Darwin":
        raise RuntimeError("Run on macOS with the Apple SDK to exercise AppKit")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("platform", choices=("macos", "windows"))
    parser.add_argument("--run", action="store_true")
    args = parser.parse_args()
    OUT.mkdir(parents=True, exist_ok=True)
    (windows if args.platform == "windows" else macos)(args.run)
