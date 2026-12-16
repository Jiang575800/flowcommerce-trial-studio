import {quickCost} from './logic.mjs';

// 只使用卡片上的明确标价。缺价、区间价、币种不匹配都需要商家补价。
const currencies = {USD:'USD', 'US$':'USD', TWD:'TWD', 'NT$':'TWD', GBP:'GBP', '£':'GBP', SGD:'SGD', 'S$':'SGD'};
function positiveCents(digits) {
  const parts = String(digits).trim().match(/^(\d+)(?:\.(\d{1,2}))?$/);
  if (!parts) return null;
  const cents = Number(parts[1]) * 100 + Number((parts[2] || '').padEnd(2,'0'));
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}
export function readPrice(raw, market, currency) {
  const match = String(raw ?? '').trim().match(/^(US\$|NT\$|S\$|\$|£|USD|TWD|SGD|GBP)\s*((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d{1,2})?)$/i);
  if (!match) return null;
  const symbol = match[1].toUpperCase();
  const code = symbol === '$' ? (market === 'US' ? 'USD' : null) : currencies[symbol];
  return code && code === currency ? positiveCents(match[2].replaceAll(',','')) : null;
}
export function priceBand(centsArray) {
  const prices = centsArray.filter(v => Number.isSafeInteger(v) && v > 0).sort((a,b)=>a-b);
  const count = prices.length;
  if (!count) return {low:null,high:null,median:null,count};
  const left = prices[Math.floor((count-1)/2)], right = prices[Math.floor(count/2)];
  const median = left + Math.ceil((right-left)/2);
  return {low:prices[0]/100,high:prices.at(-1)/100,median:median/100,count};
}

