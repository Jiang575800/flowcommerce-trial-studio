import {costFromUnitPrice, quickCost, quickQuote} from './logic.mjs';
import {mountPricing} from './competitor-pricing.mjs';
import {mountLogistics} from './logistics.mjs';

const money = currency => new Intl.NumberFormat('zh-CN', {
  style:'currency', currency, minimumFractionDigits:2, maximumFractionDigits:2,
});
const yuan = money('CNY');
const count = new Intl.NumberFormat('zh-CN');
const fields = ['qty', 'retail', 'freight', 'fx', 'pack', 'customs', 'rebate', 'fee', 'loss', 'fixed', 'manualPrice', 'manualUnit'];
const sameText = chinese => chinese;
const units = {'件':'unit', '个':'piece', '套':'set', '包':'pack', '米':'m'};
export const costUnit = (unit, text = sameText) => text(unit, Object.hasOwn(units, unit) ? units[unit] : unit);

export function createCostDraft(project, stored, defaults = {}) {
  const draft = {};
  for (const key of fields) {
    const existing = project[key];
    draft[key] = stored && Object.hasOwn(stored, key) ? stored[key]
      : existing != null && existing !== '' ? existing : defaults[key] ?? '';
  }
  draft.manualUnit = String(draft.manualUnit ?? '');
  draft.promotion = stored?.promotion ?? 0;
  draft.selected = stored?.selected ?? '';
  if (stored?.shipping?.profiles && stored.shipping.selection) draft.shipping = structuredClone(stored.shipping);
  else if (stored) draft.shipping = {profiles:{},selection:{},legacy:true};
  if (!stored && draft.rebate === '') draft.rebate = '0';
  return draft;
}

function slider(key, label, min, max, step, text) {
  return `<div class="quick-slider">
    <label for="quick-${key}" data-cost-label="${key}">${label}</label>
    <input type="number" min="${min}" step="${step}" data-cost-value="${key}"${key === 'promotion' ? ' required' : ''} aria-label="${text(label + '精确值', 'Exact ' + label.toLowerCase())}">
    <input type="range" id="quick-${key}" min="${min}" max="${max}" step="${step}" data-cost-range="${key}">
  </div>`;
}

function assumption(key, label, min = 0, upper = '') {
  return `<label>${label}<input type="number" min="${min}" step="0.01" ${upper} data-cost-value="${key}"></label>`;
}

function metric(key, label) {
  return `<div><dt>${label}</dt><dd data-cost-output="${key}">—</dd></div>`;
}

