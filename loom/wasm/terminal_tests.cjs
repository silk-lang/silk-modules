// Adapted from ghostty/web/src/tests.silk, with browser input, rendering,
// selection, lifecycle and memory reuse checks.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");
const { readFileSync } = require("node:fs");
const dir = "build/wasm/terminal/";
function checkGuest() {
  const wasm = new WebAssembly.Module(readFileSync(dir+"terminal.wasm"));
  assert.deepEqual(WebAssembly.Module.imports(wasm), []);
  const guest = new WebAssembly.Instance(wasm).exports;
  const text = s => {
    const bytes = Buffer.from(s);
    new Uint8Array(guest.memory.buffer,guest.terminal_scratch(),bytes.length).set(bytes);
    assert.ok(guest.terminal_event(2,0,0,0,0,0,bytes.length)>=0);
  };
  const paint = () => {
    const len = guest.terminal_render();
    assert.ok(len>0);
    return Buffer.from(guest.memory.buffer,guest.terminal_html(),len).toString();
  };
  assert.equal(guest.terminal_open(),1);
  assert.equal(guest.terminal_open(),-1);
  assert.equal(guest.terminal_event(2,0,0,0,0,0,65537),-1);
  assert.equal(guest.terminal_event(1,Infinity,0,0,0,0,0),-1);
  new Uint8Array(guest.memory.buffer,guest.terminal_scratch(),1)[0]=0xff;
  assert.equal(guest.terminal_event(2,0,0,0,0,0,1),-1);
  assert.match(paint(),/libghostty-vt/);
  text("echo hello\r");
  assert.match(paint(),/hello/);
  text("colors\r");
  assert.match(paint(),/True color/);
  for (let i=0;i<8;i++) { text("clear\r"); paint(); text("colors\r"); paint(); }
  const warm=guest.terminal_heap();
  for (let i=0;i<128;i++) { text("clear\r"); paint(); text("colors\r"); paint(); }
  assert.equal(guest.terminal_heap(),warm);
  guest.terminal_close();
  assert.equal(guest.terminal_render(),0);
  for (let i=0;i<128;i++) {
    assert.equal(guest.terminal_open(),1);
    assert.doesNotMatch(paint(),/True color/);
    guest.terminal_close();
  }
  assert.equal(guest.terminal_heap(),warm);
  console.log("Terminal guest checked, stable heap after warmup",warm);
}
async function checkBrowser() {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium"});
  try {
    const page=await browser.newPage({viewport:{width:740,height:460}});
    page.setDefaultTimeout(7500);
    const errors=[];
    page.on("pageerror",error=>{errors.push(String(error));console.error(error);});
    await page.route("**/*",route=>{
      const name=new URL(route.request().url()).pathname.slice(1)||"index.html";
      if (!["index.html","terminal.wasm","terminal.js","terminal.css"].includes(name)) return route.abort();
      return route.fulfill({path:dir+name});
    });
    await page.goto("http://loom.test/");
    await page.waitForSelector("#screen svg");
    const run=async value=>{
      await page.keyboard.insertText(value);
      await page.keyboard.press("Enter");
    };
    const screen=async part=>page.waitForFunction(text=>document.querySelector("#screen svg").textContent.includes(text),part);
    const clear=async()=>{await run("clear");await page.waitForFunction(()=>document.querySelector("svg").textContent.trim()==="ghostty:~$");};
    await screen("libghostty-vt");
    await run("echo hi there");
    await page.waitForFunction(()=>document.querySelector("svg").textContent.split("hi there").length===3);
    await page.keyboard.insertText("echo café");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Enter");
    await page.waitForFunction(()=>document.querySelector("svg").textContent.split("caf").length===3);
    await page.keyboard.insertText("ignored");
    await page.keyboard.press("Control+c");
    await screen("^C");
    await run("colors");
    await screen("True color");
    await screen("日本語");
    assert.ok(await page.locator("svg rect").count()>290);
    await run("seq 70");
    await screen("70");
    await page.mouse.move(150,80);
    await page.mouse.wheel(0,-120);
    await page.waitForSelector('[data-testid="terminal-scrollbar"]');
    await clear();
    await run("help");
    await screen("echo");
    await screen("TEXT");
    await clear();
    await run("echo <b>safe</b>");
    await screen("<b>safe</b>");
    assert.equal(await page.locator("svg b").count(),0);
    await page.mouse.dblclick(20,25);
    await page.waitForSelector('svg rect[fill="#3a4d6b"]');
    const clipboard = async (type,text="") => page.evaluate(([type, value]) => {
      const transfer = new DataTransfer();
      transfer.setData("text/plain",value);
      const event = new ClipboardEvent(type,{clipboardData:transfer,cancelable:true});
      document.querySelector("#input").dispatchEvent(event);
      return transfer.getData("text/plain");
    },[type,text]);
    await page.keyboard.press("Control+Shift+a");
    assert.ok((await clipboard("copy")).includes("<b>safe</b>"));
    await clear();
    await clipboard("paste","echo pasted");
    await page.keyboard.press("Enter");
    await page.waitForFunction(()=>document.querySelector("svg").textContent.split("pasted").length===3);
    await page.keyboard.insertText("echo ");
    const cdp=await page.context().newCDPSession(page);
    await cdp.send("Input.imeSetComposition",{text:"日本",selectionStart:2,selectionEnd:2});
    await cdp.send("Input.insertText",{text:"日本語"});
    await page.keyboard.press("Enter");
    await page.waitForFunction(()=>document.querySelector("svg").textContent.split("日本語").length===3);
    await page.waitForFunction(()=>document.querySelector('[role="log"]').textContent.includes("日本語"));
    const before = await page.locator("svg").getAttribute("width");
    await page.setViewportSize({width:980,height:600});
    await page.waitForFunction(width=>document.querySelector("svg").getAttribute("width")!==width,before);
    assert.deepEqual(errors,[]);
    console.log("Chromium terminal commands, editing, scrollback, clipboard, IME, live log and resize passed");
  } finally { await browser.close(); }
}
checkGuest();
checkBrowser().catch(error=>{console.error(error);process.exitCode=1;});
