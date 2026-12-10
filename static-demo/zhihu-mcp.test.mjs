import assert from 'node:assert/strict';
import test from 'node:test';
import {searchZhihu, suggestFromZhihu} from '../studio/zhihu-mcp.js';

function remote(toolResult) {
  const calls = [];
  const request = async (url, options) => {
    const message = JSON.parse(options.body);
    calls.push({url, options, message});
    if (message.method === 'initialize') {
      return Response.json({jsonrpc:'2.0', id:message.id, result:{protocolVersion:'2025-03-26'}},
        {headers:{'Mcp-Session-Id':'test-session'}});
    }
    if (message.method === 'notifications/initialized') return new Response(null, {status:202});
    return Response.json({jsonrpc:'2.0', id:message.id, result:toolResult});
  };
  return {calls, request};
}

test('浏览器按 MCP 协议请求知乎并只接收可核对的知乎链接', async () => {
  const item = {title:'锉条经验', url:'https://www.zhihu.com/answer/123?utm_source=mcp', author_name:'答主', summary:'建议使用 <em>180 目</em>。\n精修。 '};
  const result = {content:[{type:'text',text:JSON.stringify({code:0,data:{items:[item,{...item,url:'https://zhihu.com.example.net/1'},item]}})}]};
  const {calls, request} = remote(result);
  assert.deepEqual(await searchZhihu('local-test-key', '指甲锉 养护', request), [
    {title:'锉条经验',url:'https://www.zhihu.com/answer/123',author:'答主',summary:'建议使用 180 目。 精修。'},
  ]);
  assert.deepEqual(calls.map(({message}) => message.method), ['initialize', 'notifications/initialized', 'tools/call']);
  assert.deepEqual(calls.at(-1).message.params, {name:'zhihu_search',arguments:{query:'指甲锉 养护',count:5}});
  for (const {url, options} of calls) {
    assert.equal(url, 'https://developer.zhihu.com/api/mcp/v1');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.Authorization, 'Bearer local-test-key');
  }
  assert.equal(calls.at(-1).options.headers['Mcp-Session-Id'], 'test-session');
});

test('知乎直答的建议只可引用本次搜索到的有效来源序号', async () => {
  const raw = '```json\n{"suggestions":[{"source":1,"action":"试做两种目数组合"},{"source":99,"action":"不存在的来源"},{"source":1,"action":"试做两种目数组合"}]}\n```';
  const {calls, request} = remote({content:[{type:'text',text:JSON.stringify({code:0,data:{text:raw}})}]});
  const sources = [{title:'磨甲经验',url:'https://www.zhihu.com/answer/1',summary:'180 目塑形，240 目精修。'}];
  assert.deepEqual(await suggestFromZhihu('local-test-key', '指甲锉', sources, request), [{source:1, action:'试做两种目数组合'}]);
  const args = calls.at(-1).message.params;
  assert.equal(args.name, 'zhida');
  assert.match(args.arguments.query, /指甲锉/);
  assert.match(args.arguments.query, /180 目塑形/);
  assert.doesNotMatch(args.arguments.query, /local-test-key/);
});

test('鉴权与限流错误有独立状态，业务失败和空结果可区分', async () => {
  const rejected = remote({isError:true,content:[{type:'text',text:'{"code":-1,"message":"Authorization failed"}'}]});
  await assert.rejects(searchZhihu('wrong', '样品体验', rejected.request), {code:'authorization'});
  const limited = remote({isError:true,content:[{type:'text',text:'{"code":30001,"message":"too many requests"}'}]});
  await assert.rejects(searchZhihu('key', '样品体验', limited.request), {code:'rate_limited'});
  const empty = remote({content:[{type:'text',text:'{"code":0,"data":{"items":[]}}'}]});
  assert.deepEqual(await searchZhihu('key', '样品体验', empty.request), []);
});

test('清除当前会话会中止 MCP 握手中的后续授权请求', async () => {
  const controller = new AbortController();
  const {calls, request} = remote({});
  const abortingRequest = async (...args) => {
    const response = await request(...args);
    controller.abort();
    return response;
  };
  await assert.rejects(searchZhihu('key', '样品体验', abortingRequest, controller.signal), {name:'AbortError'});
  assert.deepEqual(calls.map(({message}) => message.method), ['initialize']);
});

test('可从流式响应中取出与本次请求对应的结果', async () => {
  const {request} = remote({});
  const streamRequest = async (url, options) => {
    const {method, id} = JSON.parse(options.body);
    if (method !== 'tools/call') return request(url, options);
    const result = {structuredContent:{code:0,data:{items:[]}}};
    const stream = `data: {"id":0}\n\ndata: ${JSON.stringify({jsonrpc:'2.0',id,result})}\n\n`;
    return new Response(stream, {headers:{'Content-Type':'text/event-stream'}});
  };
  assert.deepEqual(await searchZhihu('key', '样品体验', streamRequest), []);
});
