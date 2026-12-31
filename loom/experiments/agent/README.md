# Agent examples and comparison

Read the [Loom guide](../../AGENT_GUIDE.md) for the public API, the [retained guide](../retained/) for typed actions, and [results](RESULTS.md) for the experiments. This directory contains the runnable fixtures and test harnesses.

## Run the comparison

Use Node 22 or newer, npm and Chromium. The repository launcher fetches Silk 11966 for Linux x86-64 or Apple Silicon macOS. From this directory run

```sh
npm ci
npm --prefix sdk ci
npm run build
npm run check
npm run compare
```

Set `CHROMIUM` to the browser executable if it differs from `/usr/bin/chromium`. The generated pages work without a backend. Open `build/loom-agent/guide.html` to run six editable requests on a release queue or `build/loom-agent/lab.html` from the repository root for both live apps, or serve that directory locally. Each app keeps a draft and the last saved record in memory. Reloading resets both. Nothing is sent to a remote service. The standalone Loom pages are `settings.html`, `team.html` and `queue.html`. The comparator is `sdk/sdk.html` in this directory. Use `?team=1` for the additional fields. The UI SDK queue is `sdk/queue.html`.

To generate only the Loom pages, run `node build.mjs`. No npm install is needed for this step.

## Reproduce a trial

Run `node trial.cjs loom-team` and enter one line at a time. Other variants are `loom-settings`, `sdk-settings`, `sdk-team`, `loom-queue` and `sdk-queue`. A second CLI argument names an optional JSONL trace. The browser receives the local HTML through Playwright routing. No HTTP listener is needed.

```jsonl
snapshot
{"steps":[{"ref":"Jules Park > Role","action":"setValue","args":["editor"]},{"ref":"Save changes","action":"press"}]}
saved
quit
```

`saved` reads the application's independent record for evaluation. The queue also accepts `archived` and `{"query":{"within":"Owner","text":"0987"}}`. These record checks are local to the test runner.

## Try the repository's MCP client

Build `silk build --target ui-inspect-mcp` from the checkout root with the repository's CI release 11707-89fe9cefcced and matching standard library. Then from this directory run

```sh
node mcp.cjs loom-team
```

This is an MCP **stdio** process. Use the same command as an MCP server configuration with an absolute path to `mcp.cjs`. The adapter starts a fresh local Chromium fixture and connects the unmodified Silk MCP executable through a private temporary Unix socket. It advertises the three extension tools below. The 28 built-in inspector tools are still listed by that executable and are unsupported by the HTML fixture. This adapter does not control arbitrary pages or attach to the retained demo.

```jsonl
{"jsonrpc":"2.0","id":1,"method":"tools/list"}
{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"agent_snapshot","arguments":{}}}
{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"agent_query","arguments":{"within":"Jules Park > Role","text":"Editor"}}}
{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"agent_act","arguments":{"steps":[{"ref":"Jules Park > Role","action":"setValue","args":["editor"]},{"ref":"Save changes","action":"press"}]}}}
```
