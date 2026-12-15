// 仅在本机静态演示站运行。知乎查询全部在浏览器上下文中模拟。
// PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs node tests/feedback-improvements.browser.mjs http://127.0.0.1:43220/
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const base = new URL(process.argv[2] || 'http://127.0.0.1:43220/');
assert.ok(['http:','https:'].includes(base.protocol) && ['localhost','127.0.0.1'].includes(base.hostname));
assert.ok(!base.username && !base.password);
base.hash = 'flow/research';
const {products} = JSON.parse(await readFile(new URL('../static-demo/evidence.json',import.meta.url),'utf8'));
const {chromium} = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const browser = await chromium.launch({
  channel:process.env.CHROME_CHANNEL || 'chrome', headless:true, args:['--disable-crashpad-for-testing']
});
const context = await browser.newContext({
  locale:'zh-CN', viewport:{width:1440,height:980}, reducedMotion:'reduce',
  serviceWorkers:'block', acceptDownloads:false
});
const errors=[], calls=[], unexpected=[];
const endpoint='/api/selection/zhihu';
const result={
  title:'提手固定方式对照试验', author:'通勤包观察员',
  url:'https://zhuanlan.zhihu.com/p/123456789',
  excerpt:'样品 A 的提手两端可见多道车线，样品 B 仅有一道。'
};
await context.routeWebSocket('**/*',ws=>ws.close());
await context.route('**/*',async route=>{
  const req=route.request(), url=new URL(req.url());
  if (url.origin!==base.origin) return route.abort('blockedbyclient');
  if (url.pathname===endpoint) {
    const id=req.headers()['x-feedback-id'];
    calls.push({id,method:req.method(),body:req.postData(),search:url.search});
    if (id==='fc-26-1') return route.fulfill({status:200,json:{id,items:[result],queriedAt:Date.now(),cached:false}});
    if (id==='fc-26-2') return route.fulfill({status:429,json:{code:'rate_limited'}});
    return route.fulfill({status:400,json:{code:'invalid'}});
  }
  // 禁止实际接口调用和跨站重定向，只读取当前预览所需的静态文件。
  const asset=/\.(?:css|m?js|json|svg|png|jpe?g|webp|avif|gif|ico|woff2?|ttf|otf|wasm)$/i.test(url.pathname);
  if (!['GET','HEAD'].includes(req.method()) || /^\/api(?:\/|$)/i.test(url.pathname)) {
    unexpected.push(req.method()+' '+url.pathname);
    return route.abort('blockedbyclient');
  }
  if (!asset && url.pathname!==base.pathname) return route.abort('blockedbyclient');
  const response=await route.fetch({maxRedirects:0});
  if (response.status()>=300 && response.status()<400) return route.abort('blockedbyclient');
  await route.fulfill({response});
});

const page=await context.newPage();
page.setDefaultTimeout(20000);
page.on('pageerror',e=>errors.push(e.message));
const app=page.locator('#trial-host');
const detail=app.locator('[data-static-evidence]:not([hidden])');
const reviews=detail.locator('.static-evidence-reviews');
const suggestions=detail.locator('.static-evidence-community');
const rows=suggestions.locator('li[data-feedback-id]');
const row=id=>suggestions.locator('li[data-feedback-id="'+id+'"]');
const tab=name=>detail.locator('[data-rw-evidence="'+name+'"]');
const readText=async locator=>(await locator.textContent()).replace(/\s+/g,' ').trim();
const localeCopy=(item,en)=>en ? item.en : item;

async function openProduct(n) {
  if (await detail.isVisible()) await detail.locator('[data-static-close]').click();
  await app.locator('button[data-static-view="'+n+'"]').click();
  await detail.locator('[data-static-confirm="'+n+'"]').waitFor();
  await tab('community').click();
  await suggestions.waitFor();
  const expected=products[n].buyerFeedback.map(x=>x.improvement.id);
  assert.equal(expected.length,n===25?3:2);
  assert.deepEqual(await rows.evaluateAll(items=>items.map(li=>li.dataset.feedbackId)),expected);
}

async function checkJumps(n) {
  const feedback=products[n].buyerFeedback;
  for (const [i,{improvement:{id}}] of feedback.entries()) {
    await tab('reviews').click();
    await reviews.waitFor();
    const buttons=reviews.locator('[data-show-improvement]');
    assert.equal(await buttons.count(),feedback.length);
    assert.equal(await buttons.nth(i).getAttribute('data-show-improvement'),id);
    await buttons.nth(i).click();
    await detail.locator('[data-rw-evidence=community][aria-pressed=true]').waitFor();
    await row(id).waitFor();
    await page.waitForFunction(id=>{
      const active=Integration.roots['trial-host'].activeElement;
      return active?.matches('li[data-feedback-id]') && active.dataset.feedbackId===id;
    },id);
  }
}

