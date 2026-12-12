# Markdown fragments for Loom

Adapted from `silk-ui/docs/src/markdown.silk` and `prose.silk`. The block cursor borrows input and drops the original requirement that pages live for the lifetime of the program. Keep the source alive through parsing.

```vel
import markdown
import loom { Html }
import std.io
import std.mem.allocator { AllocRef }
import std.mem.system { SystemAllocator }

fn main() -> i32 {
  sys := SystemAllocator.new();
  a := AllocRef.from(&mut sys);
  source: str = "# Hello\n\nSee [the example](example.html).";
  ui := Html.make(a);
  ui.beginPage(markdown.titleOf(source), "", "");
  if (!markdown.render(a, &mut ui, source) || !ui.finish()) return 1;
  io.println(ui.markup());
  return 0;
}
```

The parser accepts ATX headings, paragraphs, triple-backtick fences, lists with two-space indentation, notes, leading-pipe tables, horizontal rules and `::name argument` directives. Use `markdown.Cursor.make(source).next()` on a mutable cursor to handle directives yourself. The built-in renderer displays them as text. It disambiguates heading IDs within each render, recognizes links, images, code, emphasis and strong spans, and routes text and URLs through Loom. Raw HTML is escaped. Check both return values before using output.

This is a small dialect. Inline markup is single-level, tables split at every pipe, lists nest up to 32 levels, and code blocks carry the language class without syntax highlighting.
