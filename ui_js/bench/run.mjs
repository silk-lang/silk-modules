#!/usr/bin/env node
// Size, memory and startup of the same React app (app/Counter.jsx) on ui-js, Electron and
// Tauri, with a native tree window and Node as baselines. Linux and X11 only: the apps run
// under Xvfb, and XTest sends the clicks. See README.md for the method and what each
// number means.
//
//   node run.mjs [--app counter|starter] [--runs N] [--cold-runs N] [--only name,name] [--json out.json] [--markdown out.md]
//
// `--app starter` measures the starter page (examples/react-counter) instead: the same
// App.jsx on ui-js, in Electron and in Tauri, with no clicks; its CPU is while it animates.
//
// Build the targets first (README.md). A target whose files are missing is skipped.
import { startDisplay } from './x11.mjs';
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { gzipSync } from "node:zlib";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { performance } from "node:perf_hooks";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../..");
const output = join(repo, "build/js-bench");
const native = join(repo,"ui_js/node/window");

const args = process.argv.slice(2);
function option(name, fallback) {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : fallback;
}
const RUNS = Number(option("--runs", "5"));
const COLD_RUNS = Number(option("--cold-runs", "5"));
const ONLY = option("--only", "")?.split(",").filter(Boolean) ?? [];
const JSON_OUT = option("--json", "");
const MD_OUT = option("--markdown", "");
const APP = option("--app", "counter");
if (!Number.isInteger(RUNS) || RUNS<1 || !Number.isInteger(COLD_RUNS) || COLD_RUNS<0) throw new RangeError("Invalid trial count");
if (!["counter","starter"].includes(APP)) throw new TypeError("Expected --app counter or starter");
const CLICKS = 10;
const SETTLE_MS = 1500;
const IDLE_MS = 5000;
const TIMEOUT_MS = 30000;

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const median = (values) => {
  const sorted = values.filter((v) => v != null).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

// ---------------------------------------------------------------- targets

const silkBuild = (name) => {
  if (name==="ui-js-demo") return join(native,".silk-cache/out/window");
  if (name==="ui-js-bench-headless") return join(here,".silk-cache/out",name);
  return join(repo,".silk-cache/out",name);
};
const electronDir = process.env.ELECTRON_DIST ? resolve(process.env.ELECTRON_DIST) :
  join(output, "electron/node_modules/electron/dist");
const tauriBinary = join(output, "tauri/target/release/bench-counter-tauri");
const silkBundle = join(output, "dist/silk/app.js");
const webDist = join(output, "dist/web");

/** Everything a target ships: [label, path] (a directory counts with all its files). */
const counterTargets = [
  {
    name: "ui-js",
    label: "Silk UI (Node + React)",
    command: silkBuild("ui-js-demo"),
    args: [silkBundle],
    cwd: native,
    env: {},
    title: "Silk UI",
    ships: [["binary", silkBuild("ui-js-demo")], ["bundle", silkBundle]],

    bundle: silkBundle,
    interactive: true,
  },
  {
    name: "electron",
    label: "Electron + React DOM",
    command: join(electronDir, "electron"),
    // Root has no user namespace sandbox in a container; a desktop user keeps it.
    args: process.getuid?.() === 0 ? ["--no-sandbox", join(output, "electron")] : [join(output, "electron")],
    cwd: here,
    env: { NODE_OPTIONS: "" },
    title: "bench-counter",
    ships: [["electron", electronDir], ["app", join(output, "electron/main.cjs")], ["web", webDist]],
    bundle: join(webDist, "assets"),
    interactive: true,
  },
  {
    name: "tauri",
    label: "Tauri + React DOM",
    command: tauriBinary,
    args: [],
    cwd: here,
    env: {},
    title: "bench-counter",
    // The web files are compiled into the binary. WebKitGTK is a system library.
    ships: [["binary", tauriBinary]],
    system: ["libwebkit2gtk-4.1.so.0", "libjavascriptcoregtk-4.1.so.0"],
    interactive: true,
  },
  {
    name: "ui-js-headless",
    label: "Silk UI (Node, headless)",
    bundle: silkBundle,
    command: silkBuild("ui-js-bench-headless"),
    args: [silkBundle],
    cwd: repo,
    env: { NODE_OPTIONS:"--expose-gc" },
    title: null,
    ships: [["binary", silkBuild("ui-js-bench-headless")], ["bundle", silkBundle]],
    // It clicks itself (bench/headless): the same lines, no window, no GPU.
    scripted: true,
  },
  {
    name: "tree-window",
    label: "Native tree counter (no JS)",
    command: silkBuild("tree-window"),
    args: [],
    cwd: repo,
    env: { SILK_UI_TRACE_FRAMES: "1" },

    title: "Tree counter",
    // No JavaScript: the first frame is the first one presented.
    firstFrame: /^silk-ui: frame 1 presented/,
    ships: [["binary", silkBuild("tree-window")]],
    interactive: false,
  },
  {
    name: "node",
    label: "Node, empty script",
    command: process.execPath,
    args: ["-e", "console.log('bench: first frame'); setInterval(() => {}, 1000)"],
    cwd: here,
    env: { NODE_OPTIONS: "" },
    title: null,
    ships: [["binary", process.execPath]],
    interactive: false,
  },
];

const starter = resolve(option("--starter",join(output,"starter/js/examples/react-counter")));
const starterElectron = process.env.ELECTRON_DIST ? resolve(process.env.ELECTRON_DIST) :
  join(starter, "electron/node_modules/electron/dist");
const starterTauri = join(starter, "tauri/target/release/react-counter-tauri");
const starterFirstFrame = /^react starter: first frame/;

/** The starter page (examples/react-counter): one App.jsx, three hosts. */
const starterTargets = [
  {
    name: "ui-js",
    label: "Silk UI (Node + React)",
    command: silkBuild("ui-js-demo"),
    args: [join(starter, "dist/app.js")],
    cwd: native,
    env: {},
    title: "Silk UI",
    firstFrame: starterFirstFrame,
    ships: [["binary", silkBuild("ui-js-demo")], ["bundle", join(starter, "dist/app.js")]],
    bundle: join(starter, "dist/app.js"),
    interactive: false,
  },
  {
    name: "electron",
    label: "Electron + React DOM",
    command: join(starterElectron, "electron"),
    args: process.getuid?.() === 0 ? ["--no-sandbox", join(starter, "electron")] : [join(starter, "electron")],
    cwd: starter,
    env: { NODE_OPTIONS: "" },
    title: "Silk UI",
    firstFrame: starterFirstFrame,
    ships: [["electron", starterElectron], ["app", join(starter, "electron/main.cjs")], ["web", join(starter, "dist-web")]],
    bundle: join(starter, "dist-web/assets"),
    interactive: false,
  },
  {
    name: "tauri",
    label: "Tauri + React DOM",
    command: starterTauri,
    args: [],
    cwd: starter,
    env: {},
    title: "Silk UI",
    firstFrame: starterFirstFrame,
    ships: [["binary", starterTauri]],
    system: ["libwebkit2gtk-4.1.so.0", "libjavascriptcoregtk-4.1.so.0"],
    interactive: false,
  },
];

const targets = (APP === "starter" ? starterTargets : counterTargets)
  .filter(target => !ONLY.length || ONLY.includes(target.name));
for (const target of targets) if (target.name.startsWith("ui-js")) {
  target.ships.push(["node",process.execPath],["stylesheet",target.bundle.replace(/\.js$/, ".vcs")]);
  for (const script of ["runner.mjs","bridge.mjs","images.mjs","prelude.js","clipboard.js","webviews.mjs","retained.mjs","../core.js","../web/browser/forms.mjs","../web/browser/html.mjs","../web/browser/editing.mjs","../canvas/canvas2d.js"]) target.ships.push([script,join(native,"..",script)]);
  target.ships.push(target.scripted ? ["benchmark",join(here,"runner.mjs")] : ["window",join(native,"window.mjs")]);
}
if (!targets.length) throw new Error("No matching benchmark target");

// ---------------------------------------------------------------- files

function sizeOf(path) {
  if (!existsSync(path)) return null;
  const info = lstatSync(path);
  if (info.isSymbolicLink()) return 0;
  if (!info.isDirectory()) return info.size;
  let total = 0;
  for (const entry of readdirSync(path)) total += sizeOf(join(path, entry)) ?? 0;
  return total;
}

function filesOf(path, out = []) {
  const info = lstatSync(path);
  if (info.isDirectory()) for (const entry of readdirSync(path)) filesOf(join(path, entry), out);
  else if (info.isFile()) out.push(path);
  return out;
}

/** Sum of the gzip sizes of the shipped files (what a download would roughly be). */
function gzipSizeOf(paths) {
  let total = 0;
  for (const path of paths) {
    if (!existsSync(path)) continue;
    for (const file of filesOf(path)) total += gzipSync(readFileSync(file), { level: 6 }).length;
  }
  return total;
}

function strippedSizeOf(binary) {
  const dir = mkdtempSync(join(tmpdir(),"silk-strip-"));
  const copy = join(dir,"stripped");
  try {
    const r = spawnSync("strip", ["-o", copy, binary]);
    return r.status === 0 ? statSync(copy).size : null;
  } finally { rmSync(dir,{recursive:true,force:true}); }
}

function systemLibrarySize(names) {
  let total = 0;
  for (const name of names) {
    const r = spawnSync("sh", ["-c", `ldconfig -p | grep -m1 '${name}' | sed 's/.*=> //'`], { encoding: "utf8" });
    const path = r.stdout.trim();
    if (path) total += statSync(path).size;
  }
  return total;
}

// Request eviction only for the target files. Keep the system page cache intact.
function evict(target) {
  for (const [, path] of target.ships) {
    if (!existsSync(path)) continue;
    for (const file of filesOf(path)) spawnSync("dd", [`if=${file}`, "iflag=nocache", "count=0", "status=none"]);
  }
  return "app files";
}

// ---------------------------------------------------------------- processes

function children() {
  const map = new Map();
  for (const entry of readdirSync("/proc")) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const stat = readFileSync(`/proc/${entry}/stat`, "utf8");
      const ppid = Number(stat.slice(stat.lastIndexOf(")") + 2).split(" ")[1]);
      if (!map.has(ppid)) map.set(ppid, []);
      map.get(ppid).push(Number(entry));
    } catch {}
  }
  return map;
}

