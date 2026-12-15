import {parseAmazonHtml, parseAmazonUrl} from '../studio/amazon-inspection/parse.js';

// https://developer-docs.amazon.com/sp-api/docs/marketplace-ids
// https://developer-docs.amazon.com/sp-api/docs/sp-api-endpoints
const stores = new Map(Object.entries({
  'com':'na:ATVPDKIKX0DER','ca':'na:A2EUQ1WTGCTBG2','com.mx':'na:A1AM78C64UM0Y8','com.br':'na:A2Q3Y263D00KWC',
  'co.uk':'eu:A1F83G8C2ARO7P','ie':'eu:A28R8C7NBKEWEA','de':'eu:A1PA6795UKMFR9','fr':'eu:A13V1IB3VIYZZH',
  'es':'eu:A1RKKUPIHCS9HS','it':'eu:APJ6JRA9NG5V4','se':'eu:A2NODRKZP88ZB9','pl':'eu:A1C3SOZRARQ6R3',
  'nl':'eu:A1805IZSGTT6HS','com.be':'eu:AMEN7PMS3EDWL','in':'eu:A21TJRUUN4KGV','ae':'eu:A2VIGQ35RCS4UG',
  'sa':'eu:A17E79C6D8DWNP','com.tr':'eu:A33AVAJ2PDY3EV','eg':'eu:ARBP9OOSHTCHU','co.za':'eu:AE08WJ6YKNBMC',
  'co.jp':'fe:A1VC38T7YXB528','com.au':'fe:A39IBJ37TRP1C6','sg':'fe:A19VAU5U5O7RUS'
}));
const fail = (code, message, status=400) => { throw Object.assign(new Error(message), {code,status}); };
const valid = id => typeof id==='string' && /^[A-Z0-9]{10}$/.test(id);
const reply = (data,status=200) => Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});
const cancel = r => r.body?.cancel().catch(()=>{});
const agent = 'FlowCommerce/1.0 (Language=JavaScript)';
const isRedirect = r => [301,302,303,307,308].includes(r.status);

async function boundedText(response, max, signal) {
  const excessive = () => fail('BODY_TOO_LARGE','商品资料超过大小限制。',413);
  if (Number(response.headers.get('content-length'))>max) {
    cancel(response);
    excessive();
  }
  if (!response.body) return '';
  const reader=response.body.getReader(), decoder=new TextDecoder();
  let size=0, content='';
  try {
    while (true) {
      signal.throwIfAborted();
      const {done,value}=await reader.read();
      if (done) return content+decoder.decode();
      size+=value.byteLength;
      if (size>max) excessive();
      content+=decoder.decode(value,{stream:true});
    }
  } finally {
    reader.cancel().catch(()=>{});
  }
}

function checkStatus(response, catalog=false) {
  if (response.status===200) return;
  cancel(response);
  if (catalog && [401,403].includes(response.status)) fail('CATALOG_AUTH','亚马逊目录授权无效或已过期，请检查服务端授权。',502);
  if (response.status===404) fail('AMAZON_NOT_FOUND','该站点未找到这件商品，请检查链接或站点。',404);
  if (response.status===429) fail('AMAZON_LIMIT','亚马逊暂时限制了读取频率，请稍后重试。',429);
  if (!catalog && [401,403,503].includes(response.status)) fail('AMAZON_BLOCKED','亚马逊暂时未提供可读取的商品页面，可改用已保存的商品网页。',502);
  fail('AMAZON_UNAVAILABLE','亚马逊暂时无法提供商品信息，请稍后重试。',502);
}

