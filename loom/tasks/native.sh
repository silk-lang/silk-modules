# Sourced by loom/check. All relative paths start in silk-modules.
build_demo() {
  dir=.
  case "$1" in
    modules/loom/demo|loom-demo|todo) target=loom-demo; dir=loom/examples/native ;;
    modules/loom-components/demo|loom-components-demo|gallery) target=loom-components-demo; dir=loom/examples/native ;;
    modules/loom-navigation/demo|loom-navigation-demo|reader) target=loom-navigation-demo; dir=loom/examples/native ;;
    modules/loom/mirror|loom-mirror|mirror) target=loom-mirror ;;
    modules/loom/notes|loom-notes|notes) target=loom-notes ;;
    modules/ghostty/demo|loom-ghostty|ghostty) target=loom-ghostty ;;
    modules/devtools/app|loom-devtools|devtools) target=loom-devtools ;;
    inspectable) target=todo-inspect; dir=loom/examples/native ;;
    *) echo "Unknown demo $1" >&2; exit 2 ;;
  esac
  (cd "$dir" && "$silk" build --target "$target" "$be" "$opt")
  binary="$PWD/$dir/.silk-cache/out/$target"
}
demo() {
  pkg=${1:?expected demo package}
  shift
  opt=-O0
  run=1
  check=0
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --release) opt=-O3 ;;
      --debug) opt=-O0 ;;
      --build-only) run=0 ;;
      --backend) shift; check_backend "$1" ;;
      --check|check) check=1 ;;
      run|--) ;;
      *) break ;;
    esac
    shift
  done
  build_demo "$pkg"
  if [ "$run" = 0 ]; then echo "$binary"; return; fi
  if [ "$check" = 1 ]; then set -- --check "$@"; fi
  (cd "$dir" && "$binary" "$@")
}
check_backend() {
  case "$1" in
    all|x11) ;;
    *) echo "Loom native demos currently support X11 only" >&2; exit 2 ;;
  esac
}
devtools() {
  mode=todo
  panel=window
  verify=0
  connect=1
  app=
  opt=-O3
  run=1
  while [ "$#" -gt 0 ]; do
    case "$1" in
      check|run|external|todo|embedded) mode=$1 ;;
      --mode) shift; mode=$1 ;;
      --dock) panel=dock ;;
      --window) panel=window ;;
      --check) verify=1 ;;
      --connect) shift; connect=$1 ;;
      --app-binary) shift; app=$1 ;;
      --debug) opt=-O0 ;;
      --build-only) run=0 ;;
      --|--app-args) shift; break ;;
      *) echo "Unknown DevTools argument $1" >&2; exit 2 ;;
    esac
    shift
  done
  if [ "$mode" = embedded ]; then
    build_demo inspectable
    if [ "$run" = 0 ]; then echo "$binary"; return; fi
    if [ "$verify" = 1 ]; then
      python3 loom/tasks/inspect_tests.py --embedded "$binary"
    else
      SILK_UI_DEVTOOLS=$panel "$binary" "$@"
    fi
    return
  fi
  build_demo devtools
  tools=$binary
  if [ "$run" = 0 ]; then echo "$tools"; return; fi
  case "$mode" in
    run) "$tools" --connect "$connect"; return ;;
    external) test -n "$app" || { echo "external requires --app-binary" >&2; exit 2; } ;;
    todo|check) build_demo inspectable; app=$binary ;;
    *) echo "Unknown DevTools mode $mode" >&2; exit 2 ;;
  esac
  work=$(mktemp -d)
  socket=$work/app.sock
  SILK_UI_INSPECT=$socket "$app" "$@" & child=$!
  trap 'kill "$child" 2>/dev/null || true; wait "$child" 2>/dev/null || true; rm -f "$socket"; rmdir "$work"' EXIT
  i=0
  while [ ! -S "$socket" ]; do
    kill -0 "$child" || return 1
    i=$((i + 1))
    if [ "$i" -gt 500 ]; then echo "Inspector did not start" >&2; return 1; fi
    sleep .02
  done
  if [ "$mode" = check ]; then
    python3 loom/tasks/inspect_tests.py "$socket"
    "$tools" --check-live --connect "$socket"
    python3 loom/tasks/inspect_tests.py --embedded "$app"
  else
    "$tools" --connect "$socket"
  fi
}
native_task() {
  action=${1:-check}
  if [ "$#" -gt 0 ]; then shift; fi
  case "$action" in
    check)
      if [ "${1:-}" = --backend ]; then check_backend "$2"; fi
      native
      ;;
    demo) demo "$@" ;;
    navigation) demo reader --release --check "$@" ;;
    devtools) (devtools "$@") ;;
    http-test) http_test ;;
    http-fixture) fixture; exec build/loom/http-fixture ;;
    *) echo "Unknown native task $action" >&2; exit 2 ;;
  esac
}
