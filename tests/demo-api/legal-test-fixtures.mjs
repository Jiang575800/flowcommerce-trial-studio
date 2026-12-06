import {createHash} from 'node:crypto';

// 全部为受控测试材料，不表示任何国家的真实法规。
export const LEGAL_NOW = '2026-12-05T08:00:00.000Z';
export function legalFixture(market = 'GB', category = '普通纺织品', date = '2026-12-05') {
  const authorityQuotes = {
    cn_export_restrictions: `中国出口限制主管目录确认${category}不适用本测试出口限制。`,
    cn_export_licensing: `中国出口许可主管目录确认${category}不适用本测试出口许可。`,
    import_restrictions: `目的国进口限制主管目录确认${category}须核对下列测试材料禁令。`,
    import_licensing: `目的国进口许可主管目录确认${category}不适用本测试进口许可。`,
    product_requirements: `目的国品类主管目录确认${category}不适用其他测试品类要求。`,
  };
  const text = `${category} 的测试材质为受限材料时禁止商业进口；样品例外为真时除外。许可证已取得时满足测试许可要求。2026-01-01 生效，${date} 已核对现行版本。${Object.values(authorityQuotes).join('')}`;
  const evidence = ['CN', market].map((authorityCountry) => ({
    id: `test-${authorityCountry}`, url: `https://example.test/${authorityCountry}/law`, title: '受控测试法规', text,
    sha256: createHash('sha256').update(text).digest('hex'), retrievedAt: `${date}T07:00:00.000Z`,
    official: true, authorityCountry, authorityEvidence: '受控测试获取器确认', status: 'readable',
  }));
  const refs = (country = market) => [{evidenceId: `test-${country}`, quote: text}];
  const rule = {
    id: 'TEST-BAN', name: '受控材料禁令', topic: 'import_restrictions', kind: 'prohibition', jurisdiction: market,
    scope: {op: 'eq', field: 'category', value: category},
    condition: {op: 'eq', field: '测试材质', value: '受限材料'},
    exception: {op: 'eq', field: '样品例外', value: true}, requirement: null,
    evidenceRefs: refs(), effectiveFrom: '2026-01-01', effectiveTo: null, currentAsOf: date,
    requiredFollowups: [], fieldEvidence: Object.fromEntries(['category', '测试材质', '样品例外', 'exception', 'effectiveFrom', 'currentAsOf'].map((key) => [key, refs()])),
    examples: {
      match: {category, 测试材质: '受限材料', 样品例外: false},
      nonMatch: {category, 测试材质: '普通材料', 样品例外: false},
      missing: {category, 样品例外: false},
    },
  };
  const coverage = ['cn_export_restrictions', 'cn_export_licensing', 'import_restrictions', 'import_licensing', 'product_requirements'].map((topic) => ({
    topic, scope: {category}, status: topic === 'import_restrictions' ? 'rules_found' : 'verified_not_applicable',
    ruleIds: topic === 'import_restrictions' ? [rule.id] : [],
    evidenceRefs: refs(topic.startsWith('cn_') ? 'CN' : market),
    authorityEvidenceRefs: [{evidenceId: `test-${topic.startsWith('cn_') ? 'CN' : market}`, quote: authorityQuotes[topic], topic}],
    requiredFollowups: [], currentAsOf: date,
  }));
  return {input: {market, productScope: {category}, asOf: date}, draft: {rules: [rule], coverage, missingEvidence: []}, evidence, now: () => `${date}T08:00:00.000Z`};
}

export function legalProduct(attributes = {测试材质: '普通材料', 样品例外: false}, category = '普通纺织品') {
  return {productId: 'TEST-P1', title: '受控商品', category, attributes, attributeSource: 'provided'};
}
