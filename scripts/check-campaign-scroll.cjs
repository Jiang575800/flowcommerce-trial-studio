// Exercise both scroll containers without assuming a particular display refresh rate.
const {openWorkspace,runCampaignTests}=require('./campaign-test-utils.cjs');
const assert=require('node:assert/strict');
async function checkScrolling(page,url,{width}) {
  await openWorkspace(page,url);
  for (const engine of ['trial','flow']) {
    if(engine==='flow') await page.locator('#subnav [data-engine=flow]').click();
    const control=page.locator(engine==='flow'?'#flow-host [data-method]':'#trial-host .tree-config').first();
    await control.waitFor();
    await page.waitForLoadState('networkidle');
    const report=await control.evaluate(async button=>{
      let parent=button;
      while(parent){
        if(parent.scrollHeight>parent.clientHeight+10 && ['auto','scroll'].includes(getComputedStyle(parent).overflowY))break;
        parent=parent.parentElement || parent.getRootNode().host;
      }
      const area=parent||document.scrollingElement;
      const max=Math.min(900,area.scrollHeight-area.clientHeight);
      const root=button.getRootNode().querySelector('#app');
      const frames=[];
      let replacements=0;
      const observer=new MutationObserver(rows=>{replacements+=rows.length;});
      observer.observe(root,{childList:true});
      const frame=()=>new Promise(requestAnimationFrame);
      const start=area.scrollTop;
      let previous=await frame(),distance=0;
      for(let i=1;i<=48;i++){
        const desired=i<=24 ? i/24 : (48-i)/24;
        area.scrollTo({top:max*desired,behavior:'instant'});
        const time=await frame();
        frames.push(time-previous);
        previous=time;
        distance=Math.max(distance,area.scrollTop);
      }
      area.scrollTop=start;
      observer.disconnect();
      return {distance,replacements,retained:button.isConnected,
        medianMs:Number(frames.sort((a,b)=>a-b)[23].toFixed(1)),over50ms:frames.filter(x=>x>50).length};
    });
    console.log(width,engine,JSON.stringify(report));
    assert.ok(report.distance>0 && report.retained);
    assert.equal(report.replacements,0);
  }
}
runCampaignTests(checkScrolling).catch(error=>{console.error(error);process.exitCode=1});
