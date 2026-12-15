/* Only this catalogue identity has the packing and travel playbooks. */
window.FC12Promotion=(()=>{
  'use strict';
  const matches=p=>p?.n===12 && p.id==='demo-B08JTPNQP1' && p.original==='B08NC27SNG';
  const name=en=>en?'Vorspack Travel Toiletry Bag':'Vorspack 中号旅行洗漱包';
  const local=(tt)=>({
    audience:['临行前只带一只随身箱的短途旅客，以及在酒店和健身房需要快速取用洗护用品的人。','Weekend travelers packing a carry-on and people who need their essentials within reach at a hotel or after the gym.'],
    goal:['用真实物品展示三个小网袋、长拉链网袋和独立前袋的分工。先拍主仓合上时从前袋取物，再拍小瓶归位，最后提起侧环放入行李箱。','Show the three open mesh pockets, the longer zip mesh pocket and the separate front pocket. Take out a small item with the top zipped, sort the bottles and lift the kit into a carry-on.'],
    position:['从收拾行李到入住酒店，每次实测一个收纳问题，让观众看清放得下什么、怎么拿、哪些需要另装。','Follow a kit from packing to check-in. Answer one question at a time about fit, quick access and what to pack separately.'],
    objective:tt?['比较前袋取物、小瓶分区和酒店小台面三个开场，结合付费商品点击率、转化率和退款后利润决定下一轮素材。','Compare front-pocket access, bottle sorting and small-counter openings. Select the next creative using paid product clicks, conversion and contribution after returns.']:
      ['先找出能成交的旅行洗漱包和 Dopp kit 搜索词，再验证网袋与独立前袋是否带来更低的每单广告成本。','Discover converting travel toiletry bag and Dopp kit queries. Test whether mesh and front-pocket terms lower the ad cost per order.']
  });
  function upgrade(p,tt,q,standard,date) {
    const prior={audience:q.audience,goal:q.request,position:q.position,objective:q.test[+tt]};
    const next=local(tt);
    for(const key of Object.keys(prior))if(p[key]===prior[key])p[key]=next[key][0];
    const base=window.FC12PromotionCalendar.entries(tt,false);
    const {entries,start}=p.calendar;
    for(const [i,row] of base.entries()){
      if(!entries[i]){
        entries.push({...row,date:date(row.day-1,start),published:false,link:''});
        continue;
      }
      const saved=entries[i];
      // Never rewrite a published post or an entire old row to fill a newly added field.
      for(const [key,value] of Object.entries(row)){
        if(saved[key]==null || (!saved.published && !saved.link && standard[i]?.[key]===saved[key]))saved[key]=value;
      }
    }
  }
  function entries(p,tt,t) {
    const zh=window.FC12PromotionCalendar.entries(tt,false),en=window.FC12PromotionCalendar.entries(tt,true);
    return p.calendar.entries.map((row,i)=>{
      const view={...row};
      for(const k of ['topic','shot','format','kpi'])if(zh[i] && view[k]===zh[i][k])view[k]=t(zh[i][k],en[i][k]);
      return view;
    });
  }
  function localise(key,value,tt,t){
    const pair=local(tt)[key];
    return pair && value===pair[0]?t(...pair):value;
  }
  function overview(c){
    const {t,tt}=c;
    return [
      {title:t('买家为什么会换一只洗漱包','Why shoppers switch kits'),
       headers:[t('情境','Occasion'),t('买家想解决的问题','What gets in the way'),t('必须看得见的证据','What to show')],
       rows:[
        [t('周末随身箱','Weekend carry-on'),t('瓶子混在一起，到了酒店要全部倒出来。','Travel bottles disappear underneath other items.'),t('俯拍主仓装好物品，手指依次取出三个小网袋里的小瓶。','Pack the main compartment, then lift a bottle from each of the three open mesh pockets.')],
        [t('入住与晨间洗漱','Late arrival'),t('东西已经收好，还要找一支牙膏。','Toothpaste is needed after everything is zipped.'),t('保持主仓拉合，单开前袋取出小支牙膏。','Keep the top zipped and reach into the front pocket for a small tube of toothpaste.')],
        [t('出差或健身','Business or gym'),t('小配件容易沉底，买前难判断尺寸。','Small accessories get lost and scale is hard to judge.'),t('拍长网袋拉链、侧提环和包体入箱的连续动作，用常用物展示比例。','Zip small items into the inner pocket, lift by the side loop and place the kit in a bag for scale.')]
       ]},
      {title:t('本轮试销顺序','Launch sequence'),
       paragraphs:tt?[t('先用自营账号发布能拍清取物动作的内容，再邀请短途旅行和整理类达人分别演示。记录真实帖子链接与使用权，优先把能带来商品点击和订单的合资格视频交给 GMV Max。','Publish a clear quick-access demonstration first. Brief packing and organization creators separately. Track post links and rights, then make eligible videos with product clicks and orders available to GMV Max.')]:
       [t('先用商品广告识别消费者实际使用的品类词，再评估带前袋、网袋等功能要求的搜索。站外账号按选题分别跟踪，避免在同一轮同时改售价、主图和竞价。','Discover category queries through Sponsored Products, then examine searches for a front zip or mesh pockets. Track external posts separately and avoid changing price, main image and bids together.')]}
    ];
  }
  return {matches,name,revision:2,roiTarget:'3.9',upgrade,localise,entries,overview,initialPrice:tt=>tt?14.99:15.99,
    ads:c=>window.FC12PromotionAds(c),creators:()=>window.FC12PromotionCreators,calendar:c=>window.FC12PromotionCalendar.plan(c)};
})();
