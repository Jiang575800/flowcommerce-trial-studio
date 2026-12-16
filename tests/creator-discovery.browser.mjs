// 启动本机服务后运行。只替代外部数据，浏览器请求仍走真实路由与打分逻辑。
import assert from 'node:assert/strict';
import {mock} from 'node:test';
import {createSite} from '../routes.js';
import {mkdirSync} from 'node:fs';
import {join} from 'node:path';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=new URL(process.argv[2]||'http://127.0.0.1:44236/').origin;
assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
const browser=await chromium.launch({executablePath:process.env.VIDEO_LAB_CHROMIUM,headless:true});
const page=await browser.newPage({viewport:{width:1420,height:1050},locale:'zh-CN'});
page.setDefaultTimeout(12000);
const site=createSite('',{localCreatorShop:true});
const errors=[],calls=[],upstream=[],checks=[];
const secret='only-for-the-test';
let configured=false,mode='normal';
function example(username,id,text,views,{followers=12000,likes=Math.round(views*0.06)}={}){
  return {post:{id,url:'https://www.tiktok.com/@'+username+'/video/'+id,content:{text},
    published_at:new Date(Date.now()-86400000).toISOString(),ext:{region:'US',author_followers:followers},
    author:{username,display_name:username==='weekend_kit'?'Weekend packing':'Hotel essentials'},
    engagement:{views,likes}}};
}
const fixture=[
  example('weekend_kit','7310000000000000001','My travel toiletry bag for a weekend trip #doppkit',23500),
  example('weekend_kit','7310000000000000002','A travel toiletry bag for a carry-on',8600),
  example('hotel_kit','7310000000000000003','Dopp kit packing for hotel stays',7600),
  example('other','7310000000000000004','Daily commute by train',3000000),
  example('luggage_shop','7310000000000000005','Shop our collection of travel toiletry bags',16000),
  example('new_traveler','7310000000000000006','My travel toiletry bag for flights',9800,{followers:350}),
  example('sleepy_traveler','7310000000000000007','Travel toiletry bag tour',18000,{likes:25}),
];
const capture=async name=>{
  if(!process.env.ACCEPTANCE_DIR)return;
  mkdirSync(process.env.ACCEPTANCE_DIR,{recursive:true});
  await page.screenshot({path:join(process.env.ACCEPTANCE_DIR,name+'.png'),animations:'disabled'});
};
const picker=page.locator('#fc-content .cp-picker').first();
const select=s=>picker.locator(s).first();
const action=select('.cp-search-button'),generate=select('.cp-generate'),terms=picker.locator('.cp-terms input');
async function ready(){
  await select('.cp-search-button:enabled').waitFor();
}
async function ensure(status){
  await picker.locator('.cp-status').filter({hasText:status}).waitFor();
}
const start=async n=>page.goto(origin+'/#tree/'+n+'/tiktok/partners',{waitUntil:'domcontentloaded'});
try{
  page.on('pageerror',e=>errors.push(e.message));
  mock.method(globalThis,'fetch',async (url,{headers})=>{
    const u=new URL(url),keyword=u.searchParams.get('query');
    assert.equal(u.hostname,'www.socialcrawl.dev');
    assert.equal(headers['x-api-key'],secret);
    upstream.push(keyword);
    if(mode==='partial'&&keyword==='dopp kit')return Response.json({},{status:502});
    if(mode==='blocked')return Response.json({},{status:402});
    return Response.json({success:true,data:{items:mode==='empty'?[]:fixture},credits_used:1});
  });
  await page.route('**/*',async route=>{
    const req=route.request();
    if(!req.url().startsWith(origin+'/'))return /^(data|blob):/.test(req.url())?route.continue():route.abort();
    if(new URL(req.url()).pathname!=='/api/creators/discover')return route.continue();
    const headers=await req.allHeaders();
    assert.equal(headers['x-api-key'],undefined);
    const body=req.postDataJSON();
    if(!body.check)calls.push(body);
    else checks.push(true);
    const response=await site.fetch(new Request(req.url(),{method:req.method(),headers,body:req.postData()}),
      {SOCIALCRAWL_API_KEY:configured?secret:''});
    const text=await response.text();
    assert.ok(!text.includes(secret));
    await route.fulfill({status:response.status,contentType:'application/json',body:text});
  });
  await start(12);
  const picks=picker.locator('.cp-recommendation');
  const live=select('[data-source=discover]');
  await picks.first().waitFor();
  assert.equal(await picks.count(),5);
  assert.ok(await generate.isDisabled());
  assert.equal(await terms.count(),0);
  assert.equal(checks.length,0);
  assert.equal(calls.length,0);
  await picker.scrollIntoViewIfNeeded();
  await capture('picks-desktop');
  await picks.first().locator('input').click();
  assert.equal(await generate.isDisabled(),false);
  assert.equal(await page.locator('#fc-content .fp-copy').count(),0);
  await live.click();
  await select('.cp-connection a').waitFor();
  assert.equal(await action.isDisabled(),true);
  assert.equal(await generate.isDisabled(),true);
  const values=()=>terms.evaluateAll(inputs=>inputs.map(x=>x.value));
  const initial=await values();
  assert.deepEqual(initial,['travel toiletry bag','dopp kit','pack my toiletry bag','carry on packing essentials','pack with me business trip']);
  assert.equal(upstream.length,0);
  await capture('sc-setup');
  configured=true;
  await select('.cp-connection button').click();
  await ready();
  await terms.nth(0).fill('sc_'+'x'.repeat(43));
  assert.ok(await action.isDisabled());
  await terms.nth(0).fill('dopp kit');
  for(let i=2;i<initial.length;i++)await terms.nth(i).fill('');
  assert.match(await select('.cp-cost').innerText(),/1 个/);
  await select('.cp-search-title button').click();
  assert.deepEqual(await values(),initial);
  assert.equal(calls.length,0);
  fixture.push(example('karinaarosas1','7310000000000000008','My travel toiletry bag',9800));
  mode='partial';
  await action.click();
  await select('.cp-row').waitFor();
  await ensure('部分关键词');
  assert.deepEqual(calls,[{market:'US',keywords:initial}]);
  assert.deepEqual(upstream,initial);
  assert.equal(await picker.locator('.cp-result').count(),2);
  const details=await select('.cp-details').innerText();
  for(const value of ['疑似自营 1','粉丝不符 1','互动不足 1','合格 3','已略过 1 位'])assert.ok(details.includes(value),details);
  const firstRow=await select('.cp-row').innerText();
  for(const value of ['@weekend_kit','2 条匹配','作品播放','点赞率','6.00%','商品匹配'])assert.ok(firstRow.includes(value),firstRow);
  assert.equal(await select('.cp-example a').getAttribute('href'),fixture[0].post.url);
  assert.ok(await generate.isDisabled());
  assert.equal(await page.locator('#fc-content .fp-copy').count(),0);
  await terms.first().fill('travel toiletry bag ideas');
  assert.equal(await picker.locator('.cp-result').count(),0);
  mode='empty';
  await action.click();await ensure('没有匹配');
  mode='blocked';
  await action.click();await ensure('积分不足');
  mode='normal';
  await select('.cp-search-title button').click();
  await action.click();
  await select('.cp-result').waitFor();
  await select('.cp-row:nth-child(2) input').click();
  assert.equal(await page.locator('#fc-content .fp-copy').count(),0);
  await picker.scrollIntoViewIfNeeded();
  await capture('sc-results');
  const charged=calls.length;
  await select('[data-source=recommended]').click();
  assert.equal(await picks.count(),5);
  assert.ok(await generate.isDisabled());
  await select('[data-source=public]').click();
  await select('[data-source=discover]').click();
  await ready();
  await select('.cp-row:nth-child(2) input').click();
  await generate.click();
  const invite=page.locator('#fc-content [data-f140$=".invite"]').first();
  assert.match(await invite.inputValue(),/^Hi @hotel_kit,/);
  assert.ok((await invite.inputValue()).includes(fixture[2].post.url));
  assert.doesNotMatch(await invite.inputValue(),/weekend_kit/);
  await page.locator('#fc-content [data-plan-save]').first().click();
  const book=page.locator('#fc-content .fp-book').first();
  await book.waitFor();
  assert.ok((await book.innerText()).includes(fixture[2].post.url));
  await page.reload({waitUntil:'domcontentloaded'});
  await page.locator('#fc-content .cp-switch summary').first().click();
  await select('[data-source=saved]').click();
  assert.equal(await select('.cp-example a').getAttribute('href'),fixture[2].post.url);
  await start(26);
  await picks.first().waitFor();
  await live.click();
  await ready();
  assert.match((await values()).join(' '),/backpack/);
  assert.equal(await picker.locator('.cp-result').count(),0);
  assert.equal(calls.length,charged);
  await start(12);
  await page.setViewportSize({width:380,height:850});
  for(const locale of ['en','zh-Hant','zh-Hans']){
    await page.locator('#ui-language').first().selectOption(locale);
    const summary=page.locator('#fc-content .cp-switch:not([open]) summary').first();
    if(await summary.count())await summary.click();
    await select('[data-source=recommended]').click();
    await picks.first().waitFor();
    await capture('picks-mobile-'+locale);
    assert.ok(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth));
    await live.click();
    await ready();
    await action.click();
    await select('.cp-result').waitFor();
    await picker.scrollIntoViewIfNeeded();
    await capture('sc-mobile-'+locale);
    assert.ok(await picker.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().right<=innerWidth));
  }
  assert.deepEqual(errors,[]);
  console.log('PASS 配置、关键词、积分、空结果、部分失败、排序、单选生成、草稿、换商品和三语窄屏');
} finally {
  mock.restoreAll();
  await browser.close();
}
