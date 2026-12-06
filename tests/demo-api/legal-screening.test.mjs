import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {RequestError} from '../../server/demo-api/shared.mjs';

// 模块尚不存在时仍运行行为断言，便于确认红灯来自缺失功能。
const legal = await import('../../server/demo-api/legal-screening.mjs').catch((error) => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  return {};
});
const product = (attributes = {}, title = '测试商品', extra = {}) => ({productId: 'P1', title, attributes, ...extra});
const samples = JSON.parse(readFileSync(new URL('../../server/demo-api/法规初筛离线样例/仿真商品样例.json', import.meta.url), 'utf8')).商品;
const run = (value, market = 'US') => {
  assert.equal(typeof legal.screenProduct, 'function', '法规逐商品判定尚未实现');
  return legal.screenProduct(value, market);
};
const invalid = (fn) => assert.throws(fn, (error) => error instanceof RequestError && error.status === 400 && error.code === 'INVALID_INPUT');

test('十一条既有样例按目的国保留禁令、待核和未命中三态', () => {
  const expected = [
    ['excluded', 'excluded'], ['not_flagged', 'not_flagged'], ['needs_review', 'needs_review'],
    ['excluded', 'not_flagged'], ['not_flagged', 'not_flagged'], ['not_flagged', 'not_flagged'],
    ['not_flagged', 'excluded'], ['not_flagged', 'needs_review'], ['not_flagged', 'needs_review'],
    ['needs_review', 'needs_review'], ['not_flagged', 'not_flagged'],
  ];
  samples.forEach((sample, index) => {
    for (const [marketIndex, market] of ['US', 'JP'].entries()) {
      const result = run({productId: sample.商品编号, title: sample.标题, attributes: sample.属性, attributeSource: 'simulation'}, market);
      assert.equal(result.status, expected[index][marketIndex], `${sample.商品编号} → ${market}`);
      assert.equal(result.attributeSource, 'simulation');
      assert.equal(result.productId, sample.商品编号);
    }
  });
});

test('明确禁令命中带回原条款条件、出处与原始证据', () => {
  const result = run(product({'材料物种': '家犬', '材料类型': '皮毛', '用途': '商业销售'}));
  assert.deepEqual(result.matchedRuleIds, ['US-IMP-DOG-CAT-FUR']);
  const hit = result.checks.find(({ruleId}) => ruleId === 'US-IMP-DOG-CAT-FUR');
  assert.equal(hit.status, 'excluded');
  assert.equal(hit.source, 'https://uscode.house.gov/us/usc/119-120/t19/s1308/');
  assert.equal(hit.clause, '19 USC 1308(a)、(b)');
  assert.deepEqual(hit.conditions.材料物种, ['家猫', '家犬']);
  assert.ok(hit.rawEvidence[0].startsWith('raw/web/'));
  assert.ok(hit.exceptions.includes('人造毛'));
});

test('标题和类别只能召回待核，不成为禁止事实', () => {
  for (const [title, market, rule] of [
    ['原木烧烤炭', 'US', 'CN-EXP-CHARCOAL'],
    ['Genuine dog fur bag', 'US', 'US-IMP-DOG-CAT-FUR'],
    ['仿牌手袋', 'JP', 'JP-IMP-IPR'],
    ['猪肉香肠', 'JP', 'JP-IMP-ANIMAL-QUARANTINE'],
    ['出口许可证目录商品', 'US', 'CN-EXP-LICENSE'],
  ]) {
    const result = run(product({}, title), market);
    assert.equal(result.status, 'needs_review', title);
    assert.ok(result.checks.some(({ruleId}) => ruleId === rule));
    assert.equal(result.matchedRuleIds.length, 0);
  }
  assert.equal(run(product({}, '普通商品', {category: '木炭'})).status, 'needs_review');
  assert.equal(run(product({}, 'Nike 品牌普通手袋'), 'JP').status, 'not_flagged');
});

