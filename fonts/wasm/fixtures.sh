#!/bin/sh
# Optional upstream benchmark fonts for the four exact shaping oracles.
set -eu
rev=1503ff054384cc1d6a701b5ffbdc2f24118a2790
url=https://raw.githubusercontent.com/harfbuzz/harfrust/$rev/harfrust/benches/fonts
mkdir -p build/wasm/harfrust
cd build/wasm/harfrust
while read -r hash file; do
  if [ ! -f "$file" ]; then
    curl -fsSL --retry 2 "$url/$file" -o "$file.part"
    printf '%s  %s\n' "$hash" "$file.part" | sha256sum -c -
    mv "$file.part" "$file"
  else
    printf '%s  %s\n' "$hash" "$file" | sha256sum -c -
  fi
done <<'FILES'
d61859123dae849f411df5aff58d13f27218621141bb208446785d84b6a3c733 Amiri-Regular.ttf
11fa517464dbd568e855e449650a9004d1072c4a54ac1845aaafc462c0652b64 NotoSansDevanagari-Regular.ttf
797e35f7f5d6020a5c6ea13b42ecd668bcfb3bbc4baa0e74773527e5b6cb3174 Roboto-Regular.ttf
dc2e1afa4f67546bbd9bc2f6515a00c000042a4b8d99f825a0fcad656ed83170 SourceSerifVariable-Roman.ttf
FILES
