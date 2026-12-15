// Local placement simulations. Consume the same identity-checked media and
// revision as the plan view. No embed, platform request or publish operation.
window.FCCampaignScreen = (() => {
  'use strict';
  const t = (zh,en) => window.FCStoreListings.text(zh,en);
  function el(tag,cls='',text='') {
    const node = document.createElement(tag);
    node.className = cls;
    node.textContent = text;
    return node;
  }
  function button(label,cls,fn) {
    const b = el('button',cls,label);
    b.type = 'button';
    b.onclick = fn;
    return b;
  }
  function photo(src, title) {
    const image = el('img','cs-product');
    image.alt = title;
    image.src = src;
    image.decoding = 'async';
    return image;
  }
  function shopper(product,info,method,settings,media) {
    const sample = window.FCPromotionExamples?.[product.id];
    const us = (window.Integration.bridge.a?.current?.().market || 'US') === 'US';
    const example = us && product.original && Number.isInteger(product.n) &&
      sample?.n === product.n && sample.original === product.original ? sample : null;
    const entry = info.placements?.[method.id] || {};
    const saved = us && (example || product.id==='demo-fieldwork') && window.FCPlan?.read(product,method.channel==='tiktok');
    const price = Number(info.price || (saved?.stored ? saved.price : product.price));
    const listing = saved?.draft?.w130?.res?.copy;
    const plan = settings?.plan;
    // Only public text belongs on the simulated screen. Do not surface a
    // campaign name, cost, confidential notes, invitations or audience brief.
    const post = method.id==='tt-own' ? plan?.calendar?.entries?.[0] : null;
    const caption = entry.copy || settings?.shots?.find(s=>s?.caption)?.caption ||
      settings?.rows?.find(r=>r?.t)?.t || post?.hook || info.headline ||
      example?.caption || product.facts?.hook || '';
    const title = entry.title || listing?.title || example?.post?.shortTitle || product.facts?.en || product.name;
    const creator = method.id==='tt-creator' && plan?.people?.find?.(p=>p?.chosen)?.handle;
    return {
      title,caption,fullTitle:entry.title || listing?.title || example?.post?.fullTitle || title,
      image:window.FCCardImage(window.Integration.bridge.b.image(product)),
      publisher:creator || product.brand || window.FCStoreListings.currentStore(),
      price:price>0 && Number.isFinite(price) ? '$'+price.toFixed(2) : '',
      query:plan?.mode==='keyword' && typeof plan.terms==='string' && plan.terms.trim().split(/[\n,，]/)[0] || title,
      hero:media[0], media, example
    };
  }

  function feed(panel,data,method) {
    const gallery = window.FCPromotionGallery({el,t});
    const screen = el('div','fc-feed-screen cs-feed');
    screen.lang = 'en';
    const media = data.media.length ? data.media : [photo(data.image,data.title)];
    const story = el('div','cs-story');
    const title = el('strong','cs-handle',data.publisher);
    const ad = method.id==='tt-ads', creator = method.id==='tt-creator';
    if (ad || creator) title.append(el('span','cs-ad',ad?'Sponsored':'Paid partnership'));
    const identity=el('div','cs-author');
    const avatar=el('span','cs-web cs-initial',Array.from(data.publisher || '')[0]?.toUpperCase());
    avatar.setAttribute('aria-hidden','true');
    identity.append(avatar,title,el('strong','cs-web cs-network','TikTok'));
    const rail=gallery.feedRail();
    story.append(identity,el('span','cs-caption',data.caption));
    if (data.example?.post?.tags?.length) story.append(el('span','cs-web cs-tags',data.example.post.tags.join('  ')));
    story.append(rail);
    const shop = button('','cs-shop',()=>{
      screen.querySelector('video')?.pause();
      const item = el('div','cs-item');
      const back = button('‹  '+t('返回信息流','Back to feed'),'cs-back',()=>{item.remove();shop.focus({preventScroll:true});});
      item.append(back,photo(data.image,data.title),el('strong','',data.fullTitle),el('b','',data.price),el('p','',data.caption));
      screen.append(item);
      back.focus({preventScroll:true});
    });
    shop.title=data.title;
    const offer=el('span','cs-web cs-offer');
    const description=el('span');
    description.append(el('strong','',data.title));
    if (data.price) description.append(el('span','cs-offer-price',data.price));
    offer.append(photo(data.image,''),description);
    shop.append(el('span','cs-phone-label',(ad?'Shop now':'Shop')+'  ·  '+data.title),offer,
      el('span','cs-web cs-visit','Shop now  ›'));
    story.append(shop);
    const stage = el('div','cs-frame');
    screen.append(stage,gallery.feedHeader(),story,gallery.feedFooter());
    const hero = media[0];
    if (hero.tagName==='VIDEO') {
      hero.controls=false;
      hero.muted=true;
      hero.loop=true;
      const play = button('','cs-play',async()=>{
        if (hero.paused) {
          try { await hero.play(); } catch { play.textContent=t('重试播放','Retry'); }
        } else hero.pause();
      });
      function sync() {
        play.classList.toggle('cs-running',!hero.paused);
        play.setAttribute('aria-label',(hero.paused?t('播放','Play'):t('暂停','Pause'))+' · '+data.title);
      }
      hero.addEventListener('play',sync);
      hero.addEventListener('pause',sync);
      hero.addEventListener('error',()=>play.remove(),{once:true});
      sync();
      const sound = button('','cs-sound',()=>{hero.muted=!hero.muted;updateSound()});
      function updateSound(){
        sound.textContent=hero.muted?t('开启声音','Unmute'):t('静音','Mute');
        sound.setAttribute('aria-label',sound.textContent+' · '+data.title);
      }
      updateSound();
      hero.addEventListener('volumechange',updateSound);
      stage.append(hero,play);
      screen.append(sound);
    } else {
      stage.append(hero);
      if (media.length>1) {
        let pos=0;
        const turn = delta=>{
          pos=Math.max(0,Math.min(pos+delta,media.length-1));
          prev.disabled=pos===0;
          next.disabled=pos===media.length-1;
          count.textContent=(pos+1)+' / '+media.length;
          stage.replaceChildren(media[pos]);
        };
        const prev=button('‹','cs-prev',()=>turn(-1)),next=button('›','cs-next',()=>turn(1));
        prev.setAttribute('aria-label',t('上一张','Previous image'));
        next.setAttribute('aria-label',t('下一张','Next image'));
        const count=el('span','cs-count');
        count.setAttribute('aria-live','polite');
        screen.onkeydown=e=>{
          if (e.key==='ArrowLeft' || e.key==='ArrowRight') {e.preventDefault();turn(e.key==='ArrowLeft'?-1:1);}
        };
        screen.append(prev,count,next);
        turn(0);
      }
    }
    panel.append(screen);
  }

  function storefront(panel,data,method,settings) {
    const screen = el('div','cs-store');
    screen.lang = 'en';
    const search = el('div','cs-search');
    search.append(el('strong','','amazon'),el('span','',method.id==='am-ads'?data.query:'Search Amazon'),el('i','','⌕'));
    screen.append(search);
    const body = el('div','cs-store-body');
    const fallback = method.id==='am-ads' || !data.hero;
    if (fallback) {
      const original=photo(data.image,data.fullTitle);
      original.className='cs-fallback';
      screen.append(original);
    }
    function detail(fromSearch=false) {
      body.replaceChildren();
      if (fromSearch) {
        const back=button('‹  Back to results','cs-results',()=>{listing();body.querySelector('button').focus({preventScroll:true})});
        body.append(back);
        back.focus({preventScroll:true});
      }
      const info = el('div','cs-productline');
      const words = el('div');
      words.append(el('strong','',data.fullTitle),el('p','cs-brand',data.publisher),el('b','cs-price',data.price));
      info.append(photo(data.image,data.title),words);
      body.append(info);
      if (method.id==='am-video' && data.hero) {
        body.append(el('strong','cs-label','Product video'),data.hero);
        if (data.caption) body.append(el('p','cs-description',data.caption));
      } else {
        body.append(el('strong','cs-label','Product Description'));
        if (data.caption) body.append(el('p','cs-description',data.caption));
        if (method.id==='am-aplus') {
          if (settings?.rows) {
            for (const row of settings.rows) {
              if (row?.t) body.append(el('strong','cs-row',row.t));
              if (row?.b) body.append(el('p','cs-description',row.b));
            }
          }
          for (const image of data.media) body.append(image);
        }
      }
    }
    function listing() {
      const ad=button('','cs-sponsored',()=>detail(true));
      const info=el('div','cs-adcopy');
      info.append(el('span','cs-sponsored-label','Sponsored'),el('strong','',data.fullTitle),el('b','cs-price',data.price));
      if(data.caption) info.append(el('p','cs-description',data.caption));
      info.append(el('span','cs-link','View product  ›'));
      ad.append(photo(data.image,data.title),info);
      body.replaceChildren(el('strong','cs-label','Results'),ad);
    }
    screen.append(body);
    if (method.id==='am-ads') listing(); else detail();
    panel.append(screen);
  }

  function render(panel,opts) {
    const {product,method,info={},settings} = opts;
    const isFeed = method.channel==='tiktok';
    // A strategy or creator brief does not itself contain a finished video.
    // A sample clip illustrates the placement only, never a creator endorsement.
    const useVideo = ['tt-own','tt-ads','tt-creator'].includes(method.id);
    const source = el('div');
    const show=(asset,current)=>{
      const media = [...asset?.querySelectorAll('.cm-media') || []];
      const data = shopper(product,info,method,settings,media);
      if (current?.caption&&!info.placements?.[method.id]?.copy) data.caption=current.caption;
      const note = !media.length && useVideo ? t('仅商品图，暂无成品','Product image only · No finished creative') : '';
      const placement = isFeed ? (useVideo?t('信息流示意','Illustrative feed'):t('信息流','Feed'))
        : method.id==='am-ads'?t('搜索结果','Search results'):t('商品详情','Product page');
      const status = [placement,info.placements?.[method.id] && t('已修改文案','Edited copy')].filter(Boolean);
      panel.replaceChildren();
      if (isFeed) feed(panel,data,method);
      else storefront(panel,data,method,current?undefined:settings);
      const sourceNote=el('small','cs-source');
      sourceNote.append(el('span','cs-mock-note',status.join(' · ')),el('span','cs-asset-note',note));
      panel.append(sourceNote);
    };
    const cleanup = window.FCCampaignMaterials.render(source,useVideo
      ? {...opts,method:{id:'tt-video'},settings:undefined} : {...opts,onMedia:show});
    const asset = [...source.querySelectorAll('section.cm-material')].find(s=>s.querySelector('.cm-media'));
    show(asset);
    return cleanup;
  }
  return {render};
})();
