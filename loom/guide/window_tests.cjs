// The guide's window examples on WebGPU canvases (window.html running
// native/web.silk): each opens in Chromium at the size of its picture, gets
// the same input the shots give it, and the frame read back from the canvas
// texture is compared with the picture upstream's docs/shots draws
// (native/expected). Headless Chromium loses its WebGPU instance once a
// canvas is configured, so this runs with a window:
//   xvfb-run -a node loom/guide/window_tests.cjs direct|llvm
const { chromium } = require("playwright");
const { mount } = require("./local.cjs");
const { execFileSync } = require("node:child_process");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const dir = "build/wasm/" + (process.argv[2] || "direct") + "/guide/";
const expected = path.join(__dirname, "native/expected");
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), "guide-windows-"));

// Compares an RGBA frame with a picture as native/shots.py does: no channel
// may differ by more than 2.
function compare(name, frame) {
  const raw = path.join(scratch, name + ".rgba");
  fs.writeFileSync(raw, Buffer.from(frame.rgba));
  const script = `
import sys
from PIL import Image, ImageChops
raw, w, h, picture = sys.argv[1], int(sys.argv[2]), int(sys.argv[3]), sys.argv[4]
a = Image.frombytes("RGBA", (w, h), open(raw, "rb").read())
e = Image.open(picture).convert("RGBA")
if e.size != a.size:
    print(f"size {a.size} differs from {e.size}")
    sys.exit(0)
counts = ImageChops.difference(e, a).histogram()
over = sum(n for i, n in enumerate(counts) if i % 256 > 2)
print(f"{over}/{sum(counts)} channels differ by more than 2")
`;
  const out = execFileSync("python3", ["-c", script, raw, String(frame.width), String(frame.height),
    path.join(expected, name + ".png")], { encoding: "utf8" }).trim();
  console.log(`${name.padEnd(24)} ${out}`);
  return out.startsWith("0/");
}

async function open(browser, app, width, height) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2 });
  await mount(context, dir);
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", e => errors.push(e));
  // Every frame each window presents, read back from its canvas texture.
  await page.addInitScript(() => {
    window.frames = {};
    window.told = [];
    addEventListener("message", e => window.told.push(e.data));
    let given;
    Object.defineProperty(window, "loomGuide", { get: () => given, set: v => {
      given = v;
      for (const id of [1, 2]) v.presenter.watch(id, f => { window.frames[id] = { ...f, at: performance.now() }; });
    } });
  });
  await page.goto("https://guide.test/window.html?app=" + app);
  await page.waitForFunction(() => window.frames[1], null, { timeout: 20000 });
  return { context, page, errors };
}

// When window `id` last presented, to wait for a frame after an input.
async function stamp(page, id = 1) {
  return page.evaluate(i => window.frames[i]?.at ?? -1, id);
}

// The newest frame of window `id` once nothing new came for a while, and
// not before one newer than `after`.
async function settled(page, id = 1, after = -1) {
  await page.waitForFunction(([i, t]) => window.frames[i] && window.frames[i].at > t, [id, after], { timeout: 20000 });
  for (const start = Date.now(); Date.now() - start < 20000;) {
    const quiet = await page.evaluate(i => performance.now() - window.frames[i].at, id);
    if (quiet > 600) break;
    await page.waitForTimeout(100);
  }
  return page.evaluate(i => {
    const { width, height, rgba, error } = window.frames[i];
    if (error) throw new Error(error);
    return { width, height, rgba: Array.from(rgba) };
  }, id);
}

async function canvas(page, index = 0) {
  return page.locator("canvas").nth(index).boundingBox();
}

