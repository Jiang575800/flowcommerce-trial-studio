import assert from 'node:assert/strict';
import test from 'node:test';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {researchCommunity} from '../../server/demo-api/community-research.mjs';
import {zhihuArguments, parseZhihuResult} from '../../server/demo-api/zhihu-adapter.mjs';

const productType = '男士平角内裤';
const questionUrl = id => 'https://www.zhihu.com/question/' + id;
const response = (items, extra) => ({response: {Code: 0, Data: {Items: items, ...extra}}});
const answer = (id, text, key = 'ContentText') => ({
  Title: '男士平角内裤体验', ContentType: 'Answer', ContentID: id,
  Url: questionUrl('123') + '/answer/' + id + '?utm_source=test', [key]: text,
});
function research(t, mode = 'live') {
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  return [store, store.createContext({productType, modes: {community: mode, sourcing: 'simulation'}})];
}

test('CLI 参数有界，区分鉴权、限流、空结果及坏 JSON', () => {
  assert.deepEqual(zhihuArguments('question_answers', {questionUrl: questionUrl('123'), limit: 3}, 15_000),
    ['question', 'answers', '--question-url', questionUrl('123'), '--limit', '3', '--timeout', '15000ms']);
  assert.equal(parseZhihuResult('zhihu_search', 3, '{"Code":20001}').status, 'authorization_required');
  assert.equal(parseZhihuResult('zhihu_search', 4, '{"Code":30001}').status, 'rate_limited');
  assert.equal(parseZhihuResult('zhihu_search', 0, '{}').status, 'upstream_error');
  assert.equal(parseZhihuResult('zhihu_search', 0, JSON.stringify(response([]).response)).status, 'empty');
  assert.equal(parseZhihuResult('claim_extract', 0, '{bad').status, 'needs_review');
});

test('主链最多五次，保留分页、重复出处、精选评论和相反观点', async t => {
  const [store, context] = research(t);
  const calls = [];
  const adapter = async (stage, request, options) => {
    calls.push({stage, request});
    assert.equal(options.signal.aborted, false);
    assert.ok(options.timeoutMs <= (stage === 'claim_extract' ? 30_000 : 15_000));
    if (stage === 'zhihu_search') return response([{
      ...answer('456', '试穿会卷边'), CommentInfoList: [{Content: '骑车时倒不会卷边'}],
      UnmappedMetric: 3, 'access_secret': 'fixture-sensitive',
    }, answer('789', '商品卡优惠，店铺推广')]);
    if (stage === 'question_recommend') return response(['123','234','345'].map(id => ({Title: productType, Url: questionUrl(id)})));
    if (stage === 'question_answers') return response([answer('456', '通勤走路时会卷边', 'Summary')], {Paging: {IsEnd: false, NextOffset: 8}});
    const comment = request.fragments.find(fragment => fragment.text === '骑车时倒不会卷边');
    const source = request.fragments.find(fragment => fragment.text === '通勤走路时会卷边');
    return {response: {choices: [{finish_reason: 'stop', message: {content: JSON.stringify({claims: [
      {type: 'counterexample', text: '骑车没有卷边', evidenceId: comment.evidenceId, fragmentId: comment.fragmentId, quote: comment.text, stance: 'counter'},
      {type: 'problem', text: '通勤时会卷边', evidenceId: source.evidenceId, fragmentId: source.fragmentId, quote: source.text, stance: 'support'},
      {type: 'method', text: '虚构做法', evidenceId: 'other_research', quote: '虚构原句', stance: 'support'},
    ]})}}]}};
  };
  const result = await researchCommunity(store, context, {action: 'collect'}, {adapter});
  assert.equal(result.status, 'partial');
  assert.deepEqual(calls.map(x => x.stage), ['zhihu_search', 'question_recommend', 'question_answers', 'question_answers', 'claim_extract']);
  assert.deepEqual(calls.filter(x => x.stage === 'question_answers').map(x => x.request.limit), [3, 3]);
  assert.ok(result.stages.filter(x => x.stage === 'question_answers').every(x => x.coverage.paging.NextOffset === 8));
  const merged = result.evidence.find(x => x.kind === 'answer' && x.contentKey.endsWith(':456'));
  assert.equal(merged.snapshotIds.length, 3);
  assert.deepEqual(merged.fragments.map(x => x.textExtent), ['title_only', 'search_excerpt', 'answer_summary']);
  assert.equal(result.evidence.find(x => x.kind === 'selected_comment').relation.parentEvidenceId, merged.id);
  assert.ok(result.evidence.find(x => x.contentKey.endsWith(':789')).relation.notes.some(note => note.includes('推广')));
  assert.equal(result.claims.find(x => x.type === 'counterexample').stance, 'counter');
  assert.equal(result.claims.find(x => x.type === 'method').status, 'needs_review');
  assert.deepEqual(result.claims.find(x => x.type === 'method').evidenceRefs, []);
  const saved = store.getRecord('snapshot', result.stages[0].id, context.id);
  assert.equal(saved.payload.response.Data.Items[0].UnmappedMetric, 3);
  assert.ok(!JSON.stringify(saved).includes('fixture-sensitive'));
});

