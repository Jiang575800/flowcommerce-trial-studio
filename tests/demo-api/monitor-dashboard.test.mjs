import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {createContext, Script, runInContext} from 'node:vm';
import {composeMonitor} from '../../frontend/monitor/compose.mjs';
import {installMonitorAdapter} from '../../frontend/v0.5.0/backend-adapters.mjs';
import {createSite} from '../../routes.js';

const read = path => readFile(new URL('../../frontend/' + path, import.meta.url), 'utf8');
for (const path of ['FlowCommerce-最新版-2026-12-05.html', 'v0.5.0/FlowCommerce(2).html']) {
  test(path + ' preserves selection and replaces only legacy monitoring', async () => {
    const source = await read(path);
    const html = await composeMonitor(source);
    const selection = source.slice(source.indexOf('function usesSelectionRecommendations'), source.indexOf('window.MonitorV3='));
    assert.ok(selection.length > 1000 && html.includes(selection));
    assert.equal(html.split('window.MonitorConnect=').length, 2);
    assert.ok(!html.includes('/* Monitoring binding only:'));
    assert.ok(html.includes('id="fc-monitor-production"'));
    for (const [,script] of html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) new Script(script);
    await assert.rejects(composeMonitor(source.replace('window.MonitorDemo=', 'window.Other=')));
  });
}

async function dashboard() {
  const product = {id:'shop-1',name:'Shop'};
  const data = {sales:[],risks:[],variants:[],monitoring:{state:{demo:{},live:{}}}};
  const db = {reports:[],context:{market:'US'}};
  const context = createContext({
    structuredClone, URL, document:{addEventListener(){}},
    Operations:{data:()=>data,tx:async fn=>fn(data)},
    Integration:{catalog:()=>[product],current:()=>product,db:()=>db},
    MonitorV3:{state:{product:product.id,platform:'all',currency:'auto',start:'2026-01-01',end:'2026-01-14'}},
  });
  context.window = context;
  const shell = await composeMonitor(await read('FlowCommerce-最新版-2026-12-05.html'));
  const state = context.MonitorV3.state;
  runInContext(shell.match(/window\.MonitorV3=[\s\S]*?(?=<\/script>)/)[0],context);
  Object.assign(context.MonitorV3.state,state);
  for (const [,name,code] of shell.matchAll(/<script data-monitor="([^"]+)">([\s\S]*?)<\/script>/g)) {
    if (name === 'monitor-connect.js') break;
    runInContext(code,context);
  }
  return {context,data,db,model:context.FlowMonitorData,page:context.FlowMonitorSurface};
}

test('embedded example and UCI source totals, filters, chart output and privacy', async () => {
  const {context,model,page,data} = await dashboard();
  const example = context.FlowOriginalData.report();
  assert.deepEqual([example.summary.units,example.summary.orders,example.summary.revenue,example.summary.visits,example.variants.length],
    [994,166,20844.6,7504,12]);
  assert.match(page.html(), /data-fc-active-source="original"/);
  model.chooseSource('public');
  const r = model.report();
  assert.deepEqual([r.summary.units,r.summary.orders,r.summary.revenue,r.summary.cancelledUnits,r.summary.cancelledValue,r.summary.netRevenue],
    [750081,2751,1457742.24,12332,25010.54,1432731.70]);
  assert.equal(r.summary.visits,null);
  assert.equal(model.rankings().length,3914);
  assert.match(page.html(), /data-fc-peer-area/);
  assert.doesNotMatch(page.html(), /data-public-product-id|公开商品排行/);
  assert.match(page.html(), /CC BY 4.0/);
  assert.match(page.modelButton(r), /data-fc-model/);
  assert.equal(model.analyze().anomalies.length,3);
  assert.doesNotMatch(JSON.stringify(context.FlowPublicSnapshot), /"(CustomerID|InvoiceNo)"\s*:/i);
  for (const filter of [{currency:'USD'},{platform:'Amazon'},{productId:'unknown'},{start:'2012-01-01'}]) {
    assert.equal(model.publicReport({...model.options(),...filter}),null);
  }
  const first = model.rankings()[0];
  await model.selectProduct(first.id);
  assert.equal(model.report().summary.units,first.units);
  await model.setView({start:'2011-11-25'});
  assert.equal(model.analyze().anomalies.length,0);
  model.chooseSource('original');
  assert.equal(model.report().metadata.retailSample.productId,'trial:shirt');
  assert.equal(model.variantReport().variants.length,12);
  model.chooseSource('public');
  assert.equal(model.state().start,'2011-11-25');
  assert.equal(model.productId(),first.id);
  model.chooseSource('live');
  assert.equal(model.report(),null);
  assert.deepEqual(data.monitoring.state.live,{});
  assert.deepEqual(data.sales,[]);
});

