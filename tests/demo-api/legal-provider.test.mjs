import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';

const load = () => import('../../server/demo-api/legal-provider.mjs').catch(() => ({}));
const input = {market: 'GB', productScope: {category: '成人纺织服装'}, asOf: '2026-12-05'};
const now = () => new Date('2026-12-05T08:00:00Z');
const search = items => ({status: items.length ? 'ready' : 'empty', response: {Code: 0, Data: {Items: items}}});
const answer = draft => ({status: 'ready', response: {choices: [{finish_reason: 'stop', message: {content: JSON.stringify(draft)}}]}});
const document = (url, text = 'Suppliers must label textile fibre composition.') => ({url, title: '纺织品官方规定', text, status: 'readable', retrievedAt: now().toISOString(), sha256: createHash('sha256').update(text).digest('hex'), raw: {bodyBase64: Buffer.from(text).toString('base64')}, links: [], locators: [{id: 'p1', start: 0, end: text.length, text}]});

test('官方正文作为唯一提取材料，服务器身份判断覆盖模型和搜索标签', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function', '缺少法规提供者');
  const prompts = [];
  const persisted = [];
  const stages = [];
  const provider = createLegalProvider({now, adapter: async (stage, request) => {
    if (stage === 'global_search') return search([{Url: 'https://www.gov.uk/guidance/textile-labelling', Title: '官方规定', Summary: '搜索摘要不能替代正文', official: false}]);
    prompts.push(request.prompt);
    return answer({rules: [], coverage: [], evidence: [{official: true, text: '伪造正文'}]});
  }, fetchDocument: async url => document(url)});
  const result = await provider(input, {onEvidence: item => persisted.push(item), onStage: stage => stages.push(stage)});
  assert.equal(result.evidence.length, 1);
  assert.equal(result.evidence[0].official, true);
  assert.equal(result.evidence[0].authorityCountry, 'GB');
  assert.ok(result.evidence[0].authorityEvidence.url);
  assert.equal(result.evidence[0].text, 'Suppliers must label textile fibre composition.');
  assert.match(prompts[0], /Suppliers must label textile fibre composition\./);
  assert.doesNotMatch(prompts[0], /搜索摘要不能替代正文|伪造正文/);
  assert.equal(result.draft.coverage.length, 5);
  assert.ok(result.draft.coverage.every(item => item.status === 'unresolved'));
  assert.equal(result.status, 'needs_review');
  assert.equal(persisted.length, 1);
  assert.ok(stages.some(stage => stage.stage === 'claim_extract' && stage.status === 'ready'));
});

test('未知国家可研究但 .gov 后缀与模型自称不能证明主管身份', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  let extractionCalls = 0;
  const result = await createLegalProvider({now, adapter: async stage => {
    if (stage === 'claim_extract') { extractionCalls++; return answer({rules: [{id: 'fabricated'}]}); }
    return search([{Url: 'https://not-verified.gov.br/imports', official: true, country: 'BR', Summary: '无需许可'}]);
  }, fetchDocument: async url => document(url)} )({...input, market: 'BR'});
  assert.equal(result.status, 'needs_review');
  assert.equal(extractionCalls, 0);
  assert.ok(result.evidence.find(item => item.url.includes('not-verified.gov.br')).official === false);
  assert.equal(result.draft.rules.length, 0);
  assert.ok(result.draft.missingEvidence.length > 0);
});

test('重定向到未经核实的网站会失去官方身份', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  const result = await createLegalProvider({now, adapter: async () => search([{Url: 'https://www.gov.uk/rule'}]), fetchDocument: async () => document('https://external.example/rule')})(input);
  assert.equal(result.evidence[0].official, false);
  assert.equal(result.status, 'needs_review');
});

test('国际官方目录的机构路径只证明对应入口，不能提升同域无关栏目身份', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  const result = await createLegalProvider({now, adapter: async stage => stage === 'global_search' ? search([
    {Url: 'https://www.gov.br/receitafederal/imports'}, {Url: 'https://www.gov.br/unrelated/rules'},
  ]) : answer({rules: [], coverage: []}), fetchDocument: async url => url.includes('wcoomd.org')
    ? {...document(url, 'Brazil'), links: [{url: 'https://www.gov.br/receitafederal', text: 'Brazil'}]}
    : document(url)} )({...input, market: 'BR'});
  assert.equal(result.evidence.find(item => item.url.includes('/receitafederal/imports')).official, true);
  assert.ok(!result.evidence.some(item => item.url.includes('/unrelated/rules') && item.official));
});