test('超时和限流保留成功内容，抽取失败不生成固定观点', async t => {
  const [store, context] = research(t);
  const result = await researchCommunity(store, context, {action: 'collect'}, {adapter: async stage => {
    if (stage === 'zhihu_search') return response([answer('456', '走路会卷边')]);
    if (stage === 'question_recommend') return {status: 'rate_limited', response: {Code: 30001}};
    return {status: 'timeout', response: null};
  }});
  assert.equal(result.status, 'partial');
  assert.ok(result.evidence.some(item => item.kind === 'answer'));
  assert.ok(result.stages.some(stage => stage.status === 'timeout'));
  assert.ok(result.stages.some(stage => stage.status === 'rate_limited'));
  assert.deepEqual(result.claims, []);
});

test('仿真使用固定样本走同一引文验证，recorded 缺登记不调用实时适配器', async t => {
  const [store, context] = research(t, 'simulation');
  const result = await researchCommunity(store, context, {action: 'collect'});
  assert.ok(result.claims.some(claim => claim.type === 'method' && claim.status === 'supported_excerpt'));
  assert.ok(result.evidence.some(item => item.kind === 'selected_comment'));
  assert.equal(result.stages.every(stage => stage.mode === 'simulation'), true);
  const [other, recorded] = research(t, 'recorded');
  await assert.rejects(researchCommunity(other, recorded, {action: 'collect'}, {adapter: () => assert.fail('真实重放未登记')}), {code: 'REPLAY_NOT_FOUND'});
});

