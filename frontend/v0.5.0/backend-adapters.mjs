import {ApiError} from './api-client.mjs';
export const platformCode = value => ({Amazon:'amazon',amazon:'amazon','TikTok Shop':'tiktok',TikTok:'tiktok',tiktok:'tiktok'}[value] || null);
export function moneyMinor(value,currency) {
  if(value===null||value===undefined||typeof value==='string'&&!value.trim())return null;
  if(!['CNY','USD','SGD','GBP','JPY'].includes(currency)||!Number.isFinite(Number(value))||Number(value)<0)throw new ApiError('幣種或金額無效。',{code:'INVALID_MONEY'});
  const scale=currency==='JPY'?1:100,minor=Math.round(Number(value)*scale);
  if(!Number.isSafeInteger(minor))throw new ApiError('金額超出範圍。');
  return {amountMinor:minor,currency};
}
// Calendar boundaries in the specified IANA zone, including DST. Inclusive UI end -> next midnight.
export function dateWindow(start,end,timeZone) {
  const valid=s=>/^\d{4}-\d{2}-\d{2}$/.test(s)&&new Date(s+'T00:00Z').toISOString().slice(0,10)===s;
  if(!valid(start)||!valid(end)||start>end)throw new ApiError('日期無效。',{code:'INVALID_DATE'});
  const format=new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const midnight=s=>{
    const target=Date.parse(s+'T00:00:00Z');let result=target;
    for(let i=0;i<5;i++) {const p=Object.fromEntries(format.formatToParts(result).map(x=>[x.type,x.value]));const represented=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);const next=result+target-represented;if(next===result)break;result=next;}
    return new Date(result).toISOString();
  };
  const tomorrow=new Date(Date.parse(end+'T00:00Z')+86400000).toISOString().slice(0,10);
  return {start:midnight(start),endExclusive:midnight(tomorrow),timezone:timeZone};
}
export function mappedScope(mapping,{productId,storeId,platform,market,mode},metadata) {
  if(!mapping||mapping.frontendProductId!==productId||mapping.storeId!==storeId||mapping.platform!==platformCode(platform)||mapping.market!==market||mapping.mode!==mode||mapping.decision!=='confirmed')
    throw new ApiError('此商品、店鋪與模式尚未建立明確後端 ID 對應；請在監控設定確認。',{code:'MAPPING_REQUIRED'});
  if(mode!=='demo')throw new ApiError('指定後端目前只有仿真觀察，沒有實盤報表。',{code:'LIVE_NOT_IMPLEMENTED'});
  if(!metadata.datasetVersions.includes(mapping.datasetVersion)||!metadata.coverage.some(x=>x.market===market&&x.platform===mapping.platform&&x.capabilities.includes('monitoring')))
    throw new ApiError('此版本或市場不在後端監控覆蓋範圍。',{code:'NOT_COVERED'});
  return {datasetVersion:mapping.datasetVersion,market,platform:mapping.platform,productId:mapping.backendProductId};
}
export const monitorCapabilities = Object.freeze({
  bootstrap:['C','沿既有保存層讀取本地演示與舊資料，不是後端同步。'],
  state:['C','沿既有保存層讀取；指定後端沒有 state 接口。'],
  report:['B','本地記錄按日聚合，未連接遠端店鋪。'],
  sync:['D','缺授權平台同步。'],settings:['C','只在本地保存偏好，不代表後端已執行。'],
  jobs:['D','缺監控排程與任務接口。'],diagnose:['B','本地雙周比較與銷量近鄰檢測，固定仿真仍使用 monitoring/check。'],
  mapping:['C','本地明確確認映射；後端缺持久 SKU 對應接口。'],ingest:['D','缺監控導入接口；原人工業務記錄仍本地保存。'],
  restore:['C','原備份還原保留本地資料；無法還原到指定監控後端。'],
  'activity-summary':['B','已有固定窗口活動證據，沒有模型摘要。'],
  'risk-feed':['D','缺官方風險事件流；空結果不能判定安全。'],
  'competitor-match':['D','缺自動匹配，保留原人工活動。'],
  'competitor-decision':['D','缺競品決策持久化接口。'],
});
export function installMonitorAdapter(win,client,metadata) {
  const O=win.Operations,M=win.MonitorV3;
  const local=()=>O.data().monitoring;
  const state=()=>structuredClone(local()?.state || win.MonitorDemo.state);
  return {
    capabilities:monitorCapabilities,
    async monitor(action,payload={}) {
      const mode=payload.mode || local()?.activeMode || 'demo';
      if(action==='bootstrap')return {state:state(),connectors:{status:'not-connected',aiConfigured:false,reason:'後端僅固定仿真觀察；無平台同步與排程。'},jobs:local()?.jobs||[]};
      if(action==='state')return state();
      if(action==='restore') {
        if(!payload.state?.demo||!payload.state?.live)throw new ApiError('本地監控備份格式無效，原資料保留。',{code:'INVALID_LOCAL_BACKUP'});
        await O.tx(s=>{s.monitoring.state=structuredClone(payload.state);return true});
        return {restoredLocally:true,executedOnBackend:false};
      }
      if(action==='settings') {
        const values=payload.settings;
        if(!values||Object.values(values).some(x=>!Number.isFinite(x)||x<0))throw new ApiError('設定須為非負有限數字。',{code:'INVALID_LOCAL_SETTINGS'});
        await O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.monitorPreferences={...values,savedAt:new Date().toISOString(),execution:'local-only'};return true});
        return {savedLocally:true,executedOnBackend:false};
      }
      if(mode==='live'&&win.FlowMonitorData?.source()==='live') {
        if(action==='report')return win.FlowMonitorData.localLiveReport();
        if(action==='diagnose'&&!payload.useAI)return win.FlowMonitorData.analyze();
      }
      if(action==='report'&&mode==='demo') {
        const key=JSON.stringify([mode,payload.productId,payload.start,payload.end,payload.platform,payload.currency||'',payload.variantId||'',payload.size||'',payload.color||'',...(payload.reportScope?[payload.reportScope]:[]),...(payload.salesScope?['sales',payload.salesScope]:[])]);
        const report=win.MonitorDemo.reports[win.MonitorDemo.reportAliases?.[key]||key];
        if(report)return structuredClone(report);
        throw new ApiError('此篩選沒有既有離線演示快照；指定後端缺每日與變體報表，未生成假趨勢。',{code:'REPORT_NOT_IMPLEMENTED'});
      }
      if(action==='risk-feed')throw new ApiError('指定後端尚無風險事件流；原人工處理資料保留，不代表沒有警告。',{code:'RISK_FEED_NOT_IMPLEMENTED'});
      throw new ApiError(monitorCapabilities[action]?.[1] || '指定後端尚無此監控能力。',{code:'CAPABILITY_NOT_IMPLEMENTED',action});
    },
    async check(mapping,{beforeWindow,afterWindow}={}) {
      const product=win.Integration.catalog().find(p=>p.id===(M.state.product||win.Integration.current()?.id));
      if(!product)throw new ApiError('請先選擇監控商品。',{code:'PRODUCT_REQUIRED'});
      const scope=mappedScope(mapping,{productId:product.id,storeId:product.store,platform:M.state.platform==='all'?mapping?.platform:M.state.platform,market:win.Integration.bridge.a.current().market,mode:local()?.activeMode||'demo'},metadata);
      const input={...scope,...(beforeWindow?{beforeWindow,afterWindow}:{})};
      const result=await client.write('/api/v1/monitoring/check',input);
      if(product.id!==(M.state.product||win.Integration.current()?.id))throw new ApiError('已切換商品，舊觀察結果未回寫。',{code:'STALE_OPERATION'});
      const saved={input,result,mode:'demo',source:'specified-backend-fixed-simulation',calculatedAt:new Date().toISOString(),limitations:['固定窗口仿真，非實盤或每日趨勢','Listing 差異不等於銷售變體明細']};
      await O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.observations||={};s.nativeBackend.observations[product.id]=saved;return true});
      return saved;
    },
  };
}