test('local adapter isolates marketplace, historical and demo rows and detects declines', async () => {
  const {model,db,context,page} = await dashboard();
  model.chooseSource('live');
  const adapter = installMonitorAdapter(context,{}, {});
  for (let i=1;i<=14;i++) {
    const date = '2026-01-' + String(i).padStart(2,'0');
    const row = {productId:'shop-1',date,start:date,end:date,platform:'Amazon',currency:'USD',market:'US',units:i>7?3:10};
    db.reports.push(row,{...row,demo:true},{...row,mode:'public'},{...row,market:'GB'});
  }
  const report = await adapter.monitor('report',{mode:'live'});
  assert.equal(report.summary.units,91);
  assert.match(page.html(), /data-fc-active-source="live"/);
  const result = await adapter.monitor('diagnose',{mode:'live'});
  assert.equal(result.anomalies[0].status,'drop');
  assert.equal(result.anomalies[0].dropPercent,70);
  db.reports.shift();
  assert.doesNotMatch(page.modelButton(model.report()), /data-fc-model/);
  assert.equal(model.analyze().anomalies[0].dropPercent,null);
});

test('same-origin diagnosis validates aggregate input and holds out the target', async () => {
  const site = createSite('');
  const post = (body,origin='http://localhost',method='POST') => site.fetch(new Request('http://localhost/api/monitor/diagnose',{
    method,headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(body),
  }));
  const units = Array(14).fill(5);
  assert.equal((await (await post({units})).json()).data.unusual,false);
  units[13] = 55;
  const response = await post({units});
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.deepEqual((await response.json()).data,{method:'knn-3',historyDays:13,score:50,threshold:0,unusual:true});
  assert.equal((await post({units},'https://elsewhere.example')).status,403);
  assert.equal((await post(undefined,undefined,'GET')).status,405);
  for (const invalid of [null,{units:[]},{units:Array(91).fill(1)},{units:[...units,null]},{units,customer:'x'}]) {
    assert.equal((await post(invalid)).status,400);
  }
});

test('public report API and dashboard share filters and penny-accurate results', async () => {
  const {model} = await dashboard();
  model.chooseSource('public');
  const site = createSite('');
  const post = body => site.fetch(new Request('http://localhost/api/monitor/report', {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)
  }));
  const filters = {mode:'public',...model.options()};
  const response = await post(filters);
  assert.equal(response.status,200);
  assert.deepEqual((await response.json()).data,JSON.parse(JSON.stringify(model.report())));
  for (const change of [{mode:'live'},{productId:'missing'},{start:'2011-02-30'},{currency:'USD'},{sales:[]}]) {
    assert.equal((await post({...filters,...change})).status,400);
  }
});

test('both connection paths mount without a store, preserving archived state and navigation', async () => {
  for (const withAdapter of [false,true]) {
    const {context,data} = await dashboard();
    const archive = {mode:'demo',id:'demo:old'};
    data.monitoring.state.live.sales = [archive];
    const I = context.Integration;
    I.route='research';
    I.roots={};
    Object.assign(context,{
      location:{protocol:'http:'},setInterval(){},ProductUI:{esc:String},
      OperationsUI:{L:x=>x,mount(){}}, UnifiedSelect:{enhance(){}},
    });
    context.document.querySelector=()=>null;
    context.document.body={classList:{toggle(){}}};
    if (withAdapter) {
      context.FlowConnectionReady=Promise.resolve();
      context.FlowServiceAdapter=installMonitorAdapter(context,{}, {});
    }
    for (const file of ['empty-state','monitor-connect','initialize']) {
      runInContext(await read('monitor/'+file+'.js'),context);
    }
    await new Promise(resolve=>setImmediate(resolve));
    assert.equal(context.MonitorConnect.status().initialized,true);
    assert.equal(context.MonitorConnect.status().error,'');
    assert.equal(I.route,'research');
    assert.equal(context.MonitorConnect.records('sales').length,0);
    assert.deepEqual(data.monitoring.state.live.sales,[archive]);
    I.route='monitor';
    assert.match(context.MonitorConnect.html(),/监控概览/);
  }
});

test('公网监控资料就绪后才允许切换数据来源', async () => {
  const {context,model,page} = await dashboard();
  context.FCStaticDemo = true;
  context.FlowMonitorData = undefined;
  assert.match(page.html(), /<select data-fc-source[^>]* disabled><option>监控数据尚未就绪<\/option>/);

  context.FlowMonitorData = model;
  assert.match(page.html(), /<select data-fc-source aria-label="数据来源">/);
  assert.match(page.html(), /<option value="public"[^>]*>公开零售数据<\/option>/);
});

