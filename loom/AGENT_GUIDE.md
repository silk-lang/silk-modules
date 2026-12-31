# Building agent-friendly Loom components

Start with a labelled control and its normal application handler. Loom exposes its value, available actions and constraints to an agent. For a custom component, expose the same operations a person uses. Keep validation in the application.

| Your application | Where to start |
| --- | --- |
| Generated HTML with native controls | [Enable the browser bridge](#enable-the-browser-bridge) |
| A picker, virtualized list or reorderable queue | [Expose a custom behavior](#expose-a-custom-behavior) |
| Retained Silk UI with a model and messages | [Use typed actions](#use-typed-actions) |
| A tool-using agent | [Connect through MCP](#connect-through-mcp) |

## Try it locally

From the `silk-modules` checkout root, run the following with Node 22 or newer. The included launcher downloads the pinned Silk compiler on first use on Linux x86-64 or Apple Silicon macOS. This build needs no npm packages.

```sh
node loom/experiments/agent/build.mjs
```

Open `build/loom-agent/guide.html` in a modern browser. If local pages are blocked, serve just that directory with `python3 -m http.server 3000 --bind 127.0.0.1 --directory build/loom-agent` and open [the guide](http://127.0.0.1:3000/guide.html).

Choose each example in order. The first reads five controls. Find Member 0987, try saving the name Taken and retry with Nova. The owner change survives the validation error. Move Production to position zero, then try Archive. The last action requires a person. All data stays in memory. Reset reloads the app.

For the settings comparison, automated checks and raw agent trial instructions, see [examples](experiments/agent/README.md) and [findings](experiments/agent/RESULTS.md).

## Enable the browser bridge

Call `useAgent()` on the Silk HTML builder before starting the page. Each supported helper will emit a `data-loom-agent` marker. Calling `clear()` resets the opt-in. The builder emits no script. The example below belongs inside a Silk view, with `h: &mut Html` and `import loom.components as ui`.

```silk
h.useAgent()
h.beginPage("Project settings", "", "")
h.open("main")
ui.textField(h, "Project name", "", "Apollo")
var choices: [2]ui.SelectOption = {
  { .value = "private", .label = "Private" },
  { .value = "team", .label = "Team" },
}
ui.selectOptions(h, "Visibility", choices[..], "private")
ui.toggle(h, "Notifications", true, false)
ui.button(h, "Save changes", "save", .Primary, false)
h.close()
```

Finish the document normally. See [settings.silk](experiments/agent/settings.silk) for the complete program. Serve [agent.mjs](agent.mjs) with your host module or bundle it as in [build.mjs](experiments/agent/build.mjs). Create a single instance after mounting the page.

```js
import {createLoomAgent} from './agent.mjs'

const root = document.querySelector('main')
const agent = createLoomAgent({root})
```

Keep the instance private to the host. The local examples expose `window.agent` so the test runner can drive them. The bridge sends input and change events for value edits, and native clicks for buttons and checkboxes. Bind the app's normal handlers once. Use `selectOptions` to keep stable values independent of labels. With `ui.select`, the displayed string is also the value.

| HTML component | Action | Argument |
| --- | --- | --- |
| textField, textArea, colorField | setValue | String accepted by the native control |
| select, selectOptions | setValue | Unique enabled option value |
| numberField, slider | setValue | Finite number satisfying min, max and step |
| toggle, checkbox | setChecked | Boolean |
| button, buttonBox, dialogButton, popoverButton | press | No arguments |

## Read, search and act

`snapshot()` returns the first 100 controls. A final entry with `component: "more"` gives the next offset for `query({from})`. Native selects include ten preview items and a remaining count. A control with no available actions cannot be changed through the bridge.

```js
const controls = agent.snapshot()
const matches = await agent.query({kind:'select', text:'Visibility'})
const choices = await agent.query({within:'Visibility', text:'Team'})
const result = await agent.act({steps:[
  {ref:'Project name', action:'setValue', args:['Atlas']},
  {ref:'Visibility', action:'setValue', args:['team']},
  {ref:'Notifications', action:'setChecked', args:[false]},
  {ref:'Save changes', action:'press'}
]})
```

- Use an exact ref, a unique label, or a group and label such as `Jules Park > Role`. Give repeated rows a named parent using `h.accessRole("group")` and `h.label(name)`. A label matching the reserved ref format `c123` requires the actual ref.
- Use `query({text, kind, from, limit})` to filter controls by label, section and kind. Use `query({within, text, from, limit})` for item values. Offsets start at zero. The limit defaults to 50 and accepts 1 through 50. A provider can search unmounted items. Query returns an array or `{error}`.
- The browser assigns refs to elements. Set `h.agentKey(stableRowId)` on an enclosing row if your host reuses that row for a different record. Update the key whenever its identity changes. Refresh the snapshot after navigation or a stale-ref error.
- A batch executes in order. Malformed step shapes fail before execution. Other failures stop at the first failing step. Earlier edits remain. `error.step` is zero-based. Check `steps`, `values` and any receipt before retrying. A failed step may already have started work. Avoid replaying a successful save.
- Overlapping action batches are refused. Read operations can observe intermediate state. The timeout defaults to 10,000 ms per step or provider query. Timeouts cannot roll back a write. Reconcile with the application before retrying.

## Wait for real completion

DOM dispatch cannot tell when a save promise settles. Register the promise synchronously inside the normal listener. The promise should settle after the app has updated. Human clicks still call `save()`. A public receipt lets the caller distinguish a successful save from a later failed action.

```js
root.querySelector('[data-loom-action=save]').addEventListener('click', () => {
  agent.waitUntil(save())
})

async function save() {
  const response = await persistDraft() // Your existing application function
  if (!response.accepted) return {error:'Name already in use'}
  return {receipt:'Release saved'}
}
```

A rejected promise or an explicit error stops the batch. `waitUntil` returns false outside synchronous agent dispatch. For human clicks, handle network errors and show feedback in the same application handler. Only expose safe error messages and receipt strings. If no work is registered, a successful press describes dispatch only. See [the release host](experiments/agent/queue.js).

## Expose a custom behavior

Mark a single logical root with an accessible name. Leave the private rows of a picker unmarked.

```silk
h.box()
h.elementId("owner")
h.label("Owner")
h.agentControl("picker")
h.close()
```

Mount the control as usual. Bind only the actions the agent may call. This example assumes the application's member store and its normal selection function.

```js
const dispose = agent.bind(document.querySelector('#owner'), {
  read: () => ({value: current.id, text: current.name, count: members.count}),
  query: async ({text, from, limit, signal}) => {
    const page = await members.search({text, from, limit, signal})
    return {
      items: page.rows.map(row => ({value:row.id, label:row.name})),
      total: page.total
    }
  },
  actions: {
    setValue: {
      args: ['string'],
      async run([id], signal) {
        const member = await members.findAllowed(id, signal)
        signal.throwIfAborted()
        if (!member) return {error:'Choose a current member.'}
        selectMember(member)
      }
    }
  }
})
```

Use a custom kind distinct from the native markers. `read` is synchronous and should be cheap. It can expose public `value`, `checked`, `text`, `count`, `disabled`, `pending` and `error`. Action argument types are string, finite number and boolean. Handlers receive the argument array and an abort signal. Return a promise for asynchronous work. Call `dispose()` when removing the binding. Search the authorized data source directly, preserve the human's filter and validate every requested ID before changing state.

The [picker](experiments/agent/owner.js) keeps at most seven rows mounted for 1,000 choices. The [rollout list](experiments/agent/order.js) handles pointer drag, keyboard buttons and `moveTo("Production", 0)` through the same move function.

## Choose what an agent can see and change

Apply `h.agentHidden()` to a sensitive node or wrapper before writing children. Disabled controls still expose their values. `h.agentConfirm("Archive this release?")` marks an action that should require human approval. Without an allow hook, confirmation-marked controls refuse agent actions. A supplied hook owns the decision for **every** action, including confirmation-marked actions.

```js
const agent = createLoomAgent({
  root,
  allow: async (step, signal) => {
    if ('confirm' in step) return false // Leave it for a person
    return canEdit(step, signal)        // Your application's policy
  }
})
```

The bridge rechecks identity and state after approval. The hook governs actions only. Restrict reads through the root, hidden markers and provider authorization. Never expose a host's general evaluation API. Treat labels and results as data, keep permissions in the application, and enforce authorization again on the server. This implementation expects trusted light DOM and browser-native controls. It does not implement full accessibility-name computation, CSS occlusion testing, iframe traversal or automatic secret detection.

## Connect through MCP

[agent_tools.mjs](agent_tools.mjs) exports `agentExtension` and `agentReply(agent, request)`. A trusted inspector host can include the extension in its hello reply and forward its three namespaced commands to that router. The MCP client advertises `agent_snapshot`, `agent_query` and `agent_act`. Only the three bridge methods need to cross the host boundary.

The [working stdio example](experiments/agent/README.md#try-the-repositorys-mcp-client) runs the existing Silk MCP executable against a local Chromium fixture. Start it with `node mcp.cjs loom-queue` from the example directory after building the client. It opens its own app. It does not attach to an existing browser session.

## Use typed actions

Retained Silk applications have a separate in-process interface. Use `loom.ui_components` with the ordinary model, update function and views. After rendering, call `ui.agentSnapshot<Model>(rt.model(), view)`. Select a control by section, label and kind from the resulting JSON. Keep its numeric ID and the enclosing render number together.

```silk
var page = try ui.agentItems<Model>(rt.model(), view, render, id, "lar", 0)
var status = try ui.agentAct<Model>(&mut rt, view, render, id, Action.SetValue("Large"))
if (status == Status.Sent) {
  try ui.render<Model>(&mut tree, rt.model(), view)
}
```

A successful send invalidates the snapshot. Verify the new state after rendering. Mounted Parts share the probe and route changes back through the normal output mapping. Use `.agentHidden()` for private subtrees. The host must authorize actions and synchronize live editor drafts. See the [retained guide and runnable programs](experiments/retained/) for setup, statuses, nested teams and limits.
