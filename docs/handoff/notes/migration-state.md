---
name: Modules to Silk migration state (Dec 16 snapshot)
description: Historical: how the port reached silk-modules main; branches, releases, blockers
---
Mapped 2026-12-16. Historical: the port has been on silk-modules main since PR 13. Full backlog: ../migration/remaining-work.md

- The port lived on silk-modules branch `port-module-parity` (c215f7c, 786 commits ahead of main). Its notes: porting/README.md, TESTS.md, VERIFICATION.md.
- That branch was in LEGACY Silk syntax (C-style casts) and verified with silk branch `local-package-resolution` (671aa3c).
- silk main removed legacy syntax and `silk migrate` (PRs 3-5, Dec 14-15). Last commit with the migrator: silk 026be13. Stage0 seed is release 381-96ec75f2fd40.
- silk-modules CI: PR 8 added .github/workflows/ci.yml (check/optimized/example/render/bench per backend), pinned release bumped since. Repo is public so Actions run.
- vel PR 10 (main 2fec19d, release 685) put the `local-package-resolution` commits on silk main in new syntax and fixed a V0075 false positive. vel PR 12 (release 687) fixed a second V0075 false positive. The port needs 687 or newer; current work uses the latest release.
- Install silk with `silk/install.sh --release ID` or `--latest`; needs releases.silklang.org reachable. Silk is self-hosted, no source-only build.
- Shallow clones: use `gh api repos/.../compare/a...b` for ancestry.
- Codex rescue (Dec 16): silk-modules PR 11 merged leftover `rescue/codex-*` branches. DevTools caret editing: PR 9's editor is the one kept.
