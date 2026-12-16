// 仅用于本机静态演示站。可通过 PLAYWRIGHT_MODULE 指定 Playwright 的 ESM 入口。
// node tests/cost-pricing.browser.mjs http://127.0.0.1:43220/
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] || 'http://127.0.0.1:43220/');
assert.ok(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost'].includes(base.hostname));
assert.ok(!base.username && !base.password);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({
  channel:process.env.CHROME_CHANNEL || 'chrome', headless:true, args:['--disable-crashpad-for-testing']
});
const context = await browser.newContext({
  viewport:{width:1440,height:980}, locale:'zh-CN', serviceWorkers:'block', acceptDownloads:false
});
await context.route('**/*',route=>{
  const req=route.request(), url=new URL(req.url());
  if (url.origin!==base.origin || !['GET','HEAD'].includes(req.method()) || /^\/api(?:\/|$)/.test(url.pathname)) {
    return route.abort('blockedbyclient');
  }
  return route.continue();
});
await context.routeWebSocket('**/*',socket=>socket.close());
const page = await context.newPage(), errors=[];
page.setDefaultTimeout(20000);
page.on('pageerror',error=>errors.push(error.message));
const cost = page.locator('#trial-host [data-quick-cost]');
const panel = page.locator('#trial-host [data-cost-competitors]');
const cards = panel.locator('.cmp-card');
const metric = id=>panel.locator('[data-pricing="'+id+'"]');
const budget = panel.locator('input[data-pricing-budget]');
const details = panel.locator('details[data-pricing-details]');
const overrides = details.locator('input[data-pricing-override]');
const risk = panel.locator('[data-pricing-risk]');
const field = name=>cost.locator('[data-cost-value="'+name+'"]');
const saved = ()=>cost.evaluate(el=>localStorage.getItem('flowcommerce.quick-cost.v1/'+el.dataset.quickCost));
const profits = ['before','before-rate','after','after-rate'];

async function ready(sku,platform) {
  await page.waitForFunction(([sku,platform])=>{
    const app=window.Integration;
    const host=app?.roots['trial-host']?.querySelector('[data-cost-competitors]');
    return window.FCStaticDemo && app?.route==='cost' && app.current()?.sku===sku &&
      host?.dataset.sku===sku && host.dataset.platform===platform &&
      host.shadowRoot?.querySelectorAll('.cmp-check').length===10;
  },[sku,platform]);
  await metric('suggested').waitFor();
}
async function switchTo(platform) {
  await panel.locator('[data-cost-platform="'+platform+'"]').click();
  await ready('FC-25',platform);
}
async function expand(open) {
  if (await details.evaluate(el=>el.open)!==open) await details.locator('summary').click();
  assert.equal(await details.evaluate(el=>el.open),open);
}
async function empty() {
  for (const id of profits) assert.equal((await metric(id).innerText()).trim(),'—',id);
  assert.doesNotMatch(await metric('suggested').innerText(),/\d/);
  assert.equal(await risk.evaluate(el=>el.hidden),true);
}
// 比较数值，不依赖币种符号、中文标签或价格区间分隔符。
const numbers = text=>(text.replaceAll(',','').match(/\d+(?:\.\d+)?/g) || []).map(Number);
async function amount(id,value) {
  const raw=await metric(id).innerText();
  const parts=numbers(raw);
  assert.equal(parts.length,1,id+' '+raw);
  const actual=/[-−]/.test(raw)?-parts[0]:parts[0];
  if (id.endsWith('-rate')) {
    const precision=raw.match(/\.(\d+)/)?.[1].length || 0;
    assert.ok(Math.abs(actual-value)<=0.5*10**(-precision)+1e-8,id+' '+raw+' ≈ '+value+'%');
  } else {
    assert.equal(actual,Math.round(value*100)/100,id+' '+raw);
  }
}
async function prices(suggested,minimum,maximum) {
  await amount('suggested',suggested);
  assert.deepEqual(numbers(await metric('range').innerText()),[minimum,maximum]);
}
async function economics(baseCost,promotion) {
  // 使用独立算式核对人民币利润、占售价比例和向上取到美分的美元保本价。
  const revenue=23.99*7, before=revenue*0.9-baseCost, after=before-promotion;
  await amount('before',before);
  await amount('before-rate',before/revenue*100);
  await amount('after',after);
  await amount('after-rate',after/revenue*100);
  await amount('floor',Math.ceil((baseCost+promotion)*100/6.3)/100);
  assert.equal(await risk.isVisible(),after<0);
}
async function narrowLayout() {
  await page.setViewportSize({width:390,height:844});
  await expand(true);
  const overflow=await panel.evaluate(async host=>{
    await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
    const controls=host.shadowRoot.querySelectorAll(
      '[data-pricing],[data-pricing-risk],[data-pricing-budget],[data-pricing-apply],[data-pricing-override],details[data-pricing-details]'
    );
    return [document.documentElement,document.querySelector('#content'),host,...controls].filter(el=>{
      const r=el.getBoundingClientRect();
      return r.width && (r.left < -1 || r.right > innerWidth+1 || el.scrollWidth>el.clientWidth+1);
    }).map(el=>el.outerHTML.split('>')[0]);
  });
  assert.deepEqual(overflow,[]);
  await overrides.first().click({trial:true});
  await expand(false);
  await panel.locator('[data-pricing-apply]').click({trial:true});
  await page.setViewportSize({width:1440,height:980});
}

try {
  base.hash='studio/25/amazon/1';
  await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:60000});
  await ready('FC-25','amazon');
  await empty();
  const labels=await cards.locator('.cmp-price').allInnerTexts();
  const index=value=>labels.findIndex(label=>numbers(label)[0]===value);
  const [low,mid,high,missing]=[13.99,23.99,49.99,undefined].map(index);
  assert.ok([low,mid,high,missing].every(i=>i>=0),JSON.stringify(labels));
  const pick=i=>cards.nth(i).locator('.cmp-check');
  await pick(missing).check();
  await empty();
  await pick(mid).check();
  await pick(low).check();
  await prices(18.99,13.99,23.99);
  await expand(true);
  assert.equal(await overrides.count(),3);
  // 修正价与页面卡片同序，即使用户的勾选顺序不同。
  const order=[low,mid,missing].sort((a,b)=>a-b);
  const correct=(i,value)=>overrides.nth(order.indexOf(i)).fill(String(value));
  await correct(low,12.345);
  await pick(high).check();
  await prices(36.99,23.99,49.99);
  await pick(high).uncheck();
  assert.equal(await overrides.nth(order.indexOf(low)).inputValue(),'12.345');
  await correct(low,13.96);
  await prices(18.98,13.96,23.99); // 18.975 美元应向上取到 18.98
  const unit=await field('manualUnit').inputValue();
  await field('manualUnit').fill('两件装');
  await prices(18.99,13.99,23.99);
  await field('manualUnit').fill(unit);
  await prices(18.98,13.96,23.99);
  await correct(missing,19.50);
  await prices(19.50,13.96,23.99);
  await expand(false);
  await prices(19.50,13.96,23.99);
  await expand(true);
  assert.equal(Number(await overrides.nth(order.indexOf(missing)).inputValue()),19.50);
  await correct(low,13.99);
  await expand(false);
  await pick(missing).uncheck();
  await pick(high).check();
  await prices(23.99,13.99,49.99);

  const quote=i=>cost.locator('[data-cost-offer="reference-'+i+'"]');
  await quote(0).click();
  // 回归旧版合计运费模式；分段计费另由物流联动测试覆盖。
  await cost.locator('[data-lg-action="legacy"]').click();
  const assumptions=cost.locator('.quick-assumptions');
  if (!await assumptions.evaluate(el=>el.open)) await assumptions.locator('summary').click();
  for (const [name,value] of Object.entries({
    qty:100,retail:30.50,fx:7,freight:6,pack:2,customs:1,rebate:0.50,fee:10,loss:1.50,fixed:100
  })) await field(name).fill(String(value));
  await budget.fill('0');
  // 采购价 35 元，包装、税费、退税、运费、售后和固定分摊共 11 元。
  await economics(46,0);
  await quote(1).click();
  await economics(47.50,0);
  await field('freight').fill('7');
  await field('qty').fill('50');
  await economics(49.50,0);
  await field('manualPrice').fill('30');
  await economics(43,0);
  const beforeInvalid=await saved();
  for (const invalid of ['-3','1.234']) {
    await budget.fill(invalid);
    await cost.locator('[data-cost-save]').click();
    assert.equal(await saved(),beforeInvalid);
    assert.equal((await metric('after').innerText()).trim(),'—');
  }
  await budget.fill('200');
  await economics(43,200);
  assert.equal(Number(await field('promotion').inputValue()),200);
  assert.equal(await cost.locator('[data-cost-part=deficit]').isVisible(),true);
  await field('promotion').fill('20');
  assert.equal(Number(await budget.inputValue()),20);
  assert.equal(await cost.locator('.quick-bar [data-cost-part=promotion]').isVisible(),true);
  await economics(43,20);
  await narrowLayout();
  assert.equal(Number(await field('retail').inputValue()),30.50);
  await cost.locator('[data-cost-save]').click();
  const previous=await saved();
  assert.equal(Number(JSON.parse(previous).retail),30.50);
  assert.equal(Number(JSON.parse(previous).promotion),20);
  await panel.locator('[data-pricing-apply]').click();
  assert.equal(Number(await field('retail').inputValue()),23.99);
  assert.equal(Number(await cost.locator('[data-cost-range=retail]').inputValue()),23.99);
  assert.equal(await saved(),previous);
  await economics(43,20);
  const shown=await cost.locator('[data-cost-output=afterPromotion]').innerText();
  assert.deepEqual(numbers(shown),[...numbers(await metric('after').innerText()),...numbers(await metric('after-rate').innerText())]);

  await switchTo('tiktok');
  assert.equal(await panel.locator('.cmp-check:checked').count(),0);
  await empty();
  await pick(0).check();
  await pick(2).check();
  await prices(44.63,4.26,84.99);
  await switchTo('amazon');
  assert.equal(await panel.locator('.cmp-check:checked').count(),3);
  await prices(23.99,13.99,49.99);
  await page.reload({waitUntil:'domcontentloaded'});
  await ready('FC-25','amazon');
  assert.equal(Number(await field('retail').inputValue()),30.50);
  assert.equal(Number(await budget.inputValue()),20);
  await prices(23.99,13.99,49.99);

  await page.evaluate(()=>FCHub.open(1,'amazon',1));
  await ready('FC-01','amazon');
  assert.match(await cards.first().locator('.cmp-price').innerText(),/TWD/);
  await pick(0).check();
  await pick(1).check();
  await empty();
  await expand(true);
  await overrides.nth(0).fill('14');
  await overrides.nth(1).fill('16.01');
  await prices(15.01,14,16.01);
  assert.deepEqual(errors,[]);
  console.log('竞品定价、修正价、报价联动、推广前后利润、保本价、平台隔离、临时代入和手机布局通过');
} finally {
  await browser.close();
}
