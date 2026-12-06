import assert from 'node:assert/strict';
import test from 'node:test';
import {createHash, createHmac} from 'node:crypto';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';
import {researchSuppliers, selectResearchSupplier} from '../../server/demo-api/supplier-research.mjs';
import {request1688} from '../../server/demo-api/supplier-adapter.mjs';
import {createSite} from '../../routes.js';

function setup(t, sourcing = 'simulation') {
  const store = new ResearchStore(':memory:');
  t.after(() => store.close());
  const context = store.createContext({productType: '男士平角内裤', purchaseQuantity: 120, modes: {community: 'simulation', sourcing}});
  return {store, context};
}
const conversion = {purchaseUnit: '条', salesUnit: '套', purchaseUnitsPerSalesUnit: 3, source: 'simulation'};

test('找货使用固定类型和数量，并只携带选中的已引用属性词', async t => {
  const {store, context} = setup(t, 'live');
  const chosen = store.putRecord('claim', {contextId: context.id, status: 'supported_excerpt'});
  const unused = store.putRecord('claim', {contextId: context.id, status: 'needs_review'});
  const tags = [{text: '长裤腿', claimId: chosen.id}];
  let actual;
  const adapter = async request => {
    actual = request;
    return {status: 'ready', response: {model: {data: [{itemId: 23, skuId: 45, title: '男士平角内裤', currentPrice: 8, unit: '条', quantityBegin: 150, extraField: {example: true}}]}}};
  };
  const result = await researchSuppliers(store, context, {tags}, {adapter});
  assert.equal(actual.query, '男士平角内裤 长裤腿');
  assert.equal(actual.purchaseQuantity, 120);
  assert.deepEqual(result.snapshot.payload.request.tags, tags);
  assert.equal(result.candidates.length, 1);
  assert.equal(result.candidates[0].itemId, '23');
  assert.equal(result.candidates[0].conditions.moq, 150);
  assert.equal(result.snapshot.payload.response.model.data[0].extraField.example, true);
  const choice = selectResearchSupplier(store, context, {candidateId: result.candidates[0].id, snapshotId: result.snapshot.id, unitConversion: conversion});
  assert.equal(choice.status, 'needs_inputs');
  await assert.rejects(researchSuppliers(store, context, {tags: [{text: '待核词', claimId: unused.id}]}, {adapter}), {code: 'INVALID_RESEARCH_INPUT'});
  await assert.rejects(researchSuppliers(store, context, {quantity: 200}, {adapter}), {code: 'INVALID_RESEARCH_INPUT'});
});

test('仿真供应按单位分组，同单位挂牌价有序，缺项只能保存为待补', async t => {
  const {store, context} = setup(t);
  const {snapshot,candidates} = await researchSuppliers(store, context, {});
  assert.equal(snapshot.mode, 'simulation');
  assert.equal(candidates.length, 4);
  assert.deepEqual(candidates.filter(row=>row.quote.unit==='条').map(row=>row.quote.priceCny), [8,9]);
  const incomplete = candidates.find(row=>row.quote.priceCny===null);
  assert.equal(incomplete.quote.unit,null);
  assert.equal(selectResearchSupplier(store, context, {candidateId: incomplete.id, snapshotId: snapshot.id}).status, 'needs_inputs');
  assert.throws(()=>selectResearchSupplier(store, context, {candidateId: incomplete.id, snapshotId: snapshot.id, unitConversion: conversion}), {code: 'INVALID_RESEARCH_INPUT'});
});

test('选择冻结服务端候选，拒绝跨研究引用、非法换算、客户端覆盖及刷新后的旧请求', async t => {
  const {store, context} = setup(t);
  const {snapshot,candidates} = await researchSuppliers(store, context, {});
  const input = {candidateId: candidates.find(row=>row.quote.priceCny===8).id, snapshotId: snapshot.id, unitConversion: conversion};
  const result = selectResearchSupplier(store, context, input);
  assert.equal(result.status, 'selected');
  assert.equal(result.selection.purchaseQuantity, 120);
  assert.equal(store.getCurrent(context.id,'selection'),result.selection.id);
  assert.throws(()=>selectResearchSupplier(store, context, {...input, price: 1}), {code: 'INVALID_RESEARCH_INPUT'});
  assert.throws(()=>selectResearchSupplier(store, context, {...input, unitConversion: {...conversion,purchaseUnitsPerSalesUnit: 7}}), {code: 'INVALID_RESEARCH_INPUT'});
  const other = store.createContext({...context, id: undefined});
  assert.throws(()=>selectResearchSupplier(store, other, input), {code: 'SOURCE_MISMATCH'});
  assert.equal((await researchSuppliers(store, context, {refresh: true})).selectionInvalidated,true);
  assert.throws(()=>selectResearchSupplier(store, context, input), {code: 'STALE_SUPPLIER_SELECTION'});
  assert.equal(store.getRecord('selection',result.selection.id,context.id).status,'selected');
});

