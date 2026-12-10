/* Separate display sources; never copy historical or embedded records into the live store. */
export function createMonitorData(window) {
  'use strict';
  const IDs=['original','public','live'], DAY=86400000;
  let selected='original', ready=false, views={}, reportCache=new Map(), rankingCache=new Map();
  const I=()=>window.Integration, M=()=>window.MonitorV3, C=()=>window.MonitorConnect, O=()=>window.Operations;
  const known=n=>n!==null&&n!==undefined&&n!==''&&Number.isFinite(Number(n));
  const real=r=>r&&!['public','demo'].includes(r.mode)&&r.sourceKey!=='public'&&r.sourceKey!=='original'&&r.simulation!==true&&r.metadata?.mode!=='public'&&r.demo!==true&&r.metadata?.demo!==true&&r.metadata?.mode!=='demo'&&!String(r.sourceType||'').startsWith('demo')&&!String(r.id||'').startsWith('demo:');
  const shift=(date,n)=>new Date(Date.parse(date+'T00:00:00Z')+n*DAY).toISOString().slice(0,10);
  const sum=(rows,key)=>rows.length&&rows.every(row=>known(row[key]))?rows.reduce((n,row)=>n+Number(row[key]),0):null;
  // Public source values are exact pence; restore integer pence before aggregation.
  const publicMoneySum=(rows,key)=>rows.length&&rows.every(row=>known(row[key]))?rows.reduce((n,row)=>n+Math.round(Number(row[key])*100),0)/100:null;
  const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
  const publicSnapshot=()=>window.FlowPublicSnapshot||{meta:{},dates:[],products:[],globalDaily:[],productDaily:{}};
  function displayPublicProduct(product) {
    const name = window.FlowPublicRetailLabels?.[product.sku];
    return name ? {...product, name, originalName: product.name} : product;
  }
  function publicMeta(){
    const raw=publicSnapshot(),m=raw.meta||{},period={start:raw.dates[0]||'2010-12-01',end:raw.dates.at(-1)||'2011-12-09'};
    return {...m,id:'public',label:'公开零售数据',kind:'public-historical',period,defaultPeriod:{start:'2011-11-01',end:'2011-11-30'},defaultProductId:'all',currency:'GBP',sourceName:'UCI Online Retail',author:'Daqing Chen',sourceUrl:'https://archive.ics.uci.edu/dataset/352/online%2Bretail',license:'CC BY 4.0',licenseUrl:'https://creativecommons.org/licenses/by/4.0/',description:'英国零售商公开历史交易；按原始交易日期展示。取消及冲销金额不代表已结算退款。',capabilities:{sales:true,visits:false,variants:false,inventory:false,activities:false,risks:false}};
  }
  function meta(id=selected){
    if(id==='original')return {...(window.FlowOriginalData?.meta||{}),id:'original',label:'原页面数据',kind:'embedded-example',capabilities:{sales:true,visits:true,variants:true,inventory:true,activities:true,risks:true},description:window.FlowOriginalData?.meta?.description||'原页面内置样例及原监控快照，保留原记录标记。'};
    if(id==='public')return publicMeta();
    return {id:'live',label:'我的店铺',kind:'merchant',sourceName:'店铺及本地业务记录',description:'读取已授权接口或原页面保存的真实业务记录。',capabilities:{sales:true,visits:true,variants:true,inventory:true,activities:true,risks:true}};
  }
  function originalCatalog(){
    const originals = window.FlowOriginalData?.products() || [];
    const samples = new Set((window.FCproducts || []).map(p=>'flow:'+p.id));
    return [...originals,...(I()?.catalog?.() || []).filter(p=>p.demo && samples.has(p.id) && !originals.some(o=>o.id===p.id))];
  }
  function syncWorkspaceProduct(){
    if (!ready || selected!=='original') return;
    const item=I()?.current?.(), view=views.original;
    if (!view || !item || view.workspaceAnchor===item.id) return;
    if (originalCatalog().some(p=>p.id===item.id)) view.product=item.id;
    view.workspaceAnchor=item.id;
  }
  function initialView(id){
    if(id==='live')return M()?.state||{};
    const m=meta(id),p=m.defaultPeriod||m.period||{},products=id==='original'?(window.FlowOriginalData?.products()||[]):publicSnapshot().products;
    const current=I()?.current()?.id;
    let product=id==='public'?'all':m.defaultProductId||products.find(p=>p.id===current)?.id||products.find(p=>(window.FlowOriginalData?.records('variants',p.id)||[]).length>1)?.id||products[0]?.id||null;
    const start=p.start||'2026-11-05',end=p.end||'2026-12-04';
    return {product,start,end,platform:'all',currency:'auto',period:Math.round((Date.parse(end)-Date.parse(start))/DAY)+1};
  }
  function init(){
    if(ready)return;ready=true;
    const saved=O()?.data()?.monitoring?.presentation;
    if(saved?.version===1){if(IDs.includes(saved.source))selected=saved.source;views=structuredClone(saved.views||{});}
    if(selected==='original'&&!window.FlowOriginalData)selected=window.FlowPublicSnapshot?'public':'live';
    if(selected==='public'&&!window.FlowPublicSnapshot)selected=window.FlowOriginalData?'original':'live';
    for(const id of ['original','public'])views[id]={...initialView(id),...(views[id]||{})};
    for(const id of ['original','public']){const m=meta(id),v=views[id];if(m.period&&(v.start<m.period.start||v.end>m.period.end||v.start>v.end))views[id]=initialView(id);}
    syncWorkspaceProduct();
  }
  const source=()=>{init();return selected;};
  const state=()=>{init();return selected==='live'?M().state:views[selected];};
  const productId=()=>{const v=state();if(selected!=='live')return v.product||null;const ids=new Set(catalog().map(p=>p.id));return [v.product,I()?.current()?.id].find(id=>id&&ids.has(id))||null;};
  function persist(){
    const snapshot={version:1,source:selected,views:structuredClone(views)};
    O()?.tx(s=>{s.monitoring||={version:1,activeMode:'live',state:{demo:{},live:{}},views:{}};s.monitoring.presentation=snapshot;return true;}).catch(()=>{});
  }
  function chooseSource(id){
    if(!IDs.includes(id))return;init();const previous=selected;selected=id;
    if(id!=='live')views[id]||=initialView(id);
    else{
      const products=catalog(),v=M()?.state;
      const target=products.find(p=>p.id===v?.product)||products.find(p=>p.id===I()?.current()?.id)||products[0]||null;
      if(target&&target.id!==I()?.current()?.id&&I()?.select(target.id)===false){selected=previous;return;}
      if(v)v.product=target?.id||null;
    }
    syncWorkspaceProduct();persist();
  }
  function localInventorySnapshots(){
    const ops=O(),data=ops?.data();
    if(!data||typeof ops.balance!=='function')return [];
    const ledger=(data.ledger||[]).filter(real),state={...data,ledger},snapshots=[];
    for(const variant of (data.variants||[]).filter(real))for(const warehouse of (data.warehouses||[]).filter(real)){
      const rows=ledger.filter(r=>r.variantId===variant.id&&r.warehouseId===warehouse.id);
      if(!rows.length)continue;
      let b;try{b=ops.balance(state,variant.id,warehouse.id)}catch{continue}
      if(!b?.known)continue;
      const product=(I()?.catalog()||[]).find(p=>p.id===variant.productId);
      snapshots.push({id:'local-stock:'+variant.id+':'+warehouse.id,productId:variant.productId,variantId:variant.id,warehouseId:warehouse.id,
        storeId:product?.storeId||product?.store||null,mode:variant.mode||'live',demo:false,
        source:'原页面库存台账',sourceType:'ledger',physicalLedger:true,
        onHand:known(b.onHand)?Number(b.onHand):null,available:known(b.available)?Number(b.available):null,reserved:known(b.reserved)?Number(b.reserved):null,
        observedAt:rows.map(r=>r.at||r.observedAt||r.updatedAt||'').filter(Boolean).sort().at(-1)||null});
    }
    return snapshots;
  }
  function liveRecords(kind){
    const market=I()?.db()?.context?.market;
    const marketMatch=r=>kind!=='metrics'||!market||!(r.market||r.metadata?.market)||(r.market||r.metadata?.market)===market;
    const monitored=(C()?.records(kind)||[]).filter(r=>real(r)&&marketMatch(r));
    let local=kind==='metrics'?(I()?.db()?.reports||[]):(O()?.data()?.[kind]||[]);
    if(!Array.isArray(local))local=[];
    if(kind==='inventory')local=[...local,...localInventorySnapshots()];
    const out=new Map();
    for(const row of [...monitored,...local.filter(r=>real(r)&&!r.monitorManaged&&marketMatch(r))]){
      const rawId=row.monitorRecordId||row.id;
      const id=kind==='inventory'&&row.variantId&&row.warehouseId?JSON.stringify([row.productId,row.variantId,row.warehouseId]):
        (typeof rawId==='string'&&rawId.startsWith('manual:')?rawId.slice(7):rawId)||JSON.stringify([row.productId,row.platform,row.start,row.end,row.orderId,row.variantId,row.date]);
      const prior=out.get(id);
      const newerInventory=kind==='inventory'&&prior&&String(row.observedAt||row.syncedAt||row.updatedAt||'')>String(prior.observedAt||prior.syncedAt||prior.updatedAt||'');
      if(!prior||newerInventory)out.set(id,{...row,...(kind==='metrics'?{date:row.date||(row.start===row.end?row.start:null),storeRevenue:row.storeRevenue===undefined?row.revenue:row.storeRevenue}:{} )});
    }
    return [...out.values()];
  }
  function records(kind,pid=productId()){
    init();if(selected==='live'&&!pid)return [];
    const rows=selected==='original'?(window.FlowOriginalData?.records(kind,pid)||[]):selected==='live'?liveRecords(kind):[];
    const product=selected==='live'?(I()?.catalog()||[]).find(p=>p.id===pid):null;
    return rows.filter(r=>{
      if(!pid||pid==='all'||r.productId===pid)return true;
      if(r.productId)return false;
      if(selected==='live'&&kind==='risks'){const store=r.storeId||r.store;return !!store&&store===(product?.storeId||product?.store);}
      return !r.productId;
    });
  }
  function catalog(){
    init();if(selected==='original')return originalCatalog();
    if(selected==='public')return [{id:'all',name:'全部商品',sku:''},...publicSnapshot().products.map(displayPublicProduct)];
    const knownIds=new Set([...liveRecords('sales'),...liveRecords('metrics')].map(r=>r.productId));
    return (I()?.catalog()||[]).filter(p=>!p.demo||knownIds.has(p.id));
  }
  async function selectProduct(id){
    if(!catalog().some(p=>p.id===id))return;
    if(selected==='live'){if(I().select(id)===false)return;M().state.product=id;I().show('monitor',I().engine);return;}
    if(selected==='original'){
      if(I()?.catalog().some(p=>p.id===id) && I().select(id)===false)return;
      state().workspaceAnchor=I()?.current()?.id || null;
      I()?.refreshStudioContext?.();
    }
    state().product=id;persist();
  }
  async function setView(change){
    const v=state(),m=meta();
    Object.assign(v,change);
    if(m.period){v.start=v.start<m.period.start?m.period.start:v.start;v.end=v.end>m.period.end?m.period.end:v.end;if(v.start>v.end)Object.assign(v,m.defaultPeriod||m.period);}
    if(selected==='live')await C()?.setView({start:v.start,end:v.end});else persist();
  }
  function publicDaily(product,start,end){
    const data=publicSnapshot(),m=publicMeta();
    start??=m.period.start;end??=m.period.end;
    if(!validDate(start)||!validDate(end)||start>end||start>m.period.end||end<m.period.start)return [];
    if(product!=='all'&&!data.products.some(p=>p.id===product||p.sku===product))return [];
    const key=product==='all'?'':String(product||'').replace(/^uci:/,'');
    const tuples=product==='all'?data.globalDaily:(data.productDaily[key]||data.productDaily[product]||[]);
    const byDay=new Map(tuples.map(row=>[row[0],row]));
    return data.dates.map((date,index)=>{if(date<start||date>end)return null;const row=byDay.get(index)||[index,0,0,0,0,0];return {date,units:row[1],orders:row[2],revenue:row[3]/100,cancelledUnits:row[4],cancelledValue:row[5]/100,netRevenue:(row[3]-row[5])/100,visits:null};}).filter(Boolean);
  }
  function publicFiltersSupported(options){
    const currency=options.currency||'auto',platform=options.platform||'all';
    return (currency==='auto'||currency==='GBP')&&(platform==='all'||platform===publicMeta().sourceName);
  }
  function publicReport(options={}){
    if(!publicFiltersSupported(options))return null;
    const m=publicMeta(),requestedPeriod={start:options.start??m.period.start,end:options.end??m.period.end};
    const daily=publicDaily(options.productId,requestedPeriod.start,requestedPeriod.end),summary={};
    if(!daily.length)return null;
    const period={start:daily[0].date,end:daily.at(-1).date},periodClipped=period.start!==requestedPeriod.start||period.end!==requestedPeriod.end;
    for(const key of ['units','orders','cancelledUnits'])summary[key]=sum(daily,key);
    for(const key of ['revenue','cancelledValue','netRevenue'])summary[key]=publicMoneySum(daily,key);
    summary.visits=null;summary.refundAmount=null;
    return {metadata:{...m,mode:'public',demo:false,sourcePeriod:m.period,requestedPeriod,period,periodClipped,currencies:['GBP'],sources:['UCI Online Retail'],completeCalendar:daily.length===Math.round((Date.parse(period.end)-Date.parse(period.start))/DAY)+1,completeRequestedPeriod:!periodClipped,updatedAt:m.lastObservation||null},summary,daily,currencies:['GBP'],variants:[],parentMetrics:[],anomalies:[],scopeSelectionRequired:false};
  }
  function options(){const v=state();return {productId:productId(),start:v.start,end:v.end,platform:v.platform||'all',currency:v.currency||'auto'};}
  function localLiveReport(){
    if(selected!=='live')return null;
    const pid=productId();if(!pid)return null;
    const bag={};for(const kind of ['sales','variants','inventory','metrics','activities','risks'])bag[kind]=liveRecords(kind);
    // Catalog examples can be reused as identifiers by genuine manual records.
    // Pass identity/store lookup only; keep the original catalog flags untouched.
    bag.products=catalog().map(p=>({id:p.id,store:p.store,storeId:p.storeId}));
    if(!bag.sales.some(r=>r.productId===pid)&&!bag.metrics.some(r=>r.productId===pid))return null;
    if(window.FlowOriginalData?.aggregate)return window.FlowOriginalData.aggregate(bag,{...options(),productId:pid,
      metadata:{sourceKey:'live',mode:'live',demo:false,kind:'merchant-local',sourceName:'原页面业务记录'}});
    return null;
  }
  function reportHasValues(report){
    if(!report)return false;
    const fields=['units','orders','revenue','storeRevenue','visits','impressions','adClicks','spend','adSpend'];
    const observed=row=>row&&fields.some(k=>known(row[k]));
    return observed(report.summary)||(report.daily||[]).some(observed)||(report.parentMetrics||[]).some(observed)||
      (report.variants||[]).some(v=>observed(v.metrics)||(v.inventory||[]).some(i=>known(i.available)||known(i.onHand)));
  }
  function report(){
    init();if(selected==='live'){if(!productId())return null;const remote=C()?.currentReport();return reportHasValues(remote)?remote:localLiveReport()||remote||null;}
    const params=options(),key=JSON.stringify([selected,params]);if(reportCache.has(key))return reportCache.get(key);
    if(selected==='original' && !window.FlowOriginalData?.products().some(p=>p.id===params.productId))return null;
    const result=selected==='original'?window.FlowOriginalData?.report(params)||null:publicReport(params);
    if(result){reportCache.set(key,result);if(reportCache.size>40)reportCache.delete(reportCache.keys().next().value);}
    return result;
  }
  function metricRows(){
    const r=report(),v=state();return (r?.parentMetrics||records('metrics')).filter(row=>{const start=row.start||row.date,end=row.end||row.date;return start>=v.start&&end<=v.end&&(v.platform==='all'||row.platform===v.platform)&&(v.currency==='auto'||row.currency===v.currency);});
  }
  function rankings(){
    if(selected!=='public')return [];
    const v=state();if(!publicFiltersSupported(v))return [];
    const key=v.start+'|'+v.end;if(rankingCache.has(key))return rankingCache.get(key);
    const rows=publicSnapshot().products.map(p=>{const list=publicDaily(p.id,v.start,v.end);return {...displayPublicProduct(p),units:sum(list,'units'),orders:sum(list,'orders'),revenue:publicMoneySum(list,'revenue'),currency:'GBP'};});
    rankingCache.set(key,rows);if(rankingCache.size>6)rankingCache.delete(rankingCache.keys().next().value);return rows;
  }
  function status(){return selected==='live'?(C()?.status?.()||{}):{busy:false,error:'',initialized:true,connector:{status:'historical'}};}
  async function refresh(){reportCache.clear();rankingCache.clear();if(selected==='live')await C()?.refresh();}
  function analyze(){
    const r=report(),v=state(),daily=(r?.daily||[]).map(row=>({...row}));
    if(!daily.length)return null;
    const prefs=selected==='live'?O()?.data()?.nativeBackend?.monitorPreferences:null;
    const days=Number.isInteger(prefs?.windowDays)&&prefs.windowDays>=1&&prefs.windowDays<=365?prefs.windowDays:7;
    const threshold=prefs?.dropThreshold>0&&prefs.dropThreshold<=100?prefs.dropThreshold:30;
    const beforeStart=shift(v.end,1-2*days),split=shift(v.end,1-days),recent=daily.filter(x=>x.date>=split&&x.date<=v.end),prior=daily.filter(x=>x.date>=beforeStart&&x.date<split);
    const result={productId:productId(),source:selected,mode:selected==='live'?'live':selected==='public'?'public':'demo',demo:selected==='original',period:{start:v.start,end:v.end},at:r.metadata?.updatedAt||null,anomalies:[],recommendations:[],checks:[]};
    if(recent.length!==days||prior.length!==days||new Set([...prior,...recent].map(r=>r.date)).size!==days*2){result.conclusion='当前期间不足 '+(2*days)+' 个完整交易日';return result;}
    const metricKeys=['units','orders','revenue'];
    const extra=metricRows();
    if(extra.length){const visits=new Map();for(const row of extra){const day=row.date||row.start;if((row.start||day)!==(row.end||day))continue;const group=visits.get(day)||[];group.push(row);visits.set(day,group);}for(const row of daily){if(visits.has(row.date))row.visits=sum(visits.get(row.date),'visits');}if(daily.some(row=>known(row.visits)))metricKeys.push('visits');}
    for(const metric of metricKeys){const total=selected==='public'&&metric==='revenue'?publicMoneySum:sum,current=total(recent,metric),baseline=total(prior,metric);result.anomalies.push({metric,current,baseline,dropPercent:known(current)&&baseline>0?(baseline-current)/baseline*100:null,status:known(current)&&baseline>0&&current<baseline*(1-threshold/100)?'drop':'observed',period:{start:split,end:v.end},baselinePeriod:{start:beforeStart,end:shift(split,-1)}});}
    const u=result.anomalies.find(a=>a.metric==='units');
    if(!known(u?.current)||!known(u?.baseline)||u.baseline===0){result.conclusion='销量基准不足，暂不计算涨跌';return result;}
    else{const change=(u.current-u.baseline)/u.baseline*100;result.conclusion=`近 ${days} 天销量 ${Math.abs(change).toFixed(1)}% ${change<0?'下降':'增长'}`;}
    const concurrent=records('activities').filter(a=>a.start&&a.end&&a.start.slice(0,10)<=v.end&&a.end.slice(0,10)>=split);
    if(selected==='public')result.recommendations=[{text:'对照相邻时段的开票件数和冲销记录，核查这次变化。'}];
    else if(u?.status==='drop')result.recommendations=[{text:'先检查销量下降的颜色与尺码，再核对可售库存。'},{text:concurrent.length?'同期存在竞品活动，可结合商品价格继续核对。':'核对同期竞品活动及商品链接变更。'}];
    else result.recommendations=[{text:'继续观察表现稳定的颜色与尺码，并关注库存变化。'}];
    return result;
  }
  return {localLiveReport,syncWorkspaceProduct,init,source,meta,state,productId,catalog,records,report,metricRows,rankings,status,chooseSource,selectProduct,setView,refresh,analyze,options,sum,publicReport,publicDaily};
}
