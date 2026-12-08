/* Local, read-only media viewers for the promotion tree. No page navigation or generation. */
'use strict';
window.FCPromotionGallery = ({el, button, t, readError}) => {
  function image(item, cls) {
    const img=el('img',cls);
    img.alt=item.copy.map(([title,body])=>title+' — '+body).join(' · ');
    img.lang='en'; img.draggable=false; img.decoding='async';
    img.width=item.width; img.height=item.height;
    img.addEventListener('error',()=>img.replaceWith(readError()),{once:true});
    img.src=item.src; return img;
  }
  function control(label,cls) {
    const b=button(label); b.className=cls; return b;
  }
  function iconControl(label,cls) {
    const b=control('',cls); b.setAttribute('aria-label',label); return b;
  }
  function photoPost(data) {
    const post=el('div','fc-photo-post');
    // The workbench can be translated; this is the US shopper's view.
    post.lang='en-US'; post.dir='ltr';
    if(data.post) {
      const shop=el('div','fc-post-shop'), icon=el('span','fc-post-shop-icon');
      icon.setAttribute('aria-hidden','true'); shop.title=data.post.fullTitle;
      shop.append(icon,el('span','fc-post-shop-name','Shop · '+data.post.shortTitle)); post.append(shop);
    }
    const byline=el('p','fc-post-byline'), publisher=el('strong','fc-post-publisher','FlowCommerce Demo');
    byline.append(publisher,el('span','fc-post-type','Photo'));
    const copy=el('p','fc-result-caption');
    copy.append(el('span','fc-post-copy',data.caption));
    if(data.post?.tags?.length) {
      const tags=el('span','fc-post-tags');
      data.post.tags.forEach((tag,i)=>{
        if(i)tags.append(document.createTextNode(' '));
        tags.append(el('span','fc-post-tag',tag));
      });
      copy.append(document.createTextNode(' '),tags);
    }
    post.append(byline,copy);
    return post;
  }
  function cards(panel,data,state) {
    const items=data.cards, last=items.length-1;
    const deck=el('div','fc-result-deck'), layout=el('div','fc-card-layout');
    const viewport=el('div','fc-card-window'), track=el('div','fc-card-track');
    deck.setAttribute('role','group'); deck.setAttribute('aria-roledescription',t('轮播图','carousel'));
    deck.setAttribute('aria-label',t('TikTok Shop 图文','TikTok Shop photos'));
    viewport.tabIndex=0; viewport.setAttribute('role','group');
    viewport.setAttribute('aria-label',t('左右滑动或按左右方向键翻页','Swipe or use the left and right arrow keys'));
    viewport.style.aspectRatio=items[0].width+' / '+items[0].height;
    const meta=el('div','fc-card-meta'), dots=el('div','fc-card-dots'), count=el('span','fc-card-count');
    count.setAttribute('role','status'); count.setAttribute('aria-atomic','true');
    const prev=iconControl(t('上一张','Previous'),'fc-card-arrow fc-card-prev');
    const next=iconControl(t('下一张','Next'),'fc-card-arrow fc-card-next');
    const frames=[],steps=[];
    items.forEach((item,i)=>{
      const frame=el('div','fc-card-slide'); frame.append(image(item,'fc-result-card-image')); frames.push(frame); track.append(frame);
      const d=iconControl(t('查看第 '+(i+1)+' 张','Show image '+(i+1)),'fc-card-dot'); steps.push(d);dots.append(d);
      d.onclick=()=>show(i);
    });
    viewport.append(track); meta.append(dots,count);
    layout.append(viewport,prev,meta,next,photoPost(data)); deck.append(layout); panel.append(deck);
    // All slides keep their own space. A turn only translates this strip.
    function show(i) {
      state.slide=Math.max(0,Math.min(last,i));
      track.classList.remove('is-dragging');
      track.style.transform='translate3d('+(-100*state.slide)+'%,0,0)';
      frames.forEach((f,j)=>{
        f.setAttribute('aria-hidden',String(j!==state.slide));
        if(j===state.slide) steps[j].setAttribute('aria-current','true'); else steps[j].removeAttribute('aria-current');
      });
      prev.setAttribute('aria-disabled',String(state.slide===0)); next.setAttribute('aria-disabled',String(state.slide===last));
      count.textContent=(state.slide+1)+' / '+items.length;
    }
    prev.onclick=()=>{if(state.slide>0)show(state.slide-1)};
    next.onclick=()=>{if(state.slide<last)show(state.slide+1)};
    deck.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||e.shiftKey)return;
      const dest={ArrowLeft:state.slide-1,ArrowRight:state.slide+1}[e.key];
      if(typeof dest==='number'){e.preventDefault();e.stopPropagation();show(dest)}
    });
    // Touch and wheel scrolling belong to the browser. A mouse can also grab the photo to pan the page.
    let drag=null;
    function releasePointer(id) {
      if(viewport.hasPointerCapture(id)) viewport.releasePointerCapture(id);
    }
    function reset() {
      if(!drag)return;
      const {id,axis}=drag; drag=null; releasePointer(id);
      if(axis==='x')show(state.slide);
    }
    viewport.addEventListener('pointerdown',e=>{
      if(!e.isPrimary){if(e.pointerType!=='mouse')reset();return}
      if(drag || e.button!==0)return;
      const rect=viewport.getBoundingClientRect(); if(!rect.width)return;
      if(e.pointerType==='mouse'){e.preventDefault();viewport.focus({preventScroll:true})}
      drag={id:e.pointerId,x:e.clientX,y:e.clientY,width:rect.width,axis:null,samples:[[e.timeStamp,e.clientX]]};
    });
    viewport.addEventListener('pointermove',e=>{
      const g=drag;if(!g || e.pointerId!==g.id)return;
      const dx=e.clientX-g.x,dy=e.clientY-g.y;
      if(!g.axis){
        const x=Math.abs(dx),y=Math.abs(dy);
        if(x>=8 && x>y*1.35){
          g.axis='x';
          g.base=track.getBoundingClientRect().left-viewport.getBoundingClientRect().left;
          track.classList.add('is-dragging');
        }else if(y>=8){
          if(e.pointerType!=='mouse'){reset();return}
          g.scroller=document.querySelector('#content')||document.scrollingElement;
          if(!g.scroller){reset();return}
          g.axis='y';g.top=g.scroller.scrollTop;
        }else return;
        viewport.setPointerCapture(e.pointerId);
      }
      if(g.axis==='y'){g.scroller.scrollTop=g.top-dy;return}
      // Resist pulling beyond either end. Do not wrap to another product or scroll the document.
      const raw=g.base+dx, min=-last*g.width, limit=Math.max(min,Math.min(0,raw)), extra=raw-limit;
      const offset=limit+extra*.3/(1+Math.abs(extra)/g.width);
      track.style.transform='translate3d('+offset+'px,0,0)';
      g.samples.push([e.timeStamp,e.clientX]);
      while(g.samples.length>2 && g.samples[1][0]<e.timeStamp-100)g.samples.shift();
    });
    viewport.addEventListener('pointerup',e=>{
      const g=drag;if(!g || e.pointerId!==g.id)return;
      drag=null;releasePointer(g.id);
      if(g.axis==='y'){g.scroller.scrollTop=g.top-(e.clientY-g.y);return}
      if(g.axis!=='x')return;
      const dx=e.clientX-g.x, recent=g.samples.find(([when])=>e.timeStamp-when<=120);
      const speed=recent?(e.clientX-recent[1])/Math.max(1,e.timeStamp-recent[0]):0;
      const flick=Math.abs(dx)>=16 && Math.sign(speed)===Math.sign(dx) && Math.abs(speed)>=.45;
      const step=flick || Math.abs(dx)>=Math.min(g.width*.22,96) ? -Math.sign(dx):0;
      show(state.slide+step);
    });
    viewport.addEventListener('pointerleave',e=>{
      if(e.pointerType==='mouse' && e.pointerId===drag?.id && !drag.axis)reset();
    });
    for(const name of ['pointercancel','lostpointercapture'])viewport.addEventListener(name,e=>{if(e.pointerId===drag?.id)reset()});
    deck.addEventListener('click',e=>e.stopPropagation());
    show(state.slide || 0);
  }

  function aplus(panel,data) {
    const page=el('article','fc-result-aplus');
    page.setAttribute('aria-label',t('A+ 商品详情','A+ product detail'));
    const hint=el('p','fc-aplus-hint',t('点按图片可放大','Select an image to enlarge it'));
    panel.append(hint,page);
    let dismiss=null;
    data.aplus.forEach((item,i)=>{
      const label=t('放大第 '+(i+1)+' 张图','Enlarge image '+(i+1));
      const tile=control('','fc-aplus-tile');
      tile.setAttribute('aria-label',label+' · '+item.copy.map(([title])=>title).join(' · '));
      tile.setAttribute('aria-haspopup','dialog'); tile.append(image(item,'fc-result-aplus-image'));
      tile.onclick=e=>{e.stopPropagation();openImage(tile,item,i)};
      page.append(tile);
    });

    function openImage(tile,item,i) {
      if(dismiss)return;
      const scroller=document.querySelector('#content')||document.scrollingElement;
      const x=scroller.scrollLeft, y=scroller.scrollTop, overflow=scroller.style.overflowY;
      const dialog=el('dialog','fc-detail-dialog'), sheet=el('div','fc-detail-sheet');
      const bar=el('div','fc-detail-bar'), title=el('h3','fc-detail-title','Amazon A+ · '+(i+1)+' / '+data.aplus.length);
      title.id='fc-detail-title'; dialog.setAttribute('aria-labelledby',title.id);
      const zoom=control(t('原始尺寸','Actual size'),'fc-detail-action'), close=control(t('关闭','Close'),'fc-detail-action fc-detail-close');
      zoom.setAttribute('aria-pressed','false'); close.autofocus=true;
      const frame=el('div','fc-detail-frame'), img=image(item,'fc-detail-image');
      frame.append(img);bar.append(title,zoom,close);sheet.append(bar,frame);dialog.append(sheet);
      function toggle() {
        const big=frame.classList.toggle('is-original');
        zoom.setAttribute('aria-pressed',String(big));
        zoom.textContent=big?t('适应屏幕','Fit to screen'):t('原始尺寸','Actual size');
        frame.scrollTop=0;frame.scrollLeft=0;
      }
      zoom.onclick=toggle;img.onclick=toggle;
      function end(restore=true) {
        if(!dismiss)return; dismiss=null;
        if(dialog.open)dialog.close(); dialog.remove(); scroller.style.overflowY=overflow;
        if(restore && tile.isConnected) {
          tile.focus({preventScroll:true}); scroller.scrollTo({left:x,top:y,behavior:'instant'});
        }
      }
      dismiss=end;
      close.onclick=()=>end();
      dialog.addEventListener('cancel',e=>{e.preventDefault();end()});
      dialog.addEventListener('close',()=>{if(dismiss===end)end()},{once:true});
      dialog.addEventListener('click',e=>{e.stopPropagation();if(e.target===dialog)end()});
      panel.append(dialog); scroller.style.overflowY='hidden';
      dialog.showModal();close.focus({preventScroll:true});
    }
    return ()=>dismiss?.(false);
  }
  return {cards,aplus};
};