test('实时授权失败保存状态，不返回样品；存档缺失抛出重放错误', async t => {
  const {store, context} = setup(t,'live');
  const adapter = request => request1688(request,{accessKey: '', fetcher: ()=>assert.fail('无权限时不能查询')});
  const result = await researchSuppliers(store, context, {}, {adapter});
  assert.equal(result.status, 'authorization_required');
  assert.deepEqual(result.candidates, []);
  assert.equal(result.snapshot.error.retryable, false);
  const recorded = store.createContext({...context, id: undefined, modes: {...context.modes,sourcing:'recorded'}});
  await assert.rejects(researchSuppliers(store, recorded, {}),{code:'REPLAY_NOT_FOUND'});
});

test('旧找货接口保留成功摘要和无授权的503', async () => {
  const request = () => new Request('http://127.0.0.1/api/suppliers', {method:'POST', body: JSON.stringify({query:'内裤',qty:120})});
  const expected = {items:[{title:'内裤',supplier:'样例主体',price:8,moq:30,url:'https://detail.1688.com/offer/123.html'}]};
  assert.equal((await createSite('').fetch(request(),{})).status,503);
  const supplierLookup = async ({query,purchaseQuantity}) => {
    assert.deepEqual({query,purchaseQuantity},{query:'内裤',purchaseQuantity:120});
    return {status:'ready',response:{model:{data:[{itemId:123,title:'内裤',company:'样例主体',currentPrice:8,quantityBegin:30}]}}};
  };
  assert.deepEqual(await (await createSite('', {supplierLookup}).fetch(request(),{ALI_1688_AK:'仅供测试'})).json(),expected);
});

test('1688 复用原签名协议并区分限流、解析失败、空结果与中止', async () => {
  const syntheticSecret = '0123456789abcdef0123456789abcdef';
  const accessKey = btoa(syntheticSecret + 'fictional-id');
  const input = {query: '男士平角内裤', purchaseQuantity: 120};
  const options = {accessKey, contentMd5: bytes => createHash('md5').update(bytes).digest('base64')};
  const fetcher = async (url, request) => {
    const path = new URL(url).pathname;
    assert.equal(path, '/api/alibaba.1688.find.product/1.0.0/github');
    assert.equal(request.method, 'POST');
    assert.deepEqual(JSON.parse(request.body), {query: input.query, pageSize: 8, purchaseAmount: 120, scoreLevel: 'high', tags: '4306497'});
    const signed = ['x-csk-ak', 'x-csk-content-md5', 'x-csk-nonce', 'x-csk-time', 'x-csk-version'];
    const headerLines = signed.map(name=>name + ':' + request.headers[name] + '\n').join('');
    const contentMd5 = createHash('md5').update(request.body).digest('base64');
    const message = ['POST',contentMd5,'application/json',request.headers['x-csk-time'],headerLines + path].join('\n');
    assert.equal(request.headers['x-csk-ak'], 'fictional-id');
    assert.equal(request.headers['x-csk-sign'], createHmac('sha256',syntheticSecret).update(message).digest('base64'));
    return Response.json({success: true, model:{data: []}});
  };
  assert.equal((await request1688(input, {...options, fetcher})).status, 'empty');
  for (const [code, expected] of [[403,'authorization_required'], [429,'rate_limited'], [504,'timeout'], [200,'needs_review']]) {
    const result = await request1688(input, {...options, fetcher: async ()=>new Response('非 JSON', {status: code})});
    assert.equal(result.status,expected);
  }
  const controller = new AbortController();
  controller.abort();
  assert.equal((await request1688(input, {...options, signal:controller.signal, fetcher:()=>assert.fail('已中止请求不应联网')})).status,'timeout');
});

