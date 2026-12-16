const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const dir = "build/wasm/" + (process.argv[2] || "direct");

async function test() {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
    const errors = [];
    page.on("pageerror", e => { errors.push(String(e)); console.error(e); });
    let update = ".count {color: #008800}";
    await page.route("**/*", route => {
      const file = new URL(route.request().url()).pathname.slice(1) || "loom-canvas.html";
      if (file === "watch.css") return route.fulfill({ contentType: "text/css", body: update });
      if (!["loom-canvas.wasm", "loom-canvas.mjs", "loom-canvas.html", "app.css", "theme.css"].includes(file)) return route.abort();
      return route.fulfill({ path: dir + "/" + file });
    });
    page.setDefaultTimeout(5000);
    await page.goto("http://loom.test/");
    const count = async value => page.waitForFunction(v => window.app?.boxes.get(4)?.text === v, String(value));
    await count(0);
    assert.deepEqual(await page.evaluate(() => {
      const {x, y, width, height} = app.boxes.get(6);
      return [x, y, width, height, app.boxes.get(4).color, document.querySelector("canvas").width];
    }), [128, 16, 40, 34, 0x164e63ff, 1600]);
    await page.mouse.click(147, 30);
    await count(1);
    await page.waitForFunction(() => app.boxes.get(6).fill === 0xf2f5f5ff);
    assert.deepEqual(await page.evaluate(() => Array.from(
      document.querySelector("canvas").getContext("2d").getImageData(270, 54, 1, 1).data
    )), [242, 245, 245, 255]);
    await page.mouse.click(28, 27);
    await count(0);
    await page.keyboard.press("ArrowUp");
    await count(1);
    await page.mouse.click(207, 32);
    await count(0);
    await page.setViewportSize({ width: 480, height: 320 });
    await page.waitForFunction(() => app.boxes.get(1).width === 480);
    await page.evaluate(() => app.replace(1, ".count {color: #aabbcc}"));
    await page.waitForFunction(() => app.boxes.get(4).color === 0xaabbccff);
    await assert.rejects(page.evaluate(() => app.replace(1, Uint8Array.of(255,255), true)));
    await page.evaluate(() => app.invalidate());
    assert.equal(await page.evaluate(() => app.boxes.get(4).color), 0xaabbccff);
    await page.evaluate(async () => {
      app.close();
      const {mainWithRuntimeSheets} = await import("./loom-canvas.mjs");
      window.app = await mainWithRuntimeSheets({canvas: document.querySelector("canvas")}, [], "watch.css");
    });
    await page.waitForFunction(() => app.boxes.get(4).color === 0x008800ff);
    update = ".count {color: #111111}";
    await page.waitForFunction(() => app.boxes.get(4).color === 0x111111ff);
    await page.evaluate(() => app.close());
    assert.deepEqual(errors, []);
    console.log("Canvas guest, 2x rendering, pointer, keyboard, resize, sheet replacement and watch passed");
  } finally { await browser.close(); }
}

test().catch(error => { console.error(error); process.exitCode = 1; });
