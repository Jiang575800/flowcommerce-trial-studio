/* Form, map, and Markdown export share the same merchant-facing document model.
   All content is plain text. Only view.js creates DOM elements. */
window.FCPlanBook=(()=>{
  'use strict';
  const model=window.FCPlan;
  const pct=n=>Number.isFinite(n)?Number(n.toFixed(2))+'%':'—';
  const factor=n=>Number.isFinite(n)&&n>=0?Number(n.toFixed(2))+'×':'—';
  const count=n=>n==null?'—':String(n);
  const nonempty=values=>values.filter(x=>x!=null && String(x).trim());
  const sampleTitle=(c,i)=>c.people[i].profile??(c.custom?c.custom.creators().niches(c)[i]:
    c.t(c.q.ideas[i]?.niche||'达人',window.FCCampaignSamples?.[c.product.n-1]?.niches?.[i]||'Creator'));
  function person(c,i) {
    return nonempty([c.people[i]?.handle?.trim(),sampleTitle(c,i)]).join(' · ');
  }
  function individual(c,i){
    const v=c.commitments.persons[i];
    return {...c,fee:v.fee==null?null:v.fee/100,rate:v.rateBp==null?null:v.rateBp/100,sample:v.samples,due:v.dueDate};
  }
  function detail(c,i){
    const r=c.people[i],personal=individual(c,i);
    if(c.custom&&c.custom.creators().detail)return c.custom.creators().detail(personal,i);
    if(c.p.editorialVersion)return window.FCEditorial.creator(c.product.n,i,c.tt,r,c.agreements[i],c.en);
    return {invite:r.invite??auto(c,i,'invite'),brief:r.brief??auto(c,i,'brief')};
  }
  const labels={invite:['英文邀约','Invitation'],brief:['拍摄任务书','Creative brief'],noReply:['未回复跟进','Follow-up'],confirm:['确认条件','Confirm terms'],dispatch:['寄样通知','Sample dispatch'],delivery:['交稿确认','Delivery'],renew:['授权与续约','Licensing and renewal']};
  function followUps(c,i){
    const {t}=c,d=detail(c,i);
    const hints={
      noReply:t('初次邀约后 48–72 小时仍未收到回复时使用。','Send once if the first invitation goes unanswered for 48–72 hours.'),
      confirm:t('对方表示有兴趣后，核对合作费用、寄样数量和交稿日。','Confirm the offer, samples and draft date before booking.'),
      dispatch:c.commitments.persons[i].samples>0
        ?t('确认样品已发出后，再通知达人查收。','Use only after the sample has shipped.')
        :t('当前未安排寄样，拍摄前先核对商品款式。','No shipment planned. Confirm the exact product before filming.'),
      delivery:t('临近交稿日时，确认初稿、披露说明和发布时间。','Check the draft, disclosure and posting date as the deadline approaches.'),
      renew:t('发布后洽谈使用范围与期限，获得书面授权后再投放。','Agree on usage and duration. Wait for written permission before running ads.')
    };
    return model.followUpKeys.filter(key=>d[key]!=null).map(key=>({
      key,label:t(...labels[key]),text:d[key],hint:hints[key]
    }));
  }
  function auto(c,i,key){
    const person=c.people[i], body=template(c,i,key);
    if(!person?.creator || !body || c.cc)return body;
    if(key==='brief')return person.handle+' · '+(c.tt?'TikTok Shop':'Amazon')+'\n\n'+body;
    if(person.creator.source==='recommended'&&person.creator.idea){
      return body.replace('\n\n',()=>'\n\nHere’s a filming idea for your channel. '+person.creator.idea+'\n\n');
    }
    const example=window.FCCreatorPicker?.videoUrl?.(person.creator);
    if(example)return body.replace('\n\n','\n\nYour TikTok post caught our eye ('+example+'). We’d love to see your own approach.\n\n');
    const setting=person.creator.setting;
    if(!setting)return body;
    return body.replace('\n\n','\n\nWe’d love to see your take on '+setting+'. ');
  }
  function template(c,i,key){
    const personal=individual(c,i);
    const {tt,q,people,brand,fee,money,rate,due,sample,custom}=personal;
    if(custom)return custom.creators()[key](personal,i);
    if(!c.singleCreator&&c.p.editorialVersion)return window.FCEditorial.creator(c.product.n,i,c.tt,{...people[i],[key]:null},c.agreements[i],c.en)[key];
    const idea=q.ideas[i]||q.ideas[0],hook=tt?idea.tt:idea.am;
    if(key==='brief')return [hook,idea.brief,idea.end,q.risk,tt?'Link the correct Shop product and disclose the partnership in the video.':'Use the agreed link, disclose sponsorship and do not solicit a customer review.'].join('\n\n');
    const pay=tt?(rate>0?'We offer '+rate+'% commission on eligible TikTok Shop sales.':'Let’s agree on commission before proceeding.'):
      (fee>0?'We propose '+money(fee)+' for one original post.':'Please share your rate for one original post.');
    return ['Hi '+(people[i].handle?.trim()||'there')+',',
      'Would you like to feature '+nonempty([brand,q.english]).join(' ')+'? One possible angle is “'+hook+'” '+idea.brief,
      nonempty([pay,sample>0?'We can provide '+sample+' sample'+(sample===1?'':'s')+'.':'',due?'Would a draft by '+due+' work for you?':'']).join(' '),
      'Please share your honest experience and disclose the partnership clearly. We’ll agree on paid use or editing separately.'].join('\n\n');
  }
  function activity(c){
    if(c.custom)return c.custom.creators().cc(c);
    return nonempty(['Introduce '+[c.brand,c.q.english].filter(Boolean).join(' ')+'.',c.q.ideas[0].brief,c.q.risk,
      c.rate?'The proposed bonus is '+c.rate+'% on eligible sales.':'',
      'Share your experience, disclose the relationship and use the approved product link. Additional usage requires separate permission.']).join('\n\n');
  }
  const titles=c=>{
    const {t,tt}=c;
    return {home:t('推广策略','Campaign strategy'),ads:tt?'Product GMV Max':'Sponsored Products',
      creators:t('达人合作','Creator partnerships'),calendar:tt?t('自营账号运营','Owned account content'):t('站外账号运营','External content'),
      reports:t('数据复盘','Performance review')};
  };
  const period=c=>c.start&&c.end?c.start+' – '+c.end:c.t('排期待定','Dates not set');
  function stats(c,tab) {
    const {t,tt,money:m,selected,entries}=c;
    if(tab==='home')return [[t('观察期预算','Planned spend'),m(c.budget)],[t('日预算','Daily limit'),m(c.daily)],
      [t('单件可用广告费','Ad spend per item'),m(c.available)],[tt?t('收入花费比参考','Revenue / cost'):t('目标 ACoS 上限','ACoS ceiling'),tt?factor(c.ratio):pct(c.acos)]];
    if(tab==='ads')return [[t('日预算','Daily budget'),m(c.daily)],[t('观察期预算','Planned spend'),m(c.budget)],
      ...(tt?[[t('平台目标 ROI','Target ROI'),factor(c.roi)],[t('单件收入花费比参考','Unit revenue / cost'),factor(c.ratio)]]:
        [[t('起始竞价','Starting bid'),m(c.bid)],[t('参考 CPC 上限','CPC ceiling'),m(c.cpc)]])];
    if(tab==='creators')return c.cc?[[t('奖励佣金','Bonus rate'),pct(c.rate)],[t('预算上限','Budget cap'),m(c.cap)],[t('活动开始日','Start'),c.ccStart||'—'],[t('活动天数','Days'),count(c.period)]]:
      c.singleCreator?[[t('合作意向','Shortlisted'),String(selected.length)],[tt?t('成交佣金','Commission'):t('单条约稿费','Post fee'),tt?pct(c.rate):m(c.fee)],
       [t('计划寄样','Samples'),c.sample===null?'—':String(selected.length*c.sample)],[t('期望交稿日','Draft due'),c.due||'—']]:
      [[t('合作意向','Shortlisted'),String(selected.length)],[t('计划寄样','Samples'),count(c.commitments.samples)],
       [t('固定费合计','Fixed fees'),usd(c.commitments.fixed)],[t('寄样与固定费估算','Samples and fees'),usd(c.commitments.upfront)]];
    if(tab==='calendar')return [[t('计划内容','Planned'),String(entries.length)],[t('已发布','Published'),String(entries.filter(e=>e.published).length)],
      [t('计划首日','Start'),c.p.calendar.start||'—'],[t('计划末日','End'),entries.map(r=>r.date).filter(Boolean).sort().pop()||'—']];
    return [];
  }
  const usd=n=>n==null?'—':model.money(n/100);
  function home(c){
    const sections=model.strategy(c).map(({fields:f})=>({title:f.title,paragraphs:nonempty([f.body,f.evidence,f.next])}));
    if(c.custom){
      const [buyers,launch]=c.custom.overview(c);
      Object.assign(sections[1],{headers:buyers.headers,rows:buyers.rows});
      sections[2].paragraphs.push(...launch.paragraphs);
    }
    return sections;
  }
  function basis(c){
    const {t,tt,p,money:m}=c,b=c.commitments;
    return {title:t('计划成本与归因口径','Planned costs and attribution'),paragraphs:[
      t('只统计已选方向。寄样以单件成本估算，按实际货品、运费和履约明细核销，避免重复扣费。佣金按每位达人归因订单分算。','Only shortlisted creators count. Reconcile estimated samples against goods, shipping and fulfillment once. Calculate each commission on attributed orders.')],
      headers:[t('预算依据','Plan basis'),t('当前设置','Campaign value')],
      rows:[...(c.listing.title?[[t('上架标题','Listing title'),c.listing.title]]:[]),
        [t('已选商品图','Selected photos'),count(c.listing.photos)],
        [t('上架已采用成片','Adopted listing video'),c.listing.film?(String(c.listing.film).startsWith('V')?'':'V')+c.listing.film:'—'],
        [tt?'TikTok Shop ID':'ASIN',p.productId||'—'],[t('商品链接','Listing'),p.landing||'—'],[t('售价','Price'),m(c.price)],[t('单件成本','Cost per item'),m(c.cost)],
        [t('预留利润 / 件','Retained profit per item'),m(c.profit)],[t('计佣订单占比','Commissionable share'),pct(c.share)],
        [t('平均佣金 / 件','Average commission per item'),m(c.commission)],[t('广告预算','Ad spend'),m(c.budget)],
        ...(c.cc?[[t('活动上限','Campaign cap'),m(c.cap)]]:[[t('寄样成本估算','Sample cost'),usd(b.sampleCost)],[t('固定费','Fixed fees'),usd(b.fixed)],
        [t('广告、寄样与固定费合计','Ads, samples and fees'),b.upfront==null||c.budget==null?'—':usd(model.cents(c.budget)+b.upfront)]])]};
  }
  function targeting(c){
    const {t,tt,p}=c;
    if(tt){
      const selected=p.media.map(i=>c.entries[i]).filter(Boolean);
      const rows=[[t('店铺商品卡','Product card'),p.productId||t('请关联店铺商品','Link the shop item')]];
      for(const row of selected)rows.push([row.topic,row.published&&model.tikTokURL(row.link)?row.link:row.published?t('补充已发布原帖链接','Add post link'):t('计划发布','Planned')]);
      if(model.tikTokURL(p.post))rows.push([t('自营原帖','Owned post'),p.post]);
      c.people.forEach((r,i)=>{if(model.activeMedia(r,c.end))rows.push([person(c,i),r.url+' · '+t('授权至 ','Rights through ')+r.expiry])});
      return {title:t('本轮商品与素材','Product and creative selection'),headers:[t('素材','Creative'),t('来源与状态','Source and availability')],rows,
        paragraphs:[t('选题须发布、关联正确商品并核验广告权限后才可用于投放。','Verify publication, the product link and ad usage rights before using an asset.')]}
    }
    const match=t(c.match,({'精准匹配':'Exact','词组匹配':'Phrase','广泛匹配':'Broad'})[c.match]||c.match);
    const copies=[];
    if(c.mode==='keyword')copies.push({label:t('投放关键词','Campaign keywords')+' · '+match,text:c.terms.join('\n')});
    if(c.mode==='product')copies.push({label:t('目标 ASIN','Target ASINs'),text:c.targets.join('\n')});
    if(c.mode!=='product'&&c.neg.length)copies.push({label:t('否定词候选','Negative keyword candidates'),text:c.neg.join('\n')});
    const mode=c.mode==='product'?t('手动商品定向','Manual product targeting'):c.mode==='keyword'?t('手动关键词定向','Manual keyword targeting'):t('自动定向','Automatic targeting');
    return {title:t('当前定向','Current targeting')+' · '+mode,copies,paragraphs:[
      t('按相关性审核搜索词，保留有成交且成本达标的词。排除词需先核对买家意图。','Review relevance and retain converting queries within budget. Check shopper intent before excluding a term.')]};
  }
  function ads(c) {
    const {t,tt,money:m,p}=c;
    const note=[];
    if(tt){
      if(c.roi&&c.budget)note.push(t('若预算用满且达到目标，对应活动期成交额为 '+m(c.roi*c.budget)+'。其中包含自然成交，不能直接视为增量收入或利润。','At full spend and target ROI, total campaign revenue would be '+m(c.roi*c.budget)+'. This includes organic orders and is not incremental revenue or profit.'));
      if(c.roi&&c.ratio&&c.roi<c.ratio)note.push(t('平台目标低于单件测算参考值。请先核对实际计佣比例、退款与履约费用，再考虑扩量。','The target falls below the unit-cost reference. Reconcile commission share, returns and fulfillment before scaling.'));
    }else if(c.bid&&c.cpc!==null&&c.bid>c.cpc)note.push(t('起始竞价超过按计划转化率估算的 CPC 上限。','The opening bid exceeds the CPC limit at the planned conversion rate.'));
    return [
      {title:t('投放目标与成本','Objective and costs'),paragraphs:nonempty([c.objective,...note,p.adsNotes]),
       headers:[t('决策参数','Parameter'),t('当前计划','Current plan')],
       rows:[[t('活动名称','Campaign'),c.adName],[t('投放商品','Advertised item'),c.productId||'—'],[t('观察期','Period'),period(c)],
         [t('单件可用广告费','Ad spend per item'),m(c.available)],...(tt?[[t('预计计佣订单占比','Commissionable share'),pct(c.share)]]:
         [[t('预估转化率','Estimated conversion'),pct(c.cvr)],[t('目标 ACoS 上限','ACoS ceiling'),pct(c.acos)]])]},
      targeting(c),...(c.custom?c.custom.ads(c):[])
    ];
  }
  function creators(c) {
    const {t,p,selected}=c;
    const rows=selected.map(i=>{
      const r=c.people[i];
      const stage=[t('待沟通','To contact'),t('已沟通','Contacted'),t('已确认合作','Confirmed'),t('已寄样','Sample sent'),t('已交付','Delivered')][+r.stage];
      const license=+r.license===1&&r.expiry>=model.date()?t('已核验至 ','Verified through ')+r.expiry:
        +r.license===2||r.expiry&&r.expiry<model.date()?t('已失效','Expired'):t('未核验','Unverified');
      return [person(c,i),stage,license];
    });
    const signature=model.signature(p,c.brand,c.q);
    const directions=selected;
    const changed=c.cc?p.ccDraft!=null&&p.ccSign!==signature:directions.some(i=>{
      const r=c.people[i];
      return model.messageKeys.some(k=>r[k]!=null)&&r.sign!==model.signature(p,c.brand,c.q,i,c.tt);
    });
    const check=changed?t('合作条件有变动，发送前请核对手动编辑的文案。','Terms changed. Check edited messages before sending.'):'';
    const result=[{title:t('合作条件与进度','Terms and status'),paragraphs:nonempty([c.goal,c.rights,p.creatorNotes,check]),
      ...(!c.cc&&rows.length?{headers:[t('合作对象或方向','Creator or niche'),t('合作进度','Status'),t('广告授权','Ad rights')],rows}:{})}];
    if(!c.cc && !selected.length) {
      result[0].paragraphs.unshift(t('先选择一位达人和拍摄方向，再生成邀约与拍摄任务书。','Select a creator and a content angle to draft an invitation and creative brief.'));
      return result;
    }
    if(c.cc)result.push({title:t('品牌合作活动','Creator Connections'),copies:[{label:t('英文活动说明','Campaign invitation'),text:p.ccDraft??activity(c)}]});
    else for(const i of directions){
      const r=c.people[i];
      if(c.singleCreator){
        result.push({title:person(c,i),paragraphs:nonempty([r.creator?'https://www.tiktok.com/'+r.creator.handle:'',r.url,r.memo]),copies:[
          {label:t('英文邀约','Invitation'),text:r.invite??auto(c,i,'invite')},
          {label:t('拍摄任务书','Creative brief'),text:r.brief??auto(c,i,'brief')}]});
        const follow=followUps(c,i);
        if(follow.length)result.push({title:t('英文跟进消息','Follow-up messages'),followUp:true,copies:follow});
        continue;
      }
      const d=detail(c,i),v=c.commitments.persons[i];
      const state=[t('待沟通','To contact'),t('已沟通','Contacted'),t('已确认合作','Confirmed'),t('已寄样','Sample sent'),t('已交付','Delivered')][+r.stage];
      const verified=model.eligibleMedia(r,c.end);
      result.push({title:nonempty([r.handle,d.profile??sampleTitle(c,i)]).join(' · '),
        paragraphs:nonempty([d.screen,d.avoid,r.creator?'https://www.tiktok.com/'+r.creator.handle:'',r.url,r.memo]),
        headers:[t('合作条件','Terms'),t('拟议安排','Proposed terms')],
        rows:[[t('人选与进度','Status'),(r.chosen?t('已选','Selected'):t('候选','Candidate'))+' · '+state],
          [t('成交佣金与单笔估算','Commission per order'),pct(v.rateBp==null?null:v.rateBp/100)+' · '+usd(v.commission)],
          [t('寄样数量','Samples'),count(v.samples)],[t('固定费用','Fixed fee'),usd(v.fee)],
          [t('交稿日期','Draft due'),v.dueDate||t('待商定','To agree')],
          [t('授权与剪辑','Rights and editing'),(verified?t('广告授权覆盖观察期','Ad use verified'):t('广告授权待核验','Ad permission unverified'))+' · '+(r.expiry||'—')+' · '+c.rights]],
        copies:Object.entries(labels).filter(([k])=>d[k]).map(([k,pair])=>({label:t(...pair),text:r.creator&&r[k]==null&&['invite','brief'].includes(k)?auto(c,i,k):d[k]}))});
    }
    if(c.custom)result.push(...c.custom.creators().plan(c));
    return result;
  }
  function calendar(c){
    const {p,t}=c;
    const entries=c.entries.map(r=>({title:[r.date,r.topic].filter(Boolean).join(' · '),
      paragraphs:nonempty([r.format+' · '+(r.published?t('已发布','Published'):t('计划发布','Planned')),r.shot,r.kpi&&t('复盘指标 · ','Measure · ')+r.kpi,r.link]),
      copies:[{label:t('英文开场与口播','Opening and script'),text:nonempty([r.hook,r.body,r.end]).join('\n\n')},
              {label:t('发布文案与标签','Caption and tags'),text:nonempty([r.caption??r.hook,r.tags]).join('\n\n')}]}));
    const queue=p.calendar.next.map(r=>[r.date,r.topic,r.shot]);
    return [{title:t('账号定位与受众','Positioning and audience'),paragraphs:nonempty([c.position,c.audience,p.calendarNotes]),
      headers:[t('日期','Date'),t('内容','Topic'),t('发布状态','Status')],rows:c.entries.map(r=>[r.date,r.topic,r.published?t('已发布','Published'):t('计划发布','Planned')])},
      ...(c.custom?c.custom.calendar(c):[]),...entries,...(queue.length?[{title:t('下轮选题','Next topics'),headers:[t('日期','Date'),t('选题','Topic'),t('拍法','Direction')],rows:queue}]:[])];
  }
  function decision(c,kind,row){
    const {t,money:m}=c;
    if(row.orders==null)return t('补齐成交数据后评估。','Add order data before reviewing.');
    if(kind==='content')return row.orders?t('保留成交场景，只换开场做下一轮对照。','Retain the converting scene and test a new opening.'):
      row.clicks?t('已有商品点击，检查链接对应款式、售价与配送承诺。','Clicks but no orders. Check variant, price and delivery.'):t('先核对挂车，再把商品动作提前到开头。','Check the link and demonstrate the product earlier.');
    if(kind==='creators'){
      if(!row.orders)return t('核对发帖、挂车和成交窗口，先暂停追加寄样。','Check the post, product link and attribution before sending more samples.');
      if(c.cost===null||row.spend==null||row.sales==null)return t('先补齐订单成本与合作支出。','Add order cost and partnership spend first.');
      const left=row.sales-row.spend-c.cost*row.orders;
      return t('扣除货品等成本与合作费用后余 ','After order and creator costs · ')+m(left)+(left>0?t('，扣除退款后再谈续约。','. Check refunds before renewal.'):t('，先调整合作条件。','. Revisit the deal.'));
    }
    if(c.tt){
      if(!(row.spend>0))return t('检查是否有消耗、合资格素材与商品库存。','Check spend, eligible creatives and stock.');
      const ratio=row.sales/row.spend;
      return t('活动 ROI ','Reported ROI ')+factor(ratio)+(c.roi&&ratio<c.roi?t('，低于目标。先核对付费点击转化与素材可用性。',', below target. Review paid conversion and creative eligibility.'):
        t('，分开核对自然成交、退款和佣金再决定预算。','. Reconcile organic sales, returns and fees before scaling.'));
    }
    if(!row.orders)return row.spend?t('已花费 ','Spent ')+m(row.spend)+t('，尚无订单。核对归因窗口和词义，再决定降价或排除。',' with no orders. Check attribution and relevance before bidding down or excluding.'):t('等待有效点击与完整归因。','Wait for clicks and attribution.');
    if(!(c.available>0))return t('先核对每单成本和预留利润。','Check costs and profit settings.');
    const delta=row.spend/row.orders-c.available;
    return t('每单广告费 ','Spend per order ')+m(row.spend/row.orders)+(delta>0?t('，高出目标 ',' above target by ')+m(delta)+t('。优先调整低效搜索词。','. Revisit inefficient targets.'):t('，在目标内。核对退款后再扩量。',', within goal. Review returns before scaling.'));
  }
  function reports(c){
    const {p,t}=c;
    const list=[];
    for(const k of ['ads','creators','content']){
      const set=p.reports.sets[k];
      if(!set?.rows?.length||set.demo)continue;
      const label=k==='ads'?titles(c).ads:k==='creators'?titles(c).creators:titles(c).calendar;
      list.push({title:label,paragraphs:nonempty([set.source]),
        headers:[t('对象','Item'),t('展示或观看','Views'),t('点击','Clicks'),t('花费','Spend'),t('订单','Orders'),t('销售额','Revenue'),t('下一步','Action')],
        rows:set.rows.map(r=>[r.label,count(r.views),count(r.clicks),c.money(r.spend),count(r.orders),c.money(r.sales),decision(c,k,r)])});
    }
    const ads=p.reports.sets.ads;
    if(ads?.rows?.length&&!ads.demo&&ads.ledger){
      const fields=[['receipts','退款前实收','Receipts before refunds'],['refunds','退款','Refunds'],['commission','达人佣金','Commission'],
        ['fixed','合作及寄样','Fees and samples'],['costs','货品、履约、平台等成本','Product, fulfillment and platform costs']];
      const amounts=fields.map(([k])=>model.number(ads.ledger[k]));
      const spend=ads.rows.reduce((sum,r)=>sum+r.spend,0);
      const total=amounts.includes(null)?null:amounts[0]-amounts.slice(1).reduce((a,b)=>a+b,0)-spend;
      list.push({title:t('订单利润核对','Profit reconciliation'),headers:[t('收支项目','Line item'),'USD'],
        rows:[...fields.map(([,zh,en],i)=>[t(zh,en),c.money(amounts[i])]),[t('广告支出','Ad spend'),c.money(spend)],
          [t('扣除成本后的利润','Profit after costs'),c.money(total)]]});
    }
    return [{title:t('复盘记录','Review notes'),paragraphs:nonempty([p.note,!list.length&&t('尚未导入报表。','No reports imported.')||'',
      t('同一订单可能出现在多个渠道，不将渠道销售额相加。','Do not add channel revenues if they share attributed orders.')])},...list];
  }
  function build(c,id) {
    const sections=({home,ads,creators,calendar,reports})[id](c);
    if(id==='reports')sections.push(basis(c));
    if(c.p.editorialVersion&&id!=='home'&&!(id==='creators'&&c.singleCreator)){
      const extra=window.FCEditorial.strategy(c.product.n,c.tt,c).filter(b=>b.section===id)
        .map(({fields:f})=>({title:f.title,paragraphs:nonempty([f.body,f.evidence,f.next])}));
      sections.splice(1,0,...extra);
    }
    return {id,title:titles(c)[id],stats:stats(c,id),sections};
  }
  return {titles,build,person,auto,detail,followUps,individual,activity,decision,period};
})();
