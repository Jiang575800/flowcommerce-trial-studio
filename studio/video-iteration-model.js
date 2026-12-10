// Shared data for the listing editor and the promotion workspace. Keep archived times
// at their native frame rate until a user explicitly creates a new, whole-second cut.
(() => {
  'use strict';
  const fps = 24;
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
    const film = local.film || sample;
    const top = item?.detail?.top || {};
    const highlights = texts([
      ...(local.bullets || brief.bullets || []).map(x => typeof x === 'string' ? x : x?.text || x?.body),
      item?.detail?.highlights,
      ...Object.entries(top).map(([k,v]) => k+' · '+v)
    ]).slice(0,24);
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
      productId:product.id, platform, entry,
      product:{name: product.name, sku:product.sku, brand:product.brand || '', asin:product.asin, category:product.category, facts:{...product.facts,...local.facts}, topHighlights:top, variant:product.facts?.spec || '',
        info:texts([local.title || brief.title, local.description || brief.desc, product.facts?.material]).join('\n'), highlights},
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
    const images=(draft?.images||[]).map(r=>({url:imageFor(r),label:r.alt || r.label || '商品相册'})).filter(r=>r.url).slice(0,9);
    if(!images.length && usableImage(p.image))images.push({url:p.image,label:p.name});
    const notes=Array.isArray(draft?.story)?texts(draft.story.map(sh=>typeof sh==='string'?sh:sh?.text)).join('\n'):(draft?.story||'');
    return {productId:p.id,entry,platform:draft?.platform==='tiktok'?'tiktok':'amazon',images,
      product:{name:p.name||detail.title,sku:p.sku||'',facts,brand:p.brand||'', category:p.category||'',variant:draft?.variantId || '',info:texts([detail.title,detail.description,...fields]).join('\n'),
        highlights:texts([detail.highlight,...(Array.isArray(detail.bullets)?detail.bullets:[]).map(v=>typeof v==='string'?v:v?.text)])},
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
  function archiveBoard(ctx, duration, ratio) {
    const raw=ctx.film?.shots || [];
    if(!durationOK(duration) || !raw.length) return null;
    const ranges=allocate(raw.map(s=>Number(s.seconds)||1),duration*fps);
    return {title:ctx.product.name,duration,fps,ratio,visualGuide:'商品外观参照所选商品图，保持商品部件和颜色一致。',
      audioGuide:ctx.film.music || '沿用原片的声音安排。',
      highlights:[],
      references:ctx.images.map((im,i)=>({imageIndex:i+1,role:im.label+'，用于核对商品外观。'})),
      shots:raw.map((s,i)=>{const [startFrame,endFrame]=ranges[i]; const action=s.action||s.title;
        return {startFrame,endFrame,title:s.title, camera:s.camera||'沿用该原镜的机位与构图。',
          initialState:'按原镜首帧摆放商品。',action,detail:s.prompt||'按商品参考图核对可见部件和材质。',
          continuity:'保持当前商品款式与上镜一致。',finalState:'展示本镜动作的结束位置。',
          caption:s.caption||'无字幕',sound:'沿用全片声音安排。',referenceIndices:[],highlightIndices:[],
          beats:[{frame:startFrame,action}]};}),acceptance:['核对商品、镜头动作及买家字幕与本版分镜一致。']};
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
