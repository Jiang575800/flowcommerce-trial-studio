// Chromium integration checks. Run from the repository root, after npm run build for --files.
const assert = require('node:assert/strict');
const {fork} = require('node:child_process');
const {resolve} = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');

async function verify(browser, url, mode) {
  const page = await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[], paths=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>paths.push(new URL(r.url()).pathname));
  page.setDefaultTimeout(20000);
  const current = n => page.waitForFunction(n=>window.FCHub?.visible && FCHub.current?.n===n && FCHub.status?.i===n,n);
  const editor = page.locator('#fc-content');
  const picker = () => editor.locator('button[data-library]:visible').first().click();
  const pick = n => editor.locator('[data-sample="'+n+'"]').click();
  const tab = route=>page.locator('#subnav [data-route="'+route+'"]').click();
  const matching = suffix=>paths.filter(x=>x.endsWith(suffix)).length;
  const served = url.startsWith('http');
  const failed = new Set();
  if(served){
    // Force real script load failures, once per resource. Deliberately finish #2 after #3.
    for(const name of ['data.js','packs/1.js']){
      await page.route('**/studio/'+name,route=>{
        if(failed.has(name))return route.continue();
        failed.add(name);return route.abort();
      });
    }
  }
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('button[data-route="research"]:visible,button[data-route="catalog"]:visible').first().click();
  await page.locator('[data-area=stores]:visible').first().click();
  assert.equal(matching('/studio/data.js'),0);
  await tab('fc-listing');
  if(served){
    const retry=editor.locator('[data-retry-product]');
    await retry.waitFor();
    await page.waitForFunction(()=>document.querySelectorAll('script[src*="packs/1.js"],script[src*="studio/data.js"]').length===0);
    assert.equal(failed.size,2);
    await retry.click();
  }
  await current(1);
  const name=editor.locator('[data-f="name"]:visible');
  const original=await name.inputValue();
  await name.fill(original+' QA');
  if(served){
    let release;
    const blocked=new Promise(r=>release=r);
    await page.route('**/studio/packs/2.js',async route=>{await blocked;await route.continue()});
    await picker();await pick(2);
    await editor.locator('.fc-status').waitFor();
    await picker();await pick(3);
    await current(3);
    const finish=page.waitForResponse('**/studio/packs/2.js');
    release();await (await finish).finished();
    await page.waitForLoadState('networkidle');
    assert.equal(await page.evaluate(()=>FCHub.current.n),3);
    assert.match(page.url(),/#studio\/3\/amazon\/0$/);
    await picker();await pick(2);await current(2);
    assert.equal(matching('/packs/2.js'),1);
    await picker();await pick(1);await current(1);
  }
  await tab('stores');await tab('fc-listing');await current(1);
  assert.equal(await name.inputValue(),original+' QA');
  assert.equal(matching('/packs/1.js'),served?2:1);
  assert.equal(matching('/data.js'),served?2:1);
  for (const stage of [1,2,3,4,5,6,7,0]) {
    await editor.locator('button[data-step="'+stage+'"]').click();
    await page.waitForFunction(stage=>FCHub.status?.stage===stage,stage);
    if (stage===1) assert.ok(await page.evaluate(()=>FCsampleData.cat.items[0].amazon.length>0));
    if (stage===3) {
      await page.waitForFunction(()=>{
        const c=document.querySelector('#fc-content').shadowRoot.querySelector('#body canvas');
        return c && c.width>300 && c.toDataURL().length>10000;
      });
    }
  }
  await editor.locator('button[data-channel="tiktok"]').click();
  await page.waitForFunction(()=>FCHub.status.platform==='tiktok');
  await picker();await pick(26);await current(26);
  assert.equal(matching('/packs/26.js'),0);
  assert.deepEqual(errors,[]);
  console.log('PASS',mode,'· FC-01 draft, return, 8 stages, canvas export, TikTok, #26',served?'· data + pack retry, delayed #2 → #3 → #2 → #1':'');
  await page.close();
}

(async()=>{
  const browser=await chromium.launch({headless:true,executablePath:process.env.CHROMIUM_PATH||undefined});
  try {
    for(const mode of ['native','public']){
      const server=fork(resolve('local.mjs'),[],{silent:true,env:{...process.env,PORT:'0',FLOW_LISTEN_HOST:'127.0.0.1',
        FLOW_PUBLIC_STATIC_DEMO:mode==='public'?'1':'0',FLOW_NATIVE_COMMUNITY_MODE:'simulation',FLOW_NATIVE_SOURCING_MODE:'simulation'}});
      server.stderr.pipe(process.stderr);
      try {
        const url=await new Promise((ok,reject)=>{
          server.stdout.on('data',c=>{const u=/http:\/\/127\.0\.0\.1:\d+/.exec(String(c));if(u)ok(u[0]+'/');});
          server.once('exit',c=>reject(Error('Server exited '+c)));
        });
        await verify(browser,url,mode);
      } finally {server.kill();}
    }
    if(process.argv.includes('--files')) for(const dir of ['.','dist/public']){
      await verify(browser,pathToFileURL(resolve(dir,'00-START-HERE.html')).href,dir);
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1});
