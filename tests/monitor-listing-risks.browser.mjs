// 先用 FLOW_PUBLIC_STATIC_DEMO=1 启动本地服务，再运行 node tests/monitor-listing-risks.browser.mjs http://127.0.0.1:43616/
import assert from 'node:assert/strict';

const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base = new URL(process.argv[2] || 'http://127.0.0.1:43616/');
assert.ok(['localhost', '127.0.0.1'].includes(base.hostname));
const browser = await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome'});
const desktop = {width:1330, height:900};
const page = await browser.newPage({viewport:desktop, locale:'zh-CN', serviceWorkers:'block'});
const errors = [], requests = [];
const current = 'B01N20YR6B', other = 'B0OTHER001', parent = 'B0PARENT01';
const url = asin => 'https://www.amazon.com/dp/' + asin;
const find = selector => page.locator(selector);
const card = find('.fc-monitor .fc-risk-card:not(.fc-transaction-card)');
const dialog = find('#fc-data-dialog');
const result = dialog.locator('[data-fc-check-result]');
const trend = find('.fc-trend-card');
const count = async () => {
  assert.equal((await find('.fc-header-actions .fc-risk-badge').innerText()).trim(), '2');
  for (const kind of ['variation', 'keywords']) {
    assert.match(await card.locator('[data-fc-risk-kind="' + kind + '"]').innerText(), /\b1\b/);
  }
};
const close = async () => {
  await dialog.locator('[data-fc-close-dialog]').click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(new URL(page.url()).hash, '#flow/monitor');
};
const narrow = async () => {
  await page.setViewportSize({width:375, height:812});
  const fits = await dialog.evaluate(el => el.getBoundingClientRect().width <= innerWidth &&
    [el, el.querySelector('.fc-data-dialog-body')].every(node => node.scrollWidth <= node.clientWidth + 1));
  assert.ok(fits, '窄屏弹窗横向溢出');
  await page.setViewportSize(desktop);
};
const inspect = async title => {
  await dialog.locator('#fc-check-go').click();
  await result.filter({hasText:title}).waitFor();
  assert.equal(new URL(page.url()).hash, '#flow/monitor');
};
page.setDefaultTimeout(15000);
page.on('pageerror', error => errors.push(error.stack));

