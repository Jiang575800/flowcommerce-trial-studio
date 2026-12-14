// Desktop enhancements for the existing reporting engine. The native chart owns
// all values, dates, labels, comparison series and gaps in the data.
(() => {
  'use strict';
  const desktop = matchMedia('(min-width:1024px)');
  const reduce = matchMedia('(prefers-reduced-motion:reduce)');
  const text = (zh,en) => FCStoreListings.text(zh,en);
  const groups = ['data-analytics-period','data-fc-metric','data-fc-peer-metric'];
  const easing = 'cubic-bezier(.2,.78,.26,1)';
  let host, previous;
  function svgNode(name,attrs) {
    const node = document.createElementNS('http://www.w3.org/2000/svg',name);
    for (const [key,val] of Object.entries(attrs)) node.setAttribute(key,val);
    return node;
  }
  function reveal(node,id,distance=5) {
    if (reduce.matches || !node?.animate) return;
    node.animate([{opacity:.45,transform:'translateY('+distance+'px)'},{opacity:1,transform:'none'}],
      {id,duration:225,easing});
  }

  // Each native move command starts a separate run. Never shade across a gap.
  function shade(svg,baseline) {
    const total = svg.querySelector('[data-fc-series=total]');
    if (!total) return;
    const gradient = svgNode('linearGradient',{id:'insight-wash',x1:0,y1:0,x2:0,y2:1});
    for (const [offset,opacity] of [[0,.19],[1,.012]]) {
      gradient.append(svgNode('stop',{offset,'stop-color':'currentColor','stop-opacity':opacity}));
    }
    const backdrop = svgNode('g',{'aria-hidden':true,'pointer-events':'none',class:'insight-wash'});
    backdrop.append(gradient);
    for (const run of total.querySelector('path').getAttribute('d').split('M').filter(Boolean)) {
      const coords=run.trim().split('L');
      if (coords.length < 2) continue;
      const start = parseFloat(coords[0]), end = parseFloat(coords.at(-1));
      backdrop.append(svgNode('path',{d:'M'+run+' L'+end+','+baseline+' H'+start+' Z',fill:'url(#insight-wash)'}));
    }
    total.before(backdrop);
  }

  function probe(plot) {
    const svg=plot.querySelector('svg'), out=plot.querySelector('output');
    const grid=svg?.querySelectorAll(':scope > line');
    if (!grid?.length || !out) return;
    const points = new Map();
    for (const series of svg.querySelectorAll('[data-fc-series]')) {
      const dots = [...series.querySelectorAll('[data-fc-point]')];
      // One Tab stop per series. The arrow keys move within real observations.
      dots.forEach((dot,i)=>{
        dot.setAttribute('tabindex',i ? '-1' : '0');
        dot.setAttribute('aria-keyshortcuts','ArrowLeft ArrowRight Home End');
        dot.querySelector('title')?.remove();
      });
      const runs=series.querySelector('path').getAttribute('d').split('M').filter(Boolean);
      let i=0;
      for (const run of runs) {
        const count=run.split('L').length;
        if (count===1) dots[i]?.classList.add('is-isolated');
        i+=count;
      }
      for (const dot of dots) {
        const x=dot.cx.baseVal.value;
        if (!points.has(x)) points.set(x,[]);
        points.get(x).push(dot);
      }
    }
    const xs = [...points.keys()].sort((a,b)=>a-b);
    if (!xs.length) return;
    const bottom = grid[grid.length-1].y1.baseVal.value;
    shade(svg,bottom);
    const rule = svgNode('line',{class:'insight-rule',y1:grid[0].y1.baseVal.value,y2:bottom,
      'aria-hidden':true,visibility:'hidden'});
    svg.querySelector('[data-fc-series]').before(rule);
    plot.dataset.probeReady='';
    let current,frame;
    function clear() {
      if (current!=null) points.get(current).forEach(dot=>dot.classList.remove('is-point'));
      delete plot.dataset.probing;
      rule.setAttribute('visibility','hidden');
      current=null;
    }
    function show(x,point=points.get(x)[0]) {
      if (current===x && out.textContent===point.dataset.fcPoint) return;
      clear();
      current=x;
      const center=point.getBoundingClientRect();
      const area=plot.getBoundingClientRect();
      const left=center.x+center.width/2-area.x;
      points.get(x).forEach(dot=>dot.classList.add('is-point'));
      rule.setAttribute('x1',x);
      rule.setAttribute('x2',x);
      rule.setAttribute('visibility','visible');
      out.textContent=point.dataset.fcPoint;
      // Keep the readout off the highest data point and away from the edges.
      const half=out.offsetWidth/2+4;
      const place=left<area.width/2 ? left+half+8 : left-half-8;
      plot.style.setProperty('--cursor',Math.max(half,Math.min(area.width-half,place))+'px');
      plot.dataset.probing='';
    }
    svg.addEventListener('pointermove',event=>{
      if (event.pointerType==='touch') return;
      cancelAnimationFrame(frame);
      frame=requestAnimationFrame(()=>{
        const matrix=svg.getScreenCTM();
        if (!matrix || !plot.isConnected) return;
        const px=(event.clientX-matrix.e)/matrix.a;
        const nearest=xs.reduce((a,b)=>Math.abs(a-px)<=Math.abs(b-px)?a:b);
        show(nearest);
      });
    });
    function leave(){
      cancelAnimationFrame(frame);
      const focused=svg.querySelector('[data-fc-point]:focus-visible');
      if (focused) show(focused.cx.baseVal.value,focused);
      else clear();
    }
    svg.addEventListener('pointerleave',leave);
    svg.addEventListener('focusout',clear);
    svg.addEventListener('focusin',event=>{
      const point=event.target.closest('[data-fc-point]');
      if (!point) return;
      point.parentNode.querySelector('[tabindex="0"]')?.setAttribute('tabindex','-1');
      point.setAttribute('tabindex','0');
      show(point.cx.baseVal.value,point);
    });
    svg.addEventListener('keydown',event=>{
      if (event.key==='Escape') return clear();
      if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
      const point=event.target.closest('[data-fc-point]');
      if (!point) return;
      const series=[...point.parentNode.querySelectorAll('[data-fc-point]')];
      const index=event.key==='Home'?0:event.key==='End'?series.length-1:
        series.indexOf(point)+(event.key==='ArrowLeft'?-1:1);
      event.preventDefault();
      series[index]?.focus({preventScroll:true});
    });
  }

  function peerPhoto(img) {
    // An external product thumbnail can be unavailable on the demo host.
    const fallback = () => {
      const box = img.closest('.fc-peer-photo');
      if (!box) return;
      const name = box.parentNode.querySelector('.fc-peer-name')?.textContent.trim();
      box.textContent = name?.slice(0,1).toUpperCase() || '—';
      box.setAttribute('aria-hidden','true');
    };
    if (img.complete && !img.naturalWidth) fallback();
    else img.addEventListener('error',fallback,{once:true});
  }
  function render() {
    const root=host?.querySelector('.fc-monitor');
    if (!root || root.dataset.insightReady!==undefined) return;
    root.dataset.insightReady='';
    const plot=root.querySelector('.fc-trend-plot');
    if (plot) probe(plot);
    root.querySelectorAll('.fc-peer-photo img').forEach(peerPhoto);
    const ring=root.querySelector('.fc-transaction-ring');
    if (ring) {
      const {revenue,cancelledValue} = window.FlowMonitorData?.report()?.summary || {};
      const total=Number(revenue)+Number(cancelledValue);
      // Same shares as the source renderer. Unknown and zero totals get no fill.
      ring.style.background=total>0 && revenue!=null && cancelledValue!=null ?
        'conic-gradient(var(--plot) '+100*revenue/total+'%,#dd9669 0)' : 'var(--fc-line)';
    }
    const empty=root.querySelector('.fc-trend-empty .fc-empty button[data-mon=settings]');
    if (empty && root.querySelector('[data-fc-example]')) {
      const note=document.createElement('p');
      note.textContent=text('可查看历史销量示例，示例不会写入店铺。','View the historical example without changing store records.');
      empty.before(note);
    }
    const current={
      source:root.dataset.fcActiveSource,
      selected:groups.map(key=>root.querySelector('['+key+'][aria-pressed=true]')?.getAttribute(key)),
      range:[...root.querySelectorAll('.fc-date-range input,[data-analytics=product],[data-fc-variant]')].map(el=>el.value).join('|')
    };
    const before=previous;
    previous=current;
    if (!before || !current.source) return;
    if (before.selected[0]!==current.selected[0] && document.activeElement===document.body &&
        current.selected[0] && priorPeriod===current.selected[0]) {
      root.querySelector('[data-analytics-period][aria-pressed=true]')?.focus({preventScroll:true});
    }
    priorPeriod=null;
    if (reduce.matches) return;
    for (const [i,key] of groups.entries()) {
      if (current.selected[i]===before.selected[i] || !before.selected[i]) continue;
      const active=root.querySelector('['+key+'][aria-pressed=true]');
      const old=root.querySelector('['+key+'="'+CSS.escape(before.selected[i])+'"]');
      if (!old || !active || old.offsetTop!==active.offsetTop) continue;
      active.style.setProperty('--start-x',old.offsetLeft-active.offsetLeft+'px');
      active.style.setProperty('--start-scale',old.offsetWidth/Math.max(1,active.offsetWidth));
      active.dataset.glide='';
    }
    const sourceChanged=before.source!==current.source;
    const sliceChanged=before.range!==current.range || before.selected[0]!==current.selected[0];
    if (sourceChanged || sliceChanged || before.selected[1]!==current.selected[1]) {
      reveal(plot || root.querySelector('.fc-trend-empty'),'insight-series');
    }
    if (sourceChanged || sliceChanged) reveal(root.querySelector('.fc-kpis'),'insight-totals',3);
    if (before.selected[2]!==current.selected[2]) reveal(root.querySelector('.fc-peer-list'),'insight-peers',4);
  }
  let priorPeriod, toggleFrame;
  // Platform and scope controls can be replaced by the native route handler.
  // Animate just the new marker, using the previous button as its origin.
  document.addEventListener('click',event=>{
    if (!host) return;
    priorPeriod=event.target.closest?.('[data-analytics-period]')?.dataset.analyticsPeriod;
    const target=event.target.closest?.('#subnav .workspace-tabs [data-engine],#fc-current-store [data-fc-platform]');
    if (!target || reduce.matches || target.getAttribute('aria-pressed')==='true') return;
    const scope=target.hasAttribute('data-engine') ? '#subnav .workspace-tabs [data-engine]' : '#fc-current-store [data-fc-platform]';
    const active=scope+'[aria-pressed=true]';
    const start=document.querySelector(active)?.getBoundingClientRect();
    if (!start?.width) return;
    cancelAnimationFrame(toggleFrame);
    toggleFrame=requestAnimationFrame(()=>{
      if (!host || reduce.matches) return;
      const selected=document.querySelector(active);
      const end=selected?.getBoundingClientRect();
      if (!end?.width || Math.abs(start.x-end.x)<1 || Math.abs(start.y-end.y)>2) return;
      selected.style.setProperty('--start-x',start.x-end.x+'px');
      selected.style.setProperty('--start-scale',start.width/end.width);
      selected.dataset.glide='';
    });
  },true);
  const observer=new MutationObserver(render);
  function sync() {
    const panel = desktop.matches && window.Integration?.route==='monitor' ? document.getElementById('ops-panel') : null;
    if (panel!==host) {
      observer.disconnect();
      previous=null;
      host=panel;
      if (host) observer.observe(host,{childList:true});
    }
    if (host) render();
  }
  desktop.addEventListener('change',sync);
  document.addEventListener('integration-route-change',sync);
  sync();
})();