test('补证指定资料范围，解释只引用现有材料且不增加证据', async t => {
  const [store, context] = research(t);
  const reference = store.putRecord('evidence', {
    contextId: context.id, contentKey: 'answer:1', kind: 'answer',
    fragments: [{fragmentId: 'frag_prior', text: '腰口太紧，坐下时勒。', textExtent: 'answer_summary'}],
    relation: {relevance: 'relevant', notes: []},
  });
  const claim = store.putRecord('claim', {
    contextId: context.id, type: 'author_cause', text: '作者认为腰口太紧。', status: 'supported_excerpt',
    evidenceRefs: [{evidenceId: reference.id, fragmentId: 'frag_prior', quote: '腰口太紧'}],
  });
  const previous = process.env.ZHIHU_KNOWLEDGE_BASE_IDS;
  process.env.ZHIHU_KNOWLEDGE_BASE_IDS = '123,456';
  t.after(() => { if (previous === undefined) delete process.env.ZHIHU_KNOWLEDGE_BASE_IDS; else process.env.ZHIHU_KNOWLEDGE_BASE_IDS = previous; });
  const calls = [];
  const adapter = async (stage, request) => {
    calls.push({stage, request});
    if (stage === 'knowledge_search') return response([{Title: '版型资料', Content: ['版型资料第一段', '版型资料第二段']}]);
    if (stage === 'explain') return {response: {choices: [{finish_reason: 'stop', message: {content: '已有观点的中文说明。'}}]}};
    return {response: {choices: [{finish_reason: 'stop', message: {content: '{"claims":[]}'}}]}};
  };
  await assert.rejects(researchCommunity(store, context, {
    action: 'supplement', source: 'knowledge', claimIds: [claim.id], knowledgeScope: {kind: 'public', ids: ['123']},
  }, {adapter}), {code: 'INVALID_RESEARCH_INPUT'});
  const supplement = await researchCommunity(store, context, {
    action: 'supplement', source: 'knowledge', claimIds: [claim.id], knowledgeScope: {kind: 'specified', ids: ['123','456']},
  }, {adapter});
  assert.deepEqual(calls.map(x => x.stage), ['knowledge_search', 'claim_extract']);
  assert.deepEqual(calls[0].request.knowledgeScope, {kind: 'specified', ids: ['123','456']});
  assert.deepEqual(supplement.evidence[0].fragments.slice(1).map(fragment => fragment.text), ['版型资料第一段','版型资料第二段']);
  calls.length = 0;
  const explain = await researchCommunity(store, context, {action: 'explain', claimIds: [claim.id]}, {adapter});
  assert.deepEqual(calls.map(x => x.stage), ['explain']);
  assert.deepEqual(calls[0].request.fragments.map(x => x.evidenceId), [reference.id]);
  assert.deepEqual(explain.evidence, []);
  assert.deepEqual(explain.claims, []);
  assert.equal(explain.stages[0].status, 'needs_review');
  assert.equal(explain.status, 'needs_review');
});

test('分析预算算入 JSON 和提示文本；截去的片段不能当合法引文', async t => {
  const [store, context] = research(t);
  const omitted = '这里已超出预算';
  const adapter = async (stage, request) => {
    if (stage === 'zhihu_search') return response([{...answer('456', ('案例"' + '\n').repeat(8_000) + omitted), Url: 'https://zhuanlan.zhihu.com/p/456'}]);
    if (stage === 'question_recommend') return response([]);
    assert.equal(stage, 'claim_extract');
    const [first] = request.fragments;
    assert.ok(request.prompt.length <= 24_000);
    assert.ok(!first.text.includes(omitted));
    return {response: {choices: [{finish_reason: 'stop', message: {content: JSON.stringify({claims: [
      {type: 'problem', text: '片段截断后的内容不应可引用', evidenceId: first.evidenceId, fragmentId: first.fragmentId, quote: omitted, stance: 'support'},
    ]})}}]}};
  };
  const result = await researchCommunity(store, context, {action: 'collect'}, {adapter});
  assert.equal(result.coverage.analysis.truncatedFragments, 1);
  assert.equal(result.coverage.calls, 3);
  assert.equal(result.claims[0].status, 'needs_review');
});

test('HTTP 取消会中止注入适配器，忽略信号的迟到结果不会写入阶段', async t => {
  const [store, context] = research(t);
  const controller = new AbortController();
  let late;
  let started;
  const entered = new Promise(resolve => { started = resolve; });
  const pending = researchCommunity(store, context, {action: 'collect'}, {signal: controller.signal,
    adapter: (stage, request, options) => new Promise(resolve => { late = resolve; started(options.signal); }),
  });
  const processSignal = await entered;
  controller.abort();
  const result = await pending;
  assert.equal(processSignal.aborted, true);
  assert.equal(result.status, 'timeout');
  late(response([answer('456', '迟到资料')]));
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(store.listRecords('snapshot', context.id), []);
});

