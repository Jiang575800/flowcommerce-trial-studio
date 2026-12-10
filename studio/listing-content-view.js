// Layout the original backpack editor using its real fields, images and shot controls.
(() => {
  'use strict';
  const selectedShots = new Map();
  function node(tag, cls, text) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text) el.textContent = text;
    return el;
  }
  function toggle(label, target) {
    const control = node('button', 'lc-panel-toggle', label);
    control.type = 'button';
    control.setAttribute('aria-expanded','false');
    target.hidden = true;
    control.addEventListener('click', () => {
      target.hidden = !target.hidden;
      control.setAttribute('aria-expanded',String(!target.hidden));
    });
    return control;
  }
  function preferences(stack) {
    const prompt = stack.querySelector(':scope > .prompt');
    if (!prompt) return;
    // Keep the original input and its delegated persistence handler.
    const pass = Array.from(stack.children).some(el => el !== prompt && !el.matches('p,.empty,.field-note'));
    if (!pass) return;
    const settings = node('section','lc-legacy-settings');
    const button = toggle('制作要求',prompt);
    settings.append(button,prompt);
    stack.append(settings);
  }
  function copy(stack,product) {
    const text = stack.querySelector('[data-copy="title"]');
    if (!text) return;
    const preview = node('article','lc-legacy-copy');
    const lead = node('div','lc-copy-lead');
    if(product.image) {
      const holder=node('div','lc-copy-image');
      const img=node('img'); img.src=product.image; img.alt='';
      holder.append(img); lead.append(holder);
    }
    const title = node('h3','',text.value);
    const sub = node('span','lc-eyebrow',product.brand || product.sku);
    const heading=node('div');heading.append(sub,title);lead.append(heading);preview.append(lead);
    const points=Array.from(stack.querySelectorAll('[data-bullet]'));
    const highlights=node('ul','lc-highlights');
    const entries=points.map(field=>{const li=node('li','',field.value);highlights.append(li);return li;});
    if(entries.length)preview.append(highlights);
    const description=stack.querySelector('[data-copy="description"]');
    const para=node('p','lc-description',description?.value);if(description)preview.append(para);
    const panels=Array.from(stack.children).filter(el=>el.matches('.panel')&&!el.matches('.prompt'));
    if (!panels.length) return;
    const editor=node('section','lc-copy-editor');
    panels[0].before(preview);
    const button=toggle('编辑文案',editor);
    preview.prepend(button);preview.after(editor);editor.append(...panels);
    stack.addEventListener('input',e=>{
      if(e.target===text)title.textContent=text.value;
      if(e.target===description)para.textContent=description.value;
      const index=points.indexOf(e.target);
      if(index>=0)entries[index].textContent=e.target.value;
    });
  }
  const selectedImages = new Map();
  function album(stack,key) {
    const cards=Array.from(stack.querySelectorAll('.media-grid > article[data-drag]'));
    if (!cards.length) return;
    const grid=cards[0].parentNode;
    const images=cards.map(card=>card.querySelector('button[data-act="zoom"]'));
    const captions=cards.map(card=>card.querySelector('.media-cap'));
    if(images.some(button=>!button)||captions.some(cap=>!cap))return;
    const panel=node('div','lc-album lc-editing');
    const display=node('div','lc-album-canvas');
    const inspector=node('aside','lc-inspector');
    grid.before(panel);panel.append(display,inspector,grid);
    grid.classList.add('lc-thumb-cards');
    // Keep data-drag on native cards, and move the original edit actions into the inspector.
    const picks=images.map((button,i)=>{
      const select=button.cloneNode(true);
      select.removeAttribute('data-act');
      select.setAttribute('aria-label',i?'选择副图 '+i:'选择主图');
      select.append(node('span','',i?'副图 '+i:'主图'));
      select.addEventListener('click',()=>choose(i));
      button.replaceWith(select);
      captions[i].remove();
      button.classList.add('lc-photo-hero');
      return select;
    });
    function choose(i){
      selectedImages.set(key,images[i].dataset.id);
      display.replaceChildren(images[i]);
      inspector.replaceChildren(captions[i]);
      picks.forEach((item,j)=>item.setAttribute('aria-pressed',String(i===j)));
    }
    const initial=images.findIndex(button=>button.dataset.id===selectedImages.get(key));
    choose(Math.max(0,initial));
  }
  function film(stack) {
    const movie=stack.querySelector('video.movie');
    const choices=stack.querySelector('.video-choices')?.closest('section');
    const original=movie?.closest('section');
    if(!movie||!original||!choices||choices===original)return;
    const board=node('div','lc-film-board lc-legacy-film');
    const screen=node('div','lc-film-stage');
    const aside=node('aside','lc-film-inspector');
    choices.before(board);board.append(screen,aside);screen.append(movie);
    aside.append(...Array.from(original.children),choices);
    if(!original.children.length)original.remove();
  }
  function timeline(stack,key) {
    const shots=Array.from(stack.querySelectorAll(':scope > .shot'));
    if (!shots.length) return;
    const nav=node('nav','lc-shot-strip');
    nav.setAttribute('aria-label','选择镜头');
    const buttons=shots.map((shot,i)=>{
      const name=shot.querySelector('.shead h3')?.textContent || '镜头 '+(i+1);
      const pick=node('button','lc-strip-shot');
      pick.type='button';pick.setAttribute('aria-label',name);
      const original=shot.querySelector('.shotframes img');
      if(original) { const img=node('img');img.src=original.src;img.alt='';pick.append(img); }
      pick.append(node('span','',String(i+1).padStart(2,'0')));
      pick.addEventListener('click',()=>select(i));
      nav.append(pick);return pick;
    });
    function select(index){
      selectedShots.set(key,index);
      shots.forEach((shot,i)=>{
        shot.hidden=i!==index;
        const details=shot.querySelector(':scope > details');if(details&&i===index)details.open=true;
        buttons[i].setAttribute('aria-pressed',String(i===index));
      });
    }
    shots[0].before(nav);select(Math.min(selectedShots.get(key)||0,shots.length-1));
  }
  function render(body,{product,platform,state}) {
    if (!body || !product || !state || state.stage<2 || state.stage>7) return;
    body.dataset.lcStage=String(state.stage);
    body.dataset.lcPlatform=platform;
    const stack=body.querySelector(':scope > .stack');
    if (!stack || stack.dataset.lcReady || product.n!==26) return;
    stack.dataset.lcReady='true';
    stack.classList.add('lc-legacy');
    if(state.stage===2)copy(stack,product);
    if(state.stage===3)album(stack,product.id+'/'+platform);
    if(state.stage===6)film(stack);
    if(state.stage===5)timeline(stack,product.id+'/'+platform);
    preferences(stack);
  }
  window.FCListingContentView=Object.freeze({render});
})();
