import {candidateQuote} from './native-backend.mjs';
import {moneyMinor, platformCode, monitorCapabilities} from './backend-adapters.mjs';
import {legalEvidenceSummary} from './audit-status.mjs';

function currentLiveCandidates(record) {
  const snapshot = record?.supplierSnapshot;
  if (record?.modes?.sourcing !== 'live' || snapshot?.mode !== 'live' ||
      !['ready', 'partial'].includes(snapshot.status)) return [];
  return (record.supplierCandidates || []).filter(candidate => candidate.snapshotId === snapshot.id);
}

function supportsReferenceSubtotal(candidate, quantity) {
  const {priceCny, purchaseQuantity} = candidate.quote || {};
  const {moq, meetsMoq} = candidate.conditions || {};
  return Number.isFinite(priceCny) && priceCny > 0 &&
    Number.isSafeInteger(quantity) && quantity === purchaseQuantity &&
    Number.isSafeInteger(moq) && moq > 0 && quantity >= moq && meetsMoq === true &&
    !!candidate.itemId && !!candidate.skuId && !candidate.missing?.some(field => field !== 'unit');
}

export async function checkLiveSupplierCost(client, record, candidateId, quantity) {
  const candidate = currentLiveCandidates(record).find(row => row.id === candidateId);
  if (!record?.contextId || !candidate || !supportsReferenceSubtotal(candidate, quantity))
    throw Error('請選擇符合採購數量的當前實時貨源。');
  const {snapshotId} = candidate;
  const path = '/api/v1/research/contexts/' + encodeURIComponent(record.contextId);
  const before = await client.read(path);
  const suppliers = before.workflow?.suppliers;
  const upstream = suppliers?.candidates?.find(row => row.id === candidateId);
  if (before.status !== 'ready' || before.modes?.sourcing !== 'live' || suppliers?.mode !== 'live' ||
      suppliers.snapshotId !== snapshotId || before.context?.purchaseQuantity !== quantity ||
      !upstream || upstream.snapshotId !== snapshotId || !supportsReferenceSubtotal(upstream, quantity) ||
      upstream.itemId !== candidate.itemId || upstream.skuId !== candidate.skuId ||
      upstream.quote.priceCny !== candidate.quote.priceCny)
    throw Error('研究、數量或實時報價已變更，請回讀當前結果。');

  const matchesSelection = selection => selection?.id && selection.candidateId === candidateId &&
    selection.snapshotId === snapshotId && selection.unitConversion === null;
  const selected = before.selection?.status === 'needs_inputs' && matchesSelection(before.selection)
    ? {status: before.selection.status, selection: before.selection}
    : await client.write(path + '/supplier-selection', {candidateId, snapshotId});
  const {status, selection} = selected;
  if (status !== 'needs_inputs' || !matchesSelection(selection))
    throw Error('後端未保存本次待補單位的貨源。');
  const checked = await client.write(path + '/plan', {selectionId: selection.id, costMode: 'live_reference'});
  const current = await client.read(path);
  const handoff = current.latestPlan;
  const source = handoff?.sourceMap?.totalPurchaseCny;
  const referenceCost = handoff?.referenceCost;
  if (checked.status !== 'needs_inputs' || !handoff?.current ||
      current.selection?.id !== selection.id || handoff.selectionId !== selection.id || handoff.id !== checked.handoff?.id ||
      handoff.sourceRef?.candidateId !== candidateId || handoff.sourceRef?.snapshotId !== snapshotId ||
      handoff.result?.status !== 'needs_inputs' || handoff.result.plans?.length !== 0 ||
      handoff.calculationInput !== null || source?.mode !== 'live' || source.simulated !== false ||
      source.priceCny !== candidate.quote.priceCny || source.purchaseQuantity !== quantity ||
      referenceCost?.currency !== 'CNY' || referenceCost.purchaseQuantity !== quantity ||
      referenceCost.listingPriceCny !== source.priceCny || !Number.isFinite(referenceCost.merchandiseSubtotalCny))
    throw Error('後端未回讀本次實時貨源的待補成本。');
  return {candidateId, snapshotId, quantity, selectionId: selection.id, handoffId: handoff.id, referenceCost};
}

