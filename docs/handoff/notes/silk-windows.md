---
name: silk Windows target
description: Read before Windows work on silk/silk-modules: state of the port and the Wine test loop
---
State after vel PR 27 (Dec 17).
- stdlib std.os.* has Windows branches (UCRT + Win32, UTF-8 paths; helpers in std.os.windows, Winsock in std.net.winsock). Win64 fiber switch in lang.fiber_rt. SDK-free link (c/target_link linkWindowsPe) builds import libs from embedded .def lists (kernel32, ucrtbase incl. C99 math, ws2_32, advapi32, shell32, ntdll) and a clang-built startup object. A Win32 function missing from those lists fails at link: add it there.
- PR 26: Windows link takes -L, -l (name.def/name.lib/libname.lib/libname.a, -l:file), positional .obj/.lib/.def; a .def becomes an import lib.
- PR 27: std.os.proc.spawnProcess(SpawnSpec) is the one spawn path on all OSes; Windows uses CreateProcessW + a pid->handle table.
- Not done: signal watches (ENOSYS), toolchain discovery for Windows, evented I/O reactor (pipe2 O_NONBLOCK fails ENOSYS), /subsystem:windows option.
- stdlib suite under Wine: 317/335 pass (fails: toolchain 3, net.unix 3 (Wine AF_UNIX), signal_watch 1, symlink/chmod/flock/exe-path expectations 6).
- Compiler gotcha: struct types declared inside a `static if` branch are not forward-parsed; declare them before externs that use them.

Wine test loop:
- `apt-get install -y wine64 mingw-w64` (lld-link, llvm-dlltool, clang usually present).
- Run with a clean env: `env -i PATH=/usr/bin:/bin HOME=/root WINEPREFIX=/tmp/wpfx WINEDEBUG=-all /usr/lib/wine/wine64 prog.exe`.
- Build: `silk --test --target x86_64-pc-windows-msvc --backend=llvm --stdlib stdlib --root stdlib --include-stdlib-tests -o stdtests.exe stdlib/tests.silk`, then run it with Wine.
- `-c --target x86_64-pc-windows-msvc --backend=llvm` needs no external tools (in-process LLVM).
