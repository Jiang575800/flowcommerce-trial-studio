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
    assert.match(rendered,/商品规格表现/);
    assert.match(rendered,/原快照活动记录/);
    assert.match(rendered,/演示记录/);
    assert.match(rendered,/fc-heatmap/);
    assert.match(rendered,/fc-timeline-row/);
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