test('缺少法律判定必要属性与未知值须报告待核，不能隐式补全商业用途', () => {
  const result = run(product({'商品类型': '木炭', '原料': null, '工艺': null}, '烧烤炭'));
  assert.deepEqual(result.missingAttributes.sort(), ['原料', '工艺'].sort());
  assert.equal(result.status, 'needs_review');
  assert.equal(run(product({'材料物种': '家犬', '材料类型': '皮毛'})).status, 'needs_review');
  assert.equal(run(product({'材料物种': '未知', '材料类型': '皮毛', '用途': '商业销售'})).status, 'needs_review');
  assert.equal(run(product({'日本相关知识产权侵权状态': '已确人'}), 'JP').status, 'needs_review');
  assert.equal(run(product({'商品类型': '木炭', '原料': '木头', '工艺': '直接烧制'})).status, 'needs_review');
});

test('木炭原料与工艺例外、人造材料与合法授权不会被误杀', () => {
  for (const material of ['竹', '竹材', '椰壳', '果壳', '果核']) {
    assert.equal(run(product({'商品类型': '木炭', '原料': material, '工艺': '直接烧制'}, '木炭')).status, 'not_flagged', material);
  }
  assert.equal(run(product({'商品类型': '机制炭', '原料': '非竹木材', '工艺': '机制成型'}, '木炭')).status, 'not_flagged');
  assert.equal(run(product({'商品类型': '木炭', '工艺': '机制成型'}, '木炭')).status, 'not_flagged');
  assert.equal(run(product({'材料类型': '聚酯人造毛'}, '猫狗皮毛围巾')).status, 'not_flagged');
  assert.equal(run(product({'材料类型': '棉布'}, '猫咪图案袋')).status, 'not_flagged');
  assert.equal(run(product({'日本相关知识产权侵权状态': '合法授权商品'}, '仿牌手袋'), 'JP').status, 'not_flagged');
  assert.equal(run(product({'日本相关知识产权侵权状态': '不构成侵权的平行进口商品'}), 'JP').status, 'not_flagged');
});

test('标题例外不能盖过明确事实，矛盾结构化木炭事实不能直接放行', () => {
  assert.equal(run(product({'商品类型': '木炭', '原料': '非竹木材', '工艺': '直接烧制'}, '椰壳炭')).status, 'excluded');
  assert.equal(run(product({'商品类型': '竹炭', '原料': '非竹木材', '工艺': '直接烧制'}, '竹炭')).status, 'needs_review');
});

test('非木炭商品的无冲突原料工艺不会误拦，木材直接烧制矛盾仍待核', () => {
  for (const market of ['US', 'JP']) {
    for (const attributes of [
      {'商品类型': '手机壳', '原料': '硅胶', '工艺': '注塑'},
      {'商品类型': '马克杯', '原料': '陶瓷', '工艺': '烧制'},
      {'商品类型': '手机壳', '原料': '非竹木材', '工艺': '雕刻'},
    ]) {
      const result = run(product(attributes, attributes.商品类型), market);
      assert.equal(result.status, 'not_flagged', `${market} ${JSON.stringify(attributes)}`);
      assert.deepEqual(result.missingAttributes, []);
      assert.deepEqual(result.matchedRuleIds, []);
    }
    const conflict = run(product({'商品类型': '手机壳', '原料': '非竹木材', '工艺': '直接烧制'}, '手机壳'), market);
    assert.equal(conflict.status, 'needs_review');
    assert.deepEqual(conflict.matchedRuleIds, []);
    assert.match(conflict.checks[0].reason, /冲突/);
  }
});

test('竹炭果壳炭与木材原料冲突时工艺未知不能消解，机制炭例外仍保留', () => {
  for (const market of ['US', 'JP']) {
    for (const attributes of [
      {'商品类型': '竹炭', '原料': '非竹木材', '工艺': null},
      {'商品类型': '果壳炭', '原料': '非竹木材', '工艺': '未知'},
      {'商品类型': '果核炭', '原料': '非竹木材'},
    ]) {
      const result = run(product(attributes, attributes.商品类型), market);
      assert.equal(result.status, 'needs_review', `${market} ${JSON.stringify(attributes)}`);
      assert.deepEqual(result.matchedRuleIds, []);
      assert.match(result.checks[0].reason, /冲突/);
    }
    assert.equal(run(product({'商品类型': '机制炭', '原料': '非竹木材', '工艺': null}, '机制炭'), market).status, 'not_flagged');
  }
});

