"""Provision the exact db-sqlite archive and compiler options used by the original Silk."""
import argparse
from hashlib import sha256
import os
from pathlib import Path
import platform
import shutil
import subprocess as sp
import tarfile
import tempfile

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = ROOT / 'build/native'
RELEASE = 'sqlite-autoconf-3540100'
URL = f'https://www.sqlite.org/2026/{RELEASE}.tar.gz'
SHA256 = '926ef8d3eab93fbf6e06011901273eec076b25594a4e1cdadd50c987f4f6d64e'
OPTIONS = '''DQS=0 THREADSAFE=1 DEFAULT_MEMSTATUS=0 DEFAULT_WAL_SYNCHRONOUS=1
LIKE_DOESNT_MATCH_BLOBS OMIT_DEPRECATED OMIT_SHARED_CACHE USE_ALLOCA
ENABLE_COLUMN_METADATA ENABLE_DBSTAT_VTAB ENABLE_FTS3 ENABLE_FTS3_PARENTHESIS
ENABLE_FTS5 ENABLE_GEOPOLY ENABLE_MATH_FUNCTIONS ENABLE_PERCENTILE
ENABLE_PREUPDATE_HOOK ENABLE_RBU ENABLE_RTREE ENABLE_SESSION'''.split()


def extract(work):
    archive = OUT / (RELEASE+'.tar.gz')
    if not archive.exists():
        pending = work / 'download'
        sp.run(['curl', '--fail', '--location', '--retry', '3', '--output', pending, URL], check=True)
        if sha256(pending.read_bytes()).hexdigest() != SHA256:
            raise SystemExit('Downloaded SQLite archive failed SHA-256 verification')
        pending.replace(archive)
    if sha256(archive.read_bytes()).hexdigest() != SHA256:
        raise SystemExit(f'SQLite archive failed SHA-256 verification: {archive}')
    with tarfile.open(archive, 'r:gz') as package:
        for name in ('sqlite3.c', 'sqlite3.h'):
            with package.extractfile(RELEASE+'/'+name) as source:
                (work/name).write_bytes(source.read())


def provision(work):
    extract(work)
    cc = os.environ.get('CC', 'cc')
    objects = native_objects(work, [cc, '-fPIC'])
    name = 'libsilk_sqlite.a'
    sp.run([os.environ.get('AR','ar'), 'rcs', work / name, *objects], check=True)
    (work/name).replace(OUT/name)
    print(OUT/name)


def check():
    silk = os.environ.get('SILK', 'silk')
    for backend in ('direct','llvm'):
        flag = '--backend='+backend
        sp.run([silk,'run',flag,'-O3'], cwd=HERE, check=True)
        for name, source in (('sqlite', ROOT / 'sqlite/tests.silk'),
                             ('sqlite_store', ROOT / 'sqlite_store/tests.silk'),
                             ('platform', HERE / 'platform.silk')):
            exe = OUT / (name + '-pinned-' + backend)
            sp.run([silk, '--root', ROOT, flag, '-O3', '-o', exe, source,
                    OUT / 'libsilk_sqlite.a', '-lm', '-lpthread', '-ldl'], cwd=ROOT, check=True)
            sp.run([exe], cwd=ROOT, check=True)


WIN_TARGET = 'x86_64-pc-windows-msvc'
WIN_LIBS = ('kernel32.lib', 'ucrt.lib', 'vcruntime.lib')
WIN_DIR = OUT / 'windows'
CROSS = {
    'windows': (WIN_TARGET, 'x86_64-windows-gnu'),
    'macos-arm64': ('aarch64-apple-darwin', 'aarch64-macos'),
    'macos-x64': ('x86_64-apple-darwin', 'x86_64-macos'),
}


def silk_objects(work, target):
    # Keep object units local to this invocation. Stale COFF units from a
    # different configuration would otherwise define duplicate symbols.
    obj = work / 'platform.o'
    cmd = [os.environ.get('SILK', 'silk'), '--root', ROOT, '--target', target,
           '--backend=llvm', '--no-cache', '-O2', '-c', '-o', obj, HERE / 'platform.silk']
    if os.environ.get('SILK_STDLIB'):
        cmd.extend(['--stdlib', os.environ['SILK_STDLIB']])
    sp.run(cmd, check=True, cwd=ROOT)
    units = sorted((work / 'platform.o.units').glob('*.o'))
    return units or [obj]


