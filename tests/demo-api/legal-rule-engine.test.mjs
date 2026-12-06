import {test} from 'node:test';
import assert from 'node:assert/strict';
import {legalFixture, legalProduct, LEGAL_NOW} from './legal-test-fixtures.mjs';

const engine = await import('../../server/demo-api/legal-rule-engine.mjs').catch((error) => {
  if (error.code !== 'ERR_MODULE_NOT_FOUND') throw error;
  return {};
});
const build = (fixture = legalFixture()) => {
  assert.equal(typeof engine.buildRulePack, 'function', '通用规则包构建尚未实现');
  return engine.buildRulePack(fixture.input, fixture.draft, fixture.evidence, {now: fixture.now});
};
const screen = (product, pack = build(), now = () => LEGAL_NOW) => engine.screenWithRulePack(product, pack, {now});

test('真实 ISO 国家可建立研究，伪造或非标准代码被拒绝', () => {
  assert.equal(typeof engine.validateCountry, 'function');
  for (const code of ['GB', 'DE', 'BR', 'JP', 'US', 'CN', 'ZA', 'AQ']) assert.equal(engine.validateCountry(code), code);
  for (const code of ['UK', 'ZZ', 'EU', 'gb', '', null, {}, '__proto__']) assert.throws(() => engine.validateCountry(code), {code: 'INVALID_INPUT'});
});

test('完整有据规则包区分明确禁令、已证例外、缺事实与有限未命中', () => {
  const pack = build();
  assert.equal(pack.status, 'ready');
  assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), pack).status, 'excluded');
  assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: true}), pack).status, 'not_flagged');
  const missing = screen(legalProduct({测试材质: '受限材料'}), pack);
  assert.equal(missing.status, 'needs_review');
  assert.ok(missing.missingAttributes.includes('样品例外'));
  const ordinary = screen(legalProduct(), pack);
  assert.equal(ordinary.status, 'not_flagged');
  assert.match(ordinary.label, /不代表.*合规/);
  assert.equal(ordinary.attributeSource, 'provided');
  assert.deepEqual(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), pack).matchedRuleIds, ['TEST-BAN']);
});

test('缺覆盖不放行，但明确禁令不被其余缺口抵消', () => {
  const fixture = legalFixture();
  fixture.draft.coverage = fixture.draft.coverage.filter(({topic}) => topic === 'import_restrictions');
  const pack = build(fixture);
  assert.equal(pack.coverage.length, 5);
  assert.equal(pack.status, 'needs_review');
  assert.equal(screen(legalProduct(), pack).status, 'needs_review');
  assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), pack).status, 'excluded');
});

test('空包、无引用的不适用、伪造规则绑定和必要后续未完成均待核', () => {
  for (const mutate of [
    (f) => { f.draft.rules = []; f.draft.coverage = []; },
    (f) => { f.draft.coverage[0].evidenceRefs = []; },
    (f) => { f.draft.coverage[2].ruleIds = ['不存在']; },
    (f) => { f.draft.coverage[1].requiredFollowups = ['待取得许可目录']; },
    (f) => { f.draft.missingEvidence = ['主管机构附件不可读']; },
  ]) {
    const fixture = legalFixture(); mutate(fixture);
    assert.equal(screen(legalProduct(), build(fixture)).status, 'needs_review');
  }
});

test('官方身份、正文原句、时效、例外和样例任一校验失败不能硬排除', () => {
  for (const mutate of [
    (f) => { f.evidence[1].official = false; },
    (f) => { f.evidence[1].status = 'unreadable'; },
    (f) => { f.evidence[1].authorityCountry = 'FR'; },
    (f) => { f.draft.rules[0].evidenceRefs[0].quote = '正文没有包含的虚构条款原句'; },
    (f) => { delete f.draft.rules[0].fieldEvidence.测试材质; },
    (f) => { delete f.draft.rules[0].fieldEvidence.exception; },
    (f) => { delete f.draft.rules[0].fieldEvidence.currentAsOf; },
    (f) => { f.draft.rules[0].effectiveFrom = '2027-01-01'; },
    (f) => { f.draft.rules[0].effectiveTo = '2026-11-01'; },
    (f) => { f.draft.rules[0].currentAsOf = '2026-11-01'; },
    (f) => { f.draft.rules[0].requiredFollowups = ['尚未取得例外附件']; },
    (f) => { f.draft.rules[0].examples.nonMatch = f.draft.rules[0].examples.match; },
    (f) => { f.draft.rules[0].conflicts = ['相反官方文件待核']; },
    (f) => { f.draft.conflicts = ['两项官方解释相冲突']; },
  ]) {
    const fixture = legalFixture(); mutate(fixture);
    const pack = build(fixture);
    assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), pack).status, 'needs_review', JSON.stringify(pack.rules[0].validationErrors));
    assert.ok(pack.missingEvidence.length > 0);
  }
});

