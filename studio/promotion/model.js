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
  function newPerson() {
    return {chosen:false,stage:0,license:0,url:'',expiry:'',invite:null,brief:null,sign:'',memo:'',handle:'',use:false};
  }
  function hasRecord(person) {
    return Boolean(person.handle?.trim() || person.invite!=null || person.brief!=null || person.memo ||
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
  function signature(p,brand,q){
    return JSON.stringify([p.fee,p.rate,p.sample,p.due,p.period,p.ccStart,p.cap,p.rights,p.goal,
      [brand,q.english].filter(Boolean).join(' '),p.people.map(a=>a.handle)]);
  }
  function prepare(product,tt,source) {
    const {draft,price}=source, sku=safeSku(source.sku,product);
    const q=window.FCPromotionCatalog[product.n],custom=profile(product);
    const title=custom?.name(false)||product.name;
    const adName=(tt?'GMV':'SP')+' · '+sku+' · '+title;
    const current=draft[slot(product)];
    const count=custom?.creators().ideas().length||q.ideas.length;
    let p=current?.edition===140 ? current : null;
    if(!p && window.FCStaticDemo && draft.promotion?.edition===140){
      p=structuredClone(draft.promotion);
    }
    const standard=q.ideas.map((r,i)=>({
      day:[1,3,6][i],topic:r.topic,hook:tt?r.tt:r.am,shot:tt?r.shoot:r.amazonShot,body:r.brief,end:r.end,
      format:(tt?['商品演示','细节近拍','买家问答']:['场景图文','对照实测','选购问答'])[i]
    }));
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
      if(!custom)seed.calendar.entries.forEach((entry,i)=>{p.calendar.entries[i]={...entry,...p.calendar.entries[i]}});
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
    const entries=custom?custom.entries(p,tt,t):p.calendar.entries.map((r,i)=>{
      const idea=q.ideas[i];
      if(!idea)return r;
      return {...r,topic:copy(r.topic,idea.topic,idea.am),shot:copy(r.shot,tt?idea.shoot:idea.amazonShot,idea.brief),
        format:en?(window.UII18n?.toEnglish?.(r.format)||r.format):r.format};
    });
    const sku=safeSku(source.sku,product),name=custom?.name(en)||t(product.name,q.english);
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
    return {listing,p,q,tt,t,en,money,custom,sku,name,brand:source.brand??product.brand,cc:!tt&&p.route==='cc',product,price:number(source.price),
      ...values,days,available:m.avail??null,commission:m.comm??null,cpc:m.cpc??null,ratio:m.ratio??null,acos:m.acos??null,
      budget:values.daily&&days?round(values.daily*days):null,mode:p.mode,match:p.match,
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
  return {slot,creatorRecords,selectCreator,restoreCreator,safeSku,date,endDate,reschedule,revision,signature,rights,number,money,read,prepare,context,preview,economy,language,eligibleMedia,activeMedia,tikTokURL,profile};
})();
