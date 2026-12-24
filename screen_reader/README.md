# Screen reader for Silk

A portable reader model for [AccessKit](../accesskit/), adapted from [the original Silk's screen reader](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/screen_reader). It simulates NVDA, VoiceOver, JAWS, Narrator and Orca in tests and applications. The host chooses how to display or synthesize the queued speech.

Add `screen_reader = { path = "../screen_reader" }` and `accesskit = { path = "../accesskit" }` to a neighboring package's dependencies. Import `Reader`, `Flavor`, `Utterance`, `Kind` and `Command` from `screen_reader`.

1. Make a reader with `Reader.make(allocator, Flavor.Nvda)`. Send a full AccessKit update and then incremental updates via `reader.update(update)`. False indicates the consumer rejected an update.
2. Call `reader.key(key, code, modifiers, down)` on key press and release with DOM keyboard codes. Suppress application handling when the result is true. Check `takesText()` for accompanying text. Insert or Caps Lock is the reader key. Control+Alt also works. The reader handles browse and focus modes, quick navigation, line, word and character movement, table cells, and the searchable elements list or rotor.
3. For a panel or inspector, enumerate the 62 named commands with `commandAt`, `commandName`, `commandTitle` and `commandGroup`. Use `keyLabel` to format each flavor's shortcut and `perform` to run a command directly.
4. Drain speech and actions with `takeSpeech` and `takeRequests`, passing mutable vectors of `Utterance` and `accesskit.ActionRequest`. An empty interrupt stops playback. Call `spoken()` after speech finishes to advance continuous reading. The transcript in `history()` keeps the last 200 utterances, as upstream does. Check `quit` for an explicit quit command.
5. `document()` returns the AccessKit tree the reader keeps, and `buffer()` returns its `Document`: the readable items, lines, words and field infos built from that tree.

## What matches upstream

The port follows upstream `reader.silk`, `document.silk` and `flavor.silk` function by function. That includes accessible names from AccessKit's naming rules, password masking, field paths, line grouping, word starts, phrase order for every flavor, field enter and exit phrases, quick navigation, say all, activation (Focus, then Click), focus and state change speech, live regions, the elements list or rotor, table navigation with row headers, and ScrollIntoView requests.

## Tests

[tests.silk](tests.silk) ports the four upstream reader tests, with the original 34-node shop page, five flavors, exact spoken phrases, keyboard navigation, activation target, focus changes, live updates and key labels. It also runs [cases.silk](cases.silk): 16 scenarios over article, form, table, live region and grid pages, 674 steps in all. Each step's speech, action requests and mode were recorded from the original Silk reader and must match exactly.

Run `silk run --target tests --backend=direct` here and repeat with `--backend=llvm`. Add `-O3 --cfg allocChecks` to check for leaks.

To change the scenarios, edit [oracle/scenarios.py](oracle/scenarios.py) and follow the steps at the top of [oracle/gen.py](oracle/gen.py). They need an original Silk toolchain and a copy of the original Silk module outside this repository.

## Performance

Upstream rebuilds its document after every update, and so does this port. The Silk `Document` reuses its buffers between builds, and it finds a node's info or containing field in constant time, where upstream searches linearly.

[bench.silk](bench.silk) and [oracle/bench.silk](oracle/bench.silk) run the same work: a page of 500 sections (about 5,500 nodes), 200 updates that change a live status and move focus every tenth update, then 1,000 line moves, 200 quick navigation jumps and 20 elements list round trips. Both readers speak the same 1,261 utterances during navigation. Run `silk run --target bench --backend=llvm -O3`. For the original Silk, add a test that calls `benchmark()` and run `$ORIGINAL_SILK test --release --filter Benchmark`.

Times on one machine, in milliseconds:

| Phase | Original Silk release | Silk llvm -O3 | Silk direct -O3 |
| --- | --- | --- | --- |
| First update | 10 to 13 | 10 | 11 |
| 200 updates | 529 to 543 | 450 to 463 | 687 to 703 |
| Navigation | 35 to 39 | 1.6 | 2.0 |

About half of each Silk update is AccessKit's `Tree.update`, which rebuilds the whole tree snapshot. The other half is the document build.

## Differences

- Upstream takes the raw focus (the node an update names, before its active descendant) from AccessKit's consumer. The Silk AccessKit tree only reports the resolved focus, so the reader works out the raw focus from each update. This matches upstream for single trees. It has not been checked against upstream for grafted subtrees.
- Upstream reports added and changed nodes through the consumer's change handler. The Silk reader works out the same nodes, in the same order, by comparing each update with the tree before applying it. The scenarios check this for state changes, typed text, focus moves and live regions.
- The model has no native speech engine.
