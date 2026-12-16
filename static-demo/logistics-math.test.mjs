import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateLogistics, shipolaRates} from './logistics-math.mjs';

// 洛杉矶仓 FC-02 的账面库存及制作周期。费用只作单测输入。
const west = {
  type:'overseas', balance:{known:true, onHand:30, available:23, backlog:0},
  plan:{rate:3, cover:23/3, airDays:8, seaDays:23}, arrivals:[],
};
const fees = {
  method:'split', air:'12', sea:'4', airQty:'46', receiving:'1', dispatch:'2', delivery:'3',
  basis:'piece', daily:'0.25', days:'20', freeDays:'4',
};

test('FC-02 单海、单空和空海混发按各自到仓日计算缺口，单段不要求另一段费率', () => {
  const sea = estimateLogistics({...fees, method:'sea', air:''}, '106', west);
  assert.deepEqual([sea.airQty, sea.seaQty, sea.fulfillment.inbound, sea.shortage], [0,106,4,46]);
  const air = estimateLogistics({...fees, method:'air', sea:''}, 106, west);
  assert.deepEqual([air.airQty, air.seaQty, air.fulfillment.inbound, air.shortage], [106,0,12,1]);
  const split = estimateLogistics(fees, '106', west);
  assert.deepEqual(split.fulfillment, {inbound:792/106, receiving:1, storage:4, dispatch:2, delivery:3});
  assert.deepEqual([split.airQty, split.seaQty, split.shortage], [46,60,1]);
  assert.deepEqual([split.rate, split.cover, split.extraDays], [3,23/3,106/3]);
  assert.equal(split.total, 792/106 + 10);
  // 现有仓租按在库 30 件，不按可售 23 件或新发 106 件，也不扣新批免租。
  assert.equal(split.monthlyRent, 225);
});

test('欠单、在途和混发按日期抵扣，同日到货前的峰值缺口仍保留', () => {
  const arrivals = Object.freeze([{days:23,qty:200}, {days:8,qty:20}, {days:4,qty:1}]);
  const row = {...west, arrivals, balance:{...west.balance, backlog:3}};
  // 第 8 天到货前缺 24 − (23 − 3) − 1 = 3。空运仅 5 件时，第 23 天缺 69 − 20 − 1 − 20 − 5 = 23。
  assert.equal(estimateLogistics(fees, 106, row).shortage, 3);
  assert.equal(estimateLogistics({...fees, airQty:'5'}, 106, row).shortage, 23);
  assert.equal(estimateLogistics({...fees, method:'air'}, 106, {...west, arrivals:[{days:7,qty:1}]}).shortage, 0);
});

test('体积月租按每件体积和 30 天折算，未填免租期按零天，免租超期不会产生负租金', () => {
  const volume = {...fees, basis:'volume', monthly:'300', volume:'0.05', freeDays:''};
  const quote = estimateLogistics(volume, 106, west);
  assert.deepEqual([quote.perDay, quote.monthlyRent, quote.fulfillment.storage], [0.5,450,10]);
  assert.equal(estimateLogistics({...volume, freeDays:'24'}, 106, west).fulfillment.storage, 0);
  assert.equal(estimateLogistics(volume, 106, {...west, type:'local'}).monthlyRent, null);
});

test('无匹配仓库仍可试算报价，零费用与未填费用、零销量与未知销量分开', () => {
  const quote = estimateLogistics(fees, 106);
  assert.equal(quote.total, 792/106 + 10);
  for (const key of ['rate','cover','extraDays','monthlyRent','shortage']) assert.equal(quote[key], null);
  const free = {...fees, air:'0', sea:'0', receiving:'0', daily:'0', dispatch:'0', delivery:'0'};
  const row = {...west, plan:{...west.plan, rate:0, cover:null}};
  const zero = estimateLogistics(free, 106, row);
  assert.deepEqual([zero.total,zero.monthlyRent,zero.rate,zero.extraDays], [0,0,0,null]);
  for (const field of ['air','sea','receiving','daily','days','dispatch','delivery']) {
    for (const value of [null, undefined, '', ' ', '-1', 'abc']) {
      assert.equal(estimateLogistics({...free, [field]:value}, 106, west).total, null);
    }
  }
  const missing = estimateLogistics(fees, 106, {...west, balance:{known:false, onHand:0}, plan:{}});
  assert.deepEqual([missing.rate,missing.cover,missing.shortage,missing.monthlyRent], [null,null,null,null]);
});

