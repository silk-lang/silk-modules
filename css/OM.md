# CSSOM

`css.cssom` provides the borrowed stylesheet and declaration views used with
caller-owned storage. `css.om_sheet` provides an owned stylesheet when the host
needs live lists, asynchronous replacement, nested grouping objects and
detached rules. Both paths use the same single-rule parser.

Construct an owned sheet with `StyleSheet.make(allocator, id, constructed)`.
Keep rule IDs and `RuleList` handles across mutations. Reacquire references with
`rule` or `ruleMut` after mutation. Rule IDs are scoped to one sheet. The sheet
retains detached rules until it drops, so a retained grouping rule can still be
queried and edited. The list returned by `cssRules` follows the active root
rules. Use `rulesFor(ruleID)` to access child lists.

`loadResponse` accepts bytes, MIME and origin information supplied by a trusted
loader. MIME, network and decoding failures leave the current rules intact.
`beginReplace` locks constructed sheets until `cancelReplace` or
`finishReplace`. Resource failures release the lock and preserve old rule IDs.
The caller owns the allocator for the lifetime of the sheet.

`css.om_selector` validates selectors for CSSOM setters. The token-based API
accepts caller-owned lexer storage. Static matching is available as a separate
operation since dynamic states, pseudo-elements and unresolved nesting may be
valid without matching the current element.