test('许可与检疫条件不满足是待核，满足条件不等于全面准入', () => {
  const license = {'目录适用性': '已核实该商品与贸易方式需要出口许可证'};
  assert.equal(run(product({...license, '许可状态': '未取得'})).status, 'needs_review');
  assert.deepEqual(run(product({...license, '许可状态': '未取得'})).matchedRuleIds, ['CN-EXP-LICENSE']);
  assert.equal(run(product({...license, '许可状态': '已取得'})).status, 'not_flagged');
  assert.equal(run(product(license)).status, 'needs_review');
  assert.equal(run(product({'许可状态': '已取得'})).status, 'needs_review');
  assert.equal(run(product({...license, '许可状态': '已取的'})).status, 'needs_review');
  const scope = {'产品范围': '已核实属于指定检疫范围，例如猪肉香肠'};
  assert.equal(run(product({...scope, '必要检疫条件': '未满足'}), 'JP').status, 'needs_review');
  const satisfied = run(product({...scope, '必要检疫条件': '已满足'}), 'JP');
  assert.equal(satisfied.status, 'not_flagged');
  assert.match(satisfied.label, /未命中/);
  assert.match(satisfied.checks[0].boundary, /不自动判定全面准入/);
});

test('来源只是输入标记，不能改变属性未知或命中结论', () => {
  for (const attributeSource of ['simulation', 'provided', 'unknown']) {
    assert.equal(run(product({}, '原木烧烤炭', {attributeSource})).status, 'needs_review');
    assert.equal(run(product({'商品类型': '木炭', '原料': '非竹木材', '工艺': '直接烧制'}, '原木炭', {attributeSource})).status, 'excluded');
  }
  assert.equal(run(product()).attributeSource, 'unknown');
});

test('未知物种与非商业用途不能作为已核实的不适用依据', () => {
  assert.equal(run(product({'材料物种': '未提供', '材料类型': '皮毛', '用途': '商业销售'})).status, 'needs_review');
  assert.equal(run(product({'材料物种': '家犭', '材料类型': '皮毛', '用途': '商业销售'})).status, 'needs_review');
  assert.equal(run(product({'材料物种': '狐狸', '材料类型': '皮毛', '用途': '商业销售'})).status, 'not_flagged');
  assert.equal(run(product({'材料物种': '家犬', '材料类型': '皮毛', '用途': '非商业私人纪念'})).status, 'needs_review');
});

test('塑料、硅胶手机壳与陶瓷杯不因共用材料字段误触皮毛待核', () => {
  for (const material of ['塑料', '硅胶', '陶瓷']) {
    const result = run(product({'材料类型': material, '用途': '商业销售'}, material === '陶瓷' ? '马克杯' : '手机壳'));
    assert.equal(result.status, 'not_flagged', material);
  }
  assert.equal(run(product({'材料类型': '未知材料', '用途': '商业销售'}, '皮毛手袋')).status, 'needs_review');
  assert.equal(run(product({'材料类型': '塑料', '材料物种': '家犬', '用途': '商业销售'}, '手袋')).status, 'needs_review');
  assert.equal(run(product({'用途': '商业销售'}, '普通手机壳')).status, 'not_flagged');
  assert.equal(run(product({'商品类型': '手机壳'}, '普通手机壳')).status, 'not_flagged');
});

test('同商品同时命中禁止与条件不足时保留全部原因且禁止优先', () => {
  const result = run(product({'商品类型': '木炭', '原料': '非竹木材', '工艺': '直接烧制', '许可状态': null}, '木炭'));
  assert.equal(result.status, 'excluded');
  assert.deepEqual(result.matchedRuleIds, ['CN-EXP-CHARCOAL']);
  assert.deepEqual(result.checks.map(({status}) => status), ['excluded', 'needs_review']);
  assert.ok(result.missingAttributes.includes('许可状态'));
});

