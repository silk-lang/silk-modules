---
name: loom
description: Build and operate agent-readable Loom views in the silk-modules repository. Use for HTML generation, retained Silk components, semantic actions and headless verification.
---

Read the [agent guide](../../AGENT_GUIDE.md). Choose the example that matches the host. Paths are relative to this skill directory.

- For generated HTML, read [the settings view](../../experiments/agent/settings.silk), [the host](../../experiments/agent/host.js) and [the component signatures](../../components.silk). Call `h.useAgent()` before `beginPage`. The browser needs one `createLoomAgent` instance. Keep the normal save and edit handlers shared with humans.
- For a retained view, read [the typed example](../../experiments/retained/main.silk) and [the component signatures](../../ui_components.silk). Keep app state in the model. Use `Ui.agentSnapshot` and `Ui.agentAct` with the same view and current render. Render after a successful send. Mounted Parts share the probe. Label each host for a distinct section path. Use agentItems to page through large selections.
- Prefer a built-in control. Use a caption that makes sense out of context. For duplicate labels in HTML, give each enclosing group a unique accessible name. Use stable option values. Never derive domain IDs by lowercasing translated labels.
- For custom HTML, look at the [virtual picker](../../experiments/agent/owner.js) and [release form](../../experiments/agent/queue.js). Use agent.bind to declare argument types. Use query({within, text}) to search the data source. Register promises synchronously with agent.waitUntil in normal event handlers. Return a public receipt or error after settlement.
- For a custom retained control, bind `Node.agentControl` to the same pure message constructor as keyboard and pointer handlers. Check for existing state helpers in [controls.silk](../../controls.silk) and [numeric.silk](../../numeric.silk).
- Run the [matching example](../../experiments/agent/README.md) and inspect the actual snapshot. Use only listed actions and item values. In HTML, send `{steps:[{ref, action, args}]}` with an array of arguments. Check the error index before retrying a partial batch. Read the committed app record after Save.
- Exercise a real keyboard or pointer path separately. Include a disabled or ambiguous target and confirm that no unintended save occurs. Keep the bridge local and omit sensitive content.