def native_objects(work, compiler, *, cross=False):
    suffix = '.obj' if platform.system() == 'Windows' else '.o'
    sqlite = work / ('sqlite3' + suffix)
    shim = work / ('shim' + suffix)
    defs = ['-DSQLITE_'+opt for opt in OPTIONS]
    # Cross-links are platform checks only. Native archives keep release optimization.
    sp.run([*compiler, '-I', work, '-O0' if cross else '-O3', '-w', *defs, '-c', HERE / 'sqlite.c',
            '-o', sqlite], check=True)
    sp.run([*compiler, '-I', work, '-std=c11', '-O2', '-Wall', '-Wextra', '-Werror',
            '-c', HERE / 'shim.c', '-o', shim], check=True)
    return [sqlite, shim]


def windows_compiler():
    cc = shutil.which(os.environ.get('CC', 'clang.exe'))
    if not cc:
        raise SystemExit('Install LLVM and run from an x64 Visual Studio developer shell.')
    return [Path(cc), '--target=' + WIN_TARGET, '-fms-runtime-lib=dll',
            '-D_CRT_SECURE_NO_WARNINGS']


def windows(work, check_only):
    compiler = windows_compiler()
    archive = WIN_DIR / 'silksqlite.lib'
    if check_only:
        exe = WIN_DIR / 'sqlite-tests.exe'
        sp.run([*compiler, *silk_objects(work, WIN_TARGET), archive,
                *(WIN_DIR / name for name in WIN_LIBS), '-o', exe], check=True)
        sp.run([exe], check=True)
        print('SQLite wrapper, shim and optional API tests passed on Windows')
        return
    if not os.environ.get('INCLUDE') or not os.environ.get('LIB'):
        raise SystemExit('The x64 Visual Studio developer environment and Windows SDK are required.')
    folders = [Path(p.strip('"')) for p in os.environ['LIB'].split(';') if p]
    for name in WIN_LIBS:
        lib = next((p / name for p in folders if (p / name).is_file()), None)
        if not lib:
            raise SystemExit(f'Missing {name} in the developer environment LIB path')
        shutil.copyfile(lib, work / name)
    extract(work)
    objects = native_objects(work, compiler)
    librarian = os.environ.get('AR', compiler[0].with_name('llvm-lib.exe'))
    sp.run([librarian, '/out:' + str(work / archive.name), *objects], check=True)
    WIN_DIR.mkdir(exist_ok=True)
    for name in (*WIN_LIBS, archive.name):
        (work / name).replace(WIN_DIR / name)
    print(archive)


def cross_link(work, name):
    silk_target, zig_target = CROSS[name]
    compiler = [os.environ.get('ZIG', 'zig'), 'cc', '-target', zig_target, '-g0']
    objects = silk_objects(work, silk_target)
    extract(work)
    objects.extend(native_objects(work, compiler, cross=True))
    if name == 'windows':
        # MSVC objects carry this marker, which MinGW's CRT omits.
        marker = work / 'fltused.c'
        marker.write_text('int _fltused = 0x9875;\n')
        objects.append(marker)
    filename = 'sqlite-' + name + ('.exe' if name == 'windows' else '')
    sp.run([*compiler, *objects, '-o', work / filename], check=True)
    (work / filename).replace(OUT / filename)
    print('Linked', OUT / filename, 'for execution on the target host')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true', help='test the existing native archive')
    mode.add_argument('--cross-link', choices=CROSS, help='link the platform checks using Zig and LLVM')
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory(dir=OUT) as work:
        if args.cross_link:
            cross_link(Path(work), args.cross_link)
        elif platform.system() == 'Windows':
            windows(Path(work), args.check)
        elif platform.system() not in ('Linux','Darwin'):
            parser.error('Native builds support Linux, macOS and Windows')
        elif args.check:
            check()
        else:
            provision(Path(work))
