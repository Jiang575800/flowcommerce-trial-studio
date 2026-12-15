import {currentFamily} from './family.js';
import {readListing} from './check.js';
import {reviewKeywords,extractTitleTerms,listingKeywords} from './keywords.js';
import {parseAmazonUrl} from './parse.js';

const escape=value=>String(value??'').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const label=(ctx,zh,en)=>ctx.locale==='en'?en:ctx.locale==='zh-Hant'?window.UII18n.toT(zh):zh;
const pill=(text,tone='')=>`<span class="lr-pill ${tone}">${escape(text)}</span>`;
const when=date=>String(date||'').slice(0,16).replace('T',' ')+(String(date||'').endsWith('Z')?' UTC':'');
const catalogLink=asin=>'https://www.amazon.com/dp/'+asin;
const btn=(attr,text,cls='')=>`<button type="button" class="lr-btn ${cls}" ${attr}>${escape(text)}</button>`;
const note=text=>`<p class="lr-note">${escape(text)}</p>`;
function product(ctx,action=''){
  const img=/^studio\/thumbs\/[\w.-]+$/.test(ctx.thumb)?`<img alt="" src="${escape(ctx.thumb)}">`:'';
  return `<div class="lr-product">${img}<div><strong>${escape(ctx.name)}</strong><small>${escape([ctx.storeName,ctx.sku].filter(Boolean).join(' · '))}</small></div>${action}</div>`;
}

function keywordReview(ctx,page,reference){
  const t=(cn,en)=>label(ctx,cn,en);
  const {items,status}=reviewKeywords({...page,reference,locale:ctx.locale});
  const fields={title:t('标题','Title'),description:t('描述','Description'),bullets:t('卖点','Bullets')};
  const states={match:t('一致','Match'),conflict:t('不一致','Mismatch'),review:t('待核对','Review')};
  const source=reference?t('商品资料','Product facts')+' · '+reference:
    t('仅核对标题与正文，缺少独立的商品资料。','Checking page text only. No separate product facts.');
  const totals=Object.keys(states).map(key=>[key,items.filter(i=>i.verdict===key).length])
    .filter(([,n])=>n).map(([key,n])=>pill(states[key]+' '+n,key)).join('');
  const terms=extractTitleTerms(page.title,page.brand);
  const line=(i,n)=>`<details class="lr-term" ${n===0&&i.verdict==='conflict'?'open':''}><summary><small>${fields[i.field]}</small><b>${escape(i.term)}</b>${pill(states[i.verdict],i.verdict)}</summary>
    <p>${escape(i.reason)}</p><q>${escape(i.snippet)}</q></details>`;
  const primary=items.filter((i,n)=>n<4||i.verdict==='conflict');
  const more=items.slice(primary.length);
  return `<section class="lr-block"><div class="lr-between"><h3>${t('关键词一致性','Keyword consistency')}</h3><div class="lr-totals">${totals}</div></div>
    ${note(source)}
    ${terms.length?`<div class="lr-terms"><small>${t('标题词','Title terms')}</small>${terms.slice(0,12).map(term=>pill(term)).join('')}</div>`:''}
    ${status==='unknown'?note(t('可比信息不足，请核对原始资料。','Insufficient evidence. Verify the original product facts.')):''}
    ${primary.map(line).join('')}
    ${more.length?`<details class="lr-more"><summary>${t('其余 '+more.length+' 项','Show '+more.length+' more')}</summary>${more.map(line).join('')}</details>`:''}
    </section>`;
}

