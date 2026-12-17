/* Shared by the editor and the read-only promotion map. Reads never initialise
   a listing, modify a draft or use another product's last-open editor. */
window.FCPlan = (() => {
  'use strict';
  const prefix = 'flowcommerce.studio.local.v1';
  const rights = '仅限约定账号自然发布。广告、剪辑和跨平台复用需另外确认。';
  const number = v => v == null || String(v).trim()==='' || !Number.isFinite(+v) || +v<0 || +v>Number.MAX_SAFE_INTEGER/36500 ? null : +v;
  const round = n => Math.round((n+Number.EPSILON)*100)/100;
  const money = n => Number.isFinite(n) ? '$'+n.toFixed(2) : '—';
  const tokens = text => [...new Set(String(text || '').split(/[\n,，;；]+/).map(v=>v.trim()).filter(Boolean))];
  const slot = product => product?.n===26 ? 'samplePromotion' : window.FCStaticDemo ? 'presentationPromotion' : 'promotion';
  const profile = product => (!product?.market||product.market==='US') && window.FC12Promotion?.matches(product) ? window.FC12Promotion : null;
  const locale = () => window.UII18n?.locale || 'zh-Hans';
  function language(zh,en) {
    return locale()==='en' ? en : locale()==='zh-Hant' ? (window.UII18n?.toT?.(zh) ?? zh) : zh;
  }
  function date(offset=0,base=''){
    const d=base ? new Date(base+'T12:00:00') : new Date();
    if(!Number.isInteger(offset)||!Number.isFinite(d.getTime())) return '';
    d.setDate(d.getDate()+offset);
    return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  }
  function reschedule(calendar){
    if(!calendar.start)return;
    calendar.entries.forEach((r,i)=>{
      if(!r.published && !r.link?.trim())r.date=date((r.day??[1,3,6][i]??i+1)-1,calendar.start);
    });
  }
  function economy(p,value) {
    const s=number(value),cost=number(p.cost),profit=number(p.profit),share=number(p.share),rate=number(p.rate),cvr=number(p.cvr);
    if(!s || cost===null || profit===null || share===null || share>100 || (share>0&&(rate===null||rate>100)))return {};
    const comm=round(s*share*(rate||0)/10000),avail=round(s-cost-profit-comm);
    return {s,comm,avail,ratio:avail>0?s/avail:null,acos:avail>0?100*avail/s:null,
      cpc:avail>0&&cvr!==null&&cvr<=100?Math.floor(avail*cvr+1e-8)/100:null};
  }
  // Store overrides independently. A blank field inherits, while 0 is a deliberate offer.
  const cents=v=>number(v)===null?null:Math.round((Number(v)+Number.EPSILON)*100);
  function agreement(p,person={},tt){
    const defaults={rateBp:cents(tt?p.rate:p.directRate??0),samples:number(p.sample),
      fee:cents(tt?p.directFee??0:p.fee),dueDate:p.due||null};
    const overrides={rateBp:cents(person.rate),samples:number(person.sample),fee:cents(person.fee),dueDate:person.due||null};
    return {chosen:!!person.chosen,defaults,overrides};
  }
  const effective=a=>Object.fromEntries(Object.entries(a.defaults).map(([key,v])=>[key,a.overrides[key]??v]));
  function totals(agreements,price,unit){
    const sum=(rows,key)=>rows.some(r=>r[key]==null)?null:rows.reduce((s,r)=>s+r[key],0);
    const persons=agreements.map(a=>{
      const v=effective(a);
      const commission=price==null||v.rateBp==null?null:Number((BigInt(price)*BigInt(v.rateBp)+5000n)/10000n);
      return {...v,commission,chosen:a.chosen};
    });
    const selected=persons.filter(r=>r.chosen),samples=sum(selected,'samples'),fixed=sum(selected,'fee');
    const sampleCost=samples===0?0:unit==null||samples==null?null:unit*samples;
    return {persons,count:selected.length,samples,fixed,sampleCost,upfront:sampleCost==null||fixed==null?null:sampleCost+fixed};
  }
  function strategy(c){
    const {t,tt,product,q,p}=c,printer=q.id==='22';
    const audience=c.audience||'',key=q.kw.split(';')[0];
    const limit=t('日限额 ','Daily limit ')+money(c.daily)+t('，观察期预算 ',' for a planned total of ')+money(c.budget)+t('。','.');
    const rows=[
      ['goal',t('试销目标与定位','Trial goals and positioning'),printer?t('先验证家庭分类收纳需求。买家愿意为分清相似的调料罐、缩短查找时间下单，再把 D110 的第二轮试销扩展到办公归档。','Start with home organization. Test whether identifying similar spice jars drives purchases before moving into office filing.'):
        t('先面向'+audience.replace(/[。；]$/,'')+'试销。结合实际成交和退款原因，判断这一用途能否支撑下一轮投入。','Test the demand for '+q.english+' among '+audience+'. Use completed orders and returns to decide whether to expand.')],
      ['audience',t('目标客群与购买顾虑','Target buyers and concerns'),[audience,printer?t('厨房用户关心瓶罐上的字是否清楚，归档用户更在意窄侧边能放下多少字。下单前需要看清实际尺寸，并核对适用标签卷。','Kitchen buyers need legible names. Filing customers need to see what fits on a narrow spine and which rolls are compatible.'):
        t(window.FCFieldNotes?.[product.n]?.[2]||c.goal,'Check the fit and the intended use. '+q.risk)].filter(Boolean).join(' · ')],
      ['channel',t('渠道与投放顺序','Channel and launch order'),tt?
        t('先用自营内容比较不同用途带来的商品点击和付款，再邀请对应领域的达人做实物演示。仅将已取得广告使用权、有成交依据的内容交给 Product GMV Max。','Compare product clicks and paid orders from owned posts. Brief relevant creators next. Add proven, ad-cleared posts to Product GMV Max.'):
        t('先用 Sponsored Products 承接「'+key+'」等明确需求。自动投放找出有成交的搜索词，转入精准投放后再尝试相近商品详情页。','Start with Sponsored Products for searches such as “'+key+'”. Move converting queries from automatic to exact targeting before testing comparable product pages.')],
      ['budget',t('投放节奏与预算','Pacing and budget'),limit+' '+(tt?t('先观察首批素材的成交成本。保留有效方向，待完整归因期结束再决定是否增加投入。','Keep the first set stable and compare cost per sale over a complete attribution window before raising spend.'):
        t('自动探索与手动关键词各占 40%，商品投放占 20%。先在总额内调配，达标且预算用尽才考虑追加。','Split spend 40% for discovery, 40% for keywords and 20% for product targeting. Reallocate first. Increase only when profitable and budget constrained.'))],
      ['review',t('复盘与调整','Review and adjustments'),tt?t('曝光够但商品点击少，先检查开场能否看清使用效果。点击多但成交少，核对规格、到手价和退货原因。连续两个完整周期低于目标，先暂停扩量。','For low click-through, check that the benefit is visible early. For low conversion, check specifications, final price and returns. Pause expansion after two windows below target.'):
        t('搜索曝光足但点击少，检查主图和标题是否贴合意图。点击后无成交，核对规格和到手价。无单消耗超过单件可用广告费时降低竞价，持续不符则暂停。','Check image and title relevance for weak clicks. For clicks without sales, review specifications and final price. Cut bids above the per-sale allowance and pause persistently unprofitable targets.')]
    ];
    return rows.map(([key,title,body])=>{
      const id=key==='audience'?'home-0':'strategy-'+key;
      const evidence=key==='budget'?t('按售价 '+money(c.price)+'，扣除单件成本 '+money(c.cost)+'、预留利润 '+money(c.profit)+' 和平均佣金 '+money(c.commission)+'（计佣订单占比 '+(c.share==null?'—':c.share+'%')+'）后，每件可用广告费为 '+money(c.available)+'。','At '+money(c.price)+' per sale, allow '+money(c.cost)+' for costs, '+money(c.profit)+' for profit and deduct average commission. The ad allowance is '+money(c.available)+'.'):'';
      const fields={title,body,evidence,next:'',...p.strategy?.[key]};
      return {section:'home',kind:'offer',id,label:fields.title,fields};
    });
  }
  const followUpKeys=['noReply','confirm','dispatch','delivery','renew'];
  const messageKeys=['invite','brief',...followUpKeys];
  function newPerson(chosen=false) {
    return {rate:'',sample:'',fee:'',due:'',chosen,stage:0,license:0,url:'',expiry:'',
      ...Object.fromEntries(messageKeys.map(key=>[key,null])),sign:'',memo:'',handle:'',use:false};
  }
  function hasRecord(person) {
    return Boolean(person.handle?.trim() || messageKeys.some(key=>person[key]!=null) || person.memo ||
      person.url || +person.stage || +person.license || person.expiry);
  }
  function creatorRecords(plan) {
    const current=plan.people.map((person,index)=>({index,person})).filter(r=>hasRecord(r.person));
    return [...current,...(plan.creatorHistory||[])];
  }
  // 同一商品的脚本按“拍摄方向 + 账号”留存，换人绝不能沿用交付链接或授权。
  function activateCreator(plan,index,next) {
    const previous=plan.people[index];
    if(previous!==next){
      const records=plan.creatorHistory??=[];
      const saved=records.findIndex(entry=>entry.person===next);
      if(saved>=0)records.splice(saved,1);
      if(hasRecord(previous))records.push({index,person:{...previous,chosen:false,use:false}});
    }
    for(const person of plan.people){
      if(person!==next){person.chosen=false;person.use=false;}
    }
    plan.people[index]=next;
    next.chosen=true;
    (plan.editedTabs??={}).creators=true;
  }
  function selectCreator(plan,creator,index) {
    if (!Number.isInteger(index) || !plan.people[index] || !/^@[\w.]{1,24}$/.test(creator?.handle)) {
      throw Error('请选择达人和拍摄方向。');
    }
    const id=creator.handle.toLowerCase();
    const saved=creatorRecords(plan).find(r=>r.index===index && r.person.handle?.trim().toLowerCase()===id);
    const next=saved?.person||newPerson();
    activateCreator(plan,index,next);
    Object.assign(next,{handle:creator.handle,creator:{...creator}});
  }
  // 手填的称呼可能并非平台账号，只恢复原稿，不给它拼接主页或附加外部数据。
  function restoreCreator(plan,position) {
    const record=creatorRecords(plan)[position];
    if(!record)throw Error('未找到该合作记录。');
    activateCreator(plan,record.index,record.person);
  }
  function read(product,tt) {
    let stored=null,storedKey;
    try {
      for(const key of Object.keys(localStorage)){
        if(key!==prefix && !key.startsWith(prefix+'.draft.'))continue;
        let state;
        try {state=JSON.parse(localStorage.getItem(key))} catch {continue}
        if(!state?.f || !state.drafts || (product.n===26 ? !state.sample || state.catalog25 : state.catalog25!==product.original))continue;
        if(!stored||(+state.savedAt||0)>=(+stored.savedAt||0)){stored=state;storedKey=key}
      }
    } catch { /* Storage unavailable. Use the matching catalogue record. */ }
    const channel=tt?'tiktok':'amazon';
    const lang=stored?.channel===channel ? stored.lang : stored?.markets?.[channel]?.lang;
    const leaf=stored?.tiktok?.leaf || (product.n===26?'601446':'local-'+product.original);
    const key=(tt?'tiktok/US/'+leaf+'/':'US/')+(lang||'en-US');
    const draft=stored?.drafts[key]||{};
    const offer=stored?.offers?.[(window.FCStaticDemo&&product.n!==26?'presentation/':'')+(tt?'tiktok/US':'US')];
    const price=number(offer?.price ?? profile(product)?.initialPrice(tt) ?? product.price);
    let listing;
    try{
      const h=JSON.parse(localStorage.getItem('fc-handoff.'+product.id+'-'+channel));
      if(storedKey&&h?.id===product.id&&h.n===product.n&&h.platform===channel&&
         h.studioDraftKey===storedKey&&h.studioDraftScope===key)listing=h;
    }catch{ /* Ignore a missing or outdated handoff. */ }
    return {stored,draft,listing,price,sku:stored?.f?.sku??product.sku,brand:stored?.f?.brand??product.brand};
  }
  function safeSku(value,product) {
    const clean=String(value||'').trim();
    return /^demo(?:[-_ ]\d+)?$/i.test(clean)||!clean?product.sku:clean;
  }
  function revision(product){return profile(product)?.revision||1}
  function signature(p,brand,q,i,tt){
    if(Number.isInteger(i)){
      const r=p.people[i]
      return JSON.stringify([brand,q.english,r.handle,p.rights,p.goal,effective(agreement(p,r,tt))])
    }
    return JSON.stringify([p.fee,p.rate,p.sample,p.due,p.period,p.ccStart,p.cap,p.rights,p.goal,
      [brand,q.english].filter(Boolean).join(' '),p.people.map(a=>[a.handle,a.rate,a.sample,a.fee,a.due])]);
  }
  function prepare(product,tt,source) {
    const {draft,price}=source, sku=safeSku(source.sku,product);
    const q=window.FCPromotionCatalog[product.n],custom=profile(product);
    const title=custom?.name(false)||product.name;
    const adName=(tt?'GMV':'SP')+' · '+sku+' · '+title;
    const current=draft[slot(product)];
    const extra=!custom&&window.FCEditorial&&window.FCFieldNotes?.[product.n]&&product.n!==12;
    const count=custom?.creators().ideas().length||(extra?5:q.ideas.length);
    let p=current?.edition===140 ? current : null;
    if(!p && window.FCStaticDemo && draft.promotion?.edition===140){
      p=structuredClone(draft.promotion);
    }
    const standard=q.ideas.map((r,i)=>({
      day:[1,3,6][i],topic:r.topic,hook:tt?r.tt:r.am,shot:tt?r.shoot:r.amazonShot,body:r.brief,end:r.end,
      format:(tt?['商品演示','细节近拍','买家问答']:['场景图文','对照实测','选购问答'])[i]
    }));
    const old=standard.slice();
    if(extra)standard.splice(0,standard.length,...window.FCEditorial.series(product.n,tt));
    const saved=p;
    {
      const s=number(price);
      p={edition:140,tab:draft.promotion?.tab||draft.promotionTab||'home',audience:q.audience,goal:q.request,position:q.position,
        productId:tt||product.n===26?'':product.asin,landing:'',cost:q.cost,profit:s?round(s*.1).toFixed(2):'',share:tt?'50':'0',
        ccStart:date(),start:date(),days:'7',daily:String(+q.daily+(tt?8:0)),bid:q.bid,cvr:'8',mode:'keyword',match:'精准匹配',
        terms:q.kw.replaceAll(';','\n'),neg:q.neg.replaceAll(';','\n'),targets:source.targets||[],custom:'',adName,
        objective:q.test[+tt],media:[0,1],post:'',route:tt?'target':'fee',rate:q.rate,fee:s?String(25+5*Math.ceil(s/5)):'',
        cap:'5000',period:'30',sample:'1',due:date(14),rights,people:Array.from({length:count},()=>newPerson()),
        ccDraft:null,ccSign:'',calendar:{entries:standard.map(row=>({...row,date:date(row.day-1),published:false,link:''})),start:date(),focus:'',next:[]},
        reports:{kind:'ads',sets:{}},note:'',adsNotes:'',calendarNotes:'',creatorNotes:''};
      const ratio=economy(p,s).ratio;
      p.roi=tt&&custom?.roiTarget?custom.roiTarget:ratio?String(Math.ceil(ratio*10)/10):'';
    }
    if(saved){
      // Fill missing keys once per load. A cleared value and an unselected creator are intentional.
      const seed=p;
      p={...seed,...saved,calendar:{...seed.calendar,...saved.calendar},reports:{...seed.reports,...saved.reports}};
      p.people=Array.from({length:Math.max(count,saved.people?.length||0)},(_,i)=>({...newPerson(),...saved.people?.[i]}));
      // 早期版本自动勾选第一项。没有任何联系人或跟进内容时不生成定向邀约。
      for(const person of p.people)if(!hasRecord(person))person.chosen=false;
      if(!Array.isArray(p.calendar.entries))p.calendar.entries=seed.calendar.entries;
      if(!Array.isArray(p.calendar.next))p.calendar.next=[];
      if(!p.reports.sets)p.reports.sets={};
      if(!custom)seed.calendar.entries.forEach((entry,i)=>{
        const prior=p.calendar.entries[i];
        const combined={...entry,date:date(entry.day-1,p.calendar.start),...prior};
        if(extra&&prior&&!prior.published&&!prior.link&&!saved.editorialVersion){
          for(const k of Object.keys(old[i]||{}))if(prior[k]===old[i][k])combined[k]=entry[k];
        }
        p.calendar.entries[i]=combined;
      });
      if(!Array.isArray(p.media))p.media=[];
    }else if(product.n===26 && draft.promotion?.shared){
      const {shared,creators={},ads={},calendar={},reports}=draft.promotion;
      for(const [key,value] of Object.entries({...shared,fee:creators.fee,rate:creators.rate,sample:creators.samples,
        due:creators.due,position:calendar.position,daily:ads.daily,bid:ads.bid,roi:ads.roi,
        adName:ads.name,start:ads.start,terms:ads.keywords,post:ads.ownUrl})){
        if(value!=null&&value!=='')p[key]=value;
      }
      if(calendar.start){p.calendar.start=calendar.start;reschedule(p.calendar)}
      calendar.entries?.forEach((e,i)=>{if(p.calendar.entries[i])Object.assign(p.calendar.entries[i],e)});
      if(reports?.sets)p.reports=reports;
    }
    if((p.planRevision||0)<revision(product)||custom&&p.calendar.entries.length<14){
      // Only change known seed strings; drafts, dates, custom text and uploads belong to the merchant.
      if(tt && custom && p.planRevision==null && p.people.length===count && saved?.people?.length===q.ideas.length &&
        saved.objective===q.test[1] && p.cost===q.cost && p.rate===q.rate && +p.share===50 &&
        number(price)===custom.initialPrice(tt) && number(p.profit)===round(price*.1)){
        const previous=String(Math.ceil(price/Math.max(.1,price-p.cost-p.profit-price*p.rate*p.share/10000)*10)/10);
        if(p.roi===previous)p.roi=custom.roiTarget;
      }
      while(p.people.length<count)p.people.push(newPerson());
      custom?.upgrade(p,tt,q,standard,date);
      p.planRevision=revision(product);
    }
    if(extra)p.editorialVersion=1;
    const initial=p.defaultAdName;
    if(p.adName===initial||(!initial||!saved?.planRevision)&&[product.name,title].some(name=>[sku,product.sku,'DEMO-'+String(product.n).padStart(2,'0'),'Demo'].some(id=>
      p.adName===(tt?'GMV':'SP')+' · '+id+' · '+name)))p.adName=adName;
    p.defaultAdName=adName;
    return p;
  }
  function tikTokURL(url){
    try {
      const u=new URL(url);
      return u.protocol==='https:' && /(^|\.)tiktok\.com$/i.test(u.hostname) && /\/video\/\d+/.test(u.pathname);
    }catch{return false}
  }
  function eligibleMedia(person,end){
    return Boolean(end && date(0,end)===end && person.expiry && date(0,person.expiry)===person.expiry && person.chosen && +person.stage===4 && +person.license===1 &&
      person.expiry>=date() && person.expiry>=end && tikTokURL(person.url));
  }
  const activeMedia=(person,end)=>Boolean(person.use)&&eligibleMedia(person,end);
  function endDate(p) {
    const days=number(p.days);
    return p.start&&Number.isInteger(days)&&days>=1&&days<=365?date(days-1,p.start):'';
  }
  function context(product,tt,source,p=prepare(product,tt,source)) {
    const q=window.FCPromotionCatalog[product.n],custom=profile(product);
    const t=language,en=locale()==='en',english=en?window.FCCampaignSamples?.[product.n-1]:null;
    const copy=(value,initial,translated)=>value===initial && translated ? t(initial,translated):value;
    const local=custom?.localise || ((key,value)=>value);
    const values={};
    for(const k of ['cost','profit','rate','share','fee','sample','cap','period','cvr','bid','daily','days','roi'])values[k]=number(p[k]);
    for(const k of ['rate','share','cvr'])if(values[k]>100)values[k]=null;
    const days=Number.isInteger(values.days)&&values.days>=1&&values.days<=365?values.days:null;
    const end=endDate(p);
    const m=economy(p,source.price);
    const localized=en&&!custom&&window.FCEditorial&&window.FCFieldNotes?.[product.n]&&product.n!==12;
    const translated=localized?window.FCEditorial.series(product.n,tt,true):[],originals=localized?window.FCEditorial.series(product.n,tt):[];
    const entries=custom?custom.entries(p,tt,t):p.calendar.entries.map((r,i)=>{
      if(translated[i])return Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v===originals[i][k]?translated[i][k]:v]));
      const idea=q.ideas[i];
      if(!idea)return r;
      return {...r,topic:copy(r.topic,idea.topic,idea.am),shot:copy(r.shot,tt?idea.shoot:idea.amazonShot,idea.brief),
        format:en?(window.UII18n?.toEnglish?.(r.format)||r.format):r.format};
    });
    const sku=safeSku(source.sku,product),name=custom?.name(en)||t(product.name,q.english);
    const agreements=p.people.map(a=>agreement(p,a,tt));
    const commitments=totals(agreements,cents(source.price),cents(p.cost));
    const selected=p.people.flatMap((a,i)=>a.chosen?[i]:[]);
    const sourceName=custom?.name(false)||product.name;
    const label=(tt?'GMV':'SP')+' · '+sku+' · ';
    const converted=(k,v,base,eng)=>custom?local(k,v,tt,t):copy(v,base,eng);
    const {w130,adoptedFilm,gallery}=source.draft||{};
    const album=w130?.res?.gallery??gallery;
    const listing={title:w130?.res?.copy?.title??source.draft?.copy?.title??source.listing?.title??
      window.FCbrief?.[product.id]?.[tt?'tiktok':'amazon']?.title,
      photos:w130?.res?.gallery?.length??source.listing?.qty??(album?.length||null),
      film:adoptedFilm?.id && adoptedFilm.src ? adoptedFilm.version:null};
    return {agreements,commitments,listing,p,q:p.editorialVersion?{...q,ideas:window.FCEditorial.ideas(product.n)}:q,tt,t,en,money,custom,sku,name,brand:source.brand??product.brand,cc:!tt&&p.route==='cc',product,price:number(source.price),
      ...values,days,available:m.avail??null,commission:m.comm??null,cpc:m.cpc??null,ratio:m.ratio??null,acos:m.acos??null,
      budget:values.daily!=null&&days?round(values.daily*days):null,mode:p.mode,match:p.match,
      terms:tokens(p.terms),neg:tokens(p.neg),targets:[...new Set([...(p.targets||[]),...tokens(p.custom).map(s=>s.toUpperCase()).filter(v=>/^[A-Z0-9]{10}$/.test(v))])],
      objective:converted('objective',p.objective,q.test[+tt],english?.test[+tt]),adName:p.adName===label+sourceName?label+name:p.adName,
      start:p.start,end,productId:p.productId,ccStart:p.ccStart,due:p.due,entries,selected,people:p.people,
      rights:copy(p.rights,rights,'Organic publication on the agreed account only. Confirm paid use, edits and cross-platform rights separately.'),
      audience:converted('audience',p.audience,q.audience,english?.audience),
      goal:converted('goal',p.goal,q.request,english?.request),position:converted('position',p.position,q.position,english?.position),
      posts:new Set([p.post,...p.media.map(i=>entries[i]).filter(r=>r?.published).map(r=>r.link)].filter(tikTokURL)).size,
      authorized:p.people.filter(r=>activeMedia(r,end)).length};
  }
  function preview(product,tt){
    const source=read(product,tt);
    return context(product,tt,source);
  }
  return {followUpKeys,messageKeys,strategy,cents,agreement,effective,totals,slot,creatorRecords,selectCreator,restoreCreator,safeSku,date,endDate,reschedule,revision,signature,rights,number,money,read,prepare,context,preview,economy,language,eligibleMedia,activeMedia,tikTokURL,profile};
})();