test('混发必须为两批有效正整数件数，数量或时效未定时不估算缺口', () => {
  for (const airQty of ['', '0', '-1', '1.5', '106', '107']) {
    const quote = estimateLogistics({...fees, airQty}, 106, west);
    assert.deepEqual([quote.airQty,quote.seaQty,quote.fulfillment.inbound,quote.total,quote.shortage],
      [null,null,null,null,null]);
  }
  for (const qty of ['', 0, -1, 46.5]) {
    const quote = estimateLogistics(fees, qty, west);
    assert.deepEqual([quote.total,quote.extraDays,quote.shortage], [null,null,null]);
  }
  assert.equal(estimateLogistics(fees, 106, {...west, plan:{...west.plan, airDays:null}}).shortage, null);
});

const shipola = {
  ...fees, basis:'shipola', usdFx:'7', weight:'2', carton:'20', airQty:'46',
  volume:'0.125', days:'90', age:'140', delivery:'18',
};

test('SHIPOLA 按空海两票分别取整箱，不再收手动入库和出库费，配送沿用尾程报价', () => {
  // 46 件空运和 54 件海运各 3 箱。单票 100 件只需 5 箱。
  const split = estimateLogistics(shipola, 100, west);
  const sea = estimateLogistics({...shipola, method:'sea'}, 100, west);
  assert.deepEqual(split.fulfillment, {inbound:7.68, receiving:6 * 3 * 7 / 100, storage:0, dispatch:7, delivery:18});
  assert.equal(sea.fulfillment.receiving, 5 * 3 * 7 / 100);
  assert.equal(estimateLogistics({...shipola, airQty:''}, 100, west).fulfillment.receiving, null);
  const unpriced = estimateLogistics({...shipola, delivery:''}, 100, west);
  assert.deepEqual([unpriced.fulfillment.delivery, unpriced.total], [null,null]);
});

test('SHIPOLA 单件出库按计费磅数分档，散箱不超过 100 磅才计入库费', () => {
  for (const [weight, usd] of [[1,0.9],[1.01,1],[2,1],[2.01,1.2],[3,1.2],[3.01,1.35],[5,1.35]]) {
    const {dispatch, receiving} = estimateLogistics({...shipola, weight}, 100).fulfillment;
    assert.equal(dispatch, usd * 7);
    assert.equal(receiving, 6 * 3 * 7 / 100);
  }
  const heavy = estimateLogistics({...shipola, weight:5, carton:21}, 100);
  assert.deepEqual([heavy.fulfillment.receiving, heavy.fulfillment.dispatch, heavy.total], [null,1.35*7,null]);
  const partial = estimateLogistics({...shipola, weight:5, carton:21, airQty:20}, 40);
  assert.equal(partial.fulfillment.receiving, 2 * 3 * 7 / 40);
  const bulky = estimateLogistics({...shipola, weight:5.01, carton:10}, 100);
  assert.deepEqual([bulky.fulfillment.receiving, bulky.fulfillment.dispatch, bulky.total], [11*3*7/100,null,null]);
  for (const invalid of ['',0,-1]) {
    for (const field of ['weight','usdFx','carton']) {
      const estimate = estimateLogistics({...shipola, [field]:invalid}, 100);
      assert.equal(estimate.fulfillment.receiving, null);
      assert.equal(estimate.total, null);
    }
  }
});

