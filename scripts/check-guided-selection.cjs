// Run against either local entry with its default data and a fresh browser profile.
// The two possible sources share a user flow, but only the historical one calls the API.
const {chromium} = require('playwright');
const assert = require('node:assert/strict');

async function check(url) {
  const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN'});
    const errors = [];
    let recommendations = 0;
    page.setDefaultTimeout(30000);
    page.on('pageerror',error => errors.push(error.message));
    page.on('response',response => {
      if (new URL(response.url()).pathname === '/api/v1/selection/recommendations' && response.ok()) recommendations++;
    });
    await page.goto(new URL('/#flow/research',url).href,{timeout:90000});
    const dock = page.locator('#flow-guide');
    const input = dock.locator('#answer');
    const send = async text => {await input.fill(text);await input.press('Enter');};
    const state = () => page.evaluate(() => ({
      route:Integration.route, id:Integration.current()?.id,
      market:Integration.db().context.market, platform:Integration.bridge.a.current().platform
    }));
    const asin = async i => {
      const content = await dock.locator('.recommendations .pick').nth(i).locator('small').first().innerText();
      return content.match(/B[A-Z0-9]{9}/)?.[0];
    };
    const verifyRoute = async (route,product) => {
      await page.waitForFunction(name => Integration.route === name,route);
      const current = await state();
      assert.equal(current.market,'US');
      assert.equal(current.platform,'Amazon');
      assert.ok(product && current.id.includes(product),JSON.stringify(current));
      console.log(current);
    };
    await dock.locator('#launch').click();
    await input.waitFor();
    const before = await state();
    for (const text of ['不要整理美国 Amazon 的商品','美国 Amazon 市场适合试销吗？']) {
      await send(text);
      await dock.locator('#feedback:not(:empty)').waitFor();
      assert.deepEqual(await state(),before);
      assert.equal(await dock.locator('.recommendations').count(),0);
    }
    for (const text of ['把美国站 Amazon 上适合试销的商品整理给我','帮我整理一下美区 Amazon 的推荐商品']) {
      await send(text);
      await dock.locator('[data-candidate="1"]').waitFor();
      assert.equal((await state()).route,'research');
      assert.equal((await state()).id,before.id);
      assert.ok(await asin(0));
      await dock.locator('[data-action=hide-results]').click();
    }
    const brief = '我想做美国 Amazon 市场';
    const live = recommendations > 0;
    if (live) {
      await page.route('**/api/v1/research/contexts',route =>
        route.fulfill({status:503,json:{message:'测试中断，重试选品'}}),{times:1});
      await send(brief);
      await dock.locator('#feedback').filter({hasText:'测试中断'}).waitFor();
      assert.equal((await state()).route,'research');
      assert.equal((await state()).id,before.id);
    }
    await send(brief);
    await dock.locator('[data-action=evidence]').click();
    const source = await dock.locator('.recommendations .provenance').innerText();
    assert.match(source,live ? /历史/ : /演示|展示/);
    const first = await asin(0);
    await verifyRoute('cost',first);
    await dock.locator('[data-action=hide-results]').click();
    await dock.locator('[data-action=repick]').click();
    await dock.locator('[data-candidate="1"]').waitFor();
    const second = await asin(1);
    assert.notEqual(second,first);
    await dock.locator('[data-candidate="1"]').click();
    await verifyRoute('cost',second);
    for (const route of ['fc-listing','work']) {
      await dock.locator('.handoff [data-route="'+route+'"]').click();
      await verifyRoute(route,second);
    }
    assert.deepEqual(errors,[]);
    console.log('PASS',source,{first,second,recommendations});
  } finally {
    await browser.close();
  }
}
check(process.argv[2] || 'http://127.0.0.1:43220').catch(error => {console.error(error);process.exitCode=1;});
