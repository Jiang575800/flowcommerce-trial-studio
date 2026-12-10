import {costFromUnitPrice, quickCost, quickQuote} from './logic.mjs';

const money = currency => new Intl.NumberFormat('zh-CN', {
  style:'currency', currency, minimumFractionDigits:2, maximumFractionDigits:2,
});
const yuan = money('CNY');
const count = new Intl.NumberFormat('zh-CN');
const fields = ['qty', 'retail', 'freight', 'fx', 'pack', 'customs', 'rebate', 'fee', 'loss', 'fixed', 'manualPrice', 'manualUnit'];
const amount = (value, format = yuan) => Number.isFinite(value) ? format.format(value) : '待填写';

export function createCostDraft(project, stored, defaults = {}) {
  const draft = {};
  for (const key of fields) {
    const existing = project[key];
    draft[key] = stored && Object.hasOwn(stored, key) ? stored[key]
      : existing != null && existing !== '' ? existing : defaults[key] ?? '';
  }
  draft.manualUnit = String(draft.manualUnit ?? '');
  draft.selected = stored?.selected ?? '';
  if (!stored && draft.rebate === '') draft.rebate = '0';
  return draft;
}

function slider(key, label, min, max, step) {
  return `<div class="quick-slider">
    <label for="quick-${key}" data-cost-label="${key}">${label}</label>
    <input type="number" min="${min}" step="${step}" data-cost-value="${key}" aria-label="${label}精确值">
    <input type="range" id="quick-${key}" min="${min}" max="${max}" step="${step}" data-cost-range="${key}">
  </div>`;
}

function assumption(key, label, min = 0, upper = '') {
  return `<label>${label}<input type="number" min="${min}" step="0.01" ${upper} data-cost-value="${key}"></label>`;
}

function metric(key, label) {
  return `<div><dt>${label}</dt><dd data-cost-output="${key}">—</dd></div>`;
}