async function publicItem(link,signal,resolveOnly=false) {
  const visited = new Set();
  while (visited.size<4) {
    if (resolveOnly && !link.short) return link;
    if (visited.has(link.url)) break;
    visited.add(link.url);
    const response=await fetch(link.url,{
      method:'GET', redirect:'manual', credentials:'omit', signal,
      headers:{accept:'text/html,application/xhtml+xml','user-agent':agent}
    });
    if (isRedirect(response)) {
      cancel(response);
      const location=response.headers.get('location') || '';
      // 每一跳重新校验并重建规范 URL。绝不把原始重定向路径、参数或请求头转发到下一跳。
      const target=/^\/(?!\/)/.test(location) ? new URL(link.url).origin+location : location;
      let next;
      try { next=parseAmazonUrl(target); } catch { fail('UNSAFE_REDIRECT','商品链接跳转到了无法核实的页面，请使用完整商品地址。',422); }
      if (!link.short && next.market!==link.market) fail('MARKET_CHANGED','商品页面跳转到其他站点，请确认正确站点的商品链接。',422);
      link=next;
      continue;
    }
    checkStatus(response);
    if (link.short || !/^(?:text\/html|application\/xhtml\+xml)(?:\s*;|$)/i.test(response.headers.get('content-type')||'')) {
      cancel(response);
      fail('NO_PRODUCT','未取得商品详情页，请使用完整的商品链接。',422);
    }
    return parseAmazonHtml(await boundedText(response,12*1024*1024,signal),link.url);
  }
  fail('TOO_MANY_REDIRECTS','商品地址多次跳转，请粘贴浏览器中的最终商品链接。',422);
}

// https://developer-docs.amazon.com/sp-api/reference/getcatalogitem
// 授权令牌只发送给固定区域的目录接口，绝不跟随其重定向。
async function catalogItem(link, token, signal) {
  const {market,asin,url}=link;
  const [region,marketplaceId]=stores.get(market.slice('amazon.'.length)).split(':');
  const endpoint=new URL('https://sellingpartnerapi-'+region+'.amazon.com/catalog/2022-04-01/items/'+asin);
  endpoint.searchParams.set('marketplaceIds',marketplaceId);
  endpoint.searchParams.set('includedData','summaries,attributes,relationships');
  const response=await fetch(endpoint.href,{
    redirect:'manual', credentials:'omit', signal,
    headers:{accept:'application/json','user-agent':agent,'x-amz-access-token':token,
      'x-amz-date':new Date().toISOString().replace(/[-:]|\.\d+/g,'')}
  });
  checkStatus(response,true);
  const body=await boundedText(response,2*1024*1024,signal);
  const invalid=()=>fail('CATALOG_INVALID','未取得该站点匹配的目录商品，请核对站点和商品编号。',502);
  let item;
  try { item=JSON.parse(body); } catch { invalid(); }
  if (item?.asin!==asin) invalid();
  const here = r=>r?.marketplaceId===marketplaceId;
  const summary = Array.isArray(item.summaries) && item.summaries.find(here);
  const scopes = Array.isArray(item.relationships) ? item.relationships.filter(here) : [];
  const rows = scopes.length===1 ? scopes[0].relationships : null;
  const relations = Array.isArray(rows) ? rows.filter(row=>row?.type==='VARIATION') : [];
  const parents=[...new Set(relations.flatMap(r=>Array.isArray(r.parentAsins) ? r.parentAsins : []))];
  const children=[...new Set(relations.flatMap(r=>Array.isArray(r.childAsins) ? r.childAsins : []))];
  const malformed = relations.some(r=>['parentAsins','childAsins'].some(k=>k in r && !Array.isArray(r[k])) ||
    !(r.parentAsins?.length || r.childAsins?.length));
  const relationshipConflict=scopes.length>1 || malformed || parents.length>1 || !!(parents.length && children.length)
    || [...parents,...children].some(id=>!valid(id) || id===asin);
  const parentAsin=!relationshipConflict && parents.length===1 ? parents[0] : null;
  const complete=!relationshipConflict && children.length>0 && children.length<=500;
  // 仅以同站点明确返回的关系清单为依据，遗漏整个范围或字段时保留未知。
  const noVariationObserved=Array.isArray(rows) && !relations.length && summary?.itemClassification!=='VARIATION_PARENT'
    && rows.every(row=>row?.type==='PACKAGE_HIERARCHY');
  const clean=(s,n=2000)=>typeof s==='string' ? s.replace(/<[^<>]*>/g,' ').replace(/\s+/g,' ').trim().slice(0,n) : '';
  const values=(name,max)=> (Array.isArray(item.attributes?.[name]) ? item.attributes[name] : [])
    .filter(x=>x && (!x.marketplace_id || x.marketplace_id===marketplaceId)).map(x=>clean(x.value,max)).filter(Boolean);
  const title=clean(summary?.itemName,700)||values('item_name',700)[0];
  if (!title) invalid();
  const label=[summary?.color,summary?.size,summary?.style].map(v=>clean(v,50)).filter(Boolean).join(' / ');
  return {asin,market,url,title,brand:clean(summary?.brand,160)||values('brand',160)[0]||'',
    description:values('product_description',6000)[0]||'',bullets:values('bullet_point').slice(0,10),
    parentAsin,familyAsin:parentAsin || (complete ? asin : null),relationshipConflict,noVariationObserved,
    children:children.filter(id=>valid(id)&&id!==asin).slice(0,500).map(id=>({asin:id,label:''})),
    complete,
    observedAt:new Date().toISOString(),source:'catalog',label};
}

