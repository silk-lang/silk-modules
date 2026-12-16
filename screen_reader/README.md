# Screen reader for Vel

A portable reader model for [AccessKit](../accesskit/), adapted from [Silk's screen reader](https://github.com/silk-lang/modules/tree/f87d615/silk-ui/modules/screen_reader). It simulates NVDA, VoiceOver, JAWS, Narrator and Orca in tests and applications. The host chooses how to display or synthesize the queued speech.

Add `screen_reader = { path = "../screen_reader" }` and `accesskit = { path = "../accesskit" }` to a neighboring package's dependencies. Import `Reader`, `Flavor`, `Utterance`, `Kind` and `Command` from `screen_reader`.

1. Make a reader with `Reader.make(allocator, Flavor.Nvda)`. Send a full AccessKit update and then incremental updates via `reader.update(update)`. False indicates the consumer rejected an update.
2. Call `reader.key(key, code, modifiers, down)` on key press and release with DOM keyboard codes. Suppress application handling when the result is true. Check `takesText()` for accompanying text. Insert or Caps Lock is the reader key. Control+Alt also works. The reader handles browse and focus modes, quick navigation, line, word and character movement, table cells, and the searchable elements list or rotor.
3. For a panel or inspector, enumerate the 62 named commands with `commandAt`, `commandName`, `commandTitle` and `commandGroup`. Use `keyLabel` to format each flavor's shortcut and `perform` to run a command directly.
4. Drain speech and actions with `takeSpeech` and `takeRequests`, passing mutable vectors of `Utterance` and `accesskit.ActionRequest`. An empty interrupt stops playback. Call `spoken()` after speech finishes to advance continuous reading. The transcript in `history()` grows for the reader's lifetime. Check `quit` for an explicit quit command.

[Tests](tests.vel) port the four upstream reader tests, with the original 34-node shop page, five flavors, exact spoken phrases, keyboard navigation, activation target, focus changes, live updates and key labels. Run `vel run --target tests --backend=direct` here and repeat with `--backend=llvm`.

The model has no native speech engine. It groups overlapping text fragments by block, moves by UTF-8 scalar boundaries and uses whitespace-delimited words. Wrapped text, complex tables with merged cells or row groups, context-dependent speech, focus transitions and multi-run editing can differ from upstream. Updates rebuild the readable item list. Comparative performance against Silk has yet to be measured.
