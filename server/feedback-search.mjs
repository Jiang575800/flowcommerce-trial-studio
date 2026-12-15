import {createZhihuAdapter, zhihuItems} from './demo-api/zhihu-adapter.mjs';

const clean = (s, limit) => typeof s === 'string'
  ? s.replace(/<[^>]*>/g,'').replace(/\s+/g,' ').trim().slice(0,limit) : '';

// 查询词和筛选条件均来自已核对的反馈。只返回命中问题的原文片段，不能当作已验证的改法。
export function selectResults(items, {subject, focus, query=''}) {
  const results = new Map();
  const width = 100;
  const subjects = subject.map(word => word.toLowerCase()).filter(Boolean);
  const issues = focus.map(word => word.toLowerCase()).filter(Boolean);
  const context = query.toLowerCase().split(/\s+/).filter(word => word && !issues.includes(word));
  const mentionsProduct = text => subjects.some(word => text.includes(word));
  const anchors = new Set([...issues, ...subjects, ...context]);
  const compare = (a,b) => b.hits - a.hits || b.contextHits - a.contextHits;
  for (const item of items) {
    let url;
    try { url = new URL(item.Url); } catch { continue; }
    if (url.protocol !== 'https:' || url.username || url.password || url.port) continue;
    const article = url.hostname === 'zhuanlan.zhihu.com' && /^\/p\/(\d+)\/?$/.exec(url.pathname);
    const answer = ['www.zhihu.com','zhihu.com'].includes(url.hostname) &&
      /^\/(?:question\/\d+\/)?answer\/(\d+)\/?$/.exec(url.pathname);
    if (!article && !answer) continue;
    const key = article ? 'article:' + article[1] : 'answer:' + answer[1];
    const href = url.origin + url.pathname.replace(/\/$/,'');
    const title = clean(item.Title,120).replace(/\s*-\s*知乎$/,'');
    const body = clean(item.ContentText,6000);
    if (!title || !body) continue;
    const inTitle = mentionsProduct(title.toLowerCase());
    const text = body.toLowerCase();
    // 同一篇文章可能讨论多件商品。每个词都尝试保留前文，也尝试从该词开始截取。
    const starts = new Set();
    for (const word of anchors) {
      for (let i=text.indexOf(word); i>=0; i=text.indexOf(word,i+word.length)) {
        starts.add(Math.max(0,i-32));
        starts.add(i);
      }
    }
    let best;
    for (const start of starts) {
      const snippet = body.slice(start,start+width).toLowerCase();
      if (!inTitle && !mentionsProduct(snippet)) continue;
      const hits = issues.filter(word => snippet.includes(word)).length;
      if (!hits) continue;
      // 命中数相同时，优先选择在同一句中还提到查询细节的片段。
      const relevant = snippet.split(/[。！？；]/).filter(s => issues.some(word => s.includes(word)));
      const contextHits = context.filter(word => relevant.some(s => s.includes(word))).length;
      const candidate = {start,hits,contextHits};
      if (!best || compare(candidate,best)<0) best = candidate;
    }
    if (!best || (results.has(key) && compare(best,results.get(key))>=0)) continue;
    const {start,hits,contextHits} = best;
    const excerpt = (start ? '…' : '') + body.slice(start,start+width) + (body.length>start+width ? '…' : '');
    results.set(key,{hits,contextHits,item:{title,author:clean(item.AuthorName,60),url:href,excerpt}});
  }
  return [...results.values()].sort(compare).slice(0,3).map(result=>result.item);
}

export function createFeedbackSearch(products, {adapter=createZhihuAdapter(), now=Date.now}={}) {
  const topics = new Map();
  for (const product of Object.values(products)) {
    for (const {improvement} of product.buyerFeedback || []) {
      if (improvement) topics.set(improvement.id,improvement);
    }
  }
  const cache = new Map(), pending = new Map();
  let nextAllowed = 0;
  const reply = (status, data, extra={}) => Response.json(data,{status,headers:{'Cache-Control':'no-store',...extra}});
  async function search(topic) {
    const result = await adapter('zhihu_search',{query:topic.query,count:8},{timeoutMs:35000});
    if (result.status === 'rate_limited') {
      const exhausted = result.response?.Code === 30002;
      nextAllowed = now()+60000;
      return {status:429,code:exhausted?'quota':'rate_limited'};
    }
    if (result.status === 'timeout') return {status:504,code:'timeout'};
    if (result.status === 'authorization_required' || result.error?.code === 'ZHIHU_CLI_UNAVAILABLE') {
      return {status:503,code:'unavailable'};
    }
    if (!['ready','empty'].includes(result.status)) return {status:502,code:'upstream'};
    const items = selectResults(zhihuItems('zhihu_search',result.response) || [],topic);
    const data = {id:topic.id,items,queriedAt:now()};
    cache.set(topic.id,data);
    return {status:200,data};
  }
  return async request => {
    if (request.method!=='POST') return reply(405,{code:'method'},{Allow:'POST'});
    const url = new URL(request.url);
    if (request.headers.get('origin')!==url.origin) return reply(403,{code:'origin'});
    const id=request.headers.get('x-feedback-id');
    if (request.body || url.search || !topics.has(id)) return reply(400,{code:'invalid'});
    const saved = cache.get(id);
    if (saved && now()-saved.queriedAt < 900000) return reply(200,{...saved,cached:true});
    if (!pending.has(id)) {
      if (pending.size || now()<nextAllowed) {
        const seconds = Math.max(1,Math.ceil((nextAllowed-now())/1000));
        return reply(429,{code:'busy',seconds},{'Retry-After':String(seconds)});
      }
      nextAllowed=now()+5000;
      pending.set(id,search(topics.get(id)).catch(()=>({status:502,code:'upstream'})).finally(()=>pending.delete(id)));
    }
    const {status,code,data}=await pending.get(id);
    return reply(status,data ? {...data,cached:false} : {code});
  };
}