test('未知值经 not、all 与 any 仍保留未知，且正常短路可排除不相关未知', () => {
  const fixture = legalFixture();
  const rule = fixture.draft.rules[0];
  rule.condition = {op: 'not', arg: {op: 'eq', field: '测试材质', value: '普通材料'}};
  const pack = build(fixture);
  for (const value of [undefined, null, '未知', 'unknown', '待核', '未知材料', '材料待确认']) {
    assert.equal(screen(legalProduct({测试材质: value, 样品例外: false}), pack).status, 'needs_review');
  }
  assert.equal(screen(legalProduct({测试材质: '普通材料'}), pack).status, 'not_flagged');
  rule.condition = {op: 'any', args: [{op: 'eq', field: '测试材质', value: '受限材料'}, {op: 'eq', field: '许可证', value: '未取得'}]};
  rule.fieldEvidence.许可证 = rule.evidenceRefs;
  rule.examples.nonMatch.许可证 = '已取得';
  const anyPack = build(fixture);
  assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), anyPack).status, 'excluded');
  assert.equal(screen(legalProduct({测试材质: '普通材料', 样品例外: false}), anyPack).status, 'needs_review');
});

test('数值比较、集合条件和许可要求使用动态属性定义', () => {
  const fixture = legalFixture();
  const rule = fixture.draft.rules[0];
  rule.kind = 'requirement';
  rule.condition = {op: 'all', args: [{op: 'in', field: '测试材质', values: ['受限材料', '受控合金']}, {op: 'gte', field: '含量', value: 10}]};
  rule.requirement = {op: 'eq', field: '许可证', value: true};
  for (const field of ['含量', '许可证']) rule.fieldEvidence[field] = rule.evidenceRefs;
  rule.examples.match = {category: fixture.input.productScope.category, 测试材质: '受限材料', 含量: 10, 样品例外: false, 许可证: false};
  rule.examples.nonMatch = {...rule.examples.match, 许可证: true};
  rule.examples.missing = {...rule.examples.match}; delete rule.examples.missing.许可证;
  const pack = build(fixture);
  assert.equal(pack.status, 'ready');
  const absent = screen(legalProduct({测试材质: '受控合金', 含量: 11, 样品例外: false}), pack);
  assert.equal(absent.status, 'needs_review');
  assert.ok(absent.missingAttributes.includes('许可证'));
  assert.equal(screen(legalProduct({测试材质: '受控合金', 含量: 11, 样品例外: false, 许可证: true}), pack).status, 'not_flagged');
  assert.equal(screen(legalProduct({测试材质: '受控合金', 含量: 9}), pack).status, 'not_flagged');
  assert.throws(() => screen(legalProduct({含量: '十一'}), pack), {code: 'INVALID_INPUT'});
});

test('恶意或畸形 AST 不执行且不放行，原型字段被拒绝', () => {
  for (const expression of [
    {op: 'eval', code: 'process.exit(1)'}, {op: 'all', args: []}, {op: 'not'},
    {op: 'eq', field: 'constructor', value: true}, {op: 'gte', field: '含量', value: '10'},
    {op: 'eq', field: '测试材质', value: '受限材料', extra: '任意字段'},
  ]) {
    const fixture = legalFixture(); fixture.draft.rules[0].condition = expression;
    assert.equal(screen(legalProduct(), build(fixture)).status, 'needs_review');
  }
  const fixture = legalFixture(); fixture.draft.rules[0].condition = JSON.parse('{"op":"eq","field":"测试材质","value":"受限材料","__proto__":{"polluted":true}}');
  assert.throws(() => build(fixture), {code: 'INVALID_INPUT'});
  assert.equal({}.polluted, undefined);
  const pack = build();
  assert.throws(() => screen(legalProduct(JSON.parse('{"__proto__":{"x":1}}')), pack), {code: 'INVALID_INPUT'});
  assert.throws(() => screen(legalProduct(Object.create({测试材质: '普通材料'})), pack), {code: 'INVALID_INPUT'});
});

test('未知商品类别、范围不符和 HS 不明不得使用已核查范围放行', () => {
  const pack = build();
  for (const category of ['其他品类', '未知', undefined]) {
    const product = legalProduct(); product.category = category;
    assert.equal(screen(product, pack).status, 'needs_review');
  }
  const fixture = legalFixture(); fixture.input.productScope.hsCode = '610910';
  for (const item of fixture.draft.coverage) item.scope.hsCode = '610910';
  const hsPack = build(fixture);
  assert.equal(screen(legalProduct(), hsPack).status, 'needs_review');
  assert.equal(screen(legalProduct({测试材质: '普通材料', hsCode: '610910'}), hsPack).status, 'not_flagged');
});

