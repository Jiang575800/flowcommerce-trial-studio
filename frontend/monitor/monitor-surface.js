/* Merchant-facing monitoring surface with isolated original, public and merchant sources. */
window.FlowMonitorSurface = (() => {
  'use strict';
  const E = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const L = (zh, en) => window.UII18n?.locale === 'en' ? en : window.UII18n?.translate?.(zh) || zh;
  const locale = () => window.UII18n?.locale || 'zh-CN';
  const recordText = (record,field) => locale()==='en' && record?.[field+'En'] ? record[field+'En'] : record?.[field];
  const productName = product => D()?.productLabel?.(product) || window.UII18n?.productName?.(product.id,product.name) || product.name;
  const riskCount = count => L(`${count} 项风险记录`, `${count} risk record${count === 1 ? '' : 's'}`);
  const ui = { metric: 'units', peerMetric:'purchases', publicPeerId:'', peerAnchor:null, peerReference:'' };
  const I = () => window.Integration, M = () => window.MonitorV3, C = () => window.MonitorConnect, D = () => window.FlowMonitorData;
  const source = () => D()?.source() || 'live';
  const example = () => source()==='example';
  const listing = () => window.FCStoreListings;
  const listingScope = () => listing()?.scopeKey?.()||listing()?.storeKey?.()||listing()?.currentStore();
  const platformName = p => p==='TikTok'?'TikTok Shop':p;
  const currentState = () => D()?.state() || M().state;
  const value = n => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));
  const number = (n, decimals = 0) => value(n) ? new Intl.NumberFormat(locale(), { maximumFractionDigits: decimals }).format(Number(n)) : '—';
  const real = row => row && row.demo !== true && row.mode !== 'demo' && row.sourceType !== 'demo';
  const records = key => D() ? D().records(key) : (C()?.records(key) || []).filter(real);
  const pid = () => D() ? D().productId() : M()?.state.product || I()?.current()?.id;
  const productRows = key => records(key).filter(row => !row.productId || row.productId === pid());
  const report = () => {if(D())return D().report();const r=C()?.currentReport();return r&&r.metadata?.demo!==true&&r.metadata?.mode!=='demo'?r:null;};
  const icons = {
    branch:'<path d="M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4"/>',
    link:'<path d="M10 13a5 5 0 0 0 7 .5l3-3a5 5 0 0 0-7-7l-1 1M14 11a5 5 0 0 0-7-.5l-3 3a5 5 0 0 0 7 7l1-1"/>',
    more:'<path d="m9 5 7 7-7 7"/>',
    refresh: '<path d="M20 7v5h-5M4 17v-5h5"/><path d="M6.1 7a7 7 0 0 1 11.5-2L20 8M4 16l2.4 3A7 7 0 0 0 18 17"/>',
    settings: '<path d="M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z"/><path d="m9.7 3-.5 2-1.8 1-2-.5-2.2 3.8 1.5 1.5v2.1L3.2 15l2.2 3.8 2-.5 1.8 1 .5 2.2h4.5l.5-2.2 1.8-1 2 .5 2.2-3.8-1.5-1.5v-2.1l1.5-1.7-2.2-3.8-2 .5-1.8-1-.5-2Z"/>',
    risk: '<path d="m12 3 9 17H3L12 3Z"/><path d="M12 9v4m0 3v.1"/>',
    store: '<path d="M3 10h18l-2-6H5l-2 6Zm1 0v10h16V10M9 20v-7h6v7"/>',
    box: '<path d="m12 3 9 5v9l-9 5-9-5V8l9-5Zm0 10 9-5M12 13 3 8m9 5v9M7.5 5.5l9 5"/>',
    key: '<path d="M4 5h16M4 12h11M4 19h7m6-2 2 2 4-5"/>',
    chart: '<path d="M4 4v16h17M8 16v-5m5 5V7m5 9v-8"/>',
    diagnosis: '<path d="m12 3 2.5 6.5L21 12l-6.5 2.5L12 21l-2.5-6.5L3 12l6.5-2.5L12 3Z"/>',
    download: '<path d="M12 3v12m-4-4 4 4 4-4M4 17v4h16v-4"/>',
    check: '<path d="m5 12 4 4L19 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>'
  };
  const icon = (name, cls = '') => `<svg class="fc-icon ${E(cls)}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name] || icons.chart}</svg>`;
  const button = (name, label, opts = '') => {const cls = /class="([^"]*)"/.exec(opts)?.[1] || '';return `<button type="button" class="fc-button ${E(cls)}" data-mon="${E(name)}" ${opts.replace(/class="[^"]*"/g,'')}>${label}</button>`;};
  const empty = (title, action = '') => `<div class="fc-empty">${icon('chart')}<span>${E(title)}</span>${action}</div>`;
  const riskRows = () => productRows('risks').filter(r => !['released','false-positive','resolved','closed'].includes((source()==='live'?window.Operations?.data().risks?.find(x => x.monitorRecordId === r.id && x.mode === 'live')?.status:null) || r.status));
  function riskBadge() {
    const count = riskRows().length;
    return count ? `<button class="fc-risk-badge" ${source()==='live'?'data-mon="risks" data-mode="live"':'data-fc-risks'} aria-label="${riskCount(count)}">${icon('risk')}<span>${count}</span></button>` : '';
  }
  function toolbar() {
    const status = D()?.status() || C()?.status?.() || {}, r = report();
    const updated = r?.metadata?.updatedAt;
    const time = updated && Number.isFinite(Date.parse(updated)) ? new Intl.DateTimeFormat(locale(), {hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'}).format(new Date(updated)) : '';
    const isConnected = ['connected','ready','success'].includes(status.connector?.status);
    const stamp=r?.metadata?.retailSample?L('UCI 历史交易','UCI historical transactions'):source()==='public'?L('公开历史交易','Public historical transactions'):source()==='original'?L('原文件内置','Original file data'):example()?'':time?L('更新于 '+time,'Updated at '+time):!isConnected?L('未连接','Disconnected'):'';
    const refresh=source()==='live'?button('sync',icon('refresh',status.busy?'fc-spin':'')+L('刷新','Refresh'),status.busy?'disabled aria-busy="true"':''):`<button class="fc-button" data-fc-refresh>${icon('refresh')}${L('刷新','Refresh')}</button>`;
    return `<div class="fc-header-actions"><span class="fc-updated">${E(stamp)}</span>${riskBadge()}${refresh}<button class="fc-button fc-source-info" data-fc-source-info title="${L('数据来源','Data source')}" aria-label="${L('数据来源','Data source')}">i</button>${source()==='live'?button('settings',icon('settings'),`class="fc-icon-button" aria-label="${L('监控设置','Monitoring settings')}" title="${L('监控设置','Monitoring settings')}"`):''}</div>`;
  }
  function sparkline(rows, key) {
    const entries = rows.map(row => row[key]);
    if (entries.filter(value).length < 2) return '';
    const max = Math.max(1, ...entries.filter(value).map(Number)), min = Math.min(0, ...entries.filter(value).map(Number));
    let path = '', on = false;
    entries.forEach((n, idx) => { if (!value(n)) { on = false; return; } path += `${on ? 'L' : 'M'}${idx * 112 / Math.max(1, entries.length - 1)},${30 - (Number(n) - min) * 25 / (max - min || 1)} `; on = true; });
    return `<svg class="fc-sparkline" viewBox="0 0 116 34" aria-hidden="true"><path d="${path}" fill="none" stroke="currentColor" stroke-width="2"/></svg>`;
  }
  function kpis(r,retailCharts) {
    const summary = r?.summary || {}, metricRows=D()?.metricRows()||M()?.rows()||[], totals=r?.scopeSelectionRequired?{}:M()?.sum(metricRows)||{};
    const currency = (r?.currencies || []).length === 1 ? r.currencies[0] : '';
    const cards = [
      ['units', L('销量','Units sold'), summary.units, L('件','units')],
      ['orders', L('订单','Orders'), summary.orders, L('单','orders')],
      ['revenue', L('销售额','Sales revenue'), currency ? summary.revenue : null, retailCharts && currency==='GBP' ? L('英镑','GBP') : currency],
      retailCharts?['cancelledUnits',L('冲销件数','Cancelled units'),summary.cancelledUnits,L('件','units')]:['visits', L('访问量','Visits'), totals.visits, L('次','visits')]
    ];
    return `<div class="fc-kpis">${cards.map(([key, label, n, unit]) => `<article class="fc-kpi"><div class="fc-kpi-label">${label}<span>${E(unit)}</span></div><div class="fc-kpi-value">${number(n, key === 'revenue' ? 2 : 0)}</div>${sparkline(r?.daily || [], key)}</article>`).join('')}</div>`;
  }
  function dailyValues(r) {
    if (ui.metric !== 'visits') return (r?.daily || []).map(row => ({date:row.date, value:row[ui.metric]})).sort((a,b) => a.date.localeCompare(b.date));
    const byDate = new Map();
    for (const row of D()?.metricRows() || M()?.rows() || []) {
      if (row.start !== row.end) continue;
      const group = byDate.get(row.start) || []; group.push(row); byDate.set(row.start, group);
    }
    return [...byDate].sort(([a],[b]) => a.localeCompare(b)).map(([date, rows]) => ({date,value:M().sum(rows).visits}));
  }
  const retailReviewPeriod = {
    start: '2011-11-10',
    end: '2011-11-16',
    before: {start:'2011-11-03', end:'2011-11-09'},
    after: {start:'2011-11-17', end:'2011-11-23'},
  };
  function activityComparison(r, period) {
    const weeks = [period.before, period, period.after];
    const totals = weeks.map(({start,end}) => {
      const days = (r?.daily || []).filter(row => start<=row.date && row.date<=end);
      return days.length===7 && days.every(row=>Number.isSafeInteger(row.units)) ?
        days.reduce((sum,row)=>sum+row.units,0) : null;
    });
    const change = totals[0]>0 && totals[1]!==null ? (totals[1]/totals[0]-1)*100 : null;
    const comparison = change===null ? L('对比数据不足','Insufficient data for comparison') :
      L('观察周较前 7 天' + (change>=0 ? '增长 ' : '下降 ') + number(Math.abs(change),1) + '%',
        (change>=0 ? 'Up ' : 'Down ') + number(Math.abs(change),1) + '% from the previous 7 days');
    const cards = weeks.map(({start,end},i)=>
      `<div><dt>${[L('前 7 天','Previous 7 days'),L('观察周','Review week'),L('后 7 天','Following 7 days')][i]}<small><time datetime="${start}">${start.slice(5)}</time> ${L('至','to')} <time datetime="${end}">${end.slice(5)}</time></small></dt>
        <dd>${totals[i]===null ? L('数据不足','Insufficient data') : number(totals[i])+L(' 件',' units')}</dd></div>`).join('');
    return `<section class="fc-card fc-public-activity" aria-labelledby="fc-activity-review-title">
      <div class="fc-card-heading"><h2 id="fc-activity-review-title">${L('活动复盘','Activity review')}</h2>
        <button type="button" class="fc-button" data-fc-activity-range>${L('查看这三周','View these three weeks')}</button></div>
      <dl>${cards}</dl><p><strong>${comparison}</strong></p>
      <p class="fc-source-small">${L('UCI Online Retail · 2011 年开票销量','UCI Online Retail · Invoiced units, 2011')}</p>
    </section>`;
  }
  const variantScope=()=>JSON.stringify([listing()?.storeKey?.()||listing()?.currentStore(),pid(),source()]);
  const isAmazon=()=>!listing() || D()?.listedPlatforms?.().includes('Amazon');
  function variation(r){
    if(ui.metric!=='units'||!r||source()==='public'||!D())return null;
    const scope=variantScope();
    if(ui.variantScope!==scope){
      ui.impact=null;
      ui.variantScope=scope;
      const first=example()?r.variants?.[0]?.variant:null;
      ui.variant={color:first?.color||'',size:first?.size||''};
    }
    const result=D().variantTrend(r,ui.variant);
    const {colors,sizes,color,size,daily}=result;
    if(!colors.length&&!sizes.length)return null;
    ui.variant={color,size};
    const {colorName,sizeName}=window.FlowMonitorCharts;
    const picker=(key,values,current,format,label,all)=>values.length?
      `<label><span class="fc-sr-only">${label}</span><select data-fc-variant="${key}" aria-label="${label}"><option value="">${all}</option>${values.map(item=>`<option value="${E(item)}" ${current===item?'selected':''}>${E(format(item))}</option>`).join('')}</select></label>`:'';
    const title=[color&&colorName(color),size&&sizeName(size)].filter(Boolean).join(' · ');
    const amount=n=>L(number(n)+' 件',number(n)+' units');
    const total=r.summary.units;
    const units=D().sum(daily,'units');
    const share=total>0&&value(units)?' ('+number(units/total*100,1)+'%)':'';
    const totalLabel=L('总销量','Total units')+(example()?' '+amount(total):'');
    const detailLabel=example()?(' '+amount(units)+share):daily.some(row=>value(row.units))?'':L('（暂无同期销量）',' (no data in period)');
    const selected=title?`<span class="fc-variant-key">${E(title+detailLabel)}</span>`:'';
    const controls=`<div class="fc-variant-controls"><div class="fc-context-filters">
      ${picker('color',colors,color,colorName,L('颜色','Color'),L('全部颜色','All colors'))}
      ${picker('size',sizes,size,sizeName,L('尺码','Size'),L('全部尺码','All sizes'))}</div>
      <div class="fc-variant-labels"><span>${E(totalLabel)}</span>${selected}</div></div>`;
    const focus=ui.impact;
    const impact=focus && focus.color===color && focus.size===size && riskRows().some(row=>row.id===focus.id)
      ? {...focus,label:focus.moved?L('改挂父商品','Parent changed'):L('疑似拆分','Possible split')} : null;
    return {title,controls,impact,values:new Map(daily.map(row=>[row.date,row.units]))};
  }
  function trendHeading(metrics){
    return `<div class="fc-segmented" role="group" aria-label="${L('趋势指标','Trend metric')}">${metrics.map(([key,label])=>`<button data-fc-metric="${key}" aria-pressed="${ui.metric===key}">${label}</button>`).join('')}</div>`;
  }
  function trend(r, activity, variant) {
    const rows = dailyValues(r), numbers = rows.filter(p => value(p.value));
    const width = 800, height = 260, left = 52, right = 18, top = 16, bottom = 36, plotHeight = height - top - bottom;
    const grid = [0,1,2,3,4].map(i => `<line x1="${left}" x2="${width-right}" y1="${top+plotHeight*i/4}" y2="${top+plotHeight*i/4}" stroke="#edf0ee"/>`).join('');
    if (!numbers.length) return `<div class="fc-trend-empty"><svg viewBox="0 0 800 260" aria-hidden="true">${grid}</svg><div>${empty(L('暂无销售数据','No sales data'),source()==='live'?button('settings',L('连接店铺','Connect a store'),'class="fc-primary"'):'')}</div></div>`;
    const max = Math.max(1, ...numbers.map(p => Number(p.value))) * 1.12;
    const first = Date.parse(rows[0].date), last = Date.parse(rows.at(-1).date), span = Math.max(86400000,last-first);
    const x = date => left+(Date.parse(date)-first)*(width-left-right)/span, y = n => top+plotHeight*(1-Number(n)/max);
    const totals=new Map(rows.map(row=>[row.date,row.value]));
    function series(key,title,data,stroke,fill){
      let path='', prior=null;
      const dots=[];
      for(const row of data){
        if(!value(row.value)){prior=null;continue;}
        const connected=prior&&Date.parse(row.date)-Date.parse(prior)===86400000;
        const px=x(row.date).toFixed(2),py=y(row.value).toFixed(2);
        path+=`${connected?'L':'M'}${px},${py} `;
        prior=row.date;
        const other=key==='total'?variant?.values.get(row.date):totals.get(row.date);
        const comparison=variant?.title&&value(other)?' · '+(key==='total'?variant.title:L('总销量','Total units'))+' '+number(other):'';
        const text=E(row.date+' · '+title+' '+number(row.value,ui.metric==='revenue'?2:0)+comparison);
        dots.push(`<circle cx="${px}" cy="${py}" r="4.5" fill="${fill}" stroke="${stroke}" tabindex="0" data-fc-point="${text}" aria-label="${text}"><title>${text}</title></circle>`);
      }
      return path?`<g data-fc-series="${key}"><path d="${path}" fill="none" stroke="${stroke}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${dots.join('')}</g>`:'';
    }
    const ticks=[rows[0],rows[Math.floor((rows.length-1)/2)],rows.at(-1)].filter((r,i,a)=>a.findIndex(x=>x.date===r.date)===i);
    const start = activity && rows.find(row=>row.date>=activity.start && row.date<=activity.end);
    const end = start && rows.findLast(row=>row.date>=activity.start && row.date<=activity.end);
    const band = start && end ? `<rect class="fc-public-activity-band" x="${Math.max(left,x(start.date)-5)}" y="${top}"
      width="${Math.min(width-right,x(end.date)+5)-Math.max(left,x(start.date)-5)}" height="${plotHeight}">
      <title>${L('观察周','Review week')} · ${activity.start} — ${activity.end}</title></rect>` : '';
    const name={units:L('销量','Units sold'),revenue:L('销售额','Sales revenue'),visits:L('访问量','Visits'),cancelledValue:L('冲销金额','Cancellation value')}[ui.metric];
    const total=series('total',variant?L('总销量','Total units'):name,rows,'#395a3e','#c4f041');
    const detail=variant?.title?series('variant',variant.title,rows.map(row=>({date:row.date,value:variant.values.get(row.date)})),'#ad5129','#ffd1b6'):'';
    const axis=[0,1,2,3,4].map(i=>`<text x="${left-10}" y="${top+plotHeight*i/4+4}" text-anchor="end">${number(max*(1-i/4))}</text>`).join('');
    const labels=ticks.map(p=>`<text x="${x(p.date)}" y="249" text-anchor="middle">${E(p.date.slice(5))}</text>`).join('');
    const impact=variant?.impact;
    const marked=impact && rows.some(day=>day.date===impact.date);
    const at=marked?x(impact.date):0;
    const tag=marked?`<g data-fc-split-marker pointer-events="none">
      <line x1="${at}" x2="${at}" y1="${top}" y2="${top+plotHeight}" stroke="#ba592f" stroke-width="2" stroke-dasharray="5 5"/>
      <circle cx="${at}" cy="${top}" r="5" fill="#ba592f" stroke="white" stroke-width="2"/>
      <title>${E(impact.date+' · '+impact.label+' · '+variant.title)}</title></g>`:'';
    const week=impact?D().variantShare(r,impact.variantId):null;
    const shareLabel=week?L('近 7 天占比 ','7-day share ')+number(week.share,1)+'%':'';
    const note=impact?`<div class="fc-impact-note" role="status">${icon('branch')}
      <span><strong>${E(impact.label)}</strong> · ${E(variant.title)} · ${E(impact.date)} ${marked?L('发现','detected'):L('（所选日期范围外）','(outside date range)')}${shareLabel?' · '+shareLabel:''}</span>
      <button type="button" data-fc-clear-impact>${L('退出对比','Clear comparison')}</button></div>`:'';
    return `${variant?.controls||''}${note}<div class="fc-trend-plot"><svg viewBox="0 0 800 260" role="img" aria-label="${E(L(name+'趋势',name+' trend'))} · ${E(rows[0].date)} — ${E(rows.at(-1).date)}">${band}${grid}${axis}${labels}${tag}${total}${detail}</svg><output class="fc-chart-tooltip" aria-live="polite"></output>${band?`<p class="fc-public-activity-legend">${L('浅橙色为观察周','The shaded area marks the review week')}</p>`:''}</div>`;
  }
  function riskKind(row) {
    if(row.type==='variation'||['variation-split','variation-moved'].includes(row.eventType))return 'variation';
    if(row.type==='keywords'||row.eventType==='keyword-change')return 'keywords';
    if(row.type==='delisted'||['delisted','delisting','delisting-warning','listing-warning'].includes(row.eventType))return 'delisted';
    return 'store';
  }
  function risks() {
    const rows = riskRows(), status = D()?.status() || C()?.status?.() || {};
    const connected = example() || source()==='original' || status.connector?.notificationsConnected === true || status.connector?.riskFeedConnected === true;
    const categories = [
      ['store','store',L('店铺通知','Store notices')],
      ['delisted','box',L('商品下架','Listing removals')],
      ['keywords','key',L('关键词变动','Keyword changes')]
    ];
    if(isAmazon()||rows.some(r=>riskKind(r)==='variation')) categories.push(['variation','branch',L('子链接拆分','Variation splits')]);
    const items=categories.map(([key,glyph,label])=>{
      const n=rows.filter(r=>riskKind(r)===key).length;
      const content=`${icon(glyph)}<span>${label}</span><b>${n||(connected?'0':'—')}</b>`;
      return n?`<button type="button" data-fc-risk-kind="${key}">${content}${icon('more')}</button>`:`<div>${content}</div>`;
    }).join('');
    const total=rows.length;
    const action=source()==='live'?button('risks',L('处理风险','Review risks'),'data-mode="live"'):
      `<button class="fc-button" data-fc-risks>${L('查看记录','View records')}</button>`;
    const check=isAmazon()?`<button type="button" data-fc-inspect class="fc-button">${icon('link')}${L('链接检查','Check link')}</button>`:'';
    const caption=connected?L('暂无通知','No notices'):L('等待数据连接','Waiting for a connection');
    return `<section class="fc-card fc-risk-card"><div class="fc-card-heading"><h2>${L('风险监控','Risk monitoring')}</h2>${source()==='original'?`<span class="fc-source-small">${L('演示记录','Demo records')}</span>`:''}${total?`<span class="fc-count fc-count-alert">${total}</span>`:''}</div>
      <div class="fc-risk-chart"><div class="fc-risk-ring ${total?'has-risk':''}" role="img" aria-label="${E(total?riskCount(total):caption)}"><strong>${total||(connected?'0':'—')}</strong><span>${total?L('待处理','Pending'):L('风险','Risks')}</span></div>
      <div class="fc-risk-categories">${items}</div></div>
      <div class="fc-risk-tools">${total?action:`<span>${caption}</span>`}${check}</div></section>`;
  }
  function transactionCard(r){
    const s=r?.summary||{},gross=Number(s.revenue)||0,cancel=Number(s.cancelledValue)||0,pct=gross+cancel>0?gross/(gross+cancel)*100:0;
    return `<section class="fc-card fc-risk-card fc-transaction-card"><div class="fc-card-heading"><h2>${L('交易构成','Transaction breakdown')}</h2><span class="fc-updated">${L('英镑（GBP）','British pounds (GBP)')}</span></div><div class="fc-transaction-visual"><div class="fc-transaction-ring" style="background:conic-gradient(#b5d86e 0 ${pct}%,#e9ceaa ${pct}% 100%)" role="img" aria-label="${L('销售额','Sales revenue')} ${number(gross,2)} · ${L('冲销金额','Cancellation value')} ${number(cancel,2)}"><div>${icon('chart')}</div></div><div><span>${L('净开票额','Net invoiced revenue')}</span><strong>${number(s.netRevenue,2)}</strong></div></div><div class="fc-transaction-values"><div><i></i><span>${L('销售额','Sales revenue')}</span><b>${number(s.revenue,2)}</b></div><div><i></i><span>${L('冲销金额','Cancellation value')}</span><b>${number(s.cancelledValue,2)}</b></div><div><span>${L('冲销件数','Cancelled units')}</span><b>${number(s.cancelledUnits)}</b></div></div></section>`;
  }
  function modelInput(r) {
    const days=(r?.daily || []).slice(-90);
    if(days.length<14 || days.at(-1).date!==currentState().end)return null;
    const complete=days.every(({date,units},i)=>Number.isSafeInteger(units)&&units>=0&&
      (!i||Date.parse(date)-Date.parse(days[i-1].date)===86400000));
    return complete?days.map(row=>row.units):null;
  }
  function modelButton(r) {
    if(!modelInput(r))return `<p>${L('近邻检测需要至少 14 天连续的每日销量。','The nearest-neighbor check needs at least 14 consecutive days of daily sales.')}</p>`;
    return `<button type="button" class="fc-button" data-fc-model>${L('检测最后一天的销量异常','Check the latest day for unusual sales')}</button><p role="status" data-fc-result>${L('仅向同源服务发送最多 90 天的每日销量。','Sends up to 90 days of daily sales to the same-origin service.')}</p>`;
  }
  async function runModel(button) {
    const output=button.parentElement.querySelector('[data-fc-result]');
    const units=modelInput(report());
    if(!units)return;
    button.disabled=true;
    try {
      const response=await fetch('/api/monitor/diagnose',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({units}),signal:AbortSignal.timeout(10000)
      });
      if(!response.ok)throw Error('diagnosis unavailable');
      const {data}=await response.json();
      output.textContent=L('近邻检测 · 与此前 '+data.historyDays+' 天比较，最后一天销量'+
        (data.unusual?'偏离历史分布':'未见显著偏离')+'。近邻距离 '+number(data.score,2)+'，阈值 '+number(data.threshold,2)+'。',
        `Nearest-neighbor check · The latest day's sales ${data.unusual?'were unusual':'were within the expected range'} compared with the preceding ${data.historyDays} days. Distance ${number(data.score,2)}, threshold ${number(data.threshold,2)}.`);
    }catch{
      output.textContent=L('近邻服务暂不可用，仍可查看本地变化分析。','The nearest-neighbor service is unavailable. Local trend analysis is still available.');
    }finally{button.disabled=false;}
  }
  function diagnosis(r) {
    const d = source()==='live'?((!listing()&&C()?.getDiagnosis?.()) || productRows('diagnoses').at(-1)):D()?.analyze();
    const eligible = d && (source()!=='live'||real(d)) && (!d.productId || d.productId===pid());
    const title = eligible && d.conclusion ? d.conclusion : L('暂无诊断结果','No diagnostic results');
    const list = eligible ? (d.recommendations || []).slice(0,3) : [];
    const control=source()==='live'?button('diagnose',L('分析','Analyze'),r?'':`disabled title="${L('有监控数据后可分析','Analysis requires monitoring data')}"`):`<button class="fc-button" data-fc-analysis>${L('查看分析','View analysis')}</button>`;
    return `<section class="fc-card fc-diagnosis"><div class="fc-card-heading"><h2>${icon('diagnosis')}${source()==='live'?L('智能诊断','Smart diagnostics'):L('变化分析','Trend analysis')}</h2>${control}</div>${eligible?`<div class="fc-diagnosis-result"><strong>${E(title)}</strong>${list.length?`<div class="fc-actions-grid">${list.map((item,i)=>`<div>${icon('check')}<span>${E(item.action && item.action!=='open-existing-workbench' ? item.action : item.text || L('查看诊断','View diagnostics'))}</span></div>`).join('')}</div>`:''}</div>`:`<div class="fc-diagnosis-empty">${[L('销量变化','Sales changes'),L('竞品动态','Competitor updates'),L('商品状态','Product status'),L('市场趋势','Market trends')].map(label=>`<span>${icon('chart')}${label}<i></i></span>`).join('')}</div>`}</section>`;
  }
  function scopeSelectors(r) {
    if(source()!=='live')return '';
    const view=C()?.view() || {};
    return [['availableScopes','data-mon-scope','reportScope',L('流量来源','Traffic source')],['availableSalesScopes','data-mon-sales-scope','salesScope',L('销售来源','Sales source')]].map(([key,attribute,current,title]) => (r?.[key]||[]).filter(s=>s.id).length>1 ? `<label class="fc-scope-control">${title}<select ${attribute}><option value="">${L('选择来源','Select a source')}</option>${r[key].filter(s=>s.id).map(s=>`<option value="${E(s.id)}" ${view[current]===s.id?'selected':''}>${E([s.source,s.platform,s.currency].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>`:'').join('');
  }
  function diagnosisDetail(r, d) {
    const anomalies=(d?.anomalies||r?.anomalies || []).filter(a=>source()!=='live'||a.demo!==true), causes=d?.report?.ranked_causes || [], checks=d?.checks || [];
    const labels={units:L('销量','Units sold'),orders:L('订单','Orders'),revenue:L('销售额','Sales revenue'),visits:L('访问量','Visits'),impressions:L('曝光','Impressions'),spend:L('广告花费','Ad spend'),ad_spend:L('广告花费','Ad spend')};
    const metrics=anomalies.slice(0,4).map(a=>{const max=Math.max(Number(a.current)||0,Number(a.baseline)||0,1);return `<article class="fc-diagnostic-metric"><div>${E(labels[a.metric]||a.metric)}<b>${value(a.dropPercent)?number(a.dropPercent,1)+'%':'—'}</b></div><strong>${number(a.current,2)}</strong><div class="fc-compare-bar"><span>${L('当前','Current')}</span><i style="width:${value(a.current)?Math.max(0,Number(a.current)/max)*72:0}%"></i><b>${number(a.current,2)}</b></div><div class="fc-compare-bar fc-baseline"><span>${L('基准','Baseline')}</span><i style="width:${value(a.baseline)?Math.max(0,Number(a.baseline)/max)*72:0}%"></i><b>${number(a.baseline,2)}</b></div></article>`;}).join('');
    const checkNames=[L('竞品活动','Competitor activity'),L('推广变化','Campaign changes'),L('商品链接','Listing link'),L('关键词','Keywords'),L('平台通知','Platform notices'),L('市场趋势','Market trends')];
    return `<div class="fc-diagnostic-body">${d?.conclusion?`<p class="fc-diagnostic-conclusion">${E(d.conclusion)}</p>`:''}${metrics?`<div class="fc-diagnostic-metrics">${metrics}</div>`:empty(L('暂无可分析的数据','No data to analyze'))}${checks.length?`<div class="fc-check-grid">${checkNames.map((name,i)=>{const status=checks[i]?.status, observed=['observed','confirmed','ok','normal'].includes(status);return `<div class="${observed?'has-evidence':''}" title="${E(checks[i]?.text||L('暂无数据','No data'))}">${icon(observed?'check':'chart')}<span>${name}</span><b>${observed?L('已检查','Checked'):'—'}</b></div>`;}).join('')}</div>`:''}${causes.length?`<h3>${L('可能原因','Possible causes')}</h3><div class="fc-cause-bars">${causes.slice(0,4).map(c=>`<div><span>${E(c.label)}</span><i><b style="width:${Math.max(0,Math.min(100,Number(c.score)||0))}%"></b></i><strong title="${L('证据评分','Evidence score')}">${number(c.score)} / 100</strong></div>`).join('')}</div>`:''}${d?.recommendations?.length?`<h3>${L('调整建议','Recommendations')}</h3><div class="fc-actions-grid">${d.recommendations.slice(0,3).map(x=>`<div>${icon('check')}<span>${E(x.text||x.action)}</span></div>`).join('')}</div>`:''}</div>`;
  }
  function peerContext(){
    const app=I(), market=app.db?.()?.context?.market || 'US';
    const workspace=app.current?.(), sourceId=source(), isPublic=sourceId==='public';
    let subjects, subject;
    if(isPublic){
      const work=app.catalog() || [], old=window.FlowOriginalData?.products() || [];
      subjects=[...work,...old.filter(p=>!work.some(other=>other.id===p.id))];
      if(ui.peerAnchor!==workspace?.id){ui.publicPeerId='';ui.peerAnchor=workspace?.id;}
      subject=subjects.find(p=>p.id===(ui.publicPeerId || workspace?.id));
    }else{
      subject=(D()?.catalog() || app.catalog()).find(p=>p.id===pid());
    }
    const sites=D()?.listedPlatforms?.()||[];
    const platform=isPublic?'all':sites.length===1?sites[0]:currentState().platform||'all';
    const verified=sourceId==='live'||example() ? productRows('competitors') : [];
    const scopeKey=JSON.stringify([listingScope(),sourceId,subject?.id,market,platform]);
    return {subject, subjects, market, platform, verified, example:example(), scopeKey, usReference:ui.peerReference===scopeKey, metric:ui.peerMetric};
  }
  function activityName(row) {
    const name = recordText(row,'competitor') || L('竞品活动','Competitor activity');
    const number = /^(?:Demo competitor|竞品)\s*(\d+)$/i.exec(name)?.[1];
    return (source()==='original'||example()) && number ? L('竞品 '+number,'Competitor '+number) : name;
  }
  function platformCoverage(r,sites) {
    if(listing()?.platform?.()!=='all'||sites.length<2)return '';
    const parts=r?.metadata?.platforms||[];
    const counts=sites.map(p=>{
      const part=parts.find(row=>row.platform===p);
      const days=part?.days;
      const label=!value(part?.units)?L('暂无销量记录','No sales records'):
        L(number(part.units)+' 件',''+number(part.units)+' units')+(days<r.daily.length?L('（记录 '+days+' 天）',' ('+days+' days recorded)'):'');
      return platformName(p)+' '+label;
    });
    const missing=!parts.length||parts.some(p=>p.days<r.daily.length);
    if(missing)counts.push(L('只合计已记录的销量，缺失日期不补零。','Only reported sales are counted. Missing dates are not treated as zero.'));
    return `<p class="fc-platform-coverage">${E(counts.join(' · '))}</p>`;
  }
  function html() {
    if(!I() || !M())return '<section class="monitor-v3 fc-monitor"></section>';
    D()?.syncWorkspaceProduct?.();
    const scoped=listing(), platform=scoped?.platform?.();
    const sites=D()?.listedPlatforms?.()||[];
    const caption=platform==='all'?sites.length===1?L('仅上架于 ','Listed only on ')+platformName(sites[0]):L('全部平台','All platforms'):scoped?.platformName?.()||platformName(platform==='amazon'?'Amazon':platform==='tiktok'?'TikTok':'');
    const store=[scoped?.currentStore(),caption].filter(Boolean).join(' · ');
    if(scoped && (!D()||!pid())){
      const action=`<button type="button" class="fc-button fc-primary" data-fc-list-product>${L('去上架商品','List a product')}</button>`;
      const pending=!D()&&scoped.listedProducts().length;
      return `<section class="monitor-v3 fc-monitor" data-no-i18n><header class="fc-page-heading"><div><span class="fc-eyebrow">${E(store)}</span><h1>${L('监控概览','Monitoring overview')}</h1></div></header>
        <div class="fc-card fc-unlisted" role="status">${pending?empty(L('正在加载监控数据…','Loading monitoring data…')):empty(L('当前店铺暂无已上架商品','No products are listed in this store'),action)}</div></section>`;
    }
    const comparison=peerContext();
    const r=report(), state=currentState(), available=D()?.catalog()||I().catalog().filter(p=>!p.demo), meta=D()?.meta()||{};
    const platforms=platform?[]:[...new Set([...productRows('metrics'),...productRows('sales'),...(window.FlowMonitorPeers?.snapshot(comparison.subject,{...comparison,platform:'all'}).peers || [])].map(x=>x.platform).filter(Boolean))];
    const current=available.find(p=>p.id===pid()), status=D()?.status()||C()?.status?.()||{}, hasData=!!r?.daily?.length, isPublic=source()==='public';
    const sample=r?.metadata?.retailSample;
    const retailCharts=isPublic||Boolean(sample);
    if(retailCharts&&ui.metric==='visits')ui.metric='units';
    if(!retailCharts&&ui.metric==='cancelledValue')ui.metric='units';
    const activityWindow=sample&&!example()?D().meta('original').period:state;
    const counters=new Map();
    const activities=productRows('activities')
      .sort((a,b)=>String(a.start||a.checkedAt||'').localeCompare(String(b.start||b.checkedAt||''))||String(a.id).localeCompare(String(b.id)))
      .map(a=>{
        const key=JSON.stringify([a.competitorId,a.platform,a.market]);
        const sequence=(counters.get(key)||0)+1;
        counters.set(key,sequence);
        return {...a,sequence,competitor:activityName(a)};
      }).filter(a=>{
        const start=(a.start||a.checkedAt||'').slice(0,10),end=(a.end||start).slice(0,10);
        return a.observation!=='not-observed'&&a.observation!=='unknown'&&(state.platform==='all'||a.platform===state.platform)
          &&(!start||start<=activityWindow.end)&&(!end||end>=activityWindow.start);
      });
    const waitingForSources = window.FCStaticDemo && !D();
    const sourceOptions = waitingForSources ? `<option>${L('监控数据尚未就绪','Monitoring data is loading')}</option>` :
      [['original',L('原页面数据','Original page data')],['public',L('公开零售数据','Public retail data')],['live',L('我的店铺','My store')]]
        .map(([id,name])=>`<option value="${id}" ${source()===id?'selected':''}>${name}</option>`).join('');
    const sourcePicker = scoped ? `<span class="fc-listed-store">${icon('store')}${E(store)}</span>${current?.demo?`<button type="button" class="fc-button" data-fc-example aria-pressed="${example()}">${example()?L('返回店铺数据','Back to store data'):L('查看销量示例','View sales example')}</button>`:''}` : `<label class="fc-source-picker"><span class="fc-sr-only">${L('数据来源','Data source')}</span><select data-fc-source aria-label="${L('数据来源','Data source')}"${waitingForSources ? ' disabled' : ''}>${sourceOptions}</select></label>`;
    const productPicker=`<label><span class="${isPublic?'fc-source-small':'fc-sr-only'}">${isPublic?L('历史交易商品','Historical retail product'):L('商品','Product')}</span><select data-analytics="product" aria-label="${isPublic?L('历史交易商品','Historical retail product'):L('监控商品','Monitored product')}">${!current?`<option value="">${L('选择商品','Choose a product')}</option>`:''}${available.map(p=>`<option value="${E(p.id)}" ${p.originalName && locale()!=='en' ? 'title="'+E(p.originalName)+'"' : ''} ${p.id===pid()?'selected':''}>${E(isPublic?(p.id==='all'?L('全部商品','All products'):L(p.name,p.originalName || p.name)):productName(p))}</option>`).join('')}</select></label>`;
    const platformLabel=sample?L('竞品平台','Competitor platform'):L('平台','Platform');
    const platformPicker=platform||isPublic||!platforms.length?'':`<label><span class="fc-sr-only">${platformLabel}</span><select data-analytics="platform" aria-label="${platformLabel}"><option value="all" ${state.platform==='all'?'selected':''}>${sample?L('全部竞品平台','All competitor platforms'):L('全部平台','All platforms')}</option>${platforms.map(p=>`<option value="${E(p)}" ${p===state.platform?'selected':''}>${E(p)}</option>`).join('')}</select></label>`;
    const activity = isPublic ? retailReviewPeriod : null;
    const currencies=r?.availableCurrencies||r?.currencies||[];
    const currencyPicker=currencies.length>1?`<label><span class="fc-sr-only">${L('币种','Currency')}</span><select data-analytics="currency" aria-label="${L('币种','Currency')}"><option value="auto" ${state.currency==='auto'?'selected':''}>${L('选择币种','Choose a currency')}</option>${currencies.map(c=>`<option value="${E(c)}" ${state.currency===c?'selected':''}>${E(c)}</option>`).join('')}</select></label>`:'';
    const period=meta.period||{};
    const periodChoices=[7,30,90].filter(days=>!period.start||days<=Math.round((Date.parse(period.end)-Date.parse(period.start))/86400000)+1);
    const dates=`<div class="fc-date-controls"><div class="fc-segmented" role="group" aria-label="${L('日期范围','Date range')}">${periodChoices.map(days=>`<button data-analytics-period="${days}" aria-pressed="${state.period===days}">${L(days+' 天',days+' days')}</button>`).join('')}</div><div class="fc-date-range"><input type="date" aria-label="${L('开始日期','Start date')}" data-analytics="start" value="${E(state.start)}" ${period.start?`min="${E(period.start)}"`:''} max="${E(state.end)}"><span>${L('至','to')}</span><input type="date" aria-label="${L('结束日期','End date')}" data-analytics="end" value="${E(state.end)}" min="${E(state.start)}" ${period.end?`max="${E(period.end)}"`:''}></div></div>`;
    const metrics=[['units',L('销量','Units sold')],['revenue',L('销售额','Sales revenue')],retailCharts?['cancelledValue',L('冲销','Cancellations')]:['visits',L('访问量','Visits')]];
    const exportButton=r?`<button class="fc-button fc-icon-button" data-fc-export aria-label="${L('导出当前数据','Export current data')}" title="${L('导出当前数据','Export current data')}">${icon('download')}</button>`:'';
    const variant=variation(r);
    const peerPanel=window.FlowMonitorPeers?.render({...comparison,activities}) || '';
    const archiveOnly=source()==='original'&&!r;
    const attribution=retailCharts?'<a href="https://archive.ics.uci.edu/dataset/352/online%2Bretail" target="_blank" rel="noopener noreferrer">UCI Online Retail</a><span>· Daqing Chen · 2010–2011</span><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>':example()?'':source()==='original'?`<span>${L('原文件监控快照','Original monitoring snapshot')}</span>`:`<span>${L('店铺与本地业务记录','Store and local records')}</span>`;
    return `<section class="monitor-v3 fc-monitor" data-no-i18n aria-label="${L('经营监控','Business monitoring')}" data-fc-active-source="${E(source())}"><header class="fc-page-heading"><div><span class="fc-eyebrow">${L('经营数据','Business data')}</span><h1>${L('监控概览','Monitoring overview')}</h1></div>${toolbar()}</header><div class="fc-filters"><div class="fc-context-filters">${sourcePicker}${productPicker}${platformPicker}${currencyPicker}${scopeSelectors(r)}</div>${archiveOnly?'':dates}</div>${platformCoverage(r,sites)}${status.error&&hasData?`<div class="fc-retry-bar" role="status">${L('刷新失败，保留上次数据','Refresh failed. Showing the last available data.')}<button data-mon="sync">${L('重试','Retry')}</button></div>`:''}${archiveOnly?'':`${activity ? activityComparison(r, activity) : ''}${kpis(r,retailCharts)}<div class="fc-overview-grid${sample?' fc-retail-with-risk':''}"><section class="fc-card fc-trend-card"><div class="fc-card-heading"><h2>${L('销售趋势','Sales trend')}</h2>${trendHeading(metrics)}</div>${trend(r, activity,variant)}</section>${isPublic?transactionCard(r):risks()}${sample?transactionCard(r):''}</div>`}${peerPanel}${archiveOnly?`<p class="fc-source-small">${L('所选商品暂无自有销量快照。','No sales snapshot is available for this product.')}</p>`:diagnosis(r)}<footer class="fc-source-caption">${attribution}${exportButton}<button data-fc-source-info>${L('数据来源','Data source')}</button></footer></section>`;
  }
  function refresh(){if(I()?.route==='monitor')window.OperationsUI?.mount();}
  let returnFocus=null;
  function dataModal(title,body,from){
    let dialog=document.querySelector('#fc-data-dialog');
    if(!dialog){dialog=document.createElement('dialog');dialog.id='fc-data-dialog';dialog.className='fc-data-dialog';dialog.setAttribute('data-no-i18n','');dialog.addEventListener('close',()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});document.body.append(dialog);}
    returnFocus=from||document.activeElement;
    dialog.innerHTML=`<header><h2 id="fc-data-dialog-title">${E(title)}</h2><button data-fc-close-dialog aria-label="${L('关闭','Close')}">×</button></header><div class="fc-data-dialog-body">${body}</div>`;
    dialog.setAttribute('aria-labelledby','fc-data-dialog-title');
    if(!dialog.open)dialog.showModal();dialog.querySelector('button')?.focus();
    return dialog;
  }
  function sourceInfo(from){
    const m=D()?.meta()||{},r=report(),sample=r?.metadata?.retailSample;
    const isRetail=source()==='public'||Boolean(sample);
    if(example()&&!isRetail){
      dataModal(L('数据来源','Data source'),`<p>${L('所选规格按日汇总。示例销量和活动仅用于对照，不写入店铺记录。竞品历史指标的采样日期及来源见同类竞品。','Variant units are grouped by day. Sample sales and activities are separate from store records. See Comparable products for historical sources and dates.')}</p>`,from);
      return;
    }
    const rows=isRetail?[[L('来源','Source'),'UCI Online Retail · Daqing Chen'],[L('原始记录','Source records'),number(m.sourceRows)+L(' 条',' records')],[L('可用日期','Available dates'),`${m.period.start} — ${m.period.end}`],[L('计算口径','Calculation method'),L('商品销量与销售额取正向交易；取消记录单列为冲销。全店订单按原发票去重。','Units sold and sales revenue use positive transactions. Cancellations are reported separately. Store-wide order counts are deduplicated by original invoice.')],[L('数据范围','Coverage'),L('公开交易不含访问量、颜色尺码、库存、店铺活动与平台警告。','Public transactions exclude traffic, variants, stock, store activity, and platform warnings.')]]:source()==='original'?[[L('来源','Source'),L('最初页面的商品目录与此前页面保存的监控快照','Product catalog and saved monitoring snapshots from the original page')],[L('记录性质','Record type'),L('随原文件提供的模拟经营记录','Simulated business records from the original file')],[L('日期','Dates'),`${m.period?.start||'—'} — ${m.period?.end||'—'}`],[L('数据范围','Coverage'),L('销量、订单、颜色尺码、库存、流量、竞品活动及风险记录','Units sold, orders, variants, stock, traffic, competitor activity, and risk records')]]:[[L('来源','Source'),L('已连接接口与原页面保存的业务记录','Connected interfaces and business records saved on the original page')],[L('连接','Connection'),C()?.status()?.connector?.status==='connected'?L('已连接','Connected'):L('查看监控设置','See monitoring settings')],[L('数据口径','Data method'),L('按平台、商品和日期读取；不同币种不合并。','Data is scoped by platform, product, and dates. Currencies are reported separately.')]];
    if(sample)rows.splice(1,0,[L('UCI 商品','UCI product'),`${sample.sku} · ${sample.name}`],
      [L('交易图表','Transaction charts'),L('采用独立抽取的 UCI 商品交易，按原日期和英镑汇总。','Charts use independently sampled UCI product transactions, aggregated by their original dates in GBP.')],
      [L('商品明细','Product details'),L('规格销量按日汇总，风险和竞品活动独立于历史交易。','Variant sales are grouped by day. Risks and competitor activity are separate from historical transactions.') ]);
    dataModal(L('数据来源','Data source'),`<dl class="fc-source-facts">${rows.map(([name,text])=>`<div><dt>${E(name)}</dt><dd>${E(text)}</dd></div>`).join('')}</dl>${isRetail?`<p class="fc-source-license"><a href="https://doi.org/10.24432/C5BW33" target="_blank" rel="noopener noreferrer">${L('数据原文与引用','Dataset and citation')}</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p><p class="fc-source-small">${L('已按商品、日期汇总并过滤邮费及调整项；金额为 GBP，冲销金额不代表已结算退款。未导出客户标识。','Aggregates are by product and date and exclude postage and adjustments. Amounts are in GBP. Cancellation amounts are not settled refunds. Customer IDs are excluded from exports.')}</p>`:''}`,from);
  }
  // 只接受有当前商品和平台身份的规格。销量图用已有的颜色和尺码筛选器。
  function showImpact(event) {
    const variant=productRows('variants').find(v=>v.id===event.variantId && (!v.platform||v.platform===event.platform));
    if(!variant || !(variant.color||variant.size) || event.productId!==pid())return;
    const prior=ui.impact?.prior||{...ui.variant};
    const priorMetric=ui.impact?.priorMetric||ui.metric;
    const site=event.platform==='Amazon'?'amazon':event.platform==='TikTok'?'tiktok':null;
    if(site && listing()?.platform()==='all' && D().listedPlatforms().length>1 && !listing().switchPlatform(site))return;
    ui.variantScope=variantScope();
    ui.variant={color:variant.color||'',size:variant.size||''};
    ui.metric='units';
    const date=String(event.noticeAt||event.discoveredAt||'').slice(0,10);
    ui.impact={...ui.variant,id:event.id,variantId:event.variantId,date,prior,priorMetric,moved:event.eventType==='variation-moved'};
    refresh();
    const chart=document.querySelector('.fc-trend-card');
    if(chart) {
      chart.tabIndex=-1;
      chart.focus({preventScroll:true});
      const bounds=chart.getBoundingClientRect();
      if(bounds.top<60 || bounds.bottom>innerHeight) chart.scrollIntoView({block:'center',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    }
  }
  async function showListingDialog(from,check=false,kind='') {
    const product=D()?.catalog().find(p=>p.id===pid());
    if(!product)return;
    const scope=variantScope(),site=listingScope();
    const title=check?L('亚马逊链接检查','Amazon listing check'):L('风险记录','Risk records');
    const dialog=dataModal(title,`<div class="fc-listing-view" role="region" aria-label="${title}">${L('正在加载…','Loading…')}</div>`,from);
    const root=dialog.querySelector('.fc-listing-view');
    const active=()=>dialog.open && root.isConnected && scope===variantScope() && site===listingScope() && I().route==='monitor';
    try {
      const module=await import('./studio/amazon-inspection/panels.js');
      if(!active())return;
      const original=window.FCproducts?.find(item=>item.id===product.flowId || 'flow:'+item.id===product.id);
      const facts=original?.facts||{};
      const asin=original?.markets?.includes('US') && /^[A-Z0-9]{10}$/.test(original.original)?original.original:'';
      const ctx={locale:locale(),name:productName(product),productId:product.id,store:listing()?.storeKey?.()||product.storeId||product.store,
        storeName:listing()?.currentStore()||product.store,sku:original?.sku||product.sku,asin,thumb:original?.image,
        reference:[original?.name,facts.en,facts.spec,facts.material].filter(Boolean).join(' · '),
        canCheck:isAmazon(),active,rows:riskRows().map(r=>({...r,kind:riskKind(r)})),variants:productRows('variants'),
        hasSales:v=>D().variantTrend(report(),v).daily.some(day=>value(day.units)),
        share:id=>D().variantShare(report(),id),charts:window.FlowMonitorCharts,
        impact:event=>{if(active()){dialog.close();showImpact(event);}},
        inspect:group=>showListingDialog(from,true,group),
        back:check&&kind?()=>showListingDialog(from,false,kind):null};
      if(check)module.renderCheck(root,ctx);
      else module.renderRecords(root,ctx,kind);
    } catch(err) {
      if(active())root.textContent=L('记录加载失败，请关闭后重试。','Unable to load records. Close and retry.');
      console.error(err);
    }
  }
  function showActivity(id,from){
    const channel=from?.dataset?.fcPeerPlatform;
    const row=productRows('activities').find(a=>a.id===id&&(!channel||a.platform===channel));if(!row)return;
    const name=activityName(row);
    const types=window.FlowMonitorCharts.activityTypes();
    const type=Object.hasOwn(types,row.type)?types[row.type]:row.type||L('活动','Activity');
    const r=report(), selected=variation(r);
    const start=(row.start||row.checkedAt||'').slice(0,10),end=(row.end||start).slice(0,10);
    const days=(r?.daily||[]).filter(d=>d.date>=start&&d.date<=end);
    const sum=values=>values.every(value)?number(values.reduce((a,b)=>a+Number(b),0)):'—';
    const overlap=days.length && days.every(d=>value(d.units))?`<div class="fc-activity-prices">
      <div><span>${L('当前筛选的同期总销量','Units in current scope during the overlap')}</span><strong>${sum(days.map(d=>d.units))}</strong></div>
      ${selected?.title?`<div><span>${E(selected.title)}</span><strong>${sum(days.map(d=>selected.values.get(d.date)))}</strong></div>`:''}</div>`:'';
    const description=recordText(row,'content')||row.promotionChange;
    dataModal(name+' · '+type,`<div class="fc-activity-detail-meta"><span>${E(platformName(row.platform)||'')}</span><span>${E(start)}${end!==start?' — '+E(end):''}</span></div>${description?`<p class="fc-activity-content">${E(description)}</p>`:''}${overlap}${value(row.price)?`<div class="fc-activity-prices"><div><span>${L('原价','Original price')}</span><strong>${number(row.originalPrice,2)}</strong></div><div><span>${L('活动价','Promotional price')} · ${E(row.currency||'')}</span><strong>${number(row.price,2)}</strong></div></div>`:''}<p class="fc-source-small">${row.sourceType==='generated-demo'?L('演示活动记录','Demo activity record'):L('已记录的竞品活动','Recorded competitor activity')}</p>`,from);
  }
  function exportCurrent(){
    const r=report();if(!r)return;
    const peers=peerContext();
    const content={source:D()?.meta(),view:D()?.options(),report:r,competitorComparison:window.FlowMonitorPeers?.snapshot(peers.subject,peers),...(source()==='public'?{}:{activities:productRows('activities')})};
    const url=URL.createObjectURL(new Blob([JSON.stringify(content,null,2)],{type:'application/json'}));
    const a=document.createElement('a');a.href=url;a.download=`FlowCommerce_${source()}_${currentState().start}_${currentState().end}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  async function changeView(change){
    if(D())await D().setView(change);else{Object.assign(M().state,change);await C()?.setView(change);}
    refresh();
  }
  let exampleRequest = 0;
  async function toggleExample(button) {
    const on = !example();
    if (on && window.loadRetailSnapshot && !window.FlowPublicSnapshot) {
      const ticket = ++exampleRequest, product = pid(), scope = listingScope();
      const current = () => ticket === exampleRequest && I()?.route === 'monitor'
        && pid() === product && scope === listingScope();
      button.disabled = true;
      button.textContent = L('正在加载销量示例…','Loading sales example…');
      try {
        await window.loadRetailSnapshot();
      } catch {
        if (current()) {
          refresh();
          I().notify(L('销量示例加载失败，请再次点击「查看销量示例」重试。','Sales example unavailable. Select “View sales example” to retry.'));
          document.querySelector('[data-fc-example]')?.focus({preventScroll:true});
        }
        return;
      }
      // Requests may finish after the user changes product, store, platform or page.
      if (!current()) return;
    }
    D().setExample(on);
    ui.metric='units';ui.peerReference='';refresh();
    document.querySelector('[data-fc-example]')?.focus({preventScroll:true});
  }
  document.addEventListener('click',async e=>{
    if(e.target.closest('.fc-monitor [data-fc-list-product]')){I().show('fc-listing','flow');return;}
    const exampleButton=e.target.closest('[data-fc-example]');
    if(exampleButton)return toggleExample(exampleButton);
    const peerActivity=e.target.closest('[data-fc-peer-activity]');
    if(peerActivity){showActivity(peerActivity.dataset.fcPeerActivity,peerActivity);return;}
    if(e.target.closest('[data-fc-close-dialog]')){document.querySelector('#fc-data-dialog')?.close();return;}
    if(e.target.closest('[data-fc-open-stores]')){document.querySelector('#monitor-detail')?.close();I().show('stores');return;}
    const info=e.target.closest('[data-fc-source-info]');if(info){sourceInfo(info);return;}
    const risk=e.target.closest('[data-fc-risks],[data-fc-risk-kind],[data-fc-inspect]');
    if(risk)return showListingDialog(risk,risk.hasAttribute('data-fc-inspect'),risk.dataset.fcRiskKind);
    if(e.target.closest('[data-fc-clear-impact]')){
      ui.variant=ui.impact?.prior||{};ui.metric=ui.impact?.priorMetric||'units';ui.impact=null;refresh();
      document.querySelector('.fc-trend-card [data-fc-metric][aria-pressed=true]')?.focus({preventScroll:true});
      return;
    }
    const model=e.target.closest('[data-fc-model]');if(model){await runModel(model);return;}
    const analysis=e.target.closest('[data-fc-analysis]');if(analysis){dataModal(L('变化分析','Trend analysis'),modelButton(report())+diagnosisDetail(report(),D()?.analyze()),analysis);return;}
    if(e.target.closest('[data-fc-refresh]')){await D()?.refresh();refresh();return;}
    const reference=e.target.closest('.fc-peer-panel [data-fc-peer-reference]');
    if(reference){
      ui.peerReference=reference.dataset.fcPeerReference==='us'?peerContext().scopeKey:'';
      refresh();document.querySelector('[data-fc-peer-reference]')?.focus({preventScroll:true});return;
    }
    if(e.target.closest('[data-fc-export]')){exportCurrent();return;}
    if(e.target.closest('[data-fc-activity-range]')){
      await changeView({start:retailReviewPeriod.before.start,end:retailReviewPeriod.after.end,period:0});
      document.querySelector('[data-fc-activity-range]')?.focus({preventScroll:true});
      return;
    }
    const period=e.target.closest('.fc-monitor [data-analytics-period]');
    if(period){const state=currentState(),days=Number(period.dataset.analyticsPeriod),start=new Date(Date.parse(state.end+'T00:00:00Z')+(1-days)*86400000).toISOString().slice(0,10);await changeView({period:days,start,end:state.end});return;}
    const target=e.target.closest('[data-fc-metric],[data-fc-peer-metric]');if(!target)return;
    const pairs=[['data-fc-metric','metric'],['data-fc-peer-metric','peerMetric']];
    const [key,field]=pairs.find(([key])=>target.hasAttribute(key)),selected=target.getAttribute(key);ui[field]=selected;
    refresh();document.querySelector(`[${key}="${CSS.escape(selected)}"]`)?.focus({preventScroll:true});
  });
  // Historical activity records are handled before the live adapter's delegated listener.
  document.addEventListener('click',e=>{const target=e.target.closest('.fc-monitor [data-mon="evidence"]');if(target&&source()!=='live'){e.preventDefault();e.stopImmediatePropagation();showActivity(target.dataset.id,target);}},true);
  document.addEventListener('change',async e=>{
    const variant=e.target.closest('.fc-monitor [data-fc-variant]');
    if(variant){
      const key=variant.dataset.fcVariant;
      if(!['color','size'].includes(key))return;
      ui.impact=null;
      ui.variant[key]=variant.value;
      refresh();
      const next=document.querySelector(`[data-fc-variant="${key}"]`);
      (next?.nextElementSibling||next)?.focus({preventScroll:true});return;
    }
    const peerInput=e.target.closest('.fc-monitor [data-fc-peer-subject]');
    if(peerInput && source()==='public'){
      ui.peerReference='';
      const chosen=peerContext().subjects?.find(p=>p.id===peerInput.value); if(!chosen)return;
      if(I().catalog().some(p=>p.id===chosen.id)){
        if(I().select(chosen.id)===false){refresh();return;}
        I().refreshStudioContext?.();
      }
      ui.peerAnchor=I().current()?.id;ui.publicPeerId=chosen.id;
      refresh();document.querySelector('[data-fc-peer-subject]')?.focus({preventScroll:true});return;
    }
    const sourceInput=e.target.closest('.fc-monitor [data-fc-source]');
    if(sourceInput){ui.peerReference='';D()?.chooseSource(sourceInput.value);if(source()==='live')await C()?.requestReport();ui.metric='units';refresh();return;}
    const target=e.target.closest('.fc-monitor [data-analytics]');if(!target)return;
    const key=target.dataset.analytics,state=currentState();
    if(key==='product'||key==='platform')ui.peerReference='';
    if(key==='product'){if(!target.value)return;exampleRequest++;await D()?.selectProduct(target.value);refresh();return;}
    if(['start','end'].includes(key)){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(target.value)||(key==='start'?target.value>state.end:target.value<state.start)){target.value=state[key];return;}
      await changeView({[key]:target.value,period:0});return;
    }
    await changeView({[key]:target.value});
  });
  for(const event of ['pointerover','focusin'])document.addEventListener(event,e=>{const target=e.target.closest?.('[data-fc-point]');if(target){const out=target.closest('.fc-trend-plot')?.querySelector('output');if(out)out.textContent=target.dataset.fcPoint;}});
  document.addEventListener('fc-store-listings-change',()=>{
    exampleRequest++;
    ui.impact=null;ui.peerReference='';ui.metric='units';ui.peerMetric='purchases';
    D()?.syncWorkspaceProduct?.();
    if(I()?.route==='monitor'){
      document.querySelector('#fc-data-dialog')?.close();
      refresh();
    }
  });
  document.addEventListener('ui-language-change',refresh);
  document.addEventListener('integration-route-change',()=>{exampleRequest++;if(I()?.route!=='monitor')document.querySelector('#fc-data-dialog:has(.fc-listing-view)')?.close();document.body.classList.toggle('fc-monitor-route',I()?.route==='monitor');if(I()?.route==='monitor')refresh();});
  return {modelButton,html,toolbar,riskBadge,refresh,diagnosisDetail,ui};
})();
