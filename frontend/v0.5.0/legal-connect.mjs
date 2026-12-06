import {planEvidenceSummary,redact,validateSourcingTags} from './audit-status.mjs';

export function installLegalConnect(win,{native}) {
  const I=win.Integration,O=win.Operations,U=win.OperationsUI,L=U.L,E=win.ProductUI.esc;
  const root=I.roots['trial-host'];let panel=null,scheduled=false;
  const data=()=>O.data().nativeBackend||{};
  const detail=(label,value)=>`<details><summary>${E(label)}</summary><pre>${E(JSON.stringify(redact(value),null,2))}</pre></details>`;
  function mount() {
    if(!['research','cost'].includes(I.route))return;
    const host=root.querySelector('#native-research-result')||win.document.querySelector('#subnav');if(!host)return;
    if(!panel){panel=win.document.createElement('details');panel.className='ops';panel.id='native-business-evidence';panel.setAttribute('data-no-i18n','');}
    if(!panel.isConnected)host.append(panel);
    const record=native.record(I.current()?.id);
    panel.hidden=!record || I.route==='research' && !record.workflow?.community;
    if(panel.hidden)return;
    const fingerprint=JSON.stringify([UII18n.locale,I.current()?.id,record.handoff,record.workflow,record.supplierMessage,record.selectedTags]);
    if(panel.dataset.key===fingerprint)return;panel.dataset.key=fingerprint;
    panel.innerHTML=`<summary>${L('商品研究與成本','Product research and costs')}</summary>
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
  win.document.addEventListener('input',e=>{const input=e.composedPath().find(x=>x?.matches?.('[data-community-tag-text]'));if(!input)return;input.setCustomValidity('');const id=I.current()?.id,claimId=input.dataset.communityTagText;void O.tx(s=>{const rec=s.nativeBackend.records[id];rec.sourcingTagDrafts||={};rec.sourcingTagDrafts[claimId]=input.value;return true}).catch(err=>I.notify(err.message))});
  const handleTags=e=>{const changed=e.composedPath().find(x=>x?.matches?.('[data-community-tag],[data-community-tag-text]'));if(!changed)return;e.stopImmediatePropagation();const id=I.current()?.id,claims=native.record(id)?.workflow?.community?.claims||[];try{const tags=validateSourcingTags(claims,claims.filter(c=>panel.querySelector(`[data-community-tag="${CSS.escape(c.id)}"]`)?.checked).map(c=>({claimId:c.id,text:panel.querySelector(`[data-community-tag-text="${CSS.escape(c.id)}"]`)?.value})));void O.tx(s=>{s.nativeBackend.records[id].selectedTags=tags;return true}).catch(err=>I.notify(err.message))}catch(err){if(changed.matches('[data-community-tag]'))changed.checked=false;I.notify(err.message);const input=panel.querySelector(`[data-community-tag-text="${CSS.escape(changed.dataset.communityTag||changed.dataset.communityTagText)}"]`);if(input){input.setCustomValidity(err.message);input.reportValidity();input.focus()}}};win.document.addEventListener('change',handleTags,true);root.addEventListener('change',handleTags,true);
  win.document.addEventListener('click',e=>{if(!e.composedPath().some(x=>x?.matches?.('[data-audit-export]')))return;const blob=new Blob([JSON.stringify(redact({site:win.FlowSiteVersion||'0.5.0',url:location.origin,exportedAt:new Date().toISOString(),traces:data().auditTraces||[]}),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=win.document.createElement('a');a.href=url;a.download='FlowCommerce-acceptance-redacted.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)});
  const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mount()})});observer.observe(root,{subtree:true,childList:true});observer.observe(win.document.body,{subtree:true,childList:true});win.document.addEventListener('integration-route-change',mount);win.document.addEventListener('ui-language-change',mount);mount();
  return {mount};
}
