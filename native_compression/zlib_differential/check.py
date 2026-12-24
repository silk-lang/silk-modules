"""Build the three original C workload files and run each Silk backend."""
import argparse
import os
from pathlib import Path
import subprocess as sp
import tempfile

BASE = Path(__file__).resolve().parent
OUT = BASE.parents[1] / 'build/native'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--backend', choices=['direct','llvm','both'], default='both')
    parser.add_argument('--crc', action='store_true',help='run the full CRC-32 workload only')
    parser.add_argument('--full', type=Path, help='large binary for the complete benchmark (over 1 MiB)')
    parser.add_argument('--rounds',type=int,default=5, choices=range(1,17))
    args = parser.parse_args()
    OUT.mkdir(exist_ok=True, parents=True)
    with tempfile.TemporaryDirectory() as work:
        objects = []
        for name in ['zref', 'bench_codec', 'bench_crc']:
            obj = Path(work)/(name+'.o')
            sp.run([os.environ.get('CC','cc'), '-O3', '-c', BASE/(name+'.c'), '-o', obj], check=True)
            objects.append(obj)
        sp.run([os.environ.get('AR','ar'), 'rcs', OUT/'libzref.a', *objects], check=True)
        if args.full:
            binary = args.full.resolve()
            if binary.stat().st_size <= 1<<20:
                parser.error('binary must be longer than one mebibyte')
        else:
            binary = Path(work)/'sample.bin'
            binary.write_bytes(bytes(range(256))*4224)
        for backend in ('direct','llvm'):
            if args.backend not in (backend,'both'):
                continue
            flags = ['--full',str(binary),str(args.rounds)] if args.full else ['--quick',str(binary)]
            if args.crc:
                flags = ['--crc']
            sp.run([os.environ.get('SILK','silk'),'run','--backend='+backend,'-O3','--',*flags], cwd=BASE,check=True)


if __name__ == '__main__':
    main()