export function mountQuickCost(view, {currency, draft, save, next}) {
  const localMoney = money(currency);
  view.innerHTML = `<div class="quick-heading"><h2 id="quick-cost-heading">成本速算</h2>
    </div>
    <div class="quick-offer-section"><h3>货源报价</h3><div data-cost-quotes role="group" aria-label="选择货源"></div></div>
    <div class="quick-workspace">
      <div class="quick-controls"><h3>试算参数</h3>
        <section class="quick-manual" aria-label="自定单价"><div class="quick-assumption-fields">
          ${assumption('manualPrice', '试算单价（元）', 0.01)}
          <label>计价单位<input maxlength="16" data-cost-value="manualUnit" placeholder="套、包、米"></label>
        </div></section>
        ${slider('retail', `售价（${currency}）`, 0.01, 60, 0.01)}
        ${slider('qty', '首批数量（件）', 1, 1000, 1)}
        ${slider('freight', '头程＋履约（元/件）', 0, 60, 0.01)}
        <details class="quick-assumptions"><summary>更多假设</summary><div class="quick-assumption-fields">
          ${assumption('fx', `汇率（元/${currency}）`, 0.01)}
          ${assumption('pack', '包装（元/件）')}
          ${assumption('customs', '预估税费（元/件）')}
          ${assumption('rebate', '预估退税（元/件）')}
          ${assumption('fee', '平台费（% 售价）', 0, 'max="100"')}
          ${assumption('loss', '售后预留（元/件）')}
          ${assumption('fixed', '首批固定支出（元）')}

        </div></details>
      </div>
      <div class="quick-results">
        <div class="quick-hero" data-cost-hero>
          <span data-cost-unit-title>每件推广余量</span><strong data-cost-output="margin">—</strong>
          <small data-cost-output="context"></small>
        </div>
        <div data-cost-breakdown></div>
        <dl class="quick-metrics">
          ${metric('capital', '首批备货资金')}
          ${metric('landed', '单件到手成本')}
          ${metric('breakEven', '保本售价')}
          ${metric('unitPrice', '当前档采购单价')}
        </dl>
        <p class="hint" data-cost-output="quote-note"></p>
        <div class="static-actions">
          <button type="button" class="primary" data-cost-save>保存成本试算</button>
          <button type="button" data-cost-next>前往投流配置</button>
          <span class="hint" data-cost-saved role="status"></span>
        </div>
      </div>
    </div>`;

  const fieldInputs = [...view.querySelectorAll('[data-cost-value], [data-cost-range]')];
  const cards = view.querySelector('[data-cost-quotes]');
  const hero = view.querySelector('[data-cost-hero]');
  const unitTitle = hero.querySelector('[data-cost-unit-title]');
  const breakdown = view.querySelector('[data-cost-breakdown]');
  const saved = view.querySelector('[data-cost-saved]');
  const outputs = new Map([...view.querySelectorAll('[data-cost-output]')].map(el => [el.dataset.costOutput, el]));
  const defaults = {retail:60, qty:1000, freight:60};
  let offers = [];
  let active;

  function update() {
    const qty = Number(draft.qty);
    const custom = draft.selected === 'manual' || !draft.selected;
    active = custom ? {
      unit:draft.manualUnit.trim(),
      priceAt:quantity => draft.manualUnit.trim() ? costFromUnitPrice(Number(draft.manualPrice), quantity)?.unitPrice : null,
      describe:(_, price) => price == null ? '请填写单价、单位及数量。' : '自定单价试算',
    } : offers.find(offer => offer.id === draft.selected);
    const unit = active?.unit || '件';
    const shortUnit = unit.split(/[（(]/, 1)[0].trim() || '件';
    const {unitPrice, estimated} = quickQuote(active, qty);
    const result = quickCost(unitPrice, draft);
    for (const field of fieldInputs) {
      const key = field.dataset.costValue || field.dataset.costRange;
      if (field.type === 'range') {
        const quoteRange = key === 'qty' ? (active?.quantityLimit ?? 0) : 0;
        field.max = Math.max(Number(field.max), defaults[key], 2 * quoteRange, Math.ceil(Number(draft[key]) || 0));
        field.value = draft[key] === '' ? field.min : draft[key];
        field.setAttribute('aria-valuetext', draft[key] === '' ? '待填写' : key === 'qty' ? count.format(qty) + ' ' + unit : (key === 'retail' ? localMoney : yuan).format(Number(draft[key])));
      } else if (field.value !== String(draft[key]) && view.getRootNode().activeElement !== field) {
        field.value = draft[key];
      }
    }
    view.querySelector('[data-cost-label="qty"]').textContent = `首批数量（${unit}）`;
    view.querySelector('#quick-qty').setAttribute('aria-label', `首批数量（${unit}）`);
    view.querySelector('[data-cost-value="qty"]').setAttribute('aria-label', `首批数量（${unit}）精确值`);
    view.querySelector('[data-cost-label="freight"]').textContent = `头程＋履约（元/${unit}）`;
    for (const button of cards.querySelectorAll('[data-cost-offer]')) {
      button.setAttribute('aria-pressed', String(button.dataset.costOffer === draft.selected));
    }

    const margin = result?.margin;
    unitTitle.textContent = `每${shortUnit}推广余量${estimated ? ' · 估算' : ''}`;
    hero.dataset.costTone = !Number.isFinite(margin) ? 'pending' : margin < 0 ? 'loss' : margin / result.revenue < 0.15 ? 'tight' : 'surplus';
    const set = (key, value) => { outputs.get(key).textContent = value; };
    set('margin', Number.isFinite(margin) ? yuan.format(Math.max(0, margin)) : '—');
    set('context', !result ? '待补单价或数量'
      : !Number.isFinite(margin) ? '待补销售或履约参数'
      : margin < 0 ? `推广前每${unit}亏损 ${yuan.format(-margin)}`
      : `约 ${localMoney.format(margin / Number(draft.fx))} · 占售价 ${Math.round(margin / result.revenue * 100)}%`);
    set('capital', amount(result?.capital));
    set('landed', amount(result?.landed));
    outputs.get('landed').previousElementSibling.textContent = `每${shortUnit}到手成本`;
    set('breakEven', result && Number(draft.fee) === 100 ? '无法保本' : amount(result?.breakEven, localMoney));
    set('unitPrice', Number.isFinite(unitPrice) ? `${yuan.format(unitPrice)} / ${unit}` : '待核');
    outputs.get('unitPrice').previousElementSibling.textContent = custom ? '自定试算单价' : estimated ? '参考采购单价' : '采购单价';
    view.querySelector('.quick-manual').classList.toggle('is-current',custom);
    if (estimated) {
      const minimum = qty < active.minimum ? ` · 低于起订量 ${count.format(active.minimum)} ${shortUnit}` : '';
      set('quote-note', `${count.format(active.exactQuantity)} ${shortUnit}报价 · 当前数量待核价${minimum}`);
    } else {
      set('quote-note', unitPrice == null ? active?.describe(qty, unitPrice) || '待补报价' : '');
    }
    const markup = costBreakdown(result);
    if (breakdown.markup !== markup) {
      const wasOpen = breakdown.querySelector('details')?.open;
      breakdown.innerHTML = markup;
      if (wasOpen && breakdown.querySelector('details')) breakdown.querySelector('details').open = true;
      breakdown.markup = markup;
    }
  }

  view.addEventListener('input', event => {
    const field = event.target;
    const key = field.dataset.costValue || field.dataset.costRange;
    if (!key) return;
    draft[key] = field.validity.valid ? field.value : '';
    if (key === 'manualPrice' || key === 'manualUnit') draft.selected = 'manual';
    saved.textContent = '';
    update();
  });
  view.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.costOffer) {
      const offer = offers.find(item => item.id === button.dataset.costOffer);
      if (!offer) return;
      draft.selected = offer.id;
      if (offer.exactQuantity) draft.qty = offer.exactQuantity;
      else if (offer.minimum > Number(draft.qty)) draft.qty = offer.minimum;
      saved.textContent = '';
      update();
    }
    if (button.hasAttribute('data-cost-save')) {
      const invalid = fieldInputs.find(field => !field.checkValidity());
      if (invalid) return invalid.reportValidity();
      saved.textContent = save(draft) ? '已保存当前商品和市场的试算' : '浏览器无法保存，本页可继续试算';
    }
    if (button.hasAttribute('data-cost-next')) next();
  });

  return (list, markup) => {
    offers = list;
    if (cards.markup !== markup) {
      cards.innerHTML = markup;
      cards.markup = markup;
    }
    update();
  };
}

