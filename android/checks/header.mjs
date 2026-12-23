import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const home = 'https://www.lemonslice.cloud/tools/sleepisle/';
const header = await readFile(new URL('../src/main/assets/header.js', import.meta.url), 'utf8');
const browser = await chromium.launch({channel:'chrome', headless:true});
try {
  const page = await browser.newPage({serviceWorkers:'block', viewport:{width:393,height:850},isMobile:true,hasTouch:true});
  const update = running => page.evaluate('(' + header + ')(' + JSON.stringify({home,running}) + ')');
  await page.goto(home);
  await page.waitForSelector('#accountTools');
  await update(false);
  await update(false);
  await page.waitForSelector('#appActions');
  assert.equal(await page.locator('#appHeader').count(),1);
  assert.equal(await page.locator('#appBall').getAttribute('aria-label'),'开启悬浮球');
  assert.equal(await page.locator('#appActions a').first().getAttribute('href'),home+'.android-action/import');
  assert.equal(await page.locator('#appBall').getAttribute('href'),home+'.android-action/ball');
  for (const width of [320,360,393,432]) {
    await page.setViewportSize({width,height:850});
    const positions = await page.locator('#appHeader h1,#appActions > *').evaluateAll(nodes =>
      nodes.map(n => {const r=n.getBoundingClientRect();return [r.left,r.right,r.top+r.height/2,r.height];}));
    assert.equal(positions.length,4);
    assert.ok(positions[0][1] <= positions[1][0] && positions[3][1] <= width);
    for (const button of positions.slice(1)) {
      assert.ok(Math.abs(button[2]-positions[0][2]) < 1);
      assert.equal(button[3],44);
    }
    console.log(width,'aligned');
    if (width === 393 && process.env.HEADER_CHECK) {
      await page.screenshot({path:process.env.HEADER_CHECK + '.png',clip:{x:0,y:0,width,height:350}});
    }
  }
  await page.tap('#appActions button');
  await page.waitForSelector('#appMenu .back-blog');
  await page.tap('#appearanceToggle');
  if (process.env.HEADER_CHECK) await page.screenshot({path:process.env.HEADER_CHECK + '-menu.png',clip:{x:0,y:0,width:432,height:250}});
  await page.tap('#appHeader h1');
  assert.equal(await page.locator('#appMenu').isVisible(),false);
  await update(true);
  assert.equal(await page.locator('#appBall').getAttribute('aria-label'),'关闭悬浮球');
  console.log('menu, appearance, capture state OK');
} finally {
  await browser.close();
}
