"""Index the original Silk test declarations from the CSV on stdin produced by silk task inventory.

Silk test files and function names are navigation aids. Neither identifies
which the original Silk assertions are implemented or which checks have passed.
"""
import argparse
from collections import defaultdict
import csv
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
ORIGINAL = re.compile(rb'^\s*test\s+effect\s+fn\s+([A-Za-z_]\w*)\s*\(')
SILK = re.compile(rb'^\s*(?:(?:pub|unsafe|test|inline|async)\s+)*fn\s+([A-Za-z_]\w*)\b')
FIELDS = ('original_file', 'line', 'package', 'source_manifest', 'name', 'silk_directories',
          'same_name_locations', 'suffix_locations', 'same_file_stem', 'test_files')


def heads(lines, pattern):
    """Yield physical line numbers, retaining duplicate names.

    >>> list(heads([b'// test effect fn skipped()', b'  test effect fn run()',
    ...             b'let s = "test effect fn skipped()"', b'test effect fn run()'], SILK))
    [(2, 'run'), (4, 'run')]
    """
    for number, line in enumerate(lines, 1):
        match = pattern.match(line)
        if match:
            yield number, match[1].decode('ascii')


def relative(root, name):
    path = Path(name)
    if not name or path.is_absolute() or '..' in path.parts or not (root / path).resolve().is_relative_to(root):
        raise ValueError(f'invalid path in inventory: {name!r}')
    return root / path


def suites(directories):
    """Only named Silk test sources in mapped directories, including test packages."""
    paths = set()
    for directory in directories:
        for file in relative(ROOT, directory).rglob('*.silk'):
            name = file.relative_to(ROOT)
            if file.is_symlink() or any(p.startswith('.') or p == 'build' for p in name.parts):
                continue
            if file.stem in ('tests', 'test') or file.stem.endswith(('_tests', '_test')) or 'tests' in name.parts:
                paths.add(name.as_posix())
    return sorted(paths)


def index(directories):
    files = suites(directories)
    functions = defaultdict(list)
    stems = defaultdict(list)
    for file in files:
        key = Path(file).stem.removesuffix('_tests')
        if key not in ('tests', 'test', 'main'):
            stems[key].append(file)
        with (ROOT / file).open('rb') as stream:
            for line, name in heads(stream, SILK):
                functions[name].append(f'{file}:{line}')
    return ' '.join(files), functions, stems


def check_map():
    """Reviewed suites for the pinned source revision. Reject stale paths."""
    result = {}
    with Path(__file__).with_name("checks.csv").open(newline="") as stream:
        for row in csv.DictReader(stream):
            source = row["original_file"]
            targets = row["silk_checks"].split()
            if source in result or not targets or int(row["count"]) < 1:
                raise ValueError(f"invalid check mapping for {source}")
            for target in targets:
                if not relative(ROOT, target).is_file():
                    raise ValueError(f"missing check for {source}: {target}")
            result[source] = (int(row["count"]), " ".join(targets))
    individual = {}
    with Path(__file__).with_name("case_checks.csv").open(newline="") as stream:
        for row in csv.DictReader(stream):
            source, name = row["original_file"], row["name"]
            targets = row["silk_checks"].split()
            if source in result or (source, name) in individual or not name or not targets:
                raise ValueError(f"invalid individual mapping for {source} {name}")
            for target in targets:
                if not relative(ROOT, target).is_file():
                    raise ValueError(f"missing check for {source} {name}: {target}")
            individual[source, name] = " ".join(targets)
    return result, individual


def cases(modules, inventory):
    checks, individual = check_map()
    indexes = {}
    seen = set()
    for row in inventory:
        file = row['original_file']
        if file in seen:
            raise ValueError(f'duplicate source file: {file}')
        seen.add(file)
        with relative(modules, file).open('rb') as stream:
            tests = list(heads(stream, ORIGINAL))
            count, targets = checks.get(file, (len(tests), ""))
            if count != len(tests):
                raise ValueError(f"review checks.csv for {file}, expected {count} tests, got {len(tests)}")
            names = set()
            for line, name in tests:
                if (file, name) in individual and name in names:
                    raise ValueError(f"ambiguous individual check for {file} {name}")
                names.add(name)
                dirs = row['silk_directories']
                if dirs not in indexes:
                    indexes[dirs] = index(dirs.split())
                files, functions, stems = indexes[dirs]
                nearby = stems.get(Path(file).stem.removesuffix('_tests'), ())
                stem = re.sub(r'(?:Test|_test)$', '', name)
                suffix = functions.get(stem, ()) if stem != name else ()
                yield (file, line, row['package'], row['source_manifest'], name, dirs,
                       ' '.join(functions.get(name, ())), ' '.join(suffix), ' '.join(nearby), files,
                       individual.get((file, name), targets))
            missing = [name for src, name in individual if src == file and name not in names]
            if missing:
                raise ValueError(f"review case_checks.csv for {file}, missing {missing}")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('modules', type=Path, help='Silk modules checkout')
    args = parser.parse_args()
    inventory = csv.DictReader(sys.stdin)
    required = {'original_file', 'source_manifest', 'package', 'silk_directories'}
    if not required.issubset(inventory.fieldnames or ()):
        parser.error('expected the output of silk task inventory on stdin')
    out = csv.writer(sys.stdout, lineterminator='\n')
    out.writerow((*FIELDS, "reviewed_checks"))
    try:
        out.writerows(cases(args.modules.resolve(), inventory))
    except (OSError, ValueError, csv.Error) as error:
        parser.error(str(error))


if __name__ == '__main__':
    main()
