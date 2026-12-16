"""Build the two SVG conformance tools at the upstream immutable revisions."""
import argparse
import hashlib
import os
from pathlib import Path
import platform
import subprocess as sp
import tarfile
import tempfile

PREFIX = Path(__file__).resolve().parents[2] / 'build/svg/bootstrap'
PINS = {
    'lexbor': ('lexbor/lexbor','7fb22cf5664a331d7c24b113489e566767c9c25a',
               '868a72c5d71fd8280fb2f6032175e64d7de5dbee7ab2072ea602fc722bb9f3a3'),
    'xerces': ('apache/xerces-c','31b4b3a06105dcd607db9fda9d1883ad7e489bfe',
               '2162ee471ee1296ef90cbb4a8b274f1d2e0df10f2aae3f7686f0f505edf84f9e'),
}


def sources(tool, work, offline):
    repo, rev, digest = PINS[tool]
    name = repo.split('/')[-1]
    archive = PREFIX / (name+'.tar.gz')
    if not archive.exists():
        if offline:
            raise SystemExit(f'Missing archive for offline build: {archive}')
        download = work/'download.tar.gz'
        sp.run(['curl','-fsSL','--retry','3','-o',download,
                f'https://codeload.github.com/{repo}/tar.gz/{rev}'],check=True)
        if hashlib.sha256(download.read_bytes()).hexdigest() != digest:
            raise SystemExit(f'{tool} download SHA-256 mismatch')
        download.replace(archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != digest:
        raise SystemExit(f'{archive} SHA-256 mismatch')
    with tarfile.open(archive, 'r:gz') as package:
        package.extractall(work,filter='data')
    return work/(name+'-'+rev)


def install(tool, work, offline):
    src = sources(tool,work,offline)
    dest = PREFIX/tool
    build = work/'build'
    cmake = os.environ.get('CMAKE','cmake')
    jobs = os.environ.get('CMAKE_BUILD_PARALLEL_LEVEL','2')
    args = [cmake,'-S',src,'-B',build,'-DCMAKE_BUILD_TYPE=Release',f'-DCMAKE_INSTALL_PREFIX={dest}']
    compile = [cmake,'--build',build,'--config','Release','--parallel',jobs]
    if tool == 'xerces':
        bin_dir = dest/'bin'
        bin_dir.mkdir(parents=True,exist_ok=True)
        transcoder = {'Windows':'windows','Darwin':'macosunicodeconverter'}.get(platform.system(),'gnuiconv')
        args.extend([f'-DCMAKE_RUNTIME_OUTPUT_DIRECTORY={bin_dir}',
                     f'-DCMAKE_RUNTIME_OUTPUT_DIRECTORY_RELEASE={bin_dir}',
                     '-DBUILD_SHARED_LIBS=OFF','-Dnetwork=OFF',f'-Dtranscoder={transcoder}',
                     '-Dmessage-loader=inmemory'])
        compile.extend(['--target','SAX2Count'])
    else:
        shared = 'ON' if platform.system() == 'Windows' else 'OFF'
        args.extend(['-DCMAKE_INSTALL_LIBDIR=lib',f'-DLEXBOR_BUILD_SHARED={shared}',
                     '-DLEXBOR_BUILD_STATIC=ON','-DLEXBOR_BUILD_TESTS=OFF','-DLEXBOR_BUILD_EXAMPLES=OFF'])
    sp.run(args,check=True)
    sp.run(compile,check=True)
    if tool == 'lexbor':
        sp.run([cmake,'--install',build,'--config','Release'],check=True)
        if not (dest/'include/lexbor/html/html.h').exists() or not list((dest/'lib').glob('*lexbor*')):
            raise SystemExit('Missing Lexbor development files')
    else:
        xml = work/'sample.xml'
        xml.write_text('<?xml version="1.1"?><svg xmlns="http://www.w3.org/2000/svg"><g /></svg>')
        check = sp.run([bin_dir/'SAX2Count','-v=never',xml],capture_output=True,check=True,text=True)
        if '2 elems' not in check.stdout:
            raise SystemExit('Unexpected SAX2Count result: '+check.stdout+check.stderr)
    print(f'{tool} installed under {dest}')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('tool', choices=['lexbor','xerces','both'])
    parser.add_argument('--offline',action='store_true')
    args = parser.parse_args()
    PREFIX.mkdir(parents=True,exist_ok=True)
    for name in PINS if args.tool=='both' else [args.tool]:
        with tempfile.TemporaryDirectory(dir=PREFIX) as work:
            install(name, Path(work), args.offline)