test('TLS证书失败与鉴权错误分开保存，异常原文和凭据不会进入回执', async t => {
  const {store, context} = setup(t, 'live');
  const sensitive = '仅供测试的异常凭据内容';
  const adapter = request => request1688(request, {
    accessKey: btoa('0123456789abcdef0123456789abcdef' + 'fictional-id'),
    contentMd5: bytes => createHash('md5').update(bytes).digest('base64'),
    fetcher: async () => { throw new TypeError(sensitive, {
      cause: Object.assign(new Error(sensitive), {code: 'UNABLE_TO_GET_ISSUER_CERT_LOCALLY'}),
    }); },
  });
  const result = await researchSuppliers(store, context, {}, {adapter});
  assert.equal(result.status, 'upstream_error');
  assert.equal(result.snapshot.error.code, 'SUPPLIER_TLS_ERROR');
  assert.equal(result.snapshot.error.retryable, false);
  assert.equal(result.snapshot.payload.response, null);
  assert.deepEqual(result.candidates, []);
  assert(!JSON.stringify(result).includes(sensitive));
});

test('供应快照仅限匹配市场，失败刷新仍使旧选择失效', async t => {
  const {store, context} = setup(t);
  const other = store.createContext({...context, id: undefined, selectionRef: {market:'JP',platform:'amazon'}});
  await assert.rejects(researchSuppliers(store, other, {}), {code:'REPLAY_NOT_FOUND'});
  const {snapshot,candidates} = await researchSuppliers(store, context, {});
  const input = {candidateId: candidates.find(row=>row.quote.priceCny===8).id, snapshotId:snapshot.id, unitConversion:conversion};
  selectResearchSupplier(store,context,input);
  const result = await researchSuppliers(store, context, {refresh:true}, {adapter:async()=>({status:'timeout',response:null,error:{code:'TIMEOUT',message:'请求截止',retryable:true}})});
  assert.equal(result.status,'timeout');
  assert.equal(result.selectionInvalidated,true);
  assert.throws(()=>selectResearchSupplier(store,context,input),{code:'STALE_SUPPLIER_SELECTION'});
});

test('调用范围的中止能结束忽略信号的适配器，并使旧选择失效', async t => {
  const {store, context} = setup(t);
  const {snapshot,candidates} = await researchSuppliers(store,context,{});
  selectResearchSupplier(store,context,{candidateId:candidates[0].id,snapshotId:snapshot.id});
  const controller = new AbortController();
  let adapterSignal;
  const result = await Promise.race([
    researchSuppliers(store,context,{refresh:true},{
      signal:controller.signal,
      adapter:(_request,{signal}) => {
        adapterSignal = signal;
        controller.abort();
        return new Promise(()=>{});
      },
    }),
    new Promise(resolve=>setTimeout(()=>resolve(null),30)),
  ]);
  assert.equal(result?.status,'timeout');
  assert.equal(result.snapshot.error.code,'SUPPLIER_TIMEOUT');
  assert.equal(result.selectionInvalidated,true);
  assert(adapterSignal.aborted);
});

test('超过4MiB的上游响应仅保存诊断，并可幂等回读', async t => {
  const {store, context} = setup(t,'live');
  let calls = 0;
  const adapter = async () => {
    calls++;
    return {status:'ready',response:{model:{data:[]},extra:'样'.repeat(2*1024*1024)}};
  };
  const run = () => store.runOperation(context.id+':suppliers',{},'same',false,
    ({requestKey})=>researchSuppliers(store,context,{},{requestKey,adapter}));
  const first = await run();
  assert.equal(first.status,'upstream_error');
  assert.equal(first.snapshot.error.code,'UPSTREAM_PAYLOAD_TOO_LARGE');
  assert.equal(first.snapshot.payload.response,null);
  assert.equal(first.snapshot.coverage.returned,null);
  assert.deepEqual(first, await run());
  assert.equal(calls,1);
});

test('记录选择时冻结当次缺项以供研究摘要回读', async t => {
  const {store, context} = setup(t);
  const {snapshot,candidates} = await researchSuppliers(store, context, {});
  const candidate = candidates.find(row=>row.quote.priceCny===null);
  const result = selectResearchSupplier(store,context,{candidateId:candidate.id,snapshotId:snapshot.id});
  assert(result.missingInputs.includes('priceCny'));
  assert.deepEqual(store.getRecord('selection',result.selection.id, context.id).missingInputs,result.missingInputs);
});