function tree(pid) {
  const map = children();
  const out = [];
  const walk = (p) => {
    out.push(p);
    for (const c of map.get(p) ?? []) walk(c);
  };
  walk(pid);
  return out;
}

function statusField(text, name) {
  const m = text.match(new RegExp(`^${name}:\\s+(\\d+) kB`, "m"));
  return m ? Number(m[1]) * 1024 : 0;
}

/** RSS, PSS and peak RSS summed over the process and its descendants. */
function memory(pid) {
  let rss = 0, pss = 0, peak = 0, count = 0;
  for (const p of tree(pid)) {
    try {
      const status = readFileSync(`/proc/${p}/status`, "utf8");
      rss += statusField(status, "VmRSS");
      peak += statusField(status, "VmHWM");
      const rollup = readFileSync(`/proc/${p}/smaps_rollup`, "utf8");
      const m = rollup.match(/^Pss:\s+(\d+) kB/m);
      if (m) pss += Number(m[1]) * 1024;
      count++;
    } catch {}
  }
  return { rss, pss, peak, processes: count };
}

const TICK = 100; // USER_HZ on Linux
function cpuSeconds(pid) {
  let ticks = 0;
  for (const p of tree(pid)) {
    try {
      const stat = readFileSync(`/proc/${p}/stat`, "utf8");
      const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
      ticks += Number(fields[11]) + Number(fields[12]);
    } catch {}
  }
  return ticks / TICK;
}

