/* Compact labels supplement the existing tab names and native keyboard navigation. */
(() => {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('compact-shell.css', document.currentScript.src).href;
  document.head.append(style);

  const labels = {
    research: ['选品', '選品', 'Research'],
    cost: ['货源成本', '貨源成本', 'Costs'],
    catalog: ['商品', '商品', 'Catalog'],
    'fc-listing': ['上架', '上架', 'Listing'],
    warehouse: ['仓储', '倉儲', 'Stock']
  };
  function update() {
    const lang = window.UII18n?.locale || document.documentElement.lang || 'zh-Hans';
    const index = lang.startsWith('en') ? 2 : /Hant|TW|HK/i.test(lang) ? 1 : 0;
    for (const tab of document.querySelectorAll('#subnav .area-tabs [data-route]')) {
      const label = labels[tab.dataset.route];
      if (label) tab.dataset.compactTab = label[index];
    }
  }
  for (const event of ['integration-route-change','ui-language-change','flow-basic-ready']) {
    document.addEventListener(event, () => requestAnimationFrame(update));
  }
  update();
})();
