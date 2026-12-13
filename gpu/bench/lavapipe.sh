#!/bin/sh
# Optional Debian 13 x86_64 software Vulkan driver. Extract locally without
# changing the host's packages or loader configuration. The SHA-256 digest
# comes from Debian's signed trixie main/binary-amd64 package index.
set -eu
cd "$(dirname "$0")/../.."
case "$(uname -sm)" in
  'Linux x86_64') ;;
  *) echo 'This driver package requires x86_64 Linux.' >&2; exit 1 ;;
esac
d="$PWD/build/gpu/lavapipe"
mkdir -p "$d"
cd "$d"
hash=caf2f7d296b7522efe74e40a74bce762a3ce84c33b53b5e54e1248ac2e0a13a5
if [ ! -f drivers.deb ]; then
  curl -fsSL --retry 3 'https://deb.debian.org/debian/pool/main/m/mesa/mesa-vulkan-drivers_25.0.7-2+deb13u1_amd64.deb' -o drivers.deb.part
  echo "$hash  drivers.deb.part" | sha256sum -c >&2
  mv drivers.deb.part drivers.deb
fi
echo "$hash  drivers.deb" | sha256sum -c >&2
dpkg-deb -x drivers.deb .
python3 - <<'PY'
import ctypes
import json
from pathlib import Path
src = Path("usr/share/vulkan/icd.d/lvp_icd.json")
manifest = json.loads(src.read_text())
lib = Path("usr/lib/x86_64-linux-gnu/libvulkan_lvp.so").resolve(strict=True)
ctypes.CDLL(str(lib))
manifest["ICD"]["library_path"] = str(lib)
dest = Path("lvp.json").resolve()
dest.write_text(json.dumps(manifest) + "\n")
print(dest)
PY
