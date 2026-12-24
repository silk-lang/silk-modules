// Exercise the actual original Silk page implementation with output from Silk.
// Usage is documented in README.md. Playwright and Chromium are test-only.
const assert = require("node:assert/strict");
const { execFileSync } = require("node:child_process");
const { readFileSync } = require("node:fs");
const { chromium } = require("playwright");

async function main() {
  const [, , executable, client] = process.argv;
  const source = readFileSync(client, "utf8");
  const output = execFileSync(executable, { input: Buffer.alloc(0) });
  const n = output.readUInt32LE(0);
  const markup = output.subarray(4, n + 4).toString("utf8");
  const initial = Array.from(output.subarray(n + 4));
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage();
    await page.setContent('<div id="app">' + markup + '</div>');
    // Expose the private Page class for this test only.
    await page.addScriptTag({ type: "module", content: source + "\nglobalThis.SilkPage = Page;" });
    await page.waitForFunction(() => !!globalThis.SilkPage);
    const before = await page.evaluate((bytes) => {
      const root = document.querySelector("#app");
      const button = root.querySelector("button");
      const text = button.lastChild;
      button.setAttribute("data-stale", "true");
      const host = globalThis.host = new SilkPage(root, { base: "/app" });
      host.applyBytes(Uint8Array.from(bytes).buffer);
      return {
        adopted: host.nodes.get(2) === button && host.nodes.get(3) === text,
        leftovers: host.adopt.size,
        stale: button.hasAttribute("data-stale"),
        text: button.textContent, name: button.getAttribute("aria-label"),
        paragraph: root.querySelector("p").textContent,
        pre: root.querySelector("pre").textContent,
        value: root.querySelector("textarea").value,
        href: root.querySelector("a").getAttribute("href"),
        width: root.firstChild.style.width, padding: root.firstChild.style.padding,
        listeners: host.meta.get(2).listeners,
      };
    }, initial);
    assert.deepEqual(before, {
      adopted: true, leftovers: 0, stale: false, text: "0", name: "Increment",
      paragraph: "A < B & é", pre: "\nfirst", value: "first\nsecond", href: "/app/docs",
      width: "300px", padding: "8px", listeners: 4,
    });

    await page.evaluate(() => {
      document.querySelector("button").onclick = event => {
        const path = host.pathTo(event.target);
        const w = host.record(2, event.target, path, event);
        globalThis.record = Array.from(w.bytes.subarray(0, w.at));
      };
    });
    await page.click("button");
    const input = Buffer.from(await page.evaluate(() => globalThis.record));
    const update = execFileSync(executable, { input });
    const after = await page.evaluate((bytes) => {
      host.applyBytes(Uint8Array.from(bytes).buffer);
      const field = host.nodes.get(6);
      const meta = host.meta.get(6);
      return {
        text: document.querySelector("button").textContent,
        color: host.nodes.get(1).style.getPropertyValue("--color"),
        value: field.value, selection: [field.selectionStart, field.selectionEnd],
        edit: meta.editMode.filter.maxLength, drag: meta.dragRegion,
        key: meta.preventRules.keyRules[0].value, actions: meta.preventRules.actions,
        paragraphs: Array.from(document.querySelectorAll("p"), p => p.textContent),
        geometry: [...host.geometryNodes],
      };
    }, Array.from(update));
    assert.deepEqual(after, {
      text: "1", color: "blue", value: "updated", selection: [2, 4], edit: 8, drag: true,
      key: "Enter", actions: 66, paragraphs: ["copy", "A < B & é"], geometry: [2, 6],
    });
    console.log("Loom DOM hydration and browser event round trip passed");
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