async function checkRows(n,en=false) {
  for (const feedback of products[n].buyerFeedback) {
    const {id,reference}=feedback.improvement, item=row(id);
    const copy=localeCopy(feedback.improvement,en);
    for (const [selector,expected] of [
      ['.feedback-review h4',copy.issue],
      ['.feedback-review',localeCopy(feedback,en).text],
      ['.feedback-action',copy.action],
      ['.feedback-check',copy.check]
    ]) {
      const part=item.locator(selector);
      await part.waitFor();
      assert.ok((await readText(part)).includes(expected.replace(/\s+/g,' ')),id+' '+selector);
    }
    await item.locator('[data-zhihu-search]').waitFor();
    const links=item.locator('.feedback-reference a[href],a.feedback-reference[href]');
    assert.equal(await links.count(),reference?1:0,id);
    if (reference) {
      const url=new URL(await links.getAttribute('href'));
      assert.equal(url.protocol,'https:');
      assert.match(url.hostname,/(^|\.)zhihu\.com$/);
      assert.equal(url.href,reference.url);
      assert.ok((await readText(item.locator('.feedback-reference'))).includes(localeCopy(reference,en).text),id);
    }
  }
  if (n===26) assert.doesNotMatch(await readText(suggestions),/鞋仓|鞋倉|鞋袋|shoe (?:bag|compartment|pocket)/i);
}

async function layout(width) {
  await page.setViewportSize({width,height:width===390?844:980});
  await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
  const problems=await rows.evaluateAll((items,width)=>{
    const issues=[];
    for (const li of items) {
      const id=li.dataset.feedbackId;
      const review=li.querySelector('.feedback-review').getBoundingClientRect();
      const action=li.querySelector('.feedback-action').getBoundingClientRect();
      if (width>390 && review.right>action.left+1) issues.push(id+' 左右两列重叠');
      if (width===390 && review.bottom>action.top+1) issues.push(id+' 手机端未按顺序排列');
      for (const el of [li,...li.querySelectorAll('.feedback-review,.feedback-action,.feedback-check,.feedback-reference,[data-zhihu-search],[data-zhihu-results]')]) {
        const box=el.getBoundingClientRect();
        if (!box.width) continue;
        if (box.left < -1 || box.right > innerWidth+1 || (el.clientWidth && el.scrollWidth>el.clientWidth+1)) {
          issues.push(id+' 溢出 '+el.tagName+' '+el.className);
        }
      }
    }
    for (const el of [document.documentElement,document.querySelector('#content')]) {
      if (el.scrollWidth>el.clientWidth+1) issues.push('页面横向溢出');
    }
    return issues;
  },width);
  assert.deepEqual(problems,[],String(width));
}

async function search() {
  const first=row('fc-26-1'), second=row('fc-26-2');
  const success=first.locator('[data-zhihu-results]'), failure=second.locator('[data-zhihu-results]');
  assert.deepEqual(calls,[]);
  await first.locator('[data-zhihu-search]').click();
  await success.getByText(result.title,{exact:false}).first().waitFor();
  assert.ok((await readText(success)).includes(result.author));
  assert.ok((await readText(success)).includes(result.excerpt));
  assert.equal(await success.locator('a[href]').first().getAttribute('href'),result.url);
  assert.ok(!(await readText(second)).includes(result.title));
  await second.locator('[data-zhihu-search]').click();
  await failure.filter({hasText:/频率受限|频繁|限流/}).waitFor();
  assert.ok(!(await readText(failure)).includes(result.title));
  assert.ok((await readText(success)).includes(result.excerpt));
  assert.equal(await success.locator('a[href]').count(),1);
  await first.locator('[data-zhihu-search]').click();
  await success.waitFor({state:'hidden'});
  await first.locator('[data-zhihu-search]').click();
  await success.waitFor();
  assert.ok((await readText(success)).includes(result.excerpt));
  assert.deepEqual(calls,['fc-26-1','fc-26-2'].map(id=>({id,method:'POST',body:null,search:''})));
}

try {
  await page.goto(base.href,{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.FCStaticDemo && window.Integration?.route==='research');
  await page.evaluate(()=>UII18n.set('zh-Hans'));
  await openProduct(26);
  await checkJumps(26);
  await checkRows(26);
  await layout(1440);
  await search();
  await layout(1440);
  await layout(390);
  await openProduct(19);
  await checkRows(19);
  assert.match(await readText(row('fc-19-1')),/暂无直接对应的知乎依据/);
  assert.match(await readText(row('fc-19-2')),/知乎相近案例/);
  await openProduct(25);
  assert.ok(!(await readText(suggestions)).includes(result.excerpt));
  await checkJumps(25);
  await checkRows(25);
  await layout(390);
  await page.evaluate(()=>UII18n.set('en'));
  await openProduct(25);
  await checkRows(25,true);
  await layout(390);
  await layout(1440);
  await openProduct(26);
  await checkRows(26,true);
  assert.ok((await readText(row('fc-26-1'))).includes(result.excerpt));
  assert.match(await readText(row('fc-26-2').locator('[data-zhihu-results]')),/rate limit/i);
  await detail.locator('[data-static-close]').click();
  const channel = app.locator('[data-rw-choose="channel"]');
  assert.match(await readText(channel),/Amazon/);
  await channel.click();
  await app.locator('[data-rw-field="channel"] button').filter({hasText:/TikTok/i}).first().click();
  await channel.filter({hasText:/TikTok/i}).waitFor();
  await page.evaluate(()=>UII18n.set('zh-Hant'));
  await openProduct(26);
  assert.match(await readText(row('fc-26-1')), /連接處撕裂/);
  assert.match(await readText(row('fc-26-2')), /主倉/);
  await layout(1440);
  assert.equal(calls.length,2);
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
  console.log('FC-19、25、26 的差评与出处、简繁英、双平台、查询与限流隔离、桌面和手机布局通过');
} finally {
  await browser.close();
}
