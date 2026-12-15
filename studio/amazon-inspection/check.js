import {familyReference, members, parseIds, snapshot} from './family.js';
import {parseAmazonHtml, parseAmazonUrl} from './parse.js';
export {reviewKeywords, extractTitleTerms} from './keywords.js';

const text = value => typeof value === 'string' ? value.trim() : '';
const fail = code => { throw Object.assign(new Error(code), {code}); };
const same = (a,b) => a.market === b.market && a.asin === b.asin;

function ids(value) {
  try { return parseIds(value); }
  catch { fail('INVALID_ASINS'); }
}
function relation(input) {
  const parents=ids(input.parentAsin);
  if (parents.length>1) fail('INVALID_ASINS');
  const parentAsin=parents[0] || null;
  const children=ids(input.ids).map(asin=>({asin,label:''}));
  if (children.some(c=>c.asin===parentAsin)) fail('RELATION_CONFLICT');
  return {parentAsin,children,complete:input.complete===true};
}

function manualPage(link, input) {
  if (link.short) fail('SHORT_LINK');
  const {parentAsin,children,complete}=relation(input);
  const detached=ids(input.detached);
  const title=text(input.title);
  if (!title && !parentAsin && !children.length) fail('EMPTY_MANUAL');
  if (detached.length && (!complete || !parentAsin || detached.includes(link.asin) ||
      detached.includes(parentAsin) || children.some(c=>detached.includes(c.asin)))) fail('RELATION_CONFLICT');
  return {...link,title,bullets:text(input.bullets).split(/\r?\n/).map(text).filter(Boolean),
    description:text(input.description),source:'manual',observedAt:new Date().toISOString(),
    familyAsin:parentAsin,parentAsin:parentAsin===link.asin ? null : parentAsin,children,complete,
    childObservations:detached.map(asin=>({asin,verifiedStandalone:true}))};
}

async function remotePage(link, base, request, signal) {
  // 只传规范化的商品地址和待核实的 ASIN，不上传店铺资料、关键词或本地文件。
  const body=JSON.stringify({url:link.url,baselineParentAsin:base?.parentAsin,
    baselineAsins:base ? [...members(base).keys()].slice(0,500) : []});
  let response,page;
  try {
    response=await request('/api/monitor/amazon-inspect',{
      method:'POST',headers:{'Content-Type':'application/json'},body,signal
    });
    page=await response.json();
  } catch (error) {
    signal?.throwIfAborted();
    if (error.name==='AbortError') throw error;
    fail('AMAZON_UNAVAILABLE');
  }
  signal?.throwIfAborted();
  if (!response.ok) fail(page?.code || 'AMAZON_UNAVAILABLE');
  if (!text(page?.title) || !page.asin || !same(parseAmazonUrl(page.url),page)) fail('NO_PRODUCT');
  if (link.market && link.market!==page.market) fail('MARKET_CHANGED');
  return page;
}

export function createCheck({store,productId,asin,reference,storage,request=globalThis.fetch}) {
  const key='fc.monitor.inspection.v1.'+JSON.stringify([store,productId]);
  const storeAsin=text(asin).toUpperCase();
  const storeFacts=text(reference);
  // 延迟读取 localStorage，浏览器禁止访问时仍能检查，但明确提示保存失败。
  function list() {
    try {
      const records=JSON.parse((storage ?? globalThis.localStorage).getItem(key));
      if (!Array.isArray(records)) return [];
      return records.filter(row=>{
        try {
          return !!row?.asin && same(row,parseAmazonUrl(row.url)) && same(row,row.family) &&
            Array.isArray(row.family.children) && row.family.children.every(c=>c?.asin);
        } catch { return false; }
      });
    } catch { return []; }
  }

  async function read(url, options={}) {
    const {signal,html,manual}=options;
    signal?.throwIfAborted();
    const link=html!==undefined && !text(url) ? null : parseAmazonUrl(url);
    const prior=relation(options);
    const records=list();
    const baseFor=(item,custom=true)=>{
      if (custom && (prior.parentAsin || prior.children.length)) {
        return {...prior,market:item.market,source:'reference'};
      }
      return records.find(r=>same(r,item))?.family || familyReference(item,records);
    };
    let page;
    if (html!==undefined) {
      page={...parseAmazonHtml(html,link?.url),source:'file'};
    } else if (manual) {
      page=manualPage(link,manual);
    } else {
      page=await remotePage(link,baseFor(link),request,signal);
    }
    const changed=!!link?.asin && link.asin!==page.asin;
    const redirected=changed && link.asin!==page.familyAsin;
    if (redirected && html!==undefined) fail('FILE_MISMATCH');
    const linked=page.market==='amazon.com' && page.asin===storeAsin;
    // 在父页切换默认规格时可以沿用同组关系，不能借用其他 ASIN 的标题和规格。
    const saved=records.find(r=>same(r,page));
    const supplied=(!changed && text(options.reference)) || text(saved?.reference);
    const facts=supplied || (linked && storeFacts) || text(saved?.title);
    const basis=supplied ? 'manual' : linked && storeFacts ? 'store' : facts ? 'saved' : 'title';
    return {page,base:baseFor(page,!redirected),reference:facts,basis,linked,redirected};
  }

  function save({page,basis,reference}) {
    if (page.relationshipConflict) fail('RELATION_CONFLICT');
    const row={market:page.market,asin:page.asin,url:page.url,title:page.title,
      family:snapshot(page),reference:basis==='manual' ? reference : ''};
    const next=[row,...list().filter(r=>!same(r,row))];
    try { (storage ?? globalThis.localStorage).setItem(key,JSON.stringify(next)); }
    catch { fail('STORAGE'); }
    return row;
  }
  return {read,save,list};
}
