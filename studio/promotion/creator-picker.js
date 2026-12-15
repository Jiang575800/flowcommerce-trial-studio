// 两个推广入口共用。公开目录只保留可跳转的账号与注明日期的公开指标。
window.FCCreatorPicker=(()=>{
  'use strict';
  const topics = {
    travel:['旅行','Travel'],fashion:['穿搭','Fashion'],fitness:['健身','Fitness'],
    diy:['家居手作','Home & DIY'],pet:['宠物','Pets'],car:['汽车','Automotive'],
    homeschool:['教育','Education'],nail:['美甲','Nail art'],tech:['数码','Tech']
  };
  // 粉丝和均播为榜单约数。账号昵称通过 TikTok oEmbed 核对，末两列是建议的合作场景。
  const directory = {
    travel:[
      ['thewandercoach','Ben | The Wander Coach',73700,247150,'酒店入住','a hotel check-in'],
      ['pictureperfectwrld','Luis – Picture Perfect World',89400,211750,'旅行攻略','a trip-planning guide'],
      ['travel.w.emma','travel.w.emma',126400,183596,'邮轮度假','a cruise packing list'],
      ['drunkghost_','drunkghostadventures',153800,305700,'户外出行','an outdoor adventure'],
      ['howsweethesound','howsweethesound',495900,279587,'季节旅行','a seasonal travel diary']
    ],
    fashion:[
      ['acoolgirlguide','acoolgirlguide',21400,222700,'配饰搭配','an accessories roundup'],
      ['sophia.haleas','Phe Phe’s Finds',38500,185800,'运动穿搭','a sporty everyday look'],
      ['rosethrives','Rose Thrives',85100,237950,'日常穿搭','a practical styling guide'],
      ['itsashleykelly','Ashley Kelly',29300,243850,'城市通勤','a city commute']
    ],
    fitness:[
      ['reesejonessss','reesejonesss',54200,1350000,'健身日常','a gym routine'],
      ['parmidaakeshani','parmidaakeshani',315200,632400,'健身教学','a workout walkthrough'],
      ['thekestlerlloyd','Kestler Lloyd | Fitness Coach',114100,201500,'力量训练','a strength training session'],
      ['jennvicioso','Jennifer Vicioso',19100,195000,'运动生活','an active day out']
    ],
    diy:[
      ['itsbuiltbymiles','Miles Andrews',22500,477685,'家居安装','a hands-on installation'],
      ['hanmade.details','Hannah',170300,420810,'居家手作','a home DIY project'],
      ['rubylbc1','Lauren Campanella',47300,215458,'手工整理','a craft room refresh'],
      ['theweekendbuilder','The Weekend Builder',373500,292700,'周末改造','a weekend makeover'],
      ['lizpacini','Liz Pacini',375600,206900,'家居布置','a home styling project']
    ],
    pet:[
      ['doctor_tori','Doctor_Tori',144200,826940,'猫狗日常','a day at home with pets'],
      ['ocpetdr','Dr. Andrew Lewis',47300,53213,'宠物照护','a daily pet care routine'],
      ['thepainfreepettrainer','TPFPT | thepainfreepettrainer',200300,115647,'宠物训练','a pet training routine'],
      ['savalife005','Savalife005',15900,146708,'养宠入门','a first-time pet owner guide']
    ],
    car:[
      ['2jz_rotary','2jz_rotary',281200,699170,'用车入门','a first-time driver guide'],
      ['georgesavestheworld','George boulajeris',35700,281750,'车主日常','a day on the road'],
      ['americascarguy','America’s Car Guy',447500,133350,'车品实测','a hands-on car accessory test'],
      ['802garage','Aaron - 802 Garage',362400,129240,'车库改装','a garage project']
    ],
    homeschool:[
      ['tionnateaches','Tionna M.Ed | Homeschool Mom',151600,7510,'读写教学','a reading and writing lesson'],
      ['skylerlace','Skyler Lace',30200,6066,'家庭手作','a family craft session'],
      ['haileehannick','HaileeHannick',242400,9118,'课堂教学','a classroom activity']
    ],
    nail:[
      ['dreamnailsbykissy','Dream Nail Academy',53500,125200,'美甲教学','a nail care tutorial'],
      ['sherlnails8','sherl_nails',140100,701550,'美甲设计','a nail art demonstration'],
      ['clawsbyqa','quynh-anh 💅🏻',221800,275500,'美甲工具','a nail tool walkthrough']
    ],
    tech:[
      ['pbkreviews','PBKreviews',257700,80500,'数码开箱','a tech unboxing'],
      ['retrotechlab','RetroTech Lab',329100,114800,'实用小工具','an everyday gadget test'],
      ['circuitboredd','circuitboredd',430700,14800,'桌面搭建','a desk setup'],
      ['ufdtech','UFD Tech',459600,5900,'电脑配件','a computer accessory roundup']
    ]
  };
  function initialTopic(product) {
    const patterns = [
      ['pet',/猫|貓|宠物|寵物|\b(cat|pet)\b/i],['car',/车|車|轮胎|胎压|胎壓|皮卡|tire|truck|car /i],
      ['nail',/指甲|美甲|nail/i],['travel',/旅行|收纳袋|双肩|雙肩|出行|travel|backpack/i],
      ['fashion',/穿搭|挎包|手提|服饰|服飾|fashion|tote/i],['fitness',/健身|运动|運動|gym/i],
      ['homeschool',/铅笔|鉛筆|塑封|pencil|laminat/i],['tech',/数码|數碼|耳机|耳機|打印|列印|tech|print/i]
    ];
    return patterns.find(([,re])=>re.test(product))?.[0]||'diy';
  }
  const valid = handle=>typeof handle==='string' && /^@[\w.]{1,24}$/.test(handle);
  const language=(zh,en)=>window.UII18n?.locale==='en'?en:window.UII18n?.locale==='zh-Hant'?(window.UII18n.toT?.(zh)??zh):zh;
  function el(tag,cls,text){
    const n=document.createElement(tag);
    if(cls)n.className=cls;
    if(text!=null)n.textContent=text;
    return n;
  }
  function button(text,fn,cls=''){
    const b=el('button',cls,text);
    b.type='button';b.onclick=fn;
    return b;
  }
  function link(text,url) {
    const a=el('a','',text+' ↗');
    a.target='_blank';a.rel='noopener noreferrer';a.href=url;
    return a;
  }
  function select(label,values,current) {
    const s=el('select');
    s.setAttribute('aria-label',label);
    values.forEach(([value,text])=>s.add(new Option(text,value)));
    s.value=current;
    return s;
  }
  function mount(host,{market='US',product,selected,onGenerate,angles=[],angle=0,saved=[],shopEnabled=true}) {
    const t=language, root=el('section','cp-picker'),head=el('div','cp-toolbar'),tabs=el('div','cp-tabs');
    root.dataset.noI18n='';
    const filters=el('div','cp-tools'),status=el('div','cp-status'),list=el('div','cp-list');
    status.setAttribute('role','status');
    const details=el('div','cp-details'),footer=el('div','cp-footer'),who=el('strong');
    const direction=select(t('拍摄方向','Content angle'),angles.map((name,i)=>[i,name]),angle);
    let current=null, pending=null, topic=initialTopic(product);
    const submit=button(t('生成邀约方案','Draft invitation'),()=>{
      if(current&&root.isConnected)onGenerate(current,Number(direction.value));
    },'cp-generate');
    const heading=el('h3','',t('选择合作达人','Choose a creator'));
    head.append(heading,tabs);
    footer.append(who);
    if(angles.length) {
      const label=el('label','',t('拍摄方向','Content angle'));
      label.append(direction);footer.append(label);
    }
    footer.append(submit);
    root.append(head,filters,status,list,details,footer);
    host.replaceChildren(root);
    function pick(row) {
      current=row;
      submit.disabled=!row;
      who.textContent=row?.handle||t('请选择一位达人','Select one creator');
      for(const card of list.children)card.classList.toggle('cp-chosen',card.querySelector('input')?.checked===true);
    }
    const format=new Intl.NumberFormat(window.UII18n?.locale||'zh-Hans',{notation:'compact',maximumFractionDigits:1});
    const num=n=>Number.isFinite(n)?format.format(n):'—';
    function show(rows){
      list.replaceChildren();
      pick(null);
      for(const row of rows) {
        if(!valid(row.handle))continue;
        const card=el('div','cp-row'),label=el('label','cp-identity'),radio=el('input');
        radio.type='radio';radio.name='creator-choice';radio.value=row.handle;
        radio.setAttribute('aria-label',row.handle);
        const identity=el('span','cp-name');
        identity.append(el('b','',row.name||row.handle),el('span','',row.handle+(row.region?' · '+row.region:'')+(angles[row.angle]?' · '+angles[row.angle]:'')));
        if(row.checked!=null && row.source==='public')
          identity.append(el('span','',row.checked?t('主页已核对','Profile found'):t('主页待核对','Check profile')));
        label.append(radio,identity);
        const info=el('div','cp-metrics');
        if(row.source==='public'&&row.setting){
          const focus=el('span','',t('建议场景','Suggested setting'));
          focus.append(el('b','',t(row.scene,row.setting)));
          info.append(focus);
        }
        if(row.source==='manual')info.append(el('span','',row.checked?t('主页已核对','Profile found'):t('手动录入 · 主页待核对','Manual · check profile')));
        else for(const [title,value] of [[t('粉丝','Followers'),row.followers],
          [row.source==='shop'?t('带货视频均播','Avg. shop views'):t('视频均播','Avg. views'),row.avgViews]]) {
          const part=el('span','',title);
          part.append(el('b','',num(value)));
          info.append(part);
        }
        card.append(label,info,link(t('主页','Profile'),'https://www.tiktok.com/'+row.handle));
        list.append(card);
        radio.onchange=()=>{
          if(row.angle!=null)direction.value=String(row.angle);
          pick(row);
        };
        card.onclick=e=>{if(!e.target.closest('a,label,input'))radio.click()};
      }
    }
    function abort(){
      pending?.abort();pending=null;
      status.textContent='';
    }
    async function query(path,body,success) {
      abort();
      const controller=pending=new AbortController();
      status.textContent=t('正在查询达人…','Looking up creators…');
      try {
        const response=await fetch('/api/creators/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(13000)])});
        const result=await response.json();
        if(!root.isConnected||controller!==pending)return;
        if(!response.ok||!Array.isArray(result.items))throw Error(result.code);
        status.textContent='';
        success(result);
      } catch(error) {
        if(!root.isConnected||controller!==pending)return;
        const errors={
          CREATOR_NOT_CONFIGURED:['尚未连接美国站达人广场。可切换到公开名单或输入账号。','US Creator Marketplace is not connected. Browse public profiles or enter handles.'],
          CREATOR_UNAUTHORIZED:['请核对店铺授权和达人广场读取权限。','Check store authorization and Creator Marketplace permissions.'],
          CREATOR_RATE_LIMITED:['查询已达上限，请稍后再试。','Too many requests. Please try later.']
        };
        status.textContent=t(...(errors[error.message]||['暂时无法查询，请稍后重试。','Lookup failed. Try again later.']));
      }
    }
    function publicList(){
      const selectTopic=select(t('内容类型','Topic'),Object.entries(topics).map(([key,val])=>[key,t(...val)]),topic);
      const sort=select(t('排序','Sort'),[['default',t('默认排序','Default order')],['followers',t('粉丝从少到多','Fewest followers')],['views',t('均播从高到低','Most views')]],'default');
      const refresh=button(t('核对主页','Check profiles'),()=>{
        query('profiles',{handles:rows.map(row=>row.handle)},({items})=>{
          for(const row of rows){
            const item=items.find(r=>r.handle===row.handle);
            row.checked=!!item;
            if(item)row.name=item.name;
          }
          const old=current;
          show(rows);
          if(old)list.querySelector('input[value="'+old.handle+'"]')?.click();
          status.textContent=t('已核对 '+items.length+' / '+rows.length+' 个主页。粉丝和均播沿用榜单日期。','Found '+items.length+' of '+rows.length+' profiles. Metrics retain the directory date.');
        });
      });
      filters.append(selectTopic,sort,refresh);
      let rows;
      selectTopic.onchange=sort.onchange=()=>{
        abort();topic=selectTopic.value;
        rows=directory[topic].map(([id,name,followers,avgViews,scene,setting])=>({handle:'@'+id,name,followers,avgViews,scene,setting,topic,region:'',source:'public'}));
        if(sort.value==='followers')rows.sort((a,b)=>a.followers-b.followers);
        if(sort.value==='views')rows.sort((a,b)=>b.avgViews-a.avgViews);
        show(rows);
        const tech=topic==='tech',nail=topic==='nail';
        const url=tech?'https://www.creatorriver.com/influencers/tiktok/tech/us':
          'https://www.modash.io/find-influencers/tiktok/'+(nail?'nail/female':'united-states/'+topic);
        details.replaceChildren(link((tech?'Creator River':'Modash')+' · 2026-12-'+(tech?'15':nail?'01':'09'),url),
          el('span','',t('美国受众参考，数据为历史约数。请另查带货资格与合作意向。','US audience reference. Figures are historical estimates. Confirm eligibility and interest separately.')));
      };
      selectTopic.onchange();
    }
    function lookup(shop){
      const input=el('input','cp-input');
      input.type='search';input.maxLength=shop?120:180;
      input.placeholder=shop?t('账号或昵称，留空浏览达人','Handle or nickname, or leave blank'):t('输入最多 6 个 @账号，用空格或逗号隔开','Up to 6 @handles, separated by commas or spaces');
      input.setAttribute('aria-label',input.placeholder);
      const search=button(t('查询达人','Search creators'),()=>run());
      function run(cursor={}) {
        abort();show([]);details.replaceChildren();
        if(shop){
          query('search',{market,keyword:input.value.trim(),...cursor},({items,pageToken,searchKey})=>{
            show(items.map(row=>({...row,source:'shop',topic:''})));
            if(items.length)details.append(el('span','',t('TikTok Shop 美国站 · 近 30 天的带货视频表现。','TikTok Shop US · Shoppable video performance over the last 30 days.')));
            if(!items.length)status.textContent=t('没有找到匹配的达人。','No matching creators.');
            if(pageToken&&searchKey)details.append(button(t('下一页','Next page'),()=>run({pageToken,searchKey})));
          });
        }else{
          const handles=[...new Set(input.value.trim().split(/[\s,，]+/).map(s=>'@'+s.replace(/^@/,'').toLowerCase()))];
          if(handles.length>6||!handles.every(valid)){
            status.textContent=t('请填写 1 至 6 个 TikTok 账号，仅限字母、数字、下划线和点。','Enter 1–6 TikTok handles using letters, numbers, underscores or periods.');return;
          }
          const manual=handles.map(handle=>({handle,name:handle,topic:'',region:'',followers:null,avgViews:null,source:'manual'}));
          show(manual);
          query('profiles',{handles},({items})=>{
            const old=current;
            show(manual.map(row=>{
              const found=items.find(x=>x.handle===row.handle);
              return found?{...row,name:found.name,checked:true}:row;
            }));
            if(old)list.querySelector('input[value="'+old.handle+'"]')?.click();
            if(items.length<handles.length)status.textContent=t('部分主页无法核对，请确认账号后再使用。','Some profiles could not be verified. Check those handles before use.');
          });
        }
      }
      input.oninput=()=>{abort();show([]);details.replaceChildren()};
      input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();run()}};
      filters.append(input,search);
      if(shop)run();
    }
    const modes=[['public',t('公开名单','Public list')],['manual',t('输入账号','Enter handles')]];
    if(shopEnabled&&market==='US')modes.push(['shop',t('达人广场','Marketplace')]);
    if(saved.length)modes.push(['saved',t('历史人选','Previous')]);
    function change(mode){
      abort();
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.source===mode));
      filters.replaceChildren();details.replaceChildren();show([]);
      if(mode==='public')publicList();
      else if(mode==='saved'){
        show(saved);
        details.append(el('span','',t('沿用上次保存的资料与手改稿，请在联系前再次核对。','Saved profiles and edits. Check details again before contacting a creator.')));
      }
      else lookup(mode==='shop');
    }
    for(const [key,title] of modes){
      const b=button(title,()=>change(key));
      b.dataset.source=key;tabs.append(b);
    }
    change('public');
    if(selected)heading.textContent=t('当前邀约','Current draft')+' · '+selected;
  }
  return {mount};
})();
