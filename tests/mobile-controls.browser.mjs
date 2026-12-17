// 本机公开演示服务。默认运行 Chrome，传入 BROWSER=webkit 可核对另一种触屏引擎。
import assert from 'node:assert/strict';
const {chromium,webkit}=await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const base=new URL(process.argv[2] || 'http://127.0.0.1:44179/');
assert.ok(['127.0.0.1','localhost'].includes(base.hostname));
const browser=process.env.BROWSER==='webkit' ? await webkit.launch() : await chromium.launch({channel:process.env.CHROME_CHANNEL || 'chrome'});
const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,locale:'zh-CN',serviceWorkers:'block'});
const errors=[];
page.on('pageerror',e=>errors.push(e.message));
page.setDefaultTimeout(12000);
await page.route('**/*',r=>{
  const req=r.request();
  return new URL(req.url()).origin===base.origin && req.method()==='GET' ? r.continue() : r.abort();
});
const el=s=>page.locator(s).first();
const menu=el('#menu'), nav=el('#navigation');
const launcher=el('#flow-guide #launch'), panel=el('#flow-guide #panel');
const task=el('.fc-task-entry'), tasks=el('dialog.fc-task-panel');
const phone={width:390,height:844};
const resize=async size=>{
  await page.setViewportSize(size);
  await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
};
// 播放器和监控按钮初始位置可能在浮层正下方，不先滚动或强制点击。
async function checkHit(control) {
  await control.waitFor();
  assert.ok(await control.evaluate(e=>{
    const r=e.getBoundingClientRect();
    const x=r.x+r.width/2, y=r.y+r.height/2;
    let hit=document.elementFromPoint(x,y);
    while(hit?.shadowRoot)hit=hit.shadowRoot.elementFromPoint(x,y);
    return e.contains(hit);
  }),String(control)+' 的中心被遮挡');
}
async function tools(guideLabel,taskLabel) {
  await menu.tap();
  await nav.getByRole('button',{name:guideLabel,exact:true}).tap();
  await panel.waitFor();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  await el('#flow-guide #collapse').tap();
  await panel.waitFor({state:'hidden'});
  await menu.tap();
  await nav.getByRole('button',{name:taskLabel,exact:true}).tap();
  await tasks.waitFor();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  await tasks.locator('[data-fc-action=close]').tap();
  await tasks.waitFor({state:'hidden'});
}
try{
  await page.goto(base.href,{timeout:45000});
  await launcher.waitFor({state:'attached'});
  const full=el('.fc-film-full');
  for(const [width,height] of [[390,844],[375,812],[360,800]]){
    await resize({width,height});
    await checkHit(full);
    assert.equal(await launcher.isVisible(),false);
    assert.equal(await task.isVisible(),false);
  }
  await resize(phone);
  await full.tap();
  await page.waitForFunction(()=>document.fullscreenElement?.matches('.fc-film-view') || document.querySelector('.fc-film-view:popover-open'));
  await panel.waitFor({state:'hidden'});
  await full.tap();
  await page.waitForFunction(()=>!document.fullscreenElement && !document.querySelector('.fc-film-view[popover]'));
  await tools('操作助手','生成任务');
  await resize({width:768,height:1024});
  await el('#ui-language').selectOption('en',{force:true});
  await tools('Workflow guide','Tasks');
  await resize(phone);
  await page.goto(new URL('#flow/monitor',base).href);
  const cancel=el('.fc-trend-card [data-fc-metric=cancelledValue]');
  await cancel.waitFor();
  await el('#ui-language').selectOption('zh-Hans',{force:true});
  await checkHit(cancel);
  await cancel.tap();
  await el('.fc-trend-card [data-fc-metric=cancelledValue][aria-pressed=true]').waitFor();
  await el('#ui-language').selectOption('zh-Hant',{force:true});
  await tools('操作助手','生成任務');
  await resize({width:1440,height:900});
  await launcher.waitFor();
  await el('.site-header .fc-task-entry').waitFor();
  assert.equal(await nav.getByRole('button',{name:'操作助手'}).count(),0);
  assert.deepEqual(errors,[]);
  console.log('通过移动端首页全屏、监控冲销、三语功能选单及桌面入口切换');
}finally{await browser.close()}
