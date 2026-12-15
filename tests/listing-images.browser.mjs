// Run against a local FlowCommerce preview with Playwright in a fresh browser context.
// node tests/listing-images.browser.mjs http://127.0.0.1:43220/
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:43220/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({
  ...(process.env.VIDEO_LAB_CHROMIUM
    ? {executablePath:process.env.VIDEO_LAB_CHROMIUM} : {channel:process.env.CHROME_CHANNEL || 'chrome'}),
  args:['--disable-crashpad-for-testing']
});
const page = await browser.newPage({viewport:{width:1440,height:960},locale:'zh-CN',acceptDownloads:true});
page.setDefaultTimeout(12000);
const errors = [];
page.on('pageerror', error => errors.push(error.message));
await page.route('**/*', route => {
  const url = new URL(route.request().url());
  return url.origin === base.origin || ['data:', 'blob:'].includes(url.protocol) ? route.continue() : route.abort();
});

const expected = ['O01','O02','A01','A02','A03','O05'].map(id => 'FC-12-' + id);
const all = ['O01','O02','O03','O04','O05','A01','A02','A03','A04'].map(id => 'FC-12-' + id);
const find = selector => page.locator('#fc-content ' + selector);
const click = name => find('[data-w130="' + name + '"]').first().click();
const picker = find('[data-switch130="gallery"]');
const thumbs = '.lc-thumbs canvas';
const banned = /材质记录|样稿参考|依据存档|离线演示|原详情图|原始素材|模拟拍摄|演示图片|旧版素材|Video Lab|FC-12-[AO]0\d/i;
const paint = async (count=6, selector=thumbs) => {
  await page.waitForFunction(([selector,count]) => {
    const root = document.querySelector('#fc-content')?.shadowRoot;
    return root?.querySelectorAll(selector + '[data-valid="1"]').length === count;
  }, [selector,count]);
};
async function select(index, count=6) {
  await find('.lc-thumbs button').nth(index).click();
  await paint(count);
}
async function hashes(selector=thumbs) {
  return find(selector).evaluateAll(canvases => Promise.all(canvases.map(async cv => {
    const file = await new Promise(resolve => cv.toBlob(resolve, 'image/jpeg', .943));
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()));
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  })));
}
async function visit(platform, product=12) {
  await page.goto(base.href + '#studio/' + product + '/' + platform + '/3', {waitUntil:'domcontentloaded'});
  await page.waitForFunction(([id,p]) => {
    const current = window.FCHub?.status;
    return current?.i === id && current.platform === p && current.stage === 3;
  }, [product,platform]);
  await paint();
}
async function actions(platform) {
  await visit(platform);
  const initial = await hashes();
  assert.equal(new Set(initial).size, 6);
  await click('visual-settings');
  assert.equal(await find('.v130-proof').count(), 0);
  await click('edit-visual');
  assert.doesNotMatch(await find('#body').textContent(), banned);
  assert.deepEqual(await picker.locator('option').evaluateAll(options => options.map(o => o.value)), all);
  for (const [index,id] of expected.entries()) {
    await select(index);
    assert.equal(await picker.inputValue(), id);
    assert.deepEqual(await hashes('.lc-photo-hero canvas'), [initial[index]]);
  }
  await select(2);
  for (const language of ['en','zh-Hant','zh-Hans']) {
    await page.evaluate(language => window.UII18n.set(language), language);
    await paint();
    const text = await find('#body').innerText();
    const prompt = await find('#v130-prompt').inputValue();
    if (language === 'en') assert.doesNotMatch(text + prompt, /\p{Script=Han}/u);
    if (language === 'zh-Hant') assert.match(prompt, /白底主圖/);
    assert.equal(await picker.inputValue(), expected[2]);
    for (const width of [390,1440]) {
      await page.setViewportSize({width,height:844});
      const reachable = await find('#primary').evaluate(button => {
        const b = button.getBoundingClientRect();
        const g = document.querySelector('#flow-guide')?.shadowRoot?.querySelector('#launch')?.getBoundingClientRect();
        return document.documentElement.scrollWidth <= innerWidth && b.right <= innerWidth &&
          (!g?.width || b.right <= g.left || b.bottom <= g.top || b.top >= g.bottom);
      });
      assert.ok(reachable, platform + ' ' + language + ' gallery footer at ' + width);
    }
  }
  await click('bigg');
  await find('#dialogBody canvas[data-valid="1"]').waitFor();
  assert.deepEqual(await hashes('#dialogBody canvas'), [initial[2]]);
  await page.keyboard.press('Escape');
  const [download] = await Promise.all([page.waitForEvent('download'),click('saveg')]);
  const file = await readFile(await download.path());
  assert.equal(createHash('sha256').update(file).digest('hex'), initial[2]);

  // The no-text, detail-first and shorter gallery presets compose and reset.
  for (const value of ['副图不加字','细节优先','只留四张']) {
    await find('[data-w130=append][data-z="' + value + '"]').click();
  }
  await click('regen');
  await paint(4);
  await select(1,4);
  assert.equal(await picker.inputValue(), expected[2]);
  assert.equal(await find('[data-vtext]').isChecked(), false);
  await click('reset');
  await click('regen');
  await paint();
  assert.deepEqual(await hashes(), initial);

  for (const id of [all[2],all[3],all[8]]) {
    await picker.selectOption(id);
    await paint();
    assert.equal(await picker.inputValue(), id);
    assert.ok(!(await hashes('.lc-photo-hero canvas')).some(hash => initial.includes(hash)));
  }
  await click('next');
  await paint();
  assert.equal(await picker.inputValue(), all[8]);
  await click('prev');
  await click('front');
  await paint();
  assert.equal(await picker.inputValue(), all[8]);
  assert.equal(await find('[data-vtext]').count(), 0);
  await select(5);
  await click('drop');
  await paint(5);
  await click('add');
  await paint();
  await select(2);
  await find('[data-vtext]').uncheck();
  await find('[data-vtext]').check();
  await find('textarea[data-property=t]').fill(platform + ' label');
  await click('edit-visual');
  await paint();
  const edited = await hashes();
  assert.notEqual(edited[0],initial[0]);
  assert.notEqual(edited[2],initial[2]);
  await click('regen');
  await find('[data-w130=redo]').waitFor();
  await page.keyboard.press('Escape');
  await page.reload({waitUntil:'domcontentloaded'});
  await paint();
  assert.deepEqual(await hashes(), edited);
  await click('preview');
  await paint(6, '[data-vpic] canvas');
  assert.deepEqual(await hashes('[data-vpic] canvas'), edited);
  assert.deepEqual(await hashes('.v130-large canvas'), [edited[0]]);
  console.log(platform + ' gallery, download, edit, restore and buyer preview passed');
  return {initial,edited};
}

