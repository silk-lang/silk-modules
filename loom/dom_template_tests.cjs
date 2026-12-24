// Run dom_template_fixture.silk against the actual original Silk browser page. Each
// fixture record gives one plain batch and its equivalent encoded parts.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const { execFileSync } = require("node:child_process");
const { chromium } = require("playwright");
const { join } = require("node:path");

function scenarios(program) {
  const bytes = execFileSync(program);
  let at = 0;
  function read() {
    const n = bytes.readUInt32LE(at);
    at += 4;
    assert(at + n <= bytes.length);
    const data = bytes.subarray(at, at + n);
    at += n;
    return data.toString("base64");
  }
  const tests = [[]];
  while (at < bytes.length) {
    const plain = read();
    if (!plain) { tests.push([]); continue; }
    const parts = [], split = [];
    for (let part; (part = read());) { split.push(part); parts.push(read()); }
    assert(parts.length > 0);
    tests.at(-1).push({ plain, parts, split });
  }
  assert.deepEqual(tests.map(test => test.length), [78, 9]);
  return tests;
}

async function main() {
  const fixtures = scenarios(process.argv[2]);
  const script = readFileSync(process.argv[3] || join(__dirname, "wasm/web/silk-ui-dom.js"), "utf8");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium" });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({ type: "module", content: script + "\nglobalThis.SilkPage = Page;" });
    await page.waitForFunction(() => !!globalThis.SilkPage);
    const stats = await page.evaluate(tests => {
      const decode = encoded => Uint8Array.from(atob(encoded), c => c.charCodeAt(0)).buffer;
      const host = () => new SilkPage(document.createElement("div"));
      const compare = (a, b) => {
        // Resolve lazy node registration as a later event or update would.
        if (a.nodes.values.length !== b.nodes.values.length) throw Error("node count");
        for (let id = 1; id < a.nodes.values.length; id++) {
          const left = a.nodes.get(id), right = b.nodes.get(id);
          if (!left && !right) continue;
          if (!left || !right || left.silkId !== right.silkId ||
              left.nodeName !== right.nodeName || left.data !== right.data ||
              left.parentNode?.silkId !== right.parentNode?.silkId ||
              a.meta.get(id).listeners !== b.meta.get(id).listeners) throw Error("node " + id);
        }
        if (a.root.innerHTML !== b.root.innerHTML) throw Error("page markup");
      };
      for (const test of tests) {
        const a = host(), b = host(), c = host();
        for (const [index, record] of test.entries()) {
          record.plain = decode(record.plain);
          record.parts = record.parts.map(decode);
          a.applyBytes(record.plain);
          for (const part of record.parts) b.applyBytes(part);
          for (const part of record.split) c.applyBytes(decode(part));
          try { compare(a, b); compare(a, c); }
          catch (error) { throw Error("step " + index + ": " + error.message); }
        }
        a.close();
        b.close();
        c.close();
      }
      const [mount, rows] = tests[1];
      const time = batches => {
        const h = host();
        h.applyBytes(mount.plain);
        const start = performance.now();
        for (const data of batches) h.applyBytes(data);
        const ms = performance.now() - start;
        if (h.root.querySelectorAll("li").length !== 352) throw Error("row count");
        h.close();
        return ms;
      };
      const plain = [], copied = [];
      for (let i = -3; i < 31; i++) {
        const pair = i % 2 ? [time(rows.parts), time([rows.plain])].reverse() :
          [time([rows.plain]), time(rows.parts)];
        if (i >= 0) { plain.push(pair[0]); copied.push(pair[1]); }
      }
      const median = xs => xs.sort((a, b) => a - b)[15];
      return {
        steps: tests.reduce((n, t) => n + t.length, 0),
        bytes: [rows.plain.byteLength, rows.parts.reduce((n, b) => n + b.byteLength, 0)],
        medianMs: [median(plain), median(copied)],
      };
    }, fixtures);
    console.log("Loom DOM templates passed", stats);
  } finally {
    await browser.close();
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
