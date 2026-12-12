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
  const sumComplete = values => { if (!values.length || values.some(value => value === null)) return null; const total = values.reduce((sum, value) => sum + value, 0); return Number.isFinite(total) ? total : null; };
  const unique = values => [...new Set(values)];
  const dateValue = value => { const n = typeof value === 'string' && value.trim() ? Date.parse(value) : NaN; return Number.isFinite(n) ? n : null; };
  const shortDate = value => { const n = dateValue(value); return n === null ? '—' : new Date(n).toISOString().slice(5, 10).replace('-', '/'); };
  const safeURL = value => { try { const u = new URL(value); return ['https:', 'http:'].includes(u.protocol) ? u.href : ''; } catch { return ''; } };
  const colorNames = {black:'黑色',white:'白色',green:'绿色',purple:'紫色',grey:'灰色',gray:'灰色',blue:'蓝色',red:'红色',pink:'粉色',yellow:'黄色',brown:'棕色',beige:'米色',orange:'橙色',navy:'藏青色',none:'未标注'};
  const swatches = {black:'#31382e',white:'#ffffff',green:'#84a77a',purple:'#b0a0cb',grey:'#9da69b',gray:'#9da69b',blue:'#8baac5',red:'#cc7974',pink:'#dfb0c1',yellow:'#dccb72',brown:'#a88d73',beige:'#e2d7bf',orange:'#e5ad73',navy:'#536575'};
  const colorName = value => {
    const key = String(value).toLowerCase();
    if (!value || key === 'none') return L('未标注','Unspecified');
    if (!Object.hasOwn(colorNames,key)) return value;
    return L(colorNames[key],key[0].toUpperCase()+key.slice(1));
  };
  const sizeName = value => value || L('未标注','Unspecified');
  const colorValue = value => swatches[String(value).toLowerCase()] || '#b6c3a7';
  const icons = {
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M3.5 12h17M12 3.5v17"/></svg>',
    timeline: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 4v16M10 7h9M10 12h6M10 17h8"/><circle cx="5" cy="7" r="1.5" fill="currentColor" stroke="none"/><circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="5" cy="17" r="1.5" fill="currentColor" stroke="none"/></svg>',
    bars: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M5 19V9M12 19V4M19 19v-7M3 20.5h18"/></svg>'
  };

  function empty(title, kind) {
    return `<div class="fc-chart-empty" role="status"><span class="fc-empty-symbol">${icons[kind] || icons.grid}</span><p>${escape(title)}</p></div>`;
  }

  function stockValue(inventory) {
    if (!Array.isArray(inventory) || !inventory.length) return null;
    const warehouses = new Map();
    for (const row of inventory) {
      if (!row || typeof row !== 'object') continue;
      // Repeated snapshots from one warehouse never become separate quantities.
      const warehouse = String(row.warehouseId || row.warehouse || '__unspecified__');
      const time = dateValue(row.observedAt || row.syncedAt || row.updatedAt);
      const previous = warehouses.get(warehouse);
      if (!previous || (time !== null && (previous.time === null || time >= previous.time))) warehouses.set(warehouse, {row, time});
      else if (time === null && previous.time === null) warehouses.set(warehouse, {row, time});
    }
    // A newer incomplete snapshot remains unknown; it is never replaced with an older quantity.
    return sumComplete([...warehouses.values()].map(({row}) => nonnegative(row.available)));
  }

  function sizeOrder(a, b) {
    const names = ['XXS','XS','S','M','L','XL','XXL','2XL','XXXL','3XL','4XL','5XL'];
    const ai = names.indexOf(String(a).toUpperCase()), bi = names.indexOf(String(b).toUpperCase());
    if (ai >= 0 && bi >= 0) return ai - bi;
    if (ai >= 0) return -1;
    if (bi >= 0) return 1;
    return String(a).localeCompare(String(b), 'zh-CN', {numeric: true});
  }

  function groupedBars(rows, key, title, metric, isColor) {
    const grouped = unique(rows.map(row => row[key])).map(name => ({name, value:sumComplete(rows.filter(row => row[key] === name).map(row => row.value))}));
    if (!isColor) grouped.sort((a, b) => sizeOrder(a.name, b.name));
    const total = sumComplete(grouped.map(row => row.value));
    const maximum = Math.max(1, ...grouped.map(row => row.value || 0));
    return `<div class="fc-distribution"><h4>${escape(title)}</h4><div class="fc-distribution-rows">${grouped.map(row => {
      const share = row.value !== null && total !== null && total > 0 ? row.value / total * 100 : null;
      const width = row.value === null ? 0 : row.value / maximum * 100;
      const name = isColor ? colorName(row.name) : sizeName(row.name);
      return `<div class="fc-distribution-row"><span class="fc-distribution-name">${isColor ? `<i class="fc-color-swatch" style="background:${colorValue(row.name)}" aria-hidden="true"></i>` : ''}${escape(name)}</span><div class="fc-distribution-track" aria-hidden="true"><i style="width:${width.toFixed(3)}%"${row.value === null ? ' class="fc-unavailable-fill"' : ''}></i></div><span class="fc-distribution-value">${format(row.value)}${share !== null ? `<small>${share.toFixed(0)}%</small>` : ''}</span></div>`;
    }).join('')}</div></div>`;
  }

  function variants(report, options = {}) {
    const metric = options.metric === 'inventory' ? 'inventory' : 'units';
    const title = L('颜色与尺码','Colors and sizes');
    const id = `fc-variants-title-${++sequence}`;
    const all = Array.isArray(report && report.variants) ? report.variants.filter(row => row && row.variant) : [];
    const seen = new Set();
    const rows = all.filter((row, index) => {
      const key = row.variant.id || `${row.variant.sku || ''}|${row.variant.color || ''}|${row.variant.size || ''}|${index}`;
      if (seen.has(key)) return false;
      seen.add(key); return true;
    }).map(row => ({color:row.variant.color || '',size:row.variant.size || '',sku:row.variant.sku || '',value:metric === 'inventory' ? stockValue(row.inventory) : nonnegative(row.metrics && row.metrics.units)}));
    const header = `<header class="fc-chart-heading"><div class="fc-chart-title"><span class="fc-chart-symbol">${icons.grid}</span><h3 id="${id}">${title}</h3></div><div class="fc-chart-segment" role="group" aria-label="${L('变体指标','Variant metric')}"><button type="button" data-fc-variant-metric="units" aria-pressed="${metric === 'units'}">${L('销量','Units sold')}</button><button type="button" data-fc-variant-metric="inventory" aria-pressed="${metric === 'inventory'}">${L('库存','Stock')}</button></div></header>`;
    if (!rows.length) return `<section class="fc-chart-card fc-variants" aria-labelledby="${id}">${header}${empty(L('暂无变体数据','No variant data'), 'grid')}</section>`;
    const colors = unique(rows.map(row => row.color));
    const sizes = unique(rows.map(row => row.size)).sort(sizeOrder);
    const cells = colors.flatMap(color => sizes.map(size => ({color,size,rows:rows.filter(row => row.color === color && row.size === size)}))).map(cell => ({...cell,value:sumComplete(cell.rows.map(row => row.value))}));
    const max = Math.max(1, ...cells.map(cell => cell.value || 0));
    const label = metric === 'inventory' ? L('可售库存','Available stock') : L('销量','Units sold');
    const heatmap = `<div class="fc-heatmap-scroll" tabindex="0" role="region" aria-label="${L(label+'热力图',label+' heat map')}"><table class="fc-heatmap"><caption class="fc-sr-only">${L('每种颜色、尺码的'+label+'，横杠表示数据未知。',label+' by color and size. A dash indicates missing data.')}</caption><thead><tr><th scope="col">${L('颜色 / 尺码','Color / size')}</th>${sizes.map(size => `<th scope="col">${escape(sizeName(size))}</th>`).join('')}</tr></thead><tbody>${colors.map(color => `<tr><th scope="row"><i class="fc-color-swatch" style="background:${colorValue(color)}" aria-hidden="true"></i>${escape(colorName(color))}</th>${sizes.map(size => {
      const cell = cells.find(cell => cell.color === color && cell.size === size);
      const intensity = cell.value === null ? 0 : cell.value / max;
      const background = cell.value === 0 ? '#f5f6f2' : `rgb(${Math.round(241 - intensity * 45)},${Math.round(246 - intensity * 6)},${Math.round(227 - intensity * 162)})`;
      const tooltip = `${colorName(color)} · ${sizeName(size)} · ${label} ${format(cell.value)}${cell.rows.length ? ' · '+cell.rows.map(row => row.sku).filter(Boolean).join(' / ') : ''}`;
      return `<td><span class="fc-heat-cell${cell.value === null ? ' fc-missing' : ''}"${cell.value !== null ? ` style="background:${background}"` : ''} title="${escape(tooltip)}">${format(cell.value)}</span></td>`;
    }).join('')}</tr>`).join('')}</tbody></table></div><div class="fc-heat-legend"><span>${label}</span><span class="fc-heat-scale" aria-hidden="true"><i></i></span><span>${L('低 — 高','Low — High')}</span></div>`;
    const distributions = `<div class="fc-distribution-grid">${groupedBars(rows, 'color', metric === 'inventory' ? L('颜色库存','Stock by color') : L('颜色销量','Units sold by color'), metric, true)}${groupedBars(rows, 'size', metric === 'inventory' ? L('尺码库存','Stock by size') : L('尺码销量','Units sold by size'), metric, false)}</div>`;
    return `<section class="fc-chart-card fc-variants" aria-labelledby="${id}">${header}${heatmap}${distributions}</section>`;
  }

  const activityTypes = () => ({coupon:L('优惠券','Coupon'),limited:L('限时优惠','Limited-time offer'),discount:L('折扣','Discount'),bundle:L('组合优惠','Bundle offer'),shipping:L('免运','Free shipping'),creator:L('达人合作','Creator collaboration'),live:L('直播','Livestream'),live_event:L('直播','Livestream'),other:L('活动','Activity')});
  const activityStatuses = () => ({ongoing:L('进行中','Ongoing'),upcoming:L('即将开始','Upcoming'),ended:L('已结束','Ended')});

  function activities(records, options = {}) {
    const input = Array.isArray(records) ? records.filter(row => row && typeof row === 'object') : [];
    const startOverride = dateValue(options.start), endOverrideRaw = dateValue(options.end);
    // Date-only bounds include the whole final date. Exact timestamps stay exact.
    const endOverride = endOverrideRaw !== null && /^\d{4}-\d{2}-\d{2}$/.test(options.end || '') ? endOverrideRaw + 86400000 - 1 : endOverrideRaw;
    const rows = input.map(row => ({row,start:dateValue(row.start),end:dateValue(row.end)})).filter(item => !((startOverride !== null && item.end !== null && item.end < startOverride) || (endOverride !== null && item.start !== null && item.start > endOverride)));
    const id = `fc-activity-title-${++sequence}`;
    const header = `<header class="fc-chart-heading"><div class="fc-chart-title"><span class="fc-chart-symbol">${icons.timeline}</span><h3 id="${id}">${L('竞品活动','Competitor activity')}</h3>${rows.length ? `<span class="fc-chart-count">${rows.length}</span>` : ''}</div></header>`;
    if (!rows.length) return `<section class="fc-chart-card fc-activities" aria-labelledby="${id}">${header}${empty(L('暂无活动数据','No activity data'), 'timeline')}</section>`;
    const knownDates = rows.flatMap(item => [item.start, item.end].filter(value => value !== null));
    const min = startOverride !== null ? startOverride : knownDates.length ? Math.min(...knownDates) : null;
    const maxCandidate = endOverride !== null ? endOverride : knownDates.length ? Math.max(...knownDates) : null;
    const max = min !== null && maxCandidate !== null ? Math.max(min + 86400000, maxCandidate) : null;
    const percent = date => min === null || max === null || date === null ? null : Math.max(0, Math.min(100, (date - min) / (max - min) * 100));
    const axis = min === null || max === null ? '' : `<div class="fc-timeline-axis" aria-hidden="true"><span>${shortDate(new Date(min).toISOString())}</span><span>${shortDate(new Date(min + (max - min) / 2).toISOString())}</span><span>${shortDate(new Date(max).toISOString())}</span></div>`;
    return `<section class="fc-chart-card fc-activities" aria-labelledby="${id}">${header}<div class="fc-timeline-scroll" tabindex="0" role="region" aria-label="${L('竞品活动时间轴','Competitor activity timeline')}"><div class="fc-timeline">${axis}${rows.map(({row,start,end}) => {
      const name = row.competitor || row.name || L('未命名竞品','Unnamed competitor');
      const type = activityTypes()[row.type] || L('活动','Activity');
      const status = activityStatuses()[row.activityStatus] || '';
      const dates = start !== null && end !== null ? `${shortDate(row.start)} — ${shortDate(row.end)}` : start !== null ? L(`${shortDate(row.start)} 开始`,`Starts ${shortDate(row.start)}`) : end !== null ? L(`${shortDate(row.end)} 结束`,`Ends ${shortDate(row.end)}`) : L('时间待补充','Dates unavailable');
      const startPosition = percent(start), endPosition = percent(end);
      const interval = startPosition !== null && endPosition !== null && end >= start;
      const point = startPosition !== null ? startPosition : endPosition;
      const position = interval ? Math.min(startPosition, 99.5) : point === null ? null : Math.min(point, 99);
      const width = interval ? Math.max(0.5, endPosition - startPosition) : 0;
      const className = ['ongoing','upcoming','ended'].includes(row.activityStatus) ? row.activityStatus : 'unknown';
      const description = `${name} · ${type} · ${dates}${status ? ' · '+status : ''}`;
      const graphic = interval ? `<span class="fc-timeline-bar fc-activity-${className}" style="left:${position.toFixed(3)}%;width:${width.toFixed(3)}%" title="${escape(description)}">${width >= 20 ? escape(type) : ''}</span>` : position !== null ? `<span class="fc-timeline-point fc-activity-${className}" style="left:${position.toFixed(3)}%" title="${escape(description)}"></span>` : '<span class="fc-timeline-unknown">—</span>';
      const href = safeURL(row.activityUrl || row.productUrl);
      const evidence = row.id ? `<button type="button" class="fc-activity-name" data-mon="evidence" data-id="${escape(row.id)}" title="${escape(description)}">${escape(name)}</button>` : href ? `<a class="fc-activity-name" href="${escape(href)}" target="_blank" rel="noopener noreferrer">${escape(name)}</a>` : `<strong class="fc-activity-name">${escape(name)}</strong>`;
      return `<div class="fc-timeline-row"><div class="fc-timeline-label">${evidence}<span>${escape(row.platform || type)}${row.platform ? ' · '+escape(type) : ''}</span></div><div class="fc-timeline-track" role="img" aria-label="${escape(description)}">${graphic}<span class="fc-timeline-date">${escape(dates)}${status ? `<i>${escape(status)}</i>` : ''}</span></div></div>`;
    }).join('')}</div></div></section>`;
  }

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

  window.FlowMonitorCharts = Object.freeze({variants, activities, comparison});
})();
