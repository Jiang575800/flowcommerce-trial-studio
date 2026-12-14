// Run against a local Studio server with Playwright Core and Chrome.
// NODE_PATH=.demo-data/copy/node_modules node scripts/check-listing-copy.mjs 43671
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';

const {chromium} = createRequire(import.meta.url)('playwright-core');
const port = Number(process.argv[2] || 43220);
const origin = new URL('http://127.0.0.1:' + port).origin;
const browser = await chromium.launch({channel:'chrome',headless:true});
try {
  // A fresh context keeps test drafts out of the merchant's browser profile.
  const context = await browser.newContext({viewport:{width:1440,height:1080}});
  const errors = [];
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin !== origin || /\/(generate|model)(\/|$)/.test(url.pathname)) return route.abort();
    return route.continue();
  });
  const find = selector => page.locator('#fc-content ' + selector);
  const act = (name,index = 0) => find('[data-copy-action="' + name + '"]').nth(index).click();
  const field = name => find('[data-copy-field="' + name + '"]');
  const summary = () => page.evaluate(() => window.FCHub.snapshot);
  const change = name => find('[data-channel="' + name + '"]').click();
  const ready = () => find('.lc-copy-workspace').waitFor({state:'visible'});
  await page.goto(origin + '/#studio/12/amazon/2',{waitUntil:'domcontentloaded'});
  await ready();
  const amazon = await summary();
  assert.equal(amazon.title.length,63);
  assert.equal(amazon.sku,'FC-12');
  assert.equal(amazon.highlight.length,110);
  await act('settings');
  assert.equal(await find('.lc-settings details').count(),0);
  assert.doesNotMatch(await find('.lc-settings').innerText(),/样稿|存档|离线演示/);
  await act('settings');
  await act('edit');
  await field('title').fill('a'.repeat(76));
  await act('save');
  assert.equal(await field('title').getAttribute('aria-invalid'),'true');
  await act('cancel');
  assert.equal((await summary()).title,amazon.title);

  const edited = 'Weekend travel essentials within easy reach';
  await act('edit');
  await field('highlight').fill(edited);
  await act('preview');
  assert.equal((await summary()).highlight,amazon.highlight);
  await act('save');
  await page.reload({waitUntil:'domcontentloaded'});
  await ready();
  assert.equal((await summary()).highlight,edited);
  const download = page.waitForEvent('download');
  await act('export');
  const text = await readFile(await (await download).path(),'utf8');
  for (const value of [amazon.title,edited,...amazon.bullets,amazon.desc,amazon.keywords]) assert.ok(text.includes(value));

  await act('settings');
  await act('preset',0);
  await act('preset',2);
  await act('update');
  assert.notEqual(await find('.lc-copy-lead h3').innerText(),amazon.title);
  assert.equal((await summary()).title,amazon.title);
  await act('cancel');
  await find('#primary').click();
  await find('.lc-album').waitFor();
  await find('[data-step="7"]').click();
  assert.equal(await find('.lc-buyer-highlight').innerText(),edited);
  assert.equal(await find('.lc-buyer-desc p').count(),4);
  assert.ok(!(await find('.v130-shop').innerText()).includes(amazon.keywords));
  await find('[data-step="2"]').click();
  await change('tiktok');
  const tiktok = await summary();
  assert.equal(tiktok.bullets.length,3);
  assert.equal(tiktok.desc.split('\n\n').length,6);
  await act('edit');
  assert.equal(await field('highlight').count(),0);
  await field('desc').fill('Two words 中文 123');
  await act('save');
  assert.equal(await field('desc').getAttribute('aria-invalid'),'true');
  await act('cancel');
  // Wide enough to show the module tabs, too narrow for English on one line.
  await page.setViewportSize({width:667,height:375});
  await page.locator('#ui-language').selectOption('en');
  const fits = el => el.scrollWidth <= el.clientWidth + 1;
  for (const step of [2,7,2]) {
    if (step !== (await page.evaluate(() => FCHub.status.stage))) await find('[data-step="' + step + '"]').click();
    await find(step === 2 ? '.lc-copy-sheet' : '.lc-buyer-desc').waitFor();
    assert.ok(await page.locator('#subnav .pm-product-nav .area-tabs').evaluate(fits));
    assert.ok(await page.locator('#content:has(> #fc-content)').evaluate(fits));
    await find('#primary').click({trial:true});
  }
  await page.setViewportSize({width:390,height:844});
  for (const locale of ['zh-Hant','en','zh-Hans']) {
    await page.locator('#ui-language').selectOption(locale);
    assert.equal(await find('.lc-copy-lead h3').innerText(),tiktok.title);
    assert.ok(await find('.lc-copy-workspace').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  }
  await change('amazon');
  assert.equal((await summary()).highlight,edited);
  await act('settings');
  page.once('dialog',dialog => dialog.accept());
  await act('restore');
  assert.equal((await summary()).highlight,amazon.highlight);
  assert.deepEqual((await summary()).rich,amazon.rich);

  // Simulate an old partial save and an intentionally blank mobile draft in
  // this isolated context. Do not clear storage or alter any existing profile.
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.startsWith('flowcommerce.studio.local.v1.draft.'));
    const saved = JSON.parse(localStorage.getItem(key));
    const source = FCsampleData.art.items.find(row => row.asin === saved.catalog25);
    for (const [market,draft] of Object.entries(saved.drafts)) {
      const mobile = market.startsWith('tiktok/');
      const work = draft.w130;
      delete work.copyRevision;
      delete work.copyPromptRevision;
      work.ran[2] = work.p[0] = source.prompts[Number(mobile)][0];
      work.res.copy = mobile ? {title:'',bullets:[],desc:'',keywords:''} :
        {...source.am, title:'Saved seller title', bullets:['Manual first point', ...source.am.bullets.slice(1)]};
    }
    localStorage.setItem(key,JSON.stringify(saved));
  });
  await page.reload({waitUntil:'domcontentloaded'});
  await ready();
  const migrated = await summary();
  assert.equal(migrated.title,'Saved seller title');
  assert.equal(migrated.bullets[0],'Manual first point');
  assert.equal(migrated.bullets[1],amazon.bullets[1]);
  assert.equal(migrated.highlight,amazon.highlight);
  await change('tiktok');
  assert.equal(await find('#primary').innerText(),'生成商品文案');
  await find('#primary').click();
  assert.equal(await find('.lc-copy-lead h3').innerText(),tiktok.title);
  await act('save');
  assert.equal((await summary()).title,tiktok.title);

  // Cancelling a stale edit must not roll back the copy used by promotion.
  await act('edit');
  await field('title').fill('Unsaved edits from the older window');
  const other = await context.newPage();
  other.on('pageerror', error => errors.push(error.message));
  await other.goto(origin + '/#studio/12/tiktok/2',{waitUntil:'domcontentloaded'});
  const inOther = selector => other.locator('#fc-content ' + selector);
  await inOther('[data-copy-action="edit"]').click();
  const latest = 'Travel Toiletry Bag with a Quick Access Front Pocket';
  await inOther('[data-copy-field="title"]').fill(latest);
  await inOther('[data-copy-action="save"]').click();
  const promotionTitle = () => page.evaluate(id =>
    JSON.parse(localStorage.getItem('fc-handoff.' + id + '-tiktok')).title, tiktok.id);
  assert.equal(await promotionTitle(),latest);
  await act('save');
  assert.equal(await field('title').inputValue(),'Unsaved edits from the older window');
  await act('cancel');
  await ready();
  assert.equal(await promotionTitle(),latest);
  await page.reload({waitUntil:'domcontentloaded'});
  await ready();
  assert.equal((await summary()).title,latest);
  await other.close();
  assert.deepEqual(errors,[]);
  console.log('Listing copy checks passed in Chrome on port ' + port);
} finally {
  await browser.close();
}
