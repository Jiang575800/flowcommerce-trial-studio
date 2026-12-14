// Shared data for the listing editor and the promotion workspace. Keep archived times
// at their native frame rate until a user explicitly creates a new, whole-second cut.
(() => {
  'use strict';
  const fps = 24;
  const archivedShotNames = {
    '同款视频':'Same-product clip','商品图':'Product image','项目标志片尾':'Project logo end card',
    '通用演示':'General demonstration','示意画面':'Illustration','卖家产品示意':'Seller product illustration',
    '同系列异色演示':'Same series, different color','相似款演示':'Similar product demonstration',
  };
  const ratios = ['16:9', '9:16'];
  const texts = values => [...new Set(values.map(v => typeof v === 'string' ? v.trim() : '').filter(Boolean))];
  const durationOK = n => Number.isInteger(n) && n >= 3 && n <= 30;
  const platformRatio = p => p === 'tiktok' ? '9:16' : '16:9';
  const usableImage = value => typeof value==='string' && /^(?:https:\/\/|data:image\/(?:png|jpeg|webp);base64,|\/?studio\/thumbs\/p\d+\.(?:jpg|png|webp)$|\/api\/video-generation\/references\/)/i.test(value);
  const copy = v => JSON.parse(JSON.stringify(v));
  function captions(value) {
    return typeof value === 'string' ? value : value?.en || '';
  }
  function sampleContext(product, platform, entry, local = {}) {
    const data = window.FCsampleData || {};
    const item = data.cat?.items?.find(x => x.n === product.n);
    const sample = data.films?.products?.[product.original]?.platforms?.[platform];
    const brief = window.FCbrief?.[product.id]?.[platform] || {};
    // Promotion previews can open outside Studio. Use only a matching, saved
    // handoff, and never replace the active editor's product or archived film.
    if (local.title == null && entry === 'promotion') {
      try {
        const saved = JSON.parse(window.localStorage?.getItem('fc-handoff.' + product.id + '-' + platform) || 'null');
        if (saved?.id === product.id && saved.platform === platform) {
          const copy = window.FCListingCopy?.handoff(product, platform, saved) ?? saved;
          local = {...local, title:copy.title, highlight:copy.highlight, bullets:copy.bullets,
            description:copy.desc, facts:{...copy.facts,...local.facts}};
        }
      } catch { /* Storage may be unavailable. The catalog remains usable. */ }
    }
    const film = local.film || sample;
    const top = item?.detail?.top || {};
    const highlight = platform === 'amazon' ? local.highlight ?? brief.highlight ?? '' : '';
    const bullets = (local.bullets ?? brief.bullets ?? []).map(x => typeof x === 'string' ? x : x?.text || x?.body);
    const highlights = texts([highlight, ...bullets, ...(local.bullets || highlight ? [] :
      [item?.detail?.highlights, ...Object.entries(top).map(([k,v]) => k+' · '+v)])]).slice(0,24);
    const refs = [];
    const seen = new Set();
    const add = (url,label) => {
      if (typeof url !== 'string' || !url || seen.has(url) || refs.length >= 9) return;
      seen.add(url); refs.push({url,label:label || '商品参考图'});
    };
    add(item?.live?.image, product.name);
    for (const im of local.images || []) add(im.url, im.label);
    if (!refs.length) add(product.image, product.name);
    return {
      productId:product.id, platform, entry, sample:true,
      ...(window.FCVideoLab?{original:product.original,intake:{shopId:product.shopId||product.store,variantId:product.variantId,...local}}:{}),
      product:{name: product.name, sku:product.sku, brand:product.brand || '', asin:product.asin, category:product.category, facts:{...product.facts,...local.facts}, topHighlights:top, variant:product.facts?.spec || '',
        title:local.title ?? brief.title, highlight, bullets, description:local.description ?? brief.desc,
        info:texts([local.title ?? brief.title, local.description ?? brief.desc, local.facts?.material ?? product.facts?.material]).join('\n'), highlights},
      images:refs,
      film:film?.file ? {src:film.file,poster:film.poster||'',duration:film.frames/film.fps,
        music:film.music || '', shots:(local.rows || film.shots || []).map((r,i) => {
          const o = film.shots?.find(s => s.id === r.id) || film.shots?.[i] || {};
          return {title:r.name || o.type || '镜头 '+(i+1),action:r.action||o.action,
            caption:captions(r.caption ?? o.caption),seconds:r.seconds || (r.frames || o.end-o.start)/film.fps,
            thumb:o.thumb || r.thumb || '',camera:r.framing || o.framing || '', prompt:r.prompt || ''};
        })} : null
    };
  }
  function merchantContext(p, draft, entry, imageFor) {
    const detail=draft?.copy || {};
    const facts=draft?.facts || p.facts || {};
    const fields=Object.entries(facts).map(([k,v]) => [k,typeof v==='object' ? v?.value : v])
      .filter(([,v]) => typeof v==='string' || typeof v==='number').map(([k,v])=>k+' · '+v);
    const images=(draft?.images||[]).map(r=>({url:imageFor(r),label:r.alt || r.label || '商品相册'})).filter(r=>r.url).slice(0,window.FCVideoLab?Infinity:9);
    if(!images.length && usableImage(p.image))images.push({url:p.image,label:p.name});
    const notes=Array.isArray(draft?.story)?texts(draft.story.map(sh=>typeof sh==='string'?sh:sh?.text)).join('\n'):(draft?.story||'');
    return {productId:p.id,entry,platform:draft?.platform==='tiktok'?'tiktok':'amazon',images,
      product:{name:p.name||detail.title,sku:p.sku||'',facts,brand:p.brand||'', category:p.category||'',variant:draft?.variantId || '',info:texts([detail.title,detail.description,...fields]).join('\n'),
        highlights:texts([detail.highlight,...(Array.isArray(detail.bullets)?detail.bullets:[]).map(v=>typeof v==='string'?v:v?.text)])},
      ...(window.FCVideoLab?{intake:{...draft,shopId:draft?.shopId||p.shopId||p.store,variantId:draft?.variantId||p.variantId,title:detail.title,description:detail.description,album:images}}:{}),
      film:null, legacyNotes:notes};
  }
  // Allocate at least one frame per shot without losing the user's total duration.
  function allocate(weights, frames) {
    if(weights.length > frames) throw Error('镜头数量超过目标帧数。');
    const sum=weights.reduce((a,b)=>a+b,0);
    let acc=0, start=0;
    return weights.map((w,i)=>{
      acc+=w;
      const stop=Math.max(start+1, Math.min(frames-weights.length+i+1,
        Math.round(frames*(sum ? acc/sum : (i+1)/weights.length))));
      const bounds=[start,stop-1];start=stop;return bounds;
    });
  }
  function archiveBoard(ctx, duration, ratio, locale) {
    const raw=ctx.film?.shots || [];
    if(!durationOK(duration) || !raw.length) return null;
    const text=(zh,en)=>locale==='en'?en:zh;
    const translateLabel=value=>{
      if(locale!=='en')return value;
      const label=Object.hasOwn(archivedShotNames,value)?archivedShotNames[value]:window.UII18n?.toEnglish?.(value);
      return label && !/\p{Script=Han}/u.test(label)?label:value;
    };
    const productTitle=locale==='en'&&ctx.sample
      ? window.UII18n?.productName?.('flow:'+ctx.productId,ctx.product.name)||ctx.product.name
      : ctx.product.name;
    const ranges=allocate(raw.map(s=>Number(s.seconds)||1),duration*fps);
    return {title:productTitle,duration,fps,ratio,
      visualGuide:text('商品外观参照所选商品图，保持商品部件和颜色一致。','Match the product’s appearance, parts, and colors to the selected reference images.'),
      audioGuide:ctx.film.music || text('沿用原片的声音安排。','Use the original video’s audio direction.'),
      highlights:[],
      references:ctx.images.map((im,i)=>({imageIndex:i+1,role:text(im.label+'，用于核对商品外观。',
        'Image '+(i+1)+' verifies the product’s appearance.')})),
      shots:raw.map((s,i)=>{const [startFrame,endFrame]=ranges[i]; const action=s.action||s.title;
        return {startFrame,endFrame,title:translateLabel(s.title),camera:s.camera||text('沿用该原镜的机位与构图。','Match the original shot’s camera position and composition.'),
          initialState:text('按原镜首帧摆放商品。','Place the product as shown in the original opening frame.'),action,
          detail:s.prompt||text('按商品参考图核对可见部件和材质。','Check the visible parts and materials against the product reference images.'),
          continuity:text('保持当前商品款式与上镜一致。','Keep the same product variant as in the previous shot.'),
          finalState:text('展示本镜动作的结束位置。','Show where the action ends in this shot.'),
          caption:s.caption||text('无字幕','No caption'),sound:text('沿用全片声音安排。','Follow the video’s audio direction.'),
          referenceIndices:[],highlightIndices:[],beats:[{frame:startFrame,action}]};}),
      acceptance:[text('核对商品、镜头动作及买家字幕与本版分镜一致。','Verify that the product, action, and on-screen captions match this storyboard.')]};
  }
  function retime(board,duration) {
    const ranges=allocate(board.shots.map(s=>s.endFrame-s.startFrame+1),duration*fps);
    board.shots.forEach((s,i)=>{
      const [start,end]=ranges[i],oldStart=s.startFrame,oldLen=s.endFrame-oldStart;
      const mapped=new Map();
      for(const beat of s.beats){
        const frame=start+Math.round((beat.frame-oldStart)/Math.max(1,oldLen)*(end-start));
        mapped.set(frame,[mapped.get(frame),beat.action].filter(Boolean).join(' '));
      }
      s.beats=Array.from(mapped,([frame,action])=>({frame,action}));
      s.startFrame=start;s.endFrame=end;
    });
    board.duration=duration;
  }
  window.FCVideoIterationModel=Object.freeze({ratios,copy,durationOK,platformRatio,sampleContext,merchantContext,archiveBoard,retime});
})();