export function liveSupplierMarkup(record, quantity, L, E, table, busy = false) {
  const candidates = currentLiveCandidates(record);
  if (!candidates.length) return '';
  const pending = L('待核實', 'Unverified');
  const check = record.liveCostCheck;
  const reference = check?.referenceCost;
  const selected = candidates.find(candidate => reference && check.quantity === quantity &&
    check.snapshotId === candidate.snapshotId && check.candidateId === candidate.id && supportsReferenceSubtotal(candidate, quantity));
  const costAmount = amount => Number.isFinite(amount) ? amount.toFixed(2) + ' CNY' : pending;
  const rows = candidates.map(candidate => {
    const {quote, conditions, display} = candidate;
    const unit = quote?.unit?.trim();
    const price = quote?.priceCny;
    const moq = conditions?.moq;
    const title = [...new Set([display?.title, display?.skuTitle].filter(Boolean))].map(E).join(' · ');
    const url = /^https:\/\/detail\.1688\.com\//i.test(display?.url || '') ? E(display.url) : '';
    const source = url ? `<a href="${url}" target="_blank" rel="noopener noreferrer">${title}</a>` : title;
    const applicable = supportsReferenceSubtotal(candidate, quantity);
    const subtotal = applicable ? (price * quantity).toFixed(2) + ' CNY' : L('請核對數量與報價', 'Check quantity and quote');
    const action = candidate === selected ? L('已選擇', 'Selected')
      : applicable && record.contextId ? `<button type="button" data-live-cost-candidate="${E(candidate.id)}" ${busy ? 'disabled' : ''}>${L('選擇並試算', 'Select and check costs')}</button>` : '—';
    return [source + (display?.company ? `<small>${E(display.company)}</small>` : ''),
      price == null ? '—' : E(price) + ' CNY',
      E(unit || pending),
      moq == null ? '—' : E(moq) + (unit ? ' ' + E(unit) : ''),
      subtotal, action];
  });
  const selectedCosts = selected ? `
    <section data-live-cost-result tabindex="-1">
      <h4>${L('已選貨源 · 成本試算', 'Selected supplier · Cost check')}</h4>
      <p>${E(selected.display?.skuTitle || selected.display?.title || '')} · ${E(selected.display?.company || '')}</p>
      ${table([L('成本項目', 'Cost item'), L('金額或狀態', 'Amount or status')], [
        [L('參考貨款', 'Reference subtotal'), costAmount(reference.merchandiseSubtotalCny)],
        [L('計價單位', 'Price unit'), E(reference.purchaseUnit || pending)],
        [L('運費', 'Freight'), costAmount(reference.freightCny)],
        [L('稅費', 'Tax'), costAmount(reference.taxCny)],
        [L('到貨總成本', 'Total landed cost'), costAmount(reference.landedTotalCny)],
      ])}
      <p>${L('金額來自後端實時貨源試算。完整試算仍需確認採購與銷售單位的換算及費用。','Amounts come from the backend live sourcing check. A full estimate requires purchase-to-sales unit conversion and verified fees.')}</p>
    </section>` : '';
  return `<h3>${L('1688 實時貨源候選', '1688 live supplier candidates')} · ${candidates.length}</h3>
    <p>${L('參考貨款按挂牌價乘以適用數量試算。計價單位待核時，金額供初步比較。到貨成本另需物流、稅費等資料。','The reference subtotal multiplies the listing price by the applicable quantity. When the price unit is unverified, the amount is for preliminary comparison. Landed costs require freight, tax and other fees.')}</p>
    ${selectedCosts}
    ${table([L('商品與規格', 'Product and specification'), L('挂牌價', 'Listing price'), L('計價單位', 'Price unit'), L('起訂量', 'MOQ'), L('參考貨款', 'Reference subtotal'), L('操作', 'Action')], rows)}`;
}

