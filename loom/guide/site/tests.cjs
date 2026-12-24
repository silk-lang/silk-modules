const {chromium} = require("playwright");
const {mount} = require("../local.cjs");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const site = "build/wasm/" + (process.argv[2] || "direct") + "/site";
const origin = "https://guide.test";

async function check(browser) {
  const c = await browser.newContext({permissions:["clipboard-read","clipboard-write"]});
  await mount(c,site);
  const errors = [];
  c.on("weberror",e => errors.push(e.error().message));
  const p = await c.newPage();
  p.setDefaultTimeout(7500);
  await p.goto(origin);
  const links = await p.locator("a[href^='/']").evaluateAll(items => items.map(el => el.pathname));
  const guided = await p.locator("nav.menu a").evaluateAll(items => items.map(el => el.pathname));
  const routes = [...new Set([...links,...guided])].filter(route => !route.startsWith("/live/"));
  assert.equal(routes.length,34);
  assert.equal(guided.length,30);
  let sources = 0, demos = 0;
  const shots = new Set();
  for (const route of routes) {
    const html = fs.readFileSync(path.join(site,route,"index.html"),"utf8");
    if (guided.includes(route)) assert.ok(html.includes('href="'+route+'" aria-current="page"'));
    assert.ok(!html.includes("data-support="));
    for (const [,url] of html.matchAll(/(?:src|href)="(\/[^"]+)"/g)) {
      const file = new URL(url,origin).pathname;
      assert.ok(fs.existsSync(path.join(site,file)), "broken link " + url + " in " + route);
    }
    sources += html.match(/class="listing"/g)?.length || 0;
    demos += html.match(/data-demo=/g)?.length || 0;
    for (const [,file] of html.matchAll(/data-shot="([^"]+)"/g)) shots.add(file);
  }
  assert.equal(shots.size,18);
  assert.equal(demos,20);
  assert.ok(sources>80);
  // Demos run inline, in a shadow root, as in the original.
  const demo = name => p.locator('[data-demo="'+name+'"] .demo-body');
  await p.locator("[data-demo=counter]").scrollIntoViewIfNeeded();
  await demo("counter").getByRole("button",{name:"+",exact:true}).click();
  assert.equal(await demo("counter").getByTestId("count").textContent(),"1");
  assert.equal(await p.locator("[data-demo=counter] > a").isVisible(),false);
  assert.equal(await p.locator("[data-demo] iframe").count(),0);
  await p.locator("[data-demo=board]").scrollIntoViewIfNeeded();
  await demo("board").getByText("Sketch settings").waitFor();
  assert.equal(await p.evaluate(() => getComputedStyle(document.body).fontFamily.includes("Inter Tight")),true);
  // The original's chrome: a remembered theme, moves without reloading, the
  // browser's history, a pager within the guide and the narrow menu.
  const dark = await p.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches);
  await p.getByRole("button",{name:"Theme"}).click();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme),dark ? "light" : "dark");
  await p.reload();
  assert.equal(await p.evaluate(() => document.documentElement.dataset.theme),dark ? "light" : "dark");
  await p.evaluate(() => { localStorage.clear(); window.stayed = true; });
  await p.locator(".actions a",{hasText:"Get started"}).click();
  await p.waitForURL(origin+"/start/");
  assert.equal(await p.title(),"Get started · Silk UI");
  await p.locator(".tabs a",{hasText:"Native apps"}).click();
  await p.waitForURL(origin+"/native/");
  await p.locator('.tabs a[aria-current]',{hasText:"Native apps"}).waitFor();
  await p.locator(".pager a.next").click();
  await p.waitForURL(origin+"/native/shell/");
  assert.equal(await p.locator("article h1").textContent(),"The shell");
  assert.equal(await p.locator(".side a[aria-current]").textContent(),"The shell");
  await p.goBack();
  await p.waitForURL(origin+"/native/");
  await p.locator("article h1",{hasText:"Your first window"}).waitFor();
  assert.equal(await p.evaluate(() => window.stayed),true);
  await p.setViewportSize({width:600,height:800});
  assert.equal(await p.locator("nav.side").isVisible(),false);
  await p.getByRole("button",{name:"Menu"}).click();
  await p.locator("nav.menu a",{hasText:"Nodes and styles"}).click();
  await p.waitForURL(origin+"/tree/nodes-and-styles/");
  assert.equal(await p.locator("nav.menu").isVisible(),false);
  await p.setViewportSize({width:1280,height:800});
  const missing = fs.readFileSync(path.join(site,"404.html"),"utf8");
  assert.ok(missing.includes("There is no page here") && missing.includes("Page not found · Silk UI"));
  await p.goto(origin+"/core/first-program/");
  const pre = p.locator("figure.listing pre").first();
  const source = await pre.textContent();
  assert.ok(source.length > 10);
  await p.locator("figure.listing button").first().click();
  assert.equal(await p.evaluate(() => navigator.clipboard.readText()),source);
  await p.goto(origin+"/core/tutorial/");
  for (const stage of [1,2,3,4]) {
    const box = p.locator('[data-demo="focus-'+stage+'"]').last();
    await box.scrollIntoViewIfNeeded();
    await box.locator(".demo-body main > *").first().waitFor();
  }
  await p.goto(origin+"/native/");
  const hello = p.locator('[data-shot="native-hello"]');
  await hello.scrollIntoViewIfNeeded();
  await hello.locator("iframe").waitFor();
  assert.equal(await hello.locator("iframe").getAttribute("src"),"/live/window.html?app=hello");
  await p.waitForFunction(() => document.querySelector('[data-shot="native-hello"] img')?.hidden);
  assert.equal(await hello.locator("img").isVisible(),false);
  await p.goto(origin+"/can-i-use/");
  assert.equal(await p.locator("table.support tbody tr").count(),374);
  await p.getByRole("searchbox").fill("memoryUsage");
  assert.ok(await p.locator("table.support tbody tr:visible").count() < 5);
  await p.locator("#silkui-memory-usage").waitFor();
  await p.setViewportSize({width:390,height:844});
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),390);
  await c.close();
  assert.deepEqual(errors,[]);
  const plain = await browser.newContext({javaScriptEnabled:false});
  await mount(plain,site);
  const page = await plain.newPage();
  await page.goto(origin+"/native/");
  assert.ok(await page.locator('[data-shot="native-hello"] img').isVisible());
  assert.equal(await page.locator("iframe").count(),0);
  await plain.close();
  console.log("Guide passed 34 routes, theme, navigation, menu, "+sources+" listings, "+demos+" demos, "+shots.size+" shots, 374 features and static fallback");
}

(async () => {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium"});
  try { await check(browser); } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
