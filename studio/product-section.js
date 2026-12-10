// The native navigation owns routing, focus and the selected product.
(() => {
  'use strict';
  const icons = {research:'research',cost:'cost',catalog:'catalog','fc-listing':'plans',warehouse:'stores'};
  const stylesheet = new URL('product-section.css', document.currentScript?.src || new URL('studio/product-section.js', location.href));
  let observer, observedApp, frame = 0;

  function addStyles(root) {
    if (!root || root.querySelector('link[data-product-section]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = stylesheet.href;
    link.dataset.productSection = '';
    root.append(link);
  }

  function weightRows(panel) {
    const preset = Array.from(panel.querySelectorAll('.recommended-weights > div'), node => [
      node.querySelector('dt')?.textContent.trim(), parseFloat(node.querySelector('dd')?.textContent)
    ]);
    if (preset.length) return preset;
    return Array.from(panel.querySelectorAll('[data-weight-form]'), form => [
      panel.querySelector('label[for="weight-' + form.dataset.weightForm + '"]')?.textContent.trim(),
      Number(form.querySelector('input')?.defaultValue)
    ]);
  }

  function paintWeights() {
    frame = 0;
    if (window.Integration?.route !== 'research') return;
    const panel = observedApp?.querySelector('.selection-weights');
    if (!panel) return;
    const rows = weightRows(panel);
    if (!rows.length || rows.some(([label,value]) => !label || !Number.isFinite(value) || value < 0 || value > 100)) return;
    const section = panel.closest('.selection-filters');
    if (!section) return;
    let figure = section.querySelector('.pm-weight-figure');
    const title = panel.querySelector('h2')?.textContent.trim() || '';
    const key = JSON.stringify([title,rows]);
    if (figure?.dataset.chart === key) return;
    figure ||= document.createElement('figure');
    figure.className = 'pm-weight-figure';
    figure.dataset.chart = key;
    figure.replaceChildren();
    const caption = document.createElement('figcaption');
    caption.textContent = title;
    const bar = document.createElement('div');
    bar.className = 'pm-weight-bar';
    bar.setAttribute('aria-hidden','true');
    const legend = document.createElement('ul');
    rows.forEach(([label,value],i) => {
      const piece = document.createElement('span');
      piece.style.flexGrow = value;
      const row = document.createElement('li');
      for (const element of [piece,row]) element.dataset.shade = String(i % 5);
      const measure = document.createElement('b');
      measure.textContent = value + '%';
      row.append(document.createTextNode(label), measure);
      legend.append(row);
      if (value > 0) bar.append(piece);
    });
    figure.append(caption,bar,legend);
    const controls = panel.closest('.compact-filters') || panel;
    const anchor = controls.previousElementSibling?.matches('.compact-filter-state') ? controls.previousElementSibling : controls;
    if (!figure.isConnected) anchor.before(figure);
  }

  function scheduleChart() {
    if (!frame) frame = requestAnimationFrame(paintWeights);
  }

  function mount() {
    const app = window.Integration;
    if (!app || !document.body) return;
    const route = app.route;
    const productArea = Object.hasOwn(icons,route);
    if (productArea) document.body.dataset.productArea = route;
    else delete document.body.dataset.productArea;
    const trial = app.roots?.['trial-host'];
    const trialHost = document.getElementById('trial-host');
    trialHost?.toggleAttribute('data-product-research',route === 'research');
    if (productArea) {
      addStyles(document.head);
      const tabs = document.querySelectorAll('#subnav .area-tabs button[data-route]');
      for (const tab of tabs) {
        if (icons[tab.dataset.route] && !tab.querySelector('.pm-route-icon') && window.ProductUI?.icon) {
          const glyph = document.createElement('span');
          glyph.className = 'pm-route-icon';
          glyph.setAttribute('aria-hidden','true');
          glyph.innerHTML = window.ProductUI.icon(icons[tab.dataset.route]);
          tab.prepend(glyph);
        }
      }
    }
    const target = route === 'research' ? trial?.getElementById('app') : null;
    if (target !== observedApp) {
      observer?.disconnect();
      observedApp = target;
      if (target) {
        addStyles(trial);
        observer = new MutationObserver(scheduleChart);
        observer.observe(target,{childList:true,subtree:true,characterData:true});
      }
    }
    if (target) scheduleChart();
  }

  for (const event of ['integration-route-change','ui-language-change','flow-basic-ready']) document.addEventListener(event,mount);
  mount();
})();