// 手动补价只用于本页试算，按成本草稿、竞品平台和计价单位隔离。
const adjustments = new WeakMap();
export function mountPricing(panel, {currency, draft, channel, text:t, localMoney, yuan, edit}) {
  if (!adjustments.has(draft)) adjustments.set(draft,new Map());
  const prices = adjustments.get(draft);
  const amount = (n, format=yuan) => Number.isFinite(n) ? format.format(Math.abs(n)<1e-9 ? 0 : n) : '—';
  const local = n=>amount(n,localMoney);
  const pct = (n,revenue)=>Number.isFinite(n)&&revenue>0 ? (Math.abs(n)<1e-9 ? 0 : n/revenue*100).toFixed(1)+'%' : '—';
  const tile = (key,label,sub) => `<div class="cp-metric"><dt>${label}</dt><dd data-pricing="${key}">—</dd>
    <dd class="cp-sub" data-pricing="${sub}"></dd></div>`;
  panel.setAttribute('aria-label',t('竞品定价试算','Competitor pricing estimate'));
  panel.innerHTML = `
    <dl class="cp-values" aria-live="polite" aria-atomic="true">
      ${tile('range',t('竞品价格区间','Competitor price range'),'count')}
      ${tile('suggested',t('建议售价 · 中位数','Suggested price · median'),'current')}
      ${tile('before',t('推广前利润','Before promotion'),'before-rate')}
      ${tile('after',t('推广后利润','After promotion'),'after-rate')}
    </dl>
    <div class="cp-controls">
      <label class="cp-budget"><span data-pricing="budget-label"></span>
        <span class="cp-amount"><span aria-hidden="true">¥</span>
          <input type="number" data-pricing-budget min="0" step="0.01" inputmode="decimal" required>
        </span>
      </label>
      <span class="cp-floor">${t('含推广保本价','Break-even incl. promotion')} <b data-pricing="floor"></b></span>
      <button type="button" data-pricing-apply disabled></button>
    </div>
    <p role="status" data-pricing-risk hidden></p>
    <div class="cp-foot">
      <span data-pricing="note"></span>
      <details data-pricing-details>
        <summary>${t('价格与利润明细','Price and profit details')}</summary>
        <div class="cp-table">
          <div class="cp-head"><span>${t('已选竞品','Selected competitor')}</span><span>${t('原标价','Listed price')}</span>
          <span>${t('试算价','Price used')} (${currency})</span><span>${t('推广后利润','After promotion')}</span><span>${t('利润率','Margin')}</span></div>
          <div data-pricing-rows></div>
          <p>${t('按整款标价比较。套装数量或币种不同，可按上方计价单位手动填入等值价格。清空后恢复原标价，补价仅在本页有效。','Compare full offers. For other pack sizes or currencies, enter an equivalent price per cost unit. Clear it to restore the listed price. Edits last only on this page.')}</p>
        </div>
      </details>
    </div>`;
  const outputs = new Map([...panel.querySelectorAll('[data-pricing]')].map(el=>[el.dataset.pricing,el]));
  const budget = panel.querySelector('[data-pricing-budget]');
  const apply = panel.querySelector('[data-pricing-apply]');
  const risk = panel.querySelector('[data-pricing-risk]');
  const details = panel.querySelector('details');
  const body = panel.querySelector('[data-pricing-rows]');
  const set = (key,value)=>{outputs.get(key).textContent=value;};
  function profit(el,n) {
    el.textContent = amount(n);
    el.toggleAttribute('data-loss',n < -1e-9);
  }
  let rows = [], snapshot, suggestion = null;
  function select({market,platform,rows:selected}) {
    if (platform !== channel) return;
    rows = selected.map(item=>{
      const key = channel+'/'+item.id;
      if (!prices.has(key)) prices.set(key,new Map());
      const byUnit = prices.get(key);
      const listed = readPrice(item.price,market,currency);
      const row = document.createElement('div');
      row.className='cp-row';
      row.innerHTML = '<span></span><span></span><input type="text" inputmode="decimal" data-pricing-override><b></b><span></span>';
      const [name,source,input,net,rate] = row.children;
      name.textContent=item.name;
      source.textContent=item.price||t('缺价','No price');
      input.setAttribute('aria-label',t('试算价','Price used')+' ('+currency+') · '+item.name);
      input.placeholder=listed ? (listed/100).toFixed(2) : t('补价','Enter price');
      input.addEventListener('input',()=>{
        // 保留尚未填完和无效的输入，重新勾选时不能静默退回原价。
        if (input.value) byUnit.set(snapshot.unitKey,input.value);
        else byUnit.delete(snapshot.unitKey);
        render();
      });
      return {row,listed,input,net,rate,byUnit};
    });
    body.replaceChildren(...rows.map(r=>r.row));
    if (!rows.length) details.open=false;
    details.hidden=!rows.length;
    render();
  }
  function render() {
    if (!snapshot) return;
    const {unitPrice,unit,unitKey,result,estimated} = snapshot;
    const simulate = retail=>quickCost(unitPrice,{...draft,fulfillment:snapshot.fulfillment,retail});
    const cents = rows.map(({input,listed,net,rate,byUnit})=>{
      const raw = byUnit.get(unitKey) || '';
      if (input.value!==raw) input.value=raw;
      const value = raw ? positiveCents(raw) : listed;
      input.setCustomValidity(raw && !value ? t('请输入大于零、最多两位小数的价格。','Enter a positive price with up to two decimals.') : '');
      const quote = value ? simulate(value/100) : null;
      profit(net,quote?.afterPromotion);
      rate.textContent = pct(quote?.afterPromotion,quote?.revenue);
      return value;
    });
    const {count,low,high,median} = priceBand(cents);
    suggestion = median;
    const quote = count ? simulate(median) : null;
    const current = Number(draft.retail);
    const floor = result?.promotedBreakEven;
    const before = quote?.margin, after = quote?.afterPromotion;
    const rate = value => Number.isFinite(value) ? t('利润率 ','Margin ')+pct(value,quote.revenue) : '—';
    set('range',low===high ? local(low) : local(low)+' – '+local(high));
    set('count',rows.length ? t(`已选 ${rows.length} 款 · ${count} 款计价`,`${rows.length} selected · ${count} priced`) : t('请勾选下方竞品','Select competitors below'));
    set('suggested',local(median));
    set('current',t('当前售价 ','Current price ')+(current>0 ? local(current) : '—'));
    profit(outputs.get('before'),before);
    profit(outputs.get('after'),after);
    set('before-rate',rate(before));
    set('after-rate',rate(after));
    set('budget-label',t(`每${unit}推广预算`,`Ad budget per ${unit}`));
    if (panel.getRootNode().activeElement!==budget) budget.value=String(draft.promotion);
    set('floor',result && Number(draft.fee)===100 ? t('无法保本','Not attainable') : local(floor));
    const same = count && median===current;
    apply.disabled = !count || !!same;
    apply.textContent = same ? t('已与当前售价一致','Matches current price') : t('代入上方试算','Use in calculator');
    const missing = rows.length-count;
    const corrected = rows.filter(row=>row.input.value && row.input.validity.valid).length;
    const notes = [];
    if (rows.some(({byUnit})=>byUnit.size && !byUnit.has(unitKey))) {
      notes.push(t('其他计价单位的补价未沿用，请核对规格。','Edits for other units are excluded. Check pack sizes.'));
    }
    if (!budget.validity.valid) notes.push(t('推广预算请填 0 或正数，最多两位小数。','Enter a nonnegative ad budget with up to two decimals.'));
    if (missing) notes.push(t(`${missing} 款缺少有效的 ${currency} 价格，未计入。可在明细中补价。`,
      `${missing} excluded without a valid ${currency} price. Enter prices in details.`));
    if (corrected) notes.push(t(`${corrected} 款已手动调整。`,`${corrected} adjusted.`));
    if (!rows.length) notes.push(t('勾选同规格竞品，按有效标价的中位数试算利润。','Select comparable offers to estimate profit at the median price.'));
    if (count===1) notes.push(t('仅 1 款有效，暂用该款价格。','Only one valid price. Using it as the reference.'));
    if (count && budget.validity.valid && !Number.isFinite(after)) notes.push(t('请补全采购和费用参数。','Complete purchase costs and fees.'));
    if (count && Number.isFinite(after)) {
      notes.push(t(`按建议售价计算每${unit}利润，沿用上方${estimated?'参考成本':'成本'}和 ${draft.fee}% 平台费率。`,
        `Profit per ${unit} at the suggested price, using the ${estimated?'estimated ':''}cost and ${draft.fee}% platform fee above.`));
    }
    set('note',notes.join(' '));
    risk.hidden=!(after < -1e-9);
    risk.textContent=risk.hidden?'':(Number.isFinite(floor)
      ? t(`建议售价低于含推广保本价 ${local(floor)}，每${unit}预计亏损 ${amount(-after)}。`,
        `Suggested price is below break-even (${local(floor)}). Estimated loss per ${unit}: ${amount(-after)}.`)
      : t('平台费率为 100%，当前成本下无法保本。','A 100% platform fee cannot cover the current costs.'));
  }
  budget.addEventListener('input',()=>edit('promotion',budget.validity.valid ? budget.value : ''));
  apply.addEventListener('click',()=>{if (suggestion!==null) edit('retail',suggestion.toFixed(2));});
  return {select,update(value){snapshot=value; render();}};
}
