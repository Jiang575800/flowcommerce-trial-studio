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
    structuredClone, document:{addEventListener(){}},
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
  const example = model.report();
  assert.deepEqual([example.summary.units,example.summary.orders,example.summary.revenue,example.summary.visits,example.variants.length],
    [994,166,20844.6,7504,12]);
  assert.match(page.html(), /data-fc-active-source="original"/);
  model.chooseSource('public');
  const r = model.report();
  assert.deepEqual([r.summary.units,r.summary.orders,r.summary.revenue,r.summary.cancelledUnits,r.summary.cancelledValue,r.summary.netRevenue],
    [750081,2751,1457742.24,12332,25010.54,1432731.70]);
  assert.equal(r.summary.visits,null);
  assert.equal(model.rankings().length,3914);
  assert.match(page.html(), /data-public-product-id/);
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
  assert.equal(model.report().summary.units,994);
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

test('公开商品按原编号显示译名，演示活动仅随公开源展示', async () => {
  const {context,model,page} = await dashboard();
  context.FCStaticDemo = true;
  context.FlowPublicRetailLabels = JSON.parse(await readFile(
    new URL('../../static-demo/retail-names-zh.json', import.meta.url), 'utf8'));
  assert.doesNotMatch(page.html(), /活動復盤示例|活动复盘示例/);
  model.chooseSource('public');
  assert.equal(model.catalog().length, 3915);
  const rabbit = model.rankings().find(item => item.sku === '23084');
  assert.equal(rabbit.name, '兔子小夜灯');
  assert.equal(rabbit.originalName, 'RABBIT NIGHT LIGHT');
  assert.equal(context.FlowPublicSnapshot.products.find(item => item.sku === '23084').name, rabbit.originalName);
  const html = page.html();
  assert.match(html, /fc-public-activity-band/);
  assert.match(html, /活动期间较前 7 天增长 6.3%/);
  assert.match(html, /演示标记/);
  assert.equal(model.records('activities').length, 0);
  await model.setView({start:'2011-11-10', end:'2011-11-16'});
  assert.match(page.html(), /前期或活动期数据不足/);
  model.chooseSource('original');
  assert.doesNotMatch(page.html(), /活动复盘示例/);
});