try {
  const amazon = await actions('amazon');
  const tiktok = await actions('tiktok');
  assert.deepEqual(amazon.initial,tiktok.initial);
  assert.notDeepEqual(amazon.edited,tiktok.edited);
  await visit('amazon');
  assert.deepEqual(await hashes(), amazon.edited);
  assert.equal(await find('button[data-step="1"]').count(),0);
  await page.evaluate(()=>FCHub.open(12,'amazon',1));
  await page.waitForFunction(()=>Integration.route==='cost' && location.hash==='#flow/cost' &&
    Integration.current()?.sku==='FC-12');
  const card=page.locator('#trial-host [data-cost-competitors][data-sku="FC-12"][data-platform=amazon] .cmp-card').first();
  const url = await card.locator('.cmp-actions a').getAttribute('href');
  await card.locator('.cmp-check').check();
  await page.evaluate(()=>FCHub.open(12,'amazon',3));
  await page.waitForFunction(()=>Integration.route==='fc-listing' && location.hash==='#studio/12/amazon/3' &&
    FCHub.status?.selected===1);
  await paint();
  assert.deepEqual(await hashes(),amazon.edited);
  await click('visual-settings');
  assert.equal(await find('.lc-settings .v130-proof a').getAttribute('href'), url);
  await click('regen');
  await click('redo');
  await paint();
  assert.deepEqual(await hashes(), amazon.initial);
  await visit('tiktok');
  assert.deepEqual(await hashes(), tiktok.edited);
  for (const id of [3,9]) {
    await visit('amazon', id);
    await click('visual-settings');
    await click('edit-visual');
    assert.doesNotMatch(await find('#body').textContent(), banned);
    assert.equal(await picker.locator('option[value^="FC-12-"]').count(), 0);
  }
  assert.deepEqual(errors, []);
  console.log('Platform isolation, product isolation and selected competitors passed');
} finally {
  await browser.close();
}