test('供应错误保留安全的阶段和HTTP状态，不记录异常原文或非JSON正文', async () => {
  const input = {query:'手机壳',purchaseQuantity:120};
  const options = {
    accessKey:btoa('0123456789abcdef'.repeat(2)+'fictional-id'),
    contentMd5:bytes=>createHash('md5').update(bytes).digest('base64'),
  };
  const failureText = '仅供断言的敏感原文';
  const invoke = settings => request1688(input,{...options,...settings});
  const md5 = await invoke({contentMd5:()=>{throw new Error(failureText);},fetcher:()=>assert.fail('签名失败不得发出请求')});
  assert.equal(md5.error.code,'SUPPLIER_MD5_ERROR');
  const header = await invoke({fetcher:()=>{throw Object.assign(new TypeError(failureText),{code:'ERR_INVALID_CHAR'});}});
  assert.equal(header.error.code,'SUPPLIER_REQUEST_HEADERS_INVALID');
  const reset = await invoke({fetcher:()=>{throw new TypeError(failureText,{cause:{code:'ECONNRESET'}});}});
  assert.equal(reset.error.code,'SUPPLIER_NETWORK_CONNECTION_RESET');
  const unknown = await invoke({fetcher:()=>{throw new Error(failureText);}});
  assert.equal(unknown.error.code,'SUPPLIER_UPSTREAM_ERROR');
  assert.match(unknown.error.message,/发出请求/);
  const gateway = await invoke({fetcher:async()=>new Response(failureText,{status:502})});
  assert.equal(gateway.error.code,'SUPPLIER_HTTP_NON_JSON');
  assert.match(gateway.error.message,/HTTP 502/);
  const malformed = await invoke({fetcher:async()=>new Response(failureText,{status:200})});
  assert.equal(malformed.status,'needs_review');
  assert.equal(malformed.error.code,'SUPPLIER_INVALID_RESPONSE');
  assert.match(malformed.error.message,/HTTP 200/);
  for (const result of [md5,header,reset,unknown,gateway,malformed]) {
    assert.equal(result.response,null);
    assert.doesNotMatch(JSON.stringify(result),/仅供断言的敏感原文|fictional-id/);
  }
});

test('统一拒绝网关重定向并保留传输响应超限码', async () => {
  const options = {
    accessKey:btoa('0123456789abcdef'.repeat(2)+'fictional-id'),
    contentMd5:bytes=>createHash('md5').update(bytes).digest('base64'),
  };
  const input = {query:'手机壳',purchaseQuantity:120};
  const redirect = await request1688(input,{...options,fetcher:async (_url,init)=>{
    assert.equal(init.redirect,'manual');
    return {status:307,ok:false,json:()=>assert.fail('重定向响应不得继续处理')};
  }});
  assert.equal(redirect.error.code,'SUPPLIER_REDIRECT_REJECTED');
  assert.equal(redirect.error.retryable,false);
  for (const code of ['SUPPLIER_REDIRECT_REJECTED','UPSTREAM_PAYLOAD_TOO_LARGE']) {
    const failure = await request1688(input,{...options,fetcher:()=>{
      throw Object.assign(new Error('私密错误原文'),{code});
    }});
    assert.equal(failure.error.code,code);
    assert.equal(failure.error.retryable,false);
    assert.equal(failure.response,null);
    assert.doesNotMatch(JSON.stringify(failure),/私密错误原文/);
  }
});

test('复制首尾空白的原始与 Base64URL 凭据仍生成正确签名', async () => {
  const secret = '0123456789abcdef'.repeat(2);
  const id = 'fictional-id';
  const input = {query:'手机壳',purchaseQuantity:120};
  const forms = [secret + id, Buffer.from(secret + id).toString('base64url')];
  for (const form of forms) {
    const result = await request1688(input,{
      accessKey:' \r\n' + form + '\t \n',
      contentMd5:bytes=>createHash('md5').update(bytes).digest('base64'),
      fetcher:async (url,{headers,body})=>{
        assert.equal(headers['x-csk-ak'],id);
        const signed = ['x-csk-ak','x-csk-content-md5','x-csk-nonce','x-csk-time','x-csk-version'];
        const canonical = signed.map(name=>name+':'+headers[name]+'\n').join('');
        const md5 = createHash('md5').update(body).digest('base64');
        const signatureInput = ['POST',md5,'application/json',headers['x-csk-time'],canonical+new URL(url).pathname].join('\n');
        assert.equal(headers['x-csk-sign'],createHmac('sha256',secret).update(signatureInput).digest('base64'));
        return Response.json({success:true,model:{data:[]}});
      },
    });
    assert.equal(result.status,'empty');
  }
});