test('以知乎链接的回答 ID 去重，并将全网转载记为同一回答', async t => {
  const [store, context] = research(t);
  const source = await researchCommunity(store, context, {action: 'collect'}, {adapter: async (stage, request) => {
    if (stage === 'zhihu_search') return response([{...answer('-99', '通勤时裤腿会卷边。'), Url: 'https://www.zhihu.com/answer/456?utm_source=test'}]);
    if (stage === 'question_recommend') return response([{Title: productType, Url: questionUrl('123')}]);
    if (stage === 'question_answers') return response([{ContentToken:'456', Url: questionUrl('123') + '/answer/456', Summary:'通勤时卷边要整理裤腿。'}]);
    const fragment = request.fragments[0];
    return {response: {choices: [{finish_reason: 'stop', message: {content: JSON.stringify({claims: [
      {type:'problem', text:'通勤时卷边。', evidenceId:fragment.evidenceId, fragmentId:fragment.fragmentId, quote:fragment.text, stance:'support'},
    ]})}}]}};
  }});
  const evidence = source.evidence.filter(item => item.kind === 'answer');
  assert.equal(evidence.length, 1);
  assert.equal(evidence[0].contentKey, 'answer:456');
  assert.equal(evidence[0].snapshotIds.length, 2);
  const calls = [];
  const result = await researchCommunity(store, context, {action:'supplement', source:'global', claimIds:[source.claims[0].id]}, {adapter: async stage => {
    calls.push(stage);
    assert.equal(stage, 'global_search');
    return response([{Title:productType, Url:'https://www.zhihu.com/answer/456', ContentText:'通勤时裤腿会卷边。'}]);
  }});
  assert.equal(result.evidence[0].relation.duplicateOf, evidence[0].id);
  assert.deepEqual(calls, ['global_search']);
  assert.deepEqual(result.claims, []);
});

test('指定知识库必须命中本机允许列表，公开范围仍可直接调用', async t => {
  const [store, context] = research(t);
  const prior = process.env.ZHIHU_KNOWLEDGE_BASE_IDS;
  t.after(() => { if (prior === undefined) delete process.env.ZHIHU_KNOWLEDGE_BASE_IDS; else process.env.ZHIHU_KNOWLEDGE_BASE_IDS = prior; });
  const claim = store.putRecord('claim', {contextId:context.id, type:'method', text:'量裤腿长度', evidenceRefs:[]});
  const query = {action:'supplement', source:'knowledge', claimIds:[claim.id], knowledgeScope:{kind:'specified', ids:['123','456']}};
  const calls = [];
  const adapter = async (stage, request) => { calls.push(request.knowledgeScope); return response([]); };
  delete process.env.ZHIHU_KNOWLEDGE_BASE_IDS;
  assert.equal((await researchCommunity(store, context, query, {adapter})).status, 'not_enabled');
  process.env.ZHIHU_KNOWLEDGE_BASE_IDS = '123';
  assert.equal((await researchCommunity(store, context, query, {adapter})).status, 'authorization_required');
  assert.deepEqual(calls, []);
  assert.equal((await researchCommunity(store, context, {...query, knowledgeScope:{kind:'public'}}, {adapter})).status, 'empty');
  assert.deepEqual(calls, [{kind:'public'}]);
});

test('回答必须有自己的相关内容，偏题不送入分析且不明引文保留待核', async t => {
  const [store, context] = research(t);
  const result = await researchCommunity(store, context, {action:'collect'}, {adapter: async (stage, request) => {
    if (stage === 'zhihu_search') return response([]);
    if (stage === 'question_recommend') return response([{Title:productType, Url:questionUrl('123')}]);
    if (stage === 'question_answers') return response([
      {ContentToken:'1', Summary:'女士塑身衣用于搭配连衣裙。'},
      {ContentToken:'2', Summary:'挺好用的。'},
    ]);
    assert.ok(request.fragments.every(fragment => !fragment.text.includes('塑身衣')));
    const fragment = request.fragments[0];
    return {response:{choices:[{finish_reason:'stop',message:{content:JSON.stringify({claims:[
      {type:'problem', text:'用途未知', stance:'unknown', evidenceId:fragment.evidenceId, fragmentId:fragment.fragmentId, quote:fragment.text},
    ]})}}]}};
  }});
  assert.equal(result.evidence.find(item => item.contentKey.endsWith(':1')).relation.relevance, 'off_topic');
  assert.ok(['unknown','contextual'].includes(result.evidence.find(item => item.contentKey.endsWith(':2')).relation.relevance));
  assert.equal(result.claims[0].status, 'needs_review');
});

