/* Enhance the native fields and reference records in place so the editor still owns every draft. */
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
    search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
    picture:'M3 4h18v16H3zM4 17l6-6 4 4 3-3 4 4M15 8h.01',
    plus:'M12 5v14M5 12h14'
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

  function promptControls(workspace,hasCandidates) {
    const prompt = workspace.querySelector('[data-prompt="research"]')?.closest('section');
    if (!prompt || prompt.classList.contains('lr-search-controls')) return;
    prompt.classList.add('lr-search-controls');
    const header = prompt.querySelector('.panelhead');
    const label = translate('检索条件','Search criteria');
    const edit = button('lr-edit-search');
    edit.append(icon('search'),make('span','',label));
    const editor = make('div','lr-prompt-fields');
    editor.id = 'lr-research-query-panel';
    edit.setAttribute('aria-controls',editor.id);
    const children = Array.from(prompt.children).filter(el => el !== header);
    editor.append(...children);
    if(header) header.replaceWith(edit); else prompt.prepend(edit);
    prompt.append(editor);
    const set = open => {
      editor.hidden = !open;
      edit.setAttribute('aria-expanded',String(open));
    };
    set(!hasCandidates);
    edit.addEventListener('click',() => {
      set(editor.hidden);
      if (!editor.hidden) editor.querySelector('textarea')?.focus();
    });
  }
  function referenceMetrics(meta,platform) {
    const text = meta?.textContent || '';
    const match = platform === 'tiktok' ? text.match(/已售\s*([\d,.]+(?:\s*[万萬亿億千kKmM])?\+?)/) :
      text.match(/近一周\s*(?:购买|購買)?\s*([\d,.]+(?:\s*[万萬亿億千kKmM])?\+?)/);
    if (!match) return null;
    const raw = match[1].replace(/[\s,]/g,'');
    const unit = raw.match(/[万萬亿億千kKmM]/)?.[0];
    const value = parseFloat(raw)*({万:1e4,萬:1e4,亿:1e8,億:1e8,千:1e3,k:1e3,K:1e3,m:1e6,M:1e6}[unit] || 1);
    if (!Number.isFinite(value) || value<0) return null;
    return {raw,value};
  }
  function enrichResearch(body,scope) {
    const workspace = body.querySelector('[data-prompt="research"]')?.closest('section')?.parentElement;
    if (!workspace || workspace.classList.contains('lr-research')) return;
    workspace.classList.add('lr-research');
    const grid = workspace.querySelector('.refgrid');
    const panel = grid?.parentElement;
    const cards = Array.from(grid?.querySelectorAll('.refcard') || []);
    promptControls(workspace,cards.length > 0);
    const manual = workspace.querySelector('.manual-ref > summary');
    if (manual) {
      manual.classList.add('lr-manual');
      manual.prepend(icon('plus'));
    }
    if (!grid || !panel) return;
    workspace.prepend(panel);
    panel.classList.add('lr-candidates');
    const numeric = cards.map(card => referenceMetrics(card.querySelector('.refrow .meta'),scope.platform));
    const max = Math.max(0,...numeric.filter(Boolean).map(v=>v.value));
    cards.forEach((card,index) => {
      const row = card.querySelector('.refrow');
      const checkbox = row?.querySelector('[data-ref]');
      if (!row || !checkbox) return;
      const media = make('label','lr-ref-media');
      media.htmlFor = checkbox.id;
      media.setAttribute('aria-label',checkbox.getAttribute('aria-label') || translate('选择参考商品','Choose reference'));
      const pic = row.querySelector('img.pic,.c25-nopic');
      if (pic) media.append(pic);
      else media.append(icon('picture'),make('small','',translate('暂无图片','No image')));
      row.prepend(media);
      card.querySelectorAll(':scope > details > summary').forEach(summary => {
        const full = summary.textContent.trim();
        summary.title = full;
        summary.textContent = translate('查看素材与依据','Assets and sources');
      });
      const metric = numeric[index];
      if (metric && max) {
        const meta = row.querySelector('.meta');
        if (meta) {
          const source = meta.textContent.split(/\s*[·・]\s*/).filter(part =>
            !/^(近一周|已售\s*[\d,.]|新增参考\s*$)/.test(part.trim())).join(' · ');
          if (source) meta.textContent = source;
          else meta.hidden = true;
        }
        const chart = make('div','lr-reference-scale');
        const caption = make('div','lr-scale-label');
        caption.append(make('span','',scope.platform === 'tiktok' ? translate('页面已售','Displayed sold') : translate('近一周购买','Weekly purchases')),make('b','',metric.raw));
        const rail = make('div','lr-scale-rail');
        rail.setAttribute('aria-hidden','true');
        const fill = make('i');
        fill.style.width = (metric.value/max*100)+'%';
        rail.append(fill); chart.append(caption,rail);
        row.after(chart);
      }
    });
    if (!cards.length) return;
    const actions = make('div','lr-compare-switch');
    actions.setAttribute('role','group');
    actions.setAttribute('aria-label',translate('显示竞品','Show competitors'));
    const all = button('',translate('全部','All'));
    const selected = button('',translate('已选','Selected'));
    const count = make('span','');
    selected.append(count);
    actions.append(all,selected);
    grid.before(actions);
    const empty = make('p','lr-selection-empty',translate('尚未选择参考商品','No references selected'));
    grid.after(empty);
    let onlySelected = false;
    function filter() {
      const included = cards.filter(card => card.querySelector('[data-ref]')?.checked);
      count.textContent = String(included.length);
      cards.forEach(card => {card.hidden = onlySelected && !card.querySelector('[data-ref]')?.checked;});
      empty.hidden = !onlySelected || included.length > 0;
      selected.setAttribute('aria-pressed',String(onlySelected));
      all.setAttribute('aria-pressed',String(!onlySelected));
    }
    all.addEventListener('click',() => { onlySelected = false; filter(); });
    selected.addEventListener('click',() => { onlySelected = true; filter(); });
    grid.addEventListener('change',event => { if(event.target.matches('[data-ref]')) filter(); },true);
    filter();
  }

  window.FCListingResearchView = {
    render(body,scope = {}) {
      if (!body) return;
      enrichIntake(body,scope);
      enrichResearch(body,scope);
    }
  };
})();
