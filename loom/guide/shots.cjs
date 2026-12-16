// Port of silk-ui/docs/shots/src/main.silk. Drive the same Wasm programs
// as the live pages. Only the progress port is replaced for a fixed time.
const { chromium } = require("playwright");
const { mkdirSync, readFileSync, writeFileSync } = require("node:fs");
const path = require("node:path");
const assert = require("node:assert/strict");
const { mount } = require("./local.cjs");

const scenes = [
  ["tree-hello","badge",480,240], ["tree-card","card",400,240],
  ["tree-card-hover","card",400,240], ["tree-clicker","clicker",400,160],
  ["tree-field","field",400,170], ["tree-remote","remote",400,160],
  ["tree-window","tree",400,250], ["native-hello","hello",360,160],
  ["native-board","board",720,460], ["native-pad","pad",520,300],
  ["native-pad-closing","pad",520,300], ["native-swatches","swatches",320,180],
  ["native-swatches-preview","swatches",240,240], ["native-search","search",420,170],
  ["native-search-done","search",420,170], ["native-album","album",640,420],
  ["native-plans-sheet","plans-sheet",640,150], ["native-inbox-tailwind","inbox-tailwind",480,230]
];

async function shoot(browser, dir, out) {
  const c = await browser.newContext({ deviceScaleFactor: 2, colorScheme: "light" });
  await mount(c, dir);
  await c.addInitScript(() => {
    window.Worker = class {
      postMessage() {
        this.onmessage({ data: { name: "progress", value: 40 } });
        window.finishSearch = () => this.onmessage({ data: { name: "answer", value: 348513 } });
      }
      terminate() {}
    };
  });
  const errors = [];
  c.on("weberror", e => errors.push(e.error()));
  const p = await c.newPage();
  p.setDefaultTimeout(10000);
  const button = name => p.getByRole("button",{name,exact:true});
  mkdirSync(out, { recursive:true });
  let preview;
  for (const [name, app, width, height] of scenes) {
    let source = p;
    if (name === "native-swatches-preview") {
      source = preview;
      await source.setViewportSize({ width, height });
      assert.equal(await source.evaluate(() => document.body.style.backgroundColor), "rgb(29, 78, 216)");
    } else {
      await p.setViewportSize({ width, height });
      if (name !== "native-search-done" && name !== "native-pad-closing" && name !== "tree-card-hover") {
        await p.goto("https://guide.test/index.html?app=" + app);
        await p.waitForSelector("main > div");
        await p.addStyleTag({ content: "*{transition:none!important;animation:none!important}" });
      }
      await p.mouse.move(0,0);
      if (name === "tree-card-hover") await button("Refresh").hover();
      if (name === "tree-clicker") {
        for (let i=0;i<3;i++) await p.getByRole("button").click();
        await button("Clicked 3 times").waitFor();
      }
      if (name === "tree-field") {
        await p.getByLabel("Your name").fill("Grace");
        await p.getByText("Hello, Grace.").waitFor();
      }
      if (name === "tree-remote") await button("Send").click();
      if (name === "native-hello") for (let i=0;i<3;i++) await button("+").click();
      if (name === "native-pad") await p.getByTestId("note").fill("Tide tables for Thursday");
      if (name === "native-pad-closing") {
        await button("Close").click();
        await p.getByTestId("unsaved").waitFor();
        // Suppress the browser's dirty-tab warning when leaving the fixture.
        p.once("dialog", dialog => dialog.accept());
      }
      if (name === "native-swatches") {
        const opened = p.waitForEvent("popup");
        await button("Open preview").click();
        preview = await opened;
        await p.getByRole("radio").nth(2).click();
      }
      if (name === "native-search") {
        await button("Count them").click();
        await p.getByText("40%").waitFor();
      }
      if (name === "native-search-done") {
        await p.evaluate(() => window.finishSearch());
        await p.getByText("348513 primes").waitFor();
      }
      if (name === "native-album") await p.evaluate(() => Promise.all(Array.from(document.images, img => img.decode())));
    }
    await source.evaluate(() => document.fonts.ready);
    const png = await source.screenshot({ animations:"disabled", caret:"hide" });
    assert.equal(png.readUInt32BE(16),width*2);
    assert.equal(png.readUInt32BE(20),height*2);
    writeFileSync(path.join(out,name+".png"),png);
  }
  assert.notDeepEqual(readFileSync(path.join(out,"tree-card.png")), readFileSync(path.join(out,"tree-card-hover.png")));
  assert.deepEqual(errors,[]);
  await c.close();
  console.log("Generated " + scenes.length + " guide pictures at 2x in " + out);
}

module.exports = { scenes, shoot };
if (require.main === module) (async () => {
  const dir = "build/wasm/" + (process.argv[2] || "direct") + "/guide/";
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try { await shoot(browser,dir,process.argv[3] || dir+"shots"); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