// 在原有前后两栏中只突出变动的字词，英文和中日韩文本均保留原样。
function changeText(left,right){
  const parts=value=>String(value||'—').match(/\d+(?:\.\d+)?|[A-Za-z]+|\s+|./gu)||[];
  const a=parts(left),b=parts(right);
  let start=0,end=0;
  while(start<a.length && a[start]===b[start])start++;
  while(end<Math.min(a.length,b.length)-start && a.at(-1-end)===b.at(-1-end))end++;
  return [a,b].map(arr=>{
    const stop=arr.length-end;
    const text=escape(arr.slice(start,stop).join(''));
    return escape(arr.slice(0,start).join(''))+(text?'<mark>'+text+'</mark>':'')+escape(arr.slice(stop).join(''));
  });
}
function keywordEvent(ctx,row){
  const t=(cn,en)=>label(ctx,cn,en);
  const {before={},after={},reference}=row.evidence||{};
  const words=record=>ctx.locale==='en'&&record.keywordsEn||record.keywords||record.title;
  const [old,next]=changeText(words(before),words(after));
  const facts=reference || (row.productId===ctx.productId && row.platform==='Amazon' && row.market==='US'?ctx.reference:'');
  const content={...after,title:after.title||words(after)||''};
  return `<div class="lr-diff"><div><small>${t('变更前','Before')}</small><p>${old}</p></div><div><small>${t('变更后','After')}</small><p>${next}</p></div></div>
    ${!content.title&&row.notice?note(row.notice):''}
    ${keywordReview(ctx,content,facts)}`;
}
function splitEvent(ctx,row){
  const t=(cn,en)=>label(ctx,cn,en);
  const {before={},after={},detached=[]}=row.evidence||{};
  const prior=before.children||[],current=after.children||[];
  const now=new Map(current.map(c=>[c.asin,c]));
  const all=[...prior,...current.filter(c=>!prior.some(old=>old.asin===c.asin))];
  const entries=all.map(child=>{
    const variant=ctx.variants.find(v=>v.id===child.variantId&&(!v.platform||v.platform===row.platform));
    const name=variant?[variant.color&&ctx.charts.colorName(variant.color),variant.size&&ctx.charts.sizeName(variant.size)].filter(Boolean).join(' · '):'';
    const share=variant?ctx.share(variant.id):null;
    const parent=now.has(child.asin)?now.get(child.asin).parentAsin||after.parentAsin:null;
    const old=prior.includes(child)?before.parentAsin:null;
    const independent=detached.includes(child.asin);
    const state=independent&&!parent&&old?t('疑似拆分','Possible split'):
      !independent&&parent&&old&&old!==parent?t('改挂父商品','Reassigned'):
      !independent&&parent&&parent===old?t('仍在原组','Same parent'):t('待核对','Review');
    const target=child.variantId===row.variantId;
    return {child,name,parent,old,share,state,target,independent,variant};
  }).sort((a,b)=>Number(b.target)-Number(a.target));
  const active=entries.find(a=>a.target);
  if(!active)return note(row.notice||t('缺少该规格的前后关联记录。','Variation records unavailable.'));
  const pct=s=>s?s.share.toFixed(1)+'%':'—';
  const groups=`<div class="lr-between lr-family"><div><small>${t('原父 ASIN','Previous parent ASIN')}</small><b>${escape(before.parentAsin||'—')}</b></div>
    <div><small>${t('原组规格数','Original group size')}</small><b>${prior.length} → ${current.length}</b></div>
    <div><small>${t('近 7 天销量占比','7-day unit share')}</small><b>${pct(active.share)}</b></div></div>`;
  const body=entries.map(entry=>{
    const {name,child,old,parent,state,independent,share,target}=entry;
    return `<div class="lr-row${target?' lr-selected':''}"><div><strong>${escape(name||child.asin)}</strong><small>${escape(name?child.asin:'')}</small></div>
      <div>${escape(old||'—')}</div><div>${escape(parent||(independent?t('已独立','Detached'):'—'))}</div>
      <div>${pct(share)}</div><div>${pill(state,target?'conflict':parent&&parent===old&&!independent?'match':'review')}</div></div>`;
  }).join('');
  const dates=[before.observedAt,after.observedAt].map(s=>String(s||'').slice(0,10)).filter(Boolean).join(' → ');
  const s=active.share;
  const valid=active.name&&active.variant&&ctx.variants.filter(v=>v.color===active.variant.color&&v.size===active.variant.size&&(!v.platform||v.platform===row.platform)).length===1;
  const impact=s?t('在 '+s.start.slice(5)+' 至 '+s.end.slice(5)+' 的 '+s.total+' 件销量中，该规格售出 '+s.units+' 件。',s.units+' of '+s.total+' units sold from '+s.start.slice(5)+' to '+s.end.slice(5)+'.'):t('近 7 天销量数据不完整。','7 days of sales unavailable.');
  return `<div class="lr-between"><h3>${escape(active.name||active.child.asin)}　${pill(active.state,'conflict')}</h3><small>${escape(dates)}</small></div>
    ${groups}
    <div class="lr-grid"><div class="lr-row lr-head">${[t('商品规格','Variation'),t('原父 ASIN','Prior parent'),t('当前关联','Current parent'),t('7 天占比','7d share'),t('状态','Status')].map(v=>`<div>${v}</div>`).join('')}</div>${body}</div>
    <div class="lr-between lr-footer">${note(impact)}${valid&&(s||ctx.hasSales(active.variant))?btn('data-fc-impact',t('查看销量影响','View sales impact'),'lr-primary'):''}</div>`;
}
function originalLink(ctx,row){
  if(!row.demo && row.affectedUrl) {
    try{return parseAmazonUrl(row.affectedUrl).url;}catch{ /* 没有可用的亚马逊商品链接。 */ }
  }
  return row.platform==='Amazon' && ctx.asin && row.productId===ctx.productId?catalogLink(ctx.asin):'';
}

