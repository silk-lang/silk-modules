"""Compare the CLI protocol against the upstream C twins and optional original Silk binaries."""
import argparse
import os
from pathlib import Path
import re
import subprocess as sp
import tempfile

BASE = Path(__file__).resolve().parent
SILK = os.environ.get('SILK', 'silk')
ENV = {k:v for k,v in os.environ.items() if not k.startswith('Z')}


def invoke(exe, work, data, encode, settings):
    source, out, trace = work/'source', work/'output', work/'trace'
    source.write_bytes(data)
    for p in (out, trace):
        p.unlink(missing_ok=True)
    env = dict(ENV, ZIN=str(source), ZOUT=str(out), ZTRACE=str(trace))
    env.update({k:str(v) for k,v in settings.items()})
    run = sp.run([exe], env=env, stdout=sp.PIPE, timeout=20)
    text = re.sub(rb'usec [0-9]+', b'usec #', run.stdout)
    return (run.returncode, out.read_bytes() if out.exists() else b'',
            trace.read_bytes() if encode else b'', text)


def compare(exes, work, data, encode, settings, expected=0):
    reference = None
    for exe in exes:
        result = invoke(exe, work, data, encode, settings)
        if result[0] != expected:
            raise ValueError(f'{exe} returned {result[0]} for {settings}: {result[3][-128:]}')
        if reference is None:
            reference = result
            continue
        for label,actual,want in zip(('status','bytes','trace','stdout'),result,reference):
            if actual != want:
                pos = next((i for i,(a,b) in enumerate(zip(actual,want)) if a!=b), min(len(actual),len(want)))
                raise ValueError(f'{exe} {settings} {label} differs at {pos}: {actual[pos:pos+50]} vs {want[pos:pos+50]}')
    return reference[1]


def verify(work, backends, original):
    tools = {}
    for mode, name in [('cli','cref'), ('dcli','dref')]:
        sp.run([os.environ.get('CC','cc'), '-O2', BASE/'tests'/(name+'.c'),
                '-lzstd', '-o', work/name], check=True)
        tools[mode] = [work/name]
        if original:
            tools[mode].append(original/('silkjs-zstd-'+mode))
        for backend in backends:
            project = BASE/mode
            sp.run([SILK,'build','--backend='+backend,'-O3'], cwd=project, check=True)
            binary = work/(backend+'-'+mode)
            binary.write_bytes((project/'.silk-cache/out'/('silkjs_zstd_'+mode)).read_bytes())
            binary.chmod(0o700)
            tools[mode].append(binary)
    dictionary = BASE/'tests/records.dict'
    plain = b''.join(f'{{"name":"record-{i%29}","index":{i%307}}}\n'.encode() for i in range(6000))
    cases = [
        (b'', {}), (b'plain text', dict(ZOCHUNK=1)),
        (bytes(range(256))*100, dict(ZPARAMS='100,-3 201,1')),
        (plain, dict(ZPARAMS='100 3 200 0 201 1')),
        (plain, dict(ZICHUNK=50000, ZFLUSH=4, ZOCHUNK=97, ZPLEDGE=len(plain))),
        (plain[:301], dict(ZICHUNK=7, ZFLUSH=3, ZOCHUNK=11, ZLOOPS=3, ZRESET=1, ZREPEAT=3)),
        (plain[:24576], dict(ZPARAMS='100 9', ZREPEAT=2, ZDICT=dictionary)),
        (plain[:1000], dict(ZICHUNK=51,ZDICT=dictionary,ZDROP=1,ZREPEAT=2,ZMIDLOAD=1)),
    ]
    n = 0
    for data, enc in cases:
        compressed = compare(tools['cli'], work, data, True, enc)
        n += 1
        for dec in ({}, dict(ZINCHUNK=23,ZOUTCHUNK=91,ZWLM=27,ZREPEAT=2)):
            if 'ZDICT' in enc:
                dec['ZDICT'] = enc['ZDICT']
            back = compare(tools['dcli'],work,compressed,False,dec)
            if back != data * enc.get('ZLOOPS',1) * enc.get('ZREPEAT',1):
                raise ValueError(f'round trip failed for {enc} and {dec}')
            n += 1
    compare(tools['cli'], work, plain, True, dict(ZPARAMS='101 99'), 1)
    compare(tools['dcli'],work,compressed,False,dict(ZWLM=1),1)
    print(f'{n+2} Zstandard cases matched bytes, per-call traces, statuses and summaries across', ', '.join(str(p.name) for p in tools['cli']))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--original-dir',type=Path,help='directory containing silkjs-zstd-cli and silkjs-zstd-dcli')
    parser.add_argument('--backend',choices=['direct','llvm','both'],default='both')
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as work:
        verify(Path(work), ['direct','llvm'] if args.backend=='both' else [args.backend], args.original_dir)
