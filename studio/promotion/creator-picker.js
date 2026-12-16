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
  const recent=new Map();
  function videoUrl(row){
    if(row?.source!=='socialcrawl'||!valid(row.handle))return '';
    const url=row.video?.url;
    const parts=typeof url==='string'&&url.match(/^https:\/\/www\.tiktok\.com\/(@[\w.]{1,24})\/video\/\d+$/i);
    return parts&&parts[1].toLowerCase()===row.handle.toLowerCase()?url:'';
  }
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
  function mount(host,{market='US',productId,product,english='',keywords='',scope='',selected,onGenerate,angles=[],angle=0,saved=[],shopEnabled=true}) {
    const local=['localhost','127.0.0.1'].includes(location.hostname);
    const picks=market==='US'&&productId?window.FCCreatorPicks?.[productId]:null;
    const recommended=Array.isArray(picks)?picks.map(({source, ...row})=>({...row,reference:source,source:'recommended'})):[];
    const presetHandles=new Set(recommended.map(row=>row.handle.toLowerCase()));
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
        const video=videoUrl(row);
        identity.append(el('b','',row.name||row.handle),el('span','',row.handle+(!video&&row.region?' · '+row.region:'')+(angles[row.angle]?' · '+angles[row.angle]:'')));
        if(row.checked!=null && row.source==='public')
          identity.append(el('span','',row.checked?t('主页已核对','Profile found'):t('主页待核对','Check profile')));
        label.append(radio,identity);
        const info=el('div','cp-metrics');
        if(row.source==='public'&&row.setting){
          const focus=el('span','',t('建议场景','Suggested setting'));
          focus.append(el('b','',t(row.scene,row.setting)));
          info.append(focus);
        }
        const profile=link(t('主页','Profile'),'https://www.tiktok.com/'+row.handle);
        if(row.source==='recommended'){
          card.classList.add('cp-recommendation');
          const idea=el('span','cp-idea',t(row.why,row.idea));
          const reach=el('span','',t('粉丝','Followers'));
          reach.append(el('b','',num(row.followers)));
          if(Number.isFinite(row.followers))reach.title=row.followers.toLocaleString(window.UII18n?.locale||'zh-Hans');
          info.append(reach);
          if(Number.isFinite(row.avgViews)){
            const views=el('span','',t('均播','Avg. views'));
            views.append(el('b','',num(row.avgViews)));
            info.append(views);
          }
          const links=el('span','cp-sources');
          links.append(profile);
          // 历史人选可来自存储的草稿。只使用本商品名单中核对过的外链。
          const entry=recommended.find(p=>p.handle===row.handle);
          if(entry?.clip)links.append(link(t('作品','Post'),entry.clip));
          else if(entry?.reference)links.append(link(t('来源','Source'),entry.reference));
          card.append(label,info,idea,links);
        }else if(video){
          card.classList.add('cp-result');
          const type=row.matchType==='product'?t('商品匹配','Product match'):row.matchType==='scene'?t('场景匹配','Use case'):t('匹配分','Match');
          const score=el('span','cp-score',type+' · '+row.score+' / 100');
          identity.append(score);
          for(const [name,value] of [[t('粉丝','Followers'),row.followers],[t('作品播放','Post views'),row.video.views],[t('作品点赞','Post likes'),row.video.likes]]){
            const metric=el('span','',name);
            if(Number.isFinite(value))metric.title=value.toLocaleString(window.UII18n?.locale||'zh-Hans');
            metric.append(el('b','',num(value)));info.append(metric);
          }
          const rate=el('span','',t('点赞率','Like rate'));
          const {views,likes}=row.video;
          rate.append(el('b','',views>0&&Number.isFinite(likes)?(100*likes/views).toFixed(2)+'%':'—'));
          info.append(rate);
          const example=el('div','cp-example');
          example.append(link(t('相关作品','View post'),video),el('span','',[
            row.video.posted?.slice(0,10),row.region,t(row.videoCount+' 条匹配',row.videoCount+' matched'),
            row.matchedKeywords.join(' · ')].filter(Boolean).join(' · ')));
          if(row.video.caption)example.append(el('p','',row.video.caption));
          card.append(example);
        }else if(row.source==='manual')info.append(el('span','',row.checked?t('主页已核对','Profile found'):t('手动录入 · 主页待核对','Manual · check profile')));
        else for(const [title,value] of [[t('粉丝','Followers'),row.followers],
          [row.source==='shop'?t('带货视频均播','Avg. shop views'):t('视频均播','Avg. views'),row.avgViews]]) {
          const part=el('span','',title);
          part.append(el('b','',num(value)));
          info.append(part);
        }
        if(row.source!=='recommended')card.prepend(label,info,profile);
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
    async function query(path,body,success,failed) {
      abort();
      const controller=pending=new AbortController();
      status.textContent=body.check?'':t('正在查询达人…','Looking up creators…');
      try {
        const response=await fetch('/api/creators/'+path,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(path==='discover'?55000:13000)])});
        const result=await response.json();
        if(!root.isConnected||controller!==pending)return;
        if(!response.ok||(body.check?typeof result.configured!=='boolean':!Array.isArray(result.items)))throw Error(result.code);
        status.textContent='';
        success(result);
      } catch(error) {
        if(!root.isConnected||controller!==pending)return;
        failed?.(error.message);
        const errors={
          SOCIALCRAWL_NOT_CONFIGURED:['请先配置 SocialCrawl 密钥。','Set up your SocialCrawl key first.'],
          SOCIALCRAWL_UNAUTHORIZED:['SocialCrawl 密钥无效或无权查询，请检查授权。','Check your SocialCrawl key and permissions.'],
          SOCIALCRAWL_NO_CREDITS:['SocialCrawl 积分不足，请检查账户或密钥限额。','Check your SocialCrawl balance or key limit.'],
          SOCIALCRAWL_RATE_LIMITED:['请求过于频繁，请稍后重试。','Too many requests. Please try again later.'],
          SOCIALCRAWL_TIMEOUT:['作品搜索超时，请稍后重试。','Post search timed out. Please try again later.'],
          SOCIALCRAWL_INVALID_INPUT:['请检查关键词和目标市场。','Check your search terms and market.'],
          CREATOR_NOT_CONFIGURED:['尚未连接美国站达人广场。可切换到公开名单或输入账号。','US Creator Marketplace is not connected. Browse public profiles or enter handles.'],
          CREATOR_UNAUTHORIZED:['请核对店铺授权和达人广场读取权限。','Check store authorization and Creator Marketplace permissions.'],
          CREATOR_RATE_LIMITED:['查询已达上限，请稍后再试。','Too many requests. Please try later.']
        };
        status.textContent=t(...(errors[error.message]||['暂时无法查询，请稍后重试。','Lookup failed. Try again later.']));
      }
    }
    function discover(){
      const suggested=window.FCCreatorKeywords.suggest({product,english,keywords});
      const key=JSON.stringify([scope,market,product,english,suggested]);
      const last=recent.get(key);
      const bar=el('div','cp-search'),heading=el('div','cp-search-title');
      const fields=el('div','cp-terms'),connection=el('div','cp-connection');
      const cost=el('span','cp-cost');
      const reset=button(t('恢复推荐词','Reset keywords'),()=>{
        inputs.forEach((input,i)=>input.value=suggested[i]||'');
        changed();
      },'cp-reset');
      heading.append(el('b','',t('商品关键词','Product keywords')+' · TikTok '+market),reset);
      const action=button(t('搜索匹配达人','Find creators'),run,'cp-search-button');
      const inputs=Array.from({length:5},(_,i)=>{
        const input=el('input','cp-input');
        input.type='search';input.maxLength=120;input.autocomplete='off';
        input.value=(last?.terms||suggested)[i]||'';
        input.placeholder=i?t('添加关键词（可选）','Optional keyword'):t('输入商品关键词','Enter a product keyword');
        input.setAttribute('aria-label',t('商品关键词 ','Product keyword ')+(i+1));
        input.oninput=changed;
        input.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();if(!action.disabled)run()}};
        fields.append(input);
        return input;
      });
      fields.append(action);
      const criteria=el('span','cp-criteria',t(
        '粉丝 1,000–50 万 · 单条播放 ≥500 · 点赞 ≥10 · 点赞率 ≥1% · 排除疑似自营账号',
        '1K–500K followers · ≥500 views, ≥10 likes and ≥1% like rate per post · Likely brand accounts excluded'));
      bar.append(heading,fields,criteria,cost,connection);
      filters.append(bar);
      let ready=false,busy=false;
      function terms(){
        const seen=new Set();
        return inputs.map(input=>input.value.trim().replace(/\s+/g,' ')).filter(s=>{
          const k=s.toLowerCase();
          if(!k||seen.has(k))return false;
          seen.add(k);return true;
        });
      }
      function update(){
        const words=terms(),count=words.length;
        const invalid=words.some(s=>/\bsc_[\w-]{16,}|[\x00-\x1f]/i.test(s));
        action.disabled=!ready||busy||!count||invalid;
        action.textContent=busy?t('搜索中…','Searching…'):t('搜索匹配达人','Find creators');
        reset.disabled=busy;
        for(const input of inputs)input.disabled=busy;
        cost.textContent=invalid?t('这里只填写商品关键词，请勿粘贴密钥。','Enter product terms only. Never paste a key here.'):
          count?t('可改词或清空。搜索近一个月的作品，预计使用 '+count+' 个 SocialCrawl 积分。','Edit or clear terms. Posts from the past month · approx. '+count+' SocialCrawl credit(s).'):
          t('请填写至少一个商品关键词。','Enter at least one product keyword.');
      }
      function changed(){
        show([]);status.textContent='';details.replaceChildren();update();
      }
      function setup(invalid=false){
        ready=false;
        if(!local){
          connection.replaceChildren(el('span','',t('当前站点尚未启用实时搜索，可返回商品推荐或输入达人账号。','Live search is unavailable on this site. Choose a suggested creator or enter a handle.')));
          update();
          return;
        }
        connection.replaceChildren(el('b','',invalid?t('请更新 SocialCrawl 密钥','Update your SocialCrawl key'):t('尚未配置 SocialCrawl','SocialCrawl setup required')),
          link(t('注册并申请密钥','Get an API key'),'https://www.socialcrawl.dev/auth/register'),
          button(t('重新检查','Check again'),check,'cp-reset'),
          el('span','',t('在 Dashboard → API Keys 创建密钥，再在 Mac 上打开项目 scripts 文件夹中的「配置达人搜索.command」。请在终端按提示粘贴密钥。','Create a key in Dashboard → API Keys. On Mac, open scripts/配置达人搜索.command in this project and paste the key in Terminal.')));
        update();
      }
      function check(){
        connection.replaceChildren(el('span','',t('正在检查本机配置…','Checking local setup…')));
        query('discover',{check:true},result=>{
          if(!result.configured)return setup();
          ready=true;connection.replaceChildren();update();
          if(last&&recent.get(key)===last&&JSON.stringify(terms())===JSON.stringify(last.terms))results(last);
        },()=>connection.replaceChildren(button(t('重新检查','Check again'),check)));
      }
      function results(data){
        const {terms,items,stats,successCount,credits,at,duplicates}=data;
        show(items);
        const summary=[new Date(at).toLocaleString(window.UII18n?.locale||'zh-Hans',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit'}),
          t('展示 '+items.length+' 位达人',items.length+' creator(s) shown'),
          t('已查 '+successCount+'/'+terms.length+' 个词',successCount+'/'+terms.length+' terms searched')];
        if(credits!=null)summary.push(t('使用 '+credits+' 积分',credits+' credits used'));
        if(duplicates)summary.push(t('已略过 '+duplicates+' 位商品推荐中的达人',duplicates+' existing picks omitted'));
        details.replaceChildren(el('span','',summary.join(' · ')));
        if(stats)details.append(el('span','cp-breakdown',t(
          '相关作者 '+stats.matched+' · 疑似自营 '+stats.brand+' · 粉丝不符 '+stats.followers+' · 互动不足 '+stats.activity+' · 合格 '+stats.qualified,
          'Relevant '+stats.matched+' · Likely sellers '+stats.brand+' · Outside follower range '+stats.followers+' · Low engagement '+stats.activity+' · Qualified '+stats.qualified)));
        if(items.length)details.append(el('span','',t('至少一半相关作品需达标。地区指作品登记地，播放、点赞和点赞率只计所示作品。','At least half of relevant posts must qualify. Region and metrics refer to the linked post.')));
        if(!items.length)status.textContent=duplicates?t('找到的达人都在商品推荐中，请尝试其他关键词。','All matches are already recommended. Try new keywords.'):
          stats?.matched?t('没有达人通过筛选，建议尝试其他使用场景。','No creators passed the filters. Try a different use case.'):t('没有匹配的作品，请尝试其他商品词。','No matching posts. Try other product terms.');
        if(successCount<terms.length)status.textContent=t('部分关键词未查到数据，以下仅显示成功查询的结果。','Some searches failed. Only successful results are shown.');
      }
      function run(){
        if(action.disabled||!root.isConnected)return;
        const words=terms();
        recent.delete(key);
        busy=true;changed();
        query('discover',{keywords:words,market},result=>{
          busy=false;update();
          const matches=result.items.map(r=>({...r,source:'socialcrawl'})).filter(videoUrl);
          const items=matches.filter(row=>!presetHandles.has(row.handle.toLowerCase()));
          const data={terms:words,items,duplicates:matches.length-items.length,stats:result.stats,at:Date.now(),credits:result.credits,successCount:result.successCount};
          if(recent.size>=24)recent.delete(recent.keys().next().value);
          recent.set(key,data);
          results(data);
        },code=>{
          busy=false;
          if(['SOCIALCRAWL_NOT_CONFIGURED','SOCIALCRAWL_UNAUTHORIZED'].includes(code))setup(code==='SOCIALCRAWL_UNAUTHORIZED');
          update();
        });
      }
      update();
      check();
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
    if(local||location.protocol==='https:')modes.unshift(['discover',t('实时搜索','Live search')]);
    if(recommended.length)modes.unshift(['recommended',t('商品推荐','Top picks')+' · '+recommended.length]);
    if(shopEnabled&&market==='US')modes.push(['shop',t('达人广场','Marketplace')]);
    if(saved.length)modes.push(['saved',t('历史人选','Previous')]);
    function change(mode){
      abort();
      for(const b of tabs.children)b.setAttribute('aria-pressed',String(b.dataset.source===mode));
      filters.replaceChildren();details.replaceChildren();show([]);
      if(mode==='recommended'){
        show(recommended);
        details.append(el('span','',t('拍摄建议按商品整理。粉丝和均播为 2026 年 12 月 16 日收录的公开约数，合作意向待确认。','Ideas tailored to this product. Public estimates collected Dec 16, 2026. Availability unconfirmed.')));
      }
      else if(mode==='discover')discover();
      else if(mode==='public')publicList();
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
    change(modes[0][0]);
    if(selected)heading.textContent=t('当前邀约','Current draft')+' · '+selected;
  }
  return {mount,videoUrl};
})();
