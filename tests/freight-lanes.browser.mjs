// node tests/freight-lanes.browser.mjs http://127.0.0.1:43216/ 或 file:///.../预览.html
import assert from 'node:assert/strict';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const source=new URL(process.argv[2] || 'http://127.0.0.1:43216/');
const offline=source.protocol==='file:';
assert.ok(offline || ['localhost','127.0.0.1'].includes(source.hostname));
const browser=await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome',headless:true});
const page=await browser.newPage({viewport:{width:1440,height:980},offline,timezoneId:'Asia/Shanghai',serviceWorkers:'block'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.on('request',r=>{
  const url=new URL(r.url());
  if(offline && !['blob:','data:'].includes(url.protocol) && url.pathname!==source.pathname)errors.push(url.href.slice(0,140));
});
page.setDefaultTimeout(14000);
const el=s=>page.locator(s);
const read=s=>el(s).innerText();
const numberList=s=>s.match(/\d+/g)?.map(Number);
const active=()=>el('[data-carrier][aria-pressed="true"]').getAttribute('data-carrier');
const choose=id=>el('[data-carrier="'+id+'"]').click();
const stocks=()=>el('[data-lg-stock] option').evaluateAll(opts=>opts.map(o=>JSON.parse(o.value).at(-1)));
async function select(index){
  await el('[data-lg-stock]').selectOption({index});
}
const rates=async()=>Promise.all(['air','sea'].map(k=>el('[data-lg="'+k+'"]').inputValue()));
const numbers=async s=>numberList(await read(s));
const plan=()=>numbers('[data-lg-plan]');
const suggest=()=>el('[data-lg-action="adopt"]').click();
const monthlyRates={'WH-CHI':168,'WH-NJ':205,'WH-MAN':179,'WH-BHX':170,'WH-SIN':230};
async function checkWarehouse(wh){
  const shipping=el('[data-cost-logistics]');
  assert.equal(await shipping.locator('[data-lg-basis],[data-lg-tariff],.lg-presets').count(),0);
  assert.doesNotMatch(await shipping.innerText(),/模拟报价|模擬報價|线路和时效为模拟|線路和時效為模擬|Simulated (rates|routes)/i);
  const la=wh==='WH-LA', monthly=shipping.locator('[data-lg="monthly"]');
  assert.equal(await shipping.locator('.lg-prices summary').isVisible(),la);
  assert.equal(await monthly.isVisible(),!la);
  if(!la){
    assert.equal(await monthly.isEditable(),true);
    assert.equal(Number(await monthly.inputValue()),monthlyRates[wh]);
  }
}
async function checkMarket(market,expected){
  await el('#shared-market').selectOption(market,{force:true});
  await el('[data-quick-cost*="'+market+'"] [data-carrier=dhl]').waitFor();
  assert.deepEqual(await stocks(),[...expected,null]);
  for(const [i,wh] of expected.entries()){
    await select(i);
    const charges=new Set(),transits=new Set();
    await checkWarehouse(wh);
    for(const id of ['dhl','kn','dsv']){
      await choose(id);
      assert.equal(await active(),id);
      charges.add((await rates()).join('/'));
      transits.add((await numbers('[data-lg-split]')).slice(-2).join('/'));
      assert.doesNotMatch(await read('[data-cost-output=afterPromotion]'),/待填写|—/);
    }
    assert.equal(charges.size,3);
    assert.equal(transits.size,3);
  }
}
try{
  await page.goto(offline?source.href:new URL('?costSku=FC-02#flow/cost',source).href,{waitUntil:'domcontentloaded',timeout:45000});
  await el('[data-lg-plan]').filter({hasText:'106'}).waitFor();
  assert.deepEqual(await stocks(),['WH-LA','WH-CHI','WH-NJ',null]);
  await checkWarehouse('WH-LA');
  assert.equal(await active(),'dhl');
  assert.deepEqual(await plan(),[106,46,60]);
  assert.deepEqual(await rates(),['13.4','2.49']);
  const margin=await read('[data-cost-output=afterPromotion]');
  await choose('kn');
  assert.notEqual(await read('[data-cost-output=afterPromotion]'),margin);
  assert.deepEqual(await numbers('[data-od-qty]'),[46,54]);
  assert.deepEqual(await plan(),[118,58,60]);
  await suggest();
  assert.deepEqual(await numbers('[data-od-qty]'),[58,60]);
  assert.deepEqual(await numbers('[data-lg-split]'),[10,27]);
  assert.equal(await read('[data-lg-value=shortage]'),'7');
  await el('[data-lg="air"]').fill('18.25');
  await choose('dsv');
  assert.deepEqual(await plan(),[97,37,60]);
  assert.deepEqual(await numbers('[data-od-qty]'),[58,60]);
  assert.notEqual((await rates())[0],'18.25');
  await choose('kn');
  assert.equal((await rates())[0],'18.25');
  await el('[data-lg-action="restore-freight"]').click();
  assert.equal((await rates())[0],'11.75');
  await el('[data-cost-save]').click();
  await el('[data-lg-action=locate]').click();
  const row=el('.wh-stock-row.wh-located:visible');
  await row.locator('.wh-open-plan').click();
  assert.match(await read('.wh-plan[open] .wh-carrier'),/Kuehne\+Nagel/);
  assert.deepEqual(await numbers('.wh-plan[open] .wh-plan-timing'),[3,3,7,10,3,24,27]);
  await el('.wh-plan[open]').press('Escape');
  await row.locator('.wh-cost-open:visible').click();
  await el('[data-carrier=kn]').waitFor();
  assert.equal(await active(),'kn');
  await checkMarket('GB',['WH-MAN','WH-BHX']);
  await checkMarket('SG',['WH-SIN']);
  await checkMarket('US',['WH-LA','WH-CHI','WH-NJ']);
  await select(1);
  await el('[data-lg="monthly"]').fill('196');
  await select(0);
  await checkWarehouse('WH-LA');
  await select(1);
  assert.equal(await el('[data-lg="monthly"]').inputValue(),'196');
  await select(2);
  await checkWarehouse('WH-NJ');
  await page.setViewportSize({width:390,height:844});
  for(const locale of ['zh-Hant','en','zh-Hans']){
    await el('#ui-language').selectOption(locale,{force:true});
    await el('[data-quick-cost-locale="'+locale+'"] [data-carrier=dsv]').waitFor();
    assert.equal(await active(),'dsv');
    await checkWarehouse('WH-NJ');
    assert.equal(await el('.od-columns').isVisible(),false);
    assert.equal(await el('.od-compare').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
    assert.equal(await el('body').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
  }
  assert.deepEqual(errors,[]);
  console.log('运输商、仓储试算、跨市场隔离、六仓自动计费与海空时效、手动报价、三种语言窄屏通过');
}finally{await browser.close()}