export function renderRecords(root,ctx,initial){
  const t=(cn,en)=>label(ctx,cn,en);
  const titles={variation:t('子链接拆分','Variation splits'),keywords:t('关键词变动','Keyword changes'),store:t('店铺通知','Store notices'),delisted:t('商品下架','Listing removals')};
  const groups=Object.keys(titles).filter(key=>ctx.rows.some(row=>row.kind===key));
  const draw=kind=>{
    const tabs=groups.map(key=>btn(`data-lr-group="${key}" aria-pressed="${key===kind}"`,titles[key]+'  '+ctx.rows.filter(r=>r.kind===key).length)).join('');
    const rows=ctx.rows.filter(r=>r.kind===kind);
    const cards=rows.map((row,i)=>{
      const href=originalLink(ctx,row);
      const text=ctx.locale==='en' && row.noticeEn||row.notice||row.description;
      return `<article data-lr-index="${i}"><div class="lr-between lr-stamp"><small>${escape([row.platform,row.market,when(row.noticeAt||row.updatedAt)].filter(Boolean).join(' · '))}</small>
       ${href?`<a href="${escape(href)}" target="_blank" rel="noopener noreferrer">${t('查看商品链接','Open listing')} ↗</a>`:''}</div>
       ${kind==='variation'?splitEvent(ctx,row):kind==='keywords'?keywordEvent(ctx,row):note(text||t('暂无补充记录','No details available'))}</article>`;
    }).join('');
    root.innerHTML=product(ctx,ctx.canCheck?btn('data-lr-check',t('链接检查','Check link')):'')+
      `<div class="lr-tabs">${tabs}</div>`+(cards||note(t('暂无风险记录','No risk records')));
    root.querySelectorAll('[data-lr-group]').forEach(el=>el.onclick=()=>{draw(el.dataset.lrGroup);root.querySelector('[aria-pressed=true]')?.focus({preventScroll:true});});
    root.querySelector('[data-lr-check]')?.addEventListener('click',()=>ctx.inspect(kind));
    root.querySelectorAll('[data-fc-impact]').forEach(el=>el.onclick=()=>ctx.impact(rows[el.closest('article').dataset.lrIndex]));
  };
  draw(initial||groups[0]);
}

function listingResult(ctx,{listing,redirected}){
  const t=(cn,en)=>label(ctx,cn,en);
  const {asin,market,title}=listing;
  const {parent,children,conflict}=currentFamily(listing);
  const words=listingKeywords(listing);
  const href=id=>`https://www.${market}/dp/${id}`;
  const asinLink=id=>`<a class="lr-asin" href="${escape(href(id))}" target="_blank" rel="noopener noreferrer">${escape(id)}</a>`;
  const current=id=>id===asin?`<span class="lr-current">${t('当前','Current')}</span>`:'';
  const item=child=>`<li class="lr-child" ${child.asin===asin?'aria-current="true"':''}>
      <div>${asinLink(child.asin)}${current(child.asin)}</div>
      ${child.label?`<span>${escape(child.label)}</span>`:''}
    </li>`;
  const childList=`<ul class="lr-children">${children.slice(0,3).map(item).join('')}</ul>`;
  const more=children.length-3;
  const remaining=more>0?`<details class="lr-more lr-rest">
    <summary><span>${t('查看其余 '+more+' 个规格','Show '+more+' more variations')}</span><span>${t('收起','Show fewer')}</span></summary>
    <ul class="lr-children">${children.slice(3).map(item).join('')}</ul>
  </details>`:'';
  const relation=()=>{
    if(conflict)return note(t('页面中的父子关系信息有冲突，暂时无法确认。','The listing contains conflicting variation details.'));
    if(listing.noVariationObserved && !parent && !children.length)
      return note(t('亚马逊目录未列出该商品的变体关系。','The Amazon catalog lists no variations for this item.'));
    if(!parent && !children.length)
      return note(t('该页面未提供可识别的父子关系。','No parent or child relationships were available on this page.'));
    const parentLine=parent?`<div class="lr-parent">
      <span>${t('父 ASIN','Parent ASIN')}</span>${asinLink(parent)}${current(parent)}
    </div>`:note(t('未获取到父 ASIN，仅展示页面可见的规格。','Parent ASIN unavailable. Showing variations visible on this page.'));
    return `<div class="lr-tree${parent?' has-parent':''}">${parentLine}${children.length?childList+remaining:note(t('未获取到子商品清单。','Child ASINs unavailable.'))}</div>`;
  };
  return `<div class="lr-listing-title">
      <small>${escape(market)} · ASIN ${escape(asin)}</small>
      <h3><a href="${escape(listing.url)}" target="_blank" rel="noopener noreferrer">${escape(title)} <span aria-hidden="true">↗</span></a></h3>
      ${redirected?note(t('链接跳转到了其他 ASIN，以下为实际打开的商品。','This link redirected to a different ASIN. Showing the item that opened.')):''}
    </div>
    <section class="lr-relations">
      <div class="lr-between"><h3>${t('当前父子关系','Current variations')}</h3>
        ${children.length?`<small>${t('可见子商品 '+children.length+' 个','Visible child ASINs · '+children.length)}</small>`:''}
      </div>
      ${relation()}
    </section>
    <section class="lr-listing-terms">
      <h3>${t('商品关键词','Product keywords')}</h3>
      ${words.length?`<div class="lr-terms">${words.map(word=>pill(word)).join('')}</div>`:note(t('未从详情页提取到关键词。','No keywords found on this listing.'))}
    </section>`;
}