test('离线元数据按目的国提供稳定唯一版本、规则来源及覆盖边界', () => {
  assert.equal(typeof legal.legalMetadata, 'function', '离线元数据尚未实现');
  const us = legal.legalMetadata('US');
  const jp = legal.legalMetadata('JP');
  assert.equal(us.mode, 'offline');
  assert.equal(us.origin, 'CN');
  assert.equal(us.market, 'US');
  assert.equal(typeof us.version, 'string');
  assert.ok(us.version.length > 20);
  assert.equal(us.version, legal.legalMetadata('US').version);
  assert.notEqual(us.version, jp.version);
  assert.equal(us.sources.length, 3);
  assert.equal(jp.sources.length, 4);
  assert.match(us.coverage.notFlaggedMeaning, /不代表准许进口或出口/);
  assert.equal(us.sources.some(({ruleId}) => ruleId.startsWith('JP-')), false);
  us.sources[0].rawEvidence.length = 0;
  assert.ok(legal.legalMetadata('US').sources[0].rawEvidence.length > 0);
});

test('批量计数覆盖全部商品且不修改调用方输入', () => {
  assert.equal(typeof legal.screenLegal, 'function', '批量法规判定尚未实现');
  const products = samples.map((item) => ({productId: item.商品编号, title: item.标题, attributes: item.属性}));
  const input = {market: 'US', products};
  const before = structuredClone(input);
  const result = legal.screenLegal(input);
  assert.deepEqual(result.counts, {total: 11, excluded: 2, needs_review: 2, not_flagged: 7});
  assert.equal(result.metadata.market, 'US');
  assert.equal(result.results.length, 11);
  assert.deepEqual(input, before);
});

test('非法国家、属性类型、未知键和来源均返回400而非静默放行', () => {
  assert.equal(typeof legal.screenProduct, 'function', '输入校验尚未实现');
  for (const market of ['CN', 'UK', 'us', null, {}, undefined]) invalid(() => legal.screenProduct(product(), market));
  for (const value of [null, [], 'wood', true]) invalid(() => run(product(value)));
  for (const value of [false, 1, {}, [], '', ' '.repeat(3), 'a'.repeat(301)]) invalid(() => run(product({'材料类型': value})));
  invalid(() => run(product({'材枓类型': '皮毛'})));
  invalid(() => run(product({}, '商品', {attributeSource: 'official'})));
  invalid(() => run(product({}, '商品', {source: 'provided'})));
  for (const value of [null, [], {}, {productId: 3, title: '商品'}, {productId: 'P', title: 3}, {productId: 'P', title: '商品', category: []}]) invalid(() => run(value));
});

test('批量请求拒绝重复商品编号、未知外层键和超过输入上限', () => {
  assert.equal(typeof legal.screenLegal, 'function', '批量校验尚未实现');
  invalid(() => legal.screenLegal({market: 'US', products: [product(), product()]}));
  invalid(() => legal.screenLegal({market: 'US', products: [product(), product({}, '商品', {productId: ' P1 '})]}));
  for (const input of [null, [], {}, {market: 'US', products: []}, {market: 'US', products: {}}, {market: 'US', products: [product()], origin: 'JP'}]) invalid(() => legal.screenLegal(input));
  invalid(() => legal.screenLegal({market: 'US', products: Array.from({length: 501}, (_, n) => product({}, '商品', {productId: `${n}`}))}));
  invalid(() => run(product({}, 'a'.repeat(2001))));
  invalid(() => run(product({}, '商品', {productId: 'a'.repeat(129)})));
  invalid(() => run(product({}, '商品', {category: 'a'.repeat(201)})));
  const atLimit = legal.screenLegal({market: 'US', products: Array.from({length: 500}, (_, n) => product({}, '商品', {productId: `${n}`}))});
  assert.deepEqual(atLimit.counts, {total: 500, excluded: 0, needs_review: 0, not_flagged: 500});
});
