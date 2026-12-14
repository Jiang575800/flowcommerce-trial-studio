// Run in an isolated profile against a local preview. Supply PLAYWRIGHT_MODULE
// when Playwright Core is installed outside the repository's dependencies.
import assert from 'node:assert/strict';
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright-core');
const url = new URL(process.argv[2] || 'http://127.0.0.1:43220/');
assert.ok(['localhost','127.0.0.1'].includes(url.hostname));
const browser = await chromium.launch({channel:'chrome'});
const context = await browser.newContext({viewport:{width:1440,height:1024},acceptDownloads:true});
const page = await context.newPage(), errors = [];
page.setDefaultTimeout(12000);
await context.route('**/*', route => {
  const req = route.request();
  if (new URL(req.url()).origin !== url.origin || req.method() !== 'GET') return route.abort();
  return route.continue();
});
page.on('pageerror', e => errors.push(e.message));
page.on('response', r => { if (r.status() >= 400) errors.push(r.status()+' '+r.url()); });
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
const find = s => page.locator('#fc-content').locator(s);
const act = (name,i=0) => find('[data-w130="'+name+'"]').nth(i).click();
const step = i => find('[data-step="'+i+'"]').first().click();
const rich = () => page.evaluate(() => FCHub.snapshot.rich);
const ready = () => find('.lc-rich canvas[data-valid="1"]').first().waitFor();
const settings = async () => {
  if (await find('[data-w130="visual-settings"]').getAttribute('aria-expanded') !== 'true') await act('visual-settings');
};
const hidden = /样稿|存档|离线演示|模拟拍摄|原详情图|材质记录|同款演示|Video Lab|AI 白底/;

async function references(platform) {
  await page.goto(url.href+'#studio/12/'+platform+'/4',{waitUntil:'domcontentloaded'});
  await ready();
  assert.equal(await find('.lc-source-note').count(),0);
  await settings();
  assert.equal(await find('.v130-proof').count(),0);
  await step(1);
  const card = find('.cmp-card').first();
  const href = await card.locator('.cmp-actions a').evaluate(a => a.href);
  await card.locator('.cmp-check').check();
  await step(4);
  await settings();
  await find('.v130-proof summary').click();
  assert.deepEqual(await find('.v130-proof a').evaluateAll(links => links.map(a=>a.href)),[href]);
  await act('edit-visual');
  assert.doesNotMatch(await find('#body').textContent(),hidden);
  await page.reload({waitUntil:'domcontentloaded'});
  await ready();
  await settings();
  assert.deepEqual(await find('.v130-proof a').evaluateAll(links => links.map(a=>a.href)),[href]);
  await step(1);
  await card.locator('.cmp-check').uncheck();
  await step(4);
  await settings();
  assert.equal(await find('.v130-proof').count(),0);
}

try {
  for (const platform of ['amazon','tiktok']) {
    await references(platform);
    console.log(platform,'selected references, editor and labels verified');
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
