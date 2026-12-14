/* Use the same product identity and native catalogue as the product center. */
(() => {
  'use strict';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
  })[c]);
  const label = (cn,en) => {
    const lang = window.UII18n?.locale;
    return lang === 'en' ? en : lang === 'zh-Hant' ? window.UII18n.toT(cn) : cn;
  };

  function records() {
    const app = window.Integration;
    const samples = window.FCproducts;
    const originals = new Map(app.bridge.b.products().map(item => [item.id,item]));
    const own = app.catalog().filter(p => window.FCListingMerchantView.isMerchant(p)).map(p => {
      const original = originals.get(p.flowId);
      return {...p, image:original ? original.image : p.image, brand:original?.brand, kind:p.demo?'sample':'merchant', ownerId:p.id};
    });
    return [...own,...samples.map(p => ({...p,kind:'sample'}))];
  }

  const title = product => window.UII18n?.productName(product.ownerId || 'flow:'+product.id, product.name) || product.name;
  const categoryName = name => window.UII18n?.translate(name) || name;

  function filtered(items, kind, category, query) {
    return items.filter(p => (!kind || p.kind === kind) && (!category || p.category === category) && (window.FCSearch.match(p,query) || window.FCSearch.match({...p,name:title(p),category:categoryName(p.category)},query)));
  }

  function controls(items, kind, category, query, platformHTML) {
    const scope = items.filter(p => !kind || p.kind===kind);
    const sourceLabels = [['',label('全部商品','All products')],['merchant',label('自有商品','My products')],['sample',label('样品','Samples')]];
    const categories = [...new Set(scope.map(p => p.category).filter(Boolean))];
    return `<header class="lp-header"><h1>${label('选择上架商品','Select a product')}</h1>${platformHTML}</header>
      <div class="lp-tools"><div class="lp-sources" role="group" aria-label="${label('商品来源','Product source')}">${sourceLabels.map(([id,name]) => `<button type="button" data-listing-kind="${id}" aria-pressed="${id===kind}">${name}<small>${id?items.filter(p=>p.kind===id).length:items.length}</small></button>`).join('')}</div>
      <label class="lp-search">${window.ProductUI.icon('research')}<input id="fc-search" type="search" aria-label="${label('搜索商品','Search products')}" placeholder="${label('商品、品牌或 SKU','Product, brand or SKU')}" value="${escape(query)}"></label>
      <select class="lp-category" id="lp-category" aria-label="${label('商品类目','Category')}"><option value="">${label('全部类目','All categories')}</option>${categories.map(c=>`<option value="${escape(c)}" ${c===category?'selected':''}>${escape(categoryName(c))}</option>`).join('')}</select></div>
      <div class="lp-grid" id="fc-grid"></div>`;
  }

  function cards(items,current) {
    if (!items.length) return `<div class="lp-empty">${window.ProductUI.icon('research')}<h2>${label('没有符合条件的商品','No matching products')}</h2><button type="button" data-clear>${label('清除筛选','Clear filters')}</button></div>`;
    return items.map(p => {
      const name = title(p);
      const active = current?.id === (p.ownerId || 'flow:'+p.id);
      return `<button type="button" class="lp-card" ${p.ownerId?'data-listing-owner="'+escape(p.ownerId)+'"':'data-sample="'+Number(p.n)+'"'} aria-label="${escape(name)}">
        <span class="lp-photo">${p.image?`<img src="${escape(FCCardImage(p.image))}" alt="" loading="lazy" decoding="async">`:window.ProductUI.icon('catalog')}${active?`<small>${label('当前商品','Current product')}</small>`:''}</span>
        <span class="lp-caption"><small>${escape(p.brand || categoryName(p.category))}</small><strong>${escape(name)}</strong><span>${escape(p.sku)}</span></span></button>`;
    }).join('');
  }
  window.FCListingPicker = Object.freeze({records,filtered,controls,cards});
})();
