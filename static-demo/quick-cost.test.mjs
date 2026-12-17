import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';
import {calculateCost, calculateSnapshotCost, costFromUnitPrice, hasVerifiedTiers, quickCost, quickQuote} from './logic.mjs';
import {costUnit, createCostDraft} from './quick-cost.mjs';

const assumptions = {
  qty:100, retail:24.99, fx:7.1, freight:14, pack:2,
  customs:0, rebate:0, fee:15, loss:4, fixed:0,
};
const round = value => Number(value.toFixed(2));

test('成本拆解与原试算一致，并显示首批资金及保本售价', () => {
  const result = quickCost(13.5, assumptions);
  assert.equal(result.landed, 29.5);
  assert.equal(result.capital, 2950);
  assert.equal(round(result.margin), 117.31);
  assert.equal(round(result.breakEven), 5.55);
  assert.equal(round(result.parts.reduce((sum, part) => sum + part.amount, result.margin)), round(result.revenue));
});

test('分项履约替代合计运费，首批资金只计头程和入库，利润及保本价另扣仓租、出库和配送', () => {
  const fulfillment = {inbound:3, receiving:1, storage:1.25, dispatch:0.75, delivery:8};
  const input = {...assumptions, fulfillment, freight:999, customs:1, rebate:0.5, fixed:200,
    retail:20, fx:7, fee:10, promotion:4};
  const result = quickCost(13.5, input);
  assert.equal(result.landed, 20);
  assert.equal(result.capital, 2200);
  // 每件成本 20 + 履约后续费用 10 + 售后 4 + 固定分摊 2 = 36 元。
  assert.equal(result.margin, 90);
  assert.equal(result.afterPromotion, 86);
  assert.equal(result.breakEven, 36 / 6.3);
  assert.equal(result.promotedBreakEven, 6.35);
  assert.ok(!result.parts.some(part => part.key === 'freight'));
  assert.deepEqual(result.parts.filter(part => Object.hasOwn(fulfillment, part.key)), [
    {key:'inbound', label:'头程运输', amount:3}, {key:'receiving', label:'入库费', amount:1},
    {key:'storage', label:'预计仓租', amount:1.25}, {key:'dispatch', label:'出库操作', amount:0.75},
    {key:'delivery', label:'配送费', amount:8},
  ]);
  assert.equal(result.parts.reduce((sum, part) => sum + part.amount, result.margin), result.revenue);
});

test('履约分项零元有效，缺失或无效项只影响依赖它的结果，不能退回旧运费', () => {
  const free = {inbound:0, receiving:0, storage:0, dispatch:0, delivery:0};
  const direct = quickCost(13.5, {...assumptions, fulfillment:{...free, delivery:14}});
  const legacy = quickCost(13.5, assumptions);
  assert.equal(direct.capital, 1550);
  assert.equal(direct.margin, legacy.margin);
  assert.equal(direct.promotedBreakEven, legacy.promotedBreakEven);
  for (const key of Object.keys(free)) {
    for (const value of [undefined, null, '', ' ', -1, NaN, Infinity]) {
      const fulfillment = {...free, [key]:value};
      if (value === undefined) delete fulfillment[key];
      const result = quickCost(13.5, {...assumptions, fulfillment});
      const atStocking = key === 'inbound' || key === 'receiving';
      assert.equal(result.landed, atStocking ? null : 15.5);
      assert.equal(result.capital, atStocking ? null : 1550);
      assert.equal(result.revenue, legacy.revenue);
      assert.equal(result.parts.find(part => part.key === key).amount, null);
      for (const field of ['margin', 'afterPromotion', 'breakEven', 'promotedBreakEven']) {
        assert.equal(result[field], null);
      }
    }
  }
});

test('未填售价仍能看备货成本，报价不适用时停止计算', () => {
  const empty = quickCost(13.5, {...assumptions, retail:''});
  assert.equal(empty.capital, 2950);
  assert.equal(empty.margin, null);
  assert.equal(empty.parts.find(part => part.key === 'platform').amount, null);
  assert.equal(quickCost(null, assumptions), null);
  assert.equal(quickCost(13.5, {...assumptions, qty:0}), null);
});

test('亏损、退税抵扣和首批固定支出单独计入', () => {
  const result = quickCost(13.5, {...assumptions, retail:1, customs:1, rebate:5, fixed:300});
  assert.ok(Math.abs(result.margin - (-26.465)) < 1e-10);
  assert.equal(result.parts.find(part => part.key === 'rebate').amount, -5);
  assert.equal(result.parts.find(part => part.key === 'fixed').amount, 3);
  assert.equal(quickCost(13.5, {...assumptions, fee:100}).breakEven, null);
});

test('数量变化时可借用已知查询单价，同时保留报价适用范围', () => {
  const offer = {priceAt:qty => qty === 100 ? 20.5 : null, referencePrice:20.5};
  assert.deepEqual(quickQuote(offer, 100), {unitPrice:20.5, estimated:false});
  const reference = quickQuote(offer, 77);
  assert.deepEqual(reference, {unitPrice:20.5, estimated:true});
  const result = quickCost(reference.unitPrice, {...assumptions, qty:77, freight:1.51, retail:22.21});
  assert.equal(round(result.capital), 1848.77);
  assert.equal(round(result.margin), 106.03);
  assert.equal(quickQuote(offer, 0).unitPrice, null);
  assert.equal(quickQuote({priceAt:() => null}, 77).unitPrice, null);
});