export function installConnectionUI(win,{client,native,health,metadata}) {
  const I=win.Integration,O=win.Operations,U=win.OperationsUI,E=win.ProductUI.esc,L=U.L;
  const root=I.roots['trial-host'],registry=()=>O.data().nativeBackend||{},current=()=>I.current()?.id;
  const searchMode=()=>{
    const {market,platform}=I.bridge.a.current();
    return market==='US' && platformCode(platform)==='amazon' ? 'history' : 'unavailable';
  };
  const message=e=>I.notify(e.message||String(e));
  const details=(title,value)=>`<details><summary>${E(title)}</summary><pre>${E(JSON.stringify(value,null,2))}</pre></details>`;
  let liveCostPending = false;
  const productResearchPending = new Set();
  function mountProductResearch(anchor, id, costPage = false) {
    if (!id || !anchor) return;
    let section = anchor.previousElementSibling;
    const record = native.record(id);
    if (!section?.matches('[data-live-product-research]')) {
      section = win.document.createElement('section');
      section.className = 'panel ops';
      section.setAttribute('data-live-product-research', '');
      section.setAttribute('data-no-i18n', '');
      anchor.before(section);
    }
    if (section.dataset.product !== id || section.dataset.locale !== win.UII18n.locale) {
      section.dataset.product = id;
      section.dataset.locale = win.UII18n.locale;
      const label = I.catalog().find(product => product.id === id)?.name || '';
      const keyword = [...(record?.researchKeyword || record?.query || label)].slice(0,60).join('');
      section.innerHTML = `<form data-live-product-form>
        <label>${L('商品關鍵詞','Product keyword')} <input name="keyword" maxlength="60" required value="${E(keyword)}"></label>
        ${costPage ? '' : `<label>${L('採購數量','Purchase quantity')} <input name="quantity" type="number" min="1" max="100000" step="1" required value="${E(native.currentQuantity(id) || '')}"></label>`}
        <button type="submit" ${productResearchPending.has(id) ? 'disabled' : ''}>${L('開始實時知乎研究與 1688 找貨','Start live Zhihu research and 1688 sourcing')}</button>
        <p role="status"></p>
      </form><div data-live-product-status></div>`;
    }
    const current = record?.modes?.community === 'live' && record?.modes?.sourcing === 'live' ? record : null;
    const community = current?.workflow?.community;
    const suppliers = current?.workflow?.suppliers;
    const evidence = community?.evidence || [];
    const verified = community?.claims?.filter(row => row.status === 'supported_excerpt').length || 0;
    const statuses = {
      ready: L('已完成','Complete'), partial: L('已取得部分資料','Partial'),
      empty: L('未找到結果','No results'), needs_review: L('待核實','Needs review'),
      timeout: L('查詢超時','Timed out'), rate_limited: L('來源限流','Rate limited'),
      unauthorized: L('待授權','Authorization required'), authorization_required: L('待授權','Authorization required'),
      upstream_error: L('來源暫不可用','Source unavailable'), blocked: L('待核對法規','Compliance review required'),
    };
    const wait = L('未查詢','Not requested');
    const communityStatus = current?.communityError || statuses[community?.status] || wait;
    const supplierStatus = current?.supplierError && current.supplierError.code !== 'SUPPLIER_NEEDS_VERIFICATION'
      ? current.supplierError.message : statuses[suppliers?.status] || wait;
    const output = section.querySelector('[data-live-product-status]');
    const markup = current ? `<p>${L('本次查詢','Current query')} · ${E(current.researchKeyword || current.query)} ·
      ${L('知乎','Zhihu')} ${E(communityStatus)} · ${verified} ${L('條有據觀點','supported findings')} ·
      1688 ${E(supplierStatus)} · ${suppliers?.candidates?.length || 0} ${L('條候選','candidates')}</p>
      ${current.contextKind === 'product_keyword' ? `<p>${L('按關鍵詞查詢，市場資料與法規仍待核對。','Keyword research; market data and compliance remain unassessed.')}</p>` : ''}
      ${evidence.length ? `<details><summary>${L('知乎來源與摘錄','Zhihu sources and excerpts')} · ${evidence.length}</summary>
        <ul>${evidence.map(item => {
          const title = E(item.title || L('知乎原頁','Zhihu source'));
          const link = /^https:\/\/(?:[\w-]+\.)?zhihu\.com\//i.test(item.url)
            ? `<a href="${E(item.url)}" target="_blank" rel="noopener noreferrer">${title}</a>` : title;
          return `<li>${link} · ${item.extent === 'answer_summary' ? L('回答摘要','Answer summary') : L('搜尋摘錄','Search excerpt')}<p>${E(item.excerpt)}</p></li>`;
        }).join('')}</ul></details>` : ''}` : '';
    if (output.supplierMarkup !== markup) {output.supplierMarkup = markup; output.innerHTML = markup;}
  }
  function mountLiveSuppliers() {
    if (I.route !== 'cost') return;
    const panel = win.document.querySelector('[data-live-supplier-comparison]');
    if (!panel) return;
    const id = panel.dataset.liveSupplierComparison;
    mountProductResearch(panel, id, true);
    const markup = liveSupplierMarkup(native.record(id), Number(win.SourcingCompare.view(id).qty), L, E, U.table, liveCostPending);
    if (panel.supplierMarkup === markup) return;
    panel.supplierMarkup = markup;
    panel.hidden = !markup;
    panel.innerHTML = markup;
  }
  async function selectLiveCost(button) {
    if (liveCostPending) return;
    const id = button.closest('[data-live-supplier-comparison]').dataset.liveSupplierComparison;
    const candidateId = button.dataset.liveCostCandidate;
    const record = native.record(id);
    const quantity = Number(win.SourcingCompare.view(id).qty);
    const review = registry().legalReviews?.[I.bridge.a.current().market + '|' + id];
    if (['needs_review', 'excluded'].includes(legalEvidenceSummary(review).status))
      throw Error(L('商品法規初篩仍待覆核或已排除。', 'The product is pending compliance review or was excluded.'));
    liveCostPending = true;
    mountLiveSuppliers();
    try {
      const check = await checkLiveSupplierCost(client, record, candidateId, quantity);
      await O.tx(state => {
        const latest = state.nativeBackend?.records[id];
        if (latest?.contextId !== record.contextId || latest.supplierSnapshot?.id !== check.snapshotId)
          return false;
        latest.liveCostCheck = check;
        return true;
      });
    } finally {
      liveCostPending = false;
      mountLiveSuppliers();
    }
    win.document.querySelector('[data-live-cost-result]')?.focus();
  }
  function mount() {
    mountLiveSuppliers();
    if(I.route!=='research')return;
    const form=root.querySelector('[data-category-search-form]');
    let panel=root.querySelector('#native-research-result');
    const search=registry().search;
    const matchingSearch=searchMode()==='history' && form && search?.query===form.elements.categorySearch.value.trim();
    const rec=native.record(current());
    const product=I.current();
    const research=root.querySelector('[data-live-product-research]');
    if(form && product && !product.demo)mountProductResearch(form, product.id);
    else research?.remove();
    if(!(matchingSearch&&search.pagination)&&!rec?.contextId){if(panel)panel.hidden=true;return;}
    if(!panel){panel=win.document.createElement('details');panel.id='native-research-result';panel.className='ops';panel.setAttribute('data-no-i18n','');(form||root.querySelector('[data-selection-recommendations]'))?.after(panel);}
    panel.hidden=false;
    const key=JSON.stringify([UII18n.locale,current(),rec?.contextId,search]);
    if(panel.dataset.key===key)return;panel.dataset.key=key;
    panel.innerHTML=`<summary>${L('研究進度','Research progress')}</summary>
      ${rec?.contextId?`<div class="ops-actions"><button type="button" data-native-read>${L('回讀研究進度','Read saved research progress')}</button><button type="button" data-native-community-retry>${L('查詢／重試社區研究','Collect / retry community research')}</button></div>`:''}
      ${matchingSearch&&search.pagination?`<div class="ops-actions"><span>${search.page} / ${Math.max(1,Math.ceil(search.pagination.total/20))}</span><button data-native-history-page="${search.page-1}" ${search.page<=1?'disabled':''}>${L('上一頁','Previous page')}</button><button data-native-history-page="${search.page+1}" ${search.page*20>=search.pagination.total?'disabled':''}>${L('載入下一頁','Load next page')}</button></div>`:''}`;
  }
  function dialog(title,body,from) {
    let d=win.document.querySelector('#native-connection-dialog');
    if(!d){d=win.document.createElement('dialog');d.id='native-connection-dialog';d.className='ops mon-modal';d.setAttribute('data-no-i18n','');win.document.body.append(d);}
    if(d.open)return null;
    d.innerHTML=`<header><h2>${E(title)}</h2><button type="button" data-native-close aria-label="${L('關閉','Close')}">×</button></header><div class="mon-modal-body">${body}</div>`;
    d.addEventListener('close',()=>from?.isConnected&&from.focus({preventScroll:true}),{once:true});d.showModal();return d;
  }
  async function chooseQuote(quote,from,rawCandidate) {
    if(win.document.querySelector('#native-connection-dialog')?.open)return;
    const record=native.record(quote.productId),qty=Number(win.SourcingCompare.view(quote.productId).qty),draft=registry().unitDrafts?.[quote.id]||{},unit=rawCandidate?.quote?.unit??quote.purchaseUnit??'';
    const d=dialog(L('確認採購與銷售單位','Confirm purchase and sales units'),`<p>${E(record.product.name)} · ${qty} ${E(unit||L('採購單位待確認','purchase units pending'))}</p><p>${L('此步只建立供應選擇及後端試算；不執行採購或廣告。費用可能含仿真假設，需逐項查看來源。','This selects a supplier for backend simulation; it does not purchase or publish ads. Costs may contain simulated assumptions; inspect each source.')}</p><form data-native-unit="${E(quote.id)}"><div class="ops-grid"><label>${L('採購單位','Purchase unit')}<input name="purchaseUnit" value="${E(draft.purchaseUnit||unit)}" ${unit?'readonly':''} required></label><label>${L('銷售單位','Sales unit')}<input name="salesUnit" value="${E(draft.salesUnit||'')}" required></label><label>${L('每銷售單位含採購單位數','Purchase units per sales unit')}<input type="number" min="1" max="10000" step="1" name="ratio" value="${E(draft.ratio||'')}" required></label>${!unit?`<label>${L('單位核驗來源（當前商品詳情頁）','Unit evidence (current supplier detail page)')}<input name="evidenceUrl" type="url" value="${E(draft.evidenceUrl||rawCandidate?.display?.url||'')}" required></label><label>${L('中文核驗說明','Unit verification note in Chinese')}<input name="note" value="${E(draft.note||'')}" required></label>`:''}</div><label><input name="confirmed" type="checkbox" required>${L('已核對單位換算；仿真來源僅作演示','I verified the conversion; simulated sourcing is for demonstration only')}</label><p role="status"></p><button class="primary">${L('確認來源並試算','Confirm source and calculate')}</button></form>`,from);
    if(!d)return;const form=d.querySelector('form'),identity={id:quote.productId,context:record.contextId,snapshot:record.supplierSnapshot.id};
    form.addEventListener('input',()=>{const value=Object.fromEntries(new FormData(form));void O.tx(s=>{s.nativeBackend.unitDrafts||={};s.nativeBackend.unitDrafts[quote.id]=value;return true}).catch(message)});
    form.addEventListener('submit',async event=>{event.preventDefault();const button=form.querySelector('button');if(button.disabled)return;button.disabled=true;try{
      const value=Object.fromEntries(new FormData(form)),ratio=Number(value.ratio);
      if(!Number.isSafeInteger(ratio)||ratio<1||qty%ratio)throw Error(L('換算必須為可整除採購數量的正整數。','The conversion must be a positive integer dividing the purchase quantity.'));
      if(current()!==identity.id||native.record(identity.id).contextId!==identity.context||native.record(identity.id).supplierSnapshot.id!==identity.snapshot)throw Error(L('商品或快照已變更，請重新打開。','Product or snapshot changed; reopen this dialog.'));
      let selectedQuote=quote;const confirmation=!unit?{unit:value.purchaseUnit,evidenceUrl:value.evidenceUrl,note:value.note}:undefined;
      if(rawCandidate){const candidate=structuredClone(rawCandidate);candidate.quote.unit=value.purchaseUnit;candidate.missing=candidate.missing.filter(x=>x!=='unit');selectedQuote=candidateQuote(candidate,record.supplierSnapshot,identity.id,qty,{sourcing:record.modes.sourcing});selectedQuote.backend.unitConfirmation=confirmation||null;await O.tx(s=>{O.saveQuote(s,selectedQuote);return true});}
      const conversion={purchaseUnit:value.purchaseUnit,salesUnit:value.salesUnit,purchaseUnitsPerSalesUnit:ratio,source:record.modes.sourcing==='simulation'?'simulation':'user_confirmed'};
      await native.selectQuote(selectedQuote,conversion,confirmation);d.close();mount();
    }catch(error){form.querySelector('[role=status]').textContent=error.message;message(error)}finally{button.disabled=false}});
  }
  function monitorControls() {
    const d=win.document.querySelector('#monitor-detail .mon-modal-body');if(!d||d.querySelector('[data-native-monitor-controls]'))return;
    const section=win.document.createElement('section');section.setAttribute('data-native-monitor-controls','');
    section.innerHTML=`<h3>${L('指定後端能力對應','Specified backend capabilities')}</h3><p>${L('本地銷量可做近鄰異常檢測。尚無遠端店鋪日報、排程與風險流。原人工記錄與離線演示保留；本地設定不是後端任務。','Local sales support nearest-neighbour checks. Remote daily reports, scheduling and risk feeds remain unavailable. Manual records and offline demo remain; local settings are not backend jobs.')}</p><div class="ops-actions"><button data-native-map>${L('確認本地後端 ID 對應','Confirm local backend ID mapping')}</button><button data-native-observe>${L('讀取後端固定窗口仿真觀察','Read backend fixed-window simulation')}</button></div><p role="status"></p>${details(L('逐項能力分類 A／B／C／D','Capability classification A / B / C / D'),monitorCapabilities)}<div data-native-observation></div>`;
    d.prepend(section);
  }
  async function mappingDialog(from) {
    const product=I.catalog().find(p=>p.id===(win.MonitorV3.state.product||current())),existing=registry().mappings?.[product.id];
    const d=dialog(L('明確對應 ID（僅本地保存）','Explicit ID mapping (saved locally only)'),`<p>${E(product.id)} · ${E(product.name)} · ${E(product.store)}</p><p>${L('不得按同名猜測。後端缺 SKU 清單與持久映射，此處只確認已知後端父商品 ID，不能用於實盤。','Do not infer identity from names. The backend lacks SKU listing and mapping persistence. This confirms a known parent ID locally, for demo only.')}</p><form data-native-map-form><div class="ops-grid"><label>${L('後端商品 ID','Backend product ID')}<input name="backendProductId" value="${E(existing?.backendProductId||'')}" required></label><label>${L('資料版本','Dataset version')}<select name="datasetVersion">${(metadata?.datasetVersions||[]).map(x=>`<option ${x===existing?.datasetVersion?'selected':''}>${E(x)}</option>`).join('')}</select></label><label>${L('市場','Market')}<select name="market">${[...new Set((metadata?.coverage||[]).filter(x=>x.capabilities.includes('monitoring')).map(x=>x.market))].map(x=>`<option ${x===(existing?.market||I.bridge.a.current().market)?'selected':''}>${E(x)}</option>`).join('')}</select></label><label>${L('後端平台代碼','Backend platform code')}<input name="platform" value="amazon" readonly></label><label>${L('對應依據','Mapping evidence')}<input name="evidence" value="${E(existing?.evidence||'')}" required></label></div><label><input type="checkbox" name="confirmed" required>${L('確認為同一父商品與店鋪範圍；不建立 SKU 對應','Confirm the same parent product and store scope; no SKU mapping is created')}</label><p role="status"></p><button class="primary">${L('驗證 ID 並本地保存','Validate ID and save locally')}</button></form>`,from);
    if(!d)return;d.querySelector('form').addEventListener('submit',async event=>{event.preventDefault();const button=event.target.querySelector('button.primary');if(button.disabled)return;button.disabled=true;try{
      const value=Object.fromEntries(new FormData(event.target)),mapping={...value,frontendProductId:product.id,storeId:product.store,mode:'demo',decision:'confirmed',confirmedAt:new Date().toISOString()};delete mapping.confirmed;
      const result=await client.write('/api/v1/monitoring/check',{datasetVersion:value.datasetVersion,market:value.market,platform:value.platform,productId:value.backendProductId});
      if(result.productId!==value.backendProductId)throw Error('ID mismatch');
      await O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.mappings||={};s.nativeBackend.mappings[product.id]=mapping;return true});d.close();
    }catch(error){event.target.querySelector('[role=status]').textContent=error.message}finally{button.disabled=false}});
  }
  async function observe(from) {
    const section=from.closest('[data-native-monitor-controls]'),status=section.querySelector('[role=status]'),product=win.MonitorV3.state.product||current();
    from.disabled=true;try{const saved=await win.FlowServiceAdapter.check(registry().mappings?.[product]);
      const r=saved.result;section.querySelector('[data-native-observation]').innerHTML=`<p>${L('固定窗口仿真，非任意日期實盤；未生成每日趨勢或變體銷量。','Fixed-window simulation, not live arbitrary dates. No daily trend or variant sales were generated.')}</p>${U.table([L('觀察對象／指標','Subject / metric'),L('上期','Before'),L('本期','After'),L('變化 %','Change %'),L('狀態','Status')],r.metricComparisons.map(x=>[E(x.productId)+' · '+E(({period_units:L('期間銷售件數','Period sales units'),period_return_units:L('期間退貨件數','Period returned units')})[x.metric]||x.metric),E(x.before??'—'),E(x.after??'—'),E(x.changePct??'—'),E(({comparable:L('可比較','Comparable'),needs_source:L('待補來源','Source needed'),incompatible:L('口徑不相容','Incompatible')})[x.status]||x.status)]))}${details(L('窗口、活動、差異與來源證據','Windows, activity, differences and source evidence'),saved)}`;
      status.textContent=({partial:L('部分資料','Partial'),complete:L('本窗口資料齊全','Complete within this window'),unsupported:L('不支援','Unsupported')})[r.dataStatus]+' · '+saved.calculatedAt;
    }catch(error){status.textContent=error.message;message(error)}finally{from.disabled=false}
  }
  async function runProductResearch(event) {
    const form = event.composedPath().find(node => node?.matches?.('[data-live-product-form]'));
    if (!form) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    const button = form.querySelector('button');
    const id = form.closest('[data-live-product-research]').dataset.product;
    if (button.disabled || productResearchPending.has(id)) return;
    const quantity = form.elements.quantity?.valueAsNumber ?? Number(win.SourcingCompare.view(id).qty);
    const status = form.querySelector('[role=status]');
    productResearchPending.add(id);
    button.disabled = true;
    status.textContent = L('正在查詢知乎與 1688…','Querying Zhihu and 1688…');
    try {
      await native.suppliers(id, quantity, {productType: form.elements.keyword.value.trim(), forceLive: true});
      status.textContent = '';
    } catch (error) {
      status.textContent = error.code === 'SUPPLIER_NEEDS_VERIFICATION' ? '' : error.message;
    } finally {
      productResearchPending.delete(id);
      const activeForm = win.document.querySelector(`[data-live-product-research][data-product="${CSS.escape(id)}"] form`) ||
        root.querySelector(`[data-live-product-research][data-product="${CSS.escape(id)}"] form`);
      (activeForm?.querySelector('button') || button).disabled = false;
      mount();
    }
  }
  win.document.addEventListener('submit',runProductResearch,true);
  root.addEventListener('submit',runProductResearch,true);
  win.document.addEventListener('click',event=>{const b=event.composedPath().find(x=>x?.matches?.('[data-native-close],[data-native-read],[data-native-community-retry],[data-native-candidate],[data-native-map],[data-native-observe],[data-native-history-page]'));if(!b)return;
    if(b.matches('[data-native-history-page]')){void native.search(registry().search.query,Number(b.dataset.nativeHistoryPage)).then(mount).catch(message);return}
    if(b.matches('[data-native-close]')){b.closest('dialog').close();return}
    if(b.matches('[data-native-map]')){void mappingDialog(b).catch(message);return}
    if(b.matches('[data-native-observe]')){void observe(b);return}
    const rec=native.record(current());
    if(b.matches('[data-native-read]'))void native.refreshWorkflow(current(),rec.contextId).then(mount).catch(message);
    if(b.matches('[data-native-community-retry]'))void native.collectCommunity(current(),rec.contextId,{refresh:true}).then(mount).catch(message);
    if(b.matches('[data-native-candidate]')){const c=rec.supplierCandidates.find(x=>x.id===b.dataset.nativeCandidate);const quote={id:'native-pending:'+c.id,productId:rec.id,purchaseUnit:c.quote.unit};void chooseQuote(quote,b,c).catch(message)}
  });
  root.addEventListener('input',event=>{if(event.target.id==='research-category-search')mount();});
  let scheduled=false;const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;queueMicrotask(()=>{scheduled=false;mount();monitorControls()})});observer.observe(root,{subtree:true,childList:true});observer.observe(win.document.body,{subtree:true,childList:true});
  win.document.addEventListener('integration-route-change',mount);win.document.addEventListener('ui-language-change',mount);
  win.document.addEventListener('operations-progress',mountLiveSuppliers);
  win.document.addEventListener('input',event=>{if(event.target.matches('[data-source-qty]'))mountLiveSuppliers();});
  win.document.addEventListener('click',event=>{
    const button = event.target.closest('[data-live-cost-candidate]');
    if (button) void selectLiveCost(button).catch(message);
  });
  native.setModes({community:registry().preferences?.community||health?.nativeWorkflow?.communityMode||'live',sourcing:registry().preferences?.sourcing||health?.nativeWorkflow?.sourcingMode||'live'});mount();
  return {searchMode,chooseQuote,mount,metadata,health};
}

