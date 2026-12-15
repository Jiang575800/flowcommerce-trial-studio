import assert from 'node:assert/strict';
import {test} from 'node:test';
import {checkFamily, familyReference, parseIds, snapshot} from '../studio/amazon-inspection/family.js';

const market = 'amazon.com', parent = 'B0PARENT01', nextParent = 'B0PARENT02';
const red = {asin:'B0CHILD001', label:'红色 / S'};
const blue = {asin:'B0CHILD002', label:'蓝色 / M'};
const reference = {source:'reference', market, parentAsin:parent, children:[red, blue], complete:true};
const page = {
  source:'catalog', market, asin:red.asin, parentAsin:parent, familyAsin:parent,
  children:[red, blue], complete:true, observedAt:'2026-12-15T01:00:00Z'
};
const withoutBlue = observation => ({
  ...page, children:[red], childObservations:observation ? [{asin:blue.asin, ...observation}] : []
});
const row = (result, asin) => result.rows.find(item => item.asin === asin);

test('手填 ASIN 兼容中英文分隔符，保序去重并拒绝错误编号和超长列表', () => {
  assert.deepEqual(parseIds(' b0child001，B0CHILD002、B0CHILD001；\nB0CHILD002 '), [red.asin, blue.asin]);
  assert.deepEqual(parseIds('  '), []);
  for (const invalid of ['B0CHILD00', 'B0CHILD0001', 'B0CHILD00-', red.asin + ',错误编号']) {
    assert.throws(() => parseIds(invalid), /ASIN/);
  }
  const ids = Array.from({length:501}, (_, i) => String(i).padStart(10, '0'));
  assert.equal(parseIds(ids.slice(0, 500).join(';')).length, 500);
  assert.throws(() => parseIds(ids.join(',')), /ASIN/);
});

test('首次检查只记录当前看到的子商品，没有拆分或稳定的历史结论', () => {
  const result = checkFamily(page);
  assert.equal(result.state, 'initial');
  assert.equal(result.count('observed'), 2);
  assert.equal(result.oldSize, 0);
});

test('完整同父列表顺序变化仍然稳定，任一侧不完整只能说明可见范围', () => {
  const result = checkFamily({...page, children:[blue, red]}, reference);
  assert.equal(result.state, 'stable');
  assert.equal(result.count('same'), 2);
  assert.equal(checkFamily({...page, complete:false}, reference).state, 'partial');
  assert.equal(checkFamily(page, {...reference, complete:false}).state, 'partial');
});

test('子 ASIN 缺行或单独查询没有证据时，即使父列表完整也要待核对', () => {
  for (const current of [withoutBlue(), withoutBlue({parentAsin:null}), {...withoutBlue(), complete:false}]) {
    const result = checkFamily(current, reference);
    assert.equal(result.state, 'unclear');
    assert.equal(result.count('split'), 0);
    assert.equal(row(result, blue.asin).state, 'unclear');
    assert.equal(row(result, blue.asin).label, blue.label);
  }
});

test('原父完整列表已移除该子项且独立查询支持脱离时，才提示疑似拆分', () => {
  for (const current of [
    {...withoutBlue({verifiedStandalone:true}), source:'manual'},
    withoutBlue({source:'catalog', market, noVariationObserved:true, verifiedStandalone:false})
  ]) {
    const result = checkFamily(current, reference);
    assert.equal(result.state, 'split');
    assert.equal(row(result, blue.asin).state, 'split');
    assert.equal(row(result, red.asin).state, 'same');
    assert.equal(checkFamily({...current, complete:false}, reference).state, 'unclear');
  }
});

test('独立查询查到新父 ASIN 时标记改挂，并保留新父编号', () => {
  const result = checkFamily(withoutBlue({parentAsin:nextParent, source:'catalog', market}), reference);
  assert.equal(result.state, 'moved');
  assert.equal(row(result, blue.asin).parent, nextParent);
  assert.equal(result.count('moved'), 1);
  assert.equal(result.count('split'), 0);
});

