// Shared Chromium lifecycle. Callers explicitly serve only their fixture files.
const { chromium } = require('playwright');

async function withPage({webgpu=false, timeoutMs=120000}, run) {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM || '/usr/bin/chromium',
    args: webgpu ? ['--enable-unsafe-webgpu','--use-angle=swiftshader','--enable-features=Vulkan'] : [],
  });
  let timer;
  try {
    const page = await browser.newPage();
    page.on('console', message => console.log(message.text()));
    const failure = new Promise((_, reject) => {
      timer = setTimeout(() => reject(new Error('Browser fixture timed out')), timeoutMs);
      page.once('pageerror', reject);
      page.once('crash', () => reject(new Error('Browser fixture crashed')));
    });
    return await Promise.race([run(page), failure]);
  } finally {
    clearTimeout(timer);
    await browser.close();
  }
}
module.exports = {withPage};
