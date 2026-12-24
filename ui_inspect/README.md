# UI inspection

A standalone Silk port of the query matching and protocol vocabulary from the original Silk's `silk-ui/modules/inspect`. The [implementation](mod.silk) operates on borrowed node summaries and JSON request documents. The tree host owns traversal, subtree selection and accessible-name computation.

* `Query.read` accepts top-level filters or a nested query. `accepts` checks IDs, roles, labels, accessible names, text, test IDs, visibility and exact matching. Invalid IDs never widen the search.
* `Session.request` negotiates one-shot protocol 2 and persistent protocol 3, manages subscriptions and decides when to reply. Give in-memory sessions an initial open state.
* `Reply` writes JSON with string or integer IDs, node geometry, topics and escaped text. Each session advertises its own supported topics.

See [the transport](../ui_inspect_server/) and [Loom adapter](../loom/inspector.silk) for executable integrations. Capture lives in the [clients](../tools/inspect/) and audits in the [Loom audit](../loom/audit.silk). Style inspection, scene composition and the original Silk's `describe` text live in the [retained adapter](../ui_inspect_live/). [PARITY.md](../ui_inspect_server/PARITY.md) compares the whole inspector with the original Silk.

Run `silk run --target tests --backend=direct` and `silk run --target tests --backend=llvm` in this directory.
