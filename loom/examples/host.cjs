// Local adapter from a Chromium page to the native Silk example process.
// Each page owns one child and serializes events. No files or network APIs
// are exposed to the page.
const { spawn } = require("node:child_process");
const { chromium } = require("playwright");
const path = require("node:path");
const names = ["gallery", "showcase", "todo", "counter"];

function channel(demo) {
  const id = names.indexOf(demo);
  if (id < 0) throw new Error("Choose " + names.join(", "));
  const executable = process.env.LOOM_DEMO || path.join(__dirname, ".silk-cache/out/demo");
  const child = spawn(executable, [], { stdio: ["pipe", "pipe", "inherit"] });
  let response = Buffer.alloc(0);
  let request;
  let failure;
  function failed(error) {
    failure = error;
    if (request) request.reject(error);
    request = undefined;
  }
  child.on("error", failed);
  child.stdin.on("error", failed);
  child.on("close", code => failed(new Error("Silk demo exited with code " + code)));
  child.stdout.on("data", bytes => {
    response = response.length ? Buffer.concat([response, bytes]) : bytes;
    if (response.length < 4 || response.length < response.readUInt32LE(0) + 4) return;
    if (request) request.resolve(response.toString("utf8", 4));
    response = Buffer.alloc(0);
    request = undefined;
  });
  return {
    send(name, index = 0, text = "") {
      return new Promise((resolve, reject) => {
        if (failure) return reject(failure);
        if (request) return reject(new Error("Overlapping requests"));
        const action = Buffer.from(name);
        const value = Buffer.from(text);
        if (action.length > 255 || value.length > 4 * 1024 * 1024)
          return reject(new Error("Event exceeds the demo's input limit"));
        const header = Buffer.alloc(10);
        header[0] = id;
        header[1] = action.length;
        header.writeUInt32LE(index >>> 0, 2);
        header.writeUInt32LE(value.length, 6);
        request = { resolve, reject };
        child.stdin.write(Buffer.concat([header, action, value]));
      });
    },
    close() { child.stdin.end(); },
  };
}

async function open(browser, name) {
  const pipe = channel(name);
  try {
    const page = await browser.newPage({ viewport: { width: 880, height: 680 } });
    page.on("close", () => pipe.close());
    await page.setContent(await pipe.send("start"));
    await page.addStyleTag({ path: path.join(__dirname, "demo.css") });
    await page.exposeFunction("sendToSilk", pipe.send);
    await page.addScriptTag({ path: path.join(__dirname, "page.js") });
    return page;
  } catch (e) {
    pipe.close();
    throw e;
  }
}

async function launch(headless) {
  return chromium.launch({ executablePath: process.env.CHROMIUM || "/usr/bin/chromium", headless });
}

module.exports = { open, launch };
if (require.main === module) {
  (async () => {
    const browser = await launch(false);
    try {
      const page = await open(browser, process.argv[2] || "gallery");
      await page.waitForEvent("close", { timeout: 0 });
    } finally { await browser.close(); }
  })().catch(error => { console.error(error); process.exitCode = 1; });
}
