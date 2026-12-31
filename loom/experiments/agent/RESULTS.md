# Loom agent experiments

## Release queue and scaling

Two fresh testers used the same task wording and JSON-line runner. Each could request a snapshot, query items or submit ordered steps. The independent `saved` and `archived` checks read the application record. The agents had no source access under the trial instructions. The [raw transcripts](results/queue-trials.jsonl) include the original replies before we added a positive save receipt.

| Task on 1,000 owners | Loom HTML | UI SDK React beta.26 |
| --- | --- | --- |
| Find Member 0987 from a fresh page | A single item query found m0987 | First query empty. Open, setQuery, then query found m0987 |
| Try Taken, retry with Nova and attempt archive | Validation blocked the first save. Nova saved. Archive required a person. | Same final state |
| Calls for the shared task | 4 bridge calls and 2 independent checks | 6 bridge calls and 2 independent checks |
| Move Production to the first position | 1 additional batch plus verification | No reorder control in this fixture. Excluded from comparison. |

The SDK fixture uses its asynchronous options hook with an 80 ms delay and only the latest ten results supplied to the combobox. The Loom picker filters the same-size local dataset after the same delay. It renders up to seven rows and provides direct search of its backing data. These are two application designs. A different SDK data adapter could change the result.

**Waiting for search.** The [script](queue-check.cjs) exercised eight different targets. Loom completed all eight using an awaited query followed by selection. All eight immediate SDK `setQuery` plus `setValue` batches failed on the second step in the recorded run. Opening the SDK combobox and polling the query for the requested member before selecting worked. This compares two interaction sequences with different waiting behavior. The eight failures are timing-sensitive. The regression test checks the correct final save and does not require a race to occur. [Replay results](results/queue.json)

**Waiting for save.** The [original bridge](results/scale-before.json) returned success while the host was still saving. The request failed 100 ms later. The [updated bridge](results/scale-after.json) waits for promises explicitly attached by a host listener. In the paired agent trials, the corrected save succeeded and the next archive action stopped the batch. The tester could infer the save from the completed steps, but the overall failure was confusing. The final queue now returns a public `Release saved` receipt on that step even if archive subsequently fails.

**Keeping snapshots small.** One native select in Chromium, measured as compact UTF-8 JSON including its options, produced the following results.

| Options | Original bytes | Final bytes |
| ---: | ---: | ---: |
| 10 | 498 | 498 |
| 1,000 | 40,098 | 509 |
| 10,000 | 400,100 | 510 |

The final bridge includes ten choices and a remaining count. It still scans native options to compute the count. The smaller response does not establish lower rendering time. Use the custom provider when choices live outside the DOM.

**Retained Silk.** The [Teams program](../retained/teams.silk) mounted two nested levels of keyed children with repeated Role labels. It updated only Atlas > Ada, kept that change after reorder, rejected a stale snapshot and excluded a private team. The Settings and Teams programs produced identical JSON on the two pinned compiler releases. These tests are separate from the browser trials.

---

## Initial settings study

For this settings app, the strongest result was error recovery. Giving the agent the two possible people and the already-applied change let it finish a failed batch without rereading the screen or repeating an edit. Both bridges did this. The next thing to improve in Loom is the handoff between HTML fields and application state.

## What the agents did

