/* Markdown and both viewing surfaces consume the same sections. */
window.FCPlanView=(()=>{
  'use strict';
  const ids=['home','ads','creators','calendar','reports'];
  const node=(tag,cls,txt)=>{
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(txt!=null)n.textContent=txt;
    return n;
  };
  function button(title,fn,cls=''){
    const b=node('button','fp-action '+cls,title);
    b.type='button';b.onclick=fn;return b;
  }
  function table(section){
    const wrap=node('div','fp-table'),table=node('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    for(const label of section.headers){
      const th=node('th','',label);th.scope='col';head.append(th);
    }
    for(const row of section.rows){
      const tr=body.insertRow();
      row.forEach((v,i)=>{
        const td=tr.insertCell();td.dataset.label=section.headers[i]||'';
        td.append(node('span','',v??'—'));
      });
    }
    wrap.append(table);
    return wrap;
  }
  function copyBlock(item,t){
    const wrap=node('div','fp-copy'),label=node('div','fp-kicker',item.label),text=node('div','fp-text',item.text);
    const status=node('span','fp-status');
    status.setAttribute('role','status');
    const copy=button(t('复制','Copy'),async()=>{
      try {
        await navigator.clipboard.writeText(item.text);
        status.textContent=t('已复制','Copied');
      } catch {
        const range=document.createRange();range.selectNodeContents(text);
        const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
        status.textContent=t('已选中，请复制','Selected. Copy to continue.');
      }
    });
    copy.setAttribute('aria-label',t('复制','Copy')+' '+item.label);
    label.append(status,copy);wrap.append(label,text);
    return wrap;
  }
  const clean=s=>String(s??'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const inline=s=>clean(s).replace(/[\r\n]+/g,' ').replace(/\|/g,'\\|');
  const line=row=>'| '+row.map(inline).join(' | ')+' |';
  function markdown(c,selected=ids){
    const lines=['# '+inline(c.name)+' · '+(c.tt?'TikTok Shop':'Amazon')+' US',inline(c.sku)];
    for(const id of selected){
      const doc=window.FCPlanBook.build(c,id);
      lines.push('## '+inline(doc.title));
      if(doc.stats.length)lines.push(doc.stats.map(([k,v])=>'- '+inline(k)+' · '+inline(v)).join('\n'));
      for(const section of doc.sections){
        lines.push('### '+inline(section.title),...(section.paragraphs||[]).filter(Boolean).map(clean));
        if(section.rows?.length)lines.push([line(section.headers),line(section.headers.map(()=>'---')),...section.rows.map(line)].join('\n'));
        for(const part of section.copies||[])if(part.text)lines.push('#### '+inline(part.label),clean(part.text));
      }
    }
    return lines.join('\n\n')+'\n';
  }
  function download(c){
    const file=new Blob(['\uFEFF',markdown(c)],{type:'text/markdown;charset=utf-8'});
    const a=node('a');
    a.href=URL.createObjectURL(file);
    a.download=[c.sku,c.tt?'TikTok Shop':'Amazon',c.t('推广方案','Campaign plan')].join(' - ').replace(/[\\/:*?"<>|]/g,'-')+'.md';
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }
  function render(host,c,id,{preview=false}={}){
    const {t}=c,doc=window.FCPlanBook.build(c,id);
    const article=node('article','fp-book');
    article.setAttribute('data-no-i18n','');
    article.setAttribute('data-plan-section',id);
    const head=node('div','fp-head'),body=node('div','fp-heading');
    body.append(node('div','fp-meta',[c.sku,c.tt?'TikTok Shop US':'Amazon US',id==='ads'?window.FCPlanBook.period(c):''].filter(Boolean).join('  ·  ')),
      node('h3','fp-name',doc.title));
    head.append(body);
    if(preview)head.append(button(t('下载推广方案','Download plan'),()=>download(c),'fp-primary'));
    article.append(head);
    if(doc.stats.length){
      const stats=node('dl','fp-stats');
      for(const [label,value] of doc.stats){
        const pair=node('div');pair.append(node('dt','',label),node('dd','',value));stats.append(pair);
      }
      article.append(stats);
    }
    const sectionBar=node('div','fp-bar'),all=node('div','fp-sections');
    sectionBar.append(node('strong','',t('执行方案','Action plan')));
    const toggle=button('',()=>{
      const open=all.querySelector('details:not([open])')!==null;
      for(const el of all.children)el.open=open;
      sync();
    });
    const sync=()=>{toggle.textContent=all.querySelector('details:not([open])')?t('全部展开','Expand all'):t('全部收起','Collapse all')};
    sectionBar.append(toggle);
    doc.sections.forEach((section,i)=>{
      const box=node('details','fp-chapter'),summary=node('summary');
      summary.append(node('span','fp-num',String(i+1).padStart(2,'0')),node('span','fp-sub',section.title));
      const content=node('div','fp-content');
      for(const p of section.paragraphs||[])if(p)content.append(node('p','',p));
      if(section.rows?.length)content.append(table(section));
      for(const part of section.copies||[])if(part.text)content.append(copyBlock(part,t));
      box.append(summary,content);box.open=i===0;box.ontoggle=sync;all.append(box);
    });
    sync();article.append(sectionBar,all);host.replaceChildren(article);
  }
  function mount(host,form,getContext,id,initial,onSwitch){
    const t=window.FCPlan.language,nav=node('div','fp-nav'),switches=node('div','fp-tabs'),book=node('div','fp-holder');
    nav.setAttribute('data-no-i18n','');
    const show=mode=>{
      form.hidden=mode!=='edit'; book.hidden=!form.hidden;
      overview.setAttribute('aria-pressed',String(form.hidden));
      edit.setAttribute('aria-pressed',String(!form.hidden));
      if(form.hidden)render(book,getContext(),id);
      onSwitch(mode);
    };
    const overview=button(t('推广方案','Plan'),()=>show('plan')),edit=button(t('编辑设置','Edit settings'),()=>show('edit'));
    switches.append(overview,edit);
    if(id!=='reports')nav.append(switches);
    nav.append(button(t('下载推广方案','Download plan'),()=>download(getContext()),'fp-primary'));
    host.prepend(nav,book);
    show(id==='reports'?'edit':initial);
  }
  return {render,markdown,download,mount};
})();
