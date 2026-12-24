#!/usr/bin/env python3
"""Compare Silk directory, core, layout, variation, AAT, CFF, model, phase 2 and full dumps with the corresponding original Silk fields.

The default mode checks frozen hashes of outputs projected by the original Silk oracle.
With --reference or --build-reference, also compare every emitted byte directly.
Formats 1 through 8 use selected observations. Format 9 compares the complete
output of the unmodified original Silk driver. Vertical metrics have a separate scope.
"""
import argparse
import hashlib
import itertools
import os
from pathlib import Path
import re
import shutil
from struct import pack
import subprocess
import tempfile

import wide_axes

ROOT = Path(__file__).resolve().parents[2]
HERE = Path(__file__).resolve().parent
GOLDEN = HERE / 'expected.sha256'
DIRECTORY = re.compile(rb'^(?:file\.|ttc\.|font\[\d+\]\.(?:sfntVersion=|numTables=|searchRange=|entrySelector=|rangeShift=|error=|tableRecords[.\[]))')
METRICS = re.compile(rb'^font\[\d+\]\.(?:head|maxp|MAXP|hhea|HHEA|hmtx|HMTX|name|OS/2|post|vhea|VHEA|vmtx|VMTX)\.(?!node=)')


def sfnt(entries=(), version=65536):
    offset = 12 + len(entries) * 16
    directory = bytearray(pack('>IHHHH', version, len(entries), 0, 0, 0))
    data = bytearray()
    for tag, payload in entries:
        if isinstance(payload, bytes):
            start, size = offset + len(data), len(payload)
            data.extend(payload)
        else:
            start, size = payload
        directory.extend(pack('>4sIII', tag, 0x9abcdef0, start, size))
    return bytes(directory + data)


def containers():
    yield 'empty', b''
    yield 'short', bytes(11)
    yield 'invalid', bytes(12)
    yield 'truetype', sfnt()
    yield 'true', sfnt(version=0x74727565)
    yield 'otto', sfnt(version=0x4f54544f)
    yield 'truncated', sfnt([(b'head', b'')])[:20]
    yield 'offsets', sfnt([(b'\xff\0 ?',(0,1)),(b'abcd',(0xffffffff,0)),(b'efgh',(1,0xffffffff)),(b'DONE', b'')])
    yield 'duplicate-null', sfnt([(b'head',(0,3)),(b'head',bytes(54))])
    yield 'duplicate-first', sfnt([(b'head',bytes(54)),(b'head',(0,1))])
    yield 'unsorted', sfnt([(tag, b'a') for tag in [b'post',b'GPOS',b'GDEF',b'CFF2']])
    yield 'ttc-empty', b'ttcf'+bytes(8)
    yield 'ttc-count', b'ttcf'+pack('>II',65536,0xffffffff)
    yield 'ttc-offset', b'ttcf'+pack('>IIIII',65536,3,0,0xffffffff,24)+sfnt()
    yield 'ttc-two', b'ttcf'+pack('>IIII',65536,2,20,32)+sfnt()+sfnt()
    yield 'ttc-short-dsig', b'ttcf'+pack('>III',2<<16,0,0x44534947)
    yield 'ttc-missing-extended', b'ttcf'+pack('>II',0x20001,0)
    for major, legacy in itertools.product((1,2), (0,1)):
        first = 24 + legacy*4 + (12 if major == 2 else 0)
        prefix = b'ttcf' + pack('>HHI',major,1,legacy)
        if legacy:
            prefix += pack('>I',first)
        if major == 2:
            prefix += pack('>III',0x44534947,8,first+24)
        yield f'ttc-{major}.1-{legacy}', prefix + pack('>III',2,first+12,first) + sfnt() + sfnt(version=0x4f54544f)


