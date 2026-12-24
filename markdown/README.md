# Markdown fragments for Loom

Adapted from `silk-ui/docs/src/markdown.silk` and `prose.silk`. The block cursor borrows input and drops the original requirement that pages live for the lifetime of the program. Keep the source alive through parsing.

```silk
import markdown
import loom { Html }
import std.io
import std.mem.allocator { AllocRef }
import std.mem.system { SystemAllocator }

fn main() -> i32 {
  var sys = SystemAllocator.new()
  var a = AllocRef.from(&mut sys)
  var source: str = "# Hello\n\nSee [the example](example.html)."
  var ui = Html.make(a)
  ui.beginPage(markdown.titleOf(source), "", "")
  if (!markdown.render(a, &mut ui, source) || !ui.finish()) return 1
  io.println(ui.markup())
  return 0
}
```

The parser accepts ATX headings, paragraphs, triple-backtick fences, lists with two-space indentation, notes, leading-pipe tables, horizontal rules and `::name argument` directives. Use `markdown.Cursor.make(source).next()` on a mutable cursor to handle directives yourself. The built-in renderer displays them as text. It disambiguates heading IDs within each render, recognizes links, images, code, emphasis and strong spans, and routes text and URLs through Loom. Raw HTML is escaped. Check both return values before using output.

Use `renderHighlighted` instead of `render` for token spans in fenced code. Both functions render a fence's `title="..."` as an escaped caption. `listing` renders one highlighted block. The lexer recognizes the original Silk, Silk, JS, TS, HTML, JSON, TOML, YAML and shell (`sh`) using simple lexical rules. Other languages fall back to escaped plain code. Use Loom's theme or style the `token-keyword`, `token-type`, `token-call`, `token-text`, `token-comment` and `token-number` classes.

`excerpt(source, needle)` borrows the first matching declaration, preceding doc lines and its body using indentation. A missing needle returns the entire source. This helper targets the source layout of the docs site.

This is a small dialect. Inline markup is single-level, tables split at every pipe, lists nest up to 32 levels, and the site-specific interactive demos, screenshot directives, copy button and source resolver require an application host.