try {
  // 拦截商品读取，用不同链接验证数据隔离、无变体和读取失败等情况。
  await page.route('**/*', route => {
    const request = route.request(), target = new URL(request.url());
    if (target.origin !== base.origin) return route.abort();
    if (target.pathname !== '/api/monitor/amazon-inspect') return route.continue();
    const input = request.postDataJSON();
    requests.push({method:request.method(), ...input});
    const asin = input.url.split('/').at(-1);
    if (asin==='B0BLOCK001') return route.fulfill({status:422,json:{code:'NO_PRODUCT'}});
    const family=asin===current ? parent : null;
    const title=asin===current ? 'Static cling window film 17.5 inch' : '20L Nylon Travel Backpack';
    const children=family?[{asin:'B0CHILD001',label:'Black / S'},{asin,label:'Clear / M'},
      {asin:'B0CHILD002',label:'Black / L'},{asin:'B0CHILD003',label:'Gray / M'}]:[];
    return route.fulfill({json:{asin,market:'amazon.com',url:url(asin),title,source:'public',
      observedAt:new Date().toISOString(),complete:false,parentAsin:family,familyAsin:family,
      children,bullets:[],description:''}});
  });
  await page.goto(new URL('#flow/monitor', base).href, {waitUntil:'domcontentloaded'});
  await card.locator('[data-fc-inspect]').waitFor();
  await find('[data-fc-example][aria-pressed="true"]').waitFor();
  await find('[data-fc-example]').click();
  await find('[data-fc-example][aria-pressed="false"]').waitFor();
  assert.match(await card.innerText(), /—/);
  await find('[data-fc-example]').click();
  await card.locator('[data-fc-risk-kind="variation"]').filter({hasText:'1'}).waitFor();
  await count();

  // 先故意切到其他尺码和销售额，避免误把初始黑色 M 的默认曲线当成联动成功。
  await trend.locator('[data-fc-variant="size"]').selectOption('L', {force:true});
  await trend.locator('[data-fc-metric="revenue"]').click();
  await card.locator('[data-fc-risk-kind="variation"]').click();
  const impact = dialog.locator('[data-fc-impact]').first();
  await impact.waitFor();
  assert.match(await dialog.innerText(), /疑似拆分/);
  assert.match(await dialog.innerText(), /52\.2%/);
  await narrow();
  await impact.click();
  await dialog.waitFor({state:'hidden'});
  const marker = trend.locator('[data-fc-split-marker]');
  await marker.first().waitFor({state:'attached'});
  assert.equal(await trend.locator('[data-fc-metric="units"]').getAttribute('aria-pressed'), 'true');
  assert.equal(await trend.locator('[data-fc-variant="color"]').inputValue(), 'black');
  assert.equal(await trend.locator('[data-fc-variant="size"]').inputValue(), 'M');
  for (const series of ['total','variant']) {
    assert.ok(await trend.locator('[data-fc-series="' + series + '"] circle').count());
  }
  assert.match(await trend.locator('.fc-impact-note').innerText(), /52\.2%/);
  await trend.locator('[data-fc-clear-impact]').click();
  await marker.first().waitFor({state:'detached'});
  assert.equal(await trend.locator('[data-fc-metric="revenue"]').getAttribute('aria-pressed'), 'true');
  await trend.locator('[data-fc-metric="units"]').click();
  assert.equal(await trend.locator('[data-fc-variant="size"]').inputValue(), 'L');
  await card.locator('[data-fc-risk-kind="variation"]').click();
  await impact.click();
  await marker.first().waitFor({state:'attached'});
  await trend.locator('[data-fc-variant="size"]').selectOption('L', {force:true});
  await marker.first().waitFor({state:'detached'});

  await card.locator('[data-fc-risk-kind="keywords"]').click();
  await dialog.filter({hasText:'关键词一致性'}).waitFor();
  const text = await dialog.innerText();
  for (const word of ['变更前', '变更后', '不一致']) assert.ok(text.includes(word), word);
  await narrow();
  await dialog.locator('[data-lr-check]').click();
  await dialog.locator('[data-lr-back]').click();
  await dialog.locator('[data-lr-group="keywords"][aria-pressed=true]').waitFor();
  await close();

  await card.locator('[data-fc-inspect]').click();
  assert.equal(await dialog.locator('#fc-check-url').inputValue(), url(current));
  const input=dialog.locator('#fc-check-url');
  const message=dialog.locator('.lr-message');
  const noExtras=async()=>{
    assert.equal(await dialog.locator('input,textarea').count(),1);
    assert.doesNotMatch(await dialog.innerText(),/手动录入|对照|历史|导入网页|拆分|一致性|销量|保存|上次/);
  };
  await noExtras();
  await inspect('Static cling window film');
  await noExtras();
  assert.equal(await result.locator('.lr-parent .lr-asin').innerText(),parent);
  assert.match(await result.innerText(),/当前父子关系/);
  assert.match(await result.innerText(),/商品关键词/);
  assert.match(await result.locator('.lr-terms').innerText(),/window film/i);
  assert.equal(await result.locator('.lr-child[aria-current=true] a').innerText(),current);
  assert.match(await result.locator('.lr-child').first().innerText(),/Clear \/ M/);
  assert.equal(await result.locator('.lr-child:visible').count(),3);
  await result.locator('summary').click();
  assert.equal(await result.locator('.lr-child:visible').count(),4);
  await narrow();
  await input.fill(url(other)+'?ref=track');
  assert.equal(await result.innerText(),'');
  await input.press('Enter');
  await result.filter({hasText:'20L Nylon Travel Backpack'}).waitFor();
  await noExtras();
  assert.match(await result.innerText(),/未提供可识别的父子关系/);
  assert.doesNotMatch(await result.innerText(),/Clear|Static cling|B0PARENT01|贴膜/);
  assert.match(await result.locator('.lr-terms').innerText(),/Nylon/);
  await narrow();
  assert.deepEqual(requests,[{method:'POST',url:url(current)},{method:'POST',url:url(other)}]);
  await input.fill(url('B0BLOCK001'));
  await dialog.locator('#fc-check-go').click();
  await message.filter({hasText:'未能读取'}).waitFor();
  assert.equal(await result.innerText(),'');
  await noExtras();
  await input.fill('https://example.com/dp/'+other);
  await dialog.locator('#fc-check-go').click();
  await message.filter({hasText:'亚马逊商品'}).waitFor();
  assert.equal(requests.length,3);
  await close();
  await count();
  assert.deepEqual(errors, []);
  console.log('监控页通过子链接销量联动、关键词核对、仅凭链接展示当前规格与关键词、切换链接、错误处理与窄屏检查。');
} finally {
  await browser.close();
}
