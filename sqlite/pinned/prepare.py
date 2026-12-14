"""Provision the exact db-sqlite archive and compiler options used by Silk."""
import argparse
from hashlib import sha256
import os
from pathlib import Path
import platform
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


def provision(work):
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
    cc = os.environ.get('CC', 'cc')
    defs = ['-DSQLITE_'+opt for opt in OPTIONS]
    sp.run([cc,'-c','-fPIC','-O3','-w',*defs,'-I',work,HERE/'sqlite.c','-o',work/'sqlite.o'],check=True)
    sp.run([cc,'-c','-fPIC','-std=c11','-O2','-Wall','-Wextra','-Werror',
            '-I',work,HERE/'shim.c','-o',work/'shim.o'],check=True)
    name = 'libvel_sqlite.a'
    sp.run([os.environ.get('AR','ar'),'rcs',work/name, work/'sqlite.o',work/'shim.o'],check=True)
    (work/name).replace(OUT/name)
    print(OUT/name)


def check():
    vel = os.environ.get('VEL', 'vel')
    for backend in ('direct','llvm'):
        flag = '--backend='+backend
        sp.run([vel,'run',flag,'-O3'], cwd=HERE, check=True)
        for suite in ('sqlite','sqlite_store'):
            exe = OUT/(suite+'-pinned-'+backend)
            sp.run([vel,'--root',ROOT,flag,'-O3','-o',exe,ROOT/suite/'tests.vel',
                    OUT/'libvel_sqlite.a','-lm','-lpthread','-ldl'],cwd=ROOT,check=True)
            sp.run([exe],cwd=ROOT,check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check', action='store_true',help='test existing archive on direct and LLVM')
    args = parser.parse_args()
    if platform.system() not in ('Linux','Darwin'):
        parser.error('This archive build targets Linux and macOS')
    OUT.mkdir(exist_ok=True,parents=True)
    if args.check:
        check()
    else:
        with tempfile.TemporaryDirectory(dir=OUT) as work:
            provision(Path(work))