test('未填采购草稿可先试算，已存的空值和零值保持原样', () => {
  const project = Object.freeze({retail:'', freight:0, quotes:[]});
  const defaults = {...assumptions, manualPrice:18, manualUnit:'件'};
  const fresh = createCostDraft(project, null, defaults);
  assert.equal(fresh.retail, assumptions.retail);
  assert.equal(fresh.freight, 0);
  assert.equal(fresh.manualPrice, 18);
  const result = quickCost(fresh.manualPrice,fresh);
  assert.ok(Number.isFinite(result.breakEven) && Number.isFinite(result.margin));
  const restored = createCostDraft(project, {manualUnit:'包',manualPrice:'',qty:30,retail:'',fee:0,rebate:''}, defaults);
  assert.deepEqual([restored.manualUnit,restored.manualPrice,restored.qty,restored.retail,restored.fee,restored.rebate],
    ['包','',30,'',0,'']);
  assert.deepEqual(project, {retail:'',freight:0,quotes:[]});
});

test('未核计价单位的 1688 SKU 挂牌价可切换试算，仍标为参考价', async () => {
  const source = await readFile(new URL('./app.mjs', import.meta.url), 'utf8');
  const start = source.indexOf('function staticOffers(');
  assert.ok(start >= 0);
  const staticOffers = runInNewContext(source.slice(start, source.indexOf('\nfunction nativeOffers(', start)) + '\nstaticOffers', {
    calculateCost, calculateSnapshotCost, costFromUnitPrice, hasVerifiedTiers, costUnit,
    evidenceCopy:record => record, text:chinese => chinese, link:() => '', number:String, money:{format:String},
  });
  const origin = {
    status:'lead', productUrl:'https://detail.1688.com/offer/1088032089772.html',
    skuId:'12345', officialSku:'8×10 英寸相框', minimum:1,
  };
  const [first, second, pending] = staticOffers([
    {...origin, supplier:'甲', listedPrice:9},
    {...origin, supplier:'乙', listedPrice:46, unit:'套', skuId:'67890'},
    {...origin, supplier:'丙'},
  ]);
  assert.equal(first.selectable, true);
  assert.equal(second.selectable, true);
  assert.equal(pending.selectable, false);
  assert.equal(first.unit, '采购单位');
  assert.equal(second.unit, '套');
  assert.match(first.estimateNote, /计价单位待核/);
  assert.equal(first.priceAt(100), null);
  assert.ok(first.exactQuantity == null);
  assert.deepEqual(quickQuote(first, 100), {unitPrice:9, estimated:true});
  assert.deepEqual(quickQuote(second, 100), {unitPrice:46, estimated:true});
  assert.equal(quickCost(quickQuote(second, 100).unitPrice, assumptions).capital - quickCost(quickQuote(first, 100).unitPrice, assumptions).capital, 3700);
});

test('核价入口都先准备商品上架，不写入投流草稿', async () => {
  const [app, quick, shell] = await Promise.all(['./app.mjs','./quick-cost.mjs','../index.html'].map(path => readFile(new URL(path, import.meta.url), 'utf8')));
  assert.match(quick, /data-cost-next[^>]*>.*商品上架.*Product listing/);
  const guard = app.slice(app.indexOf('function openCostListing('), app.indexOf('function renderCostStatus('));
  const shown = [];
  const selected = {id:'flow:bag'};
  const next = (current, block) => runInNewContext(guard + '\nopenCostListing', {
    app:{current:()=>current, show:(...args)=>shown.push(args)},
    window:{FCStaticCosts:{listingBlock:()=>block}},
  })(selected.id);
  next(selected, '当前市场暂缓上架');
  next({id:'flow:frame'});
  assert.deepEqual(shown, []);
  next(selected);
  assert.deepEqual(shown, [['fc-listing','flow']]);
  assert.match(shell, /cost:\[\['catalog','查看商品目錄'\],\['fc-listing','商品上架'\]\]/);
  assert.match(shell, /buttons\("toListing","前往商品上架"/);
  assert.match(shell, /case "toListing":window.Integration.show\('fc-listing','flow'\)/);
  assert.doesNotMatch(shell, /Send batch to campaign setup|case 'batch-content'/);

  const calls = [];
  const I = {select:id => { calls.push(id); return id === 'flow:second'; }, show:(...args) => calls.push(args)};
  const source = shell.match(/async function click\(b\)\{const act=b.dataset.op[^\n]+/)[0];
  const click = runInNewContext(source + '\nclick', {I, mount(){}});
  await click({dataset:{op:'prepare-listing',id:'flow:second'}});
  await click({dataset:{op:'prepare-listing',id:'flow:missing'}});
  assert.deepEqual(calls, ['flow:second',['fc-listing','flow'],'flow:missing']);
});