export function renderCheck(root,ctx){
  const t=(cn,en)=>label(ctx,cn,en);
  const url=ctx.asin?catalogLink(ctx.asin):'';
  const action=t('开始分析','Analyze');
  root.innerHTML=`<form class="lr-check" novalidate>
      <div class="lr-between">
        <label for="fc-check-url">${t('亚马逊商品链接','Amazon product link')}</label>
        ${ctx.back?btn('data-lr-back',t('返回记录','Back to risks')):''}
      </div>
      <div class="lr-input">
        <input id="fc-check-url" type="url" inputmode="url" required autocomplete="off" spellcheck="false" maxlength="4096"
          placeholder="https://www.amazon.com/dp/…" value="${escape(url)}" aria-describedby="fc-check-message">
        <button class="lr-btn lr-primary" id="fc-check-go" type="submit">${action}</button>
      </div>
      <div class="lr-message" id="fc-check-message" role="status"></div>
    </form>
    <div class="lr-result" data-fc-check-result aria-live="polite"></div>`;
  const form=root.querySelector('form'), input=form.querySelector('input'), go=form.querySelector('[type=submit]');
  const message=form.querySelector('.lr-message'), output=root.querySelector('[data-fc-check-result]');
  const dialog=root.closest('dialog');
  let pending;
  function busy(on){
    go.disabled=on;
    go.textContent=on?t('分析中…','Analyzing…'):action;
    output.setAttribute('aria-busy',String(on));
  }
  function cancel(){
    pending?.abort();
    pending=null;
    busy(false);
  }
  const detach=()=>{
    cancel();
    dialog?.removeEventListener('close',detach);
  };
  dialog?.addEventListener('close',detach);
  if(ctx.back)form.querySelector('[data-lr-back]').onclick=()=>{detach();ctx.back();};
  input.oninput=()=>{
    cancel();
    message.textContent='';
    input.removeAttribute('aria-invalid');
    output.replaceChildren();
  };
  const invalid=t('请粘贴以 https:// 开头的亚马逊商品链接。','Paste an Amazon product link starting with https://.');
  const errors={
    INVALID_AMAZON_URL:invalid,
    MARKET_CHANGED:t('商品跳转到了其他站点，请粘贴跳转后的完整链接。','The marketplace changed. Paste the final product URL.'),
    UNSAFE_REDIRECT:t('无法确认跳转地址，请使用商品详情页的完整链接。','Paste the full product page URL.'),
    AMAZON_LIMIT:t('读取频率受限，请稍后重试。','Request limit reached. Try again later.'),
    AMAZON_BLOCKED:t('亚马逊暂未提供可读取的页面，请稍后重试。','Amazon did not return a readable page. Try again later.'),
    AMAZON_TIMEOUT:t('读取商品超时，请重试。','The request timed out. Try again.'),
    AMAZON_NOT_FOUND:t('该站点未找到商品，请检查链接。','Product not found on this marketplace. Check the link.'),
    NO_PRODUCT:t('未能读取商品详情，请确认链接指向商品页，或稍后重试。','Could not read the listing. Check the product URL or try again later.')
  };
  form.onsubmit=async event=>{
    event.preventDefault();
    if(pending)return;
    message.textContent='';
    output.replaceChildren();
    const ticket=pending=new AbortController();
    busy(true);
    try{
      const result=await readListing(input.value,{signal:ticket.signal});
      if(ticket===pending && ctx.active())output.innerHTML=listingResult(ctx,result);
    }catch(error){
      if(ticket!==pending || !ctx.active())return;
      if(error.code==='INVALID_AMAZON_URL'){
        input.setAttribute('aria-invalid','true');
        input.focus({preventScroll:true});
      }
      message.textContent=errors[error.code]||t('暂时无法读取商品，请稍后重试。','Unable to load the listing. Try again later.');
    }finally{
      if(ticket===pending){pending=null;busy(false);}
    }
  };
  input.focus({preventScroll:true});
  input.select();
}
