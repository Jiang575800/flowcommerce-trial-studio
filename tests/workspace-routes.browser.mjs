// 在本机公开演示服务运行，例如 node tests/workspace-routes.browser.mjs http://127.0.0.1:44179/
import assert from 'node:assert/strict';
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=new URL(process.argv[2] || 'http://127.0.0.1:44179/');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const browser=process.env.BROWSER==='webkit' ? await webkit.launch() : await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome'});
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:900},serviceWorkers:'block'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(12000);
await page.route('**/*',route=>{
  const req=route.request(), url=new URL(req.url());
  return url.origin===base.origin && req.method()==='GET' ? route.continue() : route.abort();
});
const click=selector=>page.locator(selector+':visible').first().click();
async function check(name,hash='#flow/'+name){
  await page.waitForFunction(()=>window.FCHub?.ready);
  assert.deepEqual(await page.evaluate(()=>[Integration.route,location.hash]),[name,hash]);
}
async function reload(name){
  await page.reload({waitUntil:'domcontentloaded'});
  await check(name);
}
try{
  await page.goto(base.href);
  await check('home','');
  await click('[data-route=research]');
  await check('research');
  await reload('research');
  const search=page.locator('[data-static-query]');
  await search.fill('FC-02');
  await click('[data-compact-pick]');
  await click('[data-op=to-cost]');
  await check('cost');
  await reload('cost');
  await page.locator('[data-cost-competitors][data-sku="FC-02"]').waitFor();
  await click('[data-route=research]');
  await check('research');

  await click('#primary [data-area=stores]');
  await check('stores');
  await click('[data-route=risks]');
  await check('risks');
  await reload('risks');
  await page.locator('#ops-page').getByRole('heading',{name:'风险与待处理'}).waitFor();
  await click('[data-route=warehouse]');
  await check('warehouse');
  await page.goto(new URL('#flow/risks',base).href);
  await page.waitForFunction(()=>Integration.route==='risks');
  await check('risks');

  // 投流导图与多商品配置分别维护自己的地址。
  await page.goto(new URL('#tree/13',base).href);
  await page.waitForFunction(()=>window.FCTree?.onTree());
  await check('work','#tree/13');
  await page.goto(new URL('#flow/multi',base).href);
  await page.waitForFunction(()=>Integration.engine==='flow');
  await check('work','#flow/multi');

  // 编辑器脚本尚未载入时，首页入口已经可以使用。
  let release;
  const pending=new Promise(resolve=>{release=resolve});
  await page.route('**/studio/listing-picker.js',async route=>{await pending;await route.continue()});
  await page.goto(base.href,{waitUntil:'domcontentloaded'});
  try{
    await click('[data-route=research]');
    assert.equal(await page.evaluate(()=>FCHub.ready),false);
  }finally{release()}
  await check('research');
  assert.deepEqual(errors,[]);
  console.log('通过：首页、选品与成本刷新，风险页直达、投流导图、多商品配置及慢加载导航');
}finally{
  await browser.close();
}
