import {legalEvidenceSummary,planEvidenceSummary,redact,validateSourcingTags} from './audit-status.mjs';

export function installLegalConnect(win,{client,native,health}) {
  const I=win.Integration,O=win.Operations,U=win.OperationsUI,L=U.L,E=win.ProductUI.esc;
  const root=I.roots['trial-host'];let panel=null,scheduled=false;
  const key=()=>`${I.bridge.a.current().market}|${I.current()?.id||'none'}`;
  const data=()=>O.data().nativeBackend||{},review=()=>data().legalReviews?.[key()]||{};
  const save=async(patch,expected=key())=>O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.legalReviews||={};s.nativeBackend.legalReviews[expected]={...s.nativeBackend.legalReviews[expected],...structuredClone(patch)};return true});
  const detail=(label,value)=>`<details><summary>${E(label)}</summary><pre>${E(JSON.stringify(redact(value),null,2))}</pre></details>`;
  function mount() {
    if(!['research','cost'].includes(I.route))return;
    const host=root.querySelector('#native-research-result')||win.document.querySelector('#subnav');if(!host)return;
    if(!panel){panel=win.document.createElement('details');panel.className='ops';panel.id='native-business-evidence';panel.setAttribute('data-no-i18n','');}
    if(!panel.isConnected)host.append(panel);
    const r=review(),record=native.record(I.current()?.id),summary=legalEvidenceSummary(r),fingerprint=JSON.stringify([UII18n.locale,key(),{...r,draft:undefined},record?.handoff,record?.workflow,record?.supplierMessage,record?.selectedTags]);
    if(panel.dataset.key===fingerprint)return;panel.dataset.key=fingerprint;
    panel.innerHTML=`<summary>${L('法規、單位與本次後端結果','Compliance, units and current backend results')}</summary><p>${L('正文取得、規則抽取、有效規則與商品判斷分開核對；不代表正式合規認證。','Document retrieval, extraction, effective rules and product assessment are separate; this is not compliance certification.')}</p>
      <div class="ops-grid"><div>${L('官方正文','Official documents')} <strong data-legal-documents>${summary.officialDocuments}</strong></div><div>${L('抽取規則','Extracted rules')} <strong>${summary.extractedRules??'—'}</strong></div><div>${L('有效規則','Effective rules')} <strong data-legal-rules>${summary.effectiveRules??'—'}</strong></div><div>${L('商品判斷','Product assessment')} <strong data-legal-status>${summary.status==='needs_review'?L('待覆核／證據不足','Needs review / insufficient evidence'):summary.status==='excluded'?L('已排除','Excluded'):summary.status==='not_flagged'?L('僅在已覆蓋規則內未命中','Not flagged within covered rules'):L('尚未評估','Not assessed')}</strong></div></div>
      <p>${L('法規研究狀態','Legal research status')}: ${E(r.job?.status||r.screen?.metadata?.mode||'—')}</p><p>${L('規則版本','Rule version')}: ${E(summary.version||'—')}</p>${summary.evidence.map(x=>`<p><a href="${E(/^https?:/.test(x.url)?x.url:'#')}" target="_blank" rel="noopener noreferrer">${E(x.id)}</a> · ${E(x.retrievedAt)}</p>`).join('')}
      ${detail(L('法規結果、缺資料與來源','Legal result, missing fields and provenance'),{summary,job:r.job,pack:r.pack,screen:r.screen,versions:r.versions})}
      <form data-legal-form><div class="ops-grid"><label>${L('原商品類目','Product category')}<input name="category" required value="${E(r.draft?.category||record?.product?.category||'')}"></label><label>${L('既有研究 ID（可回讀）','Existing research ID (readable)')}<input name="researchId" value="${E(r.draft?.researchId||r.job?.researchId||'')}"></label><label>${L('規則版本（空白使用原離線規則）','Rule version (blank uses original offline rules)')}<input name="ruleVersion" value="${E(r.draft?.ruleVersion??r.pack?.pack?.version??'')}"></label></div><label>${L('已核實商品事實 JSON；未知填 null','Verified product facts JSON; use null for unknown')}<textarea name="attributes" rows="3">${E(r.draft?.attributes||'{}')}</textarea></label><div class="ops-actions"><button type="submit" name="operation" value="screen">${L('送後端評估商品','Assess product on backend')}</button><button type="submit" name="operation" value="read">${L('回讀法規研究及規則包','Read legal research and rule pack')}</button><button type="submit" name="operation" value="apply">${L('下次市場查詢使用此規則與事實','Use these rules and facts for the next market search')}</button><button type="submit" name="operation" value="start" ${!health?.capabilities?.legal?.onlineResearchEnabled?'disabled':''}>${L('建立聯網法規研究','Start online legal research')}</button></div><p role="status"></p></form>
      <p>${L('聯網研究需實際授權；未配置時仍可使用後端原離線初篩。修改事實或規則不改寫舊版本，歷史結果保留。','Online research requires a configured provider; original offline screening remains available. New facts or rules create a new assessment version.')}</p>
      ${record?.workflow?.community?`<h3>${L('社區觀點與找貨屬性','Community evidence and sourcing attributes')}</h3><p>${L('依原文填寫找貨屬性，每詞最多 20 字、最多 5 個；不自動把整段觀點當作屬性。','Enter sourcing attributes supported by the excerpt: up to 20 characters each, at most 5. Full claims are not automatically used as attributes.')}</p>${(record.workflow.community.claims||[]).map(c=>`<div><label><input type="checkbox" data-community-tag="${E(c.id)}" ${c.status!=='supported_excerpt'?'disabled':''} ${record.selectedTags?.some(x=>x.claimId===c.id)?'checked':''}>${E(c.text)} · ${E(c.status)}</label><label>${L('找貨屬性','Sourcing attribute')}<input data-community-tag-text="${E(c.id)}" maxlength="20" value="${E(record.sourcingTagDrafts?.[c.id]??record.selectedTags?.find(x=>x.claimId===c.id)?.text??'')}" ${c.status!=='supported_excerpt'?'disabled':''}></label></div>`).join('')}${detail(L('本次、歷史、補證及原文引用','Current, historical and supplemental claims with citations'),record.workflow.community)}`:''}
      ${record?`<p>${E(record.supplierMessage||'')}</p><p>${L('本次成本試算','Current cost calculation')} · ${record.handoffCurrent?L('已回讀當前計算；仍需看試銷決策','Current calculation retrieved; inspect the trial decision'):L('待計算／舊結果待重算','Pending calculation / previous result is stale')}</p>${planTable(record)}${detail(L('成本、評分、現金、模擬試銷與逐值來源','Costs, score, cash, simulated trial and per-value provenance'),{summary:planEvidenceSummary(record.handoff),handoff:record.handoff,history:record.handoffHistory,workflow:record.workflow})}`:''}
      <button type="button" data-audit-export>${L('下載已遮罩的本機驗收請求紀錄','Download redacted local acceptance request log')}</button>`;
    win.UnifiedSelect?.enhance(panel);
  }
  function planTable(record) {
    if(!record.handoffCurrent||!record.handoff)return '';
    const h=record.handoff,c=h.calculationInput,p=h.result?.plans?.[0],e=p?.economics,s=planEvidenceSummary(h);if(!c||!e)return '';
    return `<p>${L('以下數值直接讀取本次後端 handoff；原單品區保留原公式供核對，不代表後端推薦。','These values come directly from the current backend handoff. The original local formula remains for comparison and does not mean backend endorsement.')}</p>${U.table([L('後端指標','Backend field'),L('值與單位','Value and unit')],[
      [L('採購數量','Purchase quantity'),E(c.purchaseQuantity)+' '+E(c.purchaseUnit)],
      [L('銷售數量','Sales quantity'),E(c.salesQuantity)+' '+E(c.salesUnit)],
      [L('採購總額','Total purchase'),E(c.totalPurchaseCny)+' CNY'],
      [L('每銷售單位採購成本','Purchase cost per sales unit'),E(c.purchaseCnyPerSalesUnit)+' CNY / '+E(c.salesUnit)],
      [L('備貨資金','Stocking cash'),E(e.startupCashCny??'—')+' CNY'],[L('現金峰值需求','Peak cash requirement'),E(e.peakCashCny??'—')+' CNY'],
      [L('廣告前貢獻','Contribution before ads'),E(e.contributionBeforeAdsCny??'—')+' CNY'],
      [L('後端試銷決策','Backend trial decision'),E(s.trialDecision||L('待補充','Unknown'))],
      [L('後端推薦方案 ID','Backend recommended plan ID'),E(s.recommendedPlanId||L('沒有推薦','No recommendation'))]])}<p>${L('來源含仿真假設；計算完成不是已核實經營或正式合規認證。','Inputs include simulated assumptions. A completed calculation is not verified business performance or compliance certification.')}</p>`;
  }
  async function readTask(id,expected=key()) {
    if(!/^legal_[a-f0-9-]{36}$/.test(id))throw Error(L('請填寫後端返回的有效研究 ID，不使用範例舊 ID。','Enter a research ID returned by this backend; do not reuse example IDs.'));
    const job=await client.read('/api/v1/compliance/research/'+encodeURIComponent(id));let pack;
    if(job.input?.market&&job.input.market!==expected.split('|')[0])throw Error(L('法規研究市場不符，未套用到目前商品。','The legal research market does not match; it was not applied.'));
    if(job.ruleVersion)pack=await client.read('/api/v1/compliance/rule-packs/'+encodeURIComponent(job.ruleVersion));
    const old=data().legalReviews?.[expected]||{},next={job,...(pack?{pack}:{}),updatedAt:new Date().toISOString()};
    next.versions=[...(old.versions||[]),{version:pack?.pack?.version||job.ruleVersion,status:job.status,requestId:job.requestId,at:next.updatedAt}].slice(-30);
    await save(next,expected);mount();return next;
  }
  async function act(operation,fields) {
    const expected=key(),product=I.current(),record=native.record(product?.id),market=I.bridge.a.current().market;
    await save({draft:fields},expected);
    if(operation==='apply')return O.tx(s=>{s.nativeBackend.legalMarketInput={market,ruleVersion:fields.ruleVersion,productFacts:review().productFacts||[]};return true});
    if(operation==='read')return readTask(fields.researchId,expected);
    if(operation==='start') {
      const result=await client.write('/api/v1/compliance/research',{market,productScope:{category:fields.category}});
      await save({job:result},expected);mount();
      for(let i=0;i<90;i++){if(key()!==expected||!['research','cost'].includes(I.route))return;const next=await readTask(result.researchId,expected);if(next.job.completedAt)return next;await new Promise(resolve=>setTimeout(resolve,2000));}
      return;
    }
    if(!product)throw Error(L('請先選擇商品。','Select a product first.'));
    const attributes=JSON.parse(fields.attributes||'{}');if(!attributes||Array.isArray(attributes)||typeof attributes!=='object')throw Error('商品事實須為 JSON 物件。');
    const input={market,...(fields.ruleVersion?{ruleVersion:fields.ruleVersion}:{}),products:[{productId:product.id,title:record?.title||product.name,category:fields.category,attributes,attributeSource:'provided'}]};
    const screen=await client.write('/api/v1/compliance/screen',input),old=data().legalReviews?.[expected]||{};
    await save({screen,...(fields.ruleVersion&&fields.ruleVersion===old.pack?.pack?.version?{}:{job:null,pack:null}),facts:attributes,productFacts:record?.selectionRef?.sourceAsin?[{asin:record.selectionRef.sourceAsin,attributes,source:'provided'}]:[],
      evidenceHistory:[...(old.evidenceHistory||[]),{job:old.job,pack:old.pack,screen:old.screen}].slice(-30),
      versions:[...(old.versions||[]),{version:screen.metadata.version,requestId:screen.requestId,status:screen.results[0]?.status,at:new Date().toISOString(),input}].slice(-30)},expected);mount();return screen;
  }
  const handleSubmit=event=>{const form=event.composedPath().find(x=>x?.matches?.('[data-legal-form]'));if(!form)return;event.preventDefault();event.stopImmediatePropagation();if(form.dataset.busy)return;form.dataset.busy='true';const fields=Object.fromEntries(new FormData(form)),operation=event.submitter?.value||'screen';void act(operation,fields).then(()=>{const status=panel.querySelector('[role=status]');if(status)status.textContent=L('已回讀後端狀態；請核對待覆核及缺項。','Backend state retrieved; inspect review status and missing fields.')}).catch(e=>{const status=panel.querySelector('[role=status]');if(status)status.textContent=[e.code,e.message,e.requestId&&'requestId: '+e.requestId].filter(Boolean).join(' · ');I.notify(e.message)}).finally(()=>{delete form.dataset.busy})};win.document.addEventListener('submit',handleSubmit,true);root.addEventListener('submit',handleSubmit,true);
  win.document.addEventListener('input',e=>{const form=e.composedPath().find(x=>x?.matches?.('[data-legal-form]'));if(form)void save({draft:Object.fromEntries(new FormData(form))}).catch(()=>{})});
  win.document.addEventListener('input',e=>{const input=e.composedPath().find(x=>x?.matches?.('[data-community-tag-text]'));if(!input)return;input.setCustomValidity('');const id=I.current()?.id,claimId=input.dataset.communityTagText;void O.tx(s=>{const rec=s.nativeBackend.records[id];rec.sourcingTagDrafts||={};rec.sourcingTagDrafts[claimId]=input.value;return true}).catch(err=>I.notify(err.message))});
  const handleTags=e=>{const changed=e.composedPath().find(x=>x?.matches?.('[data-community-tag],[data-community-tag-text]'));if(!changed)return;e.stopImmediatePropagation();const id=I.current()?.id,claims=native.record(id)?.workflow?.community?.claims||[];try{const tags=validateSourcingTags(claims,claims.filter(c=>panel.querySelector(`[data-community-tag="${CSS.escape(c.id)}"]`)?.checked).map(c=>({claimId:c.id,text:panel.querySelector(`[data-community-tag-text="${CSS.escape(c.id)}"]`)?.value})));void O.tx(s=>{s.nativeBackend.records[id].selectedTags=tags;return true}).catch(err=>I.notify(err.message))}catch(err){if(changed.matches('[data-community-tag]'))changed.checked=false;I.notify(err.message);const input=panel.querySelector(`[data-community-tag-text="${CSS.escape(changed.dataset.communityTag||changed.dataset.communityTagText)}"]`);if(input){input.setCustomValidity(err.message);input.reportValidity();input.focus()}}};win.document.addEventListener('change',handleTags,true);root.addEventListener('change',handleTags,true);
  win.document.addEventListener('click',e=>{if(!e.composedPath().some(x=>x?.matches?.('[data-audit-export]')))return;const blob=new Blob([JSON.stringify(redact({site:win.FlowSiteVersion||'0.5.0',url:location.origin,exportedAt:new Date().toISOString(),traces:data().auditTraces||[]}),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=win.document.createElement('a');a.href=url;a.download='FlowCommerce-acceptance-redacted.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
  const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mount()})});observer.observe(root,{subtree:true,childList:true});observer.observe(win.document.body,{subtree:true,childList:true});win.document.addEventListener('integration-route-change',mount);win.document.addEventListener('ui-language-change',mount);mount();
  return {readTask,act,review,mount};
}
