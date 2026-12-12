/* Merchant-facing monitoring surface with isolated original, public and merchant sources. */
window.FlowMonitorSurface = (() => {
  'use strict';
  const E = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const ui = { metric: 'units', variantMetric: 'units', activityType: '', peerMetric:'purchases', publicPeerId:'', peerAnchor:null, peerReference:'' };
  const I = () => window.Integration, M = () => window.MonitorV3, C = () => window.MonitorConnect, D = () => window.FlowMonitorData;
  const source = () => D()?.source() || 'live';
  const currentState = () => D()?.state() || M().state;
  const value = n => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));
  const number = (n, decimals = 0) => value(n) ? new Intl.NumberFormat('zh-CN', { maximumFractionDigits: decimals }).format(Number(n)) : '—';
  const real = row => row && row.demo !== true && row.mode !== 'demo' && row.sourceType !== 'demo';
  const records = key => D() ? D().records(key) : (C()?.records(key) || []).filter(real);
  const pid = () => D() ? D().productId() : M()?.state.product || I()?.current()?.id;
  const productRows = key => records(key).filter(row => !row.productId || row.productId === pid());
  const report = () => {if(D())return D().report();const r=C()?.currentReport();return r&&r.metadata?.demo!==true&&r.metadata?.mode!=='demo'?r:null;};
  const icons = {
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
    return count ? `<button class="fc-risk-badge" ${source()==='live'?'data-mon="risks" data-mode="live"':'data-fc-risks'} aria-label="${count} 项风险记录">${icon('risk')}<span>${count}</span></button>` : '';
  }
  function toolbar() {
    const status = D()?.status() || C()?.status?.() || {}, r = report();
    const updated = r?.metadata?.updatedAt;
    const time = updated && Number.isFinite(Date.parse(updated)) ? new Intl.DateTimeFormat('zh-CN', {hour:'2-digit',minute:'2-digit',timeZone:'Asia/Shanghai'}).format(new Date(updated)) : '';
    const isConnected = ['connected','ready','success'].includes(status.connector?.status);
    const stamp=r?.metadata?.retailSample?'UCI 历史交易':source()==='public'?'公开历史交易':source()==='original'?'原文件内置':time?'更新于 '+time:!isConnected?'未连接':'';
    const refresh=source()==='live'?button('sync',icon('refresh',status.busy?'fc-spin':'')+'刷新',status.busy?'disabled aria-busy="true"':''):`<button class="fc-button" data-fc-refresh>${icon('refresh')}刷新</button>`;
    return `<div class="fc-header-actions"><span class="fc-updated">${E(stamp)}</span>${riskBadge()}${refresh}<button class="fc-button fc-source-info" data-fc-source-info title="数据来源" aria-label="数据来源">i</button>${source()==='live'?button('settings',icon('settings'),'class="fc-icon-button" aria-label="监控设置" title="监控设置"'):''}</div>`;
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
      ['units', '销量', summary.units, '件'],
      ['orders', '订单', summary.orders, '单'],
      ['revenue', '销售额', currency ? summary.revenue : null, retailCharts && currency==='GBP' ? '英镑' : currency],
      retailCharts?['cancelledUnits','冲销件数',summary.cancelledUnits,'件']:['visits', '访问量', totals.visits, '次']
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
    const comparison = change===null ? '对比数据不足' :
      '观察周较前 7 天' + (change>=0 ? '增长 ' : '下降 ') + number(Math.abs(change),1) + '%';
    const cards = weeks.map(({start,end},i)=>
      `<div><dt>${['前 7 天','观察周','后 7 天'][i]}<small><time datetime="${start}">${start.slice(5)}</time> 至 <time datetime="${end}">${end.slice(5)}</time></small></dt>
        <dd>${totals[i]===null ? '数据不足' : number(totals[i])+' 件'}</dd></div>`).join('');
    return `<section class="fc-card fc-public-activity" aria-labelledby="fc-activity-review-title">
      <div class="fc-card-heading"><h2 id="fc-activity-review-title">活动复盘</h2>
        <button type="button" class="fc-button" data-fc-activity-range>查看这三周</button></div>
      <dl>${cards}</dl><p><strong>${comparison}</strong></p>
      <p class="fc-source-small">UCI Online Retail · 2011 年开票销量</p>
    </section>`;
  }
  function trend(r, activity) {
    const rows = dailyValues(r), numbers = rows.filter(p => value(p.value));
    const width = 800, height = 260, left = 52, right = 18, top = 16, bottom = 36, plotHeight = height - top - bottom;
    const grid = [0,1,2,3,4].map(i => `<line x1="${left}" x2="${width-right}" y1="${top+plotHeight*i/4}" y2="${top+plotHeight*i/4}" stroke="#edf0ee"/>`).join('');
    if (!numbers.length) return `<div class="fc-trend-empty"><svg viewBox="0 0 800 260" aria-hidden="true">${grid}</svg><div>${empty('暂无销售数据',source()==='live'?button('settings','连接店铺','class="fc-primary"'):'')}</div></div>`;
    const max = Math.max(1, ...numbers.map(p => Number(p.value))) * 1.12;
    const first = Date.parse(rows[0].date), last = Date.parse(rows.at(-1).date), span = Math.max(86400000,last-first);
    const x = date => left+(Date.parse(date)-first)*(width-left-right)/span, y = n => top+plotHeight*(1-Number(n)/max);
    let path='', active=false, prior=null;
    rows.forEach(row => {if(!value(row.value)){active=false;prior=null;return;}if(prior && Date.parse(row.date)-Date.parse(prior)>86400000)active=false;path+=`${active?'L':'M'}${x(row.date).toFixed(2)},${y(row.value).toFixed(2)} `;active=true;prior=row.date;});
    const ticks=[rows[0],rows[Math.floor((rows.length-1)/2)],rows.at(-1)].filter((r,i,a)=>a.findIndex(x=>x.date===r.date)===i);
    const start = activity && rows.find(row=>row.date>=activity.start && row.date<=activity.end);
    const end = start && rows.findLast(row=>row.date>=activity.start && row.date<=activity.end);
    const band = start && end ? `<rect class="fc-public-activity-band" x="${Math.max(left,x(start.date)-5)}" y="${top}"
      width="${Math.min(width-right,x(end.date)+5)-Math.max(left,x(start.date)-5)}" height="${plotHeight}">
      <title>观察周 · ${activity.start} 至 ${activity.end}</title></rect>` : '';
    const name={units:'销量',revenue:'销售额',visits:'访问量',cancelledValue:'冲销金额'}[ui.metric];
    return `<div class="fc-trend-plot"><svg viewBox="0 0 800 260" role="img" aria-label="${name}趋势，${E(rows[0].date)}至${E(rows.at(-1).date)}">${band}${grid}${[0,1,2,3,4].map(i=>`<text x="${left-10}" y="${top+plotHeight*i/4+4}" text-anchor="end">${number(max*(1-i/4))}</text>`).join('')}${ticks.map(p=>`<text x="${x(p.date)}" y="249" text-anchor="middle">${E(p.date.slice(5))}</text>`).join('')}<path d="${path}" fill="none" stroke="#395a3e" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>${numbers.map(row=>`<circle cx="${x(row.date)}" cy="${y(row.value)}" r="4.5" fill="#c4f041" stroke="#395a3e" tabindex="0" data-fc-point="${E(row.date)} · ${name} ${number(row.value,ui.metric==='revenue'?2:0)}" aria-label="${E(row.date)} ${name} ${number(row.value,2)}"><title>${E(row.date)} · ${number(row.value,2)}</title></circle>`).join('')}</svg><output class="fc-chart-tooltip" aria-live="polite"></output>${band?'<p class="fc-public-activity-legend">浅橙色为观察周</p>':''}</div>`;
  }
  function risks() {
    const risks = riskRows(), status = D()?.status() || C()?.status?.() || {};
    const riskConnected = source()==='original' || status.connector?.notificationsConnected === true || status.connector?.riskFeedConnected === true;
    const categories = [
      ['store','店铺通知',r=>['shop','store','platform-notice','account-warning'].includes(r.type)||['store-warning','account-warning','platform-notice'].includes(r.eventType)],
      ['box','商品下架',r=>['delisted','delisting','delisting-warning','listing-warning'].includes(r.eventType)||r.type==='delisted'],
      ['key','关键词变动',r=>r.type==='keywords'||r.eventType==='keyword-change']
    ];
    const total = risks.length;
    const demonstration=source()==='original'?'<span class="fc-source-small">演示记录</span>':'';
    const action=source()==='live'?button('risks','处理风险','data-mode="live" class="fc-risk-action"'):'<button class="fc-button fc-risk-action" data-fc-risks>查看记录</button>';
    return `<section class="fc-card fc-risk-card"><div class="fc-card-heading"><h2>风险监控</h2>${demonstration}${total ? `<span class="fc-count fc-count-alert">${total}</span>`:''}</div><div class="fc-risk-chart"><div class="fc-risk-ring ${total?'has-risk':''}" role="img" aria-label="${total ? total+' 项风险记录' : riskConnected ? '暂无已收到的风险通知' : '风险数据未连接'}"><strong>${total || (riskConnected?'0':'—')}</strong><span>${total?'待处理':'风险'}</span></div><div class="fc-risk-categories">${categories.map(([key,label,predicate])=>{const count=risks.filter(predicate).length;return `<div>${icon(key)}<span>${label}</span><b class="${count?'fc-risk-number':''}">${count|| (riskConnected?'0':'—')}</b></div>`;}).join('')}</div></div>${total ? action : `<div class="fc-card-foot">${riskConnected?'暂无通知':'等待数据连接'}</div>`}</section>`;
  }
  function transactionCard(r){
    const s=r?.summary||{},gross=Number(s.revenue)||0,cancel=Number(s.cancelledValue)||0,pct=gross+cancel>0?gross/(gross+cancel)*100:0;
    return `<section class="fc-card fc-risk-card fc-transaction-card"><div class="fc-card-heading"><h2>交易构成</h2><span class="fc-updated">英镑（GBP）</span></div><div class="fc-transaction-visual"><div class="fc-transaction-ring" style="background:conic-gradient(#b5d86e 0 ${pct}%,#e9ceaa ${pct}% 100%)" role="img" aria-label="销售额 ${number(gross,2)}，冲销金额 ${number(cancel,2)}"><div>${icon('chart')}</div></div><div><span>净开票额</span><strong>${number(s.netRevenue,2)}</strong></div></div><div class="fc-transaction-values"><div><i></i><span>销售额</span><b>${number(s.revenue,2)}</b></div><div><i></i><span>冲销金额</span><b>${number(s.cancelledValue,2)}</b></div><div><span>冲销件数</span><b>${number(s.cancelledUnits)}</b></div></div></section>`;
  }
  function modelInput(r) {
    const days=(r?.daily || []).slice(-90);
    if(days.length<14 || days.at(-1).date!==currentState().end)return null;
    const complete=days.every(({date,units},i)=>Number.isSafeInteger(units)&&units>=0&&
      (!i||Date.parse(date)-Date.parse(days[i-1].date)===86400000));
    return complete?days.map(row=>row.units):null;
  }
  function modelButton(r) {
    if(!modelInput(r))return '<p>近邻检测需要至少 14 天连续的每日销量。</p>';
    return '<button type="button" class="fc-button" data-fc-model>检测最后一天的销量异常</button><p role="status" data-fc-result>仅向同源服务发送最多 90 天的每日销量。</p>';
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
      output.textContent='近邻检测 · 与此前 '+data.historyDays+' 天比较，最后一天销量'+
        (data.unusual?'偏离历史分布':'未见显著偏离')+'。近邻距离 '+number(data.score,2)+'，阈值 '+number(data.threshold,2)+'。';
    }catch{
      output.textContent='近邻服务暂不可用，仍可查看本地变化分析。';
    }finally{button.disabled=false;}
  }
  function diagnosis(r) {
    const d = source()==='live'?(C()?.getDiagnosis?.() || productRows('diagnoses').at(-1)):D()?.analyze();
    const eligible = d && (source()!=='live'||real(d)) && (!d.productId || d.productId===pid());
    const title = eligible && d.conclusion ? d.conclusion : '暂无诊断结果';
    const list = eligible ? (d.recommendations || []).slice(0,3) : [];
    const control=source()==='live'?button('diagnose','分析',r?'':'disabled title="有监控数据后可分析"'):'<button class="fc-button" data-fc-analysis>查看分析</button>';
    return `<section class="fc-card fc-diagnosis"><div class="fc-card-heading"><h2>${icon('diagnosis')}${source()==='live'?'智能诊断':'变化分析'}</h2>${control}</div>${eligible?`<div class="fc-diagnosis-result"><strong>${E(title)}</strong>${list.length?`<div class="fc-actions-grid">${list.map((item,i)=>`<div>${icon('check')}<span>${E(item.action && item.action!=='open-existing-workbench' ? item.action : item.text || '查看诊断')}</span></div>`).join('')}</div>`:''}</div>`:`<div class="fc-diagnosis-empty">${['销量变化','竞品动态','商品状态','市场趋势'].map(label=>`<span>${icon('chart')}${label}<i></i></span>`).join('')}</div>`}</section>`;
  }
  function scopeSelectors(r) {
    if(source()!=='live')return '';
    const view=C()?.view() || {};
    return [['availableScopes','data-mon-scope','reportScope','流量来源'],['availableSalesScopes','data-mon-sales-scope','salesScope','销售来源']].map(([key,attribute,current,title]) => (r?.[key]||[]).filter(s=>s.id).length>1 ? `<label class="fc-scope-control">${title}<select ${attribute}><option value="">选择来源</option>${r[key].filter(s=>s.id).map(s=>`<option value="${E(s.id)}" ${view[current]===s.id?'selected':''}>${E([s.source,s.platform,s.currency].filter(Boolean).join(' · '))}</option>`).join('')}</select></label>`:'').join('');
  }
  function diagnosisDetail(r, d) {
    const anomalies=(d?.anomalies||r?.anomalies || []).filter(a=>source()!=='live'||a.demo!==true), causes=d?.report?.ranked_causes || [], checks=d?.checks || [];
    const labels={units:'销量',orders:'订单',revenue:'销售额',visits:'访问量',impressions:'曝光',spend:'广告花费',ad_spend:'广告花费'};
    const metrics=anomalies.slice(0,4).map(a=>{const max=Math.max(Number(a.current)||0,Number(a.baseline)||0,1);return `<article class="fc-diagnostic-metric"><div>${E(labels[a.metric]||a.metric)}<b>${value(a.dropPercent)?number(a.dropPercent,1)+'%':'—'}</b></div><strong>${number(a.current,2)}</strong><div class="fc-compare-bar"><span>当前</span><i style="width:${value(a.current)?Math.max(0,Number(a.current)/max)*72:0}%"></i><b>${number(a.current,2)}</b></div><div class="fc-compare-bar fc-baseline"><span>基准</span><i style="width:${value(a.baseline)?Math.max(0,Number(a.baseline)/max)*72:0}%"></i><b>${number(a.baseline,2)}</b></div></article>`;}).join('');
    const checkNames=['竞品活动','推广变化','商品链接','关键词','平台通知','市场趋势'];
    return `<div class="fc-diagnostic-body">${d?.conclusion?`<p class="fc-diagnostic-conclusion">${E(d.conclusion)}</p>`:''}${metrics?`<div class="fc-diagnostic-metrics">${metrics}</div>`:empty('暂无可分析的数据')}${checks.length?`<div class="fc-check-grid">${checkNames.map((name,i)=>{const status=checks[i]?.status, observed=['observed','confirmed','ok','normal'].includes(status);return `<div class="${observed?'has-evidence':''}" title="${E(checks[i]?.text||'暂无数据')}">${icon(observed?'check':'chart')}<span>${name}</span><b>${observed?'已检查':'—'}</b></div>`;}).join('')}</div>`:''}${causes.length?`<h3>可能原因</h3><div class="fc-cause-bars">${causes.slice(0,4).map(c=>`<div><span>${E(c.label)}</span><i><b style="width:${Math.max(0,Math.min(100,Number(c.score)||0))}%"></b></i><strong title="证据评分">${number(c.score)} / 100</strong></div>`).join('')}</div>`:''}${d?.recommendations?.length?`<h3>调整建议</h3><div class="fc-actions-grid">${d.recommendations.slice(0,3).map(x=>`<div>${icon('check')}<span>${E(x.text||x.action)}</span></div>`).join('')}</div>`:''}</div>`;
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
    const platform=isPublic?'all':currentState().platform || 'all';
    const verified=sourceId==='live' ? productRows('competitors') : [];
    const scopeKey=JSON.stringify([sourceId,subject?.id,market,platform]);
    return {subject, subjects, market, platform, verified, scopeKey, usReference:ui.peerReference===scopeKey, metric:ui.peerMetric};
  }
  function html() {
    if(!I() || !M())return '<section class="monitor-v3 fc-monitor"></section>';
    D()?.syncWorkspaceProduct?.();
    const comparison=peerContext();
    const r=report(), state=currentState(), available=D()?.catalog()||I().catalog().filter(p=>!p.demo), meta=D()?.meta()||{};
    const platforms=[...new Set([...productRows('metrics'),...productRows('sales'),...(window.FlowMonitorPeers?.snapshot(comparison.subject,{...comparison,platform:'all'}).peers || [])].map(x=>x.platform).filter(Boolean))];
    const current=available.find(p=>p.id===pid()), status=D()?.status()||C()?.status?.()||{}, hasData=!!r?.daily?.length, isPublic=source()==='public';
    const sample=r?.metadata?.retailSample;
    const retailCharts=isPublic||Boolean(sample);
    if(retailCharts&&ui.metric==='visits')ui.metric='units';
    if(!retailCharts&&ui.metric==='cancelledValue')ui.metric='units';
    const activityWindow=sample?D().meta('original').period:state;
    const activities=productRows('activities').filter(a=>(!ui.activityType||a.type===ui.activityType)&&(state.platform==='all'||a.platform===state.platform)&&(!a.start||a.start.slice(0,10)<=activityWindow.end)&&(!a.end||a.end.slice(0,10)>=activityWindow.start)).sort((a,b)=>String(a.start||a.checkedAt||'').localeCompare(String(b.start||b.checkedAt||''))).map(a=>source()==='original'?{...a,competitor:(a.competitor||'').replace(/^Demo competitor\s*/i,'竞品 ')}:a);
    const waitingForSources = window.FCStaticDemo && !D();
    const sourceOptions = waitingForSources ? '<option>监控数据尚未就绪</option>' :
      [['original','原页面数据'],['public','公开零售数据'],['live','我的店铺']]
        .map(([id,name])=>`<option value="${id}" ${source()===id?'selected':''}>${name}</option>`).join('');
    const sourcePicker = `<label class="fc-source-picker"><span class="fc-sr-only">数据来源</span><select data-fc-source aria-label="数据来源"${waitingForSources ? ' disabled' : ''}>${sourceOptions}</select></label>`;
    const productPicker=`<label><span class="${isPublic?'fc-source-small':'fc-sr-only'}">${isPublic?'历史交易商品':'商品'}</span><select data-analytics="product" aria-label="${isPublic?'历史交易商品':'监控商品'}">${!current?'<option value="">选择商品</option>':''}${available.map(p=>`<option value="${E(p.id)}" ${p.originalName ? 'title="'+E(p.originalName)+'"' : ''} ${p.id===pid()?'selected':''}>${E(isPublic?p.name:(window.UII18n?.productName(p.id,p.name)||p.name))}</option>`).join('')}</select></label>`;
    const platformLabel=sample?'竞品平台':'平台';
    const platformPicker=isPublic||!platforms.length?'':`<label><span class="fc-sr-only">${platformLabel}</span><select data-analytics="platform" aria-label="${platformLabel}"><option value="all" ${state.platform==='all'?'selected':''}>${sample?'全部竞品平台':'全部平台'}</option>${platforms.map(p=>`<option value="${E(p)}" ${p===state.platform?'selected':''}>${E(p)}</option>`).join('')}</select></label>`;
    const activity = isPublic ? retailReviewPeriod : null;
    const currencies=r?.availableCurrencies||r?.currencies||[];
    const currencyPicker=currencies.length>1?`<label><span class="fc-sr-only">币种</span><select data-analytics="currency" aria-label="币种"><option value="auto" ${state.currency==='auto'?'selected':''}>选择币种</option>${currencies.map(c=>`<option value="${E(c)}" ${state.currency===c?'selected':''}>${E(c)}</option>`).join('')}</select></label>`:'';
    const period=meta.period||{};
    const periodChoices=[7,30,90].filter(days=>!period.start||days<=Math.round((Date.parse(period.end)-Date.parse(period.start))/86400000)+1);
    const dates=`<div class="fc-date-controls"><div class="fc-segmented" role="group" aria-label="日期范围">${periodChoices.map(days=>`<button data-analytics-period="${days}" aria-pressed="${state.period===days}">${days} 天</button>`).join('')}</div><div class="fc-date-range"><input type="date" aria-label="开始日期" data-analytics="start" value="${E(state.start)}" ${period.start?`min="${E(period.start)}"`:''} max="${E(state.end)}"><span>至</span><input type="date" aria-label="结束日期" data-analytics="end" value="${E(state.end)}" min="${E(state.start)}" ${period.end?`max="${E(period.end)}"`:''}></div></div>`;
    const metrics=[['units','销量'],['revenue','销售额'],retailCharts?['cancelledValue','冲销']:['visits','访问量']];
    const exportButton=r?`<button class="fc-button fc-icon-button" data-fc-export aria-label="导出当前数据" title="导出当前数据">${icon('download')}</button>`:'';
    const peerPanel=window.FlowMonitorPeers?.render(comparison) || '';
    const archiveOnly=source()==='original'&&!r;
    const demoRecords=sample?'<span class="fc-source-small">演示记录</span>':'';
    const activitySection=sample || activities.length || ui.activityType || source()==='live' ? `<div class="fc-section-title"><h2>${source()==='original'?'原快照活动记录':'竞品动态'}</h2>${demoRecords}<div class="fc-segmented" role="group" aria-label="竞品活动类型">${[['','全部'],['coupon','优惠券'],['discount','折扣'],['creator','达人']].map(([key,label])=>`<button data-fc-activity-type="${key}" aria-pressed="${ui.activityType===key}">${label}</button>`).join('')}</div></div>${window.FlowMonitorCharts?.activities(activities,activityWindow)||empty('暂无竞品活动')}` : '';
    const details=isPublic || archiveOnly ? '' : `<div class="fc-section-title"><h2>商品规格表现</h2>${demoRecords}</div>
      ${window.FlowMonitorCharts?.variants(sample?D().variantReport(r):r,{metric:ui.variantMetric})||empty('暂无变体数据')}${activitySection}`;
    const attribution=retailCharts?'<a href="https://archive.ics.uci.edu/dataset/352/online%2Bretail" target="_blank" rel="noopener noreferrer">UCI Online Retail</a><span>· Daqing Chen · 2010–2011</span><a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>':source()==='original'?'<span>原文件监控快照</span>':'<span>店铺与本地业务记录</span>';
    return `<section class="monitor-v3 fc-monitor" data-no-i18n aria-label="经营监控" data-fc-active-source="${E(source())}"><header class="fc-page-heading"><div><span class="fc-eyebrow">经营数据</span><h1>监控概览</h1></div>${toolbar()}</header><div class="fc-filters"><div class="fc-context-filters">${sourcePicker}${productPicker}${platformPicker}${currencyPicker}${scopeSelectors(r)}</div>${archiveOnly?'':dates}</div>${status.error&&hasData?'<div class="fc-retry-bar" role="status">刷新失败，保留上次数据<button data-mon="sync">重试</button></div>':''}${archiveOnly?'':`${activity ? activityComparison(r, activity) : ''}${kpis(r,retailCharts)}<div class="fc-overview-grid${sample?' fc-retail-with-risk':''}"><section class="fc-card fc-trend-card"><div class="fc-card-heading"><h2>销售趋势</h2><div class="fc-segmented" role="group" aria-label="趋势指标">${metrics.map(([key,label])=>`<button data-fc-metric="${key}" aria-pressed="${ui.metric===key}">${label}</button>`).join('')}</div></div>${trend(r, activity)}</section>${isPublic?transactionCard(r):risks()}${sample?transactionCard(r):''}</div>`}${peerPanel}${archiveOnly?'<p class="fc-source-small">所选商品暂无自有销量快照。</p>':diagnosis(r)}${details}<footer class="fc-source-caption">${attribution}${exportButton}<button data-fc-source-info>数据来源</button></footer></section>`;
  }
  function refresh(){if(I()?.route==='monitor')window.OperationsUI?.mount();}
  let returnFocus=null;
  function dataModal(title,body,from){
    let dialog=document.querySelector('#fc-data-dialog');
    if(!dialog){dialog=document.createElement('dialog');dialog.id='fc-data-dialog';dialog.className='fc-data-dialog';dialog.setAttribute('data-no-i18n','');dialog.addEventListener('close',()=>{if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true});});document.body.append(dialog);}
    returnFocus=from||document.activeElement;
    dialog.innerHTML=`<header><h2 id="fc-data-dialog-title">${E(title)}</h2><button data-fc-close-dialog aria-label="关闭">×</button></header><div class="fc-data-dialog-body">${body}</div>`;
    dialog.setAttribute('aria-labelledby','fc-data-dialog-title');
    if(!dialog.open)dialog.showModal();dialog.querySelector('button')?.focus();
  }
  function sourceInfo(from){
    const m=D()?.meta()||{},r=report(),sample=r?.metadata?.retailSample;
    const isRetail=source()==='public'||Boolean(sample);
    const rows=isRetail?[['来源','UCI Online Retail · Daqing Chen'],['原始记录',number(m.sourceRows)+' 条'],['可用日期',`${m.period.start} — ${m.period.end}`],['计算口径','商品销量与销售额取正向交易；取消记录单列为冲销。全店订单按原发票去重。'],['数据范围','公开交易不含访问量、颜色尺码、库存、店铺活动与平台警告。']]:source()==='original'?[['来源','最初页面的商品目录与此前页面保存的监控快照'],['记录性质','随原文件提供的模拟经营记录'],['日期',`${m.period?.start||'—'} — ${m.period?.end||'—'}`],['数据范围','销量、订单、颜色尺码、库存、流量、竞品活动及风险记录']]:[['来源','已连接接口与原页面保存的业务记录'],['连接',C()?.status()?.connector?.status==='connected'?'已连接':'查看监控设置'],['数据口径','按平台、商品和日期读取；不同币种不合并。']];
    if(sample)rows.splice(1,0,['UCI 商品',`${sample.sku} · ${sample.name}`],
      ['交易图表','采用独立抽取的 UCI 商品交易，按原日期和英镑汇总。'],
      ['演示记录','风险、规格和活动来自原快照或补充的模拟记录。']);
    dataModal('数据来源',`<dl class="fc-source-facts">${rows.map(([name,text])=>`<div><dt>${E(name)}</dt><dd>${E(text)}</dd></div>`).join('')}</dl>${isRetail?'<p class="fc-source-license"><a href="https://doi.org/10.24432/C5BW33" target="_blank" rel="noopener noreferrer">数据原文与引用</a> · <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a></p><p class="fc-source-small">已按商品、日期汇总并过滤邮费及调整项；金额为 GBP，冲销金额不代表已结算退款。未导出客户标识。</p>':''}`,from);
  }
  function showRisks(from){
    const titles={'keyword-change':'关键词变化','delisting-warning':'下架提醒','listing-warning':'商品提醒','store-warning':'店铺提醒','account-warning':'账户提醒','platform-notice':'平台通知'};
    dataModal('风险记录',riskRows().map(row=>`<article class="fc-record-card"><header>${icon('risk')}<h3>${E(titles[row.eventType]||row.eventType||'风险记录')}</h3><span>${E(row.platform||'')}</span></header><div class="fc-record-time">${E(String(row.noticeAt||row.updatedAt||'').slice(0,16).replace('T',' '))}</div>${row.evidence?.before?.keywords?`<div class="fc-record-change"><div><span>变更前</span><p>${E(row.evidence.before.keywords)}</p></div><div><span>变更后</span><p>${E(row.evidence.after?.keywords||'—')}</p></div></div>`:`<p>${E(row.notice||row.description||'暂无补充记录')}</p>`}</article>`).join('')||empty('暂无风险记录'),from);
  }
  function showActivity(id,from){
    const row=productRows('activities').find(a=>a.id===id);if(!row)return;
    const name=(row.competitor||'竞品活动').replace(/^Demo competitor\s*/i,'竞品 ');
    dataModal(name,`<div class="fc-activity-detail-meta"><span>${E(row.platform||'')}</span><span>${E(String(row.start||'').slice(0,10))} — ${E(String(row.end||'').slice(0,10))}</span></div><p class="fc-activity-content">${E(row.content||row.promotionChange||'暂无活动说明')}</p>${value(row.price)?`<div class="fc-activity-prices"><div><span>原价</span><strong>${number(row.originalPrice,2)}</strong></div><div><span>活动价 · ${E(row.currency||'')}</span><strong>${number(row.price,2)}</strong></div></div>`:''}<p class="fc-source-small">${row.sourceType==='generated-demo'?'演示活动记录':'原页面保存的活动记录'}</p>`,from);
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
  document.addEventListener('click',async e=>{
    if(e.target.closest('[data-fc-close-dialog]')){document.querySelector('#fc-data-dialog')?.close();return;}
    if(e.target.closest('[data-fc-open-stores]')){document.querySelector('#monitor-detail')?.close();I().show('stores');return;}
    const info=e.target.closest('[data-fc-source-info]');if(info){sourceInfo(info);return;}
    const risk=e.target.closest('[data-fc-risks]');if(risk){showRisks(risk);return;}
    const model=e.target.closest('[data-fc-model]');if(model){await runModel(model);return;}
    const analysis=e.target.closest('[data-fc-analysis]');if(analysis){dataModal('变化分析',modelButton(report())+diagnosisDetail(report(),D()?.analyze()),analysis);return;}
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
    const target=e.target.closest('[data-fc-metric],[data-fc-variant-metric],[data-fc-activity-type],[data-fc-peer-metric]');if(!target)return;
    const pairs=[['data-fc-metric','metric'],['data-fc-variant-metric','variantMetric'],['data-fc-activity-type','activityType'],['data-fc-peer-metric','peerMetric']];
    const [key,field]=pairs.find(([key])=>target.hasAttribute(key)),selected=target.getAttribute(key);ui[field]=selected;
    refresh();document.querySelector(`[${key}="${CSS.escape(selected)}"]`)?.focus({preventScroll:true});
  });
  // Historical activity records are handled before the live adapter's delegated listener.
  document.addEventListener('click',e=>{const target=e.target.closest('.fc-monitor [data-mon="evidence"]');if(target&&source()!=='live'){e.preventDefault();e.stopImmediatePropagation();showActivity(target.dataset.id,target);}},true);
  document.addEventListener('change',async e=>{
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
    if(sourceInput){ui.peerReference='';D()?.chooseSource(sourceInput.value);if(source()==='live')await C()?.requestReport();ui.metric='units';ui.activityType='';refresh();return;}
    const target=e.target.closest('.fc-monitor [data-analytics]');if(!target)return;
    const key=target.dataset.analytics,state=currentState();
    if(key==='product'||key==='platform')ui.peerReference='';
    if(key==='product'){if(!target.value)return;await D()?.selectProduct(target.value);refresh();return;}
    if(['start','end'].includes(key)){
      if(!/^\d{4}-\d{2}-\d{2}$/.test(target.value)||(key==='start'?target.value>state.end:target.value<state.start)){target.value=state[key];return;}
      await changeView({[key]:target.value,period:0});return;
    }
    await changeView({[key]:target.value});
  });
  for(const event of ['pointerover','focusin'])document.addEventListener(event,e=>{const target=e.target.closest?.('[data-fc-point]');if(target){const out=target.closest('.fc-trend-plot')?.querySelector('output');if(out)out.textContent=target.dataset.fcPoint;}});
  document.addEventListener('integration-route-change',()=>{document.body.classList.toggle('fc-monitor-route',I()?.route==='monitor');if(I()?.route==='monitor')refresh();});
  return {modelButton,html,toolbar,riskBadge,refresh,diagnosisDetail,ui};
})();
