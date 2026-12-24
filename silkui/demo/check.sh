#!/bin/sh
# Use a private, unobscured 24-bit X11 screen and an available Vulkan device.
set -eu
case "${1:-both}" in
  direct|llvm) backends="$1" ;;
  both) backends="direct llvm" ;;
  *) echo "expected direct, llvm or both" >&2; exit 2 ;;
esac
for backend in $backends; do
  "${SILK:-silk}" build --backend="$backend" --cfg allocChecks -O3
  for compositor in --cpu ''; do
    for scene in '' --editor --form --cards --counter --list --varied --feed --gpu-canvas; do
      printf '%s %s %s\n' "$backend" "${compositor:---gpu}" "${scene:---inbox}"
      timeout 60s .silk-cache/out/ui_tree_demo --check $compositor $scene
    done
  done
done
