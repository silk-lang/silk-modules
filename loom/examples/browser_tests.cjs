// Port of loom-components/tests/src/{tests,goldens}.silk. Use the actual
// upstream descriptions as the reference for role/name/state comparisons.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { launch, open } = require("./host.cjs");
const fixtures = process.argv[2] || path.join(__dirname, "../../../modules/loom/modules/loom-components/tests/goldens");

function golden(scene) {
  const lines = fs.readFileSync(path.join(fixtures, "gallery-" + scene + ".txt"), "utf8").split("\n");
  const result = [];
  for (const [i, line] of lines.entries()) {
    const role = /role=(\w+)/.exec(line)?.[1] || (/^\s*input #/.test(line) && "textbox");
    if (!role) continue;
    const label = /label="([^"]+)"/.exec(line)?.[1] || /text #\d+ "([^"]+)"/.exec(lines[i + 1])?.[1];
    const states = ["checked", "disabled", "expanded", "selected", "focused"].filter(s => line.includes(" " + s + " "));
    result.push([role, label, ...states].join("|"));
  }
  return result.sort();
}

async function compare(page, scene) {
  const actual = await page.evaluate(() => {
    const roles = { H1:"heading", H2:"heading", BUTTON:"button", TEXTAREA:"textbox", DIALOG:"dialog", P:"paragraph" };
    const types = { checkbox:"checkbox", range:"slider", text:"textbox" };
    const result = [];
    for (const el of document.querySelectorAll("main *")) {
      const role = el.getAttribute("role") || roles[el.tagName] || (el.tagName === "INPUT" && types[el.type]);
      if (!role || role === "tooltip") continue;
      const label = el.getAttribute("aria-label") || el.closest("label")?.querySelector(".loom-caption")?.textContent ||
        el.closest("label")?.textContent || el.textContent;
      const parts = [role, label];
      if (el.checked) parts.push("checked");
      if (el.disabled) parts.push("disabled");
      if (el.getAttribute("aria-expanded") === "true") parts.push("expanded");
      if (el.getAttribute("aria-selected") === "true") parts.push("selected");
      if (el === document.activeElement) parts.push("focused");
      result.push(parts.join("|"));
    }
    return result.sort();
  });
  assert.deepEqual(actual, golden(scene), "gallery-" + scene);
}

async function scenario(browser, name, test) {
  const page = await open(browser, name);
  page.setDefaultTimeout(2500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  const idle = () => page.evaluate(() => idle());
  const role = (role, name) => page.getByRole(role, { name, exact:true });
  const click = async (label, kind = "button") => { await role(kind, label).click(); await idle(); };
  const key = async (name) => { await page.keyboard.press(name); await idle(); };
  const text = id => page.getByTestId(id).textContent();
  const focus = async el => assert.equal(await el.evaluate(e => e === document.activeElement), true);
  try {
    await test({ page, role, click, key, text, focus, idle });
    assert.deepEqual(errors, []);
  } finally { await page.close(); }
}

async function gallery(browser) {
  await scenario(browser, "gallery", async ({ page, role, click, key, text, focus, idle }) => {
    const save = role("button", "Save");
    const tip = page.getByRole("tooltip");
    await save.hover();
    await tip.waitFor();
    assert.equal(await tip.textContent(), "Saves the draft");
    await role("button", "Reset").hover();
    await tip.waitFor({state:"hidden"});
    await save.focus();
    await tip.waitFor();
    await key("Space");
    await click("Save");
    assert.equal(await text("saves"), "Saved 2 times");
    assert.ok(await role("button", "Disabled").isDisabled());
    await click("I agree", "checkbox");
    await key("Space");
    assert.equal(await role("checkbox", "I agree").isChecked(), false);
    assert.ok(await role("checkbox", "Locked").isDisabled());
    const slider = role("slider", "Volume");
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    // Position relative to the center of the native Chromium range thumb.
    const x = fraction => box.x + 8 + (box.width - 16) * fraction;
    const y = box.y + box.height / 2;
    const check = async value => {
      await idle();
      assert.equal(await slider.inputValue(), String(value));
      assert.equal(await page.locator("label:has([type=range]) output").textContent(), String(value));
    };
    await page.mouse.click(x(.8), y);
    await focus(slider);
    await check(80);
    await page.mouse.down();
    await page.mouse.move(x(.2), y, {steps:4});
    await check(20);
    await page.mouse.move(box.x - 50, y);
    await page.mouse.up();
    await check(0);
    await page.mouse.click(x(.5), y);
    await page.mouse.move(x(.8), y);
    await check(50);
    for (const [k,v] of [["ArrowRight",55],["ArrowDown",50],["ArrowDown",45],["PageUp",95],
                         ["End",100],["ArrowUp",100],["PageDown",50],["Home",0]]) {
      await key(k);
      await check(v);
    }
    await click("Reset");
    await check(0);
  });
  await scenario(browser, "gallery", async ({ page, role, click, key, text, focus }) => {
    await compare(page, "start");
    await click("Notifications", "switch");
    await click("File");
    await key("ArrowDown");
    await compare(page, "menu");
    assert.equal(await role("menuitem", "Open").getAttribute("class"), "active");
    await key("ArrowUp");
    await key("ArrowUp");
    await key("Enter");
    assert.equal(await text("status"), "Close");
    await focus(role("button", "File"));
    await key("ArrowDown");
    await click("Open", "menuitem");
    assert.equal(await text("status"), "Open");
    await click("File");
    await key("Escape");
    await focus(role("button", "File"));
    await click("Info");
    await focus(role("button", "Close"));
    await key("Escape");
    await focus(role("button", "Info"));
  });
  await scenario(browser, "gallery", async ({ page, role, click, key, text, focus, idle }) => {
    await click("I agree", "checkbox");
    await click("Delete draft");
    await compare(page, "dialog");
    await key("Tab");
    await focus(role("button", "Delete"));
    await key("Tab");
    await focus(role("button", "Cancel"));
    await key("Escape");
    await focus(role("button", "Delete draft"));
    const field = page.getByTestId("name");
    await field.fill("Ada L");
    await key("Backspace");
    await key("Enter");
    assert.equal(await text("submitted"), "Hello, Ada ");
    assert.equal(await text("status"), "Submitted");
    const notes = page.getByTestId("notes");
    await notes.fill("one");
    await key("Enter");
    await page.keyboard.type("two");
    await idle();
    await click("Delete draft");
    await key("Escape");
    assert.equal(await notes.inputValue(), "one\ntwo");
    assert.equal(await field.inputValue(), "Ada ");
    await click("Delete draft");
    await click("Delete");
    assert.equal(await notes.inputValue(), "");
    assert.equal(await field.inputValue(), "");
    assert.equal(await text("status"), "Deleted");
  });
  await scenario(browser, "gallery", async ({ page, role, click, key, focus }) => {
    await click("Select", "tab");
    await click("Cherry", "option");
    await focus(role("listbox", "Pick a fruit"));
    await click("Size");
    await compare(page, "lists");
    await key("ArrowDown");
    await key("Enter");
    assert.equal(await role("button", "Size").textContent(), "Large");
    await click("Cherry", "option");
    await key("ArrowDown");
    assert.equal(await role("option", "Grape").getAttribute("aria-selected"), "true");
    await key("End");
    await key("ArrowDown");
    assert.equal(await role("option", "Mango").getAttribute("aria-selected"), "true");
    await click("Virtual", "tab");
    await key("ArrowRight");
    assert.equal(await role("tabpanel", "List").count(), 1);
    await key("ArrowLeft");
    const rows = role("list", "Rows");
    assert.equal(await rows.getByRole("listitem").count(), 11);
    await rows.evaluate(el => el.scrollTop = 2800);
    await rows.getByText("Row 101", {exact:true}).waitFor();
    assert.equal(await rows.getByRole("listitem").count(), 15);
    assert.equal(await rows.evaluate(el => el.scrollTop), 2800);
    assert.equal(await rows.getByText("Row 1", {exact:true}).count(), 0);
    await rows.evaluate(el => el.scrollTop = el.scrollHeight);
    await rows.getByText("Row 10000", {exact:true}).waitFor();
    assert.ok(await page.locator("main *").count() < 400);
  });
  await scenario(browser, "gallery", async ({ page, role, click, key, focus, text }) => {
    await key("Tab");
    await focus(role("button", "Save"));
    await page.getByRole("tooltip").waitFor();
    await key("Enter");
    assert.equal(await text("saves"), "Saved 1 times");
    for (let i=0; i<3; i++) await key("Tab");
    await focus(role("checkbox", "I agree"));
    await key("Space");
    assert.equal(await role("checkbox", "I agree").isChecked(), true);
    await key("Tab");
    await key("Space");
    await key("Tab");
    await focus(role("slider", "Volume"));
    await key("ArrowRight");
    assert.equal(await role("slider", "Volume").inputValue(), "45");
    await key("Tab");
    await focus(page.getByTestId("name"));
    await page.keyboard.type("Grace");
    await key("Enter");
    assert.equal(await text("submitted"), "Hello, Grace");
    await key("Tab");
    await focus(page.getByTestId("notes"));
    await page.keyboard.type("hi");
    await key("Tab");
    await key("Enter");
    await focus(role("button", "Cancel"));
    await key("Escape");
    await key("Tab");
    await key("Enter");
    await key("ArrowDown");
    await key("Enter");
    assert.equal(await text("status"), "Open");
    await key("Tab");
    await key("ArrowDown");
    await key("ArrowUp");
    await key("Space");
    assert.equal(await role("button", "Size").textContent(), "Small");
    await key("Tab");
    await key("Space");
    await focus(role("button", "Close"));
    await key("Escape");
    await key("Tab");
    await key("ArrowRight");
    await focus(role("tab", "Select"));
    await key("Tab");
    await key("ArrowDown");
    await key("ArrowDown");
    assert.equal(await role("option", "Banana").getAttribute("aria-selected"), "true");
    await key("Shift+Tab");
    await focus(role("tab", "Select"));
    await click("Reset");
    assert.equal(await role("slider", "Volume").inputValue(), "45");
    assert.equal(await text("saves"), "Saved 0 times");
  });
}

async function demos(browser) {
  await scenario(browser, "showcase", async ({ page, role, click, text }) => {
    const options = role("listbox", "Exhibits").getByRole("option");
    assert.equal(await options.count(), 15);
    await click("Save");
    await click("Save");
    assert.equal(await text("acted"), "Save pressed ×2");
    await click("Checkbox / On", "option");
    assert.equal(await role("checkbox", "Email me about replies").isChecked(), true);
    assert.equal(await role("button", "Save").count(), 0);
    await click("360");
    assert.equal((await page.getByTestId("stage").boundingBox()).width, 360);
    await click("Dark");
    assert.equal(await role("button", "Light").count(), 1);
    for (const name of await options.allTextContents()) {
      await click(name, "option");
      assert.equal(await text("title"), name);
    }
  });
  await scenario(browser, "todo", async ({ page, role, click, key, idle }) => {
    await click("Add");
    await role("checkbox", "Task 4").waitFor();
    const draft = page.getByTestId("draft");
    await draft.fill("  café <b>  ");
    await key("Enter");
    await role("checkbox", "café <b>").waitFor();
    await page.evaluate(() => window.kept = document.querySelector('[data-key="4"]'));
    await click("Clear done");
    assert.ok(await page.evaluate(() => window.kept === document.querySelector('[data-key="4"]')));
    await click("Task 4", "checkbox");
    await click("Done");
    assert.equal(await page.getByRole("listitem").count(), 1);
    await click("Delete");
    assert.equal(await page.getByRole("listitem").count(), 0);
    await click("All");
    await key("Control+n");
    await role("checkbox", "Task 6").waitFor();
    await idle();
  });
  await scenario(browser, "counter", async ({ page, click, key, text }) => {
    await click("+");
    await key("ArrowUp");
    assert.equal(await text("count"), "2");
    await key("Control+r");
    assert.equal(await text("count"), "0");
    await click("Auto");
    await page.waitForFunction(() => document.querySelector('[data-testid=count]').textContent === "1");
    await click("Stop");
    assert.equal(await text("count"), "1");
  });
}

(async () => {
  const browser = await launch(true);
  try {
    await gallery(browser);
    console.log("Four upstream gallery snapshots and browser interactions passed");
    await demos(browser);
    console.log("Showcase, Todo and Counter passed");
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
