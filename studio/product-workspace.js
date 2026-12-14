/* Listing navigation shares the original editor's stage, platform and product actions. */
(() => {
  'use strict';

  const stylesheet = document.createElement('link');
  stylesheet.rel = 'stylesheet';
  stylesheet.href = new URL('product-workspace.css', document.currentScript.src).href;
  document.head.append(stylesheet);

  const escape = value => String(value ?? '').replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const translate = (chinese, english) => {
    if (window.UII18n?.locale === 'en') return english;
    return window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(chinese) : chinese;
  };

  const paths = {
    facts: 'M4 7l8-4 8 4-8 4-8-4Zm0 0v10l8 4 8-4V7m-8 4v10',
    compare: 'M4 20V9h4v11zm6 0V4h4v16zm6 0v-8h4v8z',
    copy: 'M5 5h14M12 5v14m-4 0h8',
    gallery: 'M3 4h18v16H3zM4 16l5-5 4 4 3-3 5 5M15 8h.01',
    details: 'M4 4h16v16H4zM4 10h16M10 10v10',
    storyboard: 'M4 4h16v16H4zM8 4v16m8-16v16M4 9h4m8 0h4M4 15h4m8 0h4',
    film: 'M3 5h18v14H3zM10 9l5 3-5 3z',
    preview: 'M3 12s3-6 9-6 9 6 9 6-3 6-9 6-9-6-9-6Zm11 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
    change: 'M4 8h14l-3-3m5 11H6l3 3',
    complete: 'm5 12 4 4L19 6'
  };
  const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="' + paths[key] + '"/></svg>';

  function toolbar(product, platform, state, platformsHTML) {
    const amazon = platform === 'amazon';
    const steps = [
      ['facts', '商品信息', 'Product facts'], ['compare', '竞品分析', 'Competitors'],
      ['copy', '商品文案', 'Listing copy'], ['gallery', '商品图片', 'Product photos'],
      ['details', amazon ? 'A+ 图文' : '详情图文', amazon ? 'A+ content' : 'Rich content'],
      ['storyboard', amazon ? '视频分镜' : '竖屏分镜', 'Storyboard'],
      ['film', '视频成片', 'Finished video'], ['preview', '详情页预览', 'Buyer preview']
    ];
    const done = new Set(state.done);
    const productName = window.UII18n?.productName?.('flow:' + product.id, product.name) || product.name;
    const metadata = [product.brand, product.sku, translate('美国站 · 英文', 'US · English')].filter(Boolean);
    const buttons = steps.map(([key, chinese, english], index) => {
      const completed = done.has(index);
      const status = completed ? translate('已完成', 'Completed') : '';
      return `<button type="button" data-step="${index}" class="pw-step pw-${key}" aria-current="${index === state.stage ? 'step' : 'false'}" ${state.busy ? 'disabled' : ''}>
        <span class="pw-mark">${icon(key)}</span><b>${translate(chinese, english)}</b>
        ${completed ? '<i class="pw-complete" aria-label="' + status + '" title="' + status + '">' + icon('complete') + '</i>' : ''}
      </button>`;
    }).join('');
    return `<section class="fc-productrow pw-product">
      <button type="button" class="fc-product" data-library>
        <img src="${escape(FCCardImage(product.image))}" alt=""><span><strong>${escape(productName)}</strong><small>${metadata.map(escape).join(' · ')}</small></span>
        <i class="pw-change">${icon('change')}${translate('切换商品', 'Switch product')}</i>
      </button>
      <div class="fc-control">${platformsHTML}<button type="button" class="fc-handoff" data-fc-list-product="${FCStoreListings.scopeKey()}" ${state.busy ? 'disabled' : ''}>${FCStoreListings.actionTitle('flow:' + product.id)}</button>
      <button type="button" class="fc-reset" data-restart>${translate('重置草稿', 'Reset drafts')}</button></div>
    </section>
    <nav class="fc-steps pw-steps" aria-label="${translate('商品上架步骤', 'Listing steps')}">${buttons}</nav>`;
  }
  window.FCProductWorkspace = Object.freeze({ toolbar });
})();