test('公开商品按原编号显示译名，活动复盘在筛选后展示三周真实交易', async () => {
  const {context,model,page} = await dashboard();
  context.FCStaticDemo = true;
  context.FlowPublicRetailLabels = JSON.parse(await readFile(
    new URL('../../static-demo/retail-names-zh.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(page.html(), /fc-activity-review-title|原文件内置样例/);
  model.chooseSource('public');
  assert.equal(model.catalog().length, 3915);
  const rabbit = model.rankings().find(item => item.sku === '23084');
  assert.equal(rabbit.name, '兔子小夜灯');
  assert.equal(rabbit.originalName, 'RABBIT NIGHT LIGHT');
  assert.equal(context.FlowPublicSnapshot.products.find(item => item.sku === '23084').name, rabbit.originalName);
  const html = page.html();
  const filters = html.indexOf('class="fc-filters"');
  const review = html.indexOf('class="fc-card fc-public-activity"');
  const kpis = html.indexOf('class="fc-kpis"');
  assert.ok(filters >= 0 && filters < review && review < kpis);
  const card = html.slice(review, kpis);
  assert.match(card, /<h2 id="fc-activity-review-title">活动复盘<\/h2>/);
  assert.match(card, /UCI Online Retail/);
  assert.match(card, /观察周较前 7 天增长 6\.3%/);
  for (const date of ['2011-11-03','2011-11-09','2011-11-10','2011-11-16','2011-11-17','2011-11-23']) {
    assert.ok(card.includes('datetime="' + date + '"'), date);
  }
  assert.match(html, /fc-public-activity-band/);
  assert.doesNotMatch(html, /演示标记|预设演示|演示活动|活动复盘示例|节前组合优惠/);
  assert.equal(model.records('activities').length, 0);
  await model.setView({start:'2011-11-10', end:'2011-11-16'});
  assert.match(page.html(), /对比数据不足/);
  assert.doesNotMatch(page.html(), /观察周较前 7 天增长/);
  for (const source of ['original','live']) {
    model.chooseSource(source);
    assert.doesNotMatch(page.html(), /fc-activity-review-title|fc-public-activity-band/);
  }
  context.FCStaticDemo = false;
  model.chooseSource('public');
  assert.match(page.html(), /fc-activity-review-title/);
});

test('竞品随工作台商品和平台隔离，公开历史交易不会变成商家竞品销量', async () => {
  const {context,model,page} = await dashboard();
  const peers=context.FlowMonitorPeers;
  runInContext(await readFile(new URL('../../studio/catalog.js',import.meta.url),'utf8'),context);
  const samples=context.FCproducts.map(p=>({id:'flow:'+p.id,flowId:p.id,name:p.name,demo:true}));
  const merchant={id:'flow:merchant',flowId:'merchant',demo:false,name:'自有商品',platformProductIds:{Amazon:context.FCproducts[0].asin}};
  let active=samples[0];
  context.Integration.catalog=()=>[...samples,merchant];
  context.Integration.current=()=>active;
  context.Integration.select=id=>{active=context.Integration.catalog().find(p=>p.id===id);return !!active;};
  for(const p of [...samples,...context.FlowOriginalData.products()]){
    const snapshot=peers.snapshot(p,{market:'US',platform:'all'});
    assert.equal(snapshot.peers.length,6,p.name);
    assert.equal(new Set(snapshot.peers.map(r=>r.id)).size,6);
    assert.ok(snapshot.peers.every(row=>row.market==='US' && row.platform==='Amazon' && row.asOf==='2023-09'));
    assert.equal(peers.snapshot(p,{market:'SG',platform:'all'}).peers.length,0);
    assert.equal(peers.snapshot(p,{market:'US',platform:'TikTok'}).peers.length,0);
  }
  let html=page.html();
  assert.equal(model.productId(),samples[0].id);
  assert.match(html,/2023-09/);
  assert.match(html,/amazon\.com\/dp\//);
  const firstReport=model.report();
  const seen=new Set();
  for(const product of [...samples,...context.FlowOriginalData.products()]){
    await model.selectProduct(product.id);
    const report=model.report();
    const sample=report?.metadata.retailSample;
    assert.ok(sample,product.id);
    assert.equal(sample.productId,product.id);
    assert.equal(report.currencies[0],'GBP');
    assert.deepEqual(report.daily,model.publicReport({productId:sample.sourceProductId,start:'2011-11-01',end:'2011-11-30'}).daily);
    assert.ok(report.daily.filter(row=>row.orders>0).length>=14);
    const rendered=page.html();
    assert.match(rendered,/data-fc-active-source="original"/);
    assert.doesNotMatch(rendered,/随机交易样本|fc-random-retail-note/);
    assert.match(rendered,/风险监控/);
    assert.match(rendered,/变化分析/);
    assert.doesNotMatch(rendered,/商品规格表现|原快照活动记录|fc-heatmap|fc-timeline-row|data-fc-activity-type/);
    assert.match(rendered,/fc-trend-card.*data-fc-variant="color".*data-fc-variant="size".*data-fc-series="total"/s);
    assert.match(rendered,/fc-peer-track.*fc-peer-activity-list.*data-fc-peer-activity/s);
    assert.ok(model.records('risks').length);
    assert.ok(model.records('activities').length);
    assert.ok(model.variantReport().variants.length);
    const comparison=model.analyze();
    assert.equal(comparison.mode,'public');
    const lastWeek=report.daily.slice(-7).reduce((sum,row)=>sum+row.units,0);
    assert.equal(comparison.anomalies.find(row=>row.metric==='units').current,lastWeek);
    assert.match(rendered,/fc-transaction-card/);
    assert.match(rendered,/fc-trend-plot/);
    assert.ok(rendered.indexOf('fc-trend-plot') < rendered.indexOf('data-fc-peer-area'));
    const expectedPeers=peers.snapshot(product,{market:'US',platform:'all'}).peers;
    assert.ok(expectedPeers.every(peer=>rendered.includes(peer.sourceUrl)));
    assert.doesNotMatch(rendered,/fc-activity-review-title|商品交易图表|value="reference"/);
    seen.add(sample.sourceProductId);
  }
  assert.equal(seen.size,38);
  await model.selectProduct(samples[0].id);
  assert.deepEqual(model.report(),firstReport);
  await model.setView({start:'2011-11-24',period:7,platform:'Amazon'});
  assert.deepEqual(model.report().daily,firstReport.daily.slice(-7));
  await model.refresh();
  assert.deepEqual(model.report().daily,firstReport.daily.slice(-7));
  await model.selectProduct(samples[1].id);
  assert.equal(active.id,samples[1].id);
  const firstPeer=peers.snapshot(samples[0],{market:'US',platform:'all'}).peers[0];
  assert.ok(!page.html().includes(firstPeer.sourceUrl));
  await model.selectProduct('trial:shirt');
  assert.equal(model.report().metadata.retailSample.productId,'trial:shirt');
  assert.equal(model.records('risks')[0].id,'demo-risk:shirt-keywords');
  assert.equal(model.variantReport().variants.length,12);
  assert.equal(model.state().start,'2011-11-24');
  assert.match(page.html(),/宽松棉 T 恤/);
  assert.equal(model.productId(),'trial:shirt','archived selection persists across a redraw');
  await model.setView({platform:'TikTok'});
  assert.match(page.html(),/data-fc-peer-reference="us"/);
  const ref=peers.snapshot(samples[1],{market:'SG',platform:'TikTok',usReference:true});
  assert.equal(ref.peers.length,6);
  assert.equal(ref.requestedScope.market,'SG');
  assert.equal(ref.market,'US');
  model.chooseSource('public');
  assert.equal(model.state().start,'2011-11-01');
  assert.equal(model.report().metadata.retailSample,undefined);
  assert.doesNotMatch(page.html(),/商品规格表现|原快照活动记录|风险监控/);
  await model.selectProduct(model.catalog()[1].id);
  html=page.html();
  assert.match(html,/历史交易商品/);
  assert.match(html,/data-fc-peer-subject/);
  assert.match(html,new RegExp(peers.snapshot(samples[1],{market:'US',platform:'all'}).peers[0].id));
  assert.doesNotMatch(html,/公开商品排行|data-public-product-id/);
  active=merchant;
  assert.doesNotMatch(page.html(),/amazon\.com\/dp\//,'uncurated merchant never inherits a sample by ASIN');
  const live=peers.snapshot(merchant,{market:'US',verified:[
    {id:'shop-peer',name:'已核实竞品',productId:merchant.id,market:'US',platform:'Amazon',decision:'confirmed',price:0,currency:'USD'},
    {id:'wrong',name:'其他商品竞品',productId:'n/a',market:'US',platform:'Amazon',decision:'confirmed'}
  ]});
  assert.equal(live.peers.length,1);assert.equal(live.peers[0].price,0);
});

test('监控清单以当前店铺为准，切店、下架、自有销量和模拟示例互相隔离',async()=>{
  const {context,model,page,data}=await dashboard();
  const p={id:'flow:bag',name:'双肩包',demo:true}, other={id:'flow:cup',name:'水杯',demo:true};
  let active=other, store='甲店', listed=[];
  Object.assign(context.Integration,{
    catalog:()=>[p,other],
    current:()=>active,
    select:id=>{active=[p,other].find(item=>item.id===id);return !!active;},
    show(){},
  });
  context.FCStoreListings={listedProducts:()=>listed.map(item=>({...item,store})),currentStore:()=>store};
  assert.match(page.html(),/当前店铺暂无已上架商品.*去上架商品/s);
  assert.equal(model.productId(),null);
  assert.equal(model.report(),null);
  listed=[p];
  let html=page.html();
  assert.match(html,/双肩包/);
  assert.doesNotMatch(html,/水杯|UCI|<select data-fc-source|trial:shirt|data-fc-series=/);
  assert.equal(model.productId(),p.id);
  await model.selectProduct(other.id);
  assert.equal(model.productId(),p.id);
  model.chooseSource('public');
  assert.equal(model.source(),'live');
  data.sales=[{id:'sale1',productId:p.id,store:'甲店',date:'2026-01-01',units:3,variantId:'sku1'},
    {id:'sale2',productId:p.id,store:'甲店',date:'2026-01-01',units:6,variantId:'sku2'},
    {id:'sale3',productId:p.id,store:'乙店',date:'2026-01-01',units:45,variantId:'sku2'}];
  data.variants=[{id:'sku1',productId:p.id,store:'甲店',size:'M',color:'black'},
    {id:'sku2',productId:p.id,store:'甲店',size:'S',color:'black'}];
  assert.equal(model.report().summary.units,9);
  assert.equal(model.variantTrend(model.report(),{color:'black',size:'M'}).daily[0].units,3);
  assert.equal(model.variantTrend(model.report(),{size:'M'}).daily[1].units,null);
  const saved=JSON.stringify(data);
  model.setExample(true);
  html=page.html();
  assert.doesNotMatch(html,/模拟数据|模拟示例|模拟活动|商品规格表现|fc-example-totals/);
  assert.match(html,/data-fc-example aria-pressed="true"/);
  assert.match(html,/data-fc-series="total".*data-fc-series="variant"/s);
  assert.match(html,/data-fc-variant="color".*data-fc-variant="size"/s);
  assert.match(html,/演示竞品 01.*#01-01.*#01-02.*#01-03.*#01-04.*演示竞品 02/s);
  assert.match(html,/<small class="fc-peer-activity-list">/);
  assert.doesNotMatch(html,/UCI|fc-timeline-row|fc-heatmap/);
  assert.match(html,/data-fc-refresh.*fc-kpis.*风险监控.*data-fc-export/s);
  const r=model.report();
  const filter=(color,size)=>model.variantTrend(r,{color,size}).daily;
  const black=filter('black'), grey=filter('grey'), m=filter('','M'), l=filter('','L');
  const blackM=filter('black','M'), blackL=filter('black','L'), greyM=filter('grey','M'), greyL=filter('grey','L');
  assert.equal(r.daily.length,30);
  for(const [i,day] of r.daily.entries()){
    assert.equal(day.units,black[i].units+grey[i].units);
    assert.equal(day.units,m[i].units+l[i].units);
    assert.equal(blackM[i].units+blackL[i].units,black[i].units);
    assert.equal(greyM[i].units+greyL[i].units,grey[i].units);
    assert.equal(blackM[i].units+greyM[i].units,m[i].units);
  }
  const {end}=model.state();
  await model.setView({start:end,end,period:0});
  assert.equal(model.report().daily.length,1);
  assert.doesNotMatch(page.html(),/example-activity-amazon-0"/);
  assert.equal(JSON.stringify(data),saved);
  model.setExample(false);
  assert.equal(model.report().summary.units,9);
  model.setExample(true);
  store='乙店';
  assert.doesNotMatch(page.html(),/data-fc-example aria-pressed="true"|演示竞品/);
  assert.equal(model.report().summary.units,45);
  listed=[p,other];
  await model.selectProduct(other.id);
  assert.equal(model.productId(),other.id);
  assert.equal(model.report(),null);
  listed=[p];
  assert.match(page.html(),/双肩包/);
  assert.equal(model.productId(),p.id);
  listed=[];
  assert.match(page.html(),/当前店铺暂无已上架商品/);
  assert.equal(model.report(),null);
});

test('竞品活动按商品、竞品 ID 与平台匹配，时间排序独立于竞品价格排序',async()=>{
  const {context}=await dashboard();
  const subject={id:'p',name:'样品'}, base={productId:'p',platform:'Amazon',market:'US',decision:'confirmed'};
  const verified=[{...base,id:'c1',asin:'ASIN1',name:'商家甲',currency:'USD',price:1},{...base,id:'c2',name:'商家乙',currency:'USD',price:4}];
  const row={...base,competitorId:'c1',type:'coupon',start:'2026-12-01'};
  const activities=[{...row,id:'a2',start:'2026-12-03',type:'discount'},{...row,id:'a1'},
    {...row,id:'wrong-store',productId:'q'},{...row,id:'wrong-channel',platform:'TikTok'},
    {...row,id:'wrong-peer',competitorId:'c3'}];
  const html=context.FlowMonitorPeers.render({subject,verified,market:'US',platform:'all',activities,metric:'price'});
  assert.match(html,/商家乙.*商家甲.*#01-01.*2026-12-01.*优惠券.*#01-02.*2026-12-03.*折扣/s);
  assert.doesNotMatch(html,/wrong-|fc-timeline-row/);
});

test('同店同款切换 Amazon 和 TikTok Shop，保留筛选并隔离销量与竞品',async()=>{
  const {context,model,page,data}=await dashboard();
  runInContext(await readFile(new URL('../../studio/catalog.js',import.meta.url),'utf8'),context);
  const first=context.FCproducts[0];
  const product={id:'flow:'+first.id,flowId:first.id,name:first.name,demo:true,store:'Maple & Loom',storeKey:'A'};
  let platform='amazon';
  Object.assign(context.Integration,{catalog:()=>[product],current:()=>product});
  context.FCStoreListings={listedProducts:()=>[product],storeKey:()=>product.storeKey,currentStore:()=>product.store,
    onPlatforms:()=>['amazon','tiktok'],platform:()=>platform,scopeKey:()=>'A:'+platform};
  const row={productId:product.id,storeKey:'A',date:'2026-01-01',units:8};
  data.sales=[{...row,id:'a',platform:'Amazon'},{...row,id:'b',platform:'TikTok Shop',units:18},
    {...row,id:'c',platform:'TikTok',storeKey:'B',units:999},{...row,id:'d',units:100}];
  let html=page.html();
  assert.match(html,/Maple &amp; Loom · Amazon/);
  assert.match(html,/amazon\.com\/dp/);
  assert.doesNotMatch(html,/data-analytics="platform"/);
  assert.equal(model.report().summary.units,8);
  model.setExample(true);
  page.html();
  assert.match(page.html(),/fc-peer-photo.*fc-peer-track.*fc-peer-activity-list/s);
  assert.match(page.html(),/data-fc-peer-metric="price"/);
  const amz=model.report().summary.units;
  page.ui.variant={color:'grey',size:'L'};
  platform='tiktok';
  html=page.html();
  assert.equal(model.source(),'example');
  assert.match(html,/Maple &amp; Loom · TikTok Shop/);
  assert.match(html,/灰色 · L/);
  assert.doesNotMatch(html,/amazon\.com|Amazon 美国站|data-fc-peer-reference|演示竞品 01/);
  assert.notEqual(model.report().summary.units,amz);
  assert.ok(model.records('activities').every(a=>a.platform==='TikTok'));
  model.setExample(false);
  assert.equal(model.report().summary.units,18);
  await model.setView({platform:'Amazon'});
  assert.equal(model.report().summary.units,18);
  platform='amazon';
  page.html();
  assert.equal(model.report().summary.units,8);
});

test('全部平台按实际在售渠道逐日合计，单平台下架立即更新，同款切换保留模拟筛选和日期',async()=>{
  const {context,model,page,data,db}=await dashboard();
  runInContext(await readFile(new URL('../../studio/catalog.js',import.meta.url),'utf8'),context);
  const first=context.FCproducts[0];
  const product={id:'flow:'+first.id,flowId:first.id,name:first.name,demo:true,store:'Maple & Loom',storeKey:'A'};
  let platform='all',sites=['amazon','tiktok'];
  Object.assign(context.Integration,{catalog:()=>[product],current:()=>product});
  context.FCStoreListings={listedProducts:()=>[{...product,listingPlatforms:sites.filter(site=>platform==='all'||site===platform)}],
    storeKey:()=>product.storeKey,currentStore:()=>product.store,onPlatforms:()=>sites,platform:()=>platform,scopeKey:()=>'A.'+platform};
  const base={productId:product.id,date:'2026-01-01',currency:'USD',units:8,id:'same'};
  data.sales=[{...base,scopeKey:'A.amazon',platform:'Amazon'},{...base,scopeKey:'A.tiktok',platform:'TikTok Shop',units:18},
    {...base,scopeKey:'B.tiktok',platform:'TikTok',units:999},{...base,storeKey:'A',units:777}];
  assert.match(page.html(),/全部平台/);
  assert.equal(model.report().summary.units,26);
  assert.equal(model.report().daily[0].units,26);
  assert.equal(model.report().daily[1].units,null);
  // 两个平台可恰好使用相同的 SKU 编号，实际颜色仍须按平台区分。
  data.sales[0].variantId=data.sales[1].variantId='v1';
  data.variants=[{id:'v1',productId:product.id,scopeKey:'A.amazon',color:'black',size:'M'},
    {id:'v1',productId:product.id,scopeKey:'A.tiktok',color:'grey',size:'L'}];
  assert.equal(model.variantTrend(model.report(),{color:'black'}).daily[0].units,8);
  assert.equal(model.variantTrend(model.report(),{size:'L'}).daily[0].units,18);
  data.sales.splice(1,1);
  assert.match(page.html(),/TikTok Shop 暂无销量记录/);
  assert.equal(model.report().summary.units,8);
  db.reports.push({...base,id:'summary',storeKey:'A',platform:'TikTok',units:12});
  assert.equal(model.report().daily[0].units,20,'有日报的平台与有 SKU 明细的平台均计入');
  model.setExample(true);
  const end=model.state().end, start=new Date(Date.parse(end)-6*86400000).toISOString().slice(0,10);
  await model.setView({start,end,period:7});
  page.html();
  page.ui.variant={color:'grey',size:'L'};
  const readSite=site=>{
    platform=site;
    const html=page.html();
    assert.equal(model.source(),'example');
    assert.match(html,/灰色 · L/);
    assert.equal(model.state().start,start);
    assert.equal(model.state().end,end);
    const r=model.report(), detail=model.variantTrend(r,page.ui.variant);
    return {html,units:r.summary.units,daily:r.daily,variant:detail.daily};
  };
  const all=readSite('all'),amz=readSite('amazon'),tt=readSite('tiktok');
  assert.equal(all.units,amz.units+tt.units);
  assert.match(all.html,/data-fc-peer-platform="Amazon"/);
  assert.match(all.html,/data-fc-peer-platform="TikTok"/);
  assert.equal(all.daily.length,7);
  for(const [i,day] of all.daily.entries()){
    for(const key of ['units','orders','cancelledUnits'])assert.equal(day[key],amz.daily[i][key]+tt.daily[i][key]);
    const pence=n=>Math.round(n*100);
    for(const key of ['revenue','cancelledValue','netRevenue'])assert.equal(pence(day[key]),pence(amz.daily[i][key])+pence(tt.daily[i][key]));
    assert.equal(all.variant[i].units,amz.variant[i].units+tt.variant[i].units);
  }
  sites=['tiktok'];
  const one=readSite('all');
  assert.equal(one.units,tt.units);
  assert.doesNotMatch(one.html,/Amazon|amazon\.com/);
  assert.match(one.html,/仅上架于 TikTok Shop/);
  model.setExample(false);
  assert.doesNotMatch(page.html(),/Amazon|amazon\.com/);
  assert.equal(model.report().summary.units,12);
  sites=['amazon'];
  assert.match(page.html(),/仅上架于 Amazon/);
  assert.equal(model.report().summary.units,8);
});

test('样品的每日规格按同一日总量分摊，筛选、切换周期和语言后逐日可复算',async()=>{
  const {context,model,page}=await dashboard();
  runInContext(await readFile(new URL('../../studio/catalog.js',import.meta.url),'utf8'),context);
  const item=context.FCproducts.find(p=>p.sku==='FC-13');
  const p={id:'flow:'+item.id,flowId:item.id,name:item.name,demo:true};
  Object.assign(context.Integration,{catalog:()=>[p],current:()=>p});
  const html=page.html(),r=model.report();
  assert.match(html,/Mrsdry 3 oz 分装瓶.*fc-peer-track.*fc-peer-activity-list.*优惠券.*Morfone/s);
  assert.doesNotMatch(html,/商品规格表现|fc-heatmap|fc-timeline|模拟数据/);
  const {colors,sizes}=model.variantTrend(r);
  const rows=(color,size,report=r)=>Array.from(model.variantTrend(report,{color,size}).daily,d=>d.units);
  const all=colors.flatMap(c=>sizes.map(s=>rows(c,s)));
  assert.equal(all.length,4);
  const byColor=rows(colors[0]),bySize=rows('',sizes[0]);
  for(const [i,day] of r.daily.entries()){
    const values=all.map(line=>line[i]);
    assert.ok(values.every(n=>Number.isInteger(n)&&n>=0));
    assert.equal(values.reduce((a,b)=>a+b,0),day.units,day.date);
    assert.equal(byColor[i],values[0]+values[1]);
    assert.equal(bySize[i],values[0]+values[2]);
  }
  page.ui.variant={color:colors[0],size:sizes[0]};
  assert.match(page.html(),/data-fc-series="total".*data-fc-series="variant"/s);
  await model.setView({start:'2011-11-24',period:7});
  context.UII18n={locale:'en'};
  assert.deepEqual(rows(colors[0],sizes[0],model.report()),all[0].slice(-7));
  assert.match(page.html(),/Total units.*data-fc-series="variant"/s);
  model.chooseSource('public');
  assert.doesNotMatch(page.html(),/data-fc-variant=|data-fc-peer-activity=/);
});

test('自有商品缺少规格明细时仅展示原有日总量，不开放示例切换',async()=>{
  const {context,model,page,data}=await dashboard();
  const product={id:'merchant',name:'店铺自有商品',demo:false,store:'甲店'};
  Object.assign(context.Integration,{catalog:()=>[product],current:()=>product});
  context.FCStoreListings={currentStore:()=>product.store,listedProducts:()=>[product]};
  data.sales=[{store:product.store,productId:product.id,id:'parent',date:'2026-01-01',units:11}];
  const html=page.html();
  assert.match(html,/data-fc-series="total"/);
  assert.doesNotMatch(html,/data-fc-example|data-fc-variant=|data-fc-series="variant"|fc-peer-activity-list/);
  model.setExample(true);
  assert.equal(model.source(),'live');
  assert.equal(model.report().summary.units,11);
  assert.equal(model.report().daily[1].units,null);
});

test('店铺预览沿用原版分装瓶日交易并保留指标、风险、交易构成和导出',async()=>{
  const {context,model,page,data}=await dashboard();
  runInContext(await readFile(new URL('../../studio/catalog.js',import.meta.url),'utf8'),context);
  const item=context.FCproducts.find(p=>p.sku==='FC-13');
  const p={...item,id:'flow:'+item.id,flowId:item.id,listingPlatforms:['amazon']};
  Object.assign(context.Integration,{catalog:()=>[p],current:()=>p});
  const original=model.report();
  assert.equal(original.summary.units,486);
  const saved=JSON.stringify(data);
  context.FCStoreListings={listedProducts:()=>[p],currentStore:()=>'甲店',platform:()=>'amazon',onPlatforms:()=>['amazon']};
  model.setExample(true);
  const html=page.html(),r=model.report();
  assert.deepEqual(r.daily,original.daily);
  assert.deepEqual(r.summary,original.summary);
  assert.equal(r.currencies[0],'GBP');
  assert.match(html,/data-fc-refresh.*fc-kpis.*销量.*订单.*销售额.*冲销件数.*销售趋势.*风险监控.*交易构成.*同类竞品.*变化分析.*data-fc-export/s);
  assert.match(html,/data-fc-variant="color".*灰色.*米色.*data-fc-variant="size".*标准款.*组合装.*data-fc-series="total".*data-fc-series="variant"/s);
  assert.match(html,/Mrsdry 3 oz 分装瓶.*fc-peer-track.*fc-peer-activity-list.*优惠券.*Morfone/s);
  assert.doesNotMatch(html,/商品规格表现|fc-heatmap|fc-timeline|模拟数据/);
  const {colors,sizes}=model.variantTrend(r);
  const series=colors.flatMap(color=>sizes.map(size=>model.variantTrend(r,{color,size}).daily));
  for(const [i,day] of r.daily.entries())assert.equal(series.reduce((n,row)=>n+row[i].units,0),day.units,day.date);
  for(const key of ['revenue','cancelledValue']){
    page.ui.metric=key;
    const metric=page.html();
    assert.ok(metric.includes('data-fc-metric="'+key+'" aria-pressed="true"'));
    assert.doesNotMatch(metric,/data-fc-variant|data-fc-series="variant"/);
  }
  page.ui.metric='units';
  await model.setView({start:'2011-11-24',period:7});
  await model.refresh();
  assert.deepEqual(model.report().daily,original.daily.slice(-7));
  assert.equal(JSON.stringify(data),saved);
  model.setExample(false);
  assert.equal(model.report(),null);
  assert.match(page.html(),/访问量/);
});

test('公网进入数据洞察先看销量示例，手动返回店铺后在本页保持选择',async()=>{
  const {context,model,page,data}=await dashboard();
  runInContext(await readFile(new URL('../../studio/catalog.js',import.meta.url),'utf8'),context);
  const samples=context.FCproducts.slice(0,2).map(p=>({...p,id:'flow:'+p.id,listingPlatforms:['amazon']}));
  const own={id:'own',name:'自有商品',demo:false,listingPlatforms:['amazon']};
  let active=samples[0], listed=[...samples,own];
  const listeners=[];
  context.document.addEventListener=(name,callback)=>{if(name==='integration-route-change')listeners.push(callback);};
  context.FCStaticDemo=true;
  Object.assign(context.Integration,{route:'monitor',current:()=>active,catalog:()=>listed});
  context.FCStoreListings={listedProducts:()=>listed,platform:()=>'amazon',currentStore:()=>'甲店'};
  data.sales=[{id:'actual',store:'甲店',platform:'Amazon',productId:active.id,date:'2026-01-01',units:11}];
  const original=JSON.stringify(data);
  model.init();
  assert.equal(model.source(),'example');
  assert.match(page.html(),/返回店铺数据.*data-fc-series="total"/s);
  assert.ok(model.report().metadata.retailSample);
  active=samples[1];
  assert.match(page.html(),/返回店铺数据/);
  assert.equal(model.report().metadata.retailSample.productId,active.id);
  active=samples[0];
  model.setExample(false);
  const navigate=route=>{
    context.Integration.route=route;
    listeners.forEach(callback=>callback({detail:{route}}));
  };
  navigate('monitor');
  assert.match(page.html(),/查看销量示例/);
  assert.equal(model.report().summary.units,11);
  assert.match(page.html(),/data-fc-active-source="live"/);
  navigate('catalog');
  navigate('monitor');
  assert.match(page.html(),/data-fc-active-source="example"/);
  active=own;
  assert.doesNotMatch(page.html(),/data-fc-example|data-fc-active-source="example"/);
  listed=[];
  assert.match(page.html(),/当前店铺暂无已上架商品/);
  assert.equal(model.report(),null);
  assert.equal(JSON.stringify(data),original);
});
