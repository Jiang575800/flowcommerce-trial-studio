/* Enhance the native fields in place so the editor still owns every draft. */
(() => {
  'use strict';
  const selectedSection = new Map();
  const translate = (zh, en) => window.UII18n?.locale === 'en' ? en :
    window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(zh) : zh;
  const paths = {
    basics:'M4 5h16v14H4zM8 9h8m-8 4h5',
    specs:'M4 6h16M4 12h16M4 18h16M8 3v6m7 0v6m-5 0v6',
    details:'M4 6v12M8 6v12M11 6v12M16 6v12M20 6v12',
    price:'M3 5h10l8 8-8 8-10-10zM8 9h.01',
    globe:'M3 12h18M12 3c-5 5-5 13 0 18 5-5 5-13 0-18ZM21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z',
  };
  function make(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined) el.textContent = text;
    return el;
  }
  function icon(key) {
    const mark = make('span','lr-icon');
    mark.setAttribute('aria-hidden','true');
    mark.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.55" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
    return mark;
  }
  const button = (cls, text) => {
    const el = make('button',cls,text);
    el.type = 'button';
    return el;
  };
  function enrichIntake(body, scope) {
    const layout = body.querySelector('.intake-layout');
    const main = layout?.querySelector('.intake-main');
    if (!main || layout.classList.contains('lr-intake')) return;
    const panels = Array.from(main.children).filter(el => el.matches('section') && el.querySelector('h2'));
    if (!panels.length) return;
    layout.classList.add('lr-intake');
    const tabs = make('div','lr-fields-nav');
    tabs.setAttribute('role','tablist');
    tabs.setAttribute('aria-label',translate('商品资料','Product fields'));
    const key = (scope.product?.id || scope.product?.sku || '') + '|' + (body.closest('[data-channel]')?.dataset.channel || scope.platform);
    const defaultIndex = Math.max(0,panels.findIndex(panel => panel.querySelector('[data-f="name"]')));
    const buttons = panels.map((panel,index) => {
      const title = panel.querySelector('h2').textContent.trim();
      const type = panel.querySelector('[data-f="name"]') ? 'basics' :
        panel.querySelector('[data-f="price"]') ? 'price' : panel.querySelector('[data-f="gtin"]') ? 'details' : panel.querySelector('[data-setting="lang"]') ? 'globe' : 'specs';
      const tab = button('lr-fields-tab');
      tab.append(icon(type),make('span','lr-tab-name',title));
      tab.setAttribute('role','tab');
      tab.id = 'lr-field-tab-'+index;
      const panelId = panel.id || ('lr-field-panel-'+index);
      panel.id = panelId;
      tab.setAttribute('aria-controls',panelId);
      panel.setAttribute('role','tabpanel');
      panel.setAttribute('aria-labelledby',tab.id);
      const controls = Array.from(panel.querySelectorAll('.inputgrid:not(.category-fields) > label.field > input,.inputgrid:not(.category-fields) > label.field > textarea,.inputgrid:not(.category-fields) > label.field > select'))
        .filter(field => !field.closest('details') && !['checkbox','file','hidden'].includes(field.type));
      if (controls.length) {
        const count = make('small','lr-field-count');
        const update = () => {
          const filled = controls.filter(el => String(el.value ?? '').trim() !== '').length;
          count.textContent = filled + '/' + controls.length;
          count.setAttribute('aria-label',translate('已填字段','Fields filled')+' '+count.textContent);
          count.title = count.getAttribute('aria-label');
          tab.style.setProperty('--lr-filled',Math.round(filled/controls.length*100)+'%');
        };
        tab.append(count);
        tab.classList.add('lr-counted');
        panel.addEventListener('input',update);
        panel.addEventListener('change',update);
        update();
      }
      tabs.append(tab);
      return tab;
    });
    function show(index) {
      selectedSection.set(key,index);
      panels.forEach((panel,i) => {
        panel.hidden = i !== index;
        buttons[i].tabIndex = i === index ? 0 : -1;
        buttons[i].setAttribute('aria-selected',String(i === index));
      });
    }
    buttons.forEach((tab,index) => {
      tab.addEventListener('click',() => show(index));
      tab.addEventListener('keydown',event => {
        const next = {ArrowRight:(index+1)%buttons.length,ArrowLeft:(index+buttons.length-1)%buttons.length,Home:0,End:buttons.length-1}[event.key];
        if (next === undefined) return;
        event.preventDefault(); show(next); buttons[next].focus();
      });
      panels[index].addEventListener('invalid',() => show(index),true);
    });
    main.addEventListener('click',event => {
      if (!event.target.closest('[data-act="jumpFields"]')) return;
      const target = panels.findIndex(panel => panel.querySelector('.category-fields'));
      if (target >= 0) show(target);
    },true);
    main.prepend(tabs);
    const previous = selectedSection.get(key);
    show(previous < panels.length && previous >= 0 ? previous : defaultIndex);
  }

  window.FCListingResearchView = {
    render(body,scope = {}) {
      if (!body) return;
      enrichIntake(body,scope);
    }
  };
})();
