"""Prepare the Bayon lion from Three D Scans, retaining the original indexed triangles."""
from hashlib import sha256
from pathlib import Path
from struct import Struct
from urllib.request import urlopen
from zipfile import ZipFile

BUILD = Path(__file__).resolve().parent / 'build'
ARCHIVE = BUILD / 'Bayon-Lion.OBJ.zip'
URL = 'https://threedscans.com/wp-content/uploads/2016/10/Bayon-Lion.OBJ.zip'
DIGEST = 'fd42b079cd3c6a7b7f48d45b39c03e96b7895df9ed1e67427740a0430a7f94ad'


def prepare():
    BUILD.mkdir(exist_ok=True)
    if not ARCHIVE.exists():
        with urlopen(URL, timeout=90) as response:
            data = response.read()
        if sha256(data).hexdigest() != DIGEST:
            raise ValueError('Unexpected lion download')
        ARCHIVE.write_bytes(data)
    if sha256(ARCHIVE.read_bytes()).hexdigest() != DIGEST:
        raise ValueError(f'Invalid archive: {ARCHIVE}')
    with ZipFile(ARCHIVE) as archive, archive.open('Bayon Lion.OBJ') as source:
        convert(source)


def convert(source):
    position = Struct('<3f').pack
    indices = Struct('<3I').pack
    points, faces = bytearray(), bytearray()
    for line in source:
        if line.startswith(b'v '):
            east, down, back = map(float, line.split()[1:])
            points.extend(position((east - 26) * .04, (1124 - down) * .04, (805 - back) * .04))
        elif line.startswith(b'f '):
            faces.extend(indices(*(int(value) - 1 for value in line.split()[1:])))
    if len(points) != 749999 * 12 or len(faces) != 1500006 * 12:
        raise ValueError('Unexpected sculpture topology')
    (BUILD / 'bayon.bin').write_bytes(points + faces)


if __name__ == '__main__':
    prepare()
