// Run from either checkout with Playwright installed. No fixtures or synthetic routes.
// The same file, preloaded into local.mjs, counts SQLite statements without recording inputs.
const path = require('node:path');
const assert = require('node:assert/strict');
if (process.env.FC_TRACE_SQL && require.main !== module) {
  const {DatabaseSync} = require('node:sqlite');
  const db = new DatabaseSync(':memory:');
  const stmt = Object.getPrototypeOf(db.prepare('SELECT 1'));
  db.close();
  for (const [proto,methods] of [[DatabaseSync.prototype,['exec']], [stmt,['all','get','run','iterate']]]) {
    for (const method of methods) {
      const original = proto[method];
      proto[method] = function (...args) {
        const start = performance.now();
        try { return original.apply(this,args); }
        finally { process.send?.({type:'sql',method,ms:performance.now()-start}); }
      };
    }
  }
} else if (require.main === module) {
  const {chromium} = require('playwright');
  const {fork} = require('node:child_process');
  const {once} = require('node:events');
  const sleep = ms => new Promise(r=>setTimeout(r,ms));
  async function run(mode, iteration) {
    const sql = [], errors = [], calls = [], resources = new Map();
    const server = fork(path.resolve('local.mjs'), [], {
      silent:true, execArgv:['--require',__filename], env:{...process.env, PORT:'0', FLOW_LISTEN_HOST:'127.0.0.1',
        FLOW_PUBLIC_STATIC_DEMO:mode==='public'?'1':'0', FLOW_NATIVE_COMMUNITY_MODE:'simulation',
        FLOW_NATIVE_SOURCING_MODE:'simulation', FC_TRACE_SQL:'1'}
    });
    server.stderr.pipe(process.stderr);
    server.on('message',msg=>{if(msg.type==='sql')sql.push(msg)});
    let browser;
    try {
      const base = await new Promise((resolve,reject)=>{
        server.stdout.on('data',chunk=>{const url=/http:\/\/127\.0\.0\.1:\d+/.exec(String(chunk)); if(url)resolve(url[0]);});
        server.once('exit',c=>reject(Error('Server exited '+c)));
      });
      browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH || undefined,headless:true});
      const page = await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN'});
      const session = await page.context().newCDPSession(page);
      await session.send('Network.enable');
      await session.send('Network.setCacheDisabled',{cacheDisabled:true});
      await session.send('Network.emulateNetworkConditions',{offline:false,latency:40,
        downloadThroughput:2500000,uploadThroughput:2500000,connectionType:'wifi'});
      page.on('pageerror',err=>errors.push(err.message));
      let stage = 'home';
      session.on('Network.requestWillBeSent',({requestId,request})=>{
        if (!request.url.startsWith('http'))return;
        const url = new URL(request.url).pathname;
        if (url.startsWith('/api/')) calls.push({stage,url});
        resources.set(requestId,{stage,url,bytes:0});
      });
      session.on('Network.dataReceived',({requestId,encodedDataLength})=>{
        const res=resources.get(requestId);
        if(res)res.bytes+=encodedDataLength;
      });
      session.on('Network.loadingFinished',({requestId,encodedDataLength})=>{
        const res=resources.get(requestId);
        if(res)res.bytes=encodedDataLength;
      });
      session.on('Network.responseReceived',({requestId,response})=>{
        const res=resources.get(requestId);
        if(res)res.status=response.status;
      });
      await page.addInitScript(()=>{
        document.addEventListener('click',event=>{
          if(event.target.closest?.('#subnav [data-route="fc-listing"]'))window.listingStart=performance.now();
        },true);
      });
      await page.goto(base+'/',{timeout:90000,waitUntil:'domcontentloaded'});
      await page.locator('[data-route="research"]:visible').first().click();
      await page.locator('[data-area="stores"]:visible').first().click();
      const listing = page.locator('#subnav [data-route="fc-listing"]:visible');
      await listing.waitFor();
      const initialSQL = sql.length;
      stage = 'listing';
      await listing.click();
      const visible = await page.waitForFunction(()=>{
        const root=document.querySelector('#fc-content')?.shadowRoot;
        const field=root?.querySelector('[data-f="name"]');
        if(!field?.getClientRects().length || field.disabled || field.readOnly || !field.value ||
           !window.FCHub?.visible || FCHub.current?.sku!=='FC-01')return false;
        field.focus({preventScroll:true});
        if (root.activeElement!==field) return false;
        const time=performance.now();
        return {readyMs:Math.round(time),clickMs:Math.round(time-window.listingStart)};
      },null,{timeout:60000});
      const mark=await visible.jsonValue();
      const rows=[...resources.values()].map(row=>({...row}));
      const total=rows=>rows.reduce((n,x)=>n+x.bytes,0);
      const after=rows.filter(x=>x.stage==='listing');
      const result={mode,iteration,chromium:browser.version(),...mark,totalBytes:total(rows),clickBytes:total(after),
        entryBytes:rows.find(x=>x.url==='/')?.bytes,sqlBefore:initialSQL,sqlClick:sql.length-initialSQL,
        sqlMs:Math.round(sql.reduce((sum,x)=>sum+x.ms,0)),calls:[...calls],errors,resources:rows};
      const field = page.locator('#fc-content [data-f="name"]:visible');
      const value=await field.inputValue();
      await field.press('Control+End'); await field.press('x');
      assert.equal(await field.inputValue(),value+'x','name must accept keyboard input');
      await field.press('Backspace');
      stage='later';
      await sleep(800);
      result.clickBytesAfter800ms=total([...resources.values()].filter(x=>x.stage==='listing'));
      console.log(JSON.stringify(result));
      assert.deepEqual(errors,[]);
    } finally {
      await browser?.close();
      if(server.exitCode===null){server.kill();await once(server,'exit');}
    }
  }
  (async()=>{
    for(const mode of (process.env.MODES || 'public,native').split(',')){
      for(let i=1;i<=Number(process.env.RUNS||3);i++)await run(mode,i);
    }
  })().catch(e=>{console.error(e);process.exitCode=1;});
}
