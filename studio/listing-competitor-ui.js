// Native dialogs keep keyboard focus and modality inside the current listing's shadow root.
(() => {
  'use strict';
  const t = (zh,en) => window.UII18n?.locale === 'en' ? en :
    window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(zh) : zh;
  function make(tag,cls,value) {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (value !== undefined) el.textContent = value;
    return el;
  }
  function button(cls,label,action) {
    const el = make('button',cls,label);
    el.type = 'button';
    if (action) el.addEventListener('click',action);
    return el;
  }
  function dialog(host,trigger,cls,label) {
    const panel = make('dialog','cmp-dialog '+cls);
    panel.dataset.noI18n = '';
    panel.setAttribute('aria-label',label);
    const header = make('header','cmp-header');
    const close = button('cmp-close','×',()=>panel.close());
    close.setAttribute('aria-label',t('关闭','Close'));
    header.append(make('h2','',label),close);
    const body = make('div','cmp-body');
    panel.append(header,body);
    host.append(panel);
    const outside = e => {
      if (e.target !== panel) return false;
      const rect = panel.getBoundingClientRect();
      return e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom;
    };
    let backdrop = false;
    panel.onpointerdown = e => { backdrop = outside(e); };
    panel.onclick = e => { if (backdrop && outside(e)) panel.close(); };
    panel.addEventListener('wheel',e=>{ if (!body.contains(e.target)) e.preventDefault(); },{passive:false});
    panel.addEventListener('close',()=>{
      panel.querySelectorAll('video').forEach(video=>video.pause());
      panel.remove();
      const target = trigger.getClientRects().length ? trigger : host.querySelector('[aria-pressed=true]');
      target?.focus({preventScroll:true});
    },{once:true});
    return {panel,body};
  }

  function add(host,trigger,{platform,market='US',refs,save}) {
    const {productId} = window.FCCompetitorModel;
    const title = t('添加竞品','Add competitor');
    const {panel,body} = dialog(host,trigger,'cmp-add',title);
    const form = make('form','cmp-form');
    form.noValidate = true;
    function field(id,label,placeholder,type='text') {
      const wrap = make('label','',label);
      const input = make(type === 'note' ? 'textarea' : 'input');
      if (type !== 'note') { input.type=type; input.required=true; }
      input.id = id;
      input.placeholder = placeholder;
      wrap.append(input);
      form.append(wrap);
      return input;
    }
    const site = platform === 'tiktok' ? 'TikTok Shop' :
      ({US:'Amazon.com',GB:'Amazon.co.uk',UK:'Amazon.co.uk',DE:'Amazon.de',SG:'Amazon.sg'}[market] || 'Amazon');
    const name = field('manualRefName',t('商品名称','Product name'),t('输入商品名称','Enter a product name'));
    name.autofocus = true;
    const url = field('manualRefUrl',t('商品链接','Product link'),
      t('粘贴 '+site+' 商品链接','Paste a '+site+' product link'),'url');
    const note = field('manualRefNote',t('参考笔记（选填）','Notes (optional)'),
      t('记录值得参考的做法','What would you like to reference?'),'note');
    const error = make('p','cmp-error');
    error.setAttribute('role','alert');
    const actions = make('div','cmp-form-actions');
    const submit = button('cmp-primary',title);
    submit.type = 'submit';
    actions.append(button('cmp-cancel',t('取消','Cancel'),()=>panel.close()),submit);
    form.append(error,actions);
    const fail = (input,msg)=>{
      error.textContent = msg;
      if (input) { input.setAttribute('aria-invalid','true'); input.focus(); }
    };
    form.oninput = e=>{ error.textContent=''; e.target.removeAttribute('aria-invalid'); };
    form.onsubmit = async e=>{
      e.preventDefault();
      if (submit.disabled) return;
      const short = name.value.trim(), link = url.value.trim();
      if (!short) return fail(name,t('请填写商品名称。','Enter a product name.'));
      if (!link) return fail(url,t('请填写商品链接。','Enter a product link.'));
      const key = productId(link,platform,market);
      if (!key) return fail(url,t('请填写当前站点有效的 '+site+' 商品页链接（HTTPS）。',
        'Enter a valid HTTPS '+site+' product link for this marketplace.'));
      if (refs.some(ref=>productId(ref.url,platform,market)===key || ref.id===key)) {
        return fail(url,t('这款商品已在竞品列表中。','This product is already in your list.'));
      }
      submit.disabled = true;
      try {
        await save({id:'ref-'+(crypto.randomUUID?.() || Date.now()),manual:true,title:short,short,
          url:new URL(link).href,insight:note.value.trim(),pictures:[],shots:[],metric:'',video:'',
          date:new Date().toLocaleDateString('sv-SE')});
        panel.close();
      } catch {
        fail(null,t('未能保存，请检查当前草稿后重试。','Could not save. Check the current draft and try again.'));
        submit.disabled = false;
      }
    };
    body.append(form);
    panel.showModal();
  }
  window.FCCompetitorUI = Object.freeze({make,button,t,dialog,add});
})();
