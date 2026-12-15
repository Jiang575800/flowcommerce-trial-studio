// Enhance the existing trial form and shared reports in place. The two engines
// keep ownership of form submission, imports, product switching and translation.
(() => {
  'use strict';
  const css = new URL('insight-records.css',document.currentScript.src);
  const label = (zh,en) => window.FCStoreListings.text(zh,en);
  const icons = {
    backup:'M7 17H5a4 4 0 1 1 0-8 7 7 0 0 1 13-1 4.5 4.5 0 0 1 1 9h-2M12 12v10m-4-6 4-4 4 4',
    reports:'M3 3v18h18M8 16v-5m5 5V5m5 11V8',
    activities:'M9 6h12M9 12h12M9 18h12M2 6l1 1 2-2M2 12l1 1 2-2M2 18l1 1 2-2',
    costs:'M3 4h18v16H3zM3 9h18M9 9v11',
    plans:'M4 4v6h6M4 10a8 8 0 1 1 1 7M12 7v6l3 2',
    sample:'M3 4h18v13H9l-6 4zM7 9h10M7 13h6',
    reply:'M10 5 3 12l7 7M4 12h10q7 0 7 7',
    next:'M4 12h16m-6-6 6 6-6 6'
  };
  function icon(id) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24');
    svg.setAttribute('aria-hidden','true');
    svg.innerHTML = '<path d="'+icons[id]+'"/>';
    return svg;
  }
  function addStyle(root) {
    if (root.querySelector('link[data-ir]')) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = css.href;
    link.dataset.ir = '';
    root.append(link);
  }

  let submitted = false;
  function service(app) {
    const input = app.querySelector('#query');
    const ask = app.querySelector('#ask');
    if (!input || !ask || ask.querySelector('.ir-count')) return;
    const count = document.createElement('span');
    count.className = 'ir-count';
    count.dataset.noI18n = '';
    const update = () => { count.textContent = input.value.length+' / '+input.maxLength; };
    input.addEventListener('input',update);
    update();
    ask.querySelector('.buttons').append(count);
    ask.querySelector('.primary')?.prepend(icon('reply'));
    const sample = ask.querySelector('[data-act=sampleQ]');
    sample?.prepend(icon('sample'));
    sample?.addEventListener('click',() => requestAnimationFrame(update));
    app.querySelector('[data-act=back]')?.append(icon('next'));
    ask.addEventListener('submit',() => { submitted = true; });
    const reply = app.querySelector('.item[aria-live=polite]');
    if (submitted && reply && matchMedia('(prefers-reduced-motion:no-preference)').matches) {
      reply.animate([{opacity:0,transform:'translateY(5px)'},{opacity:1,transform:'none'}],
        {duration:185,easing:'cubic-bezier(.2,.7,.25,1)'});
    }
    submitted = false;
    const p = window.Integration.current();
    const photo = p?.demo && window.FCproducts?.find(record => p.id === 'flow:'+record.id)?.image;
    if (photo) {
      const image = document.createElement('img');
      image.className = 'ir-photo';
      image.alt = '';
      image.decoding = 'async';
      image.addEventListener('error',() => image.remove(),{once:true});
      image.src = window.FCCardImage(photo);
      app.querySelector('.grid > .panel:last-child h2')?.after(image);
    }
  }

  // Jump to the actual report sections, so imported rows and in-progress
  // edits remain exactly where the original keyboard and guide actions expect.
  let sections;
  function records(data) {
    const blocks = [data.querySelector('.data-heading'),...data.querySelectorAll(':scope > .data-section')];
    if (!blocks[0] || blocks.length !== 5) return;
    const index = data.querySelector('.ir-index') || document.createElement('nav');
    if (index.isConnected && index.lang === document.documentElement.lang) return;
    index.className = 'ir-index';
    index.dataset.noI18n = '';
    index.lang = document.documentElement.lang;
    index.setAttribute('aria-label',label('资料目录','Report sections'));
    index.replaceChildren();
    function activate(i) {
      for (const button of index.children) button.removeAttribute('aria-current');
      index.children[i].setAttribute('aria-current','location');
    }
    [
      ['backup',label('备份与迁移','Backup & migration')],
      ['reports',label('业绩报表','Performance')],
      ['activities',label('执行记录','Activity log')],
      ['costs',label('成本与素材','Costs & assets')],
      ['plans',label('历史方案','Plan history')]
    ].forEach(([id,title],i) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.append(icon(id),title);
      button.addEventListener('click',() => {
        const target = blocks[i];
        const heading = target.querySelector('h1,h2');
        heading.tabIndex = -1;
        heading.focus({preventScroll:true});
        target.scrollIntoView({block:'start',behavior:'instant'});
        activate(i);
      });
      index.append(button);
    });
    if (!index.isConnected) data.prepend(index);
    const content = document.getElementById('content');
    sections?.disconnect();
    sections = new IntersectionObserver(() => {
      const focused = blocks.findIndex(section => section.contains(document.activeElement));
      const viewport = content.getBoundingClientRect();
      if (focused > -1 && blocks[focused].getBoundingClientRect().bottom > viewport.top &&
          blocks[focused].getBoundingClientRect().top < viewport.bottom) {
        activate(focused);
      } else {
        const active = blocks.findLastIndex(block => block.getBoundingClientRect().top <= viewport.top+60);
        activate(Math.max(0,active));
      }
    },{root:content});
    blocks.forEach(block => sections.observe(block));
  }

  let observed;
  const observer = new MutationObserver(mount);
  function mount() {
    const integration = window.Integration;
    const route = integration?.route;
    const root = integration?.roots?.['trial-host'];
    if (root) root.host.toggleAttribute('data-service-editor',route === 'service');
    const page = route === 'service' ? root?.getElementById('app') :
      route === 'data' ? document.getElementById('data') : null;
    if (observed !== page) {
      observer.disconnect();
      sections?.disconnect();
      submitted = false;
      observed = page;
      if (page) observer.observe(page,{childList:true});
    }
    if (!page) return;
    addStyle(document.head);
    if (route === 'service') {
      addStyle(root);
      service(page);
    } else records(page);
  }
  for (const event of ['integration-route-change','flow-basic-ready','ui-language-change']) {
    document.addEventListener(event,mount);
  }
  mount();
})();
