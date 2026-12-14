/* FlowCommerce monitoring charts. Renderers consume scoped records; no fixtures or fallback metrics. */
(function () {
  'use strict';

  let sequence = 0;
  const L = (zh, en) => window.UII18n?.locale === 'en' ? en : window.UII18n?.translate?.(zh) || zh;
  const locale = () => window.UII18n?.locale || 'zh-CN';
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const number = value => ['number', 'string'].includes(typeof value) && String(value).trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  const nonnegative = value => { const n = number(value); return n !== null && n >= 0 ? n : null; };
  const format = value => value === null || value === undefined ? '—' : new Intl.NumberFormat(locale(), {maximumFractionDigits: 2}).format(value);
  const dateValue = value => { const n = typeof value === 'string' && value.trim() ? Date.parse(value) : NaN; return Number.isFinite(n) ? n : null; };
  const shortDate = value => { const n = dateValue(value); return n === null ? '—' : new Date(n).toISOString().slice(5, 10).replace('-', '/'); };
  const colorNames = {black:'黑色',white:'白色',green:'绿色',purple:'紫色',grey:'灰色',gray:'灰色',blue:'蓝色',red:'红色',pink:'粉色',yellow:'黄色',brown:'棕色',beige:'米色',orange:'橙色',navy:'藏青色',none:'未标注'};
  const colorName = value => {
    const key = String(value).toLowerCase();
    if (!value || key === 'none') return L('未标注','Unspecified');
    if (!Object.hasOwn(colorNames,key)) return value;
    return L(colorNames[key],key[0].toUpperCase()+key.slice(1));
  };
  const sizeName = value => value==='standard'?L('标准款','Standard'):value==='bundle'?L('组合装','Bundle'):value||L('未标注','Unspecified');
  const icons = {
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M3.5 12h17M12 3.5v17"/></svg>',
    bars: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 19V9M12 19V4M19 19v-7M3 20.5h18"/></svg>'
  };

  function empty(title, kind) {
    return `<div class="fc-chart-empty" role="status"><span class="fc-empty-symbol">${icons[kind] || icons.grid}</span><p>${escape(title)}</p></div>`;
  }

  const activityTypes = () => ({coupon:L('优惠券','Coupon'),limited:L('限时优惠','Limited-time offer'),discount:L('折扣','Discount'),bundle:L('组合优惠','Bundle offer'),shipping:L('免运','Free shipping'),creator:L('达人合作','Creator collaboration'),live:L('直播','Livestream'),live_event:L('直播','Livestream'),other:L('活动','Activity')});
  function comparison(competitors) {
    const rows = Array.isArray(competitors) ? competitors.filter(row => row && typeof row === 'object') : [];
    const id = `fc-comparison-title-${++sequence}`;
    const priceRows = rows.map(row => ({row,value:nonnegative(row.price),currency:String(row.currency || '').toUpperCase(),unit:String(row.priceUnit || row.unit || '')}));
    const usable = priceRows.filter(row => row.value !== null && /^[A-Z]{3}$/.test(row.currency));
    const groups = new Map();
    let title = L('竞品价格','Competitor prices');
    if (usable.length) {
      for (const item of priceRows) {
        if (!/^[A-Z]{3}$/.test(item.currency)) continue;
        const key = item.currency + '|' + item.unit;
        if (!groups.has(key)) groups.set(key,{label:item.currency + (item.unit ? ' / '+item.unit : ''),rows:[]});
        groups.get(key).rows.push(item);
      }
    } else {
      // Sales are only comparable with an explicit shared observation period and measurement kind.
      for (const row of rows) {
        const sales = row.sales && typeof row.sales === 'object' ? row.sales : null;
        const value = nonnegative(sales ? sales.value : row.units);
        const period = sales || row.salesPeriod || {};
        const start = period.start, end = period.end;
        const kind = sales ? sales.kind : row.salesType;
        if (value === null || dateValue(start) === null || dateValue(end) === null || !['actual','estimated'].includes(kind)) continue;
        const key = [start,end,kind].join('|');
        if (!groups.has(key)) groups.set(key,{label:`${shortDate(start)} — ${shortDate(end)}${kind === 'estimated' ? L(' · 估算',' · Estimated') : ''}`,rows:[]});
        groups.get(key).rows.push({row,value});
      }
      title = L('竞品销量','Competitor units sold');
    }
    const header = `<header class="fc-chart-heading"><div class="fc-chart-title"><span class="fc-chart-symbol">${icons.bars}</span><h3 id="${id}">${title}</h3></div></header>`;
    if (!groups.size) return `<section class="fc-chart-card fc-comparison" aria-labelledby="${id}">${header}${empty(L('暂无可对比数据','No comparable data'), 'bars')}</section>`;
    return `<section class="fc-chart-card fc-comparison" aria-labelledby="${id}">${header}${[...groups.values()].map(group => {
      const max = Math.max(1, ...group.rows.map(item => item.value || 0));
      return `<div class="fc-comparison-group"><div class="fc-comparison-unit">${escape(group.label)}</div>${group.rows.map(({row,value}) => `<div class="fc-comparison-row"><div class="fc-comparison-label"><strong>${escape(row.name || row.competitor || L('未命名竞品','Unnamed competitor'))}</strong>${row.platform ? `<span>${escape(row.platform)}</span>` : ''}</div><div class="fc-comparison-track" aria-hidden="true"><i style="width:${(value === null ? 0 : value/max*100).toFixed(3)}%"></i></div><strong class="fc-comparison-value">${format(value)}</strong></div>`).join('')}</div>`;
    }).join('')}</section>`;
  }

  window.FlowMonitorCharts = Object.freeze({comparison, colorName, sizeName, activityTypes});
})();