test('凭据 ID 含控制字符或非 ASCII 时在发请求前给出安全提示', async () => {
  const secret = '0123456789abcdef'.repeat(2);
  for (const malformed of ['fictional\n-id','fictional\x7f-id','fictional-占位']) {
    for (const key of [secret+malformed,Buffer.from(secret+malformed).toString('base64url')]) {
      let called = false;
      const result = await request1688({query:'手机壳',purchaseQuantity:120},{
        accessKey:key,
        contentMd5:bytes=>createHash('md5').update(bytes).digest('base64'),
        fetcher:async ()=>{called=true;return Response.json({model:{data:[]}});},
      });
      assert.equal(called,false);
      assert.equal(result.status,'authorization_required');
      assert.equal(result.error.code,'SUPPLIER_AK_FORMAT_INVALID');
      assert.equal(result.error.retryable,false);
      assert.equal(result.response,null);
      assert.doesNotMatch(JSON.stringify(result),/fictional|0123456789abcdef/);
    }
  }
});

test('缺报价单位可绑定到同候选详情页的人工确认，原始来源不改', async t => {
  const {store, context} = setup(t, 'live');
  const detailUrl = 'https://detail.1688.com/offer/23.html?object_id=23';
  const row = {itemId: 23, skuId: 45, currentPrice: 8, quantityBegin: 2, detailUrl};
  const adapter = async () => ({status: 'ready', response: {model: {data: [row]}}});
  const {candidates: [candidate],snapshot} = await researchSuppliers(store, context, {}, {adapter});
  const input = {candidateId: candidate.id, snapshotId: snapshot.id};
  assert.deepEqual(selectResearchSupplier(store, context, input).missingInputs, ['unit','unitConversion']);
  assert.throws(() => selectResearchSupplier(store, context, {...input, unitConversion: conversion}), {status: 400});
  const confirmation = {unit: '条', evidenceUrl: detailUrl, note: '我已逐项核对该款报价的计价单位。'};
  const confirmedInput = {...input, quoteUnitConfirmation: confirmation,
    unitConversion: {...conversion, source: 'user_confirmed'}};
  const {selection, status} = selectResearchSupplier(store, context, confirmedInput);
  assert.equal(status, 'selected');
  assert.deepEqual(selection.quoteUnitConfirmation, {
    ...confirmation, evidenceUrl: 'https://detail.1688.com/offer/23.html', source: 'user_confirmed',
    candidateId: candidate.id, snapshotId: snapshot.id,
  });
  assert.equal(store.getRecord('candidate', candidate.id, context.id).quote.unit, null);
  assert.equal(store.getRecord('snapshot', snapshot.id, context.id).payload.response.model.data[0].unit, undefined);
  for (const evidenceUrl of ['https://detail.1688.com/offer/24.html', 'https://else.invalid/offer/23.html']) {
    assert.throws(() => selectResearchSupplier(store, context, {...confirmedInput, quoteUnitConfirmation:{...confirmation,evidenceUrl}}), {status: 400});
  }
  assert.throws(() => selectResearchSupplier(store, context, {...confirmedInput,
    unitConversion:{...confirmedInput.unitConversion,purchaseUnit:'箱'}}), {status: 400});
  for (const changes of [{unit:'条'}, {skuId:null}, {quantityBegin:null}, {currentPrice:null}]) {
    const next = await researchSuppliers(store, context, {refresh:true}, {adapter:async()=>({
      status:'ready', response:{model:{data:[{...row,...changes}]}},
    })});
    assert.throws(() => selectResearchSupplier(store, context, {...confirmedInput,
      snapshotId:next.snapshot.id, candidateId:next.candidates[0].id}), {status: 400});
    assert.throws(() => selectResearchSupplier(store, context, {...confirmedInput,snapshotId:next.snapshot.id}), {status: 409});
  }
});