test('限流与取消保留之前正文和逐阶段快照', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  let searches = 0;
  const provider = createLegalProvider({now, adapter: async () => ++searches === 1 ? search([{Url: 'https://www.gov.uk/rule'}]) : ({status: 'rate_limited', error: {code: 'ZHIHU_RATE_LIMITED', message: '限流'}}), fetchDocument: async url => document(url)});
  const limited = await provider(input);
  assert.equal(limited.status, 'rate_limited');
  assert.equal(limited.evidence.filter(item => !item.summaryOnly).length, 1);
  assert.ok(limited.errors.some(error => error.code === 'ZHIHU_RATE_LIMITED'));
  const controller = new AbortController();
  const aborted = await createLegalProvider({now, adapter: async () => search([{Url: 'https://www.gov.uk/rule'}]), fetchDocument: async url => document(url)})(input, {signal: controller.signal, onEvidence: () => controller.abort()});
  assert.equal(aborted.status, 'aborted');
  assert.equal(aborted.evidence.length, 1);
});

test('只有摘要或 PDF 不触发模型提取，空搜索保留五项覆盖缺口', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  let extractionCalls = 0;
  const result = await createLegalProvider({now, adapter: async stage => {
    if (stage === 'claim_extract') extractionCalls++;
    return search([{Url: 'https://www.gov.uk/rules.pdf', Summary: '所有商品都准入'}]);
  }, fetchDocument: async url => ({...document(url), status: 'unreadable', text: '', error: {code: 'LEGAL_DOCUMENT_FORMAT_UNSUPPORTED', message: '附件待解析'}})})(input);
  assert.equal(extractionCalls, 0);
  assert.equal(result.draft.rules.length, 0);
  assert.equal(result.draft.coverage.length, 5);
  assert.equal(result.status, 'needs_review');
  const empty = await createLegalProvider({now, adapter: async () => search([]), fetchDocument: async url => ({...document(url, ''), status: 'unreadable'})})(input);
  assert.equal(empty.draft.coverage.filter(item => item.status === 'unresolved').length, 5);
});

test('提供者自身限制不响应取消的上游与总调用预算', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  const timed = await createLegalProvider({now, deadlineMs: 15, adapter: () => new Promise(() => {})})(input);
  assert.equal(timed.status, 'timeout');
  let calls = 0;
  const capped = await createLegalProvider({now, maxCalls: 1, adapter: async () => { calls++; return search([{Url: 'https://www.gov.uk/rule'}]); }, fetchDocument: async url => { calls++; return document(url); }})(input);
  assert.equal(calls, 1);
  assert.equal(capped.status, 'needs_review');
  assert.ok(capped.errors.some(error => error.code === 'LEGAL_CALL_BUDGET_EXHAUSTED'));
});

test('非 ISO 国家和无效核查日期在网络调用前拒绝', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  let calls = 0;
  const provider = createLegalProvider({adapter: async () => { calls++; return search([]); }});
  await assert.rejects(provider({...input, market: 'ZZ'}), /目的国|market/);
  await assert.rejects(provider({...input, asOf: '2026-02-30'}), /日期|asOf/);
  await assert.rejects(provider({...input, productScope: {category: '服装', hsCode: '12345678901'}}), /HS/);
  assert.equal(calls, 0);
});

test('正文截断后的候选禁止规则保留例外待核，完整模型原答留在阶段记录', async () => {
  const {createLegalProvider} = await load();
  assert.equal(typeof createLegalProvider, 'function');
  let reference;
  const result = await createLegalProvider({now, maxPromptChars: 5_000, adapter: async (stage, request) => {
    if (stage === 'global_search') return search([{Url: 'https://www.gov.uk/long-rule'}]);
    const evidenceId = request.prompt.match(/"evidenceId":"([^"]+)"/)[1];
    return answer({rules: [{id: 'partial-ban', kind: 'prohibition', evidenceRefs: [{evidenceId, quote: 'Prohibited goods'}], requiredFollowups: []}], coverage: []});
  }, fetchDocument: async url => document(url, 'Prohibited goods '.repeat(5_000))})(input, {onEvidence: item => { reference = item; }});
  assert.ok(result.draft.rules[0].requiredFollowups.some(item => /正文|例外/.test(item)));
  assert.equal(reference.text.length, 85_000);
  assert.equal(reference.truncated, undefined);
  const extracted = result.stages.find(stage => stage.stage === 'claim_extract' && stage.response);
  assert.match(extracted.response.choices[0].message.content, /partial-ban/);
});

test('检索按单个官方域名与短主题发起，目的国查询使用商品英文片段', async () => {
  const {createLegalProvider} = await load();
  const queries = [];
  await createLegalProvider({now, adapter: async (stage, request) => {
    if (stage === 'global_search') { queries.push(request.query); return search([{Url: 'https://www.gov.uk/guidance/rule'}]); }
    return answer({rules: [], coverage: []});
  }, fetchDocument: async url => document(url)})({...input, productScope: {category: '成人普通纺织服装 adult cotton T-shirts'}});
  assert.equal(queries.length, 5);
  for (const query of queries) {
    assert.equal((query.match(/site:/g) ?? []).length, 1);
    assert.doesNotMatch(query, /\bGB\b|2026-12-05| OR /);
  }
  for (const query of queries.slice(2)) {
    assert.match(query, /United Kingdom/);
    assert.match(query, /adult cotton T-shirts/);
    assert.doesNotMatch(query, /成人普通纺织服装/);
  }
});