test('站点、保存来源或商品身份不兼容时拒绝对比，跨来源补查也不能确认拆分', () => {
  const saved = snapshot(page);
  for (const change of [{market:'amazon.co.jp'}, {source:'public'},
    {asin:'B0CHILD003', parentAsin:nextParent, familyAsin:nextParent, children:[]}]) {
    const result = checkFamily({...page, ...change}, saved);
    assert.equal(result.state, 'incompatible');
    assert.equal(result.count('unclear'), result.rows.length);
  }
  for (const change of [{source:'public'}, {market:'amazon.co.jp'}]) {
    assert.equal(checkFamily(withoutBlue({...change, noVariationObserved:true}), reference).state, 'unclear');
  }
});

test('父子关系冲突优先阻止误判，包括同一规格同时在册和声称脱离', () => {
  assert.equal(checkFamily({...page, relationshipConflict:true}, reference).state, 'incompatible');
  const conflict = withoutBlue({relationshipConflict:true, parentAsin:nextParent});
  assert.equal(checkFamily(conflict, reference).state, 'unclear');
  for (const evidence of [{parentAsin:nextParent}, {verifiedStandalone:true}, {noVariationObserved:true}]) {
    const result = checkFamily({...page, childObservations:[{asin:blue.asin, ...evidence}]}, reference);
    assert.equal(result.state, 'unclear');
    assert.equal(row(result, blue.asin).state, 'unclear');
  }
});

test('父页用 familyAsin 保存关系，父号不计为子项，同一家庭可从父页和子页双向核对', () => {
  const parentPage = {...page, asin:parent, parentAsin:null, children:[red, blue, {asin:parent}]};
  const saved = snapshot(parentPage);
  assert.equal(saved.asin, parent);
  assert.equal(saved.parentAsin, parent);
  assert.deepEqual(saved.children, [red, blue]);
  assert.equal(checkFamily(page, saved).state, 'stable');
  assert.equal(checkFamily(parentPage, snapshot(page)).state, 'stable');
});

test('子页快照保留选中子 ASIN，补回未列出的当前子项并按编号去重', () => {
  const saved = snapshot({...page, children:[blue, blue], complete:false});
  assert.equal(saved.asin, red.asin);
  assert.equal(saved.parentAsin, parent);
  assert.deepEqual(saved.children.map(item => item.asin).sort(), [red.asin, blue.asin]);
  assert.equal(saved.complete, false);
  assert.equal(saved.observedAt, page.observedAt);
  assert.equal(checkFamily({...page, asin:blue.asin}, snapshot(page)).state, 'stable');
});

test('销量归零、流量波动和断货不改变父子关系，也不写入关系快照', () => {
  const quiet = {...page, sales:0, visits:0, stock:0, children:[red, {...blue, sales:0, stock:0}]};
  assert.deepEqual(snapshot(quiet), snapshot(page));
  assert.equal(checkFamily(quiet, reference).state, 'stable');
  assert.equal(checkFamily({...withoutBlue(), sales:0, stock:0}, reference).state, 'unclear');
});

test('父链接切换默认规格只复用同站关系，历史归属有歧义时不猜测', () => {
  const family=snapshot(page);
  const saved=[{asin:red.asin,market,family,title:'红色 / S'}];
  const current={...page,asin:'B0CHILD003',children:[red,blue,{asin:'B0CHILD003'}]};
  assert.equal(familyReference({market,asin:parent},saved),family);
  assert.equal(familyReference(current,saved),family);
  assert.equal(checkFamily(current,family).count('new'),1);
  assert.equal(familyReference({...current,market:'amazon.co.uk'},saved),undefined);
  saved.push({market,family:{...family,parentAsin:nextParent}});
  assert.equal(familyReference({market,asin:blue.asin},saved),undefined);
});