test('社区仿真清单核对市场与平台归属', async t => {
  const [store] = research(t, 'simulation');
  for (const selectionRef of [{market:'US',platform:'amazon'}, {market:'JP',platform:'tiktok_shop'}]) {
    const context = store.createContext({productType:'手机壳',selectionRef,modes:{community:'simulation',sourcing:'simulation'}});
    await assert.rejects(researchCommunity(store, context, {action:'collect'}), {code:'REPLAY_NOT_FOUND'});
  }
  const japanese = store.createContext({productType:'手机壳',selectionRef:{market:'JP',platform:'amazon'},modes:{community:'simulation',sourcing:'simulation'}});
  assert.equal((await researchCommunity(store, japanese, {action:'collect'})).status, 'ready');
});

test('登记真实社区回执离线重放，原时间和模型原文保留且引文映射到新研究', async t => {
  const [store] = research(t, 'recorded');
  const contextFor = (market, platform = 'amazon') => store.createContext({
    productType, selectionRef:{market,platform}, modes:{community:'recorded',sourcing:'recorded'},
  });
  const adapter = () => assert.fail('录制重放不允许取实时资料');
  const options = {adapter};
  const first = await researchCommunity(store, contextFor('US'), {action:'collect'}, options);
  const second = await researchCommunity(store, contextFor('US'), {action:'collect'}, options);
  assert.equal(first.coverage.calls, 0);
  assert.equal(first.status, 'partial');
  assert.deepEqual(first.stages.map(stage=>[stage.stage,stage.status]), [
    ['zhihu_search','ready'], ['question_recommend','ready'], ['question_answers','ready'],
    ['question_answers','rate_limited'], ['claim_extract','ready'],
  ]);
  assert.equal(first.stages[0].retrievedAt, '2026-12-04T18:51:03.497Z');
  assert.equal(first.claims.length, 11);
  assert.ok(first.claims.every(claim => claim.status === 'supported_excerpt'));
  const comparable = (result) => result.claims.map(({type,text,stance,status,evidenceRefs})=>({
    type,text,stance,status,evidenceRefs:evidenceRefs.map(ref=>{
      const item = result.evidence.find(evidence=>evidence.id===ref.evidenceId);
      const fragment = item?.fragments.find(candidate=>candidate.fragmentId===ref.fragmentId);
      assert.ok(fragment?.text.includes(ref.quote));
      return ref.quote;
    }),
  }));
  assert.deepEqual(comparable(first), comparable(second));
  const extract= result=>store.getRecord('snapshot',result.stages.at(-1).id,result.stages.at(-1).contextId);
  assert.deepEqual(extract(first).payload, extract(second).payload);
  assert.equal(extract(first).retrievedAt, '2026-12-04T18:51:11.944Z');
  const rawRef=JSON.parse(extract(first).payload.response.choices[0].message.content).claims[0].evidenceRefs[0];
  assert.notEqual(rawRef.evidenceId,first.claims[0].evidenceRefs[0].evidenceId);
  assert.notEqual(first.claims[0].evidenceRefs[0].evidenceId,second.claims[0].evidenceRefs[0].evidenceId);
  await assert.rejects(researchCommunity(store, contextFor('JP'), {action:'collect'}, options), {code:'REPLAY_NOT_FOUND'});
  await assert.rejects(researchCommunity(store, contextFor('US','tiktok_shop'), {action:'collect'}, options), {code:'REPLAY_NOT_FOUND'});
});
