/* Separate display sources; never copy historical or embedded records into the live store. */
export function createMonitorData(window) {
  'use strict';
  const IDs=['original','public','live'], DAY=86400000;
  let selected='original', ready=false, views={}, reportCache=new Map(), rankingCache=new Map();
  // 按工作台商品编号使用固定抽样，切换筛选或刷新时保留同一个 UCI 样本。
  const retailSampleSkus=[
    '21479','22654','22071','72800E','22378','20973','23353','35967','22619',
    '21899','22487','23211','20979','23556','23335','23254','22338','23225',
    '21755','20986','22942','23159','23341','21907','21756','22757',
  ];
  const archivedRetailSkus={
    'trial:pouch':'23234','trial:stand':'22738','trial:cube':'22978','trial:shirt':'23236',
    'flow:p1':'22411','flow:p2':'22200','flow:p3':'23462','flow:p4':'21429',
    'flow:p5':'22866','flow:p6':'21872','flow:p7':'23377','flow:p8':'23351',
  };
  const I=()=>window.Integration, M=()=>window.MonitorV3, C=()=>window.MonitorConnect, O=()=>window.Operations;
  const L=(zh,en)=>window.UII18n?.locale==='en'?en:zh;
  const listings=()=>window.FCStoreListings;
  const scopeKey=()=>listings()?.scopeKey?.()||listings()?.storeKey?.()||listings()?.currentStore();
  const platformName=value=>({amazon:'Amazon',tiktok:'TikTok',tiktokshop:'TikTok'})[String(value||'').toLowerCase().replaceAll(' ','')]||value;
  const storePlatform=()=>platformName(listings()?.platform?.());
  const storeKey=()=>listings()?.storeKey?.()||listings()?.currentStore();
  const platformCode=platform=>platform==='TikTok'?'tiktok':'amazon';
  function platformsFor(product){
    const filter=storePlatform();
    if(!filter)return [];
    const sites=product?.listingPlatforms?.map(platformName) || [platformName(product?.listingPlatform)||filter];
    return ['Amazon','TikTok'].filter(site=>sites.includes(site)&&(filter==='all'||filter===site));
  }
  function listedPlatforms(){return platformsFor(catalog().find(p=>p.id===productId()));}
  let listingKey=null, preview=null, stayOnStore=false;
  function productLabel(product) {
    const archived = product.sourceKey==='original' && window.DemoEntities?.products[product.id];
    if(archived && window.UII18n?.locale==='en')return archived[1];
    return window.UII18n?.productName?.(product.id,product.name) || product.name;
  }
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
  function originalRetailSample(productId){
    const entry=window.FCproducts?.find(p=>productId==='flow:'+p.id);
    const sku=entry?retailSampleSkus[entry.n-1]:archivedRetailSkus[productId];
    return sku ? publicSnapshot().products.find(p=>p.sku===sku) : undefined;
  }
  function hasRetailSample(){
    return !listings() && selected==='original' && Boolean(originalRetailSample(views.original?.product));
  }
  function meta(id){
    if(id===undefined){
      init();
      if(preview)return preview.metadata;
      id=hasRetailSample()?'originalRetail':selected;
    }
    if(id==='originalRetail')return {...publicMeta(),id:'original',label:'原页面数据'};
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
    if (!ready) return;
    if(listings()){
      // 选品页可切换尚未上架的商品。监控只接收当前店铺上架清单中的商品。
      const products=listings().listedProducts(), active=I()?.current?.()?.id, state=M().state;
      const product=products.find(p=>p.id===active) || products.find(p=>p.id===state.product) || products[0];
      const sites=platformsFor(product), key=JSON.stringify([scopeKey(),product?.id,sites,
        product&&listings().onPlatforms?.(product.id)]);
      if(key!==listingKey){
        listingKey=key;
        // 同店同款切平台保留时段。跨店或切款时不能复用上一款的示例。
        const keep=preview&&preview.storeKey===storeKey()&&product?.demo&&preview.view.product===product.id;
        preview=keep?buildExample(product,preview):null;
        Object.assign(state,{platform:storePlatform()||'all',currency:'auto'});
      }
      state.product=product?.id||null;
      if(window.FCStaticDemo && I()?.route==='monitor' && product?.demo && !stayOnStore && !preview){
        preview=buildExample(product);
      }
      selected=preview?'example':'live';
      return;
    }
    if (selected!=='original') return;
    const item=I()?.current?.(), view=views.original;
    if (!view || !item || view.workspaceAnchor===item.id) return;
    if (originalCatalog().some(p=>p.id===item.id)) view.product=item.id;
    view.workspaceAnchor=item.id;
  }
  function initialView(id){
    if(id==='live')return M()?.state||{};
    if(id==='originalRetail')return {...publicMeta().defaultPeriod,period:30};
    const m=meta(id),p=m.defaultPeriod||m.period||{},products=id==='original'?(window.FlowOriginalData?.products()||[]):publicSnapshot().products;
    const current=I()?.current()?.id;
    let product=id==='public'?'all':m.defaultProductId||products.find(p=>p.id===current)?.id||products.find(p=>(window.FlowOriginalData?.records('variants',p.id)||[]).length>1)?.id||products[0]?.id||null;
    const start=p.start||'2026-11-05',end=p.end||'2026-12-04';
    return {product,start,end,platform:'all',currency:'auto',period:Math.round((Date.parse(end)-Date.parse(start))/DAY)+1};
  }
  function init(){
    if(ready)return;ready=true;
    // 公网演示版只在离开数据洞察后重置选择，页内刷新、切换筛选都不打断店铺查看。
    if(window.FCStaticDemo)window.document?.addEventListener('integration-route-change',()=>{
      if(I()?.route!=='monitor')stayOnStore=false;
    });
    const saved=O()?.data()?.monitoring?.presentation;
    if(saved?.version===1){if(IDs.includes(saved.source))selected=saved.source;views=structuredClone(saved.views||{});}
    if(selected==='original'&&!window.FlowOriginalData)selected=window.FlowPublicSnapshot?'public':'live';
    if(selected==='public'&&!window.FlowPublicSnapshot)selected=window.FlowOriginalData?'original':'live';
    for(const id of ['original','public','originalRetail']){
      const defaults=initialView(id), {period}=meta(id);
      const view={...defaults,...views[id]};
      views[id]=period&&(!validDate(view.start)||!validDate(view.end)||view.start<period.start||view.end>period.end||view.start>view.end)?defaults:view;
    }
    syncWorkspaceProduct();
  }
  const source=()=>{init();return selected;};
  const state=()=>{
    init();
    if(preview)return preview.view;
    if(selected==='live')return M().state;
    return hasRetailSample()?{...views.original,...views.originalRetail}:views[selected];
  };
  function productId(){
    const v=state();
    if(!listings() && selected!=='live')return v.product||null;
    const ids=new Set(catalog().map(p=>p.id));
    return [v.product,I()?.current()?.id].find(id=>id&&ids.has(id))||null;
  }
  function persist(){
    const snapshot={version:1,source:selected,views:structuredClone(views)};
    O()?.tx(s=>{s.monitoring||={version:1,activeMode:'live',state:{demo:{},live:{}},views:{}};s.monitoring.presentation=snapshot;return true;}).catch(()=>{});
  }
  function chooseSource(id){
    if(listings() || !IDs.includes(id))return;init();const previous=selected;selected=id;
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
    const store=listings()?.currentStore(), platform=storePlatform();
    const listed=store && new Map(listings().listedProducts().map(p=>[p.id,p]));
    const inStore=(row,site)=>{
      if(!listings())return true;
      if(!listed)return false;
      const product=listed.get(row.productId);
      if(row.productId&&!product)return false;
      if(platform && !(kind==='variants'&&!site)){
        const allowed=product?platformsFor(product):[...listed.values()].flatMap(platformsFor);
        if(!allowed.includes(site))return false;
      }
      if(row.scopeKey)return site?row.scopeKey===storeKey()+'.'+platformCode(site):row.scopeKey===scopeKey();
      if(row.storeKey)return row.storeKey===storeKey();
      if(row.store||row.storeId)return [store,storeKey(),product?.storeId].filter(Boolean).some(id=>id===row.store||id===row.storeId);
      // 缺店铺标记的自有记录只能随原商品显示，样品跨店共用 ID，不能据此归属。
      return !!product&&!product.demo&&I()?.catalog().some(p=>p.id===product.id && p.store===store);
    };
    const marketMatch=r=>kind!=='metrics'||!market||!(r.market||r.metadata?.market)||(r.market||r.metadata?.market)===market;
    const monitored=(C()?.records(kind)||[]).filter(r=>real(r)&&marketMatch(r));
    let local=kind==='metrics'?(I()?.db()?.reports||[]):(O()?.data()?.[kind]||[]);
    if(!Array.isArray(local))local=[];
    if(kind==='inventory')local=[...local,...localInventorySnapshots()];
    const out=new Map();
    for(const row of [...monitored,...local.filter(r=>real(r)&&!r.monitorManaged&&marketMatch(r))]){
      const site=platformName(row.platform||row.listingPlatform||row.scopeKey?.split('.').at(-1));
      if(!inStore(row,site))continue;
      const rawId=row.monitorRecordId||row.id;
      const id=kind==='inventory'&&row.variantId&&row.warehouseId?JSON.stringify([row.productId,row.variantId,row.warehouseId]):
        (typeof rawId==='string'&&rawId.startsWith('manual:')?rawId.slice(7):rawId)||JSON.stringify([row.productId,row.platform,row.start,row.end,row.orderId,row.variantId,row.date]);
      // 平台间可以使用相同的订单行、SKU 或活动编号。
      const key=platform?JSON.stringify([site,row.productId,id]):id;
      const prior=out.get(key);
      const newerInventory=kind==='inventory'&&prior&&String(row.observedAt||row.syncedAt||row.updatedAt||'')>String(prior.observedAt||prior.syncedAt||prior.updatedAt||'');
      if(!prior||newerInventory)out.set(key,{...row,...(platform&&site?{platform:site}:{}),...(kind==='metrics'?{date:row.date||(row.start===row.end?row.start:null),storeRevenue:row.storeRevenue===undefined?row.revenue:row.storeRevenue}:{} )});
    }
    return [...out.values()];
  }
  function demonstrationRandom(key){
    let seed=2166136261;
    for(const char of key)seed=Math.imul(seed^char.codePointAt(0),16777619);
    return limit=>{
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      return Math.floor(seed/4294967296*limit);
    };
  }
  function demonstrationRecords(kind,productId,end=meta('original').period.end){
    const pick=demonstrationRandom(kind+':'+productId);
    const date=offset=>shift(end,offset);
    const base={productId,mode:'demo',demo:true,sourceType:'generated-demo'};
    if(kind==='risks'){
      const scenarios=[
        {type:'store',eventType:'platform-notice',notice:'演示店铺收到商品资料补充提醒。',noticeEn:'The demo store received a request for additional product information.'},
        {type:'delisted',eventType:'delisted',notice:'演示商品链接暂时下架，等待复核。',noticeEn:'The demo listing was temporarily removed pending review.'},
        {type:'keywords',eventType:'keyword-change',notice:'演示商品的页面关键词有变动。',noticeEn:'The demo listing keywords changed.',
          evidence:{before:{keywords:'规格参数、使用说明',keywordsEn:'Specifications, usage instructions'},after:{keywords:'规格参数、包装清单',keywordsEn:'Specifications, package contents'}}},
      ];
      const first=pick(scenarios.length);
      return Array.from({length:1+pick(2)},(_,index)=>({...base,...scenarios[(first+index)%scenarios.length],
        id:'demo-risk:'+productId+':'+index,platform:index?'TikTok':'Amazon',status:'unconfirmed',
        noticeAt:date(-2-pick(14))+'T09:00:00Z'}));
    }
    if(kind==='activities'){
      const first=8+pick(6);
      const dates=[-27+pick(4),-17+pick(4),-7+pick(4)];
      return ['coupon','discount','creator'].map((type,index)=>{
        const start=dates[index], discount=10+pick(16), originalPrice=first+pick(19)+0.99;
        return {...base,id:'demo-activity:'+productId+':'+index,type,activityStatus:'ended',
          platform:index===2?'TikTok':'Amazon',competitor:'竞品 '+(index+1),currency:'USD',
          start:date(start),end:date(start+1+pick(3)),
          content:index===2?'安排短视频商品展示。':`活动期间价格下调 ${discount}%。`,
          contentEn:index===2?'A short product demo video was scheduled.':`The price was reduced by ${discount}% during the promotion.`,
          ...(index===2?{}:{originalPrice,price:Math.round(originalPrice*(100-discount))/100})};
      });
    }
    return [];
  }
  // 对同一商品同一天只分摊一次。先取整数，再按小数余量从大到小补齐剩余件数。
  function splitUnits(units,weights){
    const sum=weights.reduce((a,b)=>a+b,0);
    const parts=weights.map((weight,i)=>({i,units:Math.floor(units*weight/sum),rest:units*weight%sum}));
    const left=units-parts.reduce((total,row)=>total+row.units,0);
    for(const row of [...parts].sort((a,b)=>b.rest-a.rest).slice(0,left))row.units++;
    return parts.map(row=>row.units);
  }
  const sampleVariants=new WeakMap();
  function variantReport(r=report()){
    const sample=r?.metadata?.retailSample;
    if(!sample||selected!=='original')return r;
    if(sampleVariants.has(r))return sampleVariants.get(r);
    const {productId}=sample;
    // 历史交易只有商品日总量。沿用样品的规格名，不把另一个时段的销量拼到这张图。
    let variants=(window.FlowOriginalData?.records('variants',productId)||[])
      .filter(v=>!v.unspecified&&(v.color||v.size));
    if(!variants.length){
      const pick=demonstrationRandom('variants:'+productId);
      const pairs=[['black','grey'],['white','blue'],['grey','beige'],['black','navy']];
      variants=pairs[pick(pairs.length)].flatMap(color=>['standard','bundle'].map(size=>({
        id:'demo-variant:'+productId+':'+color+':'+size,productId,color,size,demo:true
      })));
    }
    const rows=variants.map(variant=>({variant,daily:[]}));
    for(const {date,units} of r.daily){
      const pick=demonstrationRandom(productId+':'+date);
      const parts=Number.isSafeInteger(units)&&units>=0?splitUnits(units,variants.map(()=>1+pick(12))):[];
      rows.forEach((row,i)=>row.daily.push({date,units:parts[i]??null}));
    }
    const result={variants:rows};
    sampleVariants.set(r,result);
    return result;
  }
  // 销量示例只在内存中展示，不写入店铺记录。
  function setExample(on){
    syncWorkspaceProduct();
    const product=catalog().find(p=>p.id===productId());
    if(!listings()||!product?.demo)return;
    stayOnStore=!on;
    if(!on){preview=null;selected='live';return;}
    preview??=buildExample(product);
    selected='example';
  }
  function retailIdentity(productId,sample){
    return {productId,sourceProductId:sample.id,sku:sample.sku,name:sample.name,
      displayName:displayPublicProduct(sample).name,assignment:'random'};
  }
  // 双平台共用一条商品日序列，按件数分配订单和金额。金额先换算成便士，合计时不丢分。
  function platformTrades(day,platform){
    const i=platform==='Amazon'?0:1;
    const ratio=52+demonstrationRandom('platform:'+day.date)(20);
    const weights=[ratio,100-ratio];
    const sales=splitUnits(day.units,weights), cancellations=splitUnits(day.cancelledUnits,weights);
    const share=(amount,counts)=>splitUnits(amount,counts[0]+counts[1]?counts:weights)[i];
    const revenue=share(Math.round(day.revenue*100),sales);
    const cancelled=share(Math.round(day.cancelledValue*100),cancellations);
    return {...day,units:sales[i],orders:share(day.orders,sales),revenue:revenue/100,
      cancelledUnits:cancellations[i],cancelledValue:cancelled/100,netRevenue:(revenue-cancelled)/100};
  }
  function exampleKeywordChange(row,product){
    if(row.platform!=='Amazon'||row.eventType!=='keyword-change')return row;
    const entry=window.FCproducts?.find(p=>'flow:'+p.id===product.id)||product;
    const facts=entry.facts;
    if(!facts?.en||!facts.spec)return row;
    const film=entry.sku==='FC-02' && /^([\d.]+)\s*×\s*([\d.]+) in$/.exec(facts.dims);
    const before=film?facts.en+', '+film[1]+' in wide':facts.en;
    const after=film?facts.en+', 23.6 in wide':facts.en+', '+facts.spec;
    const bullets=film?[film[2]+' in long. No adhesive required.']:[facts.spec];
    return {...row,market:'US',evidence:{
      reference:film?before+', '+bullets[0]:[facts.en,facts.spec,facts.material].filter(Boolean).join(' · '),
      before:{keywords:before,keywordsEn:before},
      after:{keywords:after,keywordsEn:after,title:after,bullets}
    }};
  }
  function exampleSplit(base,skus,end){
    // 模拟的父子标识只用于两次快照对照，不复用选品库中的竞品链接。
    const prefix='SIM'+String(demonstrationRandom(base.productId)(1000000)).padStart(6,'0');
    const children=skus.map(({id},i)=>({asin:prefix+(i+1),variantId:id}));
    const noticeAt=shift(end,-5)+'T09:00:00Z', parentAsin=prefix+'0';
    const detached=children[0];
    return {...base,id:'demo-split:'+base.productId,type:'variation',eventType:'variation-split',
      status:'unconfirmed',market:'US',noticeAt,variantId:detached.variantId,
      evidence:{
        before:{parentAsin,observedAt:shift(end,-12)+'T09:00:00Z',children},
        after:{parentAsin,observedAt:noticeAt,children:children.slice(1)},
        detached:[detached.asin]
      }};
  }
  function buildExample(product,prior){
    const sample=originalRetailSample(product.id);
    const retail=sample&&publicMeta();
    const end=retail?.defaultPeriod.end||prior?.metadata.period.end||new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
    const period=retail?.period||{start:shift(end,-89),end};
    const sites=storePlatform()?platformsFor(product):['Amazon'];
    // 在同一次查看中，下架某个平台不能把该平台的历史销量挪给另一个平台。
    const dual=prior?.dual||(listings().onPlatforms?.(product.id)||sites).length>1;
    const days=sample?publicDaily(sample.id,period.start,period.end):Array.from({length:90},(_,i)=>({date:shift(end,i-89)}));
    const trades=new Map(),variants=[],sales=[],activities=[],competitors=[];
    const notices=window.FlowOriginalData?.records('risks',product.id)||[];
    const risks=(notices.length?notices:demonstrationRecords('risks',product.id,end))
      .filter(row=>sites.includes(row.platform)).map(row=>exampleKeywordChange(row,product));
    for(const platform of sites){
      // 所有视图使用同一店铺、平台、商品的原始日序列，合计时直接合并，绝不另外抽样。
      const channel=platformCode(platform);
      const pick=demonstrationRandom(JSON.stringify([storeKey()+'.'+channel,product.id]));
      const base={productId:product.id,mode:'demo',demo:true,platform,store:listings().currentStore(),sourceType:'generated-demo'};
      const bottles=product.sku==='FC-13'||window.FCproducts?.some(p=>'flow:'+p.id===product.id&&p.sku==='FC-13');
      const sizes=bottles?['standard','bundle']:['M','L'];
      const colors=bottles?['grey','beige']:['black','grey'];
      const skus=colors.flatMap(color=>sizes.map(size=>({...base,color,size,id:'example:'+channel+':'+color+':'+size})));
      variants.push(...skus);
      if(platform==='Amazon')risks.push(exampleSplit(base,skus,end));
      const market=I()?.db()?.context?.market||'US';
      const observed=window.FlowMonitorPeers?.snapshot(product,{market,platform}).peers||[];
      // 活动绑定在固定商品 ID 上。竞品指标切换只会影响界面排序。
      const peers=observed.length?observed.map((peer,i)=>({...peer,...base,number:i+1})):
        [1,2,3].map(i=>{
          const number=i+(platform==='TikTok'?6:0);
          return {...base,id:'example-peer-'+number,number,name:'竞品 '+number,market,
            price:19.99-i*3,currency:'USD'};
        });
      competitors.push(...peers);
      for(const day of days){
        const {date}=day;
        const trade=sample&&(dual?platformTrades(day,platform):day);
        if(trade)trades.set(date,sites.length>1?day:trade);
        // 已匹配的样品沿用原版逐日交易，零销量也保留。仅无历史对应项的旧样品沿用原示例。
        const total=sample?trade.units:12+pick(7)+pick(7)+pick(7)+pick(7)+(date===shift(end,-5)||date===shift(end,-4)?16:0);
        const share=demonstrationRandom(JSON.stringify([base.store,product.id,platform,date]));
        const parts=splitUnits(total,skus.map((_,i)=>(i===0?7:2)+share(8)));
        skus.forEach((v,i)=>sales.push({...base,id:date+v.id,date,variantId:v.id,units:parts[i]}));
      }
      const offsets=platform==='TikTok'?[-25,-18,-15,-9,-8,-6,-4,-2]:[-27,-20,-16,-10,-7,-5,-3,-1];
      for(const [index,offset] of offsets.entries()){
        const peer=peers[[0,2,1,3,4,0,5,0][index]%peers.length];
        activities.push({...base,id:'example-activity-'+channel+'-'+index,competitorId:peer.id,competitor:peer.name,
          type:['coupon','limited','discount','creator'][index%4],start:shift(end,offset),end:shift(end,offset+1)});
      }
    }
    return {storeKey:storeKey(),dual,variants,sales,metrics:[],activities,competitors,risks,trades,
      view:{product:product.id,start:shift(end,-29),end,period:30,currency:'auto',...prior?.view,platform:storePlatform()||'all'},
      metadata:{...retail,id:'example',sourceKey:'example',mode:'demo',demo:true,period,
        ...(sample?{retailSample:retailIdentity(product.id,sample)}:{sourceName:L('商品示例','Product example')})}};
  }
  function variantTrend(report,filter={}){
    const rows=variantReport(report)?.variants||[];
    const variants=rows.map(row=>row.variant).filter(v=>v&&!v.unspecified&&(v.color||v.size));
    const colors=[...new Set(variants.map(v=>v.color).filter(Boolean))];
    const color=colors.includes(filter.color)?filter.color:'';
    const sizes=[...new Set(variants.filter(v=>!color||v.color===color).map(v=>v.size).filter(Boolean))];
    const size=sizes.includes(filter.size)?filter.size:'';
    const result={colors,sizes,color,size,daily:[]};
    if(!(color||size)||!report.daily?.length)return result;
    if(selected==='original'&&report.metadata?.retailSample){
      const matched=rows.filter(({variant:v})=>(!color||v.color===color)&&(!size||v.size===size));
      result.daily=report.daily.map(({date},i)=>({date,units:sum(matched.map(row=>row.daily[i]),'units')}));
      return result;
    }
    if(!window.FlowOriginalData?.aggregate)return result;
    const sales=records('sales');
    if(!sales.length)return result;
    const bag={sales,variants}, filters=options();
    // 用同一套订单行去重口径聚合。无记录时保留缺口，不用缺失值补零。
    const details=scopedReport(bag,{...filters,color,size});
    const total=new Map(report.daily.map(row=>[row.date,row.units]));
    result.daily=details.daily.map(({date,units})=>({date,units:known(units)&&known(total.get(date))&&units<=total.get(date)?units:null}));
    return result;
  }
  function variantShare(r,variantId,days=7){
    if(!variantId||!r?.daily?.length||!Number.isSafeInteger(days)||days<1||days>r.daily.length)return null;
    const filters=options(), id=filters.productId;
    if(!id || (r.metadata?.productId&&r.metadata.productId!==id))return null;
    const variants=variantReport(r)?.variants||[];
    const matches=variants.filter(row=>row.variant?.id===variantId&&row.variant.productId===id);
    if(matches.length!==1)return null;
    const {variant,daily}=matches[0];
    if(selected==='live'&&(!real(variant)||!real(r)))return null;
    if(listings()&&variant.store&&variant.store!==listings().currentStore())return null;
    const platform=platformName(variant.platform)||filters.platform;
    const splitPlatforms=filters.platform==='all'&&listedPlatforms().length>1;
    if((splitPlatforms&&platform==='all')||(filters.platform!=='all'&&platform!==filters.platform))return null;
    const end=filters.end;
    if(!validDate(end))return null;
    const start=shift(end,1-days);
    // 沿用趋势图的订单行去重规则。全平台显示时只计算风险所在平台的分母。
    let detail=daily, totalDaily=r.daily;
    if(!detail||splitPlatforms){
      const aggregate=window.FlowOriginalData?.aggregate;
      if(!aggregate)return null;
      const sales=records('sales').filter(row=>{
        const date=(row.date||row.start||'').slice(0,10);
        return row.productId===id&&(platform==='all'||row.platform===platform)&&date>=start&&date<=end;
      });
      if(!sales.length||sales.some(row=>row.complete===false))return null;
      const bag={sales,variants:[variant]};
      const params={...filters,platform,start,end};
      if(!detail)detail=aggregate(bag,{...params,variantId}).daily;
      if(splitPlatforms)totalDaily=aggregate(bag,params).daily;
    }
    // 要求每天都有明确数量，缺报与零销量分开处理。
    const windowRows=rows=>rows.filter(row=>row.date>=start&&row.date<=end);
    const totals=windowRows(totalDaily), matched=windowRows(detail);
    const complete=rows=>rows.length===days&&rows.every((row,i)=>
      row.date===shift(start,i)&&row.complete!==false&&Number.isSafeInteger(row.units)&&row.units>=0);
    if(!complete(totals)||!complete(matched)||matched.some((row,i)=>row.units>totals[i].units))return null;
    const units=sum(matched,'units'),total=sum(totals,'units');
    return total>0?{units,total,share:units/total*100,start,end}:null;
  }
  function records(kind,pid=productId()){
    init();
    if(listings()&&!catalog().some(p=>p.id===pid))return [];
    if(preview)return (preview[kind]||[]).filter(row=>row.productId===pid);
    if(selected==='live'&&!pid)return [];
    let rows=selected==='original'?(window.FlowOriginalData?.records(kind,pid)||[]):selected==='live'?liveRecords(kind):[];
    if(selected==='original'&&pid&&!rows.length&&['risks','activities'].includes(kind)&&originalRetailSample(pid)){
      rows=demonstrationRecords(kind,pid);
    }
    if(selected==='original'&&kind==='activities'&&rows.length){
      const subject=originalCatalog().find(p=>p.id===pid);
      const peers=window.FlowMonitorPeers?.snapshot(subject,{market:'US',platform:'all'}).peers||[];
      rows=rows.map(row=>{
        // 仅为旧演示里的编号占位符指定同平台的展示行，真实活动只按竞品 ID 匹配。
        const n=/^(?:Demo competitor|竞品)\s*(\d+)$/i.exec(row.competitor)?.[1];
        const peer=row.demo&&n&&peers.filter(p=>p.platform===row.platform)[Number(n)-1];
        return peer?{...row,competitorId:peer.id,competitor:peer.name,competitorEn:peer.title}:row;
      });
    }
    const product=selected==='live'?(I()?.catalog()||[]).find(p=>p.id===pid):null;
    return rows.filter(r=>{
      if(!pid||pid==='all'||r.productId===pid)return true;
      if(r.productId)return false;
      if(selected==='live'&&kind==='risks'){const store=r.storeId||r.store;return !!store&&store===(product?.storeId||product?.store);}
      return !r.productId;
    });
  }
  function catalog(){
    init();
    if(listings())return listings().listedProducts();
    if(selected==='original')return originalCatalog();
    if(selected==='public')return [{id:'all',name:'全部商品',sku:''},...publicSnapshot().products.map(displayPublicProduct)];
    const knownIds=new Set([...liveRecords('sales'),...liveRecords('metrics')].map(r=>r.productId));
    return (I()?.catalog()||[]).filter(p=>!p.demo||knownIds.has(p.id));
  }
  async function selectProduct(id){
    if(!catalog().some(p=>p.id===id))return;
    if(selected==='live'||listings()){
      if(I().select(id)===false)return;
      M().state.product=id;
      if(listings())syncWorkspaceProduct();
      I().show('monitor',I().engine);
      return;
    }
    if(selected==='original'){
      if(I()?.catalog().some(p=>p.id===id) && I().select(id)===false)return;
      views.original.workspaceAnchor=I()?.current()?.id || null;
      I()?.refreshStudioContext?.();
    }
    views[selected].product=id;persist();
  }
  async function setView(change){
    const m=meta();
    let v=state();
    if(hasRetailSample()){
      const {start,end,period,...filters}=change;
      Object.assign(views.original,filters);
      v=views.originalRetail;
      change={start:start??v.start,end:end??v.end,period:period??v.period};
    }
    Object.assign(v,change);
    if(storePlatform())v.platform=storePlatform();
    if(m.period){v.start=v.start<m.period.start?m.period.start:v.start;v.end=v.end>m.period.end?m.period.end:v.end;if(v.start>v.end)Object.assign(v,m.defaultPeriod||m.period);}
    if(preview)return;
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
  function retailSummary(daily){
    const summary={visits:null,refundAmount:null};
    for(const key of ['units','orders','cancelledUnits'])summary[key]=sum(daily,key);
    for(const key of ['revenue','cancelledValue','netRevenue'])summary[key]=publicMoneySum(daily,key);
    return summary;
  }
  function publicReport(options={}){
    if(!publicFiltersSupported(options))return null;
    const m=publicMeta(),requestedPeriod={start:options.start??m.period.start,end:options.end??m.period.end};
    const daily=publicDaily(options.productId,requestedPeriod.start,requestedPeriod.end);
    if(!daily.length)return null;
    const period={start:daily[0].date,end:daily.at(-1).date},periodClipped=period.start!==requestedPeriod.start||period.end!==requestedPeriod.end;
    const summary=retailSummary(daily);
    return {metadata:{...m,mode:'public',demo:false,sourcePeriod:m.period,requestedPeriod,period,periodClipped,currencies:['GBP'],sources:['UCI Online Retail'],completeCalendar:daily.length===Math.round((Date.parse(period.end)-Date.parse(period.start))/DAY)+1,completeRequestedPeriod:!periodClipped,updatedAt:m.lastObservation||null},summary,daily,currencies:['GBP'],variants:[],parentMetrics:[],anomalies:[],scopeSelectionRequired:false};
  }
  function options(){const v=state();return {productId:productId(),start:v.start,end:v.end,platform:v.platform||'all',currency:v.currency||'auto'};}
  function scopedReport(bag,params){
    const aggregate=window.FlowOriginalData.aggregate;
    const report=aggregate(bag,params);
    if(storePlatform()!=='all')return report;
    const sites=listedPlatforms();
    if(!sites.length)return report;
    // 逐平台先做订单去重及父商品、规格的取数选择，再对齐自然日。
    // 例如 Amazon 有 SKU 明细而 TikTok 只有商品日报时，不能因 SKU 优先而丢掉后者。
    const parts=sites.map(platform=>sites.length===1?report:aggregate(bag,{...params,platform}));
    report.metadata.platforms=sites.map((platform,i)=>({
      platform,units:parts[i].summary.units,days:parts[i].daily.filter(d=>known(d.units)).length
    }));
    if(parts.length===1)return report;
    const merge=(target,rows)=>{
      const fields=['units','orders','visits','impressions','adClicks','returns'];
      if(report.currencies.length===1)fields.push('revenue','storeRevenue','netRevenue','refundAmount','adSpend','spend','attributedRevenue');
      for(const k of fields){
        const observed=rows.filter(row=>known(row[k]));
        target[k]=observed.length?sum(observed,k):null;
      }
    };
    merge(report.summary,parts.map(part=>part.summary));
    report.daily.forEach((day,i)=>merge(day,parts.map(part=>part.daily[i])));
    return report;
  }
  function localLiveReport(){
    if(selected!=='live')return null;
    const pid=productId();if(!pid)return null;
    const bag={};for(const kind of ['sales','variants','inventory','metrics','activities','risks'])bag[kind]=liveRecords(kind);
    // Catalog examples can be reused as identifiers by genuine manual records.
    // Pass identity/store lookup only; keep the original catalog flags untouched.
    bag.products=catalog().map(p=>({id:p.id,store:p.store,storeId:p.storeId}));
    if(!bag.sales.some(r=>r.productId===pid)&&!bag.metrics.some(r=>r.productId===pid))return null;
    if(window.FlowOriginalData?.aggregate)return scopedReport(bag,{...options(),productId:pid,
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
    init();
    if(preview){
      if(!productId())return null;
      const params=options(), key=JSON.stringify(params);
      if(preview.last?.key!==key){
        const result=scopedReport(preview,{...params,metadata:preview.metadata});
        if(preview.trades.size){
          const daily=result.daily.map(row=>preview.trades.get(row.date));
          Object.assign(result,{daily,summary:retailSummary(daily),currencies:['GBP']});
          Object.assign(result.metadata,{retailSample:preview.metadata.retailSample,currencies:['GBP']});
        }
        preview.last={key,report:result};
      }
      return preview.last.report;
    }
    if(selected==='live'){
      const id=productId();
      if(!id)return null;
      const remote=C()?.currentReport();
      const current=catalog().find(p=>p.id===id);
      const storeId=remote?.metadata?.storeKey || remote?.metadata?.storeId || remote?.metadata?.store;
      const samePlatform=!storePlatform() || (storePlatform()!=='all'&&platformName(remote?.metadata?.platform)===storePlatform());
      const compatible=!listings() || (samePlatform && (!remote?.metadata?.productId||remote.metadata.productId===id)
        && (storeId?[current?.storeKey,current?.storeId,current?.store].includes(storeId):!current?.demo&&I()?.catalog().some(p=>p.id===id&&p.store===current?.store)));
      if(compatible&&reportHasValues(remote))return remote;
      return localLiveReport() || (compatible&&remote) || null;
    }
    const params=options(),key=JSON.stringify([selected,params]);if(reportCache.has(key))return reportCache.get(key);
    const sample=selected==='original'?originalRetailSample(params.productId):null;
    let result;
    if(sample){
      result=publicReport({productId:sample.id,start:params.start,end:params.end});
      if(result)result.metadata.retailSample=retailIdentity(params.productId,sample);
    }else if(selected==='original'){
      if(!window.FlowOriginalData?.products().some(p=>p.id===params.productId))return null;
      result=window.FlowOriginalData.report(params);
    }else{
      result=publicReport(params);
    }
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
  async function refresh(){
    reportCache.clear();rankingCache.clear();
    if(preview)preview.last=null;
    if(selected==='live')await C()?.refresh();
  }
  function analyze(){
    const r=report(),v=state(),daily=(r?.daily||[]).map(row=>({...row}));
    const publicTrades=selected==='public'||Boolean(r?.metadata?.retailSample);
    if(!daily.length)return null;
    const prefs=selected==='live'?O()?.data()?.nativeBackend?.monitorPreferences:null;
    const days=Number.isInteger(prefs?.windowDays)&&prefs.windowDays>=1&&prefs.windowDays<=365?prefs.windowDays:7;
    const threshold=prefs?.dropThreshold>0&&prefs.dropThreshold<=100?prefs.dropThreshold:30;
    const beforeStart=shift(v.end,1-2*days),split=shift(v.end,1-days),recent=daily.filter(x=>x.date>=split&&x.date<=v.end),prior=daily.filter(x=>x.date>=beforeStart&&x.date<split);
    const result={productId:productId(),source:selected,mode:selected==='live'?'live':publicTrades?'public':'demo',demo:!publicTrades&&(selected==='original'||selected==='example'),period:{start:v.start,end:v.end},at:r.metadata?.updatedAt||null,anomalies:[],recommendations:[],checks:[]};
    if(recent.length!==days||prior.length!==days||new Set([...prior,...recent].map(r=>r.date)).size!==days*2){result.conclusion=L('当前期间不足 '+(2*days)+' 个完整交易日','This period has fewer than '+(2*days)+' complete trading days.');return result;}
    const metricKeys=['units','orders','revenue'];
    const extra=metricRows();
    if(extra.length){const visits=new Map();for(const row of extra){const day=row.date||row.start;if((row.start||day)!==(row.end||day))continue;const group=visits.get(day)||[];group.push(row);visits.set(day,group);}for(const row of daily){if(visits.has(row.date))row.visits=sum(visits.get(row.date),'visits');}if(daily.some(row=>known(row.visits)))metricKeys.push('visits');}
    for(const metric of metricKeys){const total=publicTrades&&metric==='revenue'?publicMoneySum:sum,current=total(recent,metric),baseline=total(prior,metric);result.anomalies.push({metric,current,baseline,dropPercent:known(current)&&baseline>0?(baseline-current)/baseline*100:null,status:known(current)&&baseline>0&&current<baseline*(1-threshold/100)?'drop':'observed',period:{start:split,end:v.end},baselinePeriod:{start:beforeStart,end:shift(split,-1)}});}
    const u=result.anomalies.find(a=>a.metric==='units');
    if(!known(u?.current)||!known(u?.baseline)||u.baseline===0){result.conclusion=L('销量基准不足，暂不计算涨跌','There is not enough baseline sales data to calculate a change.');return result;}
    else{const change=(u.current-u.baseline)/u.baseline*100;const percent=Math.abs(change).toFixed(1)+'%';
      result.conclusion=L(`${r.metadata.retailSample?'UCI 历史销量 · ':''}近 ${days} 天销量 ${percent} ${change<0?'下降':'增长'}`,
        `${r.metadata.retailSample?'UCI historical sales · ':''}Units sold ${change<0?'decreased':'increased'} ${percent} over the last ${days} days.`);}
    const concurrent=records('activities').filter(a=>a.start&&a.end&&a.start.slice(0,10)<=v.end&&a.end.slice(0,10)>=split);
    if(publicTrades)result.recommendations=[{text:L('对照相邻时段的开票件数和冲销记录，核查这次变化。','Compare invoiced units and cancellations with the adjacent period to check this change.')}];
    else if(u?.status==='drop')result.recommendations=[{text:L('先检查销量下降的颜色与尺码，再核对可售库存。','Check which colors and sizes saw lower sales, then review available stock.')},{text:concurrent.length?L('同期存在竞品活动，可结合商品价格继续核对。','Competitor promotions overlapped this period. Compare the listing prices as well.'):L('核对同期竞品活动及商品链接变更。','Check competitor promotions and listing changes during the same period.')}];
    else result.recommendations=[{text:L('继续观察表现稳定的颜色与尺码，并关注库存变化。','Keep tracking the colors and sizes with steady sales and monitor stock changes.')}];
    return result;
  }
  return {listedPlatforms,setExample,variantTrend,variantShare,productLabel,variantReport,localLiveReport,syncWorkspaceProduct,init,source,meta,state,productId,catalog,records,report,metricRows,rankings,status,chooseSource,selectProduct,setView,refresh,analyze,options,sum,publicReport,publicDaily};
}