async function run() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || "/usr/bin/chromium",
    headless: process.env.WEBGPU_HEADLESS === "1",
    args: ["--enable-unsafe-webgpu", "--use-angle=swiftshader", "--enable-features=Vulkan"],
  });
  const failed = [];
  try {
    // Pictures the examples draw before any input.
    for (const [app, shot, width, height] of [
      ["tree", "tree-window", 400, 250], ["board", "native-board", 720, 460],
      ["album", "native-album", 640, 420], ["plans-sheet", "native-plans-sheet", 640, 150],
    ]) {
      const { context, page, errors } = await open(browser, app, width, height);
      if (!compare(shot, await settled(page))) failed.push(shot);
      assert.deepEqual(errors, []);
      await context.close();
    }

    // The counter after three clicks on "+".
    {
      const { context, page, errors } = await open(browser, "hello", 360, 160);
      await settled(page);
      const box = await canvas(page);
      const before = await stamp(page);
      for (let i = 0; i < 3; i++) await page.mouse.click(box.x + 142, box.y + 80);
      if (!compare("native-hello", await settled(page, 1, before))) failed.push("native-hello");
      assert.deepEqual(errors, []);
      await context.close();
    }

    // Pad: a note typed in, then the question its close button asks. The
    // window has a title bar above it, as the page gives it one.
    {
      const { context, page, errors } = await open(browser, "pad", 520, 330);
      await settled(page);
      const box = await canvas(page);
      assert.equal(Math.round(box.width), 520);
      assert.equal(Math.round(box.height), 300);
      let before = await stamp(page);
      await page.mouse.click(box.x + 260, box.y + 120);
      await page.keyboard.type("Tide tables for Thursday");
      if (!compare("native-pad", await settled(page, 1, before))) failed.push("native-pad");
      before = await stamp(page);
      await page.getByRole("button", { name: "Close Pad" }).click();
      const asking = await settled(page, 1, before);
      if (!compare("native-pad-closing", asking)) failed.push("native-pad-closing");
      assert.deepEqual(errors, []);
      await context.close();
    }

    // Swatches opens its preview as a second canvas, with a bar of its own,
    // and the frame is told how much taller it got. The preview follows the
    // chosen color, and its close button closes it.
    {
      const { context, page, errors } = await open(browser, "swatches", 320, 180);
      await settled(page);
      const box = await canvas(page);
      let before = await stamp(page);
      await page.mouse.click(box.x + 86, box.y + 104);
      await page.waitForFunction(() => document.querySelectorAll("canvas").length === 2, null, { timeout: 10000 });
      await settled(page, 2);
      await page.mouse.click(box.x + 165, box.y + 45);
      // The shot picks the color by message, so the pointer stays over the button.
      await page.mouse.move(box.x + 86, box.y + 104);
      if (!compare("native-swatches", await settled(page, 1, before))) failed.push("native-swatches");
      if (!compare("native-swatches-preview", await settled(page, 2))) failed.push("native-swatches-preview");
      assert.ok(await page.evaluate(() => window.told.some(t => t.silkLive === "extra")), "the frame is told to grow");
      await page.getByRole("button", { name: "Close Preview" }).click();
      await page.waitForFunction(() => document.querySelectorAll("canvas").length === 1, null, { timeout: 10000 });
      assert.deepEqual(errors, []);
      await context.close();
    }

    // The tree examples start and present.
    // The inbox draws too, though not as upstream does yet (min() widths).
    for (const [app, width] of [["card", 400], ["clicker", 400], ["field", 400], ["remote", 400], ["inbox-tailwind", 480]]) {
      const { context, page, errors } = await open(browser, app, width, 240);
      const frame = await settled(page);
      assert.equal(frame.width, width * 2, app);
      assert.ok(frame.rgba.some((v, i) => i % 4 !== 3 && v < 200), app + " draws something");
      assert.deepEqual(errors, []);
      await context.close();
    }
  } finally {
    await browser.close();
  }
  if (failed.length) throw new Error("frames differ from upstream's pictures: " + failed.join(", "));
  console.log("Guide window examples ran on WebGPU canvases:", dir);
}
run().catch(error => { console.error(error); process.exitCode = 1; });
