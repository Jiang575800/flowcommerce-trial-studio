// 货源与成本统一展示样品和自有商品的竞品，选择沿用各自的上架草稿。
(() => {
  'use strict';
  const ui = () => window.FCCompetitorUI;
  const english = () => window.UII18n?.locale === 'en';
  function nameOf(item) {
    const {ref,title,name} = item;
    if (ref.manual) return name;
    if (!english()) return ui().t(name,name);
    // Prefer the first phrase of the listing to an entire keyword-heavy title.
    const phrase = title.split(/[,|;]|\s[-–—]\s/)[0];
    return (phrase.length >= 12 ? phrase : title).split(/\s+/).slice(0,12).join(' ');
  }
  function link(ref) {
    let url;
    try { url = new URL(ref.url); } catch { return null; }
    if (url.protocol !== 'https:') return null;
    const {make,t} = ui();
    const a = make('a','cmp-link',t('商品页','Listing'));
    a.href = url.href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    const arrow = make('span','','↗');
    arrow.setAttribute('aria-hidden','true');
    a.append(arrow);
    return a;
  }
  function cover(item,src) {
    const {make,t} = ui();
    const frame = make('span','cmp-cover');
    const fallback = ()=>{
      const missing = make('span','cmp-missing',t('暂无图片','No image'));
      missing.insertAdjacentHTML('afterbegin','<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="m3 16 5-5 5 5 3-3 5 5"/><circle cx="15.5" cy="9" r="1.5"/></svg>');
      frame.replaceChildren(missing);
    };
    const url = item.pictures.length && src(item.pictures[0]);
    if (!url) fallback();
    else {
      const img = make('img');
      img.alt = '';
      img.onerror = fallback;
      img.src = url;
      frame.append(img);
    }
    return frame;
  }
  function metrics(item,tt,max,expanded=false) {
    const {make,t} = ui();
    const group = make('div','cmp-metrics');
    const line = make('div','cmp-numbers');
    const price = make('strong','cmp-price',item.price || '—');
    price.title = t('价格','Price');
    const rating = make('span','cmp-rating',expanded && !item.rating ? '' : '★ '+(item.rating || '—'));
    rating.title = t('评分','Rating');
    if (expanded && item.ratings) rating.append(make('span','',(item.rating ? ' · ' : '')+t(item.ratings+' 条评价',item.ratings+' ratings')));
    if (!expanded || item.price) line.append(price);
    if (!expanded || item.rating || item.ratings) line.append(rating);
    if (line.children.length) group.append(line);
    const sales = make('div','cmp-sales');
    const label = tt ? t('已售','Sold') : t('近一周购买','Bought (7 days)');
    if (item.sales || !expanded) {
      sales.append(make('span','',label),make('b','',item.sales?.label ?? '—'));
      group.append(sales);
    }
    if (!expanded && max > 0) {
      const rail = make('div','cmp-rail');
      rail.setAttribute('aria-hidden','true');
      if (item.sales) {
        const fill = make('i');
        fill.style.width = (item.sales.value/max*100)+'%';
        rail.append(fill);
      } else rail.style.visibility='hidden';
      group.append(rail);
    }
    return group;
  }

  function details(root,trigger,item,scope,checkbox) {
    const {make,t,dialog,button} = ui();
    const {panel,body} = dialog(root,trigger,'cmp-drawer',t('竞品详情','Competitor details'));
    const info = make('div','cmp-summary');
    const name = nameOf(item);
    info.append(make('h3','',name));
    if (item.seller) info.append(make('p','cmp-seller',item.seller));
    info.append(metrics(item,scope.platform==='tiktok',0,true));
    const actions = make('div','cmp-options');
    const select = button('cmp-primary','',()=>checkbox.click());
    function sync() {
      select.textContent = checkbox.checked ? t('取消选择','Deselect') : t('选择为参考竞品','Select as reference');
      select.setAttribute('aria-pressed',String(checkbox.checked));
    }
    sync();
    checkbox.addEventListener('change',sync);
    panel.addEventListener('close',()=>checkbox.removeEventListener('change',sync),{once:true});
    const product = link(item.ref);
    actions.append(select);
    if (product) actions.append(product);
    info.append(actions);
    body.append(info);
    window.FCCompetitorDetails.render(panel,body,item,scope,name);
    panel.showModal();
  }

  function mount(container,scope) {
    const {make,t,button,add} = ui();
    const {platform,market='US',src,records=[]} = scope;
    const tt = platform==='tiktok';
    const archive = new Map(records.map(r=>[r.id,r]));
    const present = ref=>window.FCCompetitorModel.read(ref,archive.get(ref.catalogItem),platform);
    const items = (scope.refs || []).map(present);
    const max = Math.max(0,...items.map(x=>x.sales?.value || 0));
    const selected = new Set(scope.selected);
    const root = make('section','cmp-view');
    root.dataset.noI18n = '';
    const toolbar = make('div','cmp-toolbar');
    const filters = make('div','cmp-filter');
    filters.setAttribute('role','group');
    filters.setAttribute('aria-label',t('显示竞品','Show competitors'));
    const all = button('','',()=>filter(false));
    const picked = button('','',()=>filter(true));
    filters.append(all,picked);
    toolbar.append(filters);
    const dates = [...new Set(items.map(item=>item.date).filter(Boolean))].sort();
    const note = dates.length ? [t('数据更新于 ','Updated ')+dates.at(-1)] : [];
    if (!tt && items.some(item=>item.sales?.label.endsWith('+'))) note.push(t('“+” 表示购买量下限','+ indicates a minimum'));
    if (tt && items.some(item=>item.sales)) note.push(t('已售为累计销量','Sales are cumulative'));
    if (note.length) toolbar.append(make('span','cmp-date',note.join(' · ')));
    const create = button('cmp-primary',t('＋ 添加竞品','＋ Add competitor'),()=>{
      add(root,create,{platform,market,refs:items.map(i=>i.ref),save:async ref=>{
        const rows = [...items.map(i=>i.ref),ref];
        await scope.save(rows,[...selected,ref.id],ref);
        const item = present(ref);
        items.push(item);
        selected.add(ref.id);
        appendCard(item);
        filter(onlySelected);
        reportSelection();
        scope.notify(t('已添加并选中竞品','Competitor added and selected'));
      }});
    });
    create.dataset.cmpAdd = '';
    toolbar.append(create);
    const grid = make('div','cmp-grid');
    const empty = make('p','cmp-empty');
    empty.setAttribute('role','status');
    const cards = [];
    let onlySelected = false;
    function reportSelection() {
      const rows = items.filter(item=>selected.has(item.ref.id)).map(item=>({
        id:item.ref.id, name:nameOf(item), price:item.price
      }));
      container.dispatchEvent(new CustomEvent('fc-competitor-selection',{detail:{market,platform,rows}}));
    }
    function filter(value) {
      onlySelected = value;
      all.setAttribute('aria-pressed',String(!value));
      picked.setAttribute('aria-pressed',String(value));
      const count = cards.filter(({box})=>box.checked).length;
      all.textContent = t('全部（'+cards.length+'）','All ('+cards.length+')');
      picked.textContent = t('已选（'+count+'）','Selected ('+count+')');
      for (const {card,box} of cards) card.hidden = value && !box.checked;
      empty.hidden = value ? count>0 : cards.length>0;
      empty.textContent = value ? t('尚未选择竞品','No competitors selected') : t('暂无竞品，可添加商品链接或直接进入下一步。','Add a product link or continue to the next step.');
    }
    function appendCard(item) {
      const {ref} = item;
      const card = make('article','cmp-card');
      const label = make('label','cmp-label');
      const box = make('input','cmp-check');
      box.type = 'checkbox';
      box.dataset.ref = ref.id;
      box.checked = selected.has(ref.id);
      const name = nameOf(item);
      box.setAttribute('aria-label',t('选择 ','Select ')+name);
      label.append(box,cover(item,src),make('span','cmp-name',name),make('span','cmp-seller',item.seller || '—'));
      const actions = make('div','cmp-actions');
      const show = button('cmp-details',t('查看详情','Details'),()=>details(root,show,item,scope,box));
      show.setAttribute('aria-haspopup','dialog');
      actions.append(show);
      const product = link(ref);
      if (product) actions.append(product);
      card.append(label,metrics(item,tt,max),actions);
      grid.append(card);
      cards.push({card,box});
      box.addEventListener('change',async()=>{
        const before=selected.has(ref.id);
        if (box.checked) selected.add(ref.id);
        else selected.delete(ref.id);
        filter(onlySelected);
        reportSelection();
        if (card.hidden && !root.querySelector('dialog[open]')) picked.focus({preventScroll:true});
        box.disabled=true;
        try { await scope.save(items.map(i=>i.ref),[...selected]); }
        catch {
          if (before) selected.add(ref.id);
          else selected.delete(ref.id);
          box.checked=before;
          filter(onlySelected);
          reportSelection();
          scope.notify(t('未能保存选择，请检查当前草稿。','Could not save your selection. Check the current draft.'));
        } finally {box.disabled=false;}
      });
    }
    items.forEach(appendCard);
    filter(false);
    root.append(toolbar,grid,empty);
    container.replaceChildren(root);
    reportSelection();
  }
  window.FCCompetitorView = Object.freeze({mount,link});
})();