/** Starts a target and collects its output lines with their arrival times. */
function launch(target, env) {
  const start = performance.now();
  const child = spawn(target.command, target.args, {
    cwd: target.cwd,
    env: { ...process.env, UI_BENCH_QUICK:"0", ...env, ...target.env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: true,
  });
  const lines = [];
  const waiters = [];
  const feed = (stream) => {
    let rest = "";
    stream.setEncoding("utf8");
    stream.on("data", (chunk) => {
      const now = performance.now();
      rest += chunk;
      let i;
      while ((i = rest.indexOf("\n")) >= 0) {
        const text = rest.slice(0, i);
        rest = rest.slice(i + 1);
        const line = { text, time: now };
        lines.push(line);
        for (const w of [...waiters]) if (w.test(line)) w.done(line);
      }
    });
  };
  feed(child.stdout);
  feed(child.stderr);
  let exited = false;
  child.on("exit", () => {
    exited = true;
    for (const w of [...waiters]) w.done(null);
  });
  /** The first line matching `pattern` that arrived after `after` (ms, performance.now). */
  function wait(pattern, after = 0, timeout = TIMEOUT_MS) {
    const test = (line) => line.time >= after && pattern.test(line.text);
    const found = lines.find(test);
    if (found) return Promise.resolve(found);
    if (exited) return Promise.resolve(null);
    return new Promise((resolveLine) => {
      const w = {
        test,
        done: (line) => {
          clearTimeout(timer);
          waiters.splice(waiters.indexOf(w), 1);
          resolveLine(line);
        },
      };
      const timer = setTimeout(() => w.done(null), timeout);
      waiters.push(w);
    });
  }
  async function stop() {
    if (exited) return;
    try { process.kill(-child.pid, "SIGTERM"); } catch {}
    for (let i = 0; i < 20 && !exited; i++) await sleep(100);
    if (!exited) try { process.kill(-child.pid, "SIGKILL"); } catch {}
    for (let i = 0; i < 20 && !exited; i++) await sleep(100);
  }
  return { child, start, lines, wait, stop };
}

/** One XTest connection for lookup and all clicks in a trial. */
function pointer() {
  const child = spawn("python3", ["-I", join(here, "xinput.py")], { stdio: ["pipe", "pipe", "inherit"], env: process.env });
  child.stdout.setEncoding("utf8");
  let pending;
  let closed=false;
  child.stdout.on("data", chunk=>pending?.(chunk.trim()));
  const stop=()=>{ closed=true; pending?.(null); };
  child.on("exit",stop);
  child.on("error",stop);
  child.stdin.on("error",stop);
  return {
    async send(command) {
      if (closed) throw new Error("XTest client stopped");
      const reply=await new Promise(done=>{
        pending=done;
        child.stdin.write(command+"\n");
      });
      if (reply===null) throw new Error("XTest client stopped");
      return reply;
    },
    close() { child.stdin.end(); },
  };
}

// ---------------------------------------------------------------- one run

async function measure(target, cold, env = {}) {
  const result = { cold };
  if (cold) result.evicted = evict(target);
  const app = launch(target, env);
  let input;
  try {
  const first = await app.wait(target.firstFrame ?? /^bench: first frame/);
  if (!first) {
    await app.stop();
    throw new Error(`${target.name} never reported its first frame:\n${app.lines.map((l) => l.text).join("\n")}`);
  }
  result.firstFrameJs = first.time - app.start;
  const presented = await app.wait(/^silk-ui: frame 1 presented/, 0, target.env.SILK_UI_TRACE_FRAMES ? TIMEOUT_MS : 1);
  if (presented) {
    result.firstFramePresented = presented.time - app.start;
    // Where the window host's startup goes (SILK_UI_TRACE_FRAMES lines).
    result.phases = {};
    for (const [key, pattern] of [["hostStarted", /^silk-ui: host started/], ["windowOpen", /^silk-ui: window open/], ["gpuReady", /^silk-ui: gpu ready/], ["firstSubmitted", /^silk-ui: frame 1 submitted/]]) {
      const line = app.lines.find((l) => pattern.test(l.text));
      if (line) result.phases[key] = line.time - app.start;
    }
  }

  await sleep(SETTLE_MS);
  result.idle = memory(app.child.pid);

  // Idle CPU, as a share of one core, with nothing happening in the app.
  const cpu0 = cpuSeconds(app.child.pid);
  await sleep(IDLE_MS);
  result.idleCpu = (cpuSeconds(app.child.pid) - cpu0) / (IDLE_MS / 1000);

  if (target.scripted) {
    // The app clicks itself and times each step in process (bench/headless).
    const took = (pattern) => app.lines.filter((l) => pattern.test(l.text)).map((l) => Number(l.text.match(/took ([\d.e+-]+) ms/)[1]));
    const last = await app.wait(new RegExp(`^bench: click ${CLICKS}$`), 0);
    if (!last) throw new Error(`${target.name}: the clicks were not reported`);
    result.afterClicks = memory(app.child.pid);
    const rows = await app.wait(/^bench: rows took/, 0);
    if (!rows) throw new Error(`${target.name}: the rows were not reported`);
    result.clickToFrameJs = median(took(/^bench: click took/));
    result.rowsToFrameJs = took(/^bench: rows took/)[0];
    result.firstFrameInProcess = took(/^bench: first frame took/)[0];
    const split = app.lines.find((l) => l.text.startsWith("bench: split"));
    if (split) {
      const [, js, apply, frame] = split.text.match(/js=([\d.e+-]+) apply=([\d.e+-]+) frame=([\d.e+-]+)/).map(Number);
      result.split = { js, apply, frame };
    }
    await sleep(SETTLE_MS);
    result.afterRows = memory(app.child.pid);
  } else if (target.interactive) {
    input = pointer();
    for (let i=0; await input.send("find "+target.title)!=="ok"; i++) {
      if (i===49) throw new Error(`${target.name}: no window named ${target.title}`);
      await sleep(100);
    }
    await input.send("move 110 50");
    await sleep(300);
    const latencies = [];
    const presents = [];
    for (let k = 1; k <= CLICKS; k++) {
      const before = performance.now();
      await input.send("click");
      const line = await app.wait(new RegExp(`^bench: click ${k}$`), before);
      if (!line) throw new Error(`${target.name}: click ${k} was not reported`);
      latencies.push(line.time - before);
      const shown = target.env.SILK_UI_TRACE_FRAMES ? await app.wait(/^silk-ui: frame \d+ presented/, before, 1000) : null;
      if (shown) presents.push(shown.time - before);
      await sleep(150);
    }
    result.clickToFrameJs = median(latencies);
    if (presents.length) result.clickToPresent = median(presents);
    result.afterClicks = memory(app.child.pid);

    // 1,000 rows: React work, layout and text for a thousand nodes in one commit.
    await input.send("move 290 50");
    await sleep(300);
    const before = performance.now();
    await input.send("click");
    const rows = await app.wait(/^bench: rows 1000$/, before);
    if (!rows) throw new Error(`${target.name}: the rows were not reported`);
    result.rowsToFrameJs = rows.time - before;
    await sleep(SETTLE_MS);
    result.afterRows = memory(app.child.pid);
  }
  return result;
  } finally { input?.close(); await app.stop(); }
}

// ---------------------------------------------------------------- main

function sizes(target) {
  const out = {};
  const binary = target.ships[0][1];
  out.shipped = target.ships.reduce((sum, [, path]) => sum + (sizeOf(path) ?? 0), 0);
  out.gzip = gzipSizeOf(target.ships.map(([, path]) => path));
  if (statSync(binary).isFile()) {
    out.binary = statSync(binary).size;
    out.stripped = strippedSizeOf(binary);
  }
  if (target.system) out.system = systemLibrarySize(target.system);
  if (target.bundle) {
    out.bundle = sizeOf(target.bundle);
    out.bundleGzip = gzipSizeOf([target.bundle]);
  }
  return out;
}

async function main() {
  const display = targets.some(t => t.title && existsSync(t.command)) ? await startDisplay() : null;
  const report = { app: APP, date: new Date().toISOString(), host: hostInfo(), runs: RUNS, coldRuns: COLD_RUNS, targets: [] };
  try {
    for (const target of targets) {
      if (ONLY.length && !ONLY.includes(target.name)) continue;
      if (!existsSync(target.command)) {
        console.error(`skipping ${target.name}: ${target.command} is not built`);
        continue;
      }
      console.error(`measuring ${target.name}`);
      // Cold runs first, each after requesting eviction of the shipped files, then the warm ones.
      const cold = [];
      for (let i = 0; i < COLD_RUNS; i++) {
        cold.push(await measure(target, true));
        process.stderr.write("c");
      }
      // A first launch: cold, and the window host's GPU cache (translated shaders, pipelines)
      // empty. Mesa's own shader cache stays.
      const first = [];
      for (let i = 0; target.gpuCache && i < COLD_RUNS; i++) {
        const empty = mkdtempSync(join(tmpdir(), "silk-ui-gpu-"));
        first.push(await measure(target, true, { SILK_UI_GPU_CACHE: empty }));
        rmSync(empty, { recursive: true, force: true });
        process.stderr.write("f");
      }
      const warm = [];
      for (let i = 0; i < RUNS; i++) {
        warm.push(await measure(target, false));
        process.stderr.write(".");
      }
      process.stderr.write("\n");
      report.targets.push({ name: target.name, label: target.label, sizes: sizes(target), cold: { ...summarize(cold), evicted: cold[0]?.evicted, runs: cold.map((r) => r.firstFrameJs) }, first: first.length ? summarize(first) : null, warm: summarize(warm) });
    }
  } finally {
    display?.kill();
  }
  if (!report.targets.length) throw new Error("No requested benchmark target is built");
  const markdown = table(report);
  console.log(markdown);
  if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify(report, null, 2) + "\n");
  if (MD_OUT) writeFileSync(MD_OUT, markdown + "\n");
}

