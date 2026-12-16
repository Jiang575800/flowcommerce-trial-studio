window.FCBook=(()=>{
  const days=[1,3,6,8,10,13,15,17,20,22,24,27,29,30]
  const tabs=['vision','copy','gallery','rich','story','film','preview','home','ads','creators','calendar','reports']
  const title={vision:['图片观察','Photo review'],copy:['商品文案','Listing copy'],gallery:['商品图片','Gallery'],rich:['详情图文','Rich content'],story:['视频分镜','Storyboard'],film:['视频成片','Video'],preview:['详情预览','Buyer view'],home:['推广策略','Strategy'],ads:['广告投放','Advertising'],creators:['达人合作','Creators'],calendar:['内容排期','Calendar'],reports:['数据复盘','Performance']}
  const fields={
    text:['正文','Copy'],title:['标题','Title'],headline:['主标题','Heading'],body:['正文','Body'],role:['图片用途','Image role'],prompt:['画面要求','Visual direction'],
    seconds:['时长（秒）','Seconds'],action:['画面动作','Action'],camera:['机位','Camera'],subtitle:['字幕','Caption'],join:['相邻镜头衔接','Continuity'],voice:['旁白','Voiceover'],
    profile:['合作方向','Specialty'],screen:['筛选标准','Screening'],avoid:['排除与核验','Exclusions'],invite:['英文邀约','Invitation'],brief:['拍摄任务书','Shooting brief'],
    noReply:['未回复跟进','Follow-up'],confirm:['确认条件','Terms'],dispatch:['寄样通知','Sample shipped'],delivery:['交付与回执','Delivery'],renew:['授权与续约','Licensing'],
    topic:['选题','Topic'],format:['形式','Format'],hook:['开场','Hook'],shots:['拍摄清单','Shot list'],caption:['发布文案','Caption'],tags:['标签','Tags'],ending:['结尾','Closing'],kpi:['复盘指标','Metrics'],
    evidence:['展示依据','Evidence'],next:['执行与调整','Next steps'],item:['品类观察','Item'],shape:['外形与主色','Shape'],left:['左侧','Left'],front:['正面','Front'],bottom:['底部','Bottom'],background:['背景','Background'],uncertain:['待核对','Unconfirmed']
  }
  const text=(cn,en)=>window.UII18n?.locale==='en'?en:window.UII18n?.locale==='zh-Hant'?window.UII18n.toT(cn):cn
  const label=k=>text(...(title[k]||fields[k]||[k,k]))
  const clean=v=>String(v??'').replace(/https?:\/\/\S+/gi,'').replace(/<[^>]*>/g,'').replace(/</g,'＜').trim()
  const identity=s=>String(s||'default').replace(/[^a-zA-Z0-9_.:-]/gu,c=>'_'+c.codePointAt(0).toString(16)).slice(0,115)
  function merchant(p,d,imageFor){
    const facts=Object.fromEntries(Object.entries(d.facts||{}).map(([k,v])=>[k,v.value]))
    const own=(window.Operations?.data().assets||[]).filter(a=>a.productId===p.id&&a.format==='listing-photo'&&a.versions.at(-1)?.method==='user-upload')
    const photos=[...new Set([...(d.images||[]).map(imageFor),...own.map(a=>imageFor({assetId:a.id,version:a.current}))].filter(Boolean))]
    const gallery=photos.map(image=>({image}))
    const siblings=Object.values(window.Operations?.data().listing?.drafts||{}).filter(row=>row.productId===p.id&&row.variantId===d.variantId)
    for(const sibling of siblings)for(const [k,fact] of Object.entries(sibling.facts||{}))if(!facts[k]&&fact.value)facts[k]=fact.value
    const rich=(d.modules||[]).map(m=>({headline:m.title,body:m.body,image:imageFor(m.image)}))
    return {p,platform:d.platform,photos,copy:d.copy||{},facts,price:d.price||p.price,rich,gallery,shots:[],variant:d.variantId,
      film:window.FlowListing?.resolveFilm(d.film),merchant:true,market:d.market||'US',locale:d.language||'en-US'}
  }
  function build(source,purpose='listing',locale){
    const {p,platform,merchant,plan={},photos,copy,shots}=source,tt=platform==='tiktok',n=merchant?0:p.n
    const list=[],media={},legacy=[],add=(section,kind,id,label,values,extra={})=>{
      list.push({section,kind,id,label:clean(label).slice(0,136),fields:Object.fromEntries(Object.entries(values).map(([k,v])=>[k,clean(v)])),...extra})
    }
    const key={shop:identity(window.FCStoreListings?.scopeKey?.().split('.')[0]),product:identity(p.id),platform,market:identity(source.market||'US'),
      locale:identity(locale||source.locale||'en-US'),purpose,campaign:identity(source.campaign||'primary'),variant:identity(source.variant)}
    const facts=Object.fromEntries(Object.entries(source.facts||{}).filter(([k,v])=>v&&/^[A-Za-z][\w.-]*$/.test(k)).map(([k,v])=>[k,clean(v)]))
    const snap={name:clean(facts.name||p.name).slice(0,290),facts,sources:[],ratio:tt?'9:16':'16:9'}
    add('vision','vision','seen',text('可见细节，待人工核实','Visible details for review'),{item:'',shape:'',left:'',front:'',bottom:'',background:'',uncertain:''})
    function copyItem(id,title,value,locked){add('copy','copy',id,title,{text:value},{locked:locked?['text']:[]})}
    copyItem('title',text('商品标题','Product title'),copy.title)
    if(tt&&copy.highlight)copyItem('highlight',text('短视频发布配文','Video caption'),copy.highlight)
    const bullets=copy.bullets||[]
    for(let i=0;i<Math.max(tt?3:5,bullets.length);i++){
      const b=bullets[i];copyItem('B'+(i+1),text('卖点 ','Benefit ')+(i+1),b?.text??b,b?.locked)
    }
    copyItem('description',text('商品描述','Description'),copy.description??copy.desc)
    copyItem('keywords',text('搜索词','Search terms'),copy.keywords??copy.search)
    const roles=['主图','使用场景','结构细节','使用方法','比例参照','补充视角']
    for(let i=0;i<Math.max(source.gallery.length,merchant?6:1);i++){
      const g=source.gallery[i]||{},id='G'+(i+1)
      media[id]=g.image||photos[i]
      add('gallery','gallery',id,text(roles[i]||'副图',i?'Photo '+(i+1):'Main image'),{role:g.role||text(roles[i]||'副图',['Main image','In use','Detail','How to use','Scale','Second angle'][i]||'Additional photo'),prompt:g.prompt||(!i?'White background, show the complete product.':'')})
    }
    const count=tt?3:5
    for(let i=0;i<Math.max(count,source.rich.length);i++){
      const b=source.rich[i]||{},id='A'+(i+1)
      media[id]=b.image||photos[i%photos.length]
      add('rich','rich',id,(tt?text('第 ','Panel '):'A+ · ')+(i+1)+(tt?text(' 屏',''):''),{
        headline:b.headline||(!merchant?copy.bullets?.[i-1]?.text:''),
        body:b.body||(!merchant&&i===count-1?(copy.description||copy.desc):''),prompt:b.prompt||''},{baked:!!b.baked})
    }
    const actual=shots.length?shots:Array.from({length:6},()=>({seconds:3}))
    const durations=actual.map(s=>Math.max(1,Math.round(s.seconds*1000)))
    actual.forEach((b,i)=>add('story','shot','S'+(i+1),text('镜头 ','Shot ')+(i+1),{title:b.title,seconds:durations[i]/1000,
      action:b.action,camera:b.camera,prompt:b.prompt,voice:b.voice,subtitle:b.subtitle,join:'free'}))
    add('film','film','cut',text('商品视频','Product video'),{title:snap.name})
    const ctx=n?window.FCPlan.context(p,tt,{draft:{},price:source.price,brand:p.brand,sku:p.sku},plan.people?plan:undefined):null
    if(ctx){
      const strategy=window.FCEditorial.strategy(n,tt,ctx)
      for(const b of strategy){
        if(b.section==='calendar'&&b.id===strategy.find(x=>x.section==='calendar').id)b.fields.body=ctx.position
        add(b.section,b.kind,b.id,b.label,b.fields)
      }
      const original=window.FCEditorial.ideas(n)
      const old=(id,title,body,evidence,next)=>legacy.push({id,fields:{title,body,evidence,next}})
      old('home-0','购买决策',plan.audience||ctx.q.audience+'。'+window.FCFieldNotes[n][2],plan.audience?plan.goal:ctx.q.request,plan.audience?plan.objective:ctx.q.test[+tt])
      original.slice(0,3).forEach((r,i)=>old('home-'+(i+1),r.topic,(tt?r.tt:r.am)+' · '+r.niche,tt?r.shoot:r.amazonShot,r.line))
      // Preserve the long-form campaign tables and channel-specific instructions
      // in the edition itself. The model may only change authorized copy.
      const supplement=(section,row,i)=>{
        const table=row.rows?.length?[row.headers,...row.rows].map(r=>r.join('  |  ')).join('\n'):''
        const content=[...(row.paragraphs||[]),table,...(row.copies||[]).map(c=>[c.label,c.text].join('\n'))].filter(Boolean).join('\n\n')
        if(content)add(section,'offer','guide-'+section+'-'+i,row.title,{title:row.title,body:content},{locked:['title','body']})
      }
      for(const area of ['ads','creators','calendar','reports']){
        const doc=window.FCPlanBook.build(ctx,area)
        const names=new Set(strategy.filter(b=>b.section===area).map(b=>b.fields.title))
        doc.sections.forEach((row,i)=>{
          if(names.has(row.title)||area==='creators'&&row.copies?.some(x=>x.label===text('英文邀约','Invitation'))||
              area==='calendar'&&row.copies?.some(x=>x.label===text('英文开场与口播','Opening and script'))||
              area==='reports'&&row.title===text('计划成本与归因口径','Planned costs and attribution'))return
          supplement(area,row,i)
        })
      }
      if(ctx.custom)ctx.custom.overview(ctx).forEach((row,i)=>{
        const b=list.find(b=>b.id===['home-0','strategy-channel'][i])
        if(i===0)b.fields.evidence=[row.headers,...row.rows].map(v=>v.join(' | ')).join('\n')
        else b.fields.next=row.paragraphs.join('\n')
      })
    }else{
      const home=[['试销目标与定位','Trial goals and positioning'],['目标客群与购买顾虑','Target buyers and concerns'],['渠道与投放顺序','Channel and launch order'],['投放节奏与预算','Pacing and budget'],['复盘与调整','Review and adjustments']]
      home.forEach((pair,i)=>{
        const name=text(...pair)
        add('home','offer',['strategy-goal','home-0','strategy-channel','strategy-budget','strategy-review'][i],name,{title:name,body:'',evidence:'',next:''})
      })
      for(const [area,headings] of Object.entries({ads:tt?['商品与受众','开场一','开场二','开场三','开场四','开场五','素材轮换与止损']:['自动探索','关键词与否定词','商品投放','分阶段复盘'],calendar:['账号定位与英文简介','非发布日计划'],reports:['复盘与下一步']})){
        headings.forEach((name,i)=>add(area,'offer',area+'-'+i,name,{title:name,body:'',evidence:'',next:''}))
      }
    }
    for(let i=0;i<5;i++){
      const person=ctx?.people[i]||{}
      const d=ctx?window.FCPlanBook.detail(ctx,i):Object.fromEntries(['profile','screen','avoid','invite','brief','noReply','confirm','dispatch','delivery','renew'].map(k=>[k,'']))
      const terms=ctx?.agreements[i]||window.FCPlan.agreement(plan,person,tt)
      const manual=['invite','brief','noReply','confirm','dispatch','delivery','renew'].filter(k=>person[k]!=null)
      add('creators','creator','C'+(i+1),d.profile||text('方向 ','Direction ')+(i+1),d,{terms,manual})
    }
    days.forEach((day,i)=>{
      const r=ctx?.entries.find(e=>e.day===day)||plan.calendar?.entries?.find(e=>e.day===day)||{}
      add('calendar','post','D'+day,'Day '+day,{topic:r.topic,format:r.format,hook:r.hook,shots:r.shot,body:r.body,caption:r.caption,tags:r.tags,ending:r.end,kpi:r.kpi},{day,...(/^\d{4}-\d\d-\d\d$/.test(r.date)?{date:r.date}:{})})
    })
    return {source,key,snap,blocks:list,legacy,media,archived:!!source.film}
  }
  const cents=value=>value==null||String(value).trim()===''||!Number.isFinite(+value)?null:Math.round((+value+Number.EPSILON)*100)
  function reprice(source,b,terms,input){
    const fields={...input},old=b.terms
    if(!old||JSON.stringify(FCPlan.effective(old))===JSON.stringify(FCPlan.effective(terms)))return {fields,review:!!b.reviewTerms}
    let review=false
    const i=Number(b.id.slice(1))-1
    if(!source.plan||!source.plan.people?.[i])return {fields,review:!!fields.invite||!!fields.brief}
    function generated(a){
      const p=structuredClone(source.plan),r=p.people[i]
      for(const k of ['invite','brief','confirm','noReply','dispatch','delivery','renew'])r[k]=null
      const tt=source.platform==='tiktok'
      const c=FCPlan.context(source.p,tt,{draft:{},price:source.price,brand:source.p.brand,sku:source.p.sku},p)
      c.agreements[i]=a
      c.commitments=FCPlan.totals(c.agreements,FCPlan.cents(c.price),FCPlan.cents(c.cost))
      return FCPlanBook.detail(c,i)
    }
    const before=generated(old),after=generated(terms)
    for(const k of ['invite','brief','confirm','noReply','dispatch','delivery','renew']){
      if(fields[k]===before[k]&&!b.manual?.includes(k))fields[k]=after[k]
      else if(fields[k])review=true
    }
    return {fields,review}
  }
  function heading(b){
    if(!b)return ''
    if(b.kind==='offer')return b.fields.title??b.label
    if(b.kind==='creator')return b.fields.profile??b.label
    if(b.kind==='post')return ['Day '+b.day,b.fields.topic].filter(Boolean).join(' · ')
    return window.UII18n?.translate?.(b.label)||b.label
  }
  function money(source,records,blocks=[]){
    const p=source.plan||{}
    const saved=records.find(x=>x.type==='budget')?.numbers
    const v=saved||{price:cents(source.price),cost:cents(p.cost),profit:cents(p.profit),daily:cents(p.daily),days:+p.days||7,
      shareBp:cents(p.share),rateBp:cents(source.platform==='tiktok'?p.rate:p.directRate??0),cvrBp:cents(p.cvr),target:cents(p.roi),samples:+p.sample||0,fee:cents(source.platform==='tiktok'?p.directFee??0:p.fee)}
    const valid=keys=>keys.every(k=>Number.isSafeInteger(v[k])&&v[k]>=0)
    const commission=v.shareBp===0?0:valid(['price','rateBp','shareBp'])?Number((BigInt(v.price)*BigInt(v.rateBp)*BigInt(v.shareBp)+50000000n)/100000000n):null
    const room=commission!==null&&valid(['price','cost','profit'])?v.price-v.cost-v.profit-commission:null
    const people=blocks.filter(x=>x.kind==='creator'&&x.terms).map(x=>x.terms)
    const committed=people.length?window.FCPlan.totals(people,v.price,v.cost):null
    return {v,commission,room,committed,week:valid(['days','daily'])?v.daily*v.days:null,
      cpc:room>0&&valid(['cvrBp'])?Math.floor(room*v.cvrBp/10000):null,ratio:room>0?v.price/room:null,
      partnership:committed?committed.upfront:valid(['cost','samples','fee'])?v.cost*v.samples+v.fee:null}
  }
  return {tabs,label,text,build,merchant,money,identity,heading,reprice}
})()
