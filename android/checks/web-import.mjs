// Run with Playwright Core and Chrome. Never forward an AI request or a write to the live site.
import { readFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const home = 'https://www.lemonslice.cloud/tools/sleepisle/';
const asset = file => readFile(new URL('../src/main/assets/' + file, import.meta.url), 'utf8');
const importer = await asset('import.js');
const recognizer = await asset('recognize.js');
const image = await readFile(new URL('../../web/img/misc/app-192.png', import.meta.url));
const browser = await chromium.launch({channel:'chrome', headless:true});
try {
  const page = await browser.newPage({serviceWorkers:'block', viewport:{width:393,height:850}});
  page.setDefaultTimeout(15000);
  const calls = [];
  let loggedIn = true;
  await page.route('**/*', async route => {
    const request = route.request();
    const url = request.url();
    if (url.startsWith(home + '.android/')) return route.fulfill({body:image,contentType:'image/png'});
    if (url === home + 'api/status') return route.fulfill({json:{canRecognize:loggedIn,authenticated:loggedIn}});
    if (url === home + 'api/csrf') return route.fulfill({json:{}});
    if (url === home + 'api/recognize') {
      calls.push(request.postDataJSON());
      return route.fulfill({json:{items:[],recipes:[],pokemon:[]}});
    }
    if (request.method() !== 'GET') return route.abort();
    return route.continue();
  });
  await page.goto(home);
  for (const kind of ['inventory','recipes','pokemon-batch','inventory']) {
    loggedIn = calls.length < 3;
    const token = randomUUID();
    const count = kind === 'pokemon-batch' ? 2 : 1;
    const args = {home,token,kind,count};
    assert.equal(await page.evaluate('(' + importer + ')(' + JSON.stringify(args) + ')'),true);
    await page.waitForFunction(key => window[key] !== 'pending', 'sleepIsle_' + token);
    const id = await page.evaluate(key => window[key], 'sleepIsle_' + token);
    assert.match(id,/^[a-f0-9-]{36}$/);
    const before = calls.length;
    await page.goto(home + '?share=' + id);
    await page.waitForSelector('#captureDialog[open]');
    assert.equal(await page.locator('#captureKind').inputValue(),kind);
    assert.equal(calls.length,before);
    await page.evaluate('(' + recognizer + ')(' + JSON.stringify({home,id,kind}) + ')');
    if (loggedIn) {
      for (let n = 0; n < 60 && calls.length === before; n++) await page.waitForTimeout(100);
      assert.equal(calls.length,before+1);
      assert.equal(calls.at(-1).kind,kind);
      assert.equal(calls.at(-1).images.length,count);
      assert.equal(calls.at(-1).images[0].dataUrl,'data:image/png;base64,' + image.toString('base64'));
    } else {
      await page.waitForSelector('#aiStatus a');
      assert.equal(calls.length,before);
    }
    console.log(kind, count, loggedIn ? 'preview + mock recognition OK' : 'guest preview only OK');
  }
  assert.equal(await page.evaluate('(' + importer + ')(' + JSON.stringify({home:'https://example.org/'}) + ')'),false);
  console.log('origin guard OK');
} finally {
  await browser.close();
}