def tables():
    for version in (0,1,2,4,5):
        number = pack('>I',version<<16)
        fields = number + b'\xff\xfe'*48
        entries = [(b'head',fields[:54]), (b'maxp',number+b'\0\x03'+fields[6:32]),
                   (b'MAXP',number+b'\0\0\x03'+fields[6:32]), (b'OS/2',fields)]
        if version == 1:
            entries.append((b'post',number + bytes(28)))
        yield f'fields-v{version}', sfnt(entries)
    yield 'optional-fields', sfnt([(b'maxp',pack('>IHH',65536,3,1)),(b'OS/2',pack('>H',5)+bytes(85))])
    yield 'short-fields', sfnt([(b'head',bytes(53)), (b'maxp',bytes(5)), (b'MAXP',bytes(6)),
                                (b'hhea',bytes(35)), (b'VHEA',bytes(37)), (b'OS/2',bytes(77))])
    raw = bytes.fromhex('03200064000000640000')
    for count, data in [(0,raw), (1,raw), (2,bytes.fromhex('01f400320258003c')), (4,raw)]:
        entries = []
        for header, body in [(b'hhea',b'hmtx'), (b'vhea',b'vmtx'), (b'HHEA',b'HMTX'), (b'VHEA',b'VMTX')]:
            entries += [(header,pack('>I',65536)+b'\xff\xfe'*15+pack('>I' if header.isupper() else '>H',count)), (body,data)]
        yield f'metrics-{count}', sfnt(entries)
    yield 'missing-headers', sfnt([(tag,raw) for tag in [b'hmtx',b'vmtx',b'HMTX',b'VMTX']])
    yield 'large-counts', sfnt([(b'HHEA',bytes(34)+bytes.fromhex('ffffffff')), (b'HMTX',raw)])
    # From font-parse's post_tests, including missing/custom names and
    # non-monotonic IDs that exercise both the direct and cached lookup.
    post = pack('>I',131072) + bytes(4) + pack('>hh',-75,50) + bytes(20)
    yield 'post-mixed', sfnt([(b'post',post + pack('>11H',10,0,0,3,4,6,7,8,258,259,260)
                               + bytes.fromhex('0568656c6c6f02686904686f6c61'))])
    yield 'post-short', sfnt([(b'post',post)])
    yield 'post-empty', sfnt([(b'post',post + bytes(2))])
    yield 'post-truncated', sfnt([(b'post',post + pack('>HH',5,1))])
    yield 'post-unreadable', sfnt([(b'post',post + pack('>6H',5,258,259,260,261,262)
                                    + bytes.fromhex('010001ff0001610561'))])
    yield 'post-missing-strings', sfnt([(b'post',post + pack('>4H',3,259,0,65535))])
    yield 'post-v25', sfnt([(b'post',pack('>IHH',0x25000,0,0) + bytes(24) + pack('>HH',1,4))])
    ids = [(i*97)%257+258 for i in range(512)]
    names = b''.join(bytes([1,65+i%26]) for i in range(257))
    yield 'post-shuffled', sfnt([(b'post',post + pack('>513H',512,*ids) + names)])
    # NameRecord, UTF-16BE recovery, Macintosh Roman and language tags.
    strings = bytes.fromhex('d83dde42d8000041dc00d800ff') + bytes(range(256)) + 'en-GB'.encode('utf-16be')
    records = [(3,10,1033,1,13,0),(1,0,0,2,256,13),(3,2,0xffff,3,7,0),(0,3,0,4,400,0)]
    header = pack('>HHH',1,len(records),6+12*len(records)+10)
    names = header+b''.join(pack('>6H',*record) for record in records)
    names += pack('>5H',2,10,269,10,278)+strings
    yield 'names-v1', sfnt([(b'name',names)])
    yield 'names-v1-zero', sfnt([(b'name',pack('>4H',1,0,8,0))])
    yield 'names-v1-short', sfnt([(b'name',names[:18])])
    yield 'names-v1-tags', sfnt([(b'name',names[:60])])
    yield 'names-invalid-offset', sfnt([(b'name',pack('>HHH',0,1,65535)+pack('>6H',3,1,1033,1,10,0))])
    for path in sorted((ROOT/'fonts/fixtures').iterdir()):
        if path.suffix in ('.otf','.ttf'):
            yield path.name, path.read_bytes()