async function inspect(link, baseline, previousParent, token, signal) {
  if (link.short && token) link=await publicItem(link,signal,true);
  const item=token ? await catalogItem(link,token,signal) : await publicItem(link,signal);
  const observations=[];
  const related=id=>parseAmazonUrl('https://www.'+item.market+'/dp/'+id);
  const optional=async id=>{
    if (signal.aborted) return null;
    try {
      const response=token ? await catalogItem(related(id),token,signal) : await publicItem(related(id),signal);
      return response.asin===id ? response : null;
    } catch { return null; } // 未读取到某个子件，不能据此断言它已拆分。
  };
  // 子 ASIN 目录通常只标父项；回查父项才能知道其余变体。
  if (token && item.parentAsin) {
    const family=await optional(item.parentAsin);
    if (family && !family.relationshipConflict && family.children.some(c=>c.asin===item.asin)) {
      item.children=family.children.map(c=>c.asin===item.asin ? {...c,label:item.label} : c);
      item.complete=family.complete;
    } else if (family && (family.complete || family.parentAsin || family.noVariationObserved || family.relationshipConflict)) {
      item.relationshipConflict=true;
    }
  } else if (token && previousParent && previousParent!==item.asin && item.noVariationObserved && !item.relationshipConflict) {
    // 原子链接现在没有变体关系。另查原父项，不能把旧组误写成当前商品的父项。
    const prior=await optional(previousParent);
    if (prior?.complete && !prior.relationshipConflict) {
      if (prior.children.some(c=>c.asin===item.asin)) item.relationshipConflict=true;
      else item.previousGroup={asin:prior.asin,children:prior.children};
    }
  }
  delete item.label;
  const seen=new Set([item.asin,item.parentAsin,...(item.previousGroup?.children||item.children).map(c=>c.asin)]);
  for (const id of baseline.filter(id=>!seen.has(id)).slice(0,3)) {
    const observation=await optional(id);
    if (observation) {
      const {asin,market,parentAsin,source,observedAt,relationshipConflict,noVariationObserved,familyAsin}=observation;
      observations.push({asin,market,parentAsin,source,observedAt,relationshipConflict,noVariationObserved,familyAsin,verifiedStandalone:false});
    }
  }
  return {...item,childObservations:observations};
}

export async function amazonInspect(request, env={}) {
  const deadline=AbortSignal.timeout(18000);
  const signal=AbortSignal.any([request.signal,deadline]);
  try {
    if (request.method!=='POST') fail('METHOD_NOT_ALLOWED','请使用 POST 提交商品链接。',405);
    if (request.headers.get('sec-fetch-site')==='cross-site') fail('CROSS_SITE','请从工作台提交商品链接。',403);
    if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type')||'')) fail('INVALID_CONTENT_TYPE','请使用 JSON 提交商品链接。',415);
    const text=await boundedText(request,8192,signal);
    let input;
    try { input=JSON.parse(text); } catch { fail('INVALID_JSON','商品链接的请求格式有误。'); }
    const link=parseAmazonUrl(input?.url);
    const baseline=input.baselineAsins ?? [];
    const previousParent=input.baselineParentAsin;
    if (!Array.isArray(baseline) || baseline.length>500 || !baseline.every(valid) ||
        (previousParent!=null && !valid(previousParent))) {
      fail('INVALID_ASINS','请核对需要复查的子商品编号。');
    }
    const result=await inspect(link,[...new Set(baseline)],previousParent,env.AMAZON_SP_API_ACCESS_TOKEN?.trim(),signal);
    return reply(result);
  } catch (e) {
    if (signal.aborted) return reply({code:'AMAZON_TIMEOUT',error:'读取商品超时，请稍后重试。'},504);
    if (Number.isInteger(e.status) && e.code) return reply({code:e.code,error:e.message},e.status);
    return reply({code:'AMAZON_UNAVAILABLE',error:'连接亚马逊失败，请稍后重试或导入已保存的商品网页。'},502);
  }
}