test('未来核查日期被拒绝，历史、已过期、未来或陈旧抓取均不推荐', () => {
  const future = legalFixture(); future.input.asOf = '2026-12-06';
  assert.throws(() => build(future), {code: 'INVALID_INPUT'});
  const historical = legalFixture('GB', '普通纺织品', '2026-11-01'); historical.now = () => LEGAL_NOW;
  assert.equal(screen(legalProduct(), build(historical)).status, 'needs_review');
  assert.equal(screen(legalProduct(), build(), () => '2026-12-13T08:00:00.000Z').status, 'needs_review');
  for (const retrievedAt of ['2026-12-06T07:00:00Z', '2026-11-20T07:00:00Z']) {
    const fixture = legalFixture(); fixture.evidence[1].retrievedAt = retrievedAt;
    assert.equal(screen(legalProduct(), build(fixture)).status, 'needs_review');
  }
});

test('全包内容参与稳定版本，调用方不能意外改写输入或元数据', () => {
  const fixture = legalFixture(); const before = structuredClone({input: fixture.input, draft: fixture.draft, evidence: fixture.evidence});
  const pack = build(fixture);
  assert.match(pack.version, /^online-[a-f0-9]{64}$/);
  assert.equal(pack.version, build(fixture).version);
  assert.deepEqual({input: fixture.input, draft: fixture.draft, evidence: fixture.evidence}, before);
  fixture.evidence[0].title = '不同证据标题';
  assert.notEqual(pack.version, build(fixture).version);
  const metadata = engine.rulePackMetadata(pack, {now: () => LEGAL_NOW});
  assert.equal(metadata.mode, 'online');
  assert.equal(metadata.market, 'GB');
  assert.equal(metadata.coverage.complete, true);
  metadata.sources[0].title = '改变返回值';
  assert.notEqual(pack.evidence[0].title, '改变返回值');
});

test('无关旧证据不撤销仍有现行充分依据的禁令', () => {
  const fixture = legalFixture();
  fixture.evidence[0].retrievedAt = '2026-10-01T07:00:00Z';
  const pack = build(fixture);
  assert.equal(pack.status, 'needs_review');
  assert.equal(screen(legalProduct(), pack).status, 'needs_review');
  assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), pack).status, 'excluded');
});

test('范围 HS 编码必须保留文本格式，不能靠数值强制转换通过', () => {
  for (const hsCode of [610910, '6109', '61091', '61091012345']) {
    const fixture = legalFixture(); fixture.input.productScope.hsCode = hsCode;
    assert.throws(() => build(fixture), {code: 'INVALID_INPUT'});
  }
});

test('冻结包可经 JSON 持久化重放，改动证据或规则后拒绝原版本', () => {
  const pack = build();
  const restored = JSON.parse(JSON.stringify(pack));
  assert.deepEqual(screen(legalProduct(), restored), screen(legalProduct(), pack));
  const tampered = JSON.parse(JSON.stringify(pack));
  tampered.rules[0].condition.value = '普通材料';
  assert.throws(() => screen(legalProduct(), tampered), {code: 'INVALID_INPUT'});
  const wrongEvidence = JSON.parse(JSON.stringify(pack));
  wrongEvidence.evidence[1].official = false;
  assert.throws(() => engine.rulePackMetadata(wrongEvidence, {now: () => LEGAL_NOW}), {code: 'INVALID_INPUT'});
  assert.throws(() => { pack.rules[0].condition.value = '普通材料'; }, TypeError);
  const shallowFrozen = Object.freeze(JSON.parse(JSON.stringify(pack)));
  assert.equal(screen(legalProduct(), shallowFrozen).status, 'not_flagged');
  assert.throws(() => { shallowFrozen.rules[0].condition.value = '普通材料'; }, TypeError);
});

test('市场元数据只带来源摘要，正文与大体积原始响应留在规则包', () => {
  const fixture = legalFixture();
  fixture.evidence[0].raw = {bodyBase64: '测试原始响应'};
  fixture.evidence[0].locators = ['正文第1行'];
  fixture.evidence[0].links = ['https://example.test/attachment'];
  const pack = build(fixture);
  const source = engine.rulePackMetadata(pack, {now: fixture.now}).sources[0];
  assert.equal(source.raw, undefined);
  assert.equal(source.text, undefined);
  assert.equal(source.locators, undefined);
  assert.equal(source.links, undefined);
  assert.equal(source.sha256, fixture.evidence[0].sha256);
  assert.deepEqual(pack.evidence[0].raw, {bodyBase64: '测试原始响应'});
});

