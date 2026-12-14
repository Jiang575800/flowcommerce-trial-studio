import {readFile} from 'node:fs/promises';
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
  const target = new URL(req.url());
  if (target.origin !== url.origin || (req.method() !== 'GET' && target.pathname !== '/api/video-generation/lab/state')) return route.abort();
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

async function download(action) {
  const pending = page.waitForEvent('download');
  await action();
  return readFile(await (await pending).path());
}

async function checkTextExport(rows, tt) {
  const event = page.waitForEvent('download');
  await act('copy-a');
  const file = await event;
  assert.ok(file.suggestedFilename().endsWith(tt ? '-Details-Copy.txt' : '-Aplus-Copy.txt'));
  const expected = rows.map(([title,body],i) => String(i+1).padStart(2,'0')+'   '+title+'\n'+body);
  assert.equal(await readFile(await file.path(),'utf8'),expected.join('\n\n'));
}

async function checkNarrowLayout() {
  const locale = page.locator('#ui-language');
  const previous = await locale.inputValue();
  await locale.selectOption('en');
  for (const [width,height] of [[390,844],[667,375]]) {
    await page.setViewportSize({width,height});
    const content = page.locator('#content:has(> #fc-content)');
    assert.ok(await content.evaluate(el => el.scrollWidth <= el.clientWidth+1));
    await find('[data-w130="copy-a"]').click({trial:true});
    await find('#primary').click({trial:true});
  }
  await page.setViewportSize({width:1440,height:1024});
  await locale.selectOption(previous);
}

async function checkOpenedControls() {
  if (await find('[data-w130="visual-settings"]').getAttribute('aria-expanded') === 'true') await act('visual-settings');
  const locale = page.locator('#ui-language'), previous = await locale.inputValue();
  await locale.selectOption('en');
  const reachable = async el => {
    await new Promise(requestAnimationFrame);
    const box = el.getBoundingClientRect();
    return el.contains(el.getRootNode().elementFromPoint(box.left+box.width/2,box.top+box.height/2));
  };
  for (const [width,height] of [[1024,768],[390,844]]) {
    await page.setViewportSize({width,height});
    await page.locator('#content:has(> #fc-content)').evaluate(el => el.scrollTop = 0);
    await act('edit-visual');
    await find('.lc-rich canvas').last().and(find('[data-valid="1"]')).waitFor();
    const buttons = await find('.lc-rich .lc-selector-bar button').all();
    assert.ok(buttons.length);
    for (const button of buttons) assert.ok(await button.evaluate(reachable),await button.innerText());
    await act('edit-visual');
    await act('visual-settings');
    await find('.lc-rich canvas').last().and(find('[data-valid="1"]')).waitFor();
    assert.ok(await find('#v130-prompt').evaluate(reachable),'production instructions obscured');
    assert.ok(await find('.lc-settings [data-w130="regen"]').evaluate(reachable),'update button obscured');
    await act('visual-settings');
  }
  await page.setViewportSize({width:1440,height:1024});
  await locale.selectOption(previous);
}

async function checkContent(platform) {
  const tt = platform==='tiktok';
  const expected = tt ? ['FC-12-A02','FC-12-A03','5'] : ['FC-12-O02','FC-12-A01','FC-12-A03','4','FC-12-O05'];
  const original = await rich();
  assert.equal(original.length,expected.length);
  await checkNarrowLayout();
  await checkTextExport(original,tt);
  await act('edit-visual');
  const picker = find('[data-switch130="rich"]');
  for (const [i,photo] of expected.entries()) {
    await act('select-asset',i);
    const cv = find('.lc-rich canvas[data-valid="1"]').nth(i);
    await cv.waitFor();
    assert.equal(await picker.inputValue(),photo);
    const field = name => find('[data-write130="rich"][data-property="'+name+'"]');
    assert.deepEqual([await field('t').inputValue(),await field('b').inputValue()],original[i]);
    const jpeg = await download(()=>act(tt?'saver':'savea'));
    const displayed = await cv.evaluate(c => c.toDataURL('image/jpeg',.943).split(',')[1]);
    assert.ok(jpeg.equals(Buffer.from(displayed,'base64')),'download differs from preview '+i);
    if (!tt && i===3) {
      const yellow = await cv.evaluate(c => {
        const data = c.getContext('2d').getImageData(0,c.height-12,c.width,12).data;
        for (let i=0;i<data.length;i+=4) if (data[i]>215 && data[i+1]>190 && data[i+2]<90) return true;
        return false;
      });
      assert.equal(yellow,false,'caption left in handle detail');
    }
  }
  await act('select-asset',0);
  const title = 'Merchant title for '+platform;
  await find('[data-write130="rich"][data-property="t"]').fill(title);
  await picker.selectOption('FC-12-O03');
  await checkTextExport([[title,original[0][1]],...original.slice(1)],tt);
  await act('preview');
  await find('.v130-shop .v130-art canvas[data-valid="1"]').first().waitFor();
  assert.equal((await rich())[0][0],title);
  if (!tt) assert.equal(await find('.a131 [data-live-title="0"]').innerText(),title);
  await page.reload({waitUntil:'domcontentloaded'});
  await step(4);
  await ready();
  await act('edit-visual');
  assert.equal(await picker.inputValue(),'FC-12-O03');
  assert.equal((await rich())[0][0],title);
  await settings();
  await act('reset');
  await act('regen');
  await find('#dialog [data-act="close"]').last().click();
  assert.equal((await rich())[0][0],title);
  await act('regen');
  await act('redo');
  await ready();
  assert.deepEqual(await rich(),original);
  assert.equal(await picker.inputValue(),expected[0]);
}

// A photo is added in product information, then selected in step five.
async function checkPhotoHandoff() {
  await step(0);
  const photos = find('.c25-photoarea .thumbs122 button');
  const previous = await photos.count();
  const name = 'Opening detail.jpg';
  const buffer = await readFile(new URL('../studio/thumbs/p124.jpg',import.meta.url));
  await find('#files').setInputFiles({name,mimeType:'image/jpeg',buffer});
  await photos.nth(previous).waitFor({state:'attached'});
  await step(4);
  await ready();
  const picker = find('[data-switch130="rich"]');
  if (!await picker.count()) await act('edit-visual');
  await picker.selectOption({label:name});
  const selected = await picker.inputValue();
  await act('edit-visual');
  await page.reload({waitUntil:'domcontentloaded'});
  await ready();
  await act('edit-visual');
  assert.equal(await picker.inputValue(),selected);
  assert.equal(await picker.locator('option:checked').innerText(),name);
}

try {
  for (const platform of ['amazon','tiktok']) {
    await references(platform);
    await checkOpenedControls();
    await checkContent(platform);
    console.log(platform,'selected competitors, saved edits, images, downloads, buyer and restore verified');
  }
  await checkPhotoHandoff();
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