def cmaps():
    """Format-specific edge cases adapted from font-parse's cmap_tests.silk."""
    def one(name, payload, platform=3, encoding=10, offset=12):
        data = pack('>HHHHI',0,1,platform,encoding,offset) + payload
        return 'cmap-'+name, sfnt([(b'cmap',data)])

    yield one('null',b'',offset=0)
    yield one('unknown',pack('>H',1),999)
    yield one('outside',b'',offset=0xffffffff)
    yield one('short',pack('>HH',12,0))
    yield 'cmap-records-short', sfnt([(b'cmap',pack('>HH',0,1))])
    yield one('0',pack('>HHH',0,262,2)+bytes(range(256)),1,0)
    yield one('2',pack('>HHH',2,518,4)+bytes(range(256))*2)
    yield one('4',pack('>20H',4,40,1,4,4,1,0,68,65535,0,65,65535,65535,1,4,0,1,0,3,4))
    yield one('4-short',pack('>8H',4,16,1,12,4,1,0,68))
    yield one('4-overlap',pack('>16H',4,32,1,4,4,1,0,67,69,0,65,66,2,4,0,0))
    yield one('4-underflow',pack('>12H',4,24,1,2,2,0,0,65,0,65,1,1))
    yield one('6',pack('>8H',6,16,42,65,3,21,0,65535))
    yield one('6-truncated',pack('>6H',6,10,5,65,2,1))
    yield one('8',pack('>HHII',8,3,8220,7)+bytes(range(256))*32+pack('>4I',1,32,36,1))
    yield one('10',pack('>HHIIIIHHH',10,3,26,2,65536,3,9,10,11))
    yield one('10-wrap',pack('>HHIIIIHHH',10,0,26,1,0xffffffff,3,9,10,11))
    for f in (12,13):
        yield one(str(f), pack('>HHIII',f,3,64,5,4)+pack('>12I',65,67,0,67,72,80,65536,65540,65534,1114111,0xffffffff,3))
        yield one(f'{f}-truncated',pack('>HHIII',f,0,16,1,0xffffffff))
    for f in (14,15):
        a = pack('>HII',f,50,2)+bytes.fromhex('00fe0f')+pack('>II',32,40)+bytes.fromhex('00fe1000000000ffffffff')
        a += pack('>I',1)+bytes.fromhex('00004101')+pack('>I',1)+bytes.fromhex('000043')+(7 if f==14 else 100001).to_bytes(f-12,'big')
        yield one(str(f),a,0,5)
        yield one(f'{f}-duplicates',pack('>HII',f,40,2)+2*(bytes.fromhex('00fe0f')+pack('>II',32,0))+pack('>I',1)+bytes.fromhex('00004102'),0,5)
    shared = pack('>HH',0,4)
    for platform, encoding in [(1,0),(3,1),(3,0),(3,10)]:
        shared += pack('>HHI',platform,encoding,36)
    shared += pack('>8H',6,16,42,65,3,21,0,65535)
    yield 'cmap-dmap-shared', sfnt([(b'cmap',shared),(b'DMAP',shared)])


CORE = re.compile(rb'^font\[\d+\]\.(?:head|maxp|MAXP|cmap|DMAP|hhea|HHEA|hmtx|HMTX|name|OS/2|post)\.')


LAYOUT = re.compile(rb'^font\[\d+\]\.(?:GDEF|GSUB|GPOS)\.')


VARIATIONS = re.compile(
    rb'^font\[\d+\]\.(?:fvar|avar|HVAR|VVAR|MVAR|gvar|GVAR|glyf|vhea|VHEA|vmtx|VMTX|VORG|'
    rb'glyfLoca|GLYFLOCA|gvarGlyphs|GVARGlyphs|HVARMetrics|VVARMetrics|MVARMetrics)[.\[]')
AAT = re.compile(
    rb'^font\[\d+\]\.(?:morx|mort|kerx|trak|ankr|feat|ltag|morxKinds|mortKinds|kerxKinds|'
    rb'kernKinds|trakValues|ankrPoints|featSettings|ltagStrings)[.\[]')
CFF = re.compile(rb'^font\[\d+\]\.CFF2?\.')
MODEL = re.compile(rb'^font\[\d+\]\.model\.')
NODE = re.compile(rb'\.(node|ref)=(\d+)\n$')


class GraphDump:
    """Relocate graph IDs around tables added between VORG and glyfLoca after each version."""
    def __init__(self, version, scope):
        scope = 'model-apis' if version == 7 else scope+'-tables'
        self.data = bytearray(f'font-dump.version={version}\ndump.scope={scope}\n'.encode())
        self.nodes = {}

    def add(self, line):
        if b'.sfntVersion=' in line:
            self.nodes.clear()
        match = NODE.search(line)
        if match:
            kind, old = match.groups()
            if kind == b'node':
                if old in self.nodes:
                    raise ValueError(f'duplicate node in reference: {line!r}')
                self.nodes[old] = str(len(self.nodes)+1).encode()
            if old not in self.nodes:
                raise ValueError(f'unknown node in reference: {line!r}')
            line = line[:match.start(2)] + self.nodes[old] + b'\n'
        self.data.extend(line)


class Core:
    """Expand v9 shared views to the independent records of format 2.

    Graph nodes inside cmap subtables carry generated fields only. Their
    handwritten mapping observations follow the node or ref separately.
    """
    def __init__(self):
        self.data = bytearray(b'font-dump.version=2\ndump.scope=core-tables\n')
        self.active = []
        self.nodes = {}

    def add(self, line):
        key, value = line.split(b'=', 1)
        if key.endswith(b'.mappingLanguage'):
            self.active.clear()
        while self.active and not key.startswith(self.active[-1][0]):
            self.active.pop()
        if key.endswith(b'.node'):
            node = int(value)
            if b'.encodingRecords[' not in key:
                self.nodes.clear()
                self.active.clear()
                return
            if node in self.nodes:
                raise ValueError(f'reused node {node}')
            self.nodes[node] = []
            self.active.append((key[:-4],node))
        elif key.endswith(b'.ref'):
            for field in self.nodes[int(value)]:
                self.append(key[:-3] + field)
        else:
            self.append(line)

    def append(self, line):
        for prefix, node in self.active:
            self.nodes[node].append(line[len(prefix):])
        self.data.extend(line)