The study used [silk-modules at d003dc0](https://github.com/silk-lang/silk-modules/commit/d003dc01d1839c4338c5a212aab7ac05ac2c3b83) plus this experiment, real @ui-sdk/react and @ui-sdk/core 0.1.0-beta.26, React 19.3.1, Playwright 1.62.1 and Chromium 156. The generated HTML uses browser-native controls. The comparison app uses UI SDK components and its unmodified createAgent bridge. Both apps keep the last save in memory. No backend participated.

Two fresh subagents were given the same line-oriented tool instructions and tasks. They had no source access under the instructions. A tried Loom settings followed by SDK team. B tried SDK settings followed by Loom team. Each trial used a fresh page. The runner recorded the actual saved object after every call. One snapshot, one action batch and one independent verification succeeded in **all four trials**.

| Task | Loom | UI SDK |
| --- | --- | --- |
| Rename to Atlas, choose Team, disable notifications, enable weekly report and save | 5 steps, exact saved record | 5 steps, exact saved record |
| Jules to Editor, Ada to Admin, inspect disabled Billing, save and preserve remaining settings | 3 steps, exact saved record | 3 steps, exact saved record |

The two Role controls had distinct sections. Both agents used refs. Billing was disabled and unchecked in the live UI with no available actions. The save record omits Billing. A separate forced edit confirmed rejection. The initial Loom agent response gave only step numbers and refs. One tester explicitly needed the saved record to see the values. [First trial transcripts](results/first-trials.jsonl)

## Friction and changes

| Observation | Change tested |
| --- | --- |
| A wrapping HTML label included all option text in the initial smoke test | Exclude nested control content when reading the label. Fixed before user trials. |
| Loom exposed Team but saved team. The SDK exposed both a label and a value. | Added `selectOptions` with stable application values. Kept the original select helper. |
| UI SDK accepted `Jules Park > Role`. Loom required an opaque ref. | Added qualified names and listed the candidates in ambiguity errors. |
| SDK listed valid choices on a bad value. Loom directed callers back to the snapshot. | Return actual allowed values and the number of completed steps. |
| The compact Loom reply lacked readback. | Return the final values of touched controls and match the SDK's zero-based error index. |

Two more fresh subagents each replayed an intentionally broken batch on one bridge. The rename to Delta succeeded, then the bare label Role was ambiguous. Both agents inferred the correct ref from the error, sent just the Jules change and save, and verified Delta, Jules as Editor and Ada still Viewer. Each needed one failed call, one successful call and one independent verification. Neither requested a snapshot. The SDK tester found one sentence explaining ambiguity distracting. [Recovery transcripts](results/recovery.jsonl)

The [scripted probes](compare.cjs) start each case afresh with an edit before the disputed action and Save after it. Both final bridges rejected ambiguous labels, unavailable options, disabled edits, a string instead of a boolean and unknown refs. They retained the preceding edit and skipped Save. Both rejected a malformed step shape before applying anything. Both accepted a qualified role. See [initial measurements](results/before.json) and [first revision](results/after.json) and [latest replay](results/settings-current.json).

## Building a component

Two separate coding agents extended copies of the initial examples. Each added Digest frequency with three choices and a Product news switch, read both defaults, selected Monthly, enabled the switch and saved through the bridge. Both passed on their first build and action attempt. Neither changed the bridge.

- [Loom diff](results/author-loom.diff) added seven Silk lines and two host lines. The example supplied the syntax. The agent read the bridge source for the request format. It had to repeat field IDs in JavaScript and lowercase a display label. Stable values fix the latter. Repeated field bindings remain.
- [UI SDK diff](results/author-sdk.diff) added fourteen JSX lines. The agent reused the existing Picker and Switch and checked the installed agent docs. The draft object already covered saving new fields. This is an advantage of that app's state model.

The diffs document the original trial and predate the stable-value change. Line counts depend on the example and formatting. These tasks measured extension of an existing app. A [short Loom skill](../../skills/loom/SKILL.md) now points future agents at the examples and verification workflow. Its effect has not been measured.

## Settings bridge output after the first iteration

Compact UTF-8 JSON bytes from the direct browser API on the replayed tasks, excluding request and verification. The SDK includes additional actions, change history and state. On these tasks its richer reply did not reduce calls.

| Response | Loom | UI SDK |
| --- | ---: | ---: |
| Five-control snapshot | 585 | 646 |
| Five-step edit and save | 188 | 642 |
| Eight-control snapshot | 1,138 | 1,305 |
| Three-step team update | 125 | 492 |

UI SDK also supports item queries, popup actions and richer observation. Loom's prototype scans the current native controls. It has no paging, virtualization or asynchronous settlement contract. File sizes in the raw data include different rendering stacks, licenses and fixture code. Neither file nor JSON byte counts measure token cost, latency or general library performance.

## Initial study scope

Use the [run guide](README.md). The trials operated the HTML apps through a shared stdin harness. The MCP smoke test separately exercised discovery, snapshot and a qualified edit with save through the repository's Silk MCP executable on both fixtures. [Retained Loom](../retained/) was checked separately with five typed model updates, stale and disabled action handling, and the existing Silk suites. It was not in the browser comparison.

This is a small usability study. There was one subagent run per task and implementation, with explicit tool instructions. No timing, model-token measurement, statistical inference or comparison against screenshot automation was attempted.
