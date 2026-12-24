"""Run Silk against the W3C XML 1.0 Fifth Edition suite with the original Silk's selection policy."""

import argparse
from collections import Counter
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tarfile
import urllib.request
from xml.etree import ElementTree

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'build' / 'xmlconf'
URL = 'https://www.w3.org/XML/Test/xmlts20130923.tar.gz'
SHA256 = '9b61db9f5dbffa545f4b8d78422167083a8568c59bd1129f94138f936cf6fc1f'


def fetch(offline):
    CACHE.mkdir(parents=True, exist_ok=True)
    file = CACHE / URL.rsplit('/', 1)[1]
    if not file.exists() and not offline:
        with urllib.request.urlopen(URL, timeout=60) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != SHA256:
            raise ValueError('W3C archive digest mismatch')
        file.write_bytes(data)
    if hashlib.sha256(file.read_bytes()).hexdigest() != SHA256:
        raise ValueError('Cached W3C archive digest mismatch')
    with tarfile.open(file) as archive:
        archive.extractall(CACHE, filter='data')
    return CACHE / 'xmlconf'


def cases(suite):
    # The catalog is composed of SYSTEM entity fragments, some with multiple roots.
    catalog = (suite / 'xmlconf.xml').read_text(encoding='utf-8')
    for key, name in re.findall(r'<!ENTITY\s+(\S+)\s+SYSTEM\s+"([^"]+)"', catalog):
        fragment = suite / name
        raw = fragment.read_text(encoding='utf-8', errors='replace')
        raw = re.sub(r'<\?xml[^>]*\?>', '', raw)
        raw = re.sub(r'<!DOCTYPE[^\[>]*(\[.*?\])?\s*>', '', raw, flags=re.S)
        stack = [(ElementTree.fromstring('<CATALOG>' + raw + '</CATALOG>'), fragment.parent)]
        while stack:
            node, base = stack.pop()
            base = base / node.get('{http://www.w3.org/XML/1998/namespace}base', '')
            if node.tag == 'TEST':
                path = (base / node.attrib['URI']).resolve()
                if not path.is_relative_to(CACHE):
                    raise ValueError('XML test path escapes cache')
                yield dict(node.attrib, catalog=key, file=str(path))
            stack.extend((child, base) for child in reversed(node))


def skip(test):
    if test.get('RECOMMENDATION') in ('XML1.1', 'NS1.1') or test.get('VERSION') == '1.1':
        return 'xml-1.1'
    if '5' not in test.get('EDITION', '5').split():
        return 'earlier-edition'
    if test.get('NAMESPACE') == 'no':
        return 'namespace-unaware'
    if test['TYPE'] == 'error':
        return 'optional-error'
    if test['TYPE'] == 'not-wf' and test.get('ENTITIES', 'none') != 'none':
        return 'not-wf-in-external-entity'
    return None


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--offline', action='store_true')
    parser.add_argument('--backend', choices=['direct', 'llvm'], default='direct')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    suite = fetch(args.offline)
    runner = CACHE / ('xml-conformance-' + args.backend)
    subprocess.run([os.environ.get('SILK', 'silk'), '--root', '.', '--backend=' + args.backend,
                    '-O3', '-o', runner, 'svg/xml_conformance/main.silk'], cwd=ROOT, check=True)
    selected, skipped = [], Counter()
    for test in cases(suite):
        reason = skip(test)
        if reason:
            skipped[reason] += 1
        else:
            test['expected'] = 'ERR' if test['TYPE'] == 'not-wf' else 'OK'
            selected.append(test)
    batch = 50 if os.name == 'nt' else 200
    failed = 0
    for start in range(0, len(selected), batch):
        chunk = selected[start:start+batch]
        results = subprocess.check_output([runner, *(test['file'] for test in chunk)],
                                          text=True, timeout=600).split()
        if len(results) != len(chunk):
            raise RuntimeError('Missing test verdicts')
        for test, outcome in zip(chunk, results):
            test['outcome'] = outcome
            if outcome != test['expected']:
                failed += 1
                print('FAIL', test['ID'], test['TYPE'], os.path.relpath(test['file'], suite))
    if args.report:
        args.report.write_text(json.dumps(dict(cases=selected, skipped=skipped), indent=1) + '\n')
    print(f'{len(selected)-failed}/{len(selected)} selected cases passed. Skipped {dict(skipped)}')
    return int(failed != 0)


if __name__ == '__main__':
    raise SystemExit(main())