def profiles(reference, path, include_cff=False):
    with tempfile.TemporaryFile() as output:
        subprocess.run([reference,path],stdout=output,check=True,timeout=120)
        output.seek(0)
        if output.readline() != b'font-dump.version=9\n' or output.readline() != b'dump.scope=all\n':
            raise ValueError(f'{path.name}: expected original Silk dump format 9')
        directory = bytearray(b'font-dump.version=1\ndump.scope=directory\n')
        metrics = bytearray(b'font-dump.version=1\ndump.scope=silk-metrics\n')
        core = Core()
        variations = GraphDump(4,'variation')
        aat = GraphDump(6,'cff') if include_cff else GraphDump(5,'aat')
        layout = bytearray(b'font-dump.version=3\ndump.scope=layout-tables\n')
        for line in output:
            if not line.endswith(b'\n') or b'=traversal-limit' in line:
                raise ValueError(f'{path.name}: incomplete original Silk dump')
            if DIRECTORY.match(line):
                variations.add(line)
                aat.add(line)
                layout.extend(line)
                directory.extend(line)
                metrics.extend(line)
                core.add(line)
            else:
                if METRICS.match(line):
                    metrics.extend(line)
                if CORE.match(line):
                    variations.add(line)
                    aat.add(line)
                    layout.extend(line)
                    core.add(line)
                elif LAYOUT.match(line) and b'.intersections[' not in line:
                    variations.add(line)
                    aat.add(line)
                    if b'.evaluated[' not in line:
                        layout.extend(line)
                elif VARIATIONS.match(line):
                    variations.add(line)
                    aat.add(line)
                elif AAT.match(line) or include_cff and CFF.match(line):
                    aat.add(line)
        if b'file.length=' not in directory:
            raise ValueError(f'{path.name}: missing length')
        return directory, metrics, core.data, layout, variations.data, aat.data


def model_profile(reference, path, refresh, phase2=False):
    """Formats 7 and 8 query base outlines. Format 8 retains all table node IDs."""
    dump = GraphDump(8,'phase2') if phase2 else GraphDump(7,'model')
    with tempfile.TemporaryFile() as output:
        subprocess.run([reference,path],stdout=output,check=True,timeout=120)
        output.seek(0)
        if output.readline() != b'font-dump.version=9\n' or output.readline() != b'dump.scope=all\n':
            raise ValueError(f'{path.name}: expected original Silk dump format 9')
        for line in output:
            if not line.endswith(b'\n') or b'=traversal-limit' in line:
                raise ValueError(f'{path.name}: incomplete original Silk dump')
            if MODEL.match(line):
                if b'.sourceOrders[' in line or b'.bitmapSizes[' in line:
                    continue
                if line.endswith(b'.extentsSourceOrder=default\n'):
                    if path.name in ('Sbix.ttf','Cbdt.ttf','ColrV0.ttf','ColrV1.ttf') or phase2 and not path.suffix:
                        if refresh:
                            raise ValueError('use --build-reference to select base outlines')
                        print(f'{path.name}: checking frozen base-outline digest')
                        return None
                    line = line.replace(b'=default\n',b'=base-outlines\n')
                dump.add(line)
            elif phase2 or any(pattern.match(line) for pattern in (DIRECTORY,CORE,LAYOUT,VARIATIONS,AAT,CFF)):
                dump.add(line)
    if b'.model.glyphProbeLimit=' not in dump.data:
        raise ValueError(f'{path.name}: missing model observations')
    return dump.data


def build_reference(src, temp, base_outlines=False):
    for pkg in ('modules/types','modules/parse','font-parse-test-harness'):
        (temp/pkg).mkdir(parents=True)
        shutil.copyfile(src/pkg/'silk.toml', temp/pkg/'silk.toml')
        shutil.copytree(src/pkg/'src',temp/pkg/'src')
    harness = temp/'font-parse-test-harness'
    if base_outlines:
        # The pinned v9 executable has no source order switch. Use the
        # upstream public API in the temporary driver to request v7 metrics.
        extension = harness/'src/extensions_model.silk'
        text = extension.read_text()
        original = 'let metrics = metricView(&view, coords)'
        selected = 'let metrics = GlyphMetrics.withExtentsSourceOrder(metricView(&view, coords), GlyphSourceOrder.baseOutlines())'
        if text.count(original) != 1:
            raise ValueError('expected the pinned original Silk model driver')
        extension.write_text(text.replace(original,selected).replace(
            '"extentsSourceOrder", "default"', '"extentsSourceOrder", "base-outlines"'))
    subprocess.run([os.environ.get('ORIGINAL_SILKC','silkc'),'build','--ignore-silk-version'],cwd=harness,check=True)
    reference, = (harness/'build').glob('*/dev/font-parse-test-harness')
    return reference


