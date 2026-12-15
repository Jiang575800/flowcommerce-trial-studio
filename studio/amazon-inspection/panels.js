import {checkFamily} from './family.js';
import {createCheck,reviewKeywords,extractTitleTerms} from './check.js';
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

function keywordReview(ctx,page,reference,basis){
  const t=(cn,en)=>label(ctx,cn,en);
  const {items,status}=reviewKeywords({...page,reference,locale:ctx.locale});
  const fields={title:t('标题','Title'),description:t('描述','Description'),bullets:t('卖点','Bullets')};
  const states={match:t('一致','Match'),conflict:t('不一致','Mismatch'),review:t('待核对','Review')};
  const sources={manual:t('手填商品资料','Entered product facts'),store:t('商品资料','Product facts'),
    saved:t('上次保存的标题','Previously saved title'),title:t('仅核对标题与正文，缺少独立的商品资料。','Checking page text only. No separate product facts.')};
  const totals=Object.keys(states).map(key=>[key,items.filter(i=>i.verdict===key).length])
    .filter(([,n])=>n).map(([key,n])=>pill(states[key]+' '+n,key)).join('');
  const terms=extractTitleTerms(page.title,page.brand);
  const line=(i,n)=>`<details class="lr-term" ${n===0&&i.verdict==='conflict'?'open':''}><summary><small>${fields[i.field]}</small><b>${escape(i.term)}</b>${pill(states[i.verdict],i.verdict)}</summary>
    <p>${escape(i.reason)}</p><q>${escape(i.snippet)}</q></details>`;
  const primary=items.filter((i,n)=>n<4||i.verdict==='conflict');
  const more=items.slice(primary.length);
  return `<section class="lr-block"><div class="lr-between"><h3>${t('关键词一致性','Keyword consistency')}</h3><div class="lr-totals">${totals}</div></div>
    ${note(sources[basis]+(reference?' · '+reference:''))}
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
    ${keywordReview(ctx,content,facts,facts?'store':'title')}`;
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

function reportFor(ctx,result,exists){
  const t=(cn,en)=>label(ctx,cn,en);
  const {page,base,reference,basis,linked,redirected}=result;
  const f=checkFamily(page,base);
  const titles={initial:t('暂无历史对照','No prior record'),stable:t('未发现拆分','No split found'),moved:t('发现改挂','Parent changed'),
    split:t('疑似拆分','Possible split'),unclear:t('部分规格待核对','Check missing variants'),partial:t('可见规格未发现拆分','No split in visible variants'),
    incompatible:t('记录不可直接比较','Incompatible records')};
  const hints={initial:t('首次检查只记录当前关系。补充原父子 ASIN 或保存本次记录，供下次复查。','Enter previous ASINs or save this result to compare next time.'),
    unclear:t('未读到的规格需要单独核对，暂不能认定为拆分。','Missing variations require independent verification.'),
    partial:t('仅比较已取得的变体关系，未能确认全部规格。','Only visible variations could be compared.'),
    incompatible:t('请核对数据来源、站点和父子关系。','Verify source, marketplace and parent relationships.')};
  const status={observed:t('当前可见','Visible'),same:t('仍在原组','Same parent'),moved:t('已改挂','Reassigned'),unclear:t('待核对','Review'),
    new:t('新发现','New'),present:t('仍可见','Visible'),split:t('疑似拆分','Possible split')};
  const tone=k=>['split','moved'].includes(k)?'conflict':['stable','same'].includes(k)?'match':['partial','incompatible','unclear'].includes(k)?'review':'';
  const sources={public:t('公开详情页','Public listing'),catalog:t('亚马逊目录','Amazon catalog'),file:t('导入网页','Imported HTML'),manual:t('手动录入','Manual entry')};
  return `<div class="lr-found">
    <small>${escape([sources[page.source],page.market,page.asin,when(page.observedAt)].join(' · '))}</small>
    <h3><a href="${escape(page.url)}" target="_blank" rel="noreferrer">${escape(page.title||page.asin)} ↗</a></h3>
    ${redirected?note(t('链接跳转至其他 ASIN，请确认当前商品。','Amazon redirected to another ASIN. Verify the item.')):''}
    ${!linked?note(t('独立检查，未引用当前店铺商品的资料或销量。','Independent check. Store details and sales are excluded.')):''}
    </div>
    <section class="lr-block">
      <div class="lr-between"><h3>${t('子链接拆分','Variation splits')}</h3>${pill(titles[f.state],tone(f.state))}</div>
      ${hints[f.state]?note(hints[f.state]):''}
      <div class="lr-family"><div><small>${t('原父 ASIN','Previous parent')}</small><b>${escape(f.previous||'—')}</b></div>
      <div><small>${t('当前父 ASIN','Current parent')}</small><b>${escape(f.current||(page.previousGroup?t('已独立','Detached'):'—'))}</b></div>
      <div><small>${page.previousGroup?t('原组规格数','Former group'):t('可见规格数','Visible variants')}</small><b>${f.oldSize||'—'} → ${f.size||'—'}</b></div></div>
      ${f.rows.length?`<details class="lr-more" ${['split','moved','unclear'].includes(f.state)?'open':''}><summary>${t('查看各规格关联','View child relationships')}</summary>
       <div class="lr-members">${f.rows.map(r=>`<div class="lr-between"><div>${escape(r.label)} <small>${escape(r.asin)}${r.state==='moved'?' → '+escape(r.parent):''}</small></div>${pill(status[r.state],tone(r.state))}</div>`).join('')}</div></details>`:''}
    </section>
    ${keywordReview(ctx,page,reference,basis)}
    <details class="lr-more"><summary>${t('查看详情页原文','Read listing text')}</summary>${[page.title,...(page.bullets||[]),page.description].filter(Boolean).map(note).join('')}</details>
    <div class="lr-between lr-footer"><small data-lr-save-note>${t('对照记录仅保存在当前浏览器。','References are saved in this browser only.')}</small>
      ${btn('data-fc-save-check',exists?t('更新对照','Update reference'):t('保存为对照','Save reference'),'lr-primary')}</div>`;
}

export function renderCheck(root,ctx){
  const check=createCheck(ctx), t=(cn,en)=>label(ctx,cn,en);
  const field=(key,title,hint='',multiline=false)=>{
    const props=`name="${key}" placeholder="${escape(hint)}" autocomplete="off"`;
    return `<label>${title}${multiline?`<textarea rows="2" maxlength="6500" ${props}></textarea>`:`<input maxlength="700" ${props}>`}</label>`;
  };
  const full=(key,copy)=>`<label class="lr-confirm"><input type="checkbox" name="${key}">${copy}</label>`;
  const listingUrl=ctx.asin?catalogLink(ctx.asin):'';
  root.innerHTML=product(ctx,ctx.back?btn('data-lr-back',t('返回记录','Back to risks')):'')+`<form class="lr-check" novalidate>
    <label for="fc-check-url">${t('亚马逊商品链接','Amazon product link')}</label>
    <div class="lr-input"><input id="fc-check-url" type="url" maxlength="4096" autocomplete="off" value="${escape(listingUrl)}" placeholder="https://www.amazon.com/dp/…">
    <button class="lr-btn lr-primary" id="fc-check-go" type="submit">${t('开始检查','Check link')}</button></div>
    <div class="lr-extras">
      ${btn('data-lr-edit="facts"',t('对照资料','Reference'))}
      ${btn('data-lr-edit="manual"',t('手动录入','Manual entry'))}
      ${btn('data-lr-import',t('导入网页','Import HTML'))}
      <input type="file" accept=".htm,.html,text/html" hidden>
      ${btn('data-lr-edit="saved"',t('对照记录','Saved references'))}
    </div>
    <div data-lr-panel="facts" hidden>
      ${note(t('可选。填写已核实的商品资料和原有变体关系，补充后重新检查。','Optional. Supply verified product facts or past relationships, then check again.'))}
      ${field('reference',t('原始商品资料','Product facts'),t('名称、材质、规格等','Name, material, specifications'),true)}
      ${field('parentAsin',t('原父 ASIN','Previous parent ASIN'),'B0XXXXXXXX')}
      ${field('ids',t('原有子 ASIN','Previous child ASINs'),t('逗号或换行分隔','Separate with commas or newlines'),true)}
      ${full('complete',t('已核实原清单完整','Previous list verified as complete'))}
    </div>
    <div data-lr-panel="manual" hidden>
      ${field('title',t('当前标题','Current title'))}
      ${field('bullets',t('卖点','Bullets'),t('每条一行','One per line'),true)}
      ${field('description',t('商品描述','Description'),'',true)}
      ${field('currentParent',t('当前父 ASIN','Current parent ASIN'))}
      ${field('currentIds',t('当前子 ASIN','Current child ASINs'),'',true)}
      ${full('currentComplete',t('已核实当前清单完整','Current list verified as complete'))}
      ${field('detached',t('单独核实已独立的子 ASIN','Independently confirmed detached ASINs'))}
      ${btn('data-lr-manual',t('检查录入内容','Check details'),'lr-primary')}
    </div>
    <div data-lr-panel="saved" hidden></div>
    <div role="status" class="lr-message"></div>
    <div data-fc-check-result></div>
    </form>`;
  const find=selector=>root.querySelector(selector);
  if(ctx.back)find('[data-lr-back]').onclick=ctx.back;
  const form=find('form'),url=find('#fc-check-url'),go=find('#fc-check-go');
  const message=find('.lr-message'),output=find('[data-fc-check-result]'),file=find('[type=file]');
  const manual=find('[data-lr-panel=manual]'),facts=find('[data-lr-panel=facts]');
  const panels=root.querySelectorAll('[data-lr-panel]');
  const edits=root.querySelectorAll('[data-lr-edit]');
  const errors={
    INVALID_AMAZON_URL:t('请粘贴以 https:// 开头的亚马逊商品详情页链接。','Paste an Amazon product URL starting with https://.'),
    INVALID_ASINS:t('每个 ASIN 应为 10 位字母或数字。','ASINs must contain 10 letters or digits.'),
    RELATION_CONFLICT:t('父子关系存在冲突，请核对清单、完整性及独立的子项。','Verify the parent, complete child list and detached ASINs.'),
    EMPTY_MANUAL:t('请至少录入标题或当前变体关系。','Enter a title or variation details.'),
    SHORT_LINK:t('手动录入时请使用完整的商品链接。','Use a full product URL for manual entry.'),
    FILE_MISMATCH:t('导入的网页与链接不符，请核对 ASIN。','Imported ASIN does not match.'),
    PAGE_SIZE:t('请选择 12 MB 以内的 HTML 网页。','Choose an HTML file up to 12 MB.'),
    STORAGE:t('无法保存，请检查浏览器存储权限。','Check browser storage permissions.'),
    MARKET_CHANGED:t('站点不一致，请核对链接。','Check the marketplace in the link.'),
    AMAZON_LIMIT:t('读取频率受限，请稍后再试或导入网页。','Request limited. Retry later or import HTML.'),
    AMAZON_TIMEOUT:t('读取超时，请重试或导入网页。','Request timed out. Retry or import HTML.')
  };
  const problem=err=>{message.textContent=errors[err.code]||t('暂时无法读取该商品。可导入浏览器保存的 HTML 网页，或手动录入。','Listing unavailable. Import a saved product page or enter it manually.');};
  const intro=()=>`<div class="lr-guide"><strong>${t('检查内容','What we check')}</strong>
    <div>${pill('1')}${t('子链接拆分','Variation splits')}<small>${t('核对父子 ASIN 和变体归属','Compare parent and child ASINs')}</small></div>
    <div>${pill('2')}${t('关键词一致性','Keyword consistency')}<small>${t('比对标题、卖点和商品描述','Review title, bullets and description')}</small></div></div>`;
  let pending,original=listingUrl;
  function busy(on){
    go.disabled=on;
    go.textContent=on?t('检查中…','Checking…'):t('开始检查','Check link');
    output.setAttribute('aria-busy',String(on));
  }
  function cancel(){
    pending?.abort();pending=null;busy(false);message.textContent='';output.innerHTML=intro();
  }
  function edit(which){
    for(const panel of panels)panel.hidden=panel.dataset.lrPanel!==which;
    for(const el of edits)el.setAttribute('aria-pressed',String(el.dataset.lrEdit===which));
    if(which!=='saved')return;
    const saved=find('[data-lr-panel=saved]'),list=check.list();
    saved.innerHTML=list.map((row,i)=>btn('data-lr-use="'+i+'"',[row.market,row.asin,row.title].filter(Boolean).join(' · '))).join('')||note(t('暂无对照记录。','No saved references.'));
    saved.querySelectorAll('[data-lr-use]').forEach(el=>el.onclick=()=>{
      url.value=list[el.dataset.lrUse].url;
      changed();edit();run();
    });
  }
  function resetFields(panel){
    panel.querySelectorAll('input,textarea').forEach(el=>{if(el.type==='checkbox')el.checked=false;else el.value='';});
  }
  function changed(){
    cancel();
    if(original && original!==url.value.trim()){resetFields(facts);resetFields(manual);}
    try{parseAmazonUrl(url.value);original=url.value.trim();}catch{original='';}
    form.elements.reference.placeholder=listingUrl&&url.value.trim()===listingUrl?ctx.reference:t('名称、材质、规格等','Name, material, specifications');
  }
  async function run(source,upload){
    cancel();
    const ticket=pending=new AbortController();
    const valid=()=>ctx.active()&&ticket===pending&&!ticket.signal.aborted;
    const v=Object.fromEntries(new FormData(form));
    const options={signal:ticket.signal,reference:v.reference,parentAsin:v.parentAsin,ids:v.ids,complete:!!v.complete};
    busy(true);output.innerHTML='';
    try{
      if(source==='manual')options.manual={...v,parentAsin:v.currentParent,ids:v.currentIds,complete:!!v.currentComplete};
      if(upload){
        if(upload.size>12*1024*1024)throw {code:'PAGE_SIZE'};
        options.html=await upload.text();
      }
      const result=await check.read(url.value,options);
      if(!valid())return;
      const {page}=result;
      edit();
      if(original!==page.url){resetFields(facts);resetFields(manual);}
      url.value=original=page.url;
      const exists=check.list().some(row=>row.market===page.market&&row.asin===page.asin);
      output.innerHTML=reportFor(ctx,result,exists);
      const save=find('[data-fc-save-check]');
      save.onclick=()=>{
        if(!valid())return;
        if(exists && !save.dataset.confirm){
          save.dataset.confirm='1';save.textContent=t('确认替换','Confirm update');
          find('[data-lr-save-note]').textContent=t('将替换上次保存的记录。','This replaces the previous reference.');
          return;
        }
        try{
          check.save(result);
          resetFields(facts);save.disabled=true;save.textContent=t('已保存','Saved');
          find('[data-lr-save-note]').textContent=t('下次检查时自动比对。','Will be compared on the next check.');
        }catch(err){problem(err);}
      };
    }catch(err){if(valid())problem(err);}
    finally{if(valid())busy(false);}
  }
  form.onsubmit=e=>{e.preventDefault();run();};
  form.oninput=e=>{if(e.target===url)changed();else if(e.target!==file)cancel();};
  for(const el of edits)el.onclick=()=>edit(el.getAttribute('aria-pressed')==='true'?'':el.dataset.lrEdit);
  find('[data-lr-manual]').onclick=()=>run('manual');
  find('[data-lr-import]').onclick=()=>file.click();
  file.onchange=()=>{const upload=file.files[0];file.value='';if(upload)run('file',upload);};
  root.closest('dialog').addEventListener('close',()=>pending?.abort(),{once:true});
  changed();url.focus({preventScroll:true});url.select();
}
