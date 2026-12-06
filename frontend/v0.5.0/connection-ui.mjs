import {candidateQuote} from './native-backend.mjs';
import {moneyMinor, platformCode, monitorCapabilities} from './backend-adapters.mjs';
import {legalEvidenceSummary} from './audit-status.mjs';

export function marketScreeningMarkup(search, L, E) {
  const summary = search?.legalScreening;
  const counts = [summary?.rawCount, summary?.retainedCount, summary?.needsReviewCount, summary?.excludedCount];
  if (!counts.every(n => Number.isSafeInteger(n) && n >= 0) || counts[0] !== counts[1] + counts[2] + counts[3]) return '';
  const [total, retained, review, excluded] = counts;
  const mode = summary.mode === 'offline' ? L('離線規則', 'Offline rules')
    : summary.mode === 'online' ? L('已選聯網規則版本', 'Selected online rule set') : L('規則狀態待核', 'Rule coverage unverified');
  const report = (key, status, count, label) => {
    if (!count) return '';
    const examples = (Array.isArray(summary.examples?.[key]) ? summary.examples[key] : []).filter(row => row?.legal?.status === status);
    const rows = examples.map(row => {
      const legal = row.legal, missing = Array.isArray(legal.missingAttributes) ? legal.missingAttributes.filter(v => typeof v === 'string') : [];
      const checks = (Array.isArray(legal.checks) ? legal.checks : []).filter(x => x?.status === status);
      const checked = checks.map(check => {
        const reference = Array.isArray(summary.sources) ? summary.sources.find(s => s?.ruleId && s.ruleId === check.ruleId) : null;
        const url = [check.source, reference?.url].find(v => typeof v === 'string' && /^https:\/\//i.test(v));
        const reasons = Array.isArray(check.missingEvidence) ? check.missingEvidence : [];
        return `<li>${E(check.name || check.reason || '')}${check.name && check.reason ? ': '+E(check.reason) : ''}${reasons.length ? ' · '+E(reasons.filter(x => typeof x === 'string').join('；')) : ''}${url ? ` · <a href="${E(url)}" target="_blank" rel="noopener noreferrer">${L('官方依據','Official source')}</a>` : ''}</li>`;
      }).join('');
      return `<li><strong>${E(row.title || row.asin || '')}</strong>${missing.length ? `<p>${L('待核資料','Missing facts')}: ${E(missing.join('、'))}</p>` : ''}${checked ? '<ul>'+checked+'</ul>' : `<p>${E(legal.label || '')}</p>`}</li>`;
    }).join('');
    return `<p><strong>${label} ${count}</strong>${examples.length < count ? ' · '+L('僅列後端返回的樣例','Showing only examples returned by the backend') : ''}</p>${rows ? '<ul>'+rows+'</ul>' : ''}`;
  };
  return `<h3>${L('市場初篩','Market screening')}</h3>
  <p>${L('美國 Amazon 歷史樣本','US Amazon historical sample')}${search.snapshot?.month ? ' · '+E(search.snapshot.month) : ''} · ${mode}${summary.checkedAt ? ' · '+L('規則核對','Rules checked')+' '+E(String(summary.checkedAt).slice(0,10)) : ''}</p>
  <p>${L('匹配','Matched')} <strong>${total}</strong> · ${L('保留','Retained')} <strong>${retained}</strong> · ${L('待核','Needs review')} <strong>${review}</strong> · ${L('排除','Excluded')} <strong>${excluded}</strong></p>
  <p class="hint">${L('保留僅表示未命中已收錄禁令，不代表合規；待核與排除商品不進本次候選。','Retained only means no listed ban was flagged. It is not a compliance finding. Review and excluded items are not candidates.')}</p>
  ${(review || excluded) ? `<details><summary>${L('查看原因','View reasons')}</summary>${report('excluded','excluded',excluded,L('已排除','Excluded'))}${report('needsReview','needs_review',review,L('待核','Needs review'))}</details>` : ''}`;
}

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

export function installConnectionUI(win,{client,native,health,metadata,connectionError}) {
  const I=win.Integration,O=win.Operations,U=win.OperationsUI,E=win.ProductUI.esc,L=U.L;
  const root=I.roots['trial-host'],registry=()=>O.data().nativeBackend||{},current=()=>I.current()?.id;
  const searchMode=()=>registry().preferences?.searchMode||'local';
  const modeLabel=x=>({live:L('實時（需授權）','Live (authorization required)'),recorded:L('真實存檔回放','Recorded source replay'),simulation:L('仿真（非實盤）','Simulation (not live)')}[x]||x);
  const message=e=>I.notify(e.message||String(e));
  const details=(title,value)=>`<details><summary>${E(title)}</summary><pre>${E(JSON.stringify(value,null,2))}</pre></details>`;
  const prefs=async patch=>O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.preferences={...s.nativeBackend.preferences,...patch};return true});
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
  let displayedScreening = null;
  function mountMarketScreening(form) {
    let panel = root.querySelector('[data-market-screening]');
    const query = form.elements.categorySearch?.value.trim();
    const search = displayedScreening;
    const current = I.bridge.a.current();
    if (searchMode() !== 'history' || current.market !== 'US' || platformCode(current.platform) !== 'amazon' || !query || search?.query !== query) {
      if (panel) panel.hidden = true;
      return;
    }
    const markup = marketScreeningMarkup(search,L,E);
    if (!markup) { if (panel) panel.hidden = true; return; }
    if (!panel) {
      panel = win.document.createElement('section');
      panel.className = 'panel ops';
      panel.dataset.marketScreening = '';
      panel.setAttribute('data-no-i18n','');
    }
    if (form.nextElementSibling !== panel) form.after(panel);
    panel.hidden = false;
    const key = JSON.stringify([UII18n.locale,search.query,search.snapshot?.month,search.legalScreening]);
    if (panel.dataset.key !== key) { panel.dataset.key = key; panel.innerHTML = markup; }
  }
  function mountImportBans(form) {
    let box = root.querySelector('[data-import-ban-screen]');
    if (box?.isConnected) return;
    box = win.document.createElement('details');
    box.dataset.importBanScreen = '';
    box.className = 'panel ops';
    box.setAttribute('data-no-i18n','');
    const buttons = [['US','美國','United States'],['GB','英國','United Kingdom'],['DE','德國','Germany'],['AU','澳洲','Australia'],['JP','日本','Japan']];
    box.innerHTML = `<summary>${L('按國家查進口禁令','Check import bans by country')}</summary><p class="hint">${L('每國先查一條已收錄禁令，不代表完整合規。','One registered rule per country; not a full compliance assessment.')}</p>
      <label>${L('目的國','Destination')} <select data-ban-country>${buttons.map(([v,zh,en])=>`<option value="${v}">${L(zh,en)}</option>`).join('')}</select></label>
      <label><input type="checkbox" data-ban-demo> ${L('另顯示仿真對照','Show separate simulation comparison')}</label>
      <button type="button" data-check-bans>${L('查禁令並核對商品','Check rule and screen products')}</button><div data-ban-result role="status"></div>`;
    const anchor = root.querySelector('[data-market-screening]') || form;
    anchor.after(box);
    const select=box.querySelector('[data-ban-country]'),toggle=box.querySelector('[data-ban-demo]');
    const b=box.querySelector('[data-check-bans]'),out=box.querySelector('[data-ban-result]');
    const currentMarket=I.bridge.a.current().market;
    if(buttons.some(([v])=>v===currentMarket))select.value=currentMarket;
    let request = 0;
    const reset=()=>{++request;b.disabled=false;out.textContent='';};
    select.addEventListener('change',reset);toggle.addEventListener('change',reset);
    b.addEventListener('click',async()=>{
      const serial=++request,country=select.value,includeDemo=toggle.checked;
      b.disabled=true;out.textContent=L('正在核對官方來源和商品…','Checking the official source and products…');
      try{
        const d=await client.write('/api/v1/compliance/import-bans/screen',{country,includeDemo});
        if(serial!==request||!box.isConnected||d.country!==country)return;
        const r=d.rule,s=d.screening;
        const live=r.source.status==='official_text_confirmed', verifiedFallback=r.source.status==='using_preverified_rule';
        const link=/^https:\/\//i.test(r.officialUrl)?`<a href="${E(r.officialUrl)}" target="_blank" rel="noopener noreferrer">${E(r.authority)}</a>`:E(r.authority);
        out.innerHTML=`<h4>${E(r.title)}</h4><p>${link} · ${live?L('已在線核對正文','Official text checked online'):verifiedFallback?L('本次未抓到正文，使用已核對版本','Using the previously verified version; live text unavailable'):L('未能核對官方正文，未執行真實排除','Official text not verified; no real exclusions applied')}</p>
          <p>${L('核對日期','Evidence date')} ${E(live?String(r.source.checkedAt).slice(0,10):r.registeredReviewDate)}</p>
          <p>${L('掃描','Scanned')} <strong>${E(s.scannedCount)}</strong> · ${L('真實篩除','Verified exclusions')} <strong>${s.excludedCount===null?L('未執行','Not applied'):E(s.excludedCount)}</strong>${s.needsReviewCount===null?'':` · ${L('有疑點待核','Needs review')} ${E(s.needsReviewCount)}`}</p>
          <p class="hint">${L('缺已核實商品事實','Without verified product facts')}：${E(s.withoutVerifiedFacts)} · ${L('未篩除不等於合規。','Not excluded does not mean compliant.')}</p>
          ${d.demo?`<p>${L('仿真（不影響真實商品）','Simulation only (does not affect real products)')}：${L('模擬觸發','Would exclude')} ${E(d.demo.wouldExclude)} · ${L('待核','Needs review')} ${E(d.demo.needsReview)}</p>`:''}`;
      } catch(error){if(serial===request)out.textContent=error.message;}
      finally{if(serial===request)b.disabled=false;}
    });
  }
  function mount() {
    mountLiveSuppliers();
    if(I.route!=='research')return;
    const form=root.querySelector('[data-category-search-form]');if(!form)return;
    mountProductResearch(form,current());
    if(!form.querySelector('[data-native-search-mode]')) {
      const label=win.document.createElement('label');label.setAttribute('data-no-i18n','');
      label.innerHTML=`${L('搜尋來源','Search source')}<select data-native-search-mode><option value="local">${L('本地商品與演示（保留原搜尋）','Local catalogue and demo (original search)')}</option><option value="history">${L('後端：美國 Amazon 歷史市場','Backend: US Amazon historical market')}</option><option value="catalog">${L('後端：仿真選品目錄（依 metadata）','Backend: simulated selection catalogue (metadata)')}</option></select>`;
      form.querySelector('.category-search-controls').before(label);label.querySelector('select').value=searchMode();
    }
    if(!form.querySelector('[data-native-category]')) {
      const label=win.document.createElement('label');label.setAttribute('data-native-category-label','');
      label.innerHTML=`${L('後端目錄類目（依 metadata）','Backend catalogue category (metadata)')}<select data-native-category><option value="">${L('依關鍵字搜尋','Search by keyword')}</option>${(metadata?.categories||[]).map(x=>`<option value="${E(x.id)}">${E(x.label)}</option>`).join('')}</select>`;
      form.querySelector('.category-search-controls').before(label);label.querySelector('select').value=registry().preferences?.categoryId||'';
    }
    form.querySelector('[data-native-category-label]').hidden=searchMode()!=='catalog';
    let panel=root.querySelector('#native-research-result');
    if(!panel){panel=win.document.createElement('details');panel.id='native-research-result';panel.className='ops';panel.setAttribute('data-no-i18n','');form.after(panel);}
    const rec=native.record(current()),key=JSON.stringify([UII18n.locale,current(),health,metadata,connectionError,rec?.workflow,rec?.supplierCandidates,rec?.communityError,registry().search,registry().catalogResult]);
    mountMarketScreening(form);
    mountImportBans(form);
    if(panel.dataset.key===key)return;panel.dataset.key=key;
    panel.innerHTML=`<summary>${L('後端能力、研究進度與證據','Backend capabilities, research progress and evidence')}</summary><p>${L('本地搜尋保留。歷史資料不是現在行情；仿真計算不是實盤。模型與 1688 依健康能力及當次回應判斷。','Local search is retained. Historical data is not current market data; simulation is not live trading. Model and supplier access follow capabilities and each response.')}</p>${connectionError?`<p role="status">${E(connectionError)}</p>`:''}
      ${details(L('能力與適用範圍','Capabilities and coverage'),{capabilities:health?.capabilities||null,coverage:metadata?.coverage||null,datasetVersions:metadata?.datasetVersions||null})}
      <div class="ops-actions"><label>${L('社區來源','Community source')}<select data-native-community>${['live','recorded','simulation'].map(x=>`<option value="${x}" ${x===(registry().preferences?.community||health?.nativeWorkflow?.communityMode||'live')?'selected':''}>${E(modeLabel(x))}</option>`).join('')}</select></label><label>${L('貨源模式','Sourcing mode')}<select data-native-sourcing>${['live','simulation'].map(x=>`<option value="${x}" ${x===(registry().preferences?.sourcing||health?.nativeWorkflow?.sourcingMode||'live')?'selected':''}>${E(modeLabel(x))}</option>`).join('')}</select></label></div>
      <p>${L('切換模式只作用於下一次新研究，不覆寫已凍結的來源；simulation／recorded 均不代表實時來源。','Mode changes apply to a new research context, without rewriting frozen sources. Simulation and recorded sources are not live data.')}</p>
      ${rec?.contextId?`<button type="button" data-native-read>${L('回讀研究進度','Read saved research progress')}</button><button type="button" data-native-community-retry>${L('查詢／重試社區研究','Collect / retry community research')}</button>${details(L('目前研究與缺資料','Current workflow and missing inputs'),{contextId:rec.contextId,modes:rec.modes,workflow:rec.workflow,handoffCurrent:rec.handoffCurrent,staleHandoffId:rec.staleHandoffId,communityError:rec.communityError})}`:''}
      ${rec?.supplierCandidates?.length?U.table([L('貨源候選','Supplier candidate'),L('價格與單位','Price and unit'),L('缺資料','Missing'),L('操作','Action')],rec.supplierCandidates.map(c=>[E(c.display?.skuTitle||c.display?.title),E(c.quote?.priceCny??'—')+' CNY / '+E(c.quote?.unit||L('待核實','Unverified')),E((c.missing||[]).join(', ')),rec.contextKind==='product_keyword'?'—':`<button type="button" data-native-candidate="${E(c.id)}">${L('核對單位並選擇','Verify units and select')}</button>`])):''}
      ${registry().search?.pagination?`<p>${L('歷史市場分頁（已載入候選保留）','Historical market pages (loaded candidates retained)')} · ${registry().search.page} / ${Math.max(1,Math.ceil(registry().search.pagination.total/20))}</p><div class="ops-actions"><button data-native-history-page="${registry().search.page-1}" ${registry().search.page<=1?'disabled':''}>${L('上一頁','Previous page')}</button><button data-native-history-page="${registry().search.page+1}" ${registry().search.page*20>=registry().search.pagination.total?'disabled':''}>${L('載入下一頁','Load next page')}</button></div>`:''}
      ${registry().catalogResult?catalogResults(registry().catalogResult):''}`;
    win.UnifiedSelect?.enhance(panel);win.UnifiedSelect?.enhance(form);
  }
  function catalogResults(value) {
    const r=value.result,pagination=`<div class="ops-actions"><span>${L('仿真目錄','Simulated catalogue')} · ${r.page} / ${Math.max(1,Math.ceil(r.total/r.pageSize))} · ${r.total}</span><button data-native-page="${r.page-1}" ${r.page<=1?'disabled':''}>${L('上一頁','Previous page')}</button><button data-native-page="${r.page+1}" ${r.page*r.pageSize>=r.total?'disabled':''}>${L('下一頁','Next page')}</button></div>`;
    return `${pagination}<p>${L('後端仿真目錄結果；保留後端分頁、來源、缺項及五維權重，不替換原樣例排名。','Backend simulated catalogue results; original sample ranking is retained. Pagination, sources, missing fields and weights follow the backend.')}</p>${U.table([L('後端商品 ID','Backend product ID'),L('商品','Product'),L('分數／狀態','Score / status'),L('操作','Action')],value.result.items.map(x=>[E(x.product.productId),E(x.product.name||x.product.title||x.product.productId),E(x.score??'—')+' · '+E(x.status),`<button data-native-calculation="${E(x.product.productId)}">${L('查看後端成本／推廣試算','View backend cost / promotion simulation')}</button>`]))}${details(L('完整來源與結果','Complete sources and results'),value)}`;
  }
  async function catalogSearch(query, page=1) {
    if(!metadata)throw Error(L('metadata 未就緒，未使用預設資料替代。','Metadata unavailable; no default data substituted.'));
    const a=I.bridge.a.current(),platform=platformCode(a.platform),market=a.market;
    if(!metadata.coverage.some(x=>x.market===market&&x.platform===platform&&x.capabilities.includes('selection')))throw Error(L('此市場／平台沒有後端選品目錄；可保留原本地搜尋。','This market/platform has no backend selection catalogue. Local search remains available.'));
    const quantity=Number(I.bridge.a.summary().project.qty);
    if(!Number.isSafeInteger(quantity)||quantity<1)throw Error(L('請先在原採購數量控件填寫正整數；未用預設 1 代替未知數量。','Enter a positive integer in the existing purchase quantity field; unknown quantity is not replaced with 1.'));
    const categoryId=registry().preferences?.categoryId;
    const product=current(),input={datasetVersion:metadata.defaultDatasetVersion,market,platform,...(query?{productQuery:query}:{}),...(categoryId?{categoryId}:{}),quantity,page,pageSize:20};
    if(!query&&!categoryId)throw Error(L('請輸入關鍵字或選擇後端目錄類目。','Enter a keyword or select a backend category.'));
    const result=await client.write('/api/v1/selection/evaluate',input);
    if(current()!==product||searchMode()!=='catalog'||root.querySelector('#research-category-search')?.value.trim()!==query)throw Error(L('搜尋條件已變更，舊結果未回寫。','Search conditions changed; stale results were not applied.'));
    await O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.catalogResult={input,result,mode:'demo',source:'specified-backend-catalog',calculatedAt:new Date().toISOString()};return true});mount();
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
  root.addEventListener('submit',event=>{if(!event.target.matches('[data-category-search-form]')||searchMode()!=='catalog')return;event.preventDefault();event.stopImmediatePropagation();const q=event.target.elements.categorySearch.value.trim();void catalogSearch(q).catch(message)},true);
  root.addEventListener('change',event=>{if(event.target.matches('[data-native-search-mode]'))void prefs({searchMode:event.target.value}).then(()=>{win.CategorySearch?.enhance();mount()}).catch(message);if(event.target.matches('[data-native-category]'))void prefs({categoryId:event.target.value}).catch(message);if(event.target.matches('[data-native-community],[data-native-sourcing]')){const community=root.querySelector('[data-native-community]').value,sourcing=root.querySelector('[data-native-sourcing]').value;native.setModes({community,sourcing});void prefs({community,sourcing}).catch(message)}},true);
  win.document.addEventListener('click',event=>{const b=event.composedPath().find(x=>x?.matches?.('[data-native-close],[data-native-read],[data-native-community-retry],[data-native-candidate],[data-native-map],[data-native-observe],[data-native-calculation],[data-native-page],[data-native-history-page]'));if(!b)return;
    if(b.matches('[data-native-page]')){void catalogSearch(registry().catalogResult.input.productQuery||'',Number(b.dataset.nativePage)).catch(message);return}
    if(b.matches('[data-native-history-page]')){void native.search(registry().search.query,Number(b.dataset.nativeHistoryPage)).then(mount).catch(message);return}
    if(b.matches('[data-native-close]')){b.closest('dialog').close();return}
    if(b.matches('[data-native-map]')){void mappingDialog(b).catch(message);return}
    if(b.matches('[data-native-observe]')){void observe(b);return}
    const rec=native.record(current());
    if(b.matches('[data-native-read]'))void native.refreshWorkflow(current(),rec.contextId).then(mount).catch(message);
    if(b.matches('[data-native-community-retry]'))void native.collectCommunity(current(),rec.contextId,{refresh:true}).then(mount).catch(message);
    if(b.matches('[data-native-candidate]')){const c=rec.supplierCandidates.find(x=>x.id===b.dataset.nativeCandidate);const quote={id:'native-pending:'+c.id,productId:rec.id,purchaseUnit:c.quote.unit};void chooseQuote(quote,b,c).catch(message)}
    if(b.matches('[data-native-calculation]'))void (async()=>{const saved=registry().catalogResult,id=b.dataset.nativeCalculation,input=saved.input;const row=saved.result.items.find(x=>x.product.productId===id);if(!row)throw Error('Unknown product');const base={datasetVersion:input.datasetVersion,market:input.market,platform:input.platform};const [cost,promotion]=await Promise.all([client.write('/api/v1/cost/estimate',{...base,items:[{productId:id,quantity:input.quantity}]}),client.write('/api/v1/promotion/plan',{...base,productId:id})]);dialog(L('後端仿真成本與推廣結果','Backend simulated cost and promotion'),details(L('成本（保留最小貨幣單位與缺項）','Cost (minor currency units and missing fields preserved)'),cost)+details(L('推廣（未發布廣告）','Promotion (no ad published)'),promotion),b)})().catch(message);
  });
  root.addEventListener('input',event=>{if(event.target.id==='research-category-search')mount();});
  win.document.addEventListener('flow-market-screening',event=>{displayedScreening=event.detail;mount();});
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

