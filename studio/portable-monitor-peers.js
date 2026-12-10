/* Only the standalone file uses the older inline monitor; leave its sales forms and handlers in place. */
(() => {
  'use strict';
  if(window.FCPortablePeerReady || document.querySelector('script[data-monitor="peer-panel.js"]'))return;
  const assets = document.currentScript.src;
  const load = (file) => new Promise((resolve,reject)=>{
    const tag=document.createElement('script');
    tag.src=new URL(file,assets).href;tag.onload=resolve;tag.onerror=reject;document.head.append(tag);
  });
  const sheet=document.createElement('link');sheet.rel='stylesheet';sheet.href=new URL('../frontend/monitor/peer-panel.css',assets).href;
  document.head.append(sheet);
  window.FCPortablePeerReady=Promise.all([load('monitor-peers.js'),load('../frontend/monitor/peer-panel.js')]).then(install).catch(e=>console.warn('Peer snapshot unavailable',e));
  function install(){
    const data=window.FlowMonitorData, hub=window.FlowMonitorPeers, app=window.Integration;
    if(!data || !hub || !app)return;
    const u={metric:'purchases',preferred:'',reference:'',anchor:null};
    function context(){
      const workspace=app.current(), mode=data.source(), active=data.productId(), state=data.state();
      const work=app.catalog(), old=window.FlowOriginalData?.products() || [];
      const subjects=mode==='live'?data.catalog():[...work,...old.filter(p=>!work.some(o=>o.id===p.id))];
      if(u.anchor!==workspace?.id){u.preferred='';u.reference='';u.anchor=workspace?.id;}
      const id=mode==='live'?active:(u.preferred || workspace?.id || (mode==='original'?active:null));
      const subject=subjects.find(p=>p.id===id);
      const market=app.db()?.context?.market||'US', platform=mode==='public'?'all':state.platform || 'all';
      const key=JSON.stringify([mode,subject?.id,market,platform]);
      return {subject,subjects,market,platform,verified:mode==='live'?data.records('competitors'):[],
        metric:u.metric,usReference:u.reference===key,key};
    }
    // A non-empty placeholder suppresses the old chart's no-data fallback.
    window.FlowPublicProductChart=Object.freeze({render:()=>'<div data-portable-peer-slot></div>'});
    function paint(force=false){
      if(app.route!=='monitor')return;
      const page=document.querySelector('#ops-panel .fc-monitor');if(!page)return;
      if(!force && page.querySelector('[data-fc-peer-area]'))return;
      const oldChart=page.querySelector('[data-portable-peer-slot],.fc-public-products');
      if(oldChart){
        const heading=oldChart.previousElementSibling;
        if(heading?.classList.contains('fc-section-title')){
          const exporter=heading.querySelector('[data-fc-export]');
          if(exporter)page.querySelector('.fc-source-caption')?.prepend(exporter);
          heading.remove();
        }
        oldChart.remove();
      }
      const current=page.querySelector('[data-fc-peer-area]'), markup=hub.render(context());
      if(current)current.outerHTML=markup;
      else (page.querySelector('.fc-diagnosis,.fc-section-title,.fc-source-caption') || page.lastElementChild)?.insertAdjacentHTML('beforebegin',markup);
    }
    let frame=0;
    const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;paint();});};
    const panel=document.querySelector('#ops-panel');
    if(panel)new MutationObserver(schedule).observe(panel,{childList:true});
    document.addEventListener('integration-route-change',schedule);
    document.addEventListener('ui-language-change',()=>requestAnimationFrame(()=>paint(true)));
    document.addEventListener('change',async e=>{
      const input=e.target.closest('.fc-monitor [data-fc-peer-subject]');
      if (input){
        const chosen=context().subjects.find(p=>p.id===input.value);if(!chosen)return;
        if(data.source()!=='public' && data.catalog().some(p=>p.id===chosen.id))await data.selectProduct(chosen.id);
        else if(app.catalog().some(p=>p.id===chosen.id) && app.select(chosen.id)===false){paint(true);return;}
        u.preferred=chosen.id;u.anchor=app.current()?.id;u.reference='';
        app.refreshStudioContext?.();paint(true);return;
      }
      if(e.target.matches('.fc-monitor [data-analytics="product"]') && data.source()!=='public'){
        u.anchor=app.current()?.id;u.preferred=e.target.value;u.reference='';
        requestAnimationFrame(()=>{paint(true);});
      }
    });
    document.addEventListener('click',e=>{
      const metric=e.target.closest('.fc-peer-panel [data-fc-peer-metric]');
      const reference=e.target.closest('.fc-peer-panel [data-fc-peer-reference]');
      if(metric)u.metric=metric.dataset.fcPeerMetric;
      else if(reference)u.reference=reference.dataset.fcPeerReference==='us'?context().key:'';
      else return;
      paint(true);
      document.querySelector(metric?'[data-fc-peer-metric="'+u.metric+'"]':'[data-fc-peer-reference]')?.focus({preventScroll:true});
    });
    document.addEventListener('click',e=>{
      if(!e.target.closest('.fc-monitor [data-fc-export]'))return;
      const r=data.report();if(!r)return;
      e.preventDefault();e.stopImmediatePropagation();
      const scope=context(), payload={source:data.meta(),view:data.options(),report:r,competitorComparison:hub.snapshot(scope.subject,scope)};
      if(data.source()!=='public')payload.activities=data.records('activities');
      const url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));
      const a=document.createElement('a');a.href=url;a.download='FlowCommerce_'+data.source()+'_'+data.state().end+'.json';document.body.append(a);a.click();a.remove();
      setTimeout(()=>URL.revokeObjectURL(url),1000);
    },true);
    paint(true);
  }
})();
