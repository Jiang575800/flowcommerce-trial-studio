// 只在本机公开演示服务运行，使用空白访客会话，不提交生成或上架操作。
import assert from 'node:assert/strict';
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=new URL(process.argv[2] || 'http://127.0.0.1:44179/');
assert.ok(['localhost','127.0.0.1'].includes(base.hostname));
const browser=process.env.BROWSER==='webkit' ? await webkit.launch() : await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome'});
const page=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:900},serviceWorkers:'block'});
page.setDefaultTimeout(10000);
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
await page.route('**/*',route=>{
  const request=route.request();
  return new URL(request.url()).origin===base.origin && request.method()==='GET' ? route.continue() : route.abort();
});
const el=selector=>page.locator(selector).first();
const visit=hash=>page.goto(new URL(hash,base).href,{waitUntil:'domcontentloaded'});
const toCost=()=>el('button[data-route=cost]:visible').click();
const next=el('[data-cost-next]');
const quick=el('[data-quick-cost]');
const empty=el('[data-cost-empty]');
const notice=el('[data-cost-hold]');
const shortcut=el('.context-shortcuts [data-route="fc-listing"]');
const market=value=>el('#shared-market').selectOption(value,{force:true});
async function expectEmpty(){
  await page.locator('[data-cost-empty]:visible, [data-quick-cost]:visible').first().waitFor();
  assert.equal(await quick.count(),0,'不能把默认目录商品带入空清单');
  assert.equal(await next.count(),0);
  assert.equal(await el('[data-cost-competitors]').count(),0);
  assert.equal(await empty.isVisible(),true);
  assert.equal(await shortcut.isDisabled(),true);
}
async function expectHold(){
  await notice.waitFor();
  assert.match(await notice.innerText(),/木材来源/);
  assert.equal(await next.isDisabled(),true);
  assert.match(await next.innerText(),/暂缓/);
  assert.equal(await next.evaluate(button=>getComputedStyle(button,'::after').content),'none','暂缓按钮不应显示前进箭头');
  assert.equal(await shortcut.isDisabled(),true);
}
try {
  await visit('#flow/research');
  await el('[data-static-view="2"]').waitFor();
  await toCost();
  await expectEmpty();
  await page.reload({waitUntil:'domcontentloaded'});
  await expectEmpty();
  await empty.locator('button').first().click();
  await el('[data-static-view="2"]').click();
  await el('[data-static-confirm="2"]').click();
  await next.waitFor();
  assert.equal(await next.isEnabled(),true);
  assert.equal(await page.evaluate(()=>Integration.current().sku),'FC-02');
  await page.reload({waitUntil:'domcontentloaded'});
  await el('[data-cost-competitors][data-sku="FC-02"]').waitFor();

  // 整页离开后，新开的空清单不能在刷新时恢复之前的单品。
  await visit('?fresh=1#flow/research');
  await el('[data-static-view="2"]').waitFor();
  await toCost();
  await expectEmpty();
  await page.reload({waitUntil:'domcontentloaded'});
  await expectEmpty();

  // 美国暂缓的木架可在英国核价，但样品上架编辑器使用美国站。
  await visit('#flow/research');
  await el('[data-filter=market][data-value=GB]').click();
  await el('[data-static-query]').fill('FC-01');
  await el('[data-compact-pick]:visible').check();
  await el('[data-op=to-cost]').click();
  await el('[data-quick-cost*="GB"]').waitFor();
  await expectHold();
  await market('US');
  await el('[data-quick-cost*="US"]').waitFor();
  await expectHold();
  await page.reload({waitUntil:'domcontentloaded'});
  await expectHold();
  await el('[data-cost-back]').click();
  await el('[data-op=clear-selection]').click();
  await page.waitForFunction(()=>!Operations.activeBatch()?.productIds.length);
  await toCost();
  await expectEmpty();

  // 旧竞品入口允许单独试算，不能因未访问选品页就放行暂缓商品。
  await visit('#studio/1/tiktok/1');
  await expectHold();
  await el('[data-cost-competitors][data-sku="FC-01"]').waitFor();
  await page.route('**/static-demo/evidence.json',route=>route.abort());
  await page.reload({waitUntil:'domcontentloaded'});
  await el('[data-cost-retry]').waitFor();
  assert.equal(await next.count(),0);
  await page.unroute('**/static-demo/evidence.json');
  await el('[data-cost-retry]').click();
  await expectHold();
  await visit('#studio/12/tiktok/1');
  await el('[data-cost-competitors][data-sku="FC-12"]').waitFor();
  assert.equal(await shortcut.isEnabled(),true);
  await next.click();
  await page.waitForFunction(()=>Integration.route==='fc-listing' && location.hash==='#studio/12/tiktok/0');
  assert.deepEqual(errors,[]);
  console.log('通过：空清单、单品确认和刷新、市场变更、暂缓商品、清空清单、竞品直达、依据读取失败与重试');
} finally {
  await browser.close();
}
