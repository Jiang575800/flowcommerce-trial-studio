// The product record stays in the catalogue. Only resolve media for the open drawer.
(() => {
  'use strict';
  const ui = () => window.FCCompetitorUI;
  function timeNote(item) {
    const {t} = ui();
    if (!item.date) return '';
    const parts = [t('记录日期 ','Recorded ')+item.date];
    function relative(value) {
      if (!value) return '';
      const known = {
        today:['记录当天','the same day'],yesterday:['记录前一天','the previous day'],
        'last month':['记录日的上个月','the previous month'],'last week':['记录日的前一周','the previous week'],'上周':['记录日的前一周','the previous week']
      };
      if (known[value]) return t(...known[value]);
      const match = value.match(/^(\d+)\s*(days?|weeks?|months?|天|周|个月)\s*(?:ago|前)$/i);
      if (!match) return '';
      const [,n,unit] = match;
      const [zh,en] = /day|天/.test(unit) ? ['天','day'] : /week|周/.test(unit) ? ['周','week'] : ['个月','month'];
      return t('记录日前 '+n+' '+zh,n+' '+en+(n==='1'?'':'s')+' earlier');
    }
    const sales = relative(item.age), detail = relative(item.ref.detailSnapshotAge);
    if (sales) parts.push(t('销量统计于','Sales recorded ')+sales);
    if (detail && sales!==detail) parts.push(t('商品资料更新于','Details updated ')+detail);
    return parts.join(' · ');
  }

  function zoom(root,trigger,url,label) {
    const {dialog,button,make,t} = ui();
    const {panel,body} = dialog(root,trigger,'cmp-zoom',t('图片预览','Image preview'));
    const large = make('img');
    large.src = url;
    large.alt = label;
    const toggle = button('cmp-enlarge','',()=>{
      const on = toggle.classList.toggle('is-zoomed');
      toggle.setAttribute('aria-pressed',String(on));
      toggle.setAttribute('aria-label',on ? t('缩小','Zoom out') : t('放大','Zoom in'));
      if (!on) body.scrollTo(0,0);
    });
    toggle.setAttribute('aria-label',t('放大','Zoom in'));
    toggle.setAttribute('aria-pressed','false');
    toggle.append(large);
    body.append(toggle);
    panel.showModal();
  }

  function gallery(panel,body,item,scope) {
    const {make,button,t} = ui();
    const pictures = item.pictures.map(scope.src).filter(Boolean);
    const videos = scope.videos?.(item.ref) || [];
    if (!pictures.length && !videos.length) return;
    const stage = make('div','cmp-stage');
    const thumbs = make('div','cmp-thumbs');
    const clips = make('div','cmp-clips');
    const options = [];
    const select = control=>{
      stage.querySelector('video')?.pause();
      stage.replaceChildren();
      options.forEach(b=>b.setAttribute('aria-pressed',String(b===control)));
    };
    const photo = button('cmp-photo','',()=>zoom(panel,photo,main.src,main.alt));
    const main = make('img');
    photo.setAttribute('aria-label',t('放大商品图片','Enlarge product image'));
    photo.append(main,make('span','','⤢'));
    pictures.forEach((url,i)=>{
      const label = t('商品图片 ','Product image ')+(i+1);
      const thumb = button('cmp-thumb','',()=>{
        select(thumb);
        main.alt = label;
        main.src = url;
        stage.append(photo);
      });
      const img = make('img');
      img.alt = label;
      img.onerror = ()=>{
        thumb.hidden = true;
        if (thumb.getAttribute('aria-pressed')==='true') {
          const next = options.find(b=>!b.hidden && b.classList.contains('cmp-thumb'));
          if (next) next.click();
          else stage.replaceChildren(make('span','cmp-missing',t('暂无图片','No image')));
        }
      };
      img.src = url;
      thumb.append(img);
      options.push(thumb);
      thumbs.append(thumb);
    });
    if (videos.length) clips.append(make('span','',t('商品视频','Product videos')));
    videos.forEach(({url,title,poster,duration},i)=>{
      const play = button('cmp-clip','▶ '+(i+1)+(duration?' · '+duration:''),()=>{
        select(play);
        const video = make('video');
        video.controls = true;
        video.playsInline = true;
        video.preload = 'none';
        video.setAttribute('aria-label',title);
        if (poster) video.poster = poster;
        video.onerror = ()=>{
          const message = make('p','cmp-error',t('视频加载失败。','Could not load this video.'));
          message.setAttribute('role','alert');
          message.append(button('cmp-retry',t('重试','Retry'),()=>play.click()));
          stage.replaceChildren(message);
        };
        video.src = url;
        stage.append(video);
        video.play().catch(()=>{}); // Playback may require another gesture on mobile.
      });
      play.title = title;
      play.setAttribute('aria-label',t('播放商品视频 ','Play product video ')+(i+1)+' · '+title);
      options.push(play);
      clips.append(play);
    });
    body.append(stage);
    if (pictures.length>1 || pictures.length && videos.length) body.append(thumbs);
    if (videos.length) body.append(clips);
    if (pictures.length) options[0].click();
    else stage.append(make('span','',t('请选择商品视频','Choose a product video')));
  }

  function content(panel,body,item,scope,name) {
    const {make,t} = ui();
    const {ref,detail,facts} = item;
    const text = value=>ref.manual ? value : t(value,value);
    const usable = value=>typeof value==='string' && /[\p{L}\p{N}]/u.test(value);
    const fold = (label,nodes,open=false)=>{
      if (!nodes.length) return;
      const section = make('details','cmp-section');
      section.open = open;
      section.append(make('summary','',label),...nodes);
      body.append(section);
    };
    if (item.title && item.title!==name) {
      body.append(make('h4','',t('商品标题','Product title')),make('p','',item.title));
    }
    const points = [detail.highlights,...(detail.bullets || []),ref.bullet,ref.highlights].flat()
      .filter(point=>usable(point) && !item.title.includes(point));
    if (points.length) {
      const list = make('ul');
      for (const point of new Set(points)) list.append(make('li','',text(point)));
      fold(t('核心卖点','Key features'),[list]);
    }
    const description = detail.description || ref.description;
    if (usable(description) && /\p{L}/u.test(description) && ![item.title,item.seller].includes(description)) {
      fold(t('商品描述','Description'),[make('p','',text(description))]);
    }
    // Keep actual product properties. Dates, snapshot annotations and metrics have separate roles.
    const specs = make('dl','cmp-specs');
    const attributes = {...facts,...detail.top,...detail.spec};
    for (const spec of ref.specs || []) {
      const [key,...rest] = spec.split(' · ');
      if (rest.length) attributes[key]=rest.join(' · ');
    }
    for (const [key,value] of Object.entries(attributes)) {
      if (!/^[A-Za-z]/.test(key) || /^(ASIN|Item Highlight|Customer Reviews|Best Sellers Rank)$/i.test(key) ||
          !usable(value) || /^(n\/a|none|unknown|not available)$/i.test(value.trim()) ||
          (key==='Brand' && value===item.seller)) continue;
      specs.append(make('dt','',key),make('dd','',value));
    }
    if (ref.variants) {
      const variants = ref.variants.replace(/[；;]图中为款式示例$/,'');
      if (variants) specs.append(make('dt','',t('可选款式','Variants')),make('dd','',text(variants)));
    }
    if (ref.rank) specs.append(make('dt','',t('类目排名','Category rank')),make('dd','','#'+ref.rank));
    fold(t('商品规格','Specifications'),specs.children.length ? [specs] : []);
    const modules = [];
    for (const block of detail.modules || []) {
      for (const id of block.pics || []) {
        const url = scope.src(id);
        if (!url) continue;
        const image = make('img');
        image.loading = 'lazy';
        image.alt = t('A+ 图文','A+ content');
        const control = ui().button('cmp-aplus','',()=>zoom(panel,control,url,image.alt));
        image.onerror = ()=>control.remove();
        image.src = url;
        control.append(image);
        modules.push(control);
      }
      for (const line of (block.text || []).filter(usable)) modules.push(make('p','',line));
    }
    if (scope.platform==='amazon') fold(t('A+ 图文','A+ content'),modules);
    const reviews = [];
    if (detail.reviewSummary) reviews.push(make('p','',detail.reviewSummary));
    if (detail.topics?.length) {
      reviews.push(make('small','',t('一条评价可涉及多个主题。','A review may mention multiple topics.')));
      for (const topic of detail.topics) {
        const counts = [[topic.mentions,t('次提及','mentions')],[topic.positive,t('次正面','positive')],[topic.negative,t('次负面','negative')]];
        reviews.push(make('strong','',topic.name),make('small','',counts.filter(([n])=>Number.isFinite(n)).map(([n,label])=>n+' '+label).join(' · ')));
        if (topic.summary) reviews.push(make('p','',topic.summary));
      }
    }
    fold(t('评价分析','Review insights'),reviews);
    if (ref.insight) fold(t('参考笔记','Notes'),[make('p','',text(ref.insight))],true);
  }

  function render(panel,body,item,scope,name) {
    const note = timeNote(item);
    if (note) body.append(ui().make('p','cmp-time',note));
    // Earlier catalogues store real A+ artwork alongside gallery images.
    if (item.ref.aplus && scope.isAplus && !item.detail.modules?.length) {
      const pics = item.pictures.filter(scope.isAplus);
      if (pics.length) item = {...item,pictures:item.pictures.filter(id=>!pics.includes(id)),
        detail:{...item.detail,modules:[{pics}]}};
    }
    gallery(panel,body,item,scope);
    content(panel,body,item,scope,name);
  }
  window.FCCompetitorDetails = Object.freeze({render});
})();