export function mountQuickCost(view, {currency, market, draft, save, next, productId, text = sameText}) {
  const localMoney = money(currency);
  const amount = (value, format = yuan) => Number.isFinite(value) ? format.format(value) : text('待填写', 'Enter a value');
  view.innerHTML = `<div class="quick-heading"><h2 id="quick-cost-heading">${text('成本速算', 'Quick cost calculator')}</h2>
    </div>
    <div class="quick-offer-section"><h3>${text('货源比价', 'Compare supplier quotes')}</h3><div data-cost-quotes role="group" aria-label="${text('选择货源', 'Select a supplier offer')}"></div>
      <section class="fc-shipping" data-cost-logistics></section>
    </div>
    <div class="quick-workspace">
      <div class="quick-controls"><h3>${text('成本核算', 'Cost inputs')}</h3>
        <section class="quick-manual" aria-label="${text('自定单价', 'Custom unit cost')}"><div class="quick-assumption-fields">
          ${assumption('manualPrice', text('试算单价（元）', 'Estimated purchase price (CNY)'), 0.01)}
          <label>${text('计价单位', 'Pricing unit')}<input maxlength="16" data-cost-value="manualUnit" placeholder="${text('套、包、米', 'sets, packs, meters')}"></label>
        </div></section>
        ${slider('retail', text(`售价（${currency}）`, `Selling price (${currency})`), 0.01, 60, 0.01, text)}
        ${slider('qty', text('首批数量（件）', 'First-batch quantity (units)'), 1, 1000, 1, text)}
        ${slider('freight', text('头程＋履约（元/件）', 'Shipping and fulfillment (CNY per unit)'), 0, 60, 0.01, text)}
        <button type="button" class="fc-shipping-summary" data-shipping-summary></button>
        ${slider('promotion', text('推广预算（元/件）', 'Promotion budget (CNY per unit)'), 0, 60, 0.01, text)}
        <details class="quick-assumptions"><summary>${text('更多假设', 'More assumptions')}</summary><div class="quick-assumption-fields">
          ${assumption('fx', text(`汇率（元/${currency}）`, `Exchange rate (CNY/${currency})`), 0.01)}
          ${assumption('pack', text('包装（元/件）', 'Packaging (CNY per unit)'))}
          ${assumption('customs', text('预估税费（元/件）', 'Estimated duties and taxes (CNY per unit)'))}
          ${assumption('rebate', text('预估退税（元/件）', 'Estimated tax rebate (CNY per unit)'))}
          ${assumption('fee', text('平台费（% 售价）', 'Platform fee (% of selling price)'), 0, 'max="100"')}
          ${assumption('loss', text('售后预留（元/件）', 'After-sales reserve (CNY per unit)'))}
          ${assumption('fixed', text('首批固定支出（元）', 'Fixed costs for the first batch (CNY)'))}

        </div></details>
      </div>
      <div class="quick-results">
        <div class="quick-hero" data-cost-hero>
          <span data-cost-unit-title>${text('每件推广余量', 'Margin before promotion per unit')}</span><strong data-cost-output="margin">—</strong>
          <small data-cost-output="context"></small>
          <small data-cost-output="afterPromotion"></small>
        </div>
        <div data-cost-breakdown></div>
        <dl class="quick-metrics">
          ${metric('capital', text('首批备货资金', 'First-batch funding'))}
          ${metric('landed', text('单件到手成本', 'Landed cost per unit'))}
          ${metric('breakEven', text('含推广保本价', 'Break-even incl. promotion'))}
          ${metric('unitPrice', text('当前档采购单价', 'Current purchase price'))}
        </dl>
        <p class="hint" data-cost-output="quote-note"></p>
        <div class="static-actions">
          <button type="button" data-cost-save>${text('保存成本试算', 'Save cost estimate')}</button>
          <button type="button" class="primary" data-cost-next>${text('下一步 · 商品上架', 'Next · Product listing')}</button>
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
  const defaults = {retail:60, qty:1000, freight:60, promotion:60};
  let offers = [];
  let active;
  let pricing, snapshot;
  const shipping = mountLogistics(view,{draft,productId,text,currency,market,changed() {
    saved.textContent='';
    update();
  }});
  // 每次切换竞品平台仅替换下方面板，使用同一份正在编辑的成本参数。
  view.mountPricing = (panel, channel) => {
    pricing = mountPricing(panel, {currency, draft, channel, text, localMoney, yuan,
      edit(key,value) {
        const field = view.querySelector('[data-cost-value="'+key+'"]');
        field.value = value;
        field.dispatchEvent(new Event('input',{bubbles:true}));
      },
    });
    pricing.update(snapshot);
    return pricing.select;
  };

  function update() {
    const qty = Number(draft.qty);
    const custom = draft.selected === 'manual' || !draft.selected;
    active = custom ? {
      unit:draft.manualUnit.trim(),
      priceAt:quantity => draft.manualUnit.trim() ? costFromUnitPrice(Number(draft.manualPrice), quantity)?.unitPrice : null,
      describe:(_, price) => price == null ? text('请填写单价、单位及数量。', 'Enter a price, pricing unit, and quantity.') : text('自定单价试算', 'Custom price estimate'),
    } : offers.find(offer => offer.id === draft.selected);
    const unit = costUnit(active?.unit || '件', text);
    const shortUnit = unit.split(/[（(]/, 1)[0].trim() || costUnit('件', text);
    const quantityLabel = text(`首批数量（${unit}）`, `First-batch quantity (${unit})`);
    const freightLabel = text(`头程＋履约（元/${unit}）`, `Shipping and fulfillment (CNY per ${unit})`);
    const {unitPrice, estimated} = quickQuote(active, qty);
    const fulfillment = shipping.calculate(unit,custom ? draft.manualUnit : active?.id);
    const result = quickCost(unitPrice, {...draft,fulfillment});
    shipping.render(result,unitPrice);
    snapshot = {unitPrice, unit:shortUnit, unitKey:active?.unit || '', estimated:estimated || !!active?.estimateNote, result, fulfillment};
    pricing?.update(snapshot);
    for (const field of fieldInputs) {
      const key = field.dataset.costValue || field.dataset.costRange;
      if (field.type === 'range') {
        const quoteRange = key === 'qty' ? (active?.quantityLimit ?? 0) : 0;
        field.max = Math.max(Number(field.max), defaults[key], 2 * quoteRange, Math.ceil(Number(draft[key]) || 0));
        field.value = draft[key] === '' ? field.min : draft[key];
        field.setAttribute('aria-valuetext', draft[key] === '' ? text('待填写', 'Enter a value') : key === 'qty' ? count.format(qty) + ' ' + unit : (key === 'retail' ? localMoney : yuan).format(Number(draft[key])));
      } else if (view.getRootNode().activeElement !== field) {
        const value = key === 'manualUnit' ? costUnit(draft[key], text) : String(draft[key]);
        if (field.value !== value) field.value = value;
      }
    }
    view.querySelector('[data-cost-label="qty"]').textContent = quantityLabel;
    view.querySelector('#quick-qty').setAttribute('aria-label', quantityLabel);
    view.querySelector('[data-cost-value="qty"]').setAttribute('aria-label', text(quantityLabel + '精确值', 'Exact ' + quantityLabel.toLowerCase()));
    view.querySelector('[data-cost-label="freight"]').textContent = freightLabel;
    view.querySelector('[data-cost-value="freight"]').setAttribute('aria-label', text(freightLabel + '精确值', 'Exact ' + freightLabel.toLowerCase()));
    const budgetLabel = text(`推广预算（元/${unit}）`, `Promotion budget (CNY per ${unit})`);
    view.querySelector('[data-cost-label="promotion"]').textContent = budgetLabel;
    view.querySelector('[data-cost-range="promotion"]').setAttribute('aria-label', budgetLabel);
    view.querySelector('[data-cost-value="promotion"]').setAttribute('aria-label',text(budgetLabel + '精确值', 'Exact ' + budgetLabel.toLowerCase()));
    for (const button of cards.querySelectorAll('[data-cost-offer]')) {
      button.setAttribute('aria-pressed', String(button.dataset.costOffer === draft.selected));
    }

    const margin = result?.margin;
    unitTitle.textContent = text(`每${shortUnit}推广余量${estimated ? ' · 估算' : ''}`, `Margin before promotion per ${shortUnit}${estimated ? ' · Estimated' : ''}`);
    hero.dataset.costTone = !Number.isFinite(margin) ? 'pending' : margin < 0 ? 'loss' : margin / result.revenue < 0.15 ? 'tight' : 'surplus';
    const set = (key, value) => { outputs.get(key).textContent = value; };
    set('margin', Number.isFinite(margin) ? yuan.format(Math.max(0, margin)) : '—');
    set('context', !result ? text('待补单价或数量', 'Enter a price or quantity')
      : !Number.isFinite(margin) ? text('待补销售或履约参数', 'Enter selling and fulfillment costs')
      : margin < 0 ? text(`推广前每${unit}亏损 ${yuan.format(-margin)}`, `${yuan.format(-margin)} loss per ${unit} before promotion`)
      : text(`约 ${localMoney.format(margin / Number(draft.fx))} · 占售价 ${Math.round(margin / result.revenue * 100)}%`,
        `Approx. ${localMoney.format(margin / Number(draft.fx))} · ${Math.round(margin / result.revenue * 100)}% of selling price`));
    set('capital', amount(result?.capital));
    set('landed', amount(result?.landed));
    outputs.get('landed').previousElementSibling.textContent = text(`每${shortUnit}到手成本`, `Landed cost per ${shortUnit}`);
    set('breakEven', result && Number(draft.fee) === 100 ? text('无法保本', 'Cannot break even') : amount(result?.promotedBreakEven, localMoney));
    const net = result?.afterPromotion;
    const netRate = Number.isFinite(net) ? (net / result.revenue * 100).toFixed(1) + '%' : '';
    set('afterPromotion', Number.isFinite(net)
      ? text(`推广后利润 ${amount(net)} · ${netRate}`,`After promotion ${amount(net)} · ${netRate}`)
      : text('推广后利润待核','Profit after promotion pending'));
    outputs.get('afterPromotion').toggleAttribute('data-loss',net < 0);
    set('unitPrice', Number.isFinite(unitPrice) ? `${yuan.format(unitPrice)} / ${unit}` : text('待核', 'Pending verification'));
    outputs.get('unitPrice').previousElementSibling.textContent = custom ? text('自定试算单价', 'Custom unit cost') : estimated ? text('参考采购单价', 'Reference unit cost') : text('采购单价', 'Purchase price');
    view.querySelector('.quick-manual').classList.toggle('is-current',custom);
    const minimum = qty < active?.minimum ? text(` · 低于起订量 ${count.format(active.minimum)} ${shortUnit}`, ` · Below the minimum order of ${count.format(active.minimum)} ${shortUnit}`) : '';
    if (active?.estimateNote) {
      set('quote-note', active.estimateNote + minimum);
    } else if (estimated) {
      set('quote-note', text(`${count.format(active.exactQuantity)} ${shortUnit}报价 · 当前数量待核价${minimum}`, `Quote for ${count.format(active.exactQuantity)} ${shortUnit} · Confirm pricing for this quantity${minimum}`));
    } else {
      set('quote-note', unitPrice == null ? active?.describe(qty, unitPrice) || text('待补报价', 'Enter a supplier offer') : '');
    }
    const markup = costBreakdown(result, text);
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
      else if (!offer.estimateNote && offer.minimum > Number(draft.qty)) draft.qty = offer.minimum;
      saved.textContent = '';
      update();
    }
    if (button.hasAttribute('data-cost-save')) {
      const invalid = fieldInputs.find(field => !field.disabled && !field.checkValidity());
      if (invalid) return invalid.reportValidity();
      if (!shipping.prepareSave(snapshot?.result)) return;
      saved.textContent = save(draft) ? text('已保存当前商品和市场的试算', 'Estimate saved for this product and market') : text('浏览器无法保存，本页可继续试算', 'Could not save in this browser. You can continue estimating.');
    }
    if (button.hasAttribute('data-cost-next')) next();
  });

  return (list, markup, target) => {
    offers = list;
    shipping.refresh(target);
    if (cards.markup !== markup) {
      cards.innerHTML = markup;
      cards.markup = markup;
    }
    update();
  };
}

function costBreakdown(result, text) {
  if (!result) return '';
  const {parts, revenue, margin} = result;
  const groups = [
    ['purchase',text('采购', 'Purchasing'),['purchase']],
    ['freight',text('履约', 'Fulfillment'),['pack','freight','tax','rebate','inbound','receiving','storage','dispatch','delivery']],
    ['platform',text('销售费用', 'Selling costs'),['platform','loss','fixed']],
  ].map(([key,label,keys]) => {
    const items = parts.filter(item => keys.includes(item.key));
    return {key,label,amount:items.every(item => Number.isFinite(item.amount))
      ? items.reduce((sum,item) => sum + item.amount,0) : null};
  });
  const expenses = [...parts];
  if (result.promotion > 0) {
    expenses.push({key:'promotion',label:'推广预算',amount:result.promotion});
    groups.push({key:'promotion',label:text('推广预算','Promotion budget'),amount:result.promotion});
    if (result.afterPromotion !== null) {
      const loss = result.afterPromotion < -1e-9;
      groups.push({key:loss ? 'deficit' : 'profit',label:loss ? text('推广后亏损','Loss after promotion') : text('推广后利润','Profit after promotion'),amount:result.afterPromotion});
    }
  } else if (margin !== null) {
    groups.push({key:'margin',label:margin < 0 ? text('亏损', 'Loss') : text('推广余量', 'Margin before promotion'),amount:margin});
  }
  const total = groups.reduce((sum,item)=>sum+Math.max(0,item.amount ?? 0),0);
  const partLabels = {
    purchase:'Purchasing', pack:'Packaging', tax:'Duties and taxes', rebate:'Tax rebate', promotion:'Promotion budget',
    freight:'Shipping and fulfillment', platform:'Platform fee', loss:'After-sales reserve', fixed:'Allocated fixed costs',
    inbound:'Inbound freight', receiving:'Receiving', storage:'Estimated storage', dispatch:'Pick and pack', delivery:'Delivery',
  };
  const legend = entries => entries.map(({key,label,amount:value}) =>
    `<li><i data-cost-part="${key}" aria-hidden="true"></i><span>${label}</span><strong>${Number.isFinite(value) ? yuan.format(value) : '—'}</strong></li>`).join('');
  return `<figure class="quick-breakdown"><figcaption><strong>${text('金额构成', 'Cost breakdown')}</strong>${revenue !== null ? `<span>${text('售价', 'Selling price')} ${yuan.format(revenue)}</span>` : ''}</figcaption>
    <div class="quick-bar" aria-hidden="true">${groups.filter(item=>item.amount>0).map(item=>
      `<span data-cost-part="${item.key}" style="flex-basis:${item.amount / total * 100}%"></span>`).join('')}</div>
    <ul class="quick-legend">${legend(groups)}</ul>
    <details class="quick-breakdown-details"><summary>${text('费用明细', 'Cost details')}</summary><ul class="quick-legend">${legend(expenses.filter(item => item.amount !== 0).map(item => ({...item, label:text(item.label, partLabels[item.key])})))}</ul></details>
  </figure>`;
}
