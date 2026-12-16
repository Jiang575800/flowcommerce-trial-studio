// 仅用于本机静态演示站。可通过 PLAYWRIGHT_MODULE 指定 Playwright 的 ESM 入口。
// node tests/cost-warehouse.browser.mjs http://127.0.0.1:43216/
import assert from 'node:assert/strict';

const base = new URL(process.argv[2] || 'http://127.0.0.1:43216/');
assert.ok(['http:', 'https:'].includes(base.protocol) && ['127.0.0.1', 'localhost'].includes(base.hostname));
assert.ok(!base.username && !base.password);
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({
  channel:process.env.CHROME_CHANNEL || 'chrome', headless:true, args:['--disable-crashpad-for-testing']
});
const context = await browser.newContext({
  viewport:{width:1440,height:980}, locale:'zh-CN', timezoneId:'Asia/Shanghai',
  serviceWorkers:'block', acceptDownloads:false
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
page.setDefaultNavigationTimeout(60000);
page.on('pageerror',error=>errors.push(error.message));
const row = page.locator('.wh-stock-row[data-stock-key*="W-FC-02-03"][data-stock-key*="WH-LA"]:visible');
const cost = page.locator('#trial-host [data-quick-cost]');
const panel = page.locator('#trial-host [data-cost-competitors][data-sku="FC-02"]');
const field = key=>cost.locator('[data-cost-value="'+key+'"]');
const input = key=>cost.locator('[data-lg="'+key+'"]');
const output = key=>cost.locator('[data-cost-output="'+key+'"]');
const logistics = key=>cost.locator('[data-lg-value="'+key+'"]');
const pricing = key=>panel.locator('[data-pricing="'+key+'"]');
const numbers = text=>(text.replaceAll(',','').match(/-?\d+(?:\.\d+)?/g) || []).map(Number);
async function amount(locator,expected) {
  const text=await locator.innerText();
  assert.equal(numbers(text)[0],Math.round(expected*100)/100,locator+' '+text);
}
async function fill(locate,values) {
  for (const [key,value] of Object.entries(values)) await locate(key).fill(String(value));
}
const ledgers = ()=>page.evaluate(()=>[
  localStorage.getItem('flowcommerce.trial-warehouse.v1'),localStorage.getItem('integration.v1.operations-v1')
]);
const saved = ()=>cost.evaluate(el=>localStorage.getItem('flowcommerce.quick-cost.v1/'+el.dataset.quickCost));

async function openCost() {
  await row.locator('.wh-cost-open:visible').click();
  await cost.locator('[data-lg-action="adopt"]').waitFor();
  const [book,product,variant,warehouse]=JSON.parse(await cost.locator('[data-lg-stock]').inputValue());
  assert.deepEqual([book,variant,warehouse],['trial','W-FC-02-03','WH-LA']);
  assert.equal(product,JSON.parse(await cost.getAttribute('data-quick-cost'))[0]);
  assert.equal(await cost.locator('[data-lg-basis]').count(),0);
  assert.equal(await cost.locator('.lg-prices summary').isVisible(),true);
  assert.equal(await input('monthly').isVisible(),false);
  await amount(logistics('onHand'),30);
  await amount(logistics('available'),23);
  await amount(logistics('cover'),7.7);
  assert.deepEqual(numbers(await cost.locator('[data-lg-plan]').innerText()),[106,46,60]);
}
async function checkSplit() {
  assert.equal(await field('qty').inputValue(),'106');
  assert.equal(await input('airQty').inputValue(),'46');
  assert.equal(await cost.locator('[data-lg-route="split"]').getAttribute('aria-pressed'),'true');
  assert.deepEqual(numbers(await cost.locator('[data-od-qty]').innerText()),[46,60]);
  assert.deepEqual(numbers(await cost.locator('[data-lg-split]').innerText()),[8,23]);
  await amount(logistics('shortage'),1);
}
async function checkProfit(inbound,rate91,delivery) {
  // 两票各 2 箱，单件 0.5 磅。新批存放 120 天，现货库龄 90 天，均计 30 天首档仓租。
  const receiving=4*2.65*7/106, dispatch=0.9*7, daily=rate91*0.01*7;
  const landed=18+2+1-1+inbound+receiving;
  const total=landed+30*daily+dispatch+delivery+1+106/106+5;
  const floor=Math.ceil(total*100/6.3-1e-9)/100;
  await amount(output('landed'),landed);
  await amount(output('capital'),landed*106+106);
  await amount(logistics('capital'),landed*30);
  await amount(logistics('rent'),30*daily*30);
  await amount(logistics('receiving'),receiving);
  await amount(logistics('dispatch'),dispatch);
  await amount(logistics('storage'),daily*30);
  await amount(cost.locator('[data-lg-average]'),delivery);
  await amount(output('afterPromotion'),30*7*0.9-total);
  await amount(output('breakEven'),floor);
  await amount(pricing('floor'),floor);
  await amount(pricing('suggested'),25);
  await amount(pricing('after'),25*7*0.9-total);
}
async function checkStock() {
  await row.locator('.wh-stock-action:not([data-wh-edit])').click();
  const dialog=row.locator('dialog.wh-detail-dialog[open]');
  await dialog.waitFor();
  const fields=await dialog.locator('.wh-cost-metrics .wh-fact strong').allInnerTexts();
  // 单件到手成本 29 元，明日租金 30 × 0.14 元，30 天共 126 元。
  assert.deepEqual(fields.map(text=>numbers(text)[0]),[870,4.2,126]);
  await dialog.locator('.wh-icon-button').click();
}

try {
  await page.goto(new URL('#flow/warehouse',base).href,{waitUntil:'domcontentloaded'});
  await row.waitFor();
  const before=await ledgers();
  const book=await page.evaluate(()=>window.FCWarehouseBook.snapshot());
  await openCost();
  await cost.locator('[data-lg-action="adopt"]').click();
  await checkSplit();
  for (const [method,gap] of [['air',1],['sea',46],['split',1]]) {
    const button=cost.locator('[data-lg-route="'+method+'"]');
    await button.click();
    assert.equal(await button.getAttribute('aria-pressed'),'true');
    await amount(button.locator('small'),gap);
    await amount(logistics('shortage'),gap);
  }
  await checkSplit();
  const assumptions=cost.locator('.quick-assumptions');
  if (!await assumptions.evaluate(el=>el.open)) await assumptions.locator('summary').click();
  await fill(field,{manualPrice:18,manualUnit:'件',retail:30,promotion:5,fx:7,pack:2,customs:1,rebate:1,fee:10,loss:1,fixed:106});
  await fill(input,{weight:0.5,volume:0.01,carton:40,days:120,age:90,air:6,sea:6,ground:15,express:35,expressPct:25});
  await cost.locator('.lg-prices summary').click();
  await input('rate-receiving').fill('2.65');
  // FC-02 竞品以台币标价，明确填入美元试算价以验证联动。
  await panel.locator('.cmp-check').first().check();
  await panel.locator('[data-pricing-details] summary').click();
  await panel.locator('[data-pricing-override]').fill('25');
  await checkProfit(6,1,20);
  await input('air').fill('11.30');
  const inbound=(11.3*46+6*60)/106;
  await checkProfit(inbound,1,20);
  await input('rate-d91').fill('2');
  await checkProfit(inbound,2,20);
  await input('expressPct').fill('50');
  assert.equal(await input('groundPct').inputValue(),'50');
  await checkProfit(inbound,2,25);
  assert.equal(await saved(),null);
  await cost.locator('[data-cost-save]').click();
  const estimate=await saved();
  assert.ok(estimate);
  await cost.locator('[data-lg-action="locate"]').click();
  await row.and(page.locator('.wh-located')).waitFor();
  await checkStock();
  assert.deepEqual(await page.evaluate(()=>window.FCWarehouseBook.snapshot()),book);
  assert.deepEqual(await ledgers(),before);
  await page.reload({waitUntil:'domcontentloaded'});
  await checkStock();
  await openCost();
  await checkSplit();
  assert.equal(await saved(),estimate);
  for (const [key,value] of Object.entries({air:11.3,'rate-d91':2,'rate-receiving':2.65,expressPct:50})) {
    assert.equal(Number(await input(key).inputValue()),value);
  }
  await amount(output('afterPromotion'),117.5);
  assert.deepEqual(await ledgers(),before);
  assert.deepEqual(errors,[]);
  console.log('洛杉矶仓 FC-02 补货拆分、三种运输缺口、仓配与竞品利润联动、库存占资和仓租、刷新保存及账套隔离通过');
} finally {
  await browser.close();
}
