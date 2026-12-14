// Adapter between the listing/promotion editors and the immutable production protocol.
(() => {
  'use strict'
  const lab=window.FCVideoLab={}
  const clean=value=>String(value??'').replace(/商品演示/g,'商品展示').replace(/演示道具/g,'拍摄道具').replace(/原详情图|同 ASIN 素材|旧版模拟拍摄|演示数据|测试数据|占位素材|模拟数据|演示|模拟/g,'').trim()
  const value=v=>clean(typeof v==='object'?(v?.value??v?.text??v?.body??''):v)
  const compact=obj=>Object.fromEntries(Object.entries(obj).map(([k,v])=>[k,value(v)]).filter(([,v])=>v))
  const assetKey=a=>a.asset_id+'@'+a.revision
  const key=()=>crypto.randomUUID()
  const ms=s=>Math.round(s*1000)
  const total=c=>c.shots.reduce((t,s)=>t+s.duration_ms,0)
  const seconds=n=>String(Number((n/1000).toFixed(2)))
  const pad=n=>String(n+1).padStart(2,'0')
  const t=(zh,en)=>window.UII18n?.locale==='en'?en:window.UII18n?.locale==='zh-Hant'?window.UII18n.toT(zh):zh
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  const media=s=>/^(?:https:\/\/|data:image\/|\/api\/video-generation\/lab\/|(?:\.?\/)?(?:studio|成片与分镜|商品视频)\/)/i.test(s)?esc(s):''
  function identity(ctx){
    const a=ctx.intake||{},user=window.Integration?.db?.()?.context||{}
    const listing=ctx.sample&&ctx.entry==='listing'&&ctx.platform==='amazon'?
      {sku:ctx.product.sku,original:ctx.original,market:a.market||user.market||'US'}:undefined
    return {listing,workspace:String(a.workspaceId||user.workspaceId||user.userId||'local'),
      shop:String(a.shopId||user.shopId||'default'),product:ctx.productId,variant:String(a.variantId||'default'),
      platform:ctx.platform,entry:ctx.entry}
  }
  function film(ctx){
    const f=ctx.film
    if(!f?.src)return
    const raw=window.FCsampleData?.films?.products?.[ctx.original]?.platforms?.[ctx.platform]
    const original=raw?.file===f.src?raw:null
    const fps=original?.fps||ctx.intake?.film?.fps
    let end=0
    const shots=(original?.shots||f.shots).map((s,i)=>{
      const start=original?s.start/fps:end
      end=original?s.end/fps:start+s.seconds
      return {shot_id:'frame-'+(s.id??i),title:clean(s.title||s.type),action:clean(s.action),
        caption:typeof s.caption==='string'?s.caption:s.caption?.en||'',thumb:s.thumb,
        camera:clean(s.camera||s.framing),start,end,frames:original?[s.start,s.end]:undefined}
    })
    return {src:f.src,poster:f.poster,duration:original?original.frames/fps:f.duration,shots,
      sha256:original?.sha256,fps,w:original?.w,h:original?.h,music:f.music}
  }
  function archiveCreative(f){
    return {title:t('商品视频','Product video'),global_visual:t('保持各镜头中商品外观、材质与颜色一致。','Keep the product appearance, material and color consistent.'),
      warnings:[],shots:f.shots.map(s=>({
        shot_id:s.shot_id,title:s.title,goal:s.action||s.title,scene:s.action||s.title,
        composition:s.camera||s.title,camera:s.camera||s.title,initial_state:s.action||s.title,final_state:s.action||s.title,
        continuity:s.action||s.title,duration_ms:ms(s.end)-ms(s.start),fact_ids:[],reference_ids:[],
        beats:[{at_ms:0,action:s.action||s.title}],join_next:'free',constraints:[],acceptance:[]
      })),subtitles:f.shots.filter(s=>s.caption).map(s=>({
        shot_id:s.shot_id,cue_id:'caption-'+s.shot_id,in_ms:0,out_ms:ms(s.end)-ms(s.start),text:s.caption}))}
  }
  // Keep source frames on the film. Only derive whole-second shots on explicit save.
  function wholeSeconds(c){
    const raw=c.shots.map(s=>s.duration_ms/1000)
    const target=Math.max(raw.length,Math.round(total(c)/1000))
    const sizes=raw.map(n=>Math.max(1,Math.floor(n)))
    let delta=target-sizes.reduce((a,b)=>a+b,0)
    while(delta){
      const step=Math.sign(delta)
      let best=-1
      for(let i=0;i<sizes.length;i++){
        if(sizes[i]+step<1)continue
        if(best<0||step*(raw[i]-sizes[i])>step*(raw[best]-sizes[best]))best=i
      }
      sizes[best]+=step
      delta-=step
    }
    return sizes
  }
  function retime(c,s,n){
    if(!Number.isFinite(n)||n<1000)return
    const fraction=n/s.duration_ms
    for(const b of s.beats)b.at_ms=Math.round(b.at_ms*fraction)
    for(const cue of c.subtitles.filter(c=>c.shot_id===s.shot_id)){
      cue.in_ms=Math.round(cue.in_ms*fraction)
      cue.out_ms=Math.round(cue.out_ms*fraction)
    }
    s.duration_ms=n
  }
  async function request({listing,...scope},name,payload={}){
    const body=JSON.stringify({scope,listing,...payload})
    const res=await fetch('/api/video-generation/lab/'+name,{method:'POST',headers:{'Content-Type':'application/json'},
      cache:'no-store',body,keepalive:name==='draft'&&body.length<18000})
    const data=await res.json()
    if(!res.ok)throw Error(data.error||'UNAVAILABLE')
    return data
  }
  async function album(ctx,preset,send){
    const library=preset.album||[],out=[],seen=new Set()
    const add=a=>{
      const id=a.sha||assetKey(a)
      if(!seen.has(id)){seen.add(id);out.push(a)}
    }
    const live=ctx.intake?.album||ctx.images||[]
    const sources=ctx.intake?.album?live:library.length?library.map(a=>({url:a.file})):live
    for(const im of sources){
      if(!im.url)continue
      const src=im.url.replace(/^\.?\//,'')
      const known=library.find(a=>a.file===src)
      if(known){add(known);continue}
      if(/^https:\/\//.test(src)){
        const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(src))
        const rev=Array.from(new Uint8Array(hash),v=>v.toString(16).padStart(2,'0')).join('')
        add({url:src,asset_id:im.id||'remote_'+rev,revision:im.revision||rev,role:'detail'})
      }else {
        try{add({...await send('image',{src}),role:'detail'})}
        catch{out.unavailable=(out.unavailable||0)+1}
      }
    }
    return out
  }
  function input(ctx,preset,photos,exactTiming){
    const a=ctx.intake||{},p=ctx.product,defaults=preset.defaults||{},props=compact(p.facts||{})
    const info=compact({...defaults.product_info,sku:p.sku,asin:ctx.original||p.asin,
      brand:p.brand,category:p.category,variant:p.variant,...props,title:a.title,description:a.description||p.info})
    // The listing editor owns the current facts. Retain preset evidence cited
    // by the saved storyboard and keep descriptive copy separate from claims.
    const facts=[...(defaults.facts||[])]
    const unique=new Set(facts.map(f=>f.text))
    for(const [kind,rows] of [['selling_point',p.highlights||[]],['top_highlight',Object.values(p.topHighlights||{})],
      ['feature',[props.material,props.color,props.size,props.capacity,props.features,props.功能特点]],
      ['use_case',[info.用途,info.使用场景,info.使用方式,info.use_cases]]]){
      for(const row of rows){
        const text=value(row)
        if(!text||unique.has(text))continue
        unique.add(text)
        facts.push({kind,text,fact_id:kind+'-'+Array.from(text).reduce((h,c)=>Math.imul(h^c.codePointAt(0),16777619)>>>0,2166136261).toString(36)})
      }
    }
    let assets=(preset.order||[]).map(id=>photos.find(a=>a.asset_id===id)).filter(Boolean)
    if(!assets.length)assets=photos.slice(0,Math.min(photos.length,7))
    if(assets.length&&!assets.some(a=>a.role==='core'))assets[0]={...assets[0],role:'core'}
    const market=a.market||window.Integration?.db?.()?.context?.market||'US'
    const target={market,language:a.language||({US:'en',JP:'ja',DE:'de',FR:'fr',ES:'es'}[market]||'en'),
      aspect_ratio:ctx.platform==='amazon'?'16:9':'9:16',duration_ms:Math.round(ctx.film?.duration||20)*1000,
      ...preset.target,platform:ctx.platform,purpose:ctx.entry}
    if(exactTiming&&ctx.original&&p.sku){info.sku=p.sku;info.asin=ctx.original}
    const title=props.商品名称||props.name||a.title||defaults.product_title||p.name
    return {...defaults,subject_key:ctx.productId,product_title:clean(title),product_info:info,assets,facts,target}
  }
  function fresh(v){
    const c=v.state.preset.creative,f=v.original
    const creative=c?structuredClone(c):f?archiveCreative(f):{title:v.latest.product_title,shots:[],global_visual:
      t('保持商品外观和使用动作一致。','Keep product appearance and actions consistent.'),warnings:[],subtitles:[]}
    const input=structuredClone(v.latest)
    if(creative.shots.length)input.target.duration_ms=total(creative)
    return {input,creative,locks:[],source:!c?f?.id:undefined,originRevision:v.state.preset.revision}
  }
  function load(v,id){
    const b=v.state.boards.find(r=>r.board_id===id)
    if(!b)return fresh(v)
    const link=v.state.links?.[id]
    return structuredClone({board:id,hash:b.content_hash,input:v.state.inputs[b.input_id],creative:b.creative,
      source:link?.source,reviewSource:link?.reviewSource,review:link?.review,
      locks:b.locked_shot_ids,video:b.source_video_id||undefined,feedback:b.feedback_id})
  }
  Object.assign(lab,{identity,film,album,input,fresh,load,request,archiveCreative,wholeSeconds,retime,key,ms,total,seconds,pad,t,esc,media,clean,assetKey})
})()
