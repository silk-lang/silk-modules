#!/bin/sh
# Install the original Silk toolchain that the modules at MODULES_REV pin, for
# comparisons with this repository. It goes to ~/.silk-original (or
# $ORIGINAL_SILK_HOME), so it never replaces the current compiler, whose command
# has the same name. Comparison tools look for it at ~/.silk-original/bin/silk.
set -eu
release=${ORIGINAL_SILK_RELEASE:-v0.1.0-dev.119+69cd26ea5991}
home=${ORIGINAL_SILK_HOME:-$HOME/.silk-original}
# The last commit of the original compiler, and its installer.
revision=2a50c925bba091f44bf96cb1e5de2d59ac27ce38
installer=$(mktemp)
trap 'rm -f "$installer"' EXIT
curl -fsSL --retry 3 "https://raw.githubusercontent.com/silk-lang/silk/$revision/install.sh" -o "$installer"
SILK_HOME=$home SILK_RELEASE=$release sh "$installer"
# The tool finds its compilers through SILK_HOME and falls back to ~/.silk,
# where the current compiler lives. A wrapper keeps callers from having to set it.
mv -f "$home/bin/silk" "$home/bin/silk-tool"
cat >"$home/bin/silk" <<EOF
#!/bin/sh
SILK_HOME='$home' exec '$home/bin/silk-tool' "\$@"
EOF
chmod +x "$home/bin/silk"
"$home/bin/silk" --version