function costBreakdown(result) {
  if (!result) return '';
  const {parts, revenue, margin} = result;
  const groups = [
    ['purchase','采购',['purchase']],
    ['freight','履约',['pack','freight','tax','rebate']],
    ['platform','销售费用',['platform','loss','fixed']],
  ].map(([key,label,keys]) => {
    const items = parts.filter(item => keys.includes(item.key));
    return {key,label,amount:items.every(item => Number.isFinite(item.amount))
      ? items.reduce((sum,item) => sum + item.amount,0) : null};
  });
  if (margin !== null) groups.push({key:'margin',label:margin < 0 ? '亏损' : '推广余量',amount:margin});
  const total = groups.reduce((sum,item)=>sum+Math.max(0,item.amount ?? 0),0);
  const legend = entries => entries.map(({key,label,amount:value}) =>
    `<li><i data-cost-part="${key}" aria-hidden="true"></i><span>${label}</span><strong>${Number.isFinite(value) ? yuan.format(value) : '—'}</strong></li>`).join('');
  return `<figure class="quick-breakdown"><figcaption><strong>金额构成</strong>${revenue !== null ? `<span>售价 ${yuan.format(revenue)}</span>` : ''}</figcaption>
    <div class="quick-bar" aria-hidden="true">${groups.filter(item=>item.amount>0).map(item=>
      `<span data-cost-part="${item.key}" style="flex-basis:${item.amount / total * 100}%"></span>`).join('')}</div>
    <ul class="quick-legend">${legend(groups)}</ul>
    <details class="quick-breakdown-details"><summary>费用明细</summary><ul class="quick-legend">${legend(parts.filter(item => item.amount !== 0))}</ul></details>
  </figure>`;
}
