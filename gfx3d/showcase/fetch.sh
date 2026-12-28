#!/bin/sh
# Gets the showcase assets into the folder `assets` next to this file.
# Files that are there and complete stay as they are, so it can be run again at any time.
cd "$(dirname "$0")" || exit 1
case "${1:-showcase}" in
  showcase) manifest=assets.txt ;;
  mirage) manifest=mirage-assets.txt ;;
  vespers) manifest=vespers-assets.txt ;;
  *) echo 'usage: sh fetch.sh [showcase|mirage|vespers]' >&2; exit 1 ;;
esac
sum() {
  if command -v md5sum >/dev/null; then
    md5sum <"$1" | cut -d ' ' -f 1
  else
    md5 -q "$1"
  fi
}
right() { [ -f "$1" ] && [ "$(sum "$1")" = "$2" ]; }
bad=0
while read -r md5 size path url; do
  file="assets/$path"
  right "$file" "$md5" && continue
  mkdir -p "$(dirname "$file")"
  echo "$path ($((size / 1024)) KB)"
  # Under another name until it is known to be right, so that a broken download is never taken for the file.
  if curl -fsSL --retry 3 -o "$file.part" "$url" </dev/null && right "$file.part" "$md5"; then
    mv "$file.part" "$file"
  else
    echo "could not get $url" >&2
    rm -f "$file.part"
    bad=1
  fi
done <"$manifest" || exit 1
[ $bad = 0 ] && echo "all files are there"
exit $bad
