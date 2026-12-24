# Tailwind CSS for Loom pages

This port follows SilkUI's [ui-tailwind](https://github.com/silk-lang/modules/tree/f87d6157f4d38a09894a14c2003acfd984765eb7/silk-ui/modules/tailwind) build helper and lock validation. It also provides a small offline generator for projects that only need common utility classes.

## Use the standalone package

Point a dependency in your project's `silk.toml` at this directory using a relative path.

```toml
[dependencies]
tailwind = { path = "../silk-modules/tailwind" }
```

Import the public API from `tailwind`. The [standalone example](example/) uses an alias named `tw`. Run `silk run` from that directory to print a utility sheet. The package has no dependency on Loom. Direct-file builds with the repository as `--root` retain the `tailwind`, `tailwind.cli`, `tailwind.lock` and `tailwind.utilities` import paths.

## Generate a utility sheet in Silk

Pass a whitespace-separated inventory of literal classes to `writeCSS`. Write the resulting bytes next to your HTML and reference that file with Loom's `beginPage(title, description, "app.css")`. Use the same class strings in `className`.

```silk
import tailwind { writeCSS }
import std.collections.bytes { ByteBuf }
import std.fs
import std.mem.allocator { AllocRef }

fn writeSheet(a: AllocRef) -> bool {
  var out = ByteBuf.new(a)
  var classes: str = "flex flex-col gap-3 md:flex-row px-4 text-slate-900 dark:text-white"
  match writeCSS(&mut out, classes) {
    .Ok(_) => {},
    .Err(_) => { return false },
  }
  return match fs.writeFileAtomic(a, "app.css", out.asBytes()) {
    .Ok(_) => true, .Err(_) => false,
  }
}
```

A call appends at most 256 distinct rules, returning their count. Base rules precede media variants. Equal-priority rules keep input order. Unsupported tokens, capacity errors or allocation failures restore the original buffer length. The inventory is explicit, so there is no source scanning in this mode.

[Supported utilities](utilities.silk) include common display, flex, grid, typography and box styles, integer spacing and sizing in quarter-rem units, and a compact sRGB palette. A token can combine one of `sm:`, `md:`, `lg:`, `xl:` with `dark:` and one of `hover:`, `focus:`, `focus-visible:`, `active:`, `disabled:`. The generated CSS targets browsers and uses escaped colons. Arbitrary values, project themes, plugins, Preflight and full Tailwind ordering require the CLI.

## Build with the Tailwind CLI

Use `import tailwind { Tailwind }` in a Silk task. Install `tailwindcss` and `@tailwindcss/cli` in the project beforehand. For a project in `web/`, put these directives in `web/input.css`.

```css
@import "tailwindcss" source(none);
@source "../loom/**/*.silk";
```

```silk
var processor = Tailwind.make("input.css", "app.css").within("web")
match processor.build(ctx.alloc) {
  .Ok(_) => {},
  .Err(_) => { return 1 },
}
```

The runner prefers the project's `node_modules/.bin/tailwindcss` with `--input`, `--output` and `--minify`. It passes arguments directly. Input and output paths resolve within the project directory.

For an already installed standalone executable use `processor.buildPinned(ctx.alloc, "/absolute/path/to/tailwindcss", "tailwind/tailwind.lock.json", "linux-x64")`. The lock path resolves from the task working directory. The supplied [upstream lock](tailwind.lock.json) pins official 4.3.5 standalone assets by SHA-256. The runner reads the binary and verifies its hash each time. Use trusted executable and lock locations. On Linux and macOS, if the local CLI is missing, `build` also looks for `tailwind.lock.json` in the project directory. Set `locked(file)` to change this path or `forPlatform(name)` to select an alternate asset such as `linux-x64-musl`. The project and lock must be trusted. The runner downloads missing official assets using curl over HTTPS, verifies SHA-256 before atomic installation in `$HOME/.silk/cache/tailwind`, then verifies the digest on every reuse. A mismatch fails the build.

`watch(alloc)` runs the minified build first and returns an owned `Watcher` for a second process using `--watch=always`. Keep the watcher alive while serving the site. Dropping it stops and reaps that process. Automatic npm package installation is outside this helper.

Run `silk task check tailwind both` from the repository root. Tests exercise lock validation, utility output and failure handling offline.
