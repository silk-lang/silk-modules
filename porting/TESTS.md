# Original Silk test inventory

At [modules f87d615](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7), **4,094** `test effect fn` declarations occur in **565** the original Silk files under **72** manifests. The dashboard counts the 46,061 public declaration lines separately.

## Reviewed suites

[The check map](checks.csv) records file-level correspondences separately from function-name guesses. Its 492 rows cover 3,488 upstream tests across [editor identity, culling and tiled images](../graphics/scene_tests.silk), [CRDT graph and storage](../crdt/tests.silk), [font types](../fonts/types/), [font integer sets](../fonts/int_set/), [CSS selectors](../css/), [CSS properties](../css_properties/), [font character maps](../fonts/cmap_tests.silk), [texture atlas](../graphics/atlas_tests.silk), [retained scenes](../graphics/scene_tests.silk), [feature queries](../css/supports_tests.silk), [CSS colors](../css/color_tests.silk), [web fonts](../webfonts/), [navigation](../loom/navigation_tests.silk), [SVG XML and conditional processing](../svg/xml_compatibility/), [VARC](../fonts/varc_tests.silk), [glyph selection](../fonts/glyph_source_tests.silk), [GPU storage](../gfx/example/src/storage_checks.silk), [SVG geometry, paint, strokes and projective paths](../graphics/), [SQLite](../sqlite/pinned/), [graphics codecs](../codec/UPSTREAM.md), [math and animation tracks](../gfx/example/src/tracks.silk), [offline motion export](../gfx/example/src/export_checks.silk), [editing](../silkui/browser/editing_tests.silk), [window input](../window/tests.silk), [roots](../silkui/roots_tests.silk), [touch](../silkui/touch_tests.silk) and [transport](../silkui/transport_tests.silk). The [window adapter](../silkui/adapter_tests.silk) uses positive wheel deltas for downward movement. The original Silk uses negative deltas. The transport checks cover observable behavior. The growable Silk queue uses a mutex. The JavaScript parser checks compare observable behavior. Internal allocation, stack budgeting and tagged template storage differ. The generator checks each Silk path and the number of named tests in each listed original Silk source it visits. If the upstream pin changes, review the assertions even if the count stays the same.

[Individual checks](case_checks.csv) link specific upstream tests to their Silk checks. The generator rejects missing or ambiguous names, duplicate entries and overlap with whole-file mappings. The current 606 individual mappings cover the remaining 73 source files. The count includes 45 VARC declarations in both generated_varc.silk and tables/varc_tests.silk. Those two source files contain identical test bodies and share a single Silk suite. Together with the 3,488 tests in full-file mappings this gives 4,094 reviewed correspondences.

In the **the original Silk tests** view, **Reviewed suite mapping** lists all 4,094 cases.
**No reviewed mapping** has no entries for this revision. A mapping identifies
where to check a behavior. It does not establish that every assertion ran on
each platform or that performance matches the original Silk. See the [verification results](VERIFICATION.md)
for the separate execution evidence. Older CSVs without the optional
`reviewed_checks` column still load.

## Build and explore

Run from the Silk modules checkout with Python 3.9 or newer. Reuse the two source CSVs if they already describe the same checkout and directory mappings.

```sh
mkdir -p build
silk task inventory ../modules >build/final-inventory.csv
python3 porting/declarations.py ../modules <build/final-inventory.csv >build/silk-declarations.csv
python3 porting/test_cases.py ../modules <build/final-inventory.csv >build/silk-tests.csv
python3 porting/dashboard.py build/final-inventory.csv build/silk-declarations.csv \
  build/port-tests.html --tests build/silk-tests.csv
```

Open the generated HTML and choose **the original Silk tests**. Search by test name, package, path or `path:line`. Expand a package to browse the Silk test files in its mapped directories. Expand an original Silk file to follow the original source links. Omit `--tests` for the original declaration view alone.

