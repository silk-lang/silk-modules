// Use the original Silk client and browser worker. Route the example's
// requests in Playwright, with no external server or network dependency.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const dir = "build/wasm/" + (process.argv[2] || "direct");

function guestTests() {
  const wasm = new WebAssembly.Module(readFileSync(dir + "/loom-dom.wasm"));
  let payload = null;
  let writes = 0;
  let path;
  const { exports: guest } = new WebAssembly.Instance(wasm, { dom: {
    apply(at, size) {
      writes++;
      assert.equal(guest.silk_ui_close(t), -1);
      assert.equal(guest.silk_ui_call(t, 6, 0, 0, 0), -2);
      payload = Buffer.from(guest.memory.buffer, at, size);
    },
    navigate(at, size) { path = Buffer.from(guest.memory.buffer, at, size).toString(); },
    measure() { return 0; },
  } });
  let t = guest.silk_ui_open();
  const call = (op, a = 0, b = 0, c = 0) => guest.silk_ui_call(t, op, a, b, c);
  function put(value) {
    const bytes = Buffer.from(value);
    const ptr = call(1, bytes.length);
    assert.ok(ptr > 0);
    new Uint8Array(guest.memory.buffer, ptr, bytes.length).set(bytes);
    return bytes.length;
  }
  function post(name) { assert.equal(call(8, put(name)), 0); }
  function count(n) {
    assert.equal(payload[0], 7);
    assert.equal(payload.readUInt32LE(1), 5);
    assert.equal(payload.toString("utf8", 9), String(n));
  }
  assert.ok(t > 0);
  assert.equal(guest.silk_ui_open(), 0);
  assert.equal(guest.silk_ui_call(t + 1, 0, 0, 0, 0), -2);
  assert.equal(call(1, -1), -2);
  assert.equal(call(1, 1.1), -2);
  assert.equal(call(1, 1048577), -2);
  assert.equal(call(1, NaN), -2);
  assert.equal(call(7, put("/first")), 0);
  assert.equal(writes, 0);
  assert.equal(call(0, 800, 600, 2), 0);
  assert.equal(writes, 1);
  assert.equal(call(0, 800, 600, 2), -2);
  assert.equal(call(2, 1), -2);
  assert.equal(call(8, put("frame"), 4), -2);
  assert.equal(call(8, 5), -2);
  assert.equal(call(7, put([0xff])), -2);
  assert.equal(call(9, put(new Uint8Array(8))), 0);
  assert.equal(call(9, put([1, 0, 0, 0])), -2);
  const report = Buffer.alloc(36);
  report.writeUInt32LE(1, 0);
  report.writeUInt32LE(12, 4);
  report.writeFloatLE(120, 8);
  report.writeFloatLE(220, 12);
  report.writeUInt32LE(1, 24);
  report.writeUInt32LE(15, 28);
  report.writeFloatLE(32, 32);
  assert.equal(call(9, put(report)), 0);
  report.writeFloatLE(Infinity, 32);
  assert.equal(call(9, put(report)), -2);
  assert.equal(call(4, 1024, 768), 0);
  count(0);
  assert.equal(call(5), -1);
  assert.equal(call(6), 0);
  post("timer");
  assert.equal(call(5), 3);
  assert.equal(call(3, 3.2), 0);
  count(1);
  assert.equal(call(5), 4);
  post("timer");
  assert.equal(call(5), -1);
  post("frame");
  assert.equal(call(6), 1);
  assert.equal(call(3, 3.5, 1), 0);
  count(2);
  assert.equal(call(6), 0);
  post("navigate");
  assert.equal(path, "/counter");
  post("reset");
  count(0);
  for (let i = 0; i < 128; i++) post("increment");
  const heap = guest.silk_ui_heap();
  for (let i = 0; i < 10000; i++) post("increment");
  count(10128);
  assert.equal(guest.silk_ui_heap(), heap);
  assert.equal(guest.silk_ui_close(t), 0);
  assert.equal(call(0), -2);
  const old = t;
  t = guest.silk_ui_open();
  assert.ok(t && t !== old);
  assert.equal(call(0), 0);
  post("increment");
  count(1);
  assert.equal(guest.silk_ui_close(t), 0);
  console.log("Guest lifecycle, input validation, virtual reports, timer, frame, history and 10,000 steady-size updates passed");
}

async function browserTests() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    for (const mode of ["main", "worker", "ssr"]) {
      const page = await browser.newPage();
      const errors = [];
      page.on("pageerror", e => { errors.push(String(e)); console.error(e); });
      const html = readFileSync(dir + "/loom-dom.html", "utf8");
      const markup = mode === "ssr" ? execFileSync("build/wasm/loom-ssr", { encoding: "utf8" }) : "";
      await page.context().route("**/*", route => {
        const name = new URL(route.request().url()).pathname.slice(1);
        if (!name) return route.fulfill({ contentType: "text/html", body: html.replace(
          "</main>", markup + '</main><script>window.original=document.querySelector("button")</script>') });
        if (!["loom-dom.wasm", "app.css", "theme.css", "silk-ui-dom.js"].includes(name)) return route.abort();
        return route.fulfill({ path: dir + "/" + name });
      });
      page.setDefaultTimeout(5000);
      await page.goto("http://loom.test/" + (mode === "ssr" ? "" : "?worker=" + Number(mode === "worker")));
      await page.waitForFunction(() => window.app && app.mode);
      assert.equal(await page.evaluate(() => app.mode), mode === "worker" ? "worker" : "main");
      if (mode === "ssr") assert.ok(await page.evaluate(() => original && original === document.querySelector("button")));
      async function expect(n) {
        await page.waitForFunction(value => document.querySelector(".count")?.textContent === value, String(n));
      }
      await expect(0);
      assert.equal(await page.locator(".count").evaluate(el => getComputedStyle(el).color), "rgb(22, 78, 99)");
      await page.evaluate(() => { window.textNode = document.querySelector(".count").firstChild; });
      await page.getByText("+", { exact: true }).click();
      await expect(1);
      await page.getByText("-", { exact: true }).click();
      await expect(0);
      await page.getByText("-", { exact: true }).click();
      await expect(-1);
      await page.getByText("Reset", { exact: true }).click();
      await expect(0);
      await page.evaluate(() => app.post("increment"));
      await expect(1);
      await page.evaluate(() => app.post("frame"));
      await expect(2);
      await page.setViewportSize({ width: 900, height: 500 });
      await page.evaluate(() => app.post("navigate"));
      await page.waitForFunction(() => location.pathname === "/counter");
      assert.ok(await page.evaluate(() => textNode === document.querySelector(".count").firstChild));
      await page.evaluate(() => app.close());
      assert.deepEqual(errors, []);
      await page.close();
      console.log("Original browser host passed", mode);
    }
  } finally { await browser.close(); }
}

guestTests();
browserTests().catch(error => { console.error(error); process.exitCode = 1; });