/** The median of each number over the warm runs. */
function summarize(runs) {
  if (!runs.length) return {};
  const pick = (path) => median(runs.map((r) => path.split(".").reduce((v, k) => v?.[k], r)));
  const out = {};
  for (const key of ["firstFrameJs", "firstFramePresented", "firstFrameInProcess", "phases.hostStarted", "phases.windowOpen", "phases.gpuReady", "phases.firstSubmitted", "split.js", "split.apply", "split.frame", "idleCpu", "clickToFrameJs", "clickToPresent", "rowsToFrameJs"]) out[key] = pick(key);
  for (const phase of ["idle", "afterClicks", "afterRows"]) {
    if (runs[0][phase] == null) continue;
    out[phase] = {};
    for (const key of ["rss", "pss", "peak", "processes"]) out[phase][key] = pick(`${phase}.${key}`);
  }
  return out;
}

function hostInfo() {
  const cpu = (readFileSync("/proc/cpuinfo", "utf8").match(/^model name\s*:\s*(.*)$/m) ?? [])[1];
  const vulkan = spawnSync("sh", ["-c", "vulkaninfo --summary 2>/dev/null | grep -m1 deviceName"], { encoding: "utf8" }).stdout.trim();
  return { cpu, cores: readdirSync("/sys/devices/system/cpu").filter((d) => /^cpu\d+$/.test(d)).length, kernel: readFileSync("/proc/sys/kernel/osrelease", "utf8").trim(), vulkan: vulkan.replace(/.*=\s*/, "") || null };
}