test('所有数值比较边界按闭开关系求值，不以字符串代替数值', () => {
  for (const [op, match, nonMatch, boundary] of [['gt', 11, 9, false], ['gte', 11, 9, true], ['lt', 9, 11, false], ['lte', 9, 11, true]]) {
    const fixture = legalFixture(); const rule = fixture.draft.rules[0];
    rule.condition = {op, field: '含量', value: 10};
    rule.fieldEvidence.含量 = rule.evidenceRefs;
    rule.examples.match = {category: fixture.input.productScope.category, 含量: match, 样品例外: false};
    rule.examples.nonMatch = {...rule.examples.match, 含量: nonMatch};
    const pack = build(fixture);
    assert.equal(pack.status, 'ready');
    assert.equal(screen(legalProduct({含量: 10, 样品例外: false}), pack).status, boundary ? 'excluded' : 'not_flagged', op);
    assert.throws(() => screen(legalProduct({含量: '10', 样品例外: false}), pack), {code: 'INVALID_INPUT'});
  }
});

test('同一进口禁令不能冒充进口许可和品类要求的完整覆盖', () => {
  const fixture = legalFixture();
  for (const item of fixture.draft.coverage.filter(({topic}) => !topic.startsWith('cn_'))) {
    item.status = 'rules_found'; item.ruleIds = ['TEST-BAN'];
  }
  const pack = build(fixture);
  assert.equal(pack.status, 'needs_review');
  assert.equal(pack.coverage.find(({topic}) => topic === 'import_restrictions').status, 'rules_found');
  for (const topic of ['import_licensing', 'product_requirements']) assert.equal(pack.coverage.find((item) => item.topic === topic).status, 'unresolved');
  assert.equal(screen(legalProduct(), pack).status, 'needs_review');
  assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), pack).status, 'excluded');
});

test('规则必须绑定固定清单主题，管辖国匹配且禁止规则不能顶替许可', () => {
  for (const topic of [undefined, 'other', 'cn_export_restrictions', 'cn_export_licensing', 'import_licensing']) {
    const fixture = legalFixture(); fixture.draft.rules[0].topic = topic;
    const pack = build(fixture);
    assert.equal(pack.rules[0].status, 'needs_review', String(topic));
    assert.equal(screen(legalProduct({测试材质: '受限材料', 样品例外: false}), pack).status, 'needs_review');
  }
});

test('覆盖范围及主题主管引文缺失、错位和无正文依据均不能宣称完整', () => {
  for (const mutate of [
    (item) => { delete item.scope; },
    (item) => { item.scope.category = '其他类别'; },
    (item) => { item.scope.hsCode = '610910'; },
    (item) => { delete item.authorityEvidenceRefs; },
    (item) => { item.authorityEvidenceRefs = []; },
    (item) => { delete item.authorityEvidenceRefs[0].topic; },
    (item) => { item.authorityEvidenceRefs[0].topic = 'import_restrictions'; },
    (item) => { item.authorityEvidenceRefs[0].quote = '没有这段原文的虚构主管确认'; },
    (item) => { item.authorityEvidenceRefs[0].evidenceId = 'test-CN'; },
  ]) {
    const fixture = legalFixture();
    mutate(fixture.draft.coverage.find(({topic}) => topic === 'import_licensing'));
    const pack = build(fixture);
    assert.equal(pack.coverage.find(({topic}) => topic === 'import_licensing').status, 'unresolved');
    assert.equal(screen(legalProduct(), pack).status, 'needs_review');
  }
});

test('独立许可规则可完成对应主题，同一官方文件可用逐主题原句证明覆盖', () => {
  const fixture = legalFixture();
  const license = structuredClone(fixture.draft.rules[0]);
  Object.assign(license, {id: 'TEST-LICENSE', name: '受控进口许可', topic: 'import_licensing', kind: 'requirement', requirement: {op: 'eq', field: '许可证', value: true}});
  license.fieldEvidence.许可证 = structuredClone(license.evidenceRefs);
  license.examples.match.许可证 = false;
  license.examples.nonMatch = {...license.examples.match, 许可证: true};
  fixture.draft.rules.push(license);
  const coverage = fixture.draft.coverage.find(({topic}) => topic === 'import_licensing');
  coverage.status = 'rules_found'; coverage.ruleIds = [license.id];
  const pack = build(fixture);
  assert.equal(pack.status, 'ready');
  assert.equal(pack.rules[1].status, 'active');
  assert.equal(screen(legalProduct(), pack).status, 'not_flagged');
});