test('搜索返回商业页或限流时由官方索引定位正文，索引摘要不进入提取', async () => {
  const {createLegalProvider} = await load();
  const fetched = [];
  const prompts = [];
  let searches = 0;
  const provider = createLegalProvider({now, adapter: async (stage, request) => {
    if (stage === 'global_search') return ++searches === 1
      ? search([{Url: 'https://merchant.example/gb-standard', Summary: '商业摘要'}])
      : {status: 'rate_limited', error: {code: 'ZHIHU_RATE_LIMITED', message: '限流'}};
    prompts.push(request.prompt);
    return answer({rules: [{id: 'body-only', evidenceRefs: []}], coverage: []});
  }, fetchDocument: async url => {
    fetched.push(url);
    if (url.includes('/search/all?')) return {...document(url, '仅供发现的索引摘要'), links: [
      {url: 'https://www.gov.uk/help', text: 'Help'},
      {url: 'https://www.gov.uk/guidance/textile-labelling', text: 'Textile labelling requirements'},
    ]};
    if (url === 'https://www.gov.uk/guidance/textile-labelling') return document(url, 'Official body: textile fibre composition must be labelled.');
    return {...document(url, ''), status: 'unreadable', links: []};
  }});
  const result = await provider({...input, productScope: {category: '纺织服装 textile clothing'}});
  assert.equal(searches, 5);
  assert.equal(prompts.length, 1);
  assert.ok(fetched.includes('https://www.gov.uk/guidance/textile-labelling'));
  assert.ok(fetched.some(url => url.includes('/search/all?')));
  assert.ok(!fetched.some(url => url.includes('merchant.example')));
  assert.match(prompts[0], /Official body: textile fibre composition must be labelled/);
  assert.doesNotMatch(prompts[0], /仅供发现的索引摘要|商业摘要/);
  assert.ok(result.evidence.filter(item => item.url.includes('/search/all?')).every(item => item.summaryOnly === true));
  assert.ok(result.errors.some(error => error.code === 'ZHIHU_RATE_LIMITED'));
  assert.equal(result.draft.rules[0].id, 'body-only');
  assert.equal(result.status, 'needs_review');
  assert.ok(result.stages.filter(stage => stage.status === 'running').length <= 22);
});

test('搜索和模型同时限流仍保留官方索引发现的正文，并明确提取失败', async () => {
  const {createLegalProvider} = await load();
  let extractionCalls = 0;
  const result = await createLegalProvider({now, adapter: async stage => {
    if (stage === 'claim_extract') extractionCalls++;
    return {status: 'rate_limited', error: {code: 'ZHIHU_RATE_LIMITED', message: '限流'}};
  }, fetchDocument: async url => url.includes('/search/all?')
    ? {...document(url, '官方索引'), links: [{url: 'https://www.gov.uk/guidance/textile-labelling', text: 'Textile labelling requirements'}]}
    : url.includes('/guidance/') ? document(url) : {...document(url, ''), status: 'unreadable'}})({...input, productScope: {category: '纺织服装 textile clothing'}});
  assert.equal(extractionCalls, 1);
  assert.equal(result.status, 'rate_limited');
  assert.ok(result.evidence.some(item => item.url.includes('/guidance/') && item.status === 'readable'));
  assert.equal(result.draft.rules.length, 0);
  assert.ok(result.stages.some(stage => stage.stage === 'claim_extract' && stage.status === 'rate_limited'));
});

test('明确全网配额耗尽后跳过其余全网调用，仍允许官方发现和一次提取尝试', async () => {
  const {createLegalProvider} = await load();
  let searches = 0, extractions = 0;
  const result = await createLegalProvider({now, adapter: async stage => {
    if (stage === 'global_search') searches++;
    else extractions++;
    return {status: 'rate_limited', response: {Code: 30002, Message: 'quota exceeded'}, error: {code: 'ZHIHU_RATE_LIMITED', message: '配额耗尽'}};
  }, fetchDocument: async url => url.includes('/search/all?')
    ? {...document(url, '官方索引'), links: [{url: 'https://www.gov.uk/guidance/textile-labelling', text: 'Textile labelling requirements'}]}
    : url.includes('/guidance/') ? document(url) : {...document(url, ''), status: 'unreadable'}})({...input, productScope: {category: '纺织服装 textile clothing'}});
  assert.equal(searches, 1);
  assert.equal(extractions, 1);
  assert.equal(result.status, 'rate_limited');
  assert.equal(result.stages.filter(stage => stage.stage === 'global_search' && stage.status === 'skipped').length, 4);
  assert.ok(result.evidence.some(item => item.url.includes('/guidance/') && item.status === 'readable'));
});
