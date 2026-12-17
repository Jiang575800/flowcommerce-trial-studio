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
  function followUpReader(section,t){
    const layout=node('div','fp-follow'),list=node('div','fp-follow-steps'),panels=node('div','fp-follow-panels');
    list.setAttribute('role','group');
    list.setAttribute('aria-label',section.title);
    const select=index=>{
      Array.from(list.children).forEach((step,i)=>{
        step.setAttribute('aria-pressed',String(index===i));
        panels.children[i].hidden=index!==i;
      });
    };
    section.copies.forEach((item,i)=>{
      const step=button('',()=>select(i),'fp-follow-step');
      const number=node('span','',String(i+1).padStart(2,'0'));
      number.setAttribute('aria-hidden','true');
      step.append(number,node('span','',item.label));
      const panel=node('div','fp-follow-panel');
      panel.append(node('p','fp-follow-hint',item.hint));
      panel.append(item.text?copyBlock(item,t):node('p','',t('这份文案已留空，可在编辑时恢复底稿。','This message is blank. Restore its draft in Edit.')));
      list.append(step);panels.append(panel);
    });
    layout.append(list,panels);select(0);
    return layout;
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
    if(preview){
      const full=button(t('完整方案','Full plan'),()=>{
        const wrap=node('div','fp-holder');
        wrap.append(button(t('返回本节','Current section'),()=>render(host,c,id,{preview:true}),'fp-return'),
          button(t('下载推广方案','Download plan'),()=>download(c),'fp-primary'));
        appendAll(wrap,c);
        host.replaceChildren(wrap);
      });
      head.append(full,button(t('下载推广方案','Download plan'),()=>download(c),'fp-primary'));
    }
    article.append(head);
    if(doc.stats.length){
      const stats=node('dl','fp-stats');
      for(const [label,value] of doc.stats){
        const pair=node('div');pair.append(node('dt','',label),node('dd','',value));stats.append(pair);
      }
      article.append(stats);
    }
    const all=node('div','fp-sections');
    doc.sections.forEach((section,i)=>{
      const box=node('section','fp-chapter'),summary=node('h4');
      summary.append(node('span','fp-num',String(i+1).padStart(2,'0')),node('span','fp-sub',section.title));
      const content=node('div','fp-content');
      for(const p of section.paragraphs||[])if(p)content.append(node('p','',p));
      if(section.rows?.length)content.append(table(section));
      if(section.followUp)content.append(followUpReader(section,t));
      else for(const part of section.copies||[])if(part.text)content.append(copyBlock(part,t));
      box.append(summary,content);all.append(box);
    });
    article.append(all);host.replaceChildren(article);
  }
  function appendAll(wrap,c){
    for(const section of ids){
      const part=node('div');render(part,c,section);wrap.append(part);
    }
  }
  function actions(c,id,showEditor){
    const {t}=c,nav=node('div','fp-nav'),book=node('div','fp-holder');
    nav.dataset.noI18n='';
    const controls=node('div','fp-tabs');
    const edit=button(t('编辑','Edit'),showEditor);
    edit.dataset.planEdit='';
    const complete=button(t('完整方案','Full plan'),()=>{
      const full=complete.getAttribute('aria-pressed')!=='true';
      complete.setAttribute('aria-pressed',String(full));
      complete.textContent=full?t('返回本节','Current section'):t('完整方案','Full plan');
      if(!full)return render(book,c,id);
      book.replaceChildren();
      appendAll(book,c);
    });
    controls.append(edit);
    if(id==='creators'&&c.singleCreator&&c.selected.length&&!c.cc){
      controls.append(button(t('跟进文案','Follow-ups'),()=>{
        const target=book.querySelector('.fp-follow');
        if(!target)return;
        target.querySelector('[aria-pressed=true]').focus({preventScroll:true});
        target.closest('.fp-chapter').scrollIntoView({block:'center'});
      }));
    }
    controls.append(complete);
    nav.append(controls,button(t('下载推广方案','Download plan'),()=>download(c),'fp-primary'));
    render(book,c,id);
    return [nav,book];
  }
  function mount(host,c,id,edit,save,cancel){
    if(!save){host.replaceChildren(...actions(c,id,edit));return}
    const {t}=c,nav=node('div','fp-nav');
    nav.dataset.noI18n='';
    const commit=button(t('保存','Save'),save,'fp-primary');
    commit.dataset.planSave='';
    const discard=button(t('取消','Cancel'),cancel);
    discard.dataset.planCancel='';
    nav.append(discard);
    const first=host.querySelector('.fp-follow-edit');
    if(id==='creators'&&first)nav.append(button(t('跟进文案','Follow-ups'),()=>{
      first.open=true;
      first.querySelector('summary').focus({preventScroll:true});
      first.closest('.fp-follow-editor').scrollIntoView({block:'center'});
    }));
    nav.append(commit);
    host.prepend(nav);
    for(const box of host.querySelectorAll('.p14-fold'))box.open=true;
  }
  return {render,markdown,download,mount};
})();
