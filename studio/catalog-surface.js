/* Visual surface for the native catalogue. Business writes stay in the retained engines. */
(() => {
  'use strict';
  const I = () => window.Integration;
  const O = () => window.Operations;
  const M = window.FCCatalogModel;
  const E = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[char]));
  const locale = () => window.UII18n?.locale || 'zh-Hans';
  const L = (cn, en) => locale() === 'en' ? en : locale() === 'zh-Hant' ? window.UII18n.toT(cn) : cn;
  const N = value => new Intl.NumberFormat(locale()).format(value);
  const name = product => window.UII18n?.productName(product.id, product.name) || product.name;
  const storeName = value => window.UII18n?.storeName(value) || value;
  const money = (price, currency) => M.money(price, currency, locale());
  const paths = {
    box:'M12 3 3 7.5v9L12 21l9-4.5v-9L12 3ZM3 7.5l9 4.5 9-4.5M12 12v9M7.5 5.25l9 4.5',
    search:'m20 20-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Z',
    zoom:'m20 20-5-5M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0ZM7 10h6m-3-3v6',
    plus:'M12 5v14M5 12h14', check:'m5 12 4 4L19 6', close:'m6 6 12 12M6 18 18 6',
    upload:'M12 15V3m-4 4 4-4 4 4M4 14v6h16v-6', download:'M12 3v12m-4-4 4 4 4-4M4 15v6h16v-6',
    edit:'m15 5 4 4M4 20l4-1L20 7a2.8 2.8 0 0 0-4-4L4 15v5Z',
    list:'M4 6h.1M4 12h.1M4 18h.1M9 6h11M9 12h11M9 18h11',
    right:'m9 6 6 6-6 6', left:'m15 6-6 6 6 6',
    panel:'M4 4h16v16H4zM14 4v16',
    tag:'M3 4h9l9 9-8 8-10-10zM8 8h.1',
    barcode:'M3 5v14M7 5v14M10 5v14M16 5v14M20 5v14',
    grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
    image:'M3 3h18v18H3zM3 16l5-5 5 5 3-3 5 5M14 7h.01',
    price:'M12 3v18m5-15H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H6',
    platform:'M3 10h18M5 4h14l2 6v3H3v-3l2-6ZM5 13v7h14v-7M9 20v-5h6v5',
    chart:'M4 3v17h17M8 15V9m5 6V5m5 10v-4',
    launch:'M14 4h6v6M20 4 10 14M10 4H4v16h16v-6',
    reset:'M3 11a9 9 0 1 1 2 7M3 4v7h7',
    back:'m10 5-7 7 7 7M3 12h18',
    alert:'m12 3 10 18H2L12 3Zm0 6v5m0 3h.01'
  };
  const icon = key => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[key] || paths.box}"/></svg>`;
  const action = (key, label, glyph, extra = '', primary = false) => `<button type="button" class="fcc-btn${primary ? ' fcc-primary' : ''}" data-fc-catalog-action="${key}" ${extra}>${glyph ? icon(glyph) : ''}${label}</button>`;
  const state = { search:'', store:'all', category:'all', sort:'original', incomplete:false };
  let visiblePane = 'library', presentation = 'list', samplesOpen = true;
  let root, host, surface, installed = false, installing = false, scheduled = false, fullRenderPending = false, items = [], shown = [], listingOpen = false, editing = false;
  const cssURL = new URL('catalog-surface.css', document.currentScript?.src || new URL('studio/catalog-surface.js', location.href)).href;

  function stylesheet(target) {
    return new Promise((resolve, reject) => {
      const link = document.createElement('link');
      link.rel = 'stylesheet'; link.href = cssURL; link.dataset.fcCatalogStyle = '';
      link.onload = resolve; link.onerror = () => { link.remove(); reject(Error('catalog stylesheet unavailable')); };
      target.append(link);
    });
  }

  function readItems() {
    return M.products(FCStoreListings.allListings(), I().bridge.b.products(), O().data())
      .map(item => ({...item, platforms:item.listingPlatforms.map(FCStoreListings.platformName)}));
  }

  function photo(product, detail = false) {
    return product.image ? `<img src="${E(product.image)}" alt="${detail ? E(name(product)) : ''}" loading="lazy" decoding="async">` : `<span class="fcc-photo-placeholder">${icon('image')}</span>`;
  }

  function summaryHTML() {
    const data = M.summary(items);
    const counts = [[L('已上架商品','Listed products'),data.products],['SKU',data.skus],[L('待补资料','Missing details'),data.incomplete]];
    return counts.map(([label,count]) => `<span><strong>${N(count)}</strong> ${label}</span>`).join('');
  }

  function categoryLabel(category) {
    return locale() === 'en' ? UII18n.toEnglish(category) : locale() === 'zh-Hant' ? UII18n.toT(category) : category;
  }

  function categoriesHTML() {
    const scoped = M.filter(items, { ...state, category:'all' });
    const categories = [...new Set(items.map(p => p.category).filter(Boolean))];
    return [['all', L('全部', 'All')], ...categories.map(c => [c, categoryLabel(c)])].map(([key, label]) => `<button type="button" data-fc-catalog-category="${E(key)}" aria-pressed="${state.category === key}">${E(label)}<small>${N(key === 'all' ? scoped.length : scoped.filter(p => p.category === key).length)}</small></button>`).join('');
  }

  function priceHTML(product, value = money(product.price,product.currency)) {
    if (value === '—') return `<small>${L('未提供','Not provided')}</small>`;
    return `${value} <small>${E(product.currency || L('币种未填写','Currency missing'))}</small>`;
  }

  function productHTML(product, selectedId) {
    const selected = product.id === selectedId;
    const title = name(product);
    const price = money(product.price,product.currency);
    const category = categoryLabel(product.category || '') || L('未分类','Uncategorized');
    const metadata = [product.sku,product.original.brand].filter(Boolean).join(' · ');
    const description = [L('查看','View') + ' ' + title, metadata, category, product.platforms.join(', '), price,product.currency].filter(Boolean).join(' · ');
    return `<tr class="fcc-record" data-current="${selected}">
      <td class="fcc-identity">
        <button type="button" class="fcc-product" data-fc-catalog-product="${E(product.id)}" aria-pressed="${selected}" aria-label="${E(description)}">
          <span class="fcc-product-photo">${photo(product)}</span>
          <span class="fcc-product-info"><strong class="fcc-product-name">${E(title)}</strong><span class="fcc-brand">${E(product.original.brand || product.sku || '—')}</span></span>
        </button>
      </td>
      <td class="fcc-product-sku">${E(product.sku || '—')}</td>
      <td class="fcc-product-category">${E(category)}</td>
      <td class="fcc-platforms">${product.platforms.map(p => `<span>${E(p)}</span>`).join('')}</td>
      <td class="fcc-price">${priceHTML(product,price)}</td>
      <td class="fcc-indicator" aria-hidden="true">${icon(selected ? 'check' : 'right')}</td>
    </tr>`;
  }

  // This shelf is separate from the store's listings, totals, filters and current selection.
  function samplePreview() {
    if (!items.length || state.search || state.incomplete || state.category !== 'all' || state.sort !== 'original') return [];
    const catalog = I().catalog();
    if (!I().current()?.demo || catalog.some(p => !p.demo || window.FCListingMerchantView?.isMerchant(p))) return [];
    const listed = new Set(items.map(p => p.id));
    const records = new Map(catalog.map(p => [p.id, p]));
    return (window.FCproducts || []).flatMap(sample => {
      const record = records.get('flow:' + sample.id);
      if (!sample.demo || !sample.n || !record || listed.has(record.id)) return [];
      return [{ ...record, n:sample.n, brand:sample.brand, image:window.FCCardImage?.(sample.image) || sample.image }];
    }).slice(0,5);
  }

  function samplesHTML() {
    const samples = samplePreview();
    if (!samples.length) return '';
    return `<div class="fcc-sample-heading">
        <button type="button" data-fc-catalog-action="toggle-samples" aria-expanded="${samplesOpen}" aria-controls="fcc-sample-strip">
          ${icon('right')}${L('本店未上架样品', 'Unlisted samples')}</button>
        <span>${L('出海试销 · 演示样品库', 'Trial Commerce · Demo samples')}</span>
        ${action('sample-library',L('查看商品库','View library'),'launch')}
      </div>
      <div id="fcc-sample-strip" ${samplesOpen ? '' : 'hidden'}>${samples.map(sample => {
        const title = name(sample);
        const price = money(sample.price,sample.currency);
        const open = L('编辑上架资料', 'Listing details') + ' · ' + title;
        return `<button type="button" data-fc-catalog-action="open-sample" data-sample-n="${Number(sample.n)}" title="${E(open)}" aria-label="${E(open)}">
          <span class="fcc-product-photo">${photo(sample)}${icon('launch')}</span>
          <strong>${E(title)}</strong>
          <small>${E(sample.sku)}<span>${price === '—' ? E(sample.brand) : price + ' ' + E(sample.currency)}</span></small>
        </button>`;
      }).join('')}</div>`;
  }

  function displaySwitch() {
    return `<div class="fcc-layout-switch" role="group" aria-label="${L('目录布局','Library layout')}">${[['list',L('列表','List')],['grid',L('大图','Gallery')]].map(([view,label]) =>
      `<button class="fcc-icon-btn" type="button" data-fc-catalog-action="layout-${view}" aria-pressed="${presentation === view}" aria-label="${label}" title="${label}">${icon(view)}</button>`
    ).join('')}</div>`;
  }

  function variantPrice(variant, product) {
    return `${money(variant.price, product.currency)}${variant.price !== null && variant.price !== undefined && product.currency ? ' ' + E(product.currency) : ''}`;
  }

  function variantsHTML(product) {
    const variants = product.variants, matrix = M.matrix(product.specified);
    const exchange = action('variant-io',L('导入 / 导出','Import / export'),null,
      `aria-label="${L('导入 / 导出 SKU', 'Import / export SKUs')}"`);
    const heading = `<div class="fcc-section-heading"><h3>${L('规格与 SKU', 'Variants & SKUs')} <small>${N(product.skuCount)}</small></h3>${exchange}<button type="button" class="fcc-icon-btn" data-fc-catalog-action="add-variant" aria-label="${E(L('新增变体', 'Add variant'))}">${icon('plus')}</button></div>`;
    const rowsHTML = rows => `<div class="fcc-variant-list">${rows.map(v => `<div class="fcc-variant-row"><span class="fcc-swatch">${icon('grid')}</span><div class="fcc-variant-text"><strong>${E([v.color, v.size].filter(Boolean).join(' / ') || L('基础 SKU', 'Base SKU'))}</strong><small>${E(v.sku || '—')}${v.demo ? ' · ' + L('样品', 'Sample') : ''}${v.status === 'inactive' ? ' · ' + L('停用', 'Inactive') : ''}</small></div><span class="fcc-variant-price">${variantPrice(v, product)}</span>${v.id && !v.unspecified ? `<button type="button" class="fcc-icon-btn" data-fc-catalog-variant="${E(v.id)}" aria-label="${E(L('编辑', 'Edit') + ' ' + v.sku)}">${icon('edit')}</button>` : ''}</div>`).join('')}</div>`;
    let body;
    if (matrix) {
      body = `<div class="fcc-matrix-wrap"><table class="fcc-matrix"><caption>${L('颜色 × 尺码', 'Color × size')}</caption><thead><tr><th scope="col">${L('颜色', 'Color')}</th>${matrix.sizes.map(size => `<th scope="col">${E(size)}</th>`).join('')}</tr></thead><tbody>${matrix.colors.map((color, index) => `<tr><th scope="row">${E(color)}</th>${matrix.cells[index].map(cell => `<td>${cell.length ? cell.map(v => `<button type="button" data-fc-catalog-variant="${E(v.id)}" title="${E(v.sku)}"><span>${E(v.sku)}</span><small>${variantPrice(v, product)}${v.demo ? ' · ' + L('样品', 'Sample') : ''}${v.status === 'inactive' ? ' · ' + L('停用', 'Inactive') : ''}</small></button>`).join('') : '<span aria-label="' + E(L('暂无此规格', 'No variant')) + '">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
      body += rowsHTML(variants.filter(v => v.unspecified));
    } else {
      const rows = variants.length ? variants : [{ id:'', sku:product.sku, unspecified:true, price:product.price }];
      body = rowsHTML(rows);
    }
    return `<section class="fcc-variants">${heading}${body}</section>`;
  }

  function listingRows(product) {
    return ['amazon','tiktok'].map(code => {
      const listed = product.listingPlatforms.includes(code), platform = FCStoreListings.platformName(code);
      const status = listed ? L('已上架','Listed') : L('未上架','Not listed');
      const verb = listed ? L('下架','Delist') : L('去上架','List');
      return `<div class="fcc-listing-row"><strong>${platform}</strong><span data-listed="${listed}">${status}</span>
        ${action(listed ? 'delist' : 'list-on',verb, '',`data-platform="${code}" aria-label="${verb} · ${platform}"`)}</div>`;
    }).join('');
  }

  function detailHTML(product) {
    if (!product) return `<div class="fcc-empty">${icon('box')}<h3>${L('选择一件商品', 'Select a product')}</h3></div>`;
    const checks = [['image',L('图片', 'Image')], ['sku','SKU'], ['price',L('价格', 'Price')], ['platforms',L('平台', 'Platform')]];
    const risks = O().risksFor?.(O().data(), [product.id]) || [];
    const media = product.image
      ? `<button type="button" class="fcc-detail-photo" data-fc-catalog-action="zoom" aria-label="${E(L('查看大图','Enlarge image') + ' · ' + name(product))}">${photo(product,true)}${icon('zoom')}</button>`
      : `<div class="fcc-detail-photo">${photo(product,true)}</div>`;
    const index = shown.findIndex(p => p.id === product.id);
    const paging = index < 0 ? L('筛选范围外', 'Outside current filter') : `
      <span>${N(index+1)} / ${N(shown.length)}</span>
      <button type="button" class="fcc-icon-btn" aria-label="${L('上一件商品','Previous product')}" data-fc-catalog-action="previous" ${index === 0 ? 'disabled' : ''}>${icon('left')}</button>
      <button type="button" class="fcc-icon-btn" aria-label="${L('下一件商品','Next product')}" data-fc-catalog-action="next" ${index === shown.length-1 ? 'disabled' : ''}>${icon('right')}</button>`;
    return `<div class="fcc-inspector-bar">${icon('panel')}<strong>${L('商品详情','Product details')}</strong>${paging}</div>
      <div class="fcc-detail-head">
        ${media}
        <div class="fcc-detail-heading">
          <div><small>${E(product.original.brand || storeName(product.store) || '')}</small><h2>${E(name(product))}</h2></div>
          <div class="fcc-detail-price">${priceHTML(product)}</div>
        </div>
        <div class="fcc-detail-meta"><span>SKU <strong>${E(product.sku || '—')}</strong></span><span>${icon('platform')}${E(storeName(product.store) || '—')}</span></div>
      </div>
      <div class="fcc-detail-actions">${action('listing', L('编辑上架资料', 'Listing details'), 'edit', '', true)}${action('promote', L('商品投流', 'Promote'), 'launch')}${action('monitor', L('查看监控', 'Monitor'), 'chart')}</div>
      <section class="fcc-channels"><h3>${L('销售渠道','Sales channels')}</h3>${listingRows(product)}</section>
      <section class="fcc-readiness"><div class="fcc-readiness-heading"><strong>${L('基础资料', 'Core details')}</strong><span>${product.complete} / 4</span></div>
        <div class="fcc-checks">${checks.map(([key, label]) => {
          const complete = product.checks[key];
          const description = E(label + ' · ' + (complete ? L('已填写', 'Provided') : L('待补充', 'Missing')));
          return `<span class="fcc-check" data-complete="${complete}" title="${description}" role="img" aria-label="${description}">${icon(complete ? 'check' : 'alert')}<span>${label}</span></span>`;
        }).join('')}</div>
      </section>
      ${risks.length ? `<div class="fcc-risk">${action('risks', L('商品预警', 'Product alerts') + ' · ' + N(risks.length), 'alert')}</div>` : ''}${variantsHTML(product)}`;
  }

  function skeleton() {
    return `<section class="fc-catalog" data-no-i18n data-pane="${visiblePane}">
      <header class="fcc-header"><div class="fcc-title">
        <h1>${L('商品中心', 'Product library')}</h1><span class="fcc-source">${L('演示上架','Demo listings')}</span>
        <div class="fcc-summary" data-fcc-summary></div></div><div class="fcc-actions">${action('list-product', L('去上架', 'List a product'), 'launch')}${action('import', L('导入商品', 'Import products'), 'upload')}${action('add', L('新增商品', 'Add product'), 'plus', '', true)}</div></header>
      <div class="fcc-view-switch" role="group" aria-label="${E(L('商品视图', 'Product view'))}">
        ${action('show-library', L('商品目录', 'Product library'), 'grid', 'aria-pressed="true"')}
        ${action('show-detail', L('商品详情', 'Product details'), 'box', 'aria-pressed="false"')}
      </div>
      <div class="fcc-layout"><section class="fcc-library" aria-label="${L('商品目录', 'Product library')}">
      <div class="fcc-library-heading"><div class="fcc-categories" role="group" aria-label="${E(L('商品类目', 'Product categories'))}" data-fcc-categories></div>
        <span data-fcc-count role="status" aria-live="polite"></span>${displaySwitch()}</div>
      <div class="fcc-toolbar"><label class="fcc-search">${icon('search')}<input id="fcc-search" data-fc-catalog-search type="search" value="${E(state.search)}" placeholder="${E(L('搜索商品、SKU、品牌', 'Search product, SKU or brand'))}" aria-label="${E(L('搜索商品、SKU、品牌', 'Search product, SKU or brand'))}"></label>
      <div class="fcc-select"><select id="fcc-sort" data-fc-catalog-filter="sort" aria-label="${E(L('排序', 'Sort'))}">${[['original',L('默认排序', 'Default order')], ['name',L('商品名称', 'Product name')], ['price-asc',L('价格由低到高', 'Price: low to high')], ['price-desc',L('价格由高到低', 'Price: high to low')]].map(([value, label]) => `<option value="${value}" ${state.sort === value ? 'selected' : ''}>${label}</option>`).join('')}</select></div>
      <button type="button" class="fcc-filter-reset" data-fc-catalog-action="incomplete" aria-pressed="${state.incomplete}">${icon('alert')}${L('待补资料', 'Missing details')}</button><button type="button" class="fcc-filter-reset" data-fc-catalog-action="reset" title="${E(L('清除筛选', 'Clear filters'))}">${icon('reset')}<span>${L('重置', 'Reset')}</span></button></div>
      <table class="fcc-records" aria-label="${L('已上架商品','Listed products')}">
        <thead class="fcc-column-labels"><tr>
          <th scope="col"><span>${icon('box')}${L('商品','Product')}</span></th>
          <th scope="col" class="fcc-product-sku"><span>${icon('barcode')}SKU</span></th>
          <th scope="col" class="fcc-product-category"><span>${icon('tag')}${L('类目','Category')}</span></th>
          <th scope="col" class="fcc-platforms"><span>${icon('platform')}${L('销售渠道','Channels')}</span></th>
          <th scope="col" class="fcc-price"><span>${icon('price')}${L('售价','Price')}</span></th>
          <th scope="col" class="fcc-indicator" aria-label="${L('已选','Selected')}"></th>
        </tr></thead>
        <tbody class="fcc-grid" data-fcc-grid></tbody>
      </table>
      <section class="fcc-samples" data-fcc-samples></section>
      </section>
      <aside class="fcc-detail" data-fcc-detail aria-label="${E(L('当前商品详情', 'Selected product details'))}"></aside></div></section>`;
  }

  function render(full = false) {
    if (!installed || I().route !== 'catalog') return;
    const main = root.querySelector('#main-content');
    if (!main) return;
    items = readItems();
    const existing = main.querySelector('.fc-catalog');
    if (full || !existing) { main.innerHTML = skeleton(); surface = main.querySelector('.fc-catalog'); }
    else surface = existing;
    surface.hidden = listingOpen;
    const selectedId = I().current()?.id;
    updatePane(selectedId);
    shown = M.filter(items, { ...state, locale:locale() });
    surface.querySelector('[data-fcc-summary]').innerHTML = summaryHTML();
    surface.classList.toggle('fcc-no-listings', !items.length);
    surface.querySelector('[data-fcc-categories]').innerHTML = categoriesHTML();
    surface.querySelector('[data-fcc-count]').textContent = shown.length === items.length ? '' : `${N(shown.length)} / ${N(items.length)}`;
    const records = shown.map(item => productHTML(item,selectedId)).join('');
    const empty = records ? '' : !items.length
      ? `<div class="fcc-empty">${icon('box')}<h3>${L('当前店铺暂无上架商品', 'No listings in this store')}</h3>${action('list-product', L('选择商品上架', 'Choose a product to list'), 'launch')}</div>`
      : `<div class="fcc-empty">${icon('search')}<h3>${L('没有匹配的商品', 'No matching products')}</h3>${action('reset', L('清除筛选', 'Clear filters'), 'reset')}</div>`;
    surface.querySelector('[data-fcc-grid]').innerHTML = records || `<tr><td colspan="6">${empty}</td></tr>`;
    surface.querySelector('[data-fcc-samples]').innerHTML = samplesHTML();
    surface.querySelector('[data-fcc-detail]').innerHTML = detailHTML(items.find(p => p.id === selectedId));
    surface.querySelector('[data-fc-catalog-action="incomplete"]').setAttribute('aria-pressed', String(state.incomplete));
    surface.querySelector('#fcc-sort').value = state.sort;
  }

  function schedule(full = false) {
    fullRenderPending ||= full;
    if (scheduled) return;
    scheduled = true;
    setTimeout(() => { const complete = fullRenderPending; scheduled = false; fullRenderPending = false; render(complete); }, 0);
  }

  function updatePane(selectedId = I().current()?.id) {
    if (!surface) return;
    const hasSelection = items.some(item => item.id === selectedId);
    if (!hasSelection) visiblePane = 'library';
    surface.dataset.pane = visiblePane;
    surface.dataset.layout = presentation;
    for (const button of surface.querySelectorAll('.fcc-layout-switch button')) {
      button.setAttribute('aria-pressed',String(button.dataset.fcCatalogAction === 'layout-' + presentation));
    }
    const libraryButton = surface.querySelector('[data-fc-catalog-action="show-library"]');
    const detailButton = surface.querySelector('[data-fc-catalog-action="show-detail"]');
    libraryButton.setAttribute('aria-pressed', String(visiblePane === 'library'));
    detailButton.setAttribute('aria-pressed', String(visiblePane === 'detail'));
    detailButton.disabled = !hasSelection;
  }

  function focusSelection(id) {
    visiblePane = 'detail';
    updatePane();
    const switcher = surface.querySelector('.fcc-view-switch');
    if (switcher.getClientRects?.().length) {
      surface.querySelector('[data-fc-catalog-action="show-detail"]').focus();
    } else {
      root.querySelector(`[data-fc-catalog-product="${CSS.escape(id)}"]`)?.focus({ preventScroll:true });
    }
  }

  // Animate the stable container only for deliberate changes, never on data refresh.
  function reveal(selector) {
    const target = surface?.querySelector(selector);
    if (!target?.animate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    target.animate([{opacity:.56, transform:'translateY(5px)'}, {opacity:1, transform:'translateY(0)'}],
      {duration:190, easing:'cubic-bezier(.2,.75,.25,1)'});
  }

  async function choose(id, paging) {
    if (id !== I().current()?.id) {
      await window.FlowListing?.flush();
      if (I().route !== 'catalog' || !I().select(id)) return false;
      I().refreshStudioContext();
      render();
      surface.querySelector('.fcc-detail').scrollTop = 0;
      reveal('.fcc-detail-head');
    }
    if (paging) {
      const control = surface.querySelector(`[data-fc-catalog-action="${paging}"]:enabled`) || surface.querySelector('.fcc-inspector-bar button:enabled');
      control?.focus({preventScroll:true});
    } else focusSelection(id);
    return true;
  }

  function closeDialog(dialog) { if (dialog?.open) dialog.close(); }
  function dialog(title, content, opener) {
    const element = document.createElement('dialog'); element.className = 'fcc-dialog'; element.dataset.noI18n = ''; element.setAttribute('role', 'dialog');
    element.setAttribute('aria-labelledby', 'fcc-dialog-title');
    element.innerHTML = `<header class="fcc-dialog-head"><h2 id="fcc-dialog-title">${title}</h2><button type="button" class="fcc-icon-btn" data-fc-catalog-close aria-label="${E(L('关闭', 'Close'))}">${icon('close')}</button></header>${content}`;
    root.append(element); editing = true;
    element.addEventListener('click', event => { if (event.target.closest('[data-fc-catalog-close]')) closeDialog(element); });
    element.addEventListener('close', () => {
      editing = false;
      element.remove();
      render();
      const control = opener.hasAttribute('data-fc-catalog-variant') ? 'data-fc-catalog-variant' : 'data-fc-catalog-action';
      const target = root.querySelector(`[${control}="${CSS.escape(opener.getAttribute(control))}"]`);
      (target || root.querySelector('[data-fc-catalog-action="add-variant"]'))?.focus({preventScroll:true});
    }, { once:true });
    element.showModal(); return element;
  }

  function variantDialog(id, opener) {
    const product = items.find(p => p.id === I().current()?.id); if (!product) return;
    const old = id ? O().data().variants.find(v => v.id === id && v.productId === product.id) : null;
    if (id && !old) throw Error(L('这条规格已变更，请刷新后重试。', 'This variant changed. Please refresh.'));
    const field = (key, label, value = '', type = 'text', attrs = '') => `<label>${label}<input name="${key}" type="${type}" value="${E(value ?? '')}" ${attrs}></label>`;
    const advanced = `<label class="fcc-form-wide">${L('其他属性 · JSON', 'Other attributes · JSON')}<textarea name="attributes" rows="2">${E(JSON.stringify(old?.attributes || {}))}</textarea></label><label class="fcc-form-wide">${L('平台规格 ID · JSON', 'Platform variant IDs · JSON')}<textarea name="platformIds" rows="2">${E(JSON.stringify(old?.platformIds || {}))}</textarea></label>`;
    const element = dialog(old ? L('编辑规格', 'Edit variant') : L('新增规格', 'Add variant'), `<form class="fcc-form"><p class="fcc-form-product">${E(name(product))}</p><div class="fcc-form-grid">${field('sku','SKU',old?.sku || '', 'text', 'required maxlength="160"')}${field('price', L('价格', 'Price') + ' · ' + E(product.currency || '—'),old?.price ?? '', 'number','min="0" step="any"')}${field('color',L('颜色', 'Color'),old?.color || '', 'text','maxlength="100"')}${field('size',L('尺码', 'Size'),old?.size || '', 'text','maxlength="100"')}<label>${L('内部状态', 'Internal status')}<select name="status"><option value="active" ${old?.status !== 'inactive' ? 'selected' : ''}>${L('可用', 'Active')}</option><option value="inactive" ${old?.status === 'inactive' ? 'selected' : ''}>${L('停用', 'Inactive')}</option></select></label></div><div class="fcc-form-tabs" role="tablist" aria-label="${E(L('规格字段', 'Variant fields'))}"><button type="button" class="fcc-btn" data-fcc-extra aria-expanded="false">${L('属性与平台映射', 'Attributes & platform IDs')}</button></div><div class="fcc-form-grid" data-fcc-extra-fields hidden>${advanced}</div><p class="fcc-form-error" role="alert"></p><footer class="fcc-dialog-actions"><button type="button" class="fcc-btn" data-fc-catalog-close>${L('取消', 'Cancel')}</button><button type="submit" class="fcc-btn fcc-primary">${L('保存规格', 'Save variant')}</button></footer></form>`, opener);
    element.querySelector('.fcc-form-tabs').removeAttribute('role');
    if (old?.unspecified) for (const key of ['color','size']) { const input = element.querySelector(`[name="${key}"]`); input.readOnly = true; input.placeholder = L('新增规格时填写', 'Set on a new variant'); }
    element.querySelector('[data-fcc-extra]').addEventListener('click', event => { const fields = element.querySelector('[data-fcc-extra-fields]'); fields.hidden = !fields.hidden; event.currentTarget.setAttribute('aria-expanded', String(!fields.hidden)); });
    element.querySelector('form').addEventListener('submit', async event => {
      event.preventDefault(); const form = event.currentTarget, button = form.querySelector('[type="submit"]');
      if (button.disabled) return;
      button.disabled = true;
      const values = Object.fromEntries(new FormData(form));
      try {
        const attributes = JSON.parse(values.attributes || '{}'), platformIds = JSON.parse(values.platformIds || '{}');
        if (!attributes || Array.isArray(attributes) || typeof attributes !== 'object' || !platformIds || Array.isArray(platformIds) || typeof platformIds !== 'object') throw Error('invalidJSON');
        await O().tx(data => {
          const current = old && data.variants.find(v => v.id === old.id);
          if (old && JSON.stringify(current) !== JSON.stringify(old)) throw Error('variantChanged');
          return O().saveVariant(data, { ...current, id:old?.id || O().uuid(), productId:product.id,
            sku:values.sku.trim(), color:values.color.trim(), size:values.size.trim(), price:values.price === '' ? null : Number(values.price),
            status:values.status, attributes, platformIds,
            ...(old ? {} : { mode:product.demo ? 'demo' : 'live', demo:product.demo }),
            unspecified:!!old?.unspecified });
        });
        closeDialog(element); I().notify(L('规格已保存', 'Variant saved'));
      } catch (error) {
        const messages = { invalidJSON:L('请填写有效的 JSON 对象。', 'Enter valid JSON objects.'), variantChanged:L('这条规格已在其他页面更新，请关闭后重新打开。', 'This variant changed elsewhere. Close and reopen it.'), duplicateSKU:L('同一店铺已有这个 SKU，请更换后保存。', 'This SKU already exists in this store.'), invalidNumber:L('请填写有效的非负价格。', 'Enter a valid nonnegative price.') };
        form.querySelector('.fcc-form-error').textContent = messages[error.message] || window.OperationsUI?.errorText(error.message) || error.message;
      } finally { button.disabled = false; }
    });
  }

  function downloadVariants(rows, template = false) {
    const fields = O().exports.variants;
    I().bridge.b.download(template ? 'FlowCommerce-SKU-template.csv' : 'FlowCommerce-SKU.csv', I().bridge.b.csv([fields, ...rows.map(row => fields.map(key => typeof row[key] === 'object' ? JSON.stringify(row[key]) : row[key] ?? ''))]), 'text/csv;charset=utf-8');
  }

  function ioDialog(opener) {
    const element = dialog(L('SKU 导入与导出', 'SKU import & export'), `<div class="fcc-form"><div class="fcc-io-actions">${action('sku-template', L('下载模板', 'Download template'), 'download')}${action('sku-export', L('导出全部 SKU', 'Export all SKUs'), 'download')}${action('sku-import', L('选择 CSV 导入', 'Import CSV'), 'upload', '', true)}<input data-fcc-import type="file" accept=".csv,text/csv" hidden></div><p class="fcc-form-error" role="status" aria-live="polite"></p></div>`, opener);
    element.addEventListener('click', event => { const key = event.target.closest('[data-fc-catalog-action]')?.dataset.fcCatalogAction; if (key === 'sku-import') element.querySelector('[data-fcc-import]').click(); if (key === 'sku-template') downloadVariants([], true); if (key === 'sku-export') downloadVariants(O().data().variants); });
    element.querySelector('[data-fcc-import]').addEventListener('change', async event => {
      const input = event.target, file = input.files[0]; if (!file) return;
      const feedback = element.querySelector('.fcc-form-error'); input.disabled = true;
      try {
        if (file.size > 2 * 1024 * 1024) throw Error(L('CSV 文件不能超过 2 MB。', 'CSV must be at most 2 MB.'));
        const lines = I().bridge.b.parseCSV(await file.text());
        if (lines.length < 2 || lines.length > 501) throw Error(L('每次导入 1–500 行。', 'Import 1–500 rows at a time.'));
        const headers = lines.shift();
        if (new Set(headers).size !== headers.length) throw Error(L('CSV 表头重复。', 'Duplicate CSV headers.'));
        const rows = lines.map(line => { if (line.length !== headers.length) throw Error(L('CSV 列数不一致。', 'CSV column count mismatch.')); return Object.fromEntries(headers.map((key, index) => [key, line[index]])); });
        await O().tx(data => O().importRows(data, 'variants', M.prepareVariantImport(rows, data.variants, I().catalog())));
        feedback.dataset.success = 'true'; feedback.textContent = L('SKU 已导入', 'SKUs imported') + ` · ${N(rows.length)}`; render();
      } catch (error) { feedback.dataset.success = 'false'; feedback.textContent = error.message === 'variantModeChanged' ? L('导入不能改变现有 SKU 的数据来源，请保留原 mode。', 'Keep the original mode for existing SKUs.') : window.OperationsUI?.errorText(error.message) || error.message; }
      finally { input.disabled = false; input.value = ''; }
    });
  }

  async function openListing(site) {
    const product = readItems().find(p => p.id === I().current()?.id); if (!product) return;
    const store = FCStoreListings.storeKey();
    await window.FlowListing?.flush();
    if (I().route !== 'catalog' || I().current()?.id !== product.id || FCStoreListings.storeKey() !== store) return;
    const preferred = FCStoreListings.editorPlatform();
    const platform = site || (product.listingPlatforms.includes(preferred) ? preferred : product.listingPlatforms[0]);
    if (!FCStoreListings.switchPlatform(platform,null)) return;
    if (product.original.n && window.FCHub?.ready) { window.FCHub.open(product.original.n, platform, 0); return; }
    if (!window.FlowListing?.open) throw Error(L('上架资料暂时无法打开，请刷新重试。', 'Listing details are unavailable. Please refresh.'));
    if (window.FlowListing.supportsProductRoute && window.FCHub?.ready) { I().show('fc-listing','flow'); return; }
    listingOpen = true; document.body.classList.add('fc-catalog-listing-open');
    try { await window.FlowListing.open('facts'); }
    catch (error) { listingOpen = false; document.body.classList.remove('fc-catalog-listing-open'); render(); throw error; }
    if (I().route !== 'catalog') return;
    let back = document.getElementById('fcc-listing-return');
    if (!back) { back = document.createElement('div'); back.id = 'fcc-listing-return'; back.className = 'fc-catalog fcc-listing-return'; back.dataset.noI18n = ''; document.getElementById('subnav')?.append(back); }
    back.hidden = false; back.innerHTML = action('listing-back', L('返回商品管理', 'Back to products'), 'back');
    back.querySelector('button').onclick = async () => { try { await window.FlowListing.flush(); listingOpen = false; document.body.classList.remove('fc-catalog-listing-open'); back.hidden = true; render(); surface?.scrollIntoView({ block:'start' }); surface?.querySelector('[data-fc-catalog-action="listing"]')?.focus({preventScroll:true}); } catch(error) { I().notify(error.message); } };
    render(); back.scrollIntoView({ block:'start' });
  }

  async function handleAction(key, button) {
    if (key === 'previous' || key === 'next') {
      const index = shown.findIndex(p => p.id === I().current()?.id);
      const target = shown[index + (key === 'next' ? 1 : -1)];
      if (index >= 0 && target) return choose(target.id,key);
      return;
    }
    if (key === 'toggle-samples') {
      samplesOpen = !samplesOpen;
      button.setAttribute('aria-expanded',String(samplesOpen));
      surface.querySelector('#fcc-sample-strip').hidden = !samplesOpen;
      if (samplesOpen) reveal('#fcc-sample-strip');
      return;
    }
    if (key === 'open-sample') {
      const store = FCStoreListings.storeKey();
      await window.FlowListing?.flush();
      if (I().route !== 'catalog' || store !== FCStoreListings.storeKey() || !button.isConnected) return;
      const sample = samplePreview().find(p => p.n === Number(button.dataset.sampleN));
      if (sample && window.FCHub?.ready) window.FCHub.open(sample.n,FCStoreListings.editorPlatform(),0);
      return;
    }
    if (key === 'layout-list' || key === 'layout-grid') {
      if (key === 'layout-' + presentation) return;
      presentation = key === 'layout-list' ? 'list' : 'grid';
      updatePane();
      reveal('.fcc-grid');
      return;
    }
    if (key === 'show-library' || key === 'show-detail') {
      visiblePane = key === 'show-library' ? 'library' : 'detail';
      updatePane();
      return;
    }
    if (key === 'add' || key === 'import') { I().bridge.b.modal(key === 'add' ? 'add-product' : 'import'); return; }
    if (key === 'reset') {
      Object.assign(state, { search:'', store:'all', category:'all', sort:'original', incomplete:false });
      render(true);
      surface?.querySelector('#fcc-search')?.focus({preventScroll:true});
      return;
    }
    if (key === 'incomplete') { state.incomplete = !state.incomplete; render(); return; }
    if (key === 'add-variant') return variantDialog(null, button);
    if (key === 'variant-io') return ioDialog(button);
    if (key === 'list-product' || key === 'sample-library') return window.FCHub.listingLibrary();
    if (key === 'listing' || key === 'list-on') return openListing(button.dataset.platform);
    if (key === 'delist') {
      const item = items.find(p => p.id === I().current()?.id);
      if (!item) return;
      const store = FCStoreListings.storeKey() + '.' + button.dataset.platform;
      const ok = window.confirm(L('从 ', 'Delist from ') + FCStoreListings.label() + ' · ' + FCStoreListings.platformName(button.dataset.platform) + L(' 下架「', ' — “') +
        name(item) + L('」？保留商品资料和仓库库存。','”? Product details and inventory will be kept.'));
      if (ok && FCStoreListings.setListed(item.id, false, store)) I().notify(L('已下架，监控清单已同步。','Delisted. Monitoring updated.'));
      return;
    }
    const product = I().current(); if (!product) return;
    if (key === 'zoom') {
      const row = items.find(item => item.id === product.id);
      if (row?.image) {
        const viewer = dialog(E(name(row)), `<div class="fcc-enlarged">${photo(row, true)}</div>`, button);
        viewer.classList.add('fcc-viewer');
      }
      return;
    }
    if (key === 'risks') { I().show('risks'); return; }
    if (key === 'promote' || key === 'monitor') {
      const store = FCStoreListings.storeKey();
      await window.FlowListing?.flush();
      if (I().route !== 'catalog' || I().current()?.id !== product.id || FCStoreListings.storeKey() !== store) return;
      const sites = FCStoreListings.onPlatforms(product.id);
      if (!sites.length || !FCStoreListings.switchPlatform(sites.length > 1 ? 'all' : sites[0],null)) return;
      if (key === 'promote') { I().bridge.b.draft().productIds = [product.flowId]; I().show('work', 'flow'); }
      else I().show('monitor', 'flow');
    }
  }

  function onRoute() {
    const active = I().route === 'catalog';
    document.body.classList.toggle('fc-catalog-route', active); host.toggleAttribute('data-fcc-active', active);
    listingOpen = false; visiblePane = 'library'; document.body.classList.remove('fc-catalog-listing-open');
    const back = document.getElementById('fcc-listing-return'); if (back) back.hidden = true;
    if (!active) root.querySelectorAll('.fcc-dialog').forEach(closeDialog);
    if (active) schedule();
  }

  async function attach() {
    if (installed || installing || !M || !I()?.roots?.['flow-host'] || !O()) return;
    installing = true; root = I().roots['flow-host']; host = document.getElementById('flow-host');
    try { await Promise.all([stylesheet(document.head), stylesheet(root)]); }
    catch (error) { console.warn('Catalogue kept its native layout:', error.message); installing = false; return; }
    installed = true;
    root.addEventListener('click', event => {
      const button = event.target.closest('[data-fc-catalog-action],[data-fc-catalog-product],[data-fc-catalog-category],[data-fc-catalog-variant]')
        || event.target.closest('.fcc-record')?.querySelector('[data-fc-catalog-product]');
      if (!button || button.closest('.fcc-dialog') || I().route !== 'catalog') return;
      const data = button.dataset;
      if (data.fcCatalogCategory) {
        state.category = data.fcCatalogCategory;
        render();
        surface.querySelector('.fcc-categories [aria-pressed=true]')?.focus({preventScroll:true});
        return;
      }
      if (data.fcCatalogProduct) { choose(data.fcCatalogProduct).catch(error => I().notify(error.message)); return; }
      if (data.fcCatalogVariant) { try { variantDialog(data.fcCatalogVariant, button); } catch(error) { I().notify(error.message); } return; }
      Promise.resolve(handleAction(data.fcCatalogAction, button)).catch(error => I().notify(error.message));
    });
    root.addEventListener('keydown', event => {
      const row = event.target.closest('[data-fc-catalog-product]');
      if (!row || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || I().route !== 'catalog') return;
      const keys = presentation === 'list' ? ['ArrowUp','ArrowDown'] : ['ArrowLeft','ArrowRight'];
      const direction = keys.indexOf(event.key);
      if (direction === -1) return;
      event.preventDefault();
      const index = shown.findIndex(p => p.id === row.dataset.fcCatalogProduct);
      const target = shown[index + (direction ? 1 : -1)];
      if (index >= 0 && target) choose(target.id).then(ok => {
        if (ok) root.activeElement?.scrollIntoView({block:'nearest'});
      }).catch(error => I().notify(error.message));
    });
    root.addEventListener('input', event => { if (event.target.hasAttribute('data-fc-catalog-search')) { state.search = event.target.value; render(); } });
    root.addEventListener('change', event => { const key = event.target.dataset.fcCatalogFilter; if (key) { state[key] = event.target.value; render(); } });
    new MutationObserver(() => schedule()).observe(root.querySelector('#app'), { childList:true });
    document.addEventListener('integration-route-change', onRoute);
    document.addEventListener('fc-store-listings-change', () => {
      Object.assign(state, { search:'', store:'all', category:'all', incomplete:false });
      schedule(true);
    });
    document.addEventListener('operations-updated', () => schedule());
    document.addEventListener('ui-language-change', () => schedule(true));
    document.addEventListener('integration-listing-update', () => schedule());
    onRoute();
  }

  document.addEventListener('flow-basic-ready', attach, { once:true });
  document.addEventListener('DOMContentLoaded', attach, { once:true });
  window.addEventListener('load', attach, { once:true });
  window.FCCatalog = Object.freeze({ openListing, refresh:() => schedule(), get ready() { return installed; }, get editing() { return editing; } });
  attach();
})();
