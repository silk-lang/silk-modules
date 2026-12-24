const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");
const dir = "build/wasm/" + (process.argv[2] || "direct") + "/guide/";
const { mount } = require("./local.cjs");
function guestTest() {
  const wasm = new WebAssembly.Module(readFileSync(dir + "guide.wasm"));
  const { exports: g } = new WebAssembly.Instance(wasm);
  let count = 0;
  for (let i = 0; i < 100; i++) count += g.prime_segment(i);
  assert.equal(count, 348513);
  assert.equal(g.prime_segment(100), 0);
  assert.equal(g.open_guide(255), -1);
  assert.equal(g.open_guide(0), 0);
  assert.equal(g.open_guide(0), -1);
  assert.equal(g.guide_action(1, 1048577, 0, 0), -1);
  const bytes = new Uint8Array(g.memory.buffer, g.guide_input(), 64);
  bytes.set([255]);
  assert.equal(g.guide_action(1, 0, 0, 0), -1);
  bytes.set(Buffer.from("like"));
  const loop = n => { for (let i = 0; i < n; i++) assert.equal(g.guide_action(4, 0, 0, 0), 1); };
  loop(10);
  const used = g.guide_heap();
  loop(1000);
  assert.equal(g.guide_heap(), used);
  g.close_guide();
  assert.equal(g.guide_action(4, 0, 0, 0), -1);
  assert.equal(g.open_guide(1), 0);
  g.close_guide();
  console.log("Guide module checks passed, 348513 primes, stable heap across 1000 Album updates");
}

async function test(browser) {
  const context = await browser.newContext({ viewport: { width: 640, height: 420 } });
  const errors = [];
  context.on("weberror", e => errors.push(e.error()));
  await mount(context,dir);
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  const button = name => p.getByRole("button", { name, exact: true });
  const id = name => p.getByTestId(name);
  const open = async name => {
    await p.goto("https://guide.test/index.html?app=" + name);
    await p.waitForSelector("main > div");
  };
  await open("album");
  const photos = id("photos").getByRole("button");
  assert.equal(await photos.count(), 12);
  assert.equal(await id("open").getAttribute("alt"), "Moonrise");
  assert.equal(await id("liked-only").innerText(), "2");
  await p.waitForFunction(() => [...document.images].every(i => i.complete && i.naturalWidth === 160 && i.naturalHeight === 120));
  await p.evaluate(() => document.fonts.ready);
  assert.equal(await p.evaluate(() => [...document.fonts].filter(f => f.status === "loaded").length), 2);
  const identity = await button("Moonrise").elementHandle();
  await id("query").fill("MO");
  assert.equal(await photos.count(), 1);
  assert(await identity.evaluate(el => el.isConnected));
  await id("query").fill("");
  await button("Dusk").click();
  await button("Like").click();
  await id("liked-only").click();
  assert.equal(await photos.count(), 3);
  assert.equal(await id("liked-only").getAttribute("aria-checked"), "true");
  await button("Lagoon").click();
  assert.equal(await id("open").getAttribute("src"), "photos/lagoon.png");
  await button("Unlike").click();
  assert.equal(await photos.count(), 2);
  await id("query").fill("zzz");
  await p.getByText("No photos match.").waitFor();
  await p.setViewportSize({ width: 320, height: 640 });
  assert(await p.evaluate(() => document.documentElement.scrollWidth <= 320));
  await p.setViewportSize({ width: 640, height: 420 });
  console.log("Album assets, fonts, search, likes, selection and keyed thumbnail identity passed");

  await open("dice");
  await p.evaluate(() => { crypto.getRandomValues = a => a.fill(3); });
  await button("Roll").click();
  assert.equal(await id("face").getAttribute("aria-label"), "Four");
  await button("Roll 50").click();
  assert.equal(await id("rolls").innerText(), "51");
  assert.equal(await p.locator(".tally > small").innerText(), "51 rolls, average 4.0");
  assert.equal(await p.locator(".current").evaluate(el => el.style.height), "72px");

  await open("search");
  await p.evaluate(() => {
    document.querySelector("[data-action=start]").click();
    document.querySelector("[data-action=cancel]").click();
  });
  assert.equal(await id("progress").count(), 0);
  await button("Count them").click();
  await id("found").waitFor();
  assert.equal(await id("found").innerText(), "348513 primes");
  console.log("Dice and cancellable Silk worker passed");

  await open("hello");
  await button("-").click();
  assert.equal(await id("count").innerText(), "-1");
  await button("+").click();
  await button("+").click();
  assert.equal(await id("count").innerText(), "1");
  await button("Reset").click();
  assert.equal(await id("count").innerText(), "0");

  await open("swatches");
  const popup = p.waitForEvent("popup");
  await button("Open preview").click();
  const child = await popup;
  assert.equal(await child.getByTestId("preview").innerText(), "One model, two windows");
  await p.getByRole("radio").nth(2).click();
  assert.equal(await child.evaluate(() => document.body.style.backgroundColor), "rgb(29, 78, 216)");
  await child.close();
  await button("Open preview").waitFor();
  console.log("Hello and two-window Swatches passed");

  await open("pad");
  await p.evaluate(() => {
    // OneFile and dialog answers follow docs/tests/src/native.silk.
    window.showSaveFilePicker = async ({ suggestedName }) => {
      if (suggestedName !== "note.txt") throw Error("name");
      return { createWritable: async () => ({ write: async text => { window.saved = text; }, close: async () => {} }) };
    };
    window.showOpenFilePicker = async () => { throw new DOMException("cancel", "AbortError"); };
    Object.defineProperty(navigator, "clipboard", {value: {writeText: async text => {window.copied = text;}}});
  });
  await p.emulateMedia({ colorScheme: "dark" });
  await p.waitForSelector(".pad.dark");
  await id("note").fill("two words");
  assert.equal(await p.title(), "Pad (edited)");
  await id("note").press("End");
  await id("note").press("z");
  await id("note").press("Control+z");
  assert.equal(await id("note").inputValue(), "two words");
  await button("Close").click();
  await id("unsaved").waitFor();
  await button("Keep editing").click();
  await id("unsaved").waitFor({ state: "hidden" });
  await button("Save As…").click();
  assert.equal(await p.evaluate(() => window.saved), "two words");
  assert.equal(await p.title(), "Pad");
  await button("Open…").click();
  assert.equal(await id("status").innerText(), "Cancelled");
  await button("New").click();
  assert.equal(await id("note").inputValue(), "");
  await p.evaluate(() => {
    window.showOpenFilePicker = async () => [{ getFile: async () => new File([window.saved], "note.txt") }];
  });
  await button("Open…").click();
  await p.getByText("Opened").waitFor();
  assert.equal(await id("note").inputValue(), "two words");
  await button("Copy Note").click();
  assert.equal(await p.evaluate(() => window.copied), "two words");
  await id("note").fill("你好\n\n</textarea>");
  await p.evaluate(() => {
    window.showSaveFilePicker = async () => { throw new Error("Write failed"); };
  });
  await id("note").press("Control+Shift+s");
  assert.equal(await id("status").innerText(), "Could not save the note");
  assert.equal(await p.title(), "Pad (edited)");
  await button("Close").click();
  await button("Discard and close").click();
  assert.deepEqual(errors, []);
  console.log("Pad appearance, dialogs, copy, undo, failed write and close guard passed");
  await context.close();
}

(async () => {
  guestTest();
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try { await test(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
