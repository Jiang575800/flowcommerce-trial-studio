import assert from 'node:assert/strict';
import test from 'node:test';
import {createFeedbackSearch, selectResults} from '../server/feedback-search.mjs';

const site = 'https://trial.example';
const film = {id:'film-1', query:'静电窗膜 边缘起翘', subject:['窗膜','窗贴'], focus:['翘边','脱落']};
const frame = {id:'frame-1', query:'相框 护角', subject:['相框'], focus:['护角']};
const products = {
  1:{buyerFeedback:[{improvement:film}, {text:'未配置检索'}]},
  2:{buyerFeedback:[{improvement:frame}]},
};
const article = {
  Title:' <b>窗膜</b>  安装 - 知乎', AuthorName:'<em>装修</em>  笔记',
  ContentText:'贴完后检查四角，\n 确认没有<em>翘边</em>。',
  Url:'https://zhuanlan.zhihu.com/p/123/?utm_source=example#comments',
};
const result = (...items) => ({
  status:items.length ? 'ready' : 'empty', response:{Code:0, Data:{Items:items}},
});

function request(id, {method='POST', origin=site, query='', body}={}) {
  const headers = new Headers();
  if (origin !== null) headers.set('origin', origin);
  if (id !== null) headers.set('x-feedback-id', id);
  return new Request(site + '/api/selection/zhihu' + query, {method, headers, body});
}

function fixture(respond = () => result(article)) {
  let time = 10000;
  const calls = [];
  const search = createFeedbackSearch(products, {
    now:() => time,
    adapter(...args) {
      calls.push(args);
      return respond();
    },
  });
  return {search, calls, advance(ms) { time += ms; }};
}

async function expectError(response, status, code, extra={}) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {code, ...extra});
}

test('只允许同源、无查询参数和请求体的 POST，反馈编号须在白名单内', async () => {
  const {search, calls} = fixture();
  const get = await search(request(film.id, {method:'GET'}));
  assert.equal(get.headers.get('allow'), 'POST');
  await expectError(get, 405, 'method');
  for (const origin of [null, 'https://other.example', site + ':8443']) {
    await expectError(await search(request(film.id, {origin})), 403, 'origin');
  }
  for (const req of [request(null), request('film-2'), request(encodeURIComponent(film.query)),
    request(film.id, {query:'?query=other'}), request(film.id, {body:'{"query":"other"}'})]) {
    await expectError(await search(req), 400, 'invalid');
  }
  assert.equal(calls.length, 0);
});

test('编号决定服务端检索词，输出只含清洗后的引用、时间和缓存状态', async () => {
  const {search, calls} = fixture();
  const response = await search(request(film.id));
  assert.deepEqual(calls, [['zhihu_search', {query:film.query, count:8}, {timeoutMs:35000}]]);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await response.json(), {
    id:film.id, queriedAt:10000, cached:false,
    items:[{title:'窗膜 安装', author:'装修 笔记', url:'https://zhuanlan.zhihu.com/p/123',
      excerpt:'贴完后检查四角， 确认没有翘边。'}],
  });
});

test('仅接受知乎 HTTPS 专栏与回答，去掉跟踪参数和锚点后按链接去重', () => {
  const answer = 'https://www.zhihu.com/question/12/answer/34';
  const urls = [
    'invalid', 'http://zhuanlan.zhihu.com/p/123', 'https://zhihu.com.example/p/123',
    'https://other.example/answer/34', 'https://www.zhihu.com/question/12',
    'https://www.zhihu.com:8181/answer/1', 'https://someone@zhihu.com/answer/2',
    'https://www.zhihu.com/answer/3/redirect', 'https://zhuanlan.zhihu.com/p/abc',
    answer + '/?from=home#reply', answer, 'https://zhihu.com/answer/56',
  ];
  const hits = selectResults(urls.map(Url => ({...article, Url})), film);
  assert.deepEqual(hits.map(item => item.url), [answer, 'https://zhihu.com/answer/56']);
});

test('同一回答的不同域名与短链接只保留最相关片段，专栏和回答编号相同仍分别展示', () => {
  const answer = 'https://www.zhihu.com/question/12/answer/123';
  const hits = selectResults([
    {...article, Url:'https://zhihu.com/answer/123'},
    {...article, Url:answer, ContentText:'窗膜边缘翘边，第二天整片脱落。'},
    {...article, Url:'https://www.zhihu.com/answer/123/?utm_source=feed'},
    article,
  ], film);
  assert.deepEqual(hits.map(item => item.url), [answer, 'https://zhuanlan.zhihu.com/p/123']);
  assert.match(hits[0].excerpt, /整片脱落/);
});

test('多主题文章不把相距很远的商品和投诉拼在一起，后文再次提到投诉仍可命中', () => {
  const gap = '其他房间的装修细节。'.repeat(16);
  const row = {...article, Title:'装修经验', ContentText:'窗膜可以遮光。' + gap + '厨房墙纸翘边。'};
  assert.deepEqual(selectResults([row], film), []);
  row.ContentText += gap + '另一处窗膜也有翘边。';
  const [hit] = selectResults([row], film);
  assert.match(hit.excerpt, /窗膜也有翘边/);
  assert.doesNotMatch(hit.excerpt, /厨房墙纸/);
});

