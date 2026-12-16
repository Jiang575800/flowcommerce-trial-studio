// 仅访问本机应用，拦截全部达人接口，以便检测默认名单是否引发隐式联网。
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE||'playwright');
const origin=new URL(process.argv[2]||'http://127.0.0.1:44236/').origin;
assert.ok(['127.0.0.1','localhost'].includes(new URL(origin).hostname));
const window={};
for(const f of ['catalog',...['home','pets','travel','auto','craft'].map(name=>'promotion/creator-picks-'+name)]){
  runInNewContext(readFileSync(new URL('../studio/'+f+'.js',import.meta.url),'utf8'),{window});
}
const browser=await chromium.launch({executablePath:process.env.VIDEO_LAB_CHROMIUM,headless:true});
try{
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1360,height:940}});
  page.setDefaultTimeout(12000);
  const calls=[],errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.pathname.startsWith('/api/creators/')){
      calls.push(url.pathname);
      return route.abort();
    }
    return url.origin===origin||['data:','blob:'].includes(url.protocol)?route.continue():route.abort();
  });
  const panel=page.locator('#fc-content .cp-picker').first(),rows=panel.locator('.cp-recommendation');
  const generate=panel.locator('.cp-generate'),invite=page.locator('#fc-content [data-f140$=".invite"]').first();
  const seen=new Set();
  for(const {id,n} of window.FCproducts){
    const picks=window.FCCreatorPicks[id];
    await page.goto(origin+'/#tree/'+n+'/tiktok/partners',{waitUntil:'domcontentloaded'});
    await rows.first().getByRole('radio',{name:picks[0].handle,exact:true}).waitFor();
    assert.equal(await rows.count(),5);
    assert.equal(await panel.locator('[data-source=recommended]').getAttribute('aria-pressed'),'true');
    assert.ok(await generate.isDisabled());
    const matches=await rows.evaluateAll(nodes=>nodes.map(node=>({
      handle:node.querySelector('input').value,profile:node.querySelector('a').href,
      idea:node.querySelector('.cp-idea').textContent,
      fits:node.scrollWidth<=node.clientWidth+1
    })));
    for(const [i,row] of matches.entries()){
      const expected=picks[i];
      assert.equal(row.handle,expected.handle);
      assert.equal(row.profile,'https://www.tiktok.com/'+expected.handle);
      assert.equal(row.idea,expected.why);
      assert.ok(row.fits,row.handle);
      seen.add(row.handle);
    }
    await rows.last().locator('input').click();
    assert.equal(await panel.locator('input:checked').count(),1);
    assert.ok(await generate.isEnabled());
    assert.equal(await invite.count(),0);
  }
  assert.equal(seen.size,130);
  for(const platform of ['tiktok/partners','amazon/ads']){
    await page.goto(origin+'/#tree/12/'+platform,{waitUntil:'domcontentloaded'});
    if(platform==='amazon/ads'){
      await page.locator('#fc-content [data-tab=ads]').first().waitFor();
      await page.locator('#fc-content [data-step=creators]').first().click();
    }
    const selected=window.FCCreatorPicks[window.FCproducts[11].id][1];
    await panel.getByRole('radio',{name:selected.handle,exact:true}).click();
    await generate.click();
    const draft=await invite.inputValue();
    assert.ok(draft.startsWith('Hi '+selected.handle+','),draft);
    assert.ok(draft.includes(selected.idea),draft);
    await page.locator('#fc-content [data-plan-save]').first().click();
    await page.locator('#fc-content .fp-book').first().waitFor();
    await page.reload({waitUntil:'domcontentloaded'});
    if(platform==='amazon/ads')await page.locator('#fc-content [data-step=creators]').first().click();
    await page.locator('#fc-content .cp-switch summary').first().click();
    await panel.locator('[data-source=saved]').click();
    assert.equal(await rows.first().locator('input').inputValue(),selected.handle);
    assert.equal(await rows.first().locator('.cp-idea').innerText(),selected.why);
  }
  assert.deepEqual(calls,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS 26 款 130 个账号均正确，双平台选人、邀约及重载恢复通过，全程未请求达人接口');
}finally{await browser.close()}
