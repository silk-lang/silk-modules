---
name: Modules to Vel migration state (Dec 16 snapshot)
description: Historical: how the port reached vel-modules main; branches, releases, blockers
---
Mapped 2026-12-16. Historical: the port has been on vel-modules main since PR 13. Full backlog: ../migration/remaining-work.md

- The port lived on vel-modules branch `port-module-parity` (c215f7c, 786 commits ahead of main). Its notes: porting/README.md, TESTS.md, VERIFICATION.md.
- That branch was in LEGACY Vel syntax (C-style casts) and verified with vel branch `local-package-resolution` (671aa3c).
- vel main removed legacy syntax and `vel migrate` (PRs 3-5, Dec 14-15). Last commit with the migrator: vel 026be13. Stage0 seed is release 381-96ec75f2fd40.
- vel-modules CI: PR 8 added .github/workflows/ci.yml (check/optimized/example/render/bench per backend), pinned release bumped since. Repo is public so Actions run.
- vel PR 10 (main 2fec19d, release 685) put the `local-package-resolution` commits on vel main in new syntax and fixed a V0075 false positive. vel PR 12 (release 687) fixed a second V0075 false positive. The port needs 687 or newer; current work uses the latest release.
- Install vel with `vel/install.sh --release ID` or `--latest`; needs releases.silklang.org reachable. Vel is self-hosted, no source-only build.
- Shallow clones: use `gh api repos/.../compare/a...b` for ancestry.
- Codex rescue (Dec 16): vel-modules PR 11 merged leftover `rescue/codex-*` branches. DevTools caret editing: PR 9's editor is the one kept.