const MB = (bytes) => (bytes == null ? "" : (bytes / 1e6).toFixed(1));
const MS = (ms) => (ms == null ? "" : ms < 10 ? ms.toFixed(1) : ms.toFixed(0));

function table(report) {
  const rows = report.targets;
  const head = (cells) => `| ${cells.join(" | ")} |\n|${cells.map(() => "---").join("|")}|`;
  const line = (cells) => `| ${cells.join(" | ")} |`;
  const evicted = "file eviction requested";
  const count = report.runs===1 ? "1 warm run" : report.runs+" warm runs";
  const cold = report.coldRuns ? " + "+report.coldRuns+" cold ("+evicted+" before each)" : "";
  let out = `Measured ${report.date.slice(0, 16)}Z on ${report.host.cpu} (${report.host.cores} cores), medians of ${count}${cold}.\n\n`;
  out += "Size (MB)\n\n";
  out += head(["", "shipped", "gzip", "binary", "stripped", "JS bundle (gzip)", "system libs"]) + "\n";
  for (const t of rows) {
    const s = t.sizes;
    out += line([t.label, MB(s.shipped), MB(s.gzip), MB(s.binary), MB(s.stripped), s.bundle ? `${MB(s.bundle)} (${MB(s.bundleGzip)})` : "", MB(s.system)]) + "\n";
  }
  if (report.app === "starter") return out + starterTables(rows, head, line);
  out += "\nStartup and input (ms)\n\n";
  out += head(["", "first launch first frame", "cold first frame", "warm first frame", "warm first frame presented", "click to frame", "click to presented", "1000 rows to frame"]) + "\n";
  for (const t of rows) {
    out += line([t.label, MS(t.first?.firstFrameJs), MS(t.cold.firstFrameJs), MS(t.warm.firstFrameJs), MS(t.warm.firstFramePresented), MS(t.warm.clickToFrameJs), MS(t.warm.clickToPresent), MS(t.warm.rowsToFrameJs)]) + "\n";
  }
  const traced = rows.filter((t) => t.warm["phases.windowOpen"] != null);
  if (traced.length) {
    out += "\nWhere a tree window's warm startup goes (ms since launch)\n\n";
    out += head(["", "window host started", "window open", "GPU device ready", "frame 1 submitted", "frame 1 presented"]) + "\n";
    for (const t of traced) {
      const w = t.warm;
      out += line([t.label, MS(w["phases.hostStarted"]), MS(w["phases.windowOpen"]), MS(w["phases.gpuReady"]), MS(w["phases.firstSubmitted"]), MS(w.firstFramePresented)]) + "\n";
    }
  }
  const split = rows.find((t) => t.warm["split.js"] != null);
  if (split) {
    const w = split.warm;
    out += `\nFor 1000 headless rows, JavaScript and React commit took ${MS(w["split.js"])} ms, mutation application ${MS(w["split.apply"])} ms and layout ${MS(w["split.frame"])} ms.\n`;
  }
  out += "\nMemory (MB, all processes of the app) and idle CPU\n\n";
  out += head(["", "processes", "idle RSS", "idle PSS", "after clicks PSS", "after 1000 rows PSS", "peak RSS", "idle CPU %"]) + "\n";
  for (const t of rows) {
    const w = t.warm;
    const peak = w.afterRows?.peak ?? w.afterClicks?.peak ?? w.idle.peak;
    out += line([t.label, w.idle.processes, MB(w.idle.rss), MB(w.idle.pss), MB(w.afterClicks?.pss), MB(w.afterRows?.pss), MB(peak), (w.idleCpu * 100).toFixed(1)]) + "\n";
  }
  return out;
}

// The starter page has no clicks, and it animates all the time: its CPU is while animating.
function starterTables(rows, head, line) {
  let out = "\nStartup (ms)\n\n";
  out += head(["", "first launch first frame", "cold first frame", "warm first frame", "warm first frame presented"]) + "\n";
  for (const t of rows) out += line([t.label, MS(t.first?.firstFrameJs), MS(t.cold.firstFrameJs), MS(t.warm.firstFrameJs), MS(t.warm.firstFramePresented)]) + "\n";
  out += "\nMemory (MB, all processes of the app, 1.5 s after the first frame) and CPU while the page animates\n\n";
  out += head(["", "processes", "RSS", "PSS", "peak RSS", "CPU % of one core"]) + "\n";
  for (const t of rows) {
    const w = t.warm;
    out += line([t.label, w.idle.processes, MB(w.idle.rss), MB(w.idle.pss), MB(w.idle.peak), (w.idleCpu * 100).toFixed(1)]) + "\n";
  }
  return out;
}

main().catch((error) => {
  console.error(error.stack ?? String(error));
  process.exit(1);
});
