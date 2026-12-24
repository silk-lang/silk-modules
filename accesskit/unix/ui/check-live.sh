#!/bin/sh
# A private accessibility bus avoids interacting with desktop applications.
set -eu
cache=$(mktemp -d)
trap 'rm -rf "$cache"' EXIT
env -u AT_SPI_BUS_ADDRESS XDG_CACHE_HOME="$cache" dbus-run-session -- sh -eu <<'CHECK'
timeout 35s .silk-cache/out/smoke --live &
pid=$!
uri=$(dbus-send --print-reply --session --dest=org.a11y.Bus /org/a11y/bus org.a11y.Bus.GetAddress |
  awk -F '"' '/string/ {print $2;exit}')
root=/org/a11y/atspi/accessible/root
button=/org/a11y/atspi/accessible/7/1
for n in $(seq 1 100); do
  dest=$(dbus-send --print-reply --bus="$uri" --dest=org.a11y.atspi.Registry "$root" org.a11y.atspi.Accessible.GetChildren |
    awk -F '"' '/string/ {print $2;exit}')
  if test -n "$dest"; then break; fi
  sleep 0.05
done
test -n "$dest"
send() {
  dbus-send --print-reply --reply-timeout=2000 --bus="$uri" --dest="$dest" "$button" "$@"
}
name() {
  send org.freedesktop.DBus.Properties.Get string:org.a11y.atspi.Accessible string:Name
}
name | grep 'Save draft'
send org.a11y.atspi.Action.DoAction int32:0 | grep 'boolean true'
name | grep 'Saved'
wait "$pid"
CHECK
