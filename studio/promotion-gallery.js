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
  // Static feed chrome. Only the photo controls are interactive in this local preview.
  const shapes={
    live:'M8 2l4 4 4-4 M5 7h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2Z',
    search:'M20.5 20.5l-5.1-5.1 M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0Z',
    heart:'M12 21.2C9 19.1 2 14 2 8.4 2 5.2 4.2 3 7.1 3c2.4 0 4 1.4 4.9 3 1-1.6 2.7-3 5-3 3 0 5 2.3 5 5.4 0 5.5-6.9 10.8-10 12.8Z',
    comment:'M12 2C6 2 2 5.7 2 10.7c0 4.4 3.5 7.8 8.3 8.6l-.6 3.1c4.1-1.3 12.3-6.1 12.3-12C22 5.5 17.5 2 12 2ZM7 9.3a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6Zm5 0a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6Z',
    bookmark:'M5 2.5h14a1.5 1.5 0 0 1 1.5 1.5v17.2a.7.7 0 0 1-1.1.6L12 17l-7.4 4.8a.7.7 0 0 1-1.1-.6V4A1.5 1.5 0 0 1 5 2.5Z',
    share:'M14.2 2.5l8.2 7.6a1.1 1.1 0 0 1 0 1.6l-8.2 7.6a.8.8 0 0 1-1.3-.6v-3.9c-4.8 0-8.2 1.7-11.1 5.6.4-7.2 3.8-12 11.1-13V3.1a.8.8 0 0 1 1.3-.6Z',
    home:'M1.4 10.6 11 2.2a1.5 1.5 0 0 1 2 0l9.6 8.4-1.9 2.1-1.9-1.6V22h-5.5v-6.8h-2.6V22H5.2V11.1l-1.9 1.6Z',
    friends:'M15.2 8.2a3.6 3.6 0 1 1-7.2 0 3.6 3.6 0 1 1 7.2 0Z M3.4 20v-1.2c0-3.4 3.8-5.4 8.1-5.4s8.1 2 8.1 5.4V20 M18 4.9c3.7.7 4.3 5 .9 6.6 M20 14.2c1.8.6 3 1.8 3.4 3.2',
    inbox:'M3.1 3.6h17.8v13.8h-5.3L12 21l-3.6-3.6H3.1Z M7.5 9.5h9',
    profile:'M16.2 7a4.2 4.2 0 1 1-8.4 0 4.2 4.2 0 1 1 8.4 0Z M3.8 21.1v-1.6c0-3.6 3.7-5.9 8.2-5.9s8.2 2.3 8.2 5.9v1.6Z',
    note:'M13.1 2.5v11.2a4.8 4.8 0 1 1-2.3-4.1v3.1a2.1 2.1 0 1 0 0 2V2.5Zm0 0h2.4c.3 2.9 2 4.6 5 4.9V10c-2.1-.1-3.8-.8-5-2.1v7.4h-2.4Z'
  };
  function glyph(name,outline=false) {
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 24 24'); svg.setAttribute('aria-hidden','true'); svg.setAttribute('focusable','false');
    const path=document.createElementNS('http://www.w3.org/2000/svg','path'); path.setAttribute('d',shapes[name]);
    path.setAttribute('fill',outline?'none':'currentColor'); path.setAttribute('fill-rule','evenodd');
    if(outline){path.setAttribute('stroke','currentColor');path.setAttribute('stroke-width','1.9');path.setAttribute('stroke-linecap','round');path.setAttribute('stroke-linejoin','round')}
    svg.append(path); return svg;
  }
  function chrome(cls) {
    const n=el('div',cls); n.setAttribute('aria-hidden','true');return n;
  }
  function feedHeader() {
    const bar=chrome('fc-feed-header'), live=el('span','fc-feed-live');
    live.append(glyph('live',true),el('span','','LIVE'));
    const tabs=el('span','fc-feed-streams');
    tabs.append(el('span','','Following'),el('span','','Shop'),el('strong','fc-feed-current','For You'));
    bar.append(live,tabs,glyph('search',true));return bar;
  }
  function feedRail(publisher) {
    const rail=chrome('fc-feed-rail'),avatar=el('span','fc-feed-avatar',Array.from(publisher||'Shop')[0].toUpperCase());
    avatar.append(el('span','fc-feed-follow','+'));rail.append(avatar);
    for(const name of ['heart','comment','bookmark','share'])rail.append(glyph(name));
    const disc=el('span','fc-feed-disc');disc.append(glyph('note'));rail.append(disc);
    return rail;
  }
  function feedFooter() {
    const nav=chrome('fc-feed-nav');
    for(const [name,label] of [['home','Home'],['friends','Friends'],['create',''],['inbox','Inbox'],['profile','Profile']]){
      const item=el('span','fc-feed-nav-item');
      if(name==='create')item.append(el('b','fc-feed-create','+'));
      else item.append(glyph(name,name!=='home'),el('span','',label));
      nav.append(item);
    }
    return nav;
  }
  function photoPost(data) {
    const post=el('div','fc-photo-post');
    // The workbench can be translated; this is the US shopper's view.
    post.lang='en-US'; post.dir='ltr';
    if(data.post?.shortTitle) {
      const shop=el('div','fc-post-shop'), icon=el('span','fc-post-shop-icon');
      icon.setAttribute('aria-hidden','true'); shop.title=data.post.fullTitle;
      shop.append(icon,el('span','fc-post-shop-name','Shop · '+data.post.shortTitle)); post.append(shop);
    }
    const byline=el('p','fc-post-byline'), publisher=el('strong','fc-post-publisher',data.publisher||'Shop');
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
    const screen=el('div','fc-feed-screen'), feed=el('div','fc-feed-body');
    screen.lang='en-US';screen.dir='ltr';
    const viewport=el('div','fc-card-window'), track=el('div','fc-card-track');
    deck.setAttribute('role','group'); deck.setAttribute('aria-roledescription',t('轮播图','carousel'));
    deck.setAttribute('aria-label',t('TikTok Shop 图文','TikTok Shop photos'));
    viewport.tabIndex=0; viewport.setAttribute('role','group');
    viewport.setAttribute('aria-label',t('左右滑动或按左右方向键翻页','Swipe or use the left and right arrow keys'));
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
    viewport.append(track);meta.append(dots);
    feed.append(viewport,meta,photoPost(data),feedRail(data.publisher),count);
    screen.append(feedHeader(),feed,feedFooter());
    layout.append(prev,screen,next);deck.append(layout);panel.append(deck);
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
  return {cards,aplus,feedHeader,feedRail,feedFooter};
};
