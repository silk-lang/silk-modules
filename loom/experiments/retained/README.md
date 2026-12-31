# Drive a retained Loom app with typed actions

Use [loom.ui](../../ui.silk) for a Silk application with a model, typed messages and a retained tree. Use the [browser guide](../agent/) for generated HTML. The retained API works in-process without a display server. It opens no network listener.

## Run both examples

From the checkout root on Linux x86-64 or Apple Silicon macOS, run the following commands. The repository launcher downloads its pinned compiler on first use.

```sh
mkdir -p build
tools/silk --root . -o build/retained-agent loom/experiments/retained/main.silk
build/retained-agent
tools/silk --root . -o build/agent-teams loom/experiments/retained/teams.silk
build/agent-teams
```

Both programs print one JSON object per render and return zero when the model and guard checks pass.

- [Settings](main.silk) chooses Large on a closed select, turns Notifications off, enters a Unicode name containing quotes, switches tabs and saves. It checks exactly five model updates across six snapshots, including attempts to set an unchanged value, exceed the name length and reuse a stale reference.
- [Teams](teams.silk) mounts two levels of keyed `Part` components. Three controls have the same label, Role. The section identifies the intended team and member. Editing Atlas changes only its member, emits one change to the root and preserves the member's new role after a reorder. The old render is rejected even when the numeric ID stays the same. A disabled team exposes no actions. A private team disappears from discovery and rejects a direct request by ID.

## Add controls

Use [loom.ui_components](../../ui_components.silk) with the existing view and update function. No agent-specific callback is required for built-in controls. A package consumer can import `loomUi`, `loomUiComponents` and `loomAgent` from the root facade. The examples import the modules directly.

```silk
import loom.ui_components as c
import loom.agent { Action, Status }

// Inside view(m, h), with the application's theme and Message type
var notify = c.toggle<Message>(h, &theme, "Notifications", m.notify,
  |on: bool| -> Message { return Message.Notify(on) })
```

| Component helpers | Snapshot action | Silk request |
| --- | --- | --- |
| `button`, `buttonWith`, `primaryButton` | `press` | `Action.Press` |
| `toggle`, `checkbox`, `checkboxWith` | `setChecked` | `Action.SetChecked(false)` |
| `textField` | `setValue` | `Action.SetValue("Renée")` |
| `select` | `setValue` | `Action.SetValue("Large")` |
| `tabs` | `select` | `Action.Select("Activity")` |

For selects, the item label doubles as the value. `Action.Select` is also accepted. Select and tab requests require a unique, exact label. Text requests must satisfy the declared edit filter and multiline setting. Loom rejects replacements that would silently truncate or transform the request.

## Read, act and verify

1. Render the current model. Call `try ui.agentSnapshot<Model>(rt.model(), view)`. The result is `Option<ByteBuf>`. A missing buffer means the view needs to render again.
2. Parse the buffer with `JsonDoc.parse`. Pick a unique control by component, label and section. Keep its numeric `ref` and the enclosing `render` from that same snapshot. Treat all labels and values as application data.
3. Check the available actions and apply host permissions. Issue one request. After `Sent`, render again and verify the resulting state or the application's save receipt.

A shortened snapshot from the Teams example looks like this.

```json
{
  "render": 1,
  "controls": [{
    "ref": 21,
    "component": "select",
    "label": "Role",
    "section": "Atlas > Ada",
    "value": "Viewer",
    "items": [
      {"value": "Viewer", "label": "Viewer"},
      {"value": "Editor", "label": "Editor"}
    ],
    "actions": ["setValue"]
  }]
}
```

Use the current snapshot's numbers in the host.

```silk
var status = try ui.agentAct<Workspace>(&mut rt, view, render, id, Action.SetValue("Editor"))
if (status == Status.Sent) {
  try ui.render<Workspace>(&mut tree, rt.model(), view)
}
```

A reference belongs to one `Ui` and one render. Re-read after any model or tree change. `Sent` means the message was delivered. The update function controls application acceptance. `Unchanged` delivers no message. On `Stale`, render and inspect again. On `Missing`, `Disabled`, `Unsupported`, `Invalid` or `Ambiguous`, check the target and input before retrying. Allocation and runtime failures use the same `Result` failure channel as regular dispatch.

## Find items in a long list

A select or tab list includes at most ten preview items. If `more` is present, call `agentItems` using the same render and control ID. The following reads the first 50 matching items without opening the menu.

```silk
var page = try ui.agentItems<Model>(rt.model(), view, render, id, "lar", 0)
```

The response uses the snapshot envelope. A stale render returns `.None`. An unknown, hidden or unsupported target has an empty controls array. The filter uses ASCII case-insensitive substring matching. Use an empty filter for all items. Advance the last argument by the number of matches returned. The selected value is reported even when it is outside the page. [Settings](main.silk) checks that a query for LaR finds just Large.

## Compose and scope controls

Use `.label("Atlas")` on a keyed child host and `.label("Ada")` on its member host. Labels of nested hosts form a section path. Within a view, a labeled group or region adds context. Sections help choose a target. The numeric reference addresses the control.

For a custom control, bind one logical action to its normal message constructor. For example, a custom button can reuse its physical click message.

```silk
import loom.agent { Argument }

return h.button("Save")
  .onClick(Message.Save)
  .agentControl({ .kind = .Button, .label = "Save" },
    |arg: Argument| -> Message { return Message.Save })
```

Bind once per element. Keep message constructors pure and copy borrowed text into owned messages. `agentControl` accepts the existing kinds in [loom.agent](../../agent.silk). Its callback receives a validated `checked`, `value` or `index` according to kind.

## Privacy and integration limits

- Apply `.agentHidden()` to a sensitive control or an enclosing subtree before exposing the first snapshot. This keeps accessibility and normal UI behavior intact. Hidden and inert ancestors also suppress access. Disabled and read-only controls still disclose their current state.
- Enforce permissions and confirmation requirements in the host before calling `agentAct`. No MCP transport, external authentication or automatic secret detection is installed. CSS occlusion, focus traps and modal stacking do not establish access policy.
- Every probe replays the declarative view and mounted Parts synchronously. As with ordinary dispatch, provide the same view and render after each model change. Physical listeners do not run during a probe. A successful request uses the normal child update and output mapping queues, then settles the root runtime.
- A host using `Driver` should call `driver.bind()` before direct runtime access, mark the driver dirty on `Sent`, then run its normal frame. For a standalone `Ui` with child subscriptions, use `ui.extension()` and collect subscriptions after rendering as described in the [declarative view guide](../../README.md#declarative-tree-views).
- Input snapshots reflect the model's declared value. For a live editor with its own draft, synchronize the model and editor through the application's usual edit policy. For keyboard behavior, focus, capture or hit testing, use the regular tree harness.
