/* Public retail product ranking. Inputs are already scoped product aggregates. */
(function () {
  'use strict';

  let sequence = 0;
  const escape = value => String(value == null ? '' : value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  const numeric = value => ['number', 'string'].includes(typeof value) && String(value).trim() !== '' && Number.isFinite(Number(value)) ? Number(value) : null;
  const format = (value, money = false) => value === null ? '—' : new Intl.NumberFormat('zh-CN', {minimumFractionDigits: money ? 2 : 0, maximumFractionDigits: 2}).format(value);
  const currencyOf = value => /^[A-Za-z]{3}$/.test(String(value || '').trim()) ? String(value).trim().toUpperCase() : '';
  const style = `<style>
    .fc-public-products .fc-public-heading{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:22px}
    .fc-public-products .fc-public-heading h3{margin:0;font-size:16px;font-weight:650;color:#1c2219}
    .fc-public-products .fc-public-product-group+.fc-public-product-group{padding-top:24px;margin-top:24px;border-top:1px solid #e8ece2}
    .fc-public-products .fc-public-unit{margin:0 0 16px;color:#6f7869;font-size:14px;font-weight:500}
    .fc-public-products .fc-public-product-list{margin:0;padding:0;list-style:none;display:grid;gap:16px}
    .fc-public-products .fc-public-product-row{display:grid;grid-template-columns:24px minmax(140px,230px) minmax(50px,1fr) minmax(58px,auto);gap:14px;align-items:center;min-width:0}
    .fc-public-products .fc-public-product-rank{font-size:14px;font-weight:500;color:#a0aa93;font-variant-numeric:tabular-nums;text-align:center}
    .fc-public-products .fc-public-product-name{min-width:0;display:flex;flex-direction:column;gap:2px}
    .fc-public-products .fc-public-product-name strong{font-size:14px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#39432f;line-height:1.6}
    .fc-public-products .fc-public-product-name small{font-size:14px;line-height:1.3;color:#929b87;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .fc-public-products .fc-public-product-track{position:relative;height:12px;min-width:0;background:#f2f5ec;border-radius:7px}
    .fc-public-products .fc-public-product-track:before{position:absolute;content:'';left:var(--fc-zero,0%);height:18px;top:-3px;width:1px;background:#ccd5c1}
    .fc-public-products .fc-public-product-bar{position:absolute;display:block;height:100%;border-radius:7px;background:#c4e88b}
    .fc-public-products .fc-public-product-bar.fc-negative{background:#d9a8a2}
    .fc-public-products .fc-public-product-value{font-size:15px;line-height:1.4;font-weight:600;font-variant-numeric:tabular-nums;text-align:right;color:#3c482d;white-space:nowrap}
    .fc-public-products .fc-public-product-row:focus-visible{outline:2px solid #8ca54b;outline-offset:6px;border-radius:4px}
    .fc-public-products .fc-public-no-data{min-height:220px;display:flex;align-items:center;justify-content:center;color:#89947e;font-size:14px;background:radial-gradient(ellipse at center,#fafcf5,transparent 70%)}
    @media(max-width:700px){.fc-public-products .fc-public-product-row{grid-template-columns:22px minmax(100px,180px) minmax(35px,1fr) minmax(48px,auto);gap:9px}.fc-public-products .fc-public-product-list{gap:18px}}
    @media(max-width:440px){.fc-public-products .fc-public-product-row{grid-template-columns:22px minmax(0,1fr) auto;row-gap:8px}.fc-public-products .fc-public-product-track{grid-column:2;grid-row:auto;height:8px}.fc-public-products .fc-public-product-value{grid-column:3;grid-row:1 / span 2;align-self:center}.fc-public-products .fc-public-product-row{position:relative}.fc-public-products .fc-public-product-name small{display:none}}
  </style>`;

  function render(products, options = {}) {
    options = options || {};
    const metric = options.metric === 'revenue' ? 'revenue' : 'units';
    const money = metric === 'revenue';
    const titleId = `fc-public-products-title-${++sequence}`;
    const normalized = (Array.isArray(products) ? products : []).filter(row => row && typeof row === 'object').map((row, index) => ({
      id:String(row.id == null ? '' : row.id), name:String(row.name || row.id || '未命名商品'), originalName: row.originalName || '', units:numeric(row.units), revenue:numeric(row.revenue), orders:numeric(row.orders), currency:currencyOf(row.currency), index
    }));
    // Identical repeated aggregate rows are a transport duplicate, not extra sales.
    const seen = new Set();
    const rows = normalized.filter(row => {
      const key = JSON.stringify([row.id,row.name,row.units,row.revenue,row.orders,row.currency]);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    const eligible = rows.filter(row => row[metric] !== null && (!money || row.currency));
    const groups = new Map();
    if (money) {
      // Currency groups have separate maxima and ranks; no conversion, addition or cross-currency ranking.
      for (const row of eligible) {
        if (!groups.has(row.currency)) groups.set(row.currency, []);
        groups.get(row.currency).push(row);
      }
    } else if (eligible.length) groups.set('', eligible);
    const header = `<header class="fc-public-heading"><h3 id="${titleId}">公开商品排行</h3><div class="fc-chart-segment" role="group" aria-label="商品排行指标"><button type="button" data-fc-public-metric="units" aria-pressed="${!money}">销量</button><button type="button" data-fc-public-metric="revenue" aria-pressed="${money}">销售额</button></div></header>`;
    const empty = `<div class="fc-public-no-data" role="status">${money && rows.some(row => row.revenue !== null) ? '缺少可比较的币种数据' : '暂无商品数据'}</div>`;
    if (!groups.size) return `${style}<section class="fc-chart-card fc-public-products" aria-labelledby="${titleId}">${header}${empty}</section>`;
    const content = [...groups.entries()].sort(([a],[b]) => a.localeCompare(b)).map(([currency, group]) => {
      const ranking = [...group].sort((a,b) => b[metric] - a[metric] || a.id.localeCompare(b.id) || a.index - b.index).slice(0,10);
      const minimum = Math.min(0, ...ranking.map(row => row[metric]));
      const maximum = Math.max(0, ...ranking.map(row => row[metric]));
      const span = maximum - minimum || 1;
      const zero = (0 - minimum) / span * 100;
      const caption = money ? `${currency==='GBP' ? '英镑（GBP）' : currency} · 销售额` : '销量 · 件';
      const itemMarkup = ranking.map((row, index) => {
        const amount = row[metric];
        const left = amount < 0 ? (amount - minimum) / span * 100 : zero;
        const width = Math.abs(amount) / span * 100;
        const revenueLabel = row.revenue !== null && row.currency ? `${format(row.revenue,true)} ${row.currency}` : '—';
        const detail = `${row.name}${row.originalName ? ' · 英文原名 '+row.originalName : ''}${row.id ? ' · 商品 '+row.id : ''}；销量 ${format(row.units)} 件；销售额 ${revenueLabel}；订单 ${format(row.orders)}`;
        return `<li class="fc-public-product-row" tabindex="0" aria-label="第 ${index+1} 名，${escape(detail)}" title="${escape(detail)}"${row.id ? ` data-public-product-id="${escape(row.id)}"` : ''}><span class="fc-public-product-rank" aria-hidden="true">${index+1}</span><div class="fc-public-product-name"><strong>${escape(row.name)}</strong>${row.id ? `<small>${escape(row.id)}</small>` : ''}</div><div class="fc-public-product-track" style="--fc-zero:${zero.toFixed(4)}%" aria-hidden="true"><i class="fc-public-product-bar${amount<0?' fc-negative':''}" style="left:${left.toFixed(4)}%;width:${width.toFixed(4)}%"></i></div><strong class="fc-public-product-value">${format(amount,money)}</strong></li>`;
      }).join('');
      return `<section class="fc-public-product-group" aria-label="${escape(caption)}前十商品"><p class="fc-public-unit">${escape(caption)}</p><ol class="fc-public-product-list">${itemMarkup}</ol></section>`;
    }).join('');
    return `${style}<section class="fc-chart-card fc-public-products" aria-labelledby="${titleId}">${header}${content}</section>`;
  }

  window.FlowPublicProductChart = Object.freeze({render});
})();