test('SHIPOLA 新批仓租从零库龄分段累加，旧货次日租单独跨档', () => {
  for (const [days, cumulative, next] of [
    [0,0,0],[89,0,0],[90,0,1],[91,1,1],[150,60,1.5],[151,61.5,1.5],[180,105,2],
    [181,107,2],[240,225,4],[241,229,4],
  ]) {
    const quote = estimateLogistics({...shipola, days, age:days}, 100, west);
    assert.equal(quote.fulfillment.storage, cumulative * 0.125 * 7);
    assert.equal(quote.perDay, next * 0.125 * 7);
  }
  const quote = estimateLogistics(shipola, 100, west);
  // 库龄 140 天，未来 30 天先按 1 美元收 10 天，再按 1.5 美元收 20 天。
  assert.equal(quote.monthlyRent, (10 + 20 * 1.5) * 0.125 * 7 * 30);
  assert.equal(quote.total, estimateLogistics({...shipola, age:240}, 100, west).total);
  assert.equal(quote.total, estimateLogistics(shipola, 100).total);
});

test('SHIPOLA 老库存缺库龄时不估仓租，在库为零或期间免租可以确认零费用', () => {
  const unknown = {...shipola, age:'', volume:''};
  const quote = estimateLogistics(unknown, 100, west);
  assert.deepEqual([quote.perDay, quote.monthlyRent, quote.fulfillment.storage], [null,null,0]);
  assert.ok(Number.isFinite(quote.total));
  const empty = {...west, balance:{known:true, onHand:0, available:0, backlog:0}};
  assert.equal(estimateLogistics(unknown, 100, empty).monthlyRent, 0);
  assert.equal(estimateLogistics({...unknown, age:60}, 100, west).monthlyRent, 0);
  assert.equal(estimateLogistics({...unknown, age:61}, 100, west).monthlyRent, null);
  assert.equal(estimateLogistics({...unknown, days:91}, 100, west).fulfillment.storage, null);
  assert.equal(estimateLogistics({...shipola, days:''}, 100, west).fulfillment.storage, null);
  assert.equal(estimateLogistics({...shipola, days:91, usdFx:0}, 100, west).fulfillment.storage, null);
});

test('SHIPOLA 可逐项改费率，未覆盖的档位和其他试算仍使用公开报价', () => {
  assert.ok(Object.isFrozen(shipolaRates));
  const rates = Object.freeze({receiving:'4', lb2:'2.5', d91:'0.75', d151:'1.25', d241:'0'});
  const quote = estimateLogistics({...shipola, days:245, rates}, 100, west);
  assert.equal(quote.fulfillment.receiving, 6 * 4 * 7 / 100);
  assert.equal(quote.fulfillment.dispatch, 2.5 * 7);
  assert.equal(quote.fulfillment.storage, (60*0.75 + 30*1.25 + 60*2) * 0.125 * 7);
  assert.equal(quote.monthlyRent, (10*0.75 + 20*1.25) * 0.125 * 7 * 30);
  assert.equal(quote.perDay, 0.75 * 0.125 * 7);
  assert.equal(estimateLogistics({...shipola, weight:1, rates}, 100, west).fulfillment.dispatch, 0.9 * 7);
  assert.equal(estimateLogistics(shipola, 100, west).fulfillment.dispatch, 7);
  assert.deepEqual(estimateLogistics({...fees, rates}, 100, west), estimateLogistics(fees, 100, west));
});

test('SHIPOLA 显式缺价仅影响本次用到的档位，零元有效，旧货不重复依赖已结清的早期仓租', () => {
  const rates = {receiving:'', lb1:null, lb2:'0', d91:' ', d181:-1};
  const quote = estimateLogistics({...shipola, rates}, 100, west);
  assert.deepEqual([quote.fulfillment.receiving,quote.fulfillment.dispatch,quote.fulfillment.storage],
    [null,0,0]);
  assert.deepEqual([quote.perDay,quote.monthlyRent,quote.total], [null,null,null]);
  const later = estimateLogistics({...shipola, rates, weight:1, days:91, age:150}, 100, west);
  assert.deepEqual([later.fulfillment.dispatch,later.fulfillment.storage], [null,null]);
  assert.equal(later.perDay, 1.5 * 0.125 * 7);
  assert.equal(later.monthlyRent, 30 * 1.5 * 0.125 * 7 * 30);
  assert.equal(estimateLogistics({...shipola, rates, age:151}, 100, west).monthlyRent, null);
});