test('标题已说明商品时，优先截取含问题词和相关做法的正文，忽略散落在远处的命中词', () => {
  const topic = {...film, query:'窗膜 翘边 清洁 刮水'};
  const gap = '其他施工说明。'.repeat(20);
  const [hit] = selectResults([{
    ...article, ContentText:'读者报告翘边。' + gap + '出现翘边时，重新清洁玻璃并刮水。' + gap + '标签脱落。',
  }], topic);
  assert.match(hit.excerpt, /翘边时，重新清洁玻璃并刮水/);
  assert.doesNotMatch(hit.excerpt, /读者报告|标签脱落/);
});

test('片段须同时关联商品和正文中的投诉，按命中的问题词排序并限制三条', () => {
  const row = (id, Title, ContentText) => ({Title, ContentText, Url:'https://zhihu.com/answer/' + id});
  const hits = selectResults([
    row(1,'墙纸','边角脱落'), row(2,'窗膜翘边','这篇只介绍颜色'),
    row(3,'窗贴','<i></i>'), row(4,'','窗膜翘边'),
    row(5,'窗贴','观察翘边'), row(6,'贴装','窗膜局部脱落'), row(7,'窗膜','边缘脱落'),
    row(8,'窗膜','前'.repeat(150) + '先翘边后脱落' + '后'.repeat(150)),
  ], film);
  assert.equal(hits.length, 3);
  assert.equal(hits[0].url, 'https://zhihu.com/answer/8');
  assert.match(hits[0].excerpt, /^….*先翘边后脱落.*…$/);
  assert.ok(hits[0].excerpt.length <= 102);
  assert.ok(hits.every(hit => /\/[5678]$/.test(hit.url)));
});

test('相同编号并发共享一次查询，不同编号在查询中和冷却期收到重试提示', async () => {
  let finish;
  const pending = new Promise(resolve => { finish = resolve; });
  const {search, calls, advance} = fixture(() => pending);
  const first = search(request(film.id));
  const second = search(request(film.id));
  advance(1100);
  const busy = await search(request(frame.id));
  assert.equal(busy.headers.get('retry-after'), '4');
  await expectError(busy, 429, 'busy', {seconds:4});
  advance(3900);
  await expectError(await search(request(frame.id)), 429, 'busy', {seconds:1});
  assert.equal(calls.length, 1);
  finish(result(article));
  const a = await (await first).json();
  const b = await (await second).json();
  assert.equal(a.cached, false);
  assert.deepEqual(a, b);
  assert.equal(a.items.length, 1);
  const other = await (await search(request(frame.id))).json();
  assert.equal(calls[1][1].query, frame.query);
  assert.deepEqual(other.items, []);
});

test('有结果与无结果都按编号缓存十五分钟，命中缓存不消耗查询额度', async () => {
  for (const data of [result(article), result()]) {
    const {search, calls, advance} = fixture(() => data);
    const load = async () => (await search(request(film.id))).json();
    const first = await load();
    assert.equal(first.items.length, data.response.Data.Items.length);
    assert.equal(first.cached, false);
    const cached = {...first, cached:true};
    assert.deepEqual(await load(), cached);
    await expectError(await search(request(frame.id)), 429, 'busy', {seconds:5});
    advance(899999);
    assert.deepEqual(await load(), cached);
    assert.equal(calls.length, 1);
    advance(1);
    assert.deepEqual(await load(), {...first, queriedAt:first.queriedAt + 900000});
    assert.equal(calls.length, 2);
  }
});

test('区分频率限制和配额耗尽，上游限流后所有编号冷却一分钟', async () => {
  for (const [Code, code] of [[30001,'rate_limited'], [30002,'quota']]) {
    let limited = true;
    const {search, calls, advance} = fixture(() => limited ? {status:'rate_limited',response:{Code}} : result());
    await expectError(await search(request(film.id)), 429, code);
    limited = false;
    advance(59999);
    await expectError(await search(request(frame.id)), 429, 'busy', {seconds:1});
    assert.equal(calls.length, 1);
    advance(1);
    assert.equal((await search(request(film.id))).status, 200);
    assert.equal(calls.length, 2);
  }
});

test('异常只返回公开错误码，失败后可重新检索同一反馈', async () => {
  for (const [fail, status, code] of [
    [() => ({status:'timeout'}), 504, 'timeout'],
    [() => ({status:'authorization_required'}), 503, 'unavailable'],
    [() => ({status:'upstream_error',error:{code:'ZHIHU_CLI_UNAVAILABLE'}}), 503, 'unavailable'],
    [() => ({status:'upstream_error',response:{message:'private details'}}), 502, 'upstream'],
    [() => { throw new Error('private details'); }, 502, 'upstream'],
  ]) {
    let failed = true;
    const {search, calls, advance} = fixture(() => failed ? fail() : result(article));
    await expectError(await search(request(film.id)), status, code);
    failed = false;
    advance(5000);
    assert.equal((await search(request(film.id))).status, 200);
    assert.equal(calls.length, 2);
  }
});