def variation_cases():
    """Extended and ordinary probes from font_harness_variation_fixtures.silk."""
    def gvar(extended, full, wide=False):
        width = 4 if full else 2
        shared = 20 + extended + 4*width
        offset = 65537 if wide else 8+extended
        payloads = []
        for delta in (20,40):
            data = pack('>H',1) + offset.to_bytes(2+extended,'big') + pack('>HH',7,8192)
            data = data.ljust(offset,b'\0') + bytes([0,1,delta,0,1,0,delta])
            if not full:
                data += bytes(len(data)%2)
            payloads.append(data)
        body = b''.join(payloads)
        raw = pack('>4HI',1,0,1,1,shared) + (3).to_bytes(2+extended,'big') + pack('>HI',int(full),shared+2)
        for pos in [0,0,len(payloads[0]),len(body)]:
            raw += (pos if full else pos//2).to_bytes(width,'big')
        return raw + pack('>H',16384) + body

    yield 'avar-trailing', sfnt([(b'avar',pack('>8H',1,0,0,1,0,1,0,16384))])
    head = pack('>I',65536)+bytes(46)+pack('>HH',1,0)
    glyphs = pack('>12H',0,1,0,100,100,0,0,2,0,100,100,0)
    for e in [0,1]:
        tag = b'GVAR' if e else b'gvar'
        if e:
            yield 'GVAR-wide',sfnt([(tag,gvar(e,True,True))])
        for full in [0,1]:
            label = f'{tag.decode()}-{full}'
            raw = gvar(e,full)
            for i in range(len(raw)+1):
                yield f'{label}-{i}',sfnt([(tag,raw[:i])])
            for off in [0,1,0xffffffff]:
                yield f'{label}-base-{off}',sfnt([(tag,raw[:16+e]+pack('>I',off)+raw[20+e:])])
            width = 4 if full else 2
            for a,b in [(8,4),(65530,65528),(65530,65530)]:
                ranges = a.to_bytes(width,'big')+b.to_bytes(width,'big')
                yield f'{label}-range-{a}-{b}',sfnt([(tag,raw[:20+e]+ranges+raw[20+e+2*width:])])
        glyf = b'GLYF' if e else b'glyf'
        loca = b'LOCA' if e else b'loca'
        offsets = [pack('>3I',*v) for v in [(0,12,24),(0,24,12),(0xffffffff,)*3,(0,12,99999)]]
        for i,raw in enumerate(offsets+[b'\0']):
            yield f'{glyf.decode()}-{i}',sfnt(sorted([(b'head',head),(glyf,glyphs),(loca,raw)]))
        tag = b'VHEA' if e else b'vhea'
        for n in [0,1,65535,0xffffffff if e else 65534]:
            header = pack('>I',69632)+bytes(30)+n.to_bytes(2+2*e,'big')
            for i in range(len(header)+1):
                yield f'{tag.decode()}-{n}-{i}',sfnt(sorted([
                    (tag, header[:i]),(b'VMTX' if e else b'vmtx',pack('>4h',900,-12,800,20)),
                    (b'MAXP' if e else b'maxp',pack('>I',20480)+(3).to_bytes(2+e,'big'))]))


def collection(faces):
    """Collect the given sfnts as a TTC, relocating each directory's table offsets."""
    header = bytearray(b'ttcf'+pack('>II',65536,len(faces)))
    base = len(header)+4*len(faces)
    data = bytearray()
    for face in faces:
        raw = bytearray(face)
        offset = base+len(data)
        header.extend(pack('>I',offset))
        count = int.from_bytes(raw[4:6],'big')
        for i in range(count):
            at = 20+16*i
            old = int.from_bytes(raw[at:at+4],'big')
            if old:
                raw[at:at+4] = pack('>I',offset+old)
        data.extend(raw)
    return header+data


def fixture_dir(args, temp, kind):
    if args.fixture_dir is not None:
        return args.fixture_dir
    dest = temp/kind
    subprocess.run([args.silk, 'task', 'generate-' + kind, dest], cwd=ROOT/'fonts/maintenance', check=True)
    return dest


def layout_collections(args, temp):
    """Batch single-table fixtures as TTC faces to amortize subprocess startup.

    The graph cache must start fresh for each face. Relocate only the one
    table record in each directory. Its original table bytes stay intact.
    """
    dest = fixture_dir(args, temp, 'layout')
    paths = sorted(dest.glob('*.ttf'))
    if len(paths) != 2650:
        raise ValueError(f'expected 2650 layout probes, received {len(paths)}')
    for start in range(0, len(paths), 128):
        batch = paths[start:start+128]
        faces = []
        for path in batch:
            raw = bytearray(path.read_bytes())
            if (len(raw) < 28 or raw[:6] != pack('>IH',65536,1)
                    or raw[20:28] != pack('>II',28,len(raw)-28)):
                raise ValueError(f'invalid layout probe {path.name}')
            faces.append(raw)
        yield f'layout-{start:04d}.ttc', collection(faces)


def aat_collections(args, temp):
    dest = fixture_dir(args, temp, 'aat')
    paths = sorted(dest.glob('*.ttc'))
    count = 0
    for path in paths:
        data = path.read_bytes()
        count += int.from_bytes(data[8:12],'big')
        yield f'aat-{path.name}', data
    if len(paths) != 68 or count != 8551:
        raise ValueError(f'expected 8551 AAT probes from 68 seeds, received {count} from {len(paths)}')


def variation_collections():
    cases = list(variation_cases())
    if len(cases) != 608:
        raise ValueError(f'expected 608 variation probes, received {len(cases)}')
    for start in range(0, len(cases), 128):
        faces = [raw for _, raw in cases[start:start+128]]
        yield f'variation-{start:04d}.ttc', collection(faces)


def source_variations(source):
    """Exercise the pinned generated table fixtures without vendoring full fonts."""
    path = source/'modules/parse/src/generated_variation_fixtures.silk'
    tables = {name: bytes.fromhex(raw.replace('\\x',''))
              for name,raw in re.findall(r'fn (\w+)\(\) -> &\'static \[u8\] \{\s+return b"((?:\\x[\da-fA-F]{2})*)"',path.read_text())}
    cases = []
    for prefix in ('vazirmatn','checker','amstelvar','truncated','noto'):
        for key in ('Fvar','Avar','Hvar','Vvar','Mvar','Gvar','Glyf','Loca'):
            if prefix+key not in tables:
                continue
            data = tables[prefix+key]
            tag = (key.upper() if key in ('Hvar','Vvar','Mvar') else key.lower()).encode()
            face = {b'maxp':tables[prefix+'Maxp'],b'head':pack('>I',65536)+bytes(50)}
            if key in ('Glyf','Loca'):
                face[b'glyf'] = tables[prefix+'Glyf']
                face[b'loca'] = tables[prefix+'Loca']
            # Test every short prefix. Sample longer tables across their
            # full length and at both sides of the last byte.
            n = len(data)
            cuts = range(n+1) if n <= 512 else sorted(set(range(161)) | set(range(0,n,n//32)) | {n-1,n})
            for cut in cuts:
                face[tag] = data[:cut]
                cases.append(sfnt(sorted(face.items())))
    if len(cases) != 3654:
        raise ValueError(f'expected 3654 pinned variation prefixes, received {len(cases)}')
    for start in range(0, len(cases), 96):
        yield f'source-{start:04d}.ttc', collection(cases[start:start+96])


def phase2_fixtures(source):
    """Use the original complete fonts and the standalone BASE, MATH and meta tables."""
    path = source/'modules/parse/src/generated_misc_table_fixtures.silk'
    fonts = dict(re.findall(r'pub fn (\w+)\(\).*?return b"([^"]+)"',path.read_text(),re.S))
    raw = {'baseTable':b'BASE','mathTable':b'MATH','simpleMeta':b'meta'}
    for name in ('varcCjkFont','varcConditionalsFont','varcStaticFont','varcDeltaPrecisionFont',
                 'cvarFont','gradientFont','embeddedBitmaps','cbdtFont','colrFont','variableColrFont',
                 'unclippedColrFont','simpleMeta','baseTable','mathTable','colrV0Font','colrValidCubicFont'):
        data = bytes.fromhex(fonts[name].replace('\\x',''))
        yield name, sfnt([(raw[name],data)]) if name in raw else data


def model_fixtures(source):
    """Read the standard small OpenType cases from the original model suite."""
    path = source/'modules/parse/src/generated_model_fixtures.silk'
    fonts = dict(re.findall(r'pub fn (\w+)\(\).*?return b"([^"]+)"',path.read_text(),re.S))
    for name in ('hvarNames','notoSansJp','ahem','negativeVarAdvances','verticalCff2',
                 'namesOnly','materialSymbols','mplusVertical','glyfComponents','amstelvar',
                 'cmap12Font','cmap14Font','cmapSymbolFont','cmap6Font','vazirmatn','vorgFont','tinos'):
        yield name, bytes.fromhex(fonts[name].replace('\\x',''))


def cff_fixtures(args, temp):
    dest = fixture_dir(args, temp, 'cff')
    paths = sorted(dest.glob('*.otf'))
    if len(paths) != 78:
        raise ValueError(f'expected the 78 CFF fixtures, received {len(paths)}')
    for path in itertools.chain(sorted((ROOT/'fonts/fixtures').glob('*.otf')), paths):
        yield path.name, path.read_bytes()


def probe_dumps(temp, tools, reference, manifest, groups, flag, profile, refresh=False):
    lines = 0
    for name, data in groups:
        path = temp/name
        path.write_bytes(data)
        expected = None
        if reference:
            if flag == '--all':
                expected = subprocess.run([reference,path],stdout=subprocess.PIPE,check=True,timeout=120).stdout
                if not expected.startswith(b'font-dump.version=9\ndump.scope=all\n') or b'=traversal-limit' in expected:
                    raise ValueError(f'{name}: expected a complete format 9 dump')
            elif flag in ('--model','--phase2'):
                expected = model_profile(reference,path,refresh,flag=='--phase2')
            else:
                expected = profiles(reference,path,flag=='--cff')[5 if flag=='--cff' else profile]
        for exe in tools:
            actual = subprocess.run([exe,flag,path],stdout=subprocess.PIPE,check=True,timeout=30).stdout
            if expected is None:
                expected = actual
            if expected != actual:
                for i,(a,b) in enumerate(itertools.zip_longest(expected.splitlines(),actual.splitlines()),1):
                    if a != b:
                        raise ValueError(f'{name} {exe.name} line {i}\nexpected {a!r}\nreceived {b!r}')
                raise ValueError(f'{name}: newline mismatch')
        lines += expected.count(b'\n')
        manifest.append(f'{hashlib.sha256(expected).hexdigest()}  {name}.{flag[2:]}\n')
    return lines


def compare(args, temp):
    reference = args.reference
    complete = not (args.cff_only or args.model_only or args.phase2_only)
    if args.build_reference:
        reference = build_reference(args.build_reference, temp, not args.cff_only and not args.all_only)
    full_reference = reference
    if args.build_reference and complete and not args.all_only:
        # The full v9 oracle uses the upstream driver without any edits.
        full_reference = build_reference(args.build_reference, temp/'all')
    tools = []
    backends = ('direct','llvm') if args.backend == 'both' else (args.backend,)
    for backend in backends:
        exe = temp/backend
        subprocess.run([args.silk,'--root','.',f'--backend={backend}','-O3','-o',exe,'fonts/parse_harness/main.silk'],cwd=ROOT,check=True)
        for arg, expected in [([],2),(['--tables'],2),(['--metrics'],2),(['--layout'],2),(['--variations'],2),(['--aat'],2),(['--cff'],2),(['--model'],2),(['--phase2'],2),(['--all'],2),(['--version'],0),(['--help'],0),([temp/'missing'],2)]:
            if subprocess.run([exe,*arg],capture_output=True,timeout=5).returncode != expected:
                raise ValueError(f'{backend}: unexpected CLI status for {arg}')
        if Path('/dev/full').exists():
            with open('/dev/full','wb') as full:
                for arg in (__file__, '--help', '--version'):
                    if subprocess.run([exe,arg],stdout=full,stderr=subprocess.PIPE,timeout=5).returncode != 2:
                        raise ValueError(f'{backend}: write failure was not reported for {arg}')
        tools.append(exe)
    def verify_suite(label, flag, groups, frozen):
        manifest = []
        oracle = full_reference if flag == '--all' else reference
        lines = probe_dumps(temp,tools,oracle,manifest,groups,flag,None,args.refresh)
        path = HERE/frozen
        if args.refresh:
            path.write_text(''.join(manifest))
        elif ''.join(manifest) != path.read_text():
            raise ValueError(f'{label} fixture hashes changed')
        print(f'{len(manifest)} {label} fixtures, {lines} lines per backend, {", ".join(backends)} passed')

    def bundled():
        for path in sorted((ROOT/'fonts/fixtures').glob('*.[ot]tf')):
            yield path.name, path.read_bytes()

    if complete:
        verify_suite('complete','--all',bundled(),'all.sha256')
        if args.all_source:
            cases = itertools.chain(phase2_fixtures(args.all_source),model_fixtures(args.all_source))
            verify_suite('complete source','--all',cases,'all-source.sha256')
        for name, data in wide_axes.fonts():
            if (ROOT/'fonts/fixtures/axes'/name).read_bytes() != data:
                raise ValueError(f'fonts/fixtures/axes/{name} differs from wide_axes.py')
        verify_suite('wide axis','--all',wide_axes.fonts(),'wide.sha256')
        if args.all_only:
            return
    if not args.cff_only and not args.model_only:
        verify_suite('phase 2','--phase2',bundled(),'phase2.sha256')
        if args.phase2_source:
            verify_suite('phase 2 source','--phase2',phase2_fixtures(args.phase2_source),'phase2-source.sha256')
        if args.phase2_only:
            return
    if not args.cff_only:
        verify_suite('model','--model',bundled(),'model.sha256')
        if args.model_source:
            verify_suite('model source','--model',model_fixtures(args.model_source),'model-source.sha256')
        if args.model_only:
            return
    verify_suite('CFF','--cff',cff_fixtures(args,temp),'cff.sha256')
    if args.cff_only:
        return
    manifest = []
    flags = ('directory','metrics','tables','layout','variations','aat')
    lines = [0]*len(flags)
    for name, data in itertools.chain(containers(),cmaps(),tables()):
        path = temp/name
        path.write_bytes(data)
        oracle = profiles(reference,path) if reference else None
        for profile, mode in enumerate(flags):
            options = [] if mode == 'directory' else ['--'+mode]
            expected = oracle[profile] if oracle else None
            for exe in tools:
                result = subprocess.run([exe,*options,path],stdout=subprocess.PIPE,check=True,timeout=30).stdout
                if expected is None:
                    expected = result
                if result != expected:
                    for i,(a,b) in enumerate(itertools.zip_longest(expected.splitlines(),result.splitlines()),1):
                        if a != b:
                            raise ValueError(f'{name} {mode} {exe.name} line {i}\nexpected {a!r}\nreceived {b!r}')
                    raise ValueError(f'{name}: newline mismatch')
            lines[profile] += expected.count(b'\n')
            manifest.append(f'{hashlib.sha256(expected).hexdigest()}  {name}.{mode}\n')
    fixtures = len(manifest)//len(flags)
    probe_lines = probe_dumps(temp,tools,reference,manifest,layout_collections(args,temp),'--layout',3)
    extra_lines = probe_dumps(temp,tools,reference,manifest,variation_collections(),'--variations',4)
    aat_lines = probe_dumps(temp,tools,reference,manifest,aat_collections(args,temp),'--aat',5)
    if args.variation_source:
        extra = []
        total = probe_dumps(temp,tools,reference,extra,source_variations(args.variation_source),'--variations',4)
        frozen = HERE/'variation-prefixes.sha256'
        if args.refresh:
            frozen.write_text(''.join(extra))
        elif ''.join(extra) != frozen.read_text():
            raise ValueError('Variation prefix hashes changed')
        print(f'3654 source prefixes, {total} variation lines per backend passed')
    hashes = ''.join(manifest)
    if args.refresh:
        GOLDEN.write_text(hashes)
    elif hashes != GOLDEN.read_text():
        raise ValueError('Projected dump hashes changed. Check with --reference or --build-reference.')
    print(f'{fixtures} fixtures, {lines[0]} directory, {lines[1]} metrics, {lines[2]} core-table, {lines[3]} layout, {lines[4]} variation and {lines[5]} AAT lines plus {probe_lines} lines for 2650 layout probes, {extra_lines} for 608 variation probes and {aat_lines} for 8551 AAT probes per backend, {", ".join(backends)} passed')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--fixture-dir',type=Path,help='use existing CFF, layout and AAT probes instead of generating them')
    parser.add_argument('--silk',default=os.environ.get('SILK','silk'))
    parser.add_argument('--backend',choices=['direct','llvm','both'],default='both')
    group = parser.add_mutually_exclusive_group()
    group.add_argument('--reference',type=Path,help='Silk font-parse-test-harness executable')
    group.add_argument('--build-reference',type=Path,metavar='FONTS',help='path to modules/lib/fonts')
    only = parser.add_mutually_exclusive_group()
    only.add_argument('--all-only',action='store_true',help='check the complete format 9 protocol')
    only.add_argument('--phase2-only',action='store_true',help='check format 8 on the bundled TTF and OTF fonts')
    only.add_argument('--model-only',action='store_true',help='check format 7 on the bundled TTF and OTF fonts')
    only.add_argument('--cff-only',action='store_true',help='check format 6 on bundled OTF and official CFF/CFF2 fixtures')
    parser.add_argument('--all-source',type=Path,metavar='FONTS',help='check all 33 model and phase 2 fixtures in modules/lib/fonts for format 9')
    parser.add_argument('--phase2-source',type=Path,metavar='FONTS',help='check 16 phase 2 fixtures in modules/lib/fonts')
    parser.add_argument('--model-source',type=Path,metavar='FONTS',help='check 17 model fixtures in modules/lib/fonts')
    parser.add_argument('--variation-source',type=Path,metavar='FONTS',help='test prefix probes from the pinned modules/lib/fonts source')
    parser.add_argument('--refresh',action='store_true',help='refresh projected hashes after exact original Silk comparisons')
    args = parser.parse_args()
    if args.refresh and not (args.reference or args.build_reference):
        parser.error('--refresh requires an original Silk executable or source tree')
    with tempfile.TemporaryDirectory(prefix='font-parse-') as tmp:
        compare(args,Path(tmp))