Each CSV row identifies a test by its source file and physical line. Duplicate names are retained. The scanner recognizes a declaration head at the start of a line, with optional indentation. It skips inline generator strings. Split declarations, block comments and conditional compilation would require a parser to interpret reliably.

| CSV column | How to use it |
|---|---|
| `test_files` | Browse the mapped Silk suites. The scan includes `tests.silk`, `test.silk`, files ending in `_tests.silk` or `_test.silk`, and Silk files inside `tests/`. It skips hidden paths and build output. |
| `same_file_stem` | Start with a similarly named suite. The comparison removes a trailing `_tests` and ignores generic `test`, `tests` and `main` stems. |
| `same_name_locations` | Inspect functions or helpers with the exact original Silk test name. |
| `suffix_locations` | Inspect functions whose names equal the original Silk name after removing a trailing `Test` or `_test`. |

A Silk test file can cover many the original Silk cases in one function. A helper with the same name may exercise unrelated code. Script tests, runtime fixtures and external checks can also exist without a named Silk suite. Compare the inputs, assertions and results on both Silk backends before recording parity.

## Reproduce the checks

The following check compares every indexed path, line and name against the pinned inventory in source order. It also checks for duplicate locations and verifies a known suffix lookup.

```sh
python3 -m doctest porting/test_cases.py
python3 - <<'PY'
import csv
from pathlib import Path

def rows(name):
    with (Path('build') / name).open(encoding='utf-8', newline='') as f:
        return list(csv.DictReader(f))

expected = []
for source in rows('final-inventory.csv'):
    path = source['original_file']
    with (Path('../modules') / path).open(encoding='utf-8') as f:
        for line, text in enumerate(f, 1):
            if text.lstrip().startswith('test effect fn '):
                name = text.split('test effect fn ')[1].split('(')[0].strip()
                expected.append((path, line, name))

cases = rows('silk-tests.csv')
assert [(r['original_file'], int(r['line']), r['name']) for r in cases] == expected
assert len(cases) == len({(p, n) for p, n, _ in expected}) == 4094
assert len({p for p, _, _ in expected}) == 565
assert len({r['source_manifest'] for r in cases}) == 72
assert len(rows('silk-declarations.csv')) == 46061
assert any(r['name'] == 'randomEditsTest' and 'crdt_btree/tests.silk:' in r['suffix_locations']
           for r in cases)
PY
```

For the browser check, install Playwright and use system Chromium or set `CHROMIUM` to its executable path. This reads the report locally, exercises both views and checks the expanded table at phone and desktop widths.

```sh
node <<'JS'
const {chromium} = require('playwright')
const {readFileSync} = require('node:fs')
const assert = require('node:assert/strict')
;(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM || '/usr/bin/chromium'})
  try {
    const page = await browser.newPage()
    await page.setContent(readFileSync('build/port-tests.html','utf8'))
    assert.match(await page.textContent('#count'), /46,061 declarations/)
    await page.click('#review')
    assert.match(await page.textContent('#count'), /0 tests/)
    await page.selectOption('#area', 'lib/fonts')
    assert.match(await page.textContent('#count'), /0 tests/)
    assert(await page.isVisible('#work'))
    await page.click('#reset')
    assert.match(await page.textContent('#count'), /292 manifests/)
    await page.click('#tests')
    assert.match(await page.textContent('#count'), /4,094 tests/)
    await page.selectOption('#locations', 'suffix')
    await page.fill('#search', 'RANDOMEDITSTEST')
    await page.click('#out > details > summary')
    await page.click('article details:not(.suites) summary')
    assert.match(await page.getAttribute('td a','href'), /tree_tests\.silk#L244$/)
    assert.match(await page.textContent('table'), /crdt_btree\/tests\.silk:/)
    for (const width of [320, 1440]) {
      await page.setViewportSize({width, height:760})
      assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    }
    await page.fill('#search', '')
    await page.click('#declarations')
    assert.match(await page.textContent('#count'), /46,061 declarations/)
  } finally {
    await browser.close()
  }
})()
JS
```
