window.FCmarkup="\n<div class=\"layout\">\n <aside id=\"studioNav\" aria-label=\"工作台目录\">\n  <div class=\"rail-top\">\n   <div class=\"brand\"><span class=\"studio-icon\" aria-hidden=\"true\"><i></i><i></i><i></i></span><span lang=\"en\" class=\"studio-name\">Listing Studio</span><button id=\"hideNav\" type=\"button\" class=\"plain\" data-act=\"hideNav\" aria-label=\"关闭目录\">×</button></div>\n   <nav class=\"channel-tabs\" aria-label=\"销售平台\"><button type=\"button\" data-act=\"platform\" data-id=\"amazon\" aria-pressed=\"true\">Amazon</button><button type=\"button\" data-act=\"platform\" data-id=\"tiktok\" aria-pressed=\"false\">TikTok Shop</button></nav>\n   <div id=\"productPicker\">\n    <span id=\"productThumb\" aria-hidden=\"true\"></span><span class=\"rail-product\"><strong id=\"productName\">新商品</strong><span id=\"sideDraft\"></span></span>\n    <select id=\"productSelect\" aria-label=\"切换商品\" hidden></select>\n   </div>\n   <button type=\"button\" class=\"c25-rail\" data-cat=\"open\">演示商品库<span>26 款　›</span></button>\n  </div>\n  <nav id=\"steps\" aria-label=\"业务目录\">\n   <details open id=\"listingGroup\"><summary>商品上架</summary><div id=\"listingSteps\"></div></details>\n   <details open id=\"promotionGroup\"><summary>商品推广</summary><div id=\"promotionSteps\"></div></details>\n  </nav>\n  <div class=\"rail-bottom\">\n   <button type=\"button\" id=\"newDemo\" data-act=\"newDemo\" title=\"清除当前商品在两个平台的演示进度，回到第一步\">从头演示</button>\n   <button type=\"button\" id=\"modeBtn\" data-act=\"settings\">系统设置<span id=\"modeLabel\">离线演示</span></button>\n  </div>\n </aside>\n <div id=\"navShade\" data-act=\"hideNav\" hidden></div>\n <main id=\"main\" tabindex=\"-1\">\n  <div class=\"stage-wrap\" id=\"work\">\n   <header class=\"stage-head\">\n    <div class=\"stage-context\">\n     <button id=\"showNav\" type=\"button\" class=\"plain\" data-act=\"showNav\" aria-controls=\"studioNav\" aria-expanded=\"false\"><i aria-hidden=\"true\"></i>目录</button>\n     <span id=\"count\"></span><span id=\"saved\" role=\"status\"></span>\n    </div>\n    <div class=\"stage-title\"><h1 id=\"heading\" tabindex=\"-1\"></h1><div id=\"pageTools\"></div></div>\n    <p id=\"intro\"></p>\n   </header>\n   <div id=\"notice\"></div><div id=\"body\"></div>\n  </div>\n  <footer class=\"actions\"><button data-act=\"back\" class=\"quiet\" id=\"back\">上一步</button><span class=\"footstep\" id=\"footstep\"></span><button id=\"primary\" data-act=\"primary\" class=\"primary\"></button></footer>\n </main>\n</div>\n<dialog id=\"dialog\"><div class=\"dialog-head\"><h2 id=\"dialogTitle\"></h2><button data-act=\"close\" class=\"plain\" aria-label=\"关闭\">关闭</button></div><div id=\"dialogBody\"></div></dialog>\n<div id=\"toast\" role=\"status\" aria-live=\"polite\"></div><noscript>请在浏览器中启用 JavaScript 以使用分步工作台。</noscript>\n<dialog id=\"mv121\" aria-labelledby=\"mv121title\">\n <div class=\"mv121-header\"><div><div class=\"mv121-title\" id=\"mv121title\"></div><div class=\"mv121-small\" id=\"mv121info\"></div></div><button type=\"button\" id=\"mv121close\" aria-label=\"关闭视频\">关闭</button></div>\n <div class=\"mv121-box\"><video id=\"mv121video\" controls playsinline muted preload=\"none\" disablepictureinpicture></video></div>\n <div class=\"mv121-fail\" id=\"mv121fail\" hidden></div>\n <div class=\"mv121-footer\"><div class=\"mv121-desc\"><div id=\"mv121caption\" class=\"mv121-caption\"></div><div class=\"mv121-footlink\"><a id=\"mv121file\" target=\"_blank\" rel=\"noopener\">打开来源视频</a><a id=\"mv121page\" target=\"_blank\" rel=\"noopener noreferrer\">原商品页 ↗</a></div></div>\n <div class=\"mv121-nav\"><button type=\"button\" id=\"mv121prev\">上一条</button><span id=\"mv121pos\" class=\"mv121-small\"></span><button type=\"button\" id=\"mv121next\">下一条</button></div></div>\n</dialog>\n";
window.FCmount=function(document,state,api){
const FG31=(()=>{
 const items=state.films.products;
 const esc=s=>String(s||'').replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
 const media=(x,tt)=>items[x.asin]?.platforms[tt?'tiktok':'amazon'];
 function box(x,tt,allow){let f=media(x,tt);if(!f||!allow)return '';return '<div class="f31-buyer-player" data-vertical="'+String(tt)+'" hidden><video playsinline controls preload="none" src="'+esc(f.file)+'" poster="'+esc(f.poster)+'" aria-label="Product video"></video></div>'}
 function thumb(x,tt,allow){let f=media(x,tt);if(!f||!allow)return '';return '<button type="button" class="v130-mini f31-buyer-thumb" data-film-thumb aria-label="播放商品视频 · Product video" aria-pressed="false"><img alt="" src="'+esc(f.poster)+'"><span>▶ Video</span></button>'}
 document.addEventListener('click',ev=>{
  const t=ev.target.closest('[data-film-thumb],[data-vpic]');if(!t)return;const root=t.closest('.v130-media');if(!root)return;const bp=root.querySelector('.f31-buyer-player'),pic=root.querySelector('.v130-large'),flag=root.querySelector('[data-film-thumb]');if(!bp||!flag||!pic)return;let v=bp.querySelector('video');
  if(t===flag){ev.preventDefault();ev.stopImmediatePropagation();root.querySelectorAll('[data-vpic]').forEach(x=>x.setAttribute('aria-pressed','false'));flag.setAttribute('aria-pressed','true');pic.hidden=true;bp.hidden=false;v.play().catch(()=>{});return}
  v.pause();bp.hidden=true;pic.hidden=false;flag.setAttribute('aria-pressed','false')
 },true);
 document.addEventListener('error',ev=>{
  let v=ev.target;if(!(v instanceof HTMLVideoElement)||!(v.classList.contains('f31-film')||v.closest('.f31-buyer-player'))||!v.getAttribute('src'))return;
  if(!v.parentNode||v.nextElementSibling?.classList.contains('f31-err'))return;
  const p=document.createElement('p');p.className='f31-err';p.setAttribute('role','alert');p.textContent='视频暂时无法播放。';const retry=document.createElement('button');retry.type='button';retry.className='plain';retry.textContent='重试';retry.onclick=()=>{p.remove();v.load();v.play().catch(()=>{})};p.append(' ',retry);v.after(p)
 },true);
 return {items,box,thumb};
})();

const listingEnglish=()=>api.listingEnglish?.()===true;
const listingCopy=value=>listingEnglish()&&typeof value==='string'?window.UII18n.toEnglish(value):value;
function referenceTitle(ref){
 const original=ref.short||ref.title||'';
 return listingEnglish()&&!ref.manual&&ref.title&&!/\p{Script=Han}/u.test(ref.title)?ref.title:original;
}
const B=state.bundle;
// 草稿、素材页和旧链接沿用原步骤编号。竞品分析移至货源与成本，跳过编号 1。
const listingStages=[0,2,3,4,5,6,7];
const nextListingStage=stage=>listingStages[listingStages.indexOf(stage)+1];
const previousListingStage=stage=>listingStages[Math.max(0,listingStages.indexOf(stage)-1)];
const STEPS=[
 ['商品信息','选择商品类型，整理商品资料和照片。'],
 null,
 ['商品文案','先改中文提示词，再生成并编辑买家看到的文字。'],
 ['商品图片','选主图、排副图，缺少的画面可以用自己的商品照补齐。'],
 ['A+ 图文','先看买家会看到的图文，再调整画面与文案。'],
 ['视频分镜','先看竞品怎么拍，再决定自己的每一镜拍什么。'],
 ['视频成片','查看横版成片，决定是否加入商品页。'],
 ['详情页预览','用买家视角检查已选图片、文案、报价和视频。']
];
const SITES={US:{name:'美国站',domain:'Amazon.com',lang:'en-US',cash:'USD'},UK:{name:'英国站',domain:'Amazon.co.uk',lang:'en-GB',cash:'GBP'},DE:{name:'德国站',domain:'Amazon.de',lang:'de-DE',cash:'EUR'}};
const LANGS={'en-US':'英语（美国）','en-GB':'英语（英国）','de-DE':'德语'};
const featureNames={front:'前袋拉链与黄绳',inner:'主仓内袋',side:'水瓶侧袋',carry:'顶部提手',straps:'可调肩带'};
const featureMatch={front:/前袋|黄绳|前置|front|拉链/i,inner:/主仓|内袋|内层|内部分|内部|收纳|分装|inner|interior/i,side:/侧袋|侧边|水杯|水瓶|bottle|side pocket/i,carry:/提[手拎]|拎|handle/i,straps:/肩带|背负|strap/i};
const FIELDS=[
 ['name','商品名称','买家使用的商品名称'],['brand','品牌','按实物或包装填写'],['sku','卖家 SKU','自定义库存编码'],
 ['model','型号名称',''],['modelNumber','型号编号',''],['manufacturer','制造商',''],
 ['style','款式',''],['color','实际颜色',''],['material','主要材质',''],['size','商品尺寸','长 × 宽 × 高，含单位'],
 ['weight','商品净重','含单位'],['capacity','容量','含单位'],['pack','包装清单','包装里包含哪些商品或配件'],
 ['idType','商品编码类型',''],['gtin','商品编码','与包装上的编码一致'],['brief','商品描述','用自己的话介绍商品、用途和可以确认的特点'],
 ['price','销售价格',''],['stock','可售库存',''],['condition','商品状况',''],['fulfillment','配送方式','']
];
const factsExample={name:'Everyday Backpack',brand:'Fieldwork',model:'Everyday',style:'Daypack',color:'Olive green',material:'Canvas',size:'40 × 28 × 13 cm',weight:'480 g',capacity:'',pack:'1 backpack',sku:'FW-OLV-01',brief:'橄榄绿帆布双肩包，黑色包底。前袋由黄色拉绳开启，主仓有开放式内袋。侧袋可放水瓶，顶部有提手，肩带长度可调。'};
const samplePhotoIds=Array.from({length:18},(_,i)=>'p'+String(i+1).padStart(2,'0'));
const defaultPrompts={
 research:'在目标站点按所选商品类型查找最多 10 款同类热销商品。比较标题、卖点、图片顺序和商品图库视频。注明来源、日期和排名依据，区分榜位与销量。',
 copy:'用选择的买家语言写标题、简短亮点、最多五条卖点、商品描述和后台搜索词。先写买家最关心的用途，每条只讲一个已确认的商品事实。',
 gallery:'从我的商品照片中选择一张整体图作为主图。安排最多五张副图，依次展示其他角度、使用方式和关键细节。',
 main:'依据我的商品原图制作方形白底主图。保持实物的颜色、比例、标识和配件数量，完整展示商品，不添加文字或道具。',
 scene:'以我的商品原图为参考，制作一张与实际用途相符的横版场景图。保留真实结构、比例和颜色，画面留出排版空间，不加字。',
 aplus:'用目标语言制作一张主视觉和若干细节模块。每块采用一句简明标题和一段短文，只写照片和商品资料能支持的内容。',
 story:'先看所选竞品的商品图库视频，再安排商品全貌、用途和细节。可以用不露脸的手演示，镜头之间保持商品、手和场景一致。只配乐，不配人声。'
};
const backpackPrompts={
 copy:'用目标语言写标题、标题下亮点、五条卖点、商品描述和搜索词。第一条讲前袋取物，第二条讲主仓分装。只写已确认的商品事实。',
 gallery:'先让买家看清整包，再展示主仓、前袋、背部和侧袋。选一张主图和最多五张副图，说明每张图回答什么问题。',
 aplus:'用目标语言做四个 A+ 模块。主视觉用窗边长椅上的双肩包，再用近景解释内袋、前袋和侧袋。每张图配简短标题和一句实物说明。',
 main:'用这张商品原图制作方形白底主图。保留包型、真实颜色、黑色包底、前袋黄绳与五金，完整露出提手和底部。背景为白色，无文字、无道具。',
 scene:'以这张原图为参考，把同一只包放在窗边的浅木长椅上，拍一张自然光横图。保留颜色、黄绳、口袋、背带与包底的细节。左侧留白，不加字。'
};
function startingPrompts(){if(isTikTok())return {...tkPrompts};return {...defaultPrompts,...(S.sample&&S.type==='BACKPACK'?backpackPrompts:{})}}
const notes={
 en:{
 front:['Reach the front pocket by the yellow pull','The knotted cord marks the front zipper, so you can find the pocket when you reach for keys or a travel card.','A yellow pull marks the front zip for quick access to small items.'],
 inner:['Keep small items in sight','An open slip pocket inside the main compartment gives a card or small notebook a place apart from the rest of your bag.','Inside the main compartment, a slip pocket keeps a notebook or card separate.'],
 side:['Reach your bottle from the side','The open side pocket holds a bottle upright and leaves the main compartment closed when you stop for a drink.','An open side pocket keeps your bottle within reach.'],
 carry:['Pick it up by the top loop','Use the webbing handle to lift the backpack from the floor or move it from a chair to a hook.','The top loop gives you a second way to carry or hang the bag.'],
 straps:['Adjust the fit','Slide the buckles on the shoulder straps to change the strap length for your day.','Adjustable shoulder straps let you change the fit.']},
 de:{
 front:['Die Vordertasche schnell finden','Die gelbe Kordel markiert den Reißverschluss der Vordertasche. So sind Schlüssel oder Fahrkarte leicht zu finden.','Die gelbe Kordel markiert den Reißverschluss für kleine Dinge.'],
 inner:['Kleinigkeiten getrennt verstauen','Das offene Steckfach im Hauptfach bietet Platz für eine Karte oder ein kleines Notizbuch, getrennt vom übrigen Inhalt.','Ein Steckfach im Hauptfach hält Karten oder ein kleines Notizbuch griffbereit.'],
 side:['Die Flasche zur Hand haben','Die offene Seitentasche hält eine Flasche aufrecht. Zum Trinken kann das Hauptfach geschlossen bleiben.','In der offenen Seitentasche ist die Flasche schnell zur Hand.'],
 carry:['Am Griff anheben','Mit dem Tragegriff lässt sich der Rucksack vom Boden aufheben oder an einen Haken hängen.','Die Schlaufe oben eignet sich zum Tragen und Aufhängen.'],
 straps:['Die Länge anpassen','Über die Schnallen lässt sich die Länge der Schultergurte anpassen.','Die verstellbaren Schultergurte lassen sich auf die gewünschte Länge einstellen.']}
};
const glosses={front:'黄绳标出前袋拉链，方便取钥匙或卡片。',inner:'主仓里有开放式内袋，卡片或小本可单独放。',side:'水瓶放侧袋，拿取时主仓可以保持闭合。',carry:'顶部提手可用于拎起或挂放。',straps:'使用调节扣可改变肩带长度。'};
const word={
 en:{store:'Product detail preview',category:'Backpacks',about:'About this item',spec:'Top highlights',brand:'Brand',color:'Color',style:'Style',size:'Dimensions',weight:'Item weight',material:'Material',capacity:'Capacity',pack:'In the box',product:'Product description',stock:'In stock',out:'Currently unavailable',price:'Price to be confirmed',cart:'Add to Cart',view:'Preview only',photo:'Product image',video:'Video',none:'No image selected',new:'No customer reviews yet',inner:'Interior slip pocket',side:'Side pocket',show:'Show all bullet points',less:'Show fewer',title:'Product title pending'},
 de:{store:'Produktvorschau',category:'Rucksäcke',about:'Info zu diesem Artikel',spec:'Wichtige Merkmale',brand:'Marke',color:'Farbe',style:'Stil',size:'Abmessungen',weight:'Artikelgewicht',material:'Material',capacity:'Volumen',pack:'Lieferumfang',product:'Produktbeschreibung',stock:'Auf Lager',out:'Derzeit nicht verfügbar',price:'Preis noch offen',cart:'In den Einkaufswagen',view:'Nur Vorschau',photo:'Produktbild',video:'Video',none:'Kein Bild ausgewählt',new:'Noch keine Kundenrezensionen',inner:'Steckfach innen',side:'Seitentasche',show:'Alle Stichpunkte anzeigen',less:'Weniger anzeigen',title:'Produkttitel ausstehend'}
};
const attrsDE={'Everyday Backpack':'Alltagsrucksack','Daypack':'Tagesrucksack','Olive green':'Olivgrün','Canvas':'Canvas','1 backpack':'1 Rucksack'};
const galleryNotes={main:'白底展示完整轮廓。',p02:'看清正面与口袋位置。',p03:'斜侧角度交代厚度。',p04:'侧面展示包体和侧袋。',p05:'看背带与调节结构。',p06:'看清前袋黄绳与拉链。',p07:'看清侧袋开口。',p09:'打开主仓展示内袋。',p11:'看清提手的固定位置。',scene:'看到日常使用场景。'};
const storyRows=[
 ['整包正面',1.5,'photo','p02','包正面对准镜头，从提手到黑色包底完整入画。','','',''],
 ['拉开前袋',1.5,'ai','p06','一只手捏住黄绳，另一只手稳住包，沿拉链轻拉出一个开口。','','02','固定近景，沿真实拉链轨迹拉动。手指持续捏住黄绳，开口逐渐变大，保留末端停顿。'],
 ['打开主仓',2,'photo','p09','从敞开的袋口向内看，内袋和开口都要清楚。','inner','',''],
 ['卡片插入内袋',2,'ai','p17','一张蓝卡对准内袋，手指将卡片向下插入，卡片仍露出上沿。','','04','固定俯拍。卡片经过内袋上沿时被布面自然遮挡，手指松开后卡片留在袋内。'],
 ['顶部提手',1,'photo','p11','给提手近景，保留两端缝线。','','',''],
 ['拎起并放回',3.5,'ai','p03','手握提手，包底离桌，再平稳落回桌面。','','06','同一只不露脸的手抓紧提手。提手先受力，包底后离桌，放回后松手。桌面和包的比例固定。'],
 ['背面与肩带',2.5,'photo','p05','从背面交代两条肩带和调节扣。','','',''],
 ['侧袋位置',2,'photo','p04','展示侧袋开口，为放水瓶的动作建立位置。','side','',''],
 ['水瓶进入侧袋',4,'ai','p07','右手将水瓶压入侧袋。袋口与瓶身持续接触，放稳后松手。','','08','同一镜头无剪切。手把水瓶顺着侧袋开口往下送，布料贴住瓶身，瓶底进入后由袋布遮挡，水瓶放稳才松手。不要额外捏出褶子。']
];
function localeBase(){return S.lang==='de-DE'?'de':'en'}
function words(){const t=word[localeBase()];return S.lang==='en-GB'?{...t,color:'Colour',cart:'Add to Basket'}:t}
function fval(k){const v=String(S.f[k]||'').trim();return localeBase()==='de'?(attrsDE[v]||v):v}
function noun(){return fval('name')||(localeBase()==='de'?'Artikel':'Product')}
function newDraft(){return {stage:0,done:[],ranPrompts:{},prompts:startingPrompts(),refs:null,selected:[],copy:null,locks:{},photoPlan:false,gallery:[],reasons:{},candidates:[],imgType:'scene',imgRef:'',aplus:null,aplusOn:true,story:null,storyEdited:false,excludedStoryVideos:[],storyVideoIds:[],video:null,stale:[],researchSource:'',copySource:'',aplusSource:''}}
function orderedKeys(prompt){
 const keys=S.features.slice(), found=[];
 const latest=[...prompt.matchAll(/(?:第一条|第一点|首先|先讲|先写|优先(?:展示|突出|讲|写)?)\s*([^，。；、\n]{0,20})/g)].at(-1);
 const second=[...prompt.matchAll(/(?:第二条|第二点|其次|然后讲)\s*([^，。；、\n]{0,20})/g)].at(-1);
 for(const hit of [latest,second]){if(!hit)continue;const sub=hit[1];const match=keys.map(k=>[k,sub.search(featureMatch[k])]).filter(x=>x[1]>=0).sort((a,b)=>a[1]-b[1])[0];if(match&&!found.includes(match[0]))found.push(match[0])}
 const lessons={1:['inner','front'],2:['inner','straps'],3:['inner'],4:['side'],5:['straps','side'],7:['inner','carry'],8:['inner'],9:['front'],10:['side']};
 const counts={};for(const r of pickedRefs())for(const k of lessons[r.rank]||[])counts[k]=(counts[k]||0)+1;
 const rest=keys.filter(k=>!found.includes(k)).sort((a,b)=>(counts[b]||0)-(counts[a]||0));
 return [...found,...rest];
}
function makeCopy(prompt){
 if(!sameProduct())return generalCopy(prompt);
 const de=localeBase()==='de', w=notes[localeBase()],order=orderedKeys(prompt); const digits={'一':1,'两':2,'二':2,'三':3,'四':4,'五':5,'六':6};
 const counts=[...prompt.matchAll(/(?:写|出|要|共|成|给|保留|、|\s|^)([1-6一两二三四五六])\s*条(?:\s*卖点|要点|\s*bullet)/gi)];
 const token=counts.at(-1)?.[1],n=token?(digits[token]||Number(token)):5;
 const brief=/只用短句|每条一句|每条.{0,4}短句|更短|精简|极简|short sentences/i.test(prompt);
 const first=order[0], name=[fval('brand'),noun()].filter(Boolean).join(' '),colour=fval('color');
 const descriptors={en:{front:'with Front Zip Pocket',inner:'with Interior Slip Pocket',side:'with Side Bottle Pocket',carry:'with Top Carry Handle',straps:'with Adjustable Straps'},de:{front:'mit Reißverschluss-Vordertasche',inner:'mit Innensteckfach',side:'mit seitlichem Flaschenfach',carry:'mit Tragegriff',straps:'mit verstellbaren Gurten'}};
 const title=[name+(first?' '+descriptors[localeBase()][first]:''),colour].filter(Boolean).join(', ');
 const bullets=order.slice(0,n).map(k=>({key:k,text:brief?w[k][2]:w[k][0]+'. '+w[k][1],gloss:glosses[k],locked:false}));
 const phrases=de?{front:'Vordertasche mit Reißverschluss',inner:'Steckfach im Hauptfach',side:'Seitliches Flaschenfach',carry:'Tragegriff oben',straps:'Verstellbare Schultergurte'}:{front:'Front zip pocket with yellow pull',inner:'Interior slip pocket',side:'Side bottle pocket',carry:'Top carry loop',straps:'Adjustable shoulder straps'};
 const lshort=order.slice(0,3).map(k=>phrases[k]);
 const description=[(de?name+' in ':name+' in ')+colour, ...order.slice(0,3).map(k=>w[k][2])].filter(Boolean);
 description[0]=(colour?description[0]:name)+'.';
 const terms=de?{front:'vordertasche reißverschluss',inner:'innenfach organisieren',side:'seitentasche flasche',carry:'tragegriff',straps:'verstellbare gurte'}:{front:'front zipper essentials',inner:'inner compartment organiser',side:'side bottle holder',carry:'top loop',straps:'adjustable straps'};
 const search=[fval('style'),...order.map(k=>terms[k])].filter(Boolean).join(' ').toLowerCase().replace(/organiser/g,S.lang==='en-US'?'organizer':'organiser');
 return {title,highlight:lshort.join(' · '),bullets,description:description.join(' '),search,glossTitle:(fval('brand')?fval('brand')+' · ':'')+(first?featureNames[first]+'优先':'商品名称'),source:'sample'};
}
function makeModules(prompt){
 if(!sameProduct())return generalModules(prompt);
 const de=localeBase()==='de';
 const allPockets=['inner','front','side'].every(k=>S.features.includes(k));
 const intro=allPockets?(de?'Eine Reißverschlusstasche vorn, ein Steckfach innen und die offene Seitentasche bieten getrennte Plätze für kleine Dinge.':'A front zip pocket, an interior slip pocket and an open side pocket keep everyday items within reach.'):(S.features[0]?notes[localeBase()][S.features[0]][2]:fval('color'));
 const modules=[{role:'banner',title:noun(),body:intro,image:'scene'}];
 const details={
  inner:[de?'Im Hauptfach':'Inside the main compartment',de?'Das offene Steckfach trennt ein kleines Notizbuch vom übrigen Inhalt.':'An open slip pocket gives a card or small notebook a place of its own.','p09'],
  front:[de?'Die gelbe Kordel':'Find the yellow pull',de?'Die verknotete Kordel kennzeichnet den Reißverschluss der Vordertasche.':'The knotted cord marks the front zipper. Small essentials stay close to hand.','p06'],
  side:[de?'Die Flasche an der Seite':'A bottle at your side',de?'Die offene Seitentasche ist auch bei geschlossenem Hauptfach erreichbar.':'Reach the open side pocket for a drink while the main compartment stays closed.','frame08b'],
  carry:[de?'Der Tragegriff':'The top handle',notes[localeBase()].carry[2],'p11'],
  straps:[de?'Verstellbare Schultergurte':'Adjustable shoulder straps',notes[localeBase()].straps[2],'p05']
 };
 let keys=['inner','front','side','carry','straps'].filter(k=>S.features.includes(k));
 if(/优先|首先|先讲/.test(prompt)) keys=orderedKeys(prompt);
 const count=promptCount(prompt,'模块',4,6);
 for(const k of keys.slice(0,Math.max(0,count-1))){const [title,body,image]=details[k];modules.push({role:'detail',title,body,image})}
 return modules.map(m=>({...m,prompt:m.role==='banner'?'保留产品名称，用一句话介绍画面中的商品。':'用一句目标语言文案解释这处细节，保持描述与配图一致。',locked:false}));
}

const TIKTOK_STEPS=[
 ['商品信息','确认 TikTok Shop 类目，填写商品资料和销售规格。'],
 null,
 ['商品文案','编辑商品名、详情描述、短卖点和搜索词。'],
 ['商品图片','选定封面，再安排每一张展示用途或细节的照片。'],
 ['详情图文','为手机上的商品描述编排图片和文字。'],
 ['竖屏分镜','用一个清楚的动作开场，安排接下来的画面和字幕。'],
 ['视频成片','检查剪好的竖屏视频和字幕，决定是否加入商品页。'],
 ['详情页预览','以买家视角查看商品页和竖屏视频。']
];
const tkPrompts={
 research:'在 TikTok Shop 美国站查找最多 10 款同类热销商品。给出原商品页、有依据的单品已售显示值和观察时间，分别总结标题、图片顺序、商品描述。只参考可核验的商品页视频。',
 copy:'用所选买家语言写清商品名，再写三条 Product highlights、一段商品描述和可选的后台搜索词。用自己的商品事实说明用途。优先让买家看懂怎样使用，不加入促销词。',
 gallery:'选一张清晰的商品正面照作为封面。依次安排拿取、收纳或使用细节、背面与侧面，让买家滑动相册就能读懂。最多六张。',
 main:'以所选实拍为参考，把完整商品放在纯白的方形画面中央，留足边距，保持实际材质、颜色、结构与数量。',
 scene:'依据实拍制作日常使用场景，保留商品结构、真实比例和颜色。构图便于在手机上观看，画面内不加文字。',
 aplus:'为 TikTok Shop 的 Product description 编排三个图文段落。每张配图展示一个可见细节，配短标题和一句说明，适合在手机上依次阅读。',
 story:'制作 9:16 商品短片。开场直接进入一个看得清的产品使用动作，紧接着交代商品全貌，再用近景解释细节。使用不露脸的手、短字幕和配乐。'
};
const isTikTok=()=>S.channel==='tiktok';
const platformName=()=>isTikTok()?'TikTok Shop':'Amazon';
const stepsForChannel=()=>isTikTok()?TIKTOK_STEPS:STEPS;
const marketLabel=()=>isTikTok()?'TikTok Shop · 美国站':SITES[S.site].domain;
const tkUS='https://seller-us.tiktok.com/university/essay?knowledge_id=428445525411626';
const tkHighlightsGuide='https://seller-us.tiktok.com/university/essay?knowledge_id=240361624880910';
function ttProduct(){
 if(!S.tiktok)S.tiktok={leaf:'',groups:{}};
 return S.tiktok;
}
function ttLeafId(){return ttProduct().leaf||(S.type==='BACKPACK'?'601446':'')}
function ttLeafRecord(id=ttLeafId()){
 if(!id)return null;
 return B.tkRules.categories[id]||S.tkTemplates?.[id]||null;
}
function ttLeafName(id=ttLeafId()){
 const rec=ttLeafRecord(id);
 return rec?.zh||rec?.name||'';
}
function ttBag(){
 const rec=ttLeafRecord();
 return !!rec&&(ttLeafId()==='601446'||rec.family==='backpack'||/backpacks?|双肩包|背包/i.test(String(rec.name)+' '+String(rec.zh)));
}
function ttValues(){
 const rec=ttProduct(),id=ttLeafId();
 rec.groups??={};
 return rec.groups[id]||(rec.groups[id]={attrs:{},variations:[],package:{}});
}
function readyCategory(){return isTikTok()?!!ttLeafId():!!record()}
function fillMissingOffer(key,source){
 const target=S.offers[key]||(S.offers[key]={price:'',stock:''});
 for(const field of ['price','stock']){
  if((target[field]===''||target[field]==null)&&source?.[field]!=null)target[field]=source[field];
 }
}
function chooseChannel(channel){
 if(!['amazon','tiktok'].includes(channel)||channel===S.channel||busy)return;
 const stage=D().stage,task=activePromoTab();
 S.markets??={};
 S.markets[S.channel||'amazon']={site:S.site,lang:S.lang};
 S.channel=channel;
 const old=S.markets[channel];
 S.site=isTikTok()?'US':old?.site||'US';
 S.lang=old?.lang||SITES[S.site].lang;
 D().stage=stage;
 if(inPromotion())setPromoTab(task);
 if(isTikTok()&&sameProduct()&&!ttValues().seeded){
  fillMissingOffer(offerKey('tiktok','US'),S.offers[offerKey('amazon','US')]);
  ttSeedExample();ttValues().seeded=true;
 }
 ttPreviewTab='product';flash='';viewMedia='';showAll=false;save();render();focusWorkspace();
}
function ttChangeLeaf(id){
 if(!id||!ttLeafRecord(id))return;
 const product=ttProduct();
 const previous=ttLeafId();
 if(!previous && S.drafts['tiktok/US/-/'+S.lang]&&!S.drafts['tiktok/US/'+id+'/'+S.lang]){
  S.drafts['tiktok/US/'+id+'/'+S.lang]=S.drafts['tiktok/US/-/'+S.lang];
  delete S.drafts['tiktok/US/-/'+S.lang];
 }
 product.leaf=id;D().stage=0;viewMedia='';showAll=false;flash='';save();render();
}
function channelProductName(){return isTikTok()?(ttLeafName()||S.f.name||'商品'):(S.type?typeName(S.type):'')}
function channelReferenceURL(url){
 const safe=safeWeb(url);if(!safe)return '';
 const u=new URL(safe),host=u.hostname.toLowerCase();
 if(isTikTok()){
  const local=host==='shop.tiktok.com'&&/^\/us\/pdp\//i.test(u.pathname);
  const shop=['tiktok.com','www.tiktok.com'].includes(host)&&/^\/(?:view\/product|shop\/(?:us\/)?pdp)\//i.test(u.pathname);
  return (local||shop)&&/\/\d{15,22}(?:\/|$)/.test(u.pathname)?safe:'';
 }
 const domain=SITES[S.site].domain.toLowerCase();
 return host===domain||host.endsWith('.'+domain)?safe:'';
}
function channelModules(modules){return isTikTok()?ttRenderDetails(modules):renderAplusExperience(modules)}
function channelAspects(){return isTikTok()?'详情图文':'A+ 图文'}

const catalog=B.catalog;
const typeCodes=Object.keys(catalog.types);
const popularTypes=['BACKPACK','SHOES','SHIRT','DRINKING_CUP','HEADPHONES','CHAIR','TOY_FIGURE','NOTEBOOK'].filter(code=>catalog.types[code]);
const humanType=code=>String(code||'').toLowerCase().replace(/_/g,' ').replace(/\b\w/g,c=>c.toUpperCase());
const typeName=code=>catalog.typeZh[code]||humanType(code);
const record=()=>catalog.types[S.type];
const baseSpec=Object.fromEntries(FIELDS.map(item=>[item[0],item]));
const sourceFacts={'Item Name':'name','Brand':'brand','Brand Name':'brand','Model Name':'model','Model Number':'modelNumber','Manufacturer':'manufacturer','Style':'style','Color':'color','Material':'material','Item Weight':'weight','Capacity':'capacity'};
const fieldValue=label=>sourceFacts[label]?S.f[sourceFacts[label]]||'':S.attrs[label]||'';
const fieldCN=label=>catalog.fieldZh[label]||label;
const productKeys=['f','attrs','tiktok','features','photos','sample','offers','drafts','exampleFields'];
const currentProduct=()=>Object.fromEntries(productKeys.map(k=>[k,S[k]]));
const offerKeys=['price','stock','condition','fulfillment'];
function activateType(code,redraw=true){
 if(!Object.hasOwn(catalog.types,code))return;
 if(S.type!==code){
  const previous=S.type;
  if(previous)S.products[previous]=currentProduct();
  const next=S.products[code]||(previous?freshProduct():currentProduct());
  Object.assign(S,next);delete S.products[code];S.type=code;
 }
 D().stage=0;viewMedia='';showAll=false;flash='';
 save();if(redraw)render();
}
const folded=q=>String(q||'').toLowerCase().replace(/[\s_\-()/]+/g,'');
const typeIndex=typeCodes.map(code=>{
 const rec=catalog.types[code], aliases=catalog.typeAliases[code]||[];
 return {code,name:folded(typeName(code)),id:folded(code),aliases:(Array.isArray(aliases)?aliases:[aliases]).map(folded),group:folded((rec.group||'')+' '+(catalog.groupZh[rec.group]||''))};
});
function matchedTypes(input){
 const q=folded(input);
 if(!q)return [...popularTypes,...typeCodes.filter(t=>!popularTypes.includes(t))];
 const matches=[];
 for(const it of typeIndex){
  const keys=[it.id,it.name,...it.aliases];
  const score=keys.includes(q)?0:keys.some(v=>v.startsWith(q))?1:keys.some(v=>v.includes(q))?2:it.group.includes(q)?3:4;
  if(score<4)matches.push([score,it.code]);
 }
 return matches.sort((a,b)=>a[0]-b[0]||a[1].localeCompare(b[1])).map(a=>a[1]);
}
let searchLimit=24,activeResult=-1,pickerQuery='';
function pickerMarkup(){
 return `<div class="type-picker" id="typePicker"><label for="typeSearch" class="visually-hidden">商品类型</label><div class="type-search-wrap"><i class="search-symbol" aria-hidden="true"></i><input id="typeSearch" role="combobox" aria-autocomplete="list" aria-haspopup="listbox" aria-expanded="false" aria-controls="typeOptions" autocomplete="off" spellcheck="false" placeholder="搜索中文品类或英文商品类型" value="${h(S.type?typeName(S.type)+' · '+S.type:'')}"><button type="button" data-act="openTypes" class="picker-toggle" aria-label="浏览商品类型"><span></span></button></div><div id="typeOptions" role="listbox" aria-label="商品类型" hidden></div></div>`;
}
function openPicker(query=''){
 const field=$('#typeSearch'),list=$('#typeOptions');if(!field||!list)return;
 pickerQuery=query;const matches=matchedTypes(query);
 list.innerHTML=matches.slice(0,searchLimit).map((code,i)=>`<button type="button" tabindex="-1" role="option" aria-selected="${code===S.type}" id="type-opt-${i}" data-act="pickType" data-id="${h(code)}"><span>${h(typeName(code))}</span><small>${h(code)}</small></button>`).join('')+
  (matches.length>searchLimit?'<button type="button" tabindex="-1" data-act="moreTypes" class="more-types">显示更多商品类型</button>':'')+(!matches.length?'<p class="picker-empty">没有匹配项，可尝试英文名称。</p>':'');
 list.hidden=false;field.setAttribute('aria-expanded','true');field.removeAttribute('aria-activedescendant');activeResult=-1;
}
function closePicker(){
 const field=$('#typeSearch'),list=$('#typeOptions');if(!field||!list)return;
 list.hidden=true;field.setAttribute('aria-expanded','false');field.removeAttribute('aria-activedescendant');field.value=S.type?typeName(S.type)+' · '+S.type:'';activeResult=-1;searchLimit=24;
}
document.addEventListener('focusin',e=>{
 if(e.target.id==='typeSearch'){e.target.select();searchLimit=24;openPicker('')}
 else if(!e.target.closest('#typePicker'))closePicker();
});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#typePicker'))closePicker()});
document.addEventListener('keydown',e=>{
 if(e.target.id!=='typeSearch'||e.isComposing)return;
 const list=$('#typeOptions');if(e.key==='Escape'){e.preventDefault();closePicker();return}
 if(!['ArrowDown','ArrowUp','Enter'].includes(e.key))return;
 e.preventDefault();if(list.hidden)openPicker('');
 let options=[...list.querySelectorAll('[role=option]')];if(!options.length)return;
 if(e.key==='Enter'){activateType(options[Math.max(0,activeResult)].dataset.id);$('#type-summary')?.focus({preventScroll:true});return}
 if(e.key==='ArrowDown'&&activeResult===options.length-1&&list.querySelector('.more-types')){
  const last=activeResult;searchLimit+=24;openPicker(pickerQuery);activeResult=last;options=[...list.querySelectorAll('[role=option]')];
 }
 activeResult=Math.max(0,Math.min(options.length-1,activeResult+(e.key==='ArrowDown'?1:-1)));
 options.forEach((o,i)=>o.classList.toggle('key-active',i===activeResult));
 e.target.setAttribute('aria-activedescendant',options[activeResult].id);options[activeResult].scrollIntoView({block:'nearest'});
});

function commonControl(key){
 const [id,label,placeholder]=baseSpec[key];const val=offerKeys.includes(id)?offer()[id]??'':S.f[id]??'';
 const archive=case25();
 const original={color:archive?.color,material:archive?.material,size:archive?.spec}[id];
 const shown=val&&val===original?listingCopy(val):val;
 const opts={idType:['UPC','EAN','GTIN','ISBN','JAN'],condition:['New','Used – Like New','Used – Very Good','Used – Good'],fulfillment:['FBA','FBM']};
 const name=id==='price'?label+'（'+SITES[S.site].cash+'）':label;
 if(opts[id])return field(name,'<select data-f="'+id+'">'+option('',listingEnglish()?'Select':'请选择',val)+opts[id].map(t=>option(t,t,val)).join('')+'</select>');
 if(id==='brief')return field(name,area('data-f="brief" id="merchantBrief" placeholder="'+h(placeholder)+'"',val,3),true);
 const numeric=id==='price'||id==='stock';
 return field(name,input('data-f="'+id+'" '+(numeric?'min="0" step="'+(id==='price'?'.01':'1')+'"':'')+(id==='name'?' required':''),shown,placeholder,numeric?'number':'text'));
}
function recordedControl(label){
 const val=fieldValue(label),cn=fieldCN(label);
 const help=label==='Bullet Point'?'也可在文案步骤生成':label==='Product Description'?'可填已有描述，或在文案步骤生成':label==='List Price'?'参考标价 · USD':'';
 const attrs='data-source-field="'+h(label)+'"';
 const control=['Bullet Point','Product Description'].includes(label)?area(attrs+' placeholder="'+h(help)+'"',val,2):input(attrs,val,help);
 return `<label class="field record-field"><span>${h(cn)}${cn!==label?'<small lang="en">'+h(label)+'</small>':''}</span>${control}</label>`;
}
function formSection(title,contents,meta=''){
 return '<section class="form-section"><div class="form-heading"><h2>'+h(title)+'</h2>'+meta+'</div>'+contents+'</section>';
}
function extraSections(){
 const sourceKeys=new Set((record()?.fields||[]).map(l=>sourceFacts[l]).filter(Boolean));
 const technical=['manufacturer','size','weight','pack','idType','gtin'].filter(k=>!sourceKeys.has(k));
 return '<details class="form-fold"><summary>规格、编码与包装</summary><div class="inputgrid">'+technical.map(commonControl).join('')+'</div></details><details class="form-fold"><summary>报价、库存与配送</summary><div class="inputgrid">'+offerKeys.map(commonControl).join('')+'</div></details>';
}
function categoryFields(){
 const rec=record();if(!rec)return '';
 const cutoff=rec.fields.length>6?4:rec.fields.length;
 const shown='<div class="inputgrid category-fields">'+rec.fields.slice(0,cutoff).map(recordedControl).join('')+'</div>';
 const rest=rec.fields.length>cutoff?`<details class="form-fold more-fields"><summary>展开其余 ${rec.fields.length-cutoff} 个品类字段</summary><div class="inputgrid category-fields">${rec.fields.slice(cutoff).map(recordedControl).join('')}</div></details>`:'';
 const summary=`<p class="field-note">${S.site==='US'?'':'当前站点仅作内容预览，字段来自美国站。'}美国站 2023 年 12 月属性变更记录，按原表顺序显示。</p>`;
 const repeated=Object.entries(catalog.duplicates[S.type]||{}).map(([label,entries])=>h(label)+'（第 '+entries.map(e=>h(e.row)).join('、')+' 行）');
 const duplicateNote=repeated.length?'<p>原表中以下字段有重复记录，每个字段填写一次。'+repeated.join('、')+'。</p>':'';
 const source=`<details class="source-details"><summary>字段来源</summary><p>亚马逊美国站商品属性变更表 · ${h(rec.sheet)} 第 ${h(rec.firstRow)}–${h(rec.lastRow)} 行。完整现行要求以卖家后台为准。 ${link(catalog.source.workbookURL,'下载原表')}</p>${duplicateNote}</details>`;
 return formSection('品类字段',summary+shown+rest+source,`<span class="plain-meta">${rec.fields.length} 项 · 原表列为必填</span>`);
}
function sourceCard(){
 const images=S.photos.filter(id=>src(id));
 return '<section class="intake-aside-section"><div class="form-heading"><h2>商品照片</h2><span class="plain-meta">'+images.length+' 张</span></div>'+uploadZone()+(images.length?'<div class="strip">'+images.slice(0,5).map(id=>photoBtn(id)).join('')+'</div>'+button('allPhotos','查看全部照片','plain'):'<p class="field-note">可上传正面、背面、侧面或细节特写。</p>')+'</section>';
}
function exampleCard(){
 if(isTikTok()?(ttLeafId()&&!ttBag()):S.type&&S.type!=='BACKPACK')return '';
 const actions=button('prefill','载入商品资料','quiet')+button('completeExample','载入完整案例','primary');
 return libraryButton25()+'<section class="example-card">'+pic('scene','example-photo','橄榄绿双肩包置于窗边长椅上',true)+'<div class="example-body"><span class="plain-meta">演示商品</span><h3>Fieldwork 日常双肩包</h3><p>商品资料含 18 张原图。完整案例可直接查看两平台的详情页和推广草稿。</p><div class="example-actions">'+actions+'</div></div></section>';
}
function factsPage(){
 const current=record();
 const choice=formSection('选择品类',pickerMarkup()+'<p class="field-note" id="type-summary" tabindex="-1">'+(current?h((catalog.groupZh[current.group]||humanType(current.group)||'Media')+' / '+S.type)+' · '+current.fields.length+' 个表内字段':'支持 '+typeCodes.length.toLocaleString('en-US')+' 个商品类型。可搜索“双肩包”“鞋”或英文代码。')+'</p>'+(current?button('jumpFields','查看该品类字段','plain jump-fields'):''));
 const locale='<div class="inputgrid market-grid">'+field('销售站点','<select data-setting="site">'+Object.entries(SITES).map(([id,m])=>option(id,m.name+' · '+m.domain,S.site)).join('')+'</select>')+field('买家看到的语言','<select data-setting="lang">'+Object.entries(LANGS).map(([id,l])=>option(id,l,S.lang)).join('')+'</select>')+'</div>';
 const basics=formSection('基本资料','<div class="inputgrid">'+['name','brand','sku','brief'].map(commonControl).join('')+'</div><div class="form-tools">'+button('extractFacts',mode==='live'?'用 GPT 识图并预填':'从商品描述预填','quiet',current?'':'disabled')+'<span class="field-note">'+(mode==='live'?'仅补充空栏，保留手工填写的值。':'可按“商品名称：…，品牌：…”填写。')+'</span></div>'+extraSections());
 return '<div class="intake-layout"><div class="intake-main">'+choice+categoryFields()+basics+formSection('站点与语言',locale)+(S.sample?'<details class="form-fold sample-features"><summary>本示例已确认的商品细节</summary><div class="feature-list">'+Object.entries(featureNames).map(([k,t])=>'<label class="choice"><input type="checkbox" data-feature="'+k+'" '+(S.features.includes(k)?'checked':'')+'>'+h(t)+'</label>').join('')+'</div></details>':'')+'</div><aside class="intake-aside">'+exampleCard()+sourceCard()+'</aside></div>';
}
function setRecorded(label,value){
 if(!record()?.fields.includes(label))return;
 if(sourceFacts[label])updateFact(sourceFacts[label],value);
 else {S.attrs[label]=value;stale()}
}
function factInventory(){
 if(isTikTok())return ttFactInventory();
 return {common:Object.fromEntries(FIELDS.filter(([k])=>!offerKeys.includes(k)&&k!=='brief'&&(document.querySelector('[data-f="'+k+'"]')||(record()?.fields||[]).some(label=>sourceFacts[label]===k))).map(([k,n])=>[k,n])),attributes:record()?.fields||[]};
}
function extractFromText(){
 const inventory=factInventory(),names=new Map();
 function alias(s,group,key){if(s)names.set(folded(s),[group,key])}
 for(const [k,name] of Object.entries(inventory.common)){alias(name,'common',k);alias(k,'common',k)}
 for(const [name,k] of Object.entries({'名称':'name','产品名称':'name','颜色':'color','材质':'material','尺寸':'size','包装':'pack','重量':'weight','型号':'model','品牌名':'brand'}))alias(name,'common',k);
 for(const label of inventory.attributes){alias(fieldCN(label),'attributes',label);alias(label,'attributes',label)}
 const output={common:{},attributes:{}},brief=S.f.brief||'';
 const marks=[...brief.matchAll(/(?:^|[\n，,；;。])\s*([^:：\n，,；;。]{1,70})[：:]\s*/g)];
 marks.forEach((m,i)=>{const pair=names.get(folded(m[1]));if(!pair)return;
  const value=brief.slice(m.index+m[0].length,marks[i+1]?.index??brief.length).replace(/[，,。；;\s]+$/g,'').trim();if(value)output[pair[0]][pair[1]]=value;
 });
 return output;
}
async function prefillFacts(){
 if(!readyCategory())throw Error('请先选择商品类型。');
 if(!S.f.brief.trim()&&!(mode==='live'&&S.photos.length))throw Error('请先写一段商品描述，或选择实时 GPT 后上传商品照片。');
 let result;
 if(mode==='live'){const ids=S.photos.filter(id=>src(id)).slice(0,10);result=await live('facts','根据描述和照片，填写能直接核实的事实。无法核实的一律留空。',context({allowedFields:factInventory()}),ids.length?[await contactSheet(ids)]:[])}
 else result=extractFromText();
 let filled=0;const inv=factInventory();
 for(const [k,v] of Object.entries(result.common||{})){if(Object.hasOwn(inv.common,k)&&!S.f[k]&&typeof v==='string'&&v.trim()){updateFact(k,v.trim());filled++}}
 for(const [k,v] of Object.entries(result.attributes||{})){
  if(!inv.attributes.includes(k)||typeof v!=='string'||!v.trim())continue;
  if(isTikTok()){if(ttPrefillAttribute(k,v.trim()))filled++}
  else if(!fieldValue(k)){setRecorded(k,v.trim());filled++}
 }
 save();render();toast(filled?'已预填 '+filled+' 个空栏，可以继续修改':'没有识别出可补充的空栏，请直接填写或补充具体资料。');
}

const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const h=esc;
const option=(value,label,selected)=>`<option value="${h(value)}" ${value===selected?'selected':''}>${h(label)}</option>`;
const keyOf=()=>isTikTok()?'tiktok/'+S.site+'/'+(ttLeafId()||'-')+'/'+S.lang:S.site+'/'+S.lang;
const D=()=>S.drafts[keyOf()]||(S.drafts[keyOf()]=newDraft());
function offerKey(channel,site){
 const key=channel==='tiktok'?'tiktok/'+site:site;
 return window.FCStaticDemo&&S.catalog25?'presentation/'+key:key;
}
const offer=()=>{const key=offerKey(S.channel,S.site);return S.offers[key]||(S.offers[key]={price:'',stock:''})};
const STORE='flowcommerce.studio.local.v1';
let persistence=true,db,stored={},busy=false,mode='sample',serverToken='',videoURLs={},cueURLs={},viewMedia='',showAll=false,toastTime,dirtySave=0,flash='';
function freshProduct(){return {f:Object.fromEntries(FIELDS.filter(([k])=>!['price','stock','condition','fulfillment'].includes(k)).map(([k])=>[k,''])),attrs:{},tiktok:{leaf:'',groups:{}},features:[],photos:[],sample:false,offers:{},drafts:{},exampleFields:[]}}
function blank(){return {...freshProduct(),version:3,channel:'amazon',markets:{},tkTemplates:{},type:'',site:'US',lang:'en-US',assetMeta:{},products:{}}}
let S=blank();
function toast(msg){const el=$('#toast');el.textContent=msg;el.classList.add('show');clearTimeout(toastTime);toastTime=setTimeout(()=>el.classList.remove('show'),3000)}
function stale(){for(const d of Object.values(S.drafts)){for(const [stage,present] of [[2,d.copy],[3,d.photoPlan],[4,d.aplus],[5,d.story],[6,d.video==='use']]){if(present&&!d.stale.includes(stage))d.stale.push(stage)}}}
function mark(step){const d=D();if(!d.done.includes(step))d.done.push(step);d.stale=d.stale.filter(s=>s!==step)}
function chooseMarket(site,lang){
 const task=activePromoTab();save();S.site=site;S.lang=lang;D().stage=0;
 if(inPromotion())setPromoTab(task);
 viewMedia='';save();render();toast('已切换到该站点和语言的草稿');
}
function getDB(){
 if(db)return Promise.resolve(db);
 return new Promise((resolve,reject)=>{const req=indexedDB.open(STORE+'-images',1);req.onupgradeneeded=()=>req.result.createObjectStore('images');req.onsuccess=()=>{db=req.result;resolve(db)};req.onerror=()=>reject(req.error)});
}
async function loadAssets(){
 if(!Object.keys(S.assetMeta).length)return;
 try{const base=await getDB();await Promise.all(Object.keys(S.assetMeta).map(id=>new Promise((resolve,reject)=>{const r=base.transaction('images').objectStore('images').get(id);r.onsuccess=()=>{if(r.result)stored[id]=r.result;else flash='部分上传图片未能恢复，请重新添加对应图片。';resolve()};r.onerror=()=>reject(r.error)})))}catch{flash='浏览器没有恢复上传图片。可以重新上传，已有文字仍保留。'}
}
async function putAsset(src,name,kind){
 const id='u'+(crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2));stored[id]=src;
 try{const base=await getDB();await new Promise((resolve,reject)=>{const t=base.transaction('images','readwrite');t.objectStore('images').put(src,id);t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error)})}
 catch{flash='本浏览器的图片存储不可用，新图片仅在本次会话内保留。'}
 S.assetMeta[id]={name,kind};return id;
}
const asset=id=>B.assets[id]||{...(S.assetMeta[id]||{}),src:stored[id]||''};
const src=id=>asset(id).src||'';
const aname=id=>asset(id).name||'图片';
function imageLabel(value){
 const label=listingCopy(value);
 return listingEnglish()&&/\p{Script=Han}/u.test(label)?'Product image':label;
}
const pic=(id,cls='',alt='',eager=false)=>src(id)?`<img class="${h(cls)}" src="${h(src(id))}" alt="${h(imageLabel(alt||aname(id)))}" ${eager?'loading="eager" decoding="sync" fetchpriority="high"':'loading="lazy" decoding="async"'}>`:'';
const photoBtn=(id,cls='',alt='')=>`<button type="button" data-act="zoom" data-id="${h(id)}" ${alt?'data-photo-label="'+h(imageLabel(alt))+'"':''} aria-label="查看大图 · ${h(imageLabel(alt||aname(id)))}" class="thumbbtn">${pic(id,cls,alt)}</button>`;
const button=(act,label,cls='',extra='')=>`<button type="button" data-act="${act}" class="${cls}" ${extra}>${h(label)}</button>`;
const attr=(key,v)=>'data-'+key+'="'+h(v)+'"';
const safeWeb=url=>{try{const u=new URL(url);return u.protocol==='https:'?u.href:''}catch{return ''}};
const link=(url,label)=>{const ok=safeWeb(url);return ok?`<a class="source" href="${h(ok)}" target="_blank" rel="noopener noreferrer">${h(label)}</a>`:''};
const field=(label,content,wide=false)=>`<label class="field ${wide?'wide':''}"><span>${h(label)}</span>${content}</label>`;
const input=(attrs,v='',placeholder='',type='text')=>`<input type="${type}" ${attrs} value="${h(v)}" placeholder="${h(placeholder)}">`;
const area=(attrs,v='',rows=3)=>`<textarea ${attrs} rows="${rows}">${h(v)}</textarea>`;
function richReferences(){
 const refs=pickedRefs().filter(r=>case25()||r.manual||D().copyRefIds?.includes(r.id));
 if(!refs.length)return '';
 const text=window.FCListingRich.text;
 return '<details class="v130-proof"><summary>'+text('参考竞品','Selected competitors')+' · '+refs.length+'</summary><div class="v130-examples">'+
  refs.map(r=>'<div>'+(r.pictures?.[0]?photoBtn(r.pictures[0],'',r.title||r.short):'')+'<div><span data-user-content>'+h(r.title||r.short)+'</span><br>'+link(r.url,text('查看商品 ↗','View product ↗'))+'</div></div>').join('')+'</div></details>';
}
function pickedRefs(){return (D().refs||[]).filter(r=>D().selected.includes(r.id))}
function draftLang(){return localeBase()==='de'?'德语':'英语'}
function promptBox(k,title,sub=''){
 return `<section class="panel prompt"><div class="panelhead"><h2>${h(title)}</h2><span class="meta">中文提示词 · 可编辑</span></div><label class="visually-hidden" for="prompt-${k}">${h(title)}</label>${area('id="prompt-'+k+'" data-prompt="'+k+'"',D().prompts[k],3)}${sub?'<p class="small">'+h(sub)+'</p>':''}</section>`
}
function cleanRefs(){return pickedRefs().map(({brand,short,title,insight,metric,url,displayedSold,evidence})=>({brand,short,title,insight,metric,url,displayedSold,evidence}))}
function context(extra={}){
 const attributes=isTikTok()?Object.fromEntries(ttAttributeFacts().map(f=>[f.label,f.value])):Object.fromEntries((record()?.fields||[]).map(k=>[k,fieldValue(k)]).filter(([,v])=>v));
 return {platform:platformName(),site:S.site,language:LANGS[S.lang]+' / '+S.lang,productType:isTikTok()?ttLeafId():S.type,categoryName:isTikTok()?ttLeafName():humanType(S.type),facts:{...S.f,attributes,features:sameProduct()?S.features.map(k=>featureNames[k]):[]},references:cleanRefs(),...extra};
}
async function probe(){
 if(!/^https?:$/.test(location.protocol)||location.hostname!=='127.0.0.1')return;
 try{const res=await fetch('/studio/status',{cache:'no-store'});if(!res.ok)return;const data=await res.json();if(data.available)serverToken=data.token||''}catch{}
}
async function live(kind,prompt,ctx,images=[]){
 if(!serverToken)throw Error('本机 GPT 服务尚未连接。');
 const r=await fetch('/studio/generate',{method:'POST',headers:{'Content-Type':'application/json','X-Studio-Token':serverToken},body:JSON.stringify({kind,prompt,context:ctx,images})});
 const v=await r.json();if(!r.ok)throw Error(v.error||'生成请求未完成。');return v;
}
const sourceLabel=()=>mode==='live'?'实时 GPT':sameProduct()?'GPT 示例':'离线草稿';
function wantsSampleVideo(){const d=D();return sameProduct()&&(d.videoIntent??d.video??'use')==='use'}
function sameProduct(){return (isTikTok()?ttBag():S.type==='BACKPACK')&&S.sample&&S.photos.some(x=>samplePhotoIds.includes(x))}
function genButton(label,act='generate',extra=''){return button(act,label,'minor',extra)}
function settings(){
 const online=Boolean(serverToken);
 modal('生成方式',`<div class="stack"><div><h3>GPT 示例</h3><p class="small">双肩包演示使用已制作的文案、图片和视频。其他品类可用自己的资料和照片生成离线草稿。</p></div>
 <div class="row">${button('useSample',mode==='sample'?'正在使用示例':'使用离线示例','quiet',mode==='sample'?'disabled':'')}${button('useLive',online?(mode==='live'?'正在使用实时 GPT':'使用实时 GPT'):'实时 GPT 尚未连接','quiet',online&&mode!=='live'?'':'disabled')}</div>
 <details><summary>连接本机 GPT，按任意提示词重新生成</summary><div class="stack block-gap"><p class="small">下载连接器并与 HTML 放在同一目录。在已设置 <code>OPENAI_API_KEY</code> 的终端运行下方命令，再打开终端给出的本机地址。密钥只由本机进程读取。新地址有独立的浏览器草稿。</p>
 ${button('connector','下载本机连接器','quiet')}<pre>python3 listing_studio.py</pre><p class="small">切换实时模式后，点击生成会向 OpenAI 发送该步骤的资料、提示词和所选参考图，按你的 API 账户计费。视频始终播放已有成片。</p><div>${link('https://developers.openai.com/api/docs/guides/tools-web-search','联网检索接口')} · ${link('https://developers.openai.com/api/docs/guides/image-generation','图像接口')}</div></div></details></div>`);
}
function modal(title,content){const d=$('#dialog');$('#dialogTitle').textContent=title;$('#dialogBody').innerHTML=content;if(!d.open)d.showModal()}
function closeModal(){if($('#dialog').open)$('#dialog').close()}
function downloadBlob(blob,name){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),3000)}
function videoBlob(){return isTikTok()?B.ttFilm.videoPath:B.videoPath}
function captionText(){
 if(isTikTok())return ttCaptionText();
 const w=words();return 'WEBVTT\n\n00:00:03.130 --> 00:00:04.870 line:82% position:18% size:32% align:center\n'+w.inner+'\n\n00:00:14.130 --> 00:00:15.870 line:82% position:18% size:32% align:center\n'+w.side+'\n';
}
function vtt(){
 const key=S.channel+'/'+S.lang,data=captionText(),old=cueURLs[key];
 if(old?.data===data)return old.url;
 if(old)URL.revokeObjectURL(old.url);
 const url=URL.createObjectURL(new Blob([data],{type:'text/vtt'}));cueURLs[key]={data,url};return url;
}
function player(){
 const portrait=isTikTok();
 const poster=portrait&&B.ttFilm.shots.length?' poster="'+h(src(B.ttFilm.shots[0].firstId))+'"':'';
 return `<video class="movie${portrait?' portrait-movie':''}" controls playsinline preload="metadata"${poster} aria-label="${h(words().video)}" src="${videoBlob()}"><track default kind="captions" srclang="${h(S.lang)}" label="${h(LANGS[S.lang])}" src="${vtt()}"></video>`;
}
function keepVideo(){document.querySelectorAll('video.movie').forEach(v=>{if(v.textTracks.length)v.textTracks[0].mode='showing'})}
function generationKey(st){return ({1:'research',2:'copy',3:'gallery',4:'aplus',5:'story'})[st]}
function newInstructions(){const d=D(),key=generationKey(d.stage);return d.stage!==1&&key&&!(d.stage===4&&!d.aplusOn)&&d.ranPrompts?.[key]!==undefined&&d.prompts[key]!==d.ranPrompts[key]}
function nextLabel(){
 const d=D(),st=d.stage,sample=mode==='sample';
 if(busy)return '处理中…';
 if(st===2)return copyEditor.primaryLabel();
 if(st===5&&storyVideosChanged())return '按所选视频更新分镜';
 if(newInstructions())return (sample?'更新':'按新提示词生成')+({1:'竞品结果',2:draftLang()+'文案',3:'选图建议',4:channelAspects(),5:'分镜稿'}[st]);
 if(st===3&&!d.photoPlan)return sample?'载入选图建议':'请 GPT 推荐图片';
 if(st===4&&d.aplusOn&&!d.aplus)return isTikTok()?'生成详情图文':sample&&sameProduct()?'生成 A+ 示例':'生成 A+ 图文';
 if(st===5&&!d.story)return isTikTok()?'生成竖屏分镜':'生成分镜草稿';
 if(st===6&&wantsSampleVideo()&&d.video!=='use')return '生成示例视频预览';
 if(st===6)return '查看商品页';
 if(st===7)return '全屏预览';
 return '下一步 · '+stepsForChannel()[nextListingStage(st)][0];
}
function totalShots(){return (D().story||[]).reduce((n,s)=>n+(Number(s.seconds)||0),0)}
function uploadZone(){return `<label class="upload" id="droptarget" tabindex="0" for="files"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M12 16V3m-5 5 5-5 5 5M4 16v4h16v-4"/></svg><strong>选择或拖入商品照片</strong><span class="meta">JPG、PNG、WebP · 支持多张</span><input class="visually-hidden" type="file" id="files" accept="image/jpeg,image/png,image/webp" multiple></label>`}
async function imageLoad(url){return new Promise((res,rej)=>{const im=new Image();im.onload=()=>res(im);im.onerror=()=>rej(Error('图片无法解码'));im.src=url})}
async function upload(files){
 const list=Array.from(files);if(!list.length)return;let num=0;
 for(const file of list){
 if(!['image/jpeg','image/png','image/webp'].includes(file.type))continue;
 const url=URL.createObjectURL(file);try{const im=await imageLoad(url),c=document.createElement('canvas'),f=Math.min(1,1200/Math.max(im.width,im.height));c.width=Math.max(1,Math.round(im.width*f));c.height=Math.max(1,Math.round(im.height*f));const ct=c.getContext('2d');ct.fillStyle='#fff';ct.fillRect(0,0,c.width,c.height);ct.drawImage(im,0,0,c.width,c.height);const id=await putAsset(c.toDataURL('image/webp',.88),file.name,'商家上传');S.photos.push(id);if(!D().imgRef)D().imgRef=id;num++}catch{flash='部分图片无法读取，请使用 JPG、PNG 或 WebP。'}finally{URL.revokeObjectURL(url)}
 }
 if(num){
  stale();save();
  if($('.c25-photoarea'))focus122=S.photos.at(-1);
 }
 render();
 toast(num?'已添加 '+num+' 张照片':'请选择有效的 JPG、PNG 或 WebP 图片');
}
async function contactSheet(ids){
 const c=document.createElement('canvas');c.width=720;c.height=Math.ceil(ids.length/4)*145;const ct=c.getContext('2d');ct.fillStyle='#fff';ct.fillRect(0,0,c.width,c.height);ct.font='14px sans-serif';
 for(const [i,id] of ids.entries()){const im=await imageLoad(src(id)),r=Math.min(165/im.width,116/im.height),x=i%4*180,y=Math.floor(i/4)*145;ct.drawImage(im,x+(180-im.width*r)/2,y,im.width*r,im.height*r);ct.fillStyle='#222';ct.fillText(String(i+1),x+8,y+135)}
 return c.toDataURL('image/jpeg',.84);
}


const draftPrefix=STORE+'.draft.';
let activeDraftKey='',lastSavedSnapshot=null;
let productsByKey=new Map();
function productIdentity(state){
 if(state.catalog25)return 'catalog25.'+state.catalog25;
 const sku=state.f.sku?.trim();
 if(state.sample&&(!sku||sku===factsExample.sku))return 'sample.backpack';
 if(sku)return 'sku.'+sku;
 const name=state.f.name?.trim();
 if(name)return 'name.'+JSON.stringify([state.type||state.tiktok?.leaf||'',state.f.brand?.trim()||'',name]);
 return '';
}
// Keep edited backpack SKUs addressable without merging previously distinct drafts.
function backpackDraft(){
 return [...productsByKey.values()].sort((a,b)=>b.time-a.time)
  .find(entry=>readStoredDraft(entry.key)?.state.sample)?.key;
}
function productLabel(state){
 const sku=state.f.sku?.trim(),name=state.f.name?.trim();
 return name&&sku&&sku!==name?name+' · '+sku:name||sku||'';
}
function isDraftKey(key){return typeof key==='string'&&(key===STORE||key.startsWith(draftPrefix))}
function hasDraftInput(s){
 const filled=value=>value!=null&&String(value).trim()!=='';
 return Boolean(s.type||s.sample||s.tiktok?.leaf||s.photos?.length||Object.values(s.f||{}).some(filled)||
  Object.values(s.offers||{}).some(o=>Object.values(o).some(filled))||
  Object.keys(s.products||{}).length||Object.keys(s.tkTemplates||{}).length||
  Object.values(s.drafts||{}).some(d=>d.done?.length||d.copy||d.photoPlan||d.aplus||d.story));
}
function readStoredDraft(key){
 if(!isDraftKey(key))return null;
 const raw=localStorage.getItem(key);
 if(!raw)return null;
 let state;
 try{state=JSON.parse(raw)}catch{return null}
 return state?.f&&state.drafts&&SITES[state.site]&&LANGS[state.lang]&&hasDraftInput(state)?{raw,state}:null;
}
function refreshProducts(){
 productsByKey=new Map();
 try{
  for(const key of Object.keys(localStorage).filter(isDraftKey)){
   const entry=readStoredDraft(key);if(!entry)continue;
   const state=entry.state,product=productIdentity(state);
   const label=productLabel(state);
   if(!label)continue;
   const previous=productsByKey.get(product);
   const time=Number(state.savedAt)||0;
   if(previous&&previous.time>time){previous.duplicates=true;continue}
   productsByKey.set(product,{key,label,time,duplicates:Boolean(previous)});
  }
 }catch{persistence=false}
 const select=$('#productSelect');
 const items=[...productsByKey.values()].sort((a,b)=>b.time-a.time);
 const hasCurrent=items.some(item=>item.key===activeDraftKey);
 select.replaceChildren();
 if(!hasCurrent)select.add(new Option('新商品',''));
 for(const item of items)select.add(new Option(item.label,item.key));
 select.value=hasCurrent?activeDraftKey:'';
 select.hidden=select.options.length<2;
}
function discardOlderVersions(product,keep=''){
 // Old builds assigned a new key to every copy of the same product.
 for(const key of Object.keys(localStorage).filter(isDraftKey)){
  if(key===keep)continue;
  const entry=readStoredDraft(key);
  if(entry&&productIdentity(entry.state)===product)localStorage.removeItem(key);
 }
}
function rememberDraft(key){
 try{
  if((history.state?.listingStudioDraft||'')===key&&history.state?.listingStudioChannel===S.channel)return;
  const state={...history.state,listingStudioChannel:S.channel};
  if(key)state.listingStudioDraft=key;else delete state.listingStudioDraft;
  history.replaceState(state,'');
 }catch{}
}
function migrateReferenceLists(product,type){
 for(const [market,d] of Object.entries(product.drafts||{})){
  delete d.refVideo;
  if(!Object.hasOwn(d,'matches'))continue;
  delete d.matches;
  if(d.researchSource!=='sample'||!Array.isArray(d.refs))continue;
  const parts=market.split('/');
  const tiktok=parts[0]==='tiktok';
  const hadArchive=tiktok?(parts[2]==='601446'||d.refs.some(r=>r.sampleOrder)):type==='BACKPACK';
  if(hadArchive){
   d.refs=window.FCCompetitorModel.restore(tiktok?B.ttRefs:B.refs,d.refs,tiktok?'tiktok':'amazon');
  }
 }
}
function restoreStoredDraft(key){
 const entry=readStoredDraft(key);if(!entry)return false;
 const old=entry.state,base=blank();
 S={...base,...old,f:{...base.f,...old.f},version:3};
 if((old.version||1)<2){
  S.type=old.sample?'BACKPACK':'';
  for(const draft of Object.values(S.drafts))draft.stage=0;
  if(!old.sample){
   const hasLegacyContent=Object.values(S.drafts).some(d=>d.refs||d.copy||d.aplus||d.story||d.photoPlan);
   if(hasLegacyContent){
    S.products.BACKPACK=structuredClone(currentProduct());S.drafts={};S.features=[];
   }
   for(const draft of Object.values(S.drafts))draft.prompts={...defaultPrompts};
  }
 }
 migrateReferenceLists(S,S.type);
 for(const [type,product] of Object.entries(S.products))migrateReferenceLists(product,type);
 activeDraftKey=key;lastSavedSnapshot=entry.raw;rememberDraft(key);
 $('#saved').textContent='已存到本机';
 return true;
}
function openDraftEntry(){
 try{
  refreshProducts();
  const navigation=performance.getEntriesByType('navigation')[0]?.type;
  if(navigation==='reload'||navigation==='back_forward'){
   const key=history.state?.listingStudioDraft;
   const old=readStoredDraft(key);
   if(old){
    const latest=productsByKey.get(productIdentity(old.state));
    if(restoreStoredDraft(latest?.key||key)){refreshProducts();return}
   }
   if(history.state?.listingStudioChannel==='tiktok')S.channel='tiktok';
  }
  rememberDraft('');
 }catch{persistence=false}
}
function save(){
 clearTimeout(dirtySave);dirtySave=0;
 if(!activeDraftKey&&!hasDraftInput(S))return true;
 try{
  if(activeDraftKey&&localStorage.getItem(activeDraftKey)!==lastSavedSnapshot){
   $('#saved').textContent='另一窗口已更新';
   return false;
  }
  // Keep the same storage slot while the merchant edits the name or assigns an SKU.
  // The browser may already have captured its history entry when pagehide fires.
  const identity=productIdentity(S),existing=productsByKey.get(identity);
  const key=activeDraftKey||existing?.key||draftPrefix+(crypto.randomUUID?.()||Date.now().toString(36)+Math.random().toString(36).slice(2));
  const refresh=!activeDraftKey||existing?.key!==key||existing?.duplicates||existing?.label!==productLabel(S);
  const raw=JSON.stringify({...S,workspace:inPromotion()?'promotion':'listing',savedAt:Date.now()});
  localStorage.setItem(key,raw);
  activeDraftKey=key;lastSavedSnapshot=raw;rememberDraft(key);persistence=true;
  if(refresh){
   if(identity&&existing&&(existing.duplicates||existing.key!==key))discardOlderVersions(identity,key);
   refreshProducts();
  }
  $('#saved').textContent='已存到本机';updateProductName();
  return true;
 }catch{
  persistence=false;$('#saved').textContent='仅本次会话';
  if(!flash)flash='浏览器未能保存进度，本次修改仍可在当前页面使用。';
  return false;
 }
}
function soon(){
 clearTimeout(dirtySave);
 if(!activeDraftKey&&hasDraftInput(S)){save();return}
 $('#saved').textContent='正在保存';updateProductName();dirtySave=setTimeout(save,220);
}
function newDemo(){
 clearTimeout(dirtySave);dirtySave=0;
 const current=S.channel;
 try{
  if(activeDraftKey&&localStorage.getItem(activeDraftKey)===lastSavedSnapshot){
   const product=productIdentity(JSON.parse(lastSavedSnapshot));
   if(!product)localStorage.removeItem(activeDraftKey);
   else discardOlderVersions(product);
  }
 }catch{persistence=false}
 S=blank();S.channel=current;activeDraftKey='';lastSavedSnapshot=null;rememberDraft('');
 setPromoWorkspace(false);
 stored={};viewMedia='';showAll=false;ttPreviewTab='product';flash='';mode='sample';
 $('#listingGroup').open=true;$('#promotionGroup').open=true;$('#steps').scrollTop=0;
 $('#saved').textContent='';refreshProducts();render();focusWorkspace();
 toast('已回到商品信息，可以从头演示');
}
async function switchProduct(key){
 if(dirtySave&&!save()){refreshProducts();return}
 if(!restoreStoredDraft(key)){refreshProducts();toast('这件商品的进度已更新，请重新选择。');return}
 setPromoWorkspace(S.workspace==='promotion');
 viewMedia='';showAll=false;ttPreviewTab='product';flash='';
 await loadAssets();refreshProducts();render();focusWorkspace();
}
window.addEventListener('pagehide',()=>{if(dirtySave)save()});
window.addEventListener('storage',event=>{
 if(event.key!==null&&!isDraftKey(event.key))return;
 if(activeDraftKey&&event.key===activeDraftKey&&event.newValue!==lastSavedSnapshot){
  $('#saved').textContent='另一窗口已更新';
 }
 refreshProducts();
});

const numberWords={'一':1,'二':2,'两':2,'三':3,'四':4,'五':5,'六':6,'七':7,'八':8,'九':9};
function promptCount(prompt,unit,fallback,max){
 const match=[...String(prompt).matchAll(new RegExp('([1-9一二两三四五六七八九])\\s*(?:个|条|组)?\\s*(?:'+unit+')','gi'))].at(-1);
 return match?Math.min(max,numberWords[match[1]]||Number(match[1])):fallback;
}
const valueLexicon={'黑色':['Black','Schwarz'],'白色':['White','Weiß'],'蓝色':['Blue','Blau'],'绿色':['Green','Grün'],'橄榄绿':['Olive green','Olivgrün'],'红色':['Red','Rot'],'灰色':['Gray','Grau'],'棕色':['Brown','Braun'],'帆布':['Canvas','Canvas'],'橡胶':['Rubber','Gummi'],'皮革':['Leather','Leder'],'棉':['Cotton','Baumwolle'],'不锈钢':['Stainless steel','Edelstahl'],'尼龙':['Nylon','Nylon'],'拉链':['Zipper','Reißverschluss'],'可调节':['Adjustable','Verstellbar'],'网布':['Mesh','Mesh'],'陶瓷':['Ceramic','Keramik']};
const labelsDE={'Color':'Farbe','Style':'Stil','Model Name':'Modellname','Closure Type':'Verschlussart','Item Type Name':'Artikeltyp','Backpack Design':'Rucksacktyp','Color Map':'Farbgruppe','Outer Material':'Außenmaterial','Strap Type':'Gurtart','Size':'Größe','Sole Material':'Sohlenmaterial','Number of Compartments':'Anzahl der Fächer','Water Resistance Level':'Wasserbeständigkeit'};
const valuesDE={...Object.fromEntries(Object.values(valueLexicon)),...attrsDE,'Daypack Backpack':'Tagesrucksack'};
function localizedValue(value){const v=String(value||'').trim();return localeBase()==='de'?(valueLexicon[v]?.[1]||valuesDE[v]||v):(valueLexicon[v]?.[0]||v)}
const nonSellingField=/^(?:Bullet Point|Product Description|Brand(?: Name)?|Item Name|Product Type|List Price|Country of Origin|Import Designation|Dangerous Goods Regulations|Supplier Declared.*|External Product.*|Item Type Keyword|.*Regulatory.*|.*GTIN.*|.*Compliance.*)$/i;
function buyerFacts(){
 if(isTikTok())return ttAttributeFacts();
 const fields=(record()?.fields||[]).filter(k=>!nonSellingField.test(k)&&fieldValue(k)).map(k=>({key:k,label:localeBase()==='de'?(labelsDE[k]||k):k,value:localizedValue(fieldValue(k))}));
 const given=words(),common=[['color',given.color],['size',given.size],['material',given.material],['weight',given.weight],['style',given.style],['pack',given.pack]];
 for(const [k,label] of common){const value=localizedValue(fval(k));if(value&&!fields.some(p=>p.value.toLowerCase()===value.toLowerCase()))fields.push({key:k,label,value})}
 return fields;
}
function prioritizeFacts(entries,prompt){
 const clauses=[...String(prompt).matchAll(/(?:优先|首先|先写|先讲|第一条|第二条)\s*([^，。；\n]{1,55})/gi)].map(m=>m[1].toLowerCase());
 const order=[];
 for(const clause of clauses){const e=entries.find(p=>[p.label,fieldCN(p.key),p.value].some(k=>k&&clause.includes(k.toLowerCase())));if(e&&!order.includes(e))order.push(e)}
 return [...order,...entries.filter(p=>!order.includes(p))];
}
function generalCopy(prompt){
 const facts=prioritizeFacts(buyerFacts(),prompt),title=[S.f.brand,noun()].filter(Boolean).join(' '),n=promptCount(prompt,'卖点|要点|bullet',5,8);
 const own=fieldValue('Bullet Point').split(/\n+/).map(t=>t.trim()).filter(Boolean);
 const bullets=own.map((v,i)=>({key:'merchant'+i,text:localizedValue(v),gloss:v,locked:false}));
 for(const x of facts){if(bullets.length>=n)break;bullets.push({key:'fact-'+x.key,text:x.label+' · '+x.value,gloss:fieldCN(x.key)+' · '+x.value,locked:false})}
 const direct=localizedValue(fieldValue('Product Description'));
 const body=direct||[title,...facts.slice(0,3).map(x=>x.label+' · '+x.value)].filter(Boolean).join('. ')+'.';
 const keywords=[humanType(S.type),...facts.slice(0,5).map(x=>x.value)].filter(Boolean).join(' ').toLowerCase();
 return {title,highlight:facts.slice(0,3).map(x=>x.value).join(' · '),bullets:bullets.slice(0,n),description:body,search:keywords,glossTitle:S.f.name||'',source:'sample'};
}
function generalModules(prompt){
 const own=allOwnImages(),facts=prioritizeFacts(buyerFacts(),prompt),c=D().copy;
 const modules=[{role:'banner',title:noun(),body:localizedValue(fieldValue('Product Description'))||c?.highlight||'',image:own[0]||''}];
 const limit=promptCount(prompt,'模块',4,6)-1;
 for(let i=0;i<Math.min(facts.length,limit);i++){const f=facts[i];modules.push({role:'detail',title:f.value,body:f.label,image:own[i+1]||''})}
 return modules.map(m=>({...m,locked:false,prompt:'结合已填资料和配图，保留可核实的内容，用目标语言写简明标题和说明。'}));
}
function generalStory(prompt){
 const photos=[...new Set([...D().gallery,...S.photos])].filter(id=>src(id));
 const facts=prioritizeFacts(buyerFacts(),prompt),name=S.f.name||typeName(S.type);
 const duration=3;
 const intro={name:'商品全貌',seconds:2,kind:'photo',photo:photos[0]||'',action:'完整展示'+name+'的轮廓和主要外观。',caption:'',frame:'',prompt:''};
 const shots=[intro];
 const count=promptCount(prompt,'镜|镜头',Math.min(5,Math.max(3,photos.length)),8);
 for(let i=1;i<count;i++){
  const fact=facts[i-1],photo=photos[i]||'';
  const title=fact?fieldCN(fact.key):i===count-1?'使用场景':'细节特写';
  const instruction=fact?'依据商品资料和实物，拍清「'+title+'」对应的细节。':'从现有商品照片选择能说明用途或外观的角度。';
  shots.push({name:title,seconds:duration,kind:photo?'photo':'ai',photo,action:instruction,caption:'',frame:'',prompt:photo?'':'以商家的商品照为参考，固定商品和场景。'+instruction});
 }
 return shots;
}

// The same buyer-facing composition is mounted in the editor and on the detail page.
function renderAplusExperience(modules) {
  if (!Array.isArray(modules)) return '';
  const entries = modules.flatMap((module, index) => {
    if (!module) return [];
    const title = String(module.title || '').trim();
    const body = String(module.body || '').trim();
    const key = String(module.image || '');
    // Reference images in the source bundle belong exclusively to competitor research.
    const image = key && !/^c\d+(?:main|other|ap|v\d+)$/.test(key) && src(key) ? key : '';
    return title || body || image ? [{title, body, image, role: module.role, index}] : [];
  });
  if (!entries.length) return '';

  const brand = String(fval('brand') || '').trim();
  const hasBanner = entries.some(entry => entry.role === 'banner');
  let brandShown = false;

  function photo(entry) {
    if (!entry.image) return '';
    const crop = /^(?:p(?:0[6-9]|1[0-8])|frame(?:04|08)b)$/.test(entry.image) ? ' apbook-image--detail' : '';
    return '<div class="apbook-plate">' +
      pic(entry.image, 'apbook-image' + crop, entry.title || words().photo) + '</div>';
  }

  function copy(entry, brandLine = '') {
    if (!brandLine && !entry.title && !entry.body) return '';
    return '<div class="apbook-copy">' +
      (brandLine ? '<p class="apbook-brand">' + h(brandLine) + '</p>' : '') +
      (entry.title ? '<h3 class="apbook-title">' + h(entry.title) + '</h3>' : '') +
      (entry.body ? '<p class="apbook-body">' + h(entry.body) + '</p>' : '') + '</div>';
  }

  function banner(entry) {
    const brandLine = brandShown ? '' : brand;
    brandShown = true;
    const caption = copy(entry, brandLine);
    const scene = entry.image === 'scene' ? ' apbook-banner--scene' : '';
    const layout = !entry.image ? ' apbook-banner--type' : !caption ? ' apbook-banner--image' : '';
    return '<section class="apbook-banner' + scene + layout + '" data-ap-module="' + entry.index + '">' +
      photo(entry) + caption + '</section>';
  }

  function detail(entry, wide) {
    const caption = copy(entry);
    const layout = !entry.image ? ' apbook-feature--type' : !caption ? ' apbook-feature--image' : '';
    return '<section class="apbook-feature' + (wide ? ' apbook-feature--spread' : '') + layout +
      '" data-ap-module="' + entry.index + '">' + photo(entry) + caption + '</section>';
  }

  function details(group) {
    if (!group.length) return '';
    // A long run starts with a full-width feature when that leaves complete pairs.
    const lead = group.length % 2 ? detail(group[0], true) : '';
    const paired = group.slice(group.length % 2).map(entry => detail(entry, false)).join('');
    return '<div class="apbook-features">' + lead +
      (paired ? '<div class="apbook-pair">' + paired + '</div>' : '') + '</div>';
  }

  const blocks = [];
  let group = [];
  for (const [index, entry] of entries.entries()) {
    if (entry.role === 'banner' || (!hasBanner && index === 0 && !entry.role)) {
      blocks.push(details(group), banner(entry));
      group = [];
    } else {
      group.push(entry);
    }
  }
  blocks.push(details(group));
  return '<div class="apbook" lang="' + h(S.lang) + '">' + blocks.join('') + '</div>';
}

const ttSharedFields={
 'productname':'name','itemname':'name','brand':'brand','brandname':'brand','sellersku':'sku','merchantsku':'sku',
 'color':'color','colour':'color','material':'material','outermaterial':'material','style':'style',
 'productweight':'weight','itemweight':'weight'
};
function ttSchema(){return S.tkTemplates?.[ttLeafId()]||null}
function ttDefList(){
 const tpl=ttSchema(),leaf=ttLeafRecord();
 const list=tpl?.fields?.length?tpl.fields:leaf?.verifiedFields?.length?leaf.verifiedFields:leaf?.demoFields?.length?leaf.demoFields:leaf?.observedFields||[];
 return list.map((f,i)=>({...f,id:f.id||f.key||'field-'+i,label:f.label||f.name||f.key,zh:f.zh||'',status:f.status||'unknown'}));
}
const ttFieldMark={required:'必填',conditional:'按条件',optional:'选填',unknown:'未标明'};
function ttMap(label){
 const raw=String(label||'').toLowerCase().replace(/[^a-z0-9]/g,'');
 return ttSharedFields[raw];
}
function ttValue(f){
 const attrs=ttValues().attrs;
 const key=ttMap(f.label);
 const value=Object.hasOwn(attrs,f.id)?attrs[f.id]:key?S.f[key]||'':'';
 if(ttSchema()&&f.options?.length&&!f.options.includes(value))return '';
 return value;
}
function ttWriteValue(f,value){
 const key=ttMap(f.label);
 if(key){delete ttValues().attrs[f.id];updateFact(key,value)}
 else{ttValues().attrs[f.id]=value;stale()}
}
function ttPrefillAttribute(label,value){
 const f=ttDefList().find(x=>x.label===label);
 if(!f||ttValue(f)||(f.options?.length&&!f.options.includes(value)))return false;
 ttWriteValue(f,value);return true;
}
function ttFactInventory(){
 const common=Object.fromEntries(['name','brand','sku','style','color','material','size','weight','pack','manufacturer'].map(k=>[k,baseSpec[k][1]]));
 return {common,attributes:ttDefList().map(f=>f.label)};
}
function ttCategoryOptions(){
 const entries=new Map(Object.entries(B.tkRules.categories));
 for(const [code,t] of Object.entries(S.tkTemplates||{}))if(!entries.has(code))entries.set(code,t);
 return Array.from(entries,([id,value])=>[id,value]);
}
function ttSelectLeaf(){
 const id=ttLeafId(),leaf=ttLeafRecord(),tpl=ttSchema();
 const display=(leaf?.path||[]).map(p=>p.name||p).join(' › ');
 const opts=ttCategoryOptions().map(([code,rec])=>option(code,(rec.zh||rec.name)+' · '+(rec.zh&&rec.name?rec.name:code),id)).join('');
 let action='<div class="tt-template-action"><label class="file-action">导入类目 Excel<input id="ttWorkbook" class="visually-hidden" type="file" accept=".xlsx"></label>'+link(tkUS,'获取官方模板')+'</div>';
 if(tpl)action+='<p class="field-note">当前模板　'+h(tpl.file)+' · '+h(tpl.sheet)+' · '+tpl.fields.length+' 列</p>';
 const placeholder='<option value="" disabled'+(id?'':' selected')+'>选择商品所属类目</option>';
 return formSection('TikTok Shop 类目',field('美国站商品类目','<select id="ttLeaf">'+placeholder+opts+'</select>')+(display?'<p class="field-note" lang="en">'+h(display)+'</p>':'')+'<details class="source-details tt-template-fold"><summary>类目来源与官方模板</summary>'+action+(leaf?.url?'<div class="tt-origin">'+link(leaf.url,'查看平台类目')+'</div>':'')+'</details>');
}
function ttFieldControl(f,compact=false){
 const val=ttValue(f),attrs='data-tt-attr="'+h(f.id)+'"';
 let control;
 if(f.options?.length){
  const values=!ttSchema()&&val&&!f.options.includes(val)?[val,...f.options]:f.options;
  control='<select '+attrs+'>'+option('',listingEnglish()?'Select':'请选择',val)+values.map(v=>option(v,v,val)).join('')+'</select>';
 }else if(/description|描述/i.test(f.label))control=area(attrs,val,2);
 else control=input(attrs,val);
 if(compact)return field(f.zh||f.label,control);
 const mark=f.status==='unknown'?'':'<small class="tt-field-status">'+h(ttFieldMark[f.status]||'')+'</small>';
 const note=f.status==='conditional'&&f.condition?f.condition:f.unresolvedList?'下拉选项含有联动公式，请按原表填写。':'';
 return '<label class="field record-field"><span>'+h(f.zh||f.label)+mark+(f.zh&&f.zh!==f.label?'<small lang="en">'+h(f.label)+'</small>':'')+'</span>'+control+(note?'<small class="field-note">'+h(note)+'</small>':'')+'</label>';
}
function ttFieldsPanel(){
 const leaf=ttLeafRecord();if(!leaf)return '';
 const f=ttDefList(),tpl=ttSchema(),official=!!tpl||!!leaf.verifiedFields?.length;
 if(!f.length)return formSection('品类属性','<p class="field-note">当前类目的属性清单待导入。选择卖家后台下载的 Excel 即可逐列填写。</p>');
 const n=official?Math.min(f.length,6):Math.min(f.length,4);
 const rows='<div class="inputgrid category-fields">'+f.slice(0,n).map(f=>ttFieldControl(f)).join('')+'</div>';
 const extra=f.length>n?'<details class="form-fold"><summary>展开其余 '+(f.length-n)+' 项</summary><div class="inputgrid category-fields">'+f.slice(n).map(f=>ttFieldControl(f)).join('')+'</div></details>':'';
 const note=official?'保留原表列名和顺序。必填标记及可识别的下拉选项取自本次模板。':'演示字段及必填标记用于体验填写流程。正式清单可在类目下导入卖家模板。';
 return formSection(official?'模板字段':'演示品类字段','<p class="field-note">'+note+'</p>'+rows+extra,'<span class="plain-meta">'+f.length+' 项</span>');
}
function ttCommonRules(){
 const fields=B.tkRules.commonFields||[];
 if(!fields.length)return '';
 return '<details class="form-fold"><summary>美国站通用上架字段与来源</summary><div class="tt-rule-list">'+fields.map(f=>'<div><strong>'+h(f.zh||f.label)+'</strong><span>'+h(ttFieldMark[f.status]||'')+'</span><small>'+h(f.condition||'')+' '+link(f.source||'','官方说明')+'</small></div>').join('')+'</div></details>';
}
function ttOfferPanel(variantsOnly=false){
 const bucket=ttValues(),pkg=bucket.package;
 const pkgKeys=[['weight','包裹重量','如 600 g'],['length','包裹长','含单位'],['width','包裹宽','含单位'],['height','包裹高','含单位']];
 const shipping=pkgKeys.map(([key,label,ph])=>field(label,input('data-tt-package="'+key+'"',pkg[key]||'',ph))).join('');
 const variants=bucket.variations.map((v,i)=>'<div class="tt-variation-row">'+[['name','款式名称'],['sku','卖家 SKU'],['price','价格 · USD'],['stock','库存']].map(([key,label])=>field(label,input('data-tt-var="'+key+'" data-i="'+i+'" '+(key==='price'?'min="0" step=".01"':key==='stock'?'min="0" step="1"':''),v[key]||'','',key==='price'||key==='stock'?'number':'text'))).join('')+button('ttDropVariant','移除','plain',attr('i',i))+'</div>').join('');
 const title=variantsOnly?'款式':'售价、库存与款式';
 const fields=variantsOnly?'':'<div class="inputgrid">'+['price','stock'].map(commonControl).join('')+'</div>';
 return '<details class="form-fold"><summary>'+title+'</summary>'+fields+'<div class="tt-variant-rows">'+variants+'</div>'+button('ttAddVariant','添加可选款式','minor')+'</details><details class="form-fold"><summary>包装与物流</summary><div class="inputgrid">'+shipping+'</div></details>';
}
function ttFactsPage(){
 const basics='<div class="inputgrid">'+['name','brand','sku','brief'].map(commonControl).join('')+'</div><div class="form-tools">'+button('extractFacts',mode==='live'?'用 GPT 识图并预填':'从商品描述预填','quiet',readyCategory()?'':'disabled')+'<span class="field-note">商品资料和原始照片供两个平台共用。</span></div><details class="form-fold"><summary>实物规格与包装清单</summary><div class="inputgrid">'+['color','material','style','size','weight','pack'].map(commonControl).join('')+'</div></details>'+ttOfferPanel()+ttCommonRules();
 const locale=field('商品页和字幕语言','<select data-setting="lang">'+Object.entries(LANGS).map(([key,name])=>option(key,name,S.lang)).join('')+'</select>');
 return '<div class="intake-layout tt-intake"><div class="intake-main">'+ttSelectLeaf()+ttFieldsPanel()+formSection('基本资料',basics)+formSection('买家语言',locale)+'</div><aside class="intake-aside">'+exampleCard()+sourceCard()+'</aside></div>';
}
function ttSeedExample(){
 for(const f of ttDefList()){
  const key=f.label.toLowerCase().replace(/[^a-z]/g,'');
  if(ttValue(f))continue;
  const own={closuretype:'Zip',straptype:'Adjustable',use:'Everyday',design:'Plain',patterntype:'Solid',pattern:'Solid',department:'Unisex',carrytype:'Backpack'};
  const value=own[key];
  if(value&&(!f.options?.length||f.options.includes(value)))ttValues().attrs[f.id]=value;
 }
}
function ttAttributeFacts(){
 const facts=[],seen=new Set();
 const privateField=/price|quantity|stock|sku|warehouse|parcel|package (?:length|width|weight|height)|weight unit|dimension unit|search term|product name|category|certificate|image|description|dangerous goods|compliance|country of origin|barcode|variation|brand|gtin|^id$|^(?:url|video)/i;
 for(const f of ttDefList()){
  const value=ttValue(f);
  if(value&&!privateField.test(f.label)){
   const label=localeBase()==='de'?labelsDE[f.label]||f.label:f.label;
   facts.push({key:f.id,label,value:localizedValue(value)});seen.add(ttMap(f.label)||f.id);
  }
 }
 const w=words();
 for(const [key,label] of [['color',w.color],['material',w.material],['size',w.size],['weight',w.weight],['style',w.style],['pack',w.pack]]){
  const value=fval(key);if(value&&!seen.has(key))facts.push({key,label,value:localizedValue(value)});
 }
 return facts;
}

let ttImport=null;
const xmlElements=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag));
function xmlDoc(text){
 const doc=new DOMParser().parseFromString(text,'application/xml');
 if(xmlElements(doc,'parsererror').length)throw Error('工作簿的 XML 无法读取。');
 return doc;
}
function excelColumn(addr){
 const m=/^\$?([a-z]+)/i.exec(addr||'');if(!m)return -1;
 return [...m[1].toUpperCase()].reduce((n,c)=>n*26+c.charCodeAt(0)-64,0)-1;
}
async function xlsxEntries(file){
 if(file.size>35_000_000)throw Error('请选择 35 MB 以内的类目模板。');
 const buf=await file.arrayBuffer(),view=new DataView(buf),bytes=new Uint8Array(buf),decode=new TextDecoder();
 let end=buf.byteLength-22;
 while(end>=Math.max(0,buf.byteLength-65557)&&view.getUint32(end,true)!==0x06054b50)end--;
 if(end<0||end<buf.byteLength-65557)throw Error('无法识别 XLSX 文件，请使用卖家后台下载的 .xlsx 模板。');
 const count=view.getUint16(end+10,true),entries=new Map();let idx=view.getUint32(end+16,true);
 if(count>4096)throw Error('模板内容过多，请使用单个类目模板。');
 for(let i=0;i<count;i++){
  if(idx+46>buf.byteLength||view.getUint32(idx,true)!==0x02014b50)throw Error('工作簿目录不完整。');
  const n=view.getUint16(idx+28,true),e=view.getUint16(idx+30,true),c=view.getUint16(idx+32,true);
  const path=decode.decode(bytes.subarray(idx+46,idx+46+n));
  entries.set(path,{method:view.getUint16(idx+10,true),size:view.getUint32(idx+24,true),compressed:view.getUint32(idx+20,true),offset:view.getUint32(idx+42,true)});
  idx+=46+n+e+c;
 }
 return async path=>{
  const x=entries.get(path);if(!x)return '';
  const p=x.offset;
  if(x.size>32_000_000||view.getUint32(p,true)!==0x04034b50)throw Error('模板工作表过大或已损坏。');
  const start=p+30+view.getUint16(p+26,true)+view.getUint16(p+28,true);
  const raw=bytes.subarray(start,start+x.compressed);
  if(x.method===0)return decode.decode(raw);
  if(x.method!==8||typeof DecompressionStream==='undefined')throw Error('请用新版 Chrome、Edge 或 Safari 打开 HTML 后导入模板。');
  const stream=new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  const result=await new Response(stream).arrayBuffer();
  if(result.byteLength!==x.size)throw Error('Excel 工作表大小与目录不符。');
  return decode.decode(result);
 };
}
function redBorders(styleDoc){
 if(!styleDoc)return new Set();
 const borders=Array.from(xmlElements(styleDoc,'borders')[0]?.children||[]).map(border=>Array.from(border.children).some(side=>{
  const color=xmlElements(side,'color')[0];
  if(!color||!side.getAttribute('style'))return false;
  const hex=(color.getAttribute('rgb')||'').slice(-6);
  return color.getAttribute('indexed')==='10'||color.getAttribute('indexed')==='2'||(/^[\da-f]{6}$/i.test(hex)&&parseInt(hex.slice(0,2),16)>=180&&parseInt(hex.slice(2,4),16)<100&&parseInt(hex.slice(4),16)<100);
 }));
 const styles=new Set();
 Array.from(xmlElements(styleDoc,'cellXfs')[0]?.children||[]).forEach((xf,i)=>{if(borders[Number(xf.getAttribute('borderId'))])styles.add(i)});
 return styles;
}
async function parseTTBook(file){
 const read=await xlsxEntries(file),wb=xmlDoc(await read('xl/workbook.xml')),rels=xmlDoc(await read('xl/_rels/workbook.xml.rels'));
 const relmap=new Map(xmlElements(rels,'Relationship').map(r=>[r.getAttribute('Id'),r.getAttribute('Target')]));
 const sheets=xmlElements(wb,'sheet').map(s=>{
  const rel=s.getAttribute('r:id')||Array.from(s.attributes).find(a=>a.localName==='id')?.value,target=relmap.get(rel)||'';
  return {name:s.getAttribute('name'),path:new URL(target,'https://xlsx.invalid/xl/workbook.xml').pathname.slice(1),hidden:['hidden','veryHidden'].includes(s.getAttribute('state'))};
 });
 const meta=await Promise.all([read('xl/sharedStrings.xml'),read('xl/styles.xml')]);
 const strings=meta[0]?xmlElements(xmlDoc(meta[0]),'si').map(si=>xmlElements(si,'t').map(t=>t.textContent).join('')):[];
 const names=new Map(xmlElements(wb,'definedName').map(n=>[n.getAttribute('name'),n.textContent]));
 const cache=new Map();
 async function sheet(index){
  if(cache.has(index))return cache.get(index);
  const doc=xmlDoc(await read(sheets[index].path)), rows=[],byAddress=new Map();
  for(const row of xmlElements(doc,'row')){
   const cells=[];
   for(const c of Array.from(row.children).filter(c=>c.localName==='c')){
    const addr=c.getAttribute('r')||'',kind=c.getAttribute('t'),v=xmlElements(c,'v')[0]?.textContent||'';
    const value=String(kind==='s'?strings[Number(v)]||'':kind==='inlineStr'?xmlElements(c,'t').map(t=>t.textContent).join(''):v).trim();
    const data={col:excelColumn(addr),value,style:Number(c.getAttribute('s')||0)};
    cells.push(data);if(value)byAddress.set(addr.toUpperCase(),value);
   }
   if(cells.length)rows.push({n:Number(row.getAttribute('r')),cells});
  }
  const validations=xmlElements(doc,'dataValidation').filter(v=>v.getAttribute('type')==='list').map(v=>({ranges:(v.getAttribute('sqref')||'').trim().split(/\s+/),formula:xmlElements(v,'formula1')[0]?.textContent||''}));
  const obj={rows,byAddress,validations};cache.set(index,obj);return obj;
 }
 const visible=sheets.filter(s=>!s.hidden);
 if(!visible.length)throw Error('模板没有可选择的工作表。');
 const use=visible.find(s=>/template|product listing|批量上架|商品模板|产品模板/i.test(s.name))||visible.find(s=>!/guid|instruct|readme|example|说明|示例/i.test(s.name))||visible[0];
 return {file:file.name,sheets,red:redBorders(meta[1]?xmlDoc(meta[1]):null),names,sheet,index:sheets.indexOf(use)};
}
function ttHeaderRows(data){return data.rows.filter(r=>r.cells.filter(c=>c.value).length>=2).slice(0,65)}
function guessTTRow(rows){
 let best=rows[0],score=-1;
 for(const r of rows){
  const labels=r.cells.map(c=>c.value);
  const matches=labels.filter(v=>/^(?:product (?:name|title|description|category)|primary image|brand|seller sku|category|retail price|quantity|product image|商品名称|产品名称|商品标题|品牌|类目|销售价格|库存|商品描述)(?:$|[\s*（(])/i.test(v)).length;
  const curr=matches*20+Math.min(14,labels.filter(v=>v&&v.length<55).length)-Math.min(12,labels.filter(v=>v.length>75).length*2);
  if(curr>score){score=curr;best=r}
 }
 return best?.n;
}
function requirementMark(cell,neighbors,red){
 const text=[cell.value,...neighbors.map(c=>c.value)];
 if(text.some(v=>/^(?:conditionally (?:mandatory|required)|required (?:if|for|when)|mandatory (?:if|for|when)|条件必填|按条件必填)\b/i.test(v)||/条件必填/.test(v)))return 'conditional';
 if(text.some(v=>/^(?:optional|选填|非必填)(?:$|\s*[:：(\-])/i.test(v)))return 'optional';
 if(/^\*|\*$|[（(](?:required|mandatory|必填)[)）]/i.test(cell.value)||text.some(v=>/^(?:mandatory|required|必填)(?:$|\s*[:：(\-])/i.test(v))||[cell,...neighbors].some(c=>red.has(c.style)))return 'required';
 return 'unknown';
}
function validationFor(data,col,header){
 return data.validations.find(v=>v.ranges.some(r=>{
  const [start,end=start]=r.split(':');const first=Number(start.match(/\d+/)?.[0]||1),last=Number(end.match(/\d+/)?.[0]||1048576);
  return col>=excelColumn(start)&&col<=excelColumn(end)&&last>header&&first<=header+15;
 }));
}
async function validationOptions(book,data,formula){
 let f=formula.replace(/^=/,'').trim();
 if(!f)return [];
 if(/^"[^"]*"$/.test(f))return f.slice(1,-1).split(',').map(x=>x.trim()).filter(Boolean);
 if(book.names.has(f))f=book.names.get(f).replace(/^=/,'').trim();
 const m=/^(?:(?:'((?:[^']|'')+)'|([^!]+))!)?\$?([A-Z]+)\$?(\d+):\$?([A-Z]+)\$?(\d+)$/i.exec(f);
 if(!m||m[3]!==m[5]||Number(m[6])-Number(m[4])>600)return [];
 const sheet=m[1]?.replace(/''/g,"'")||m[2];let target=data;
 if(sheet){const i=book.sheets.findIndex(x=>x.name===sheet);if(i<0)return [];target=await book.sheet(i)}
 const values=[];
 for(let n=Number(m[4]);n<=Number(m[6]);n++){const v=target.byAddress.get(m[3].toUpperCase()+n);if(v&&!values.includes(v))values.push(v)}
 return values;
}
async function ttImportFields(book){
 const data=await book.sheet(book.index),rows=ttHeaderRows(data);
 if(!rows.length)throw Error('该工作表没有可识别的字段行。请选择上架模板工作表。');
 if(!rows.some(r=>r.n===book.row))book.row=guessTTRow(rows);
 const head=rows.find(r=>r.n===book.row),occurrences=new Map(),fields=[];
 for(const cell of head.cells.filter(c=>c.value)){
  const count=(occurrences.get(cell.value)||0)+1;occurrences.set(cell.value,count);
  const nearby=data.rows.filter(r=>r.n>head.n&&r.n<=head.n+4).map(r=>r.cells.find(c=>c.col===cell.col)).filter(Boolean);
  const validation=validationFor(data,cell.col,head.n);
  const options=validation?await validationOptions(book,data,validation.formula):[];
  fields.push({id:'col:'+cell.value+':'+count,label:cell.value,status:requirementMark(cell,nearby,book.red),options,unresolvedList:!!validation&&!options.length});
 }
 return {rows,fields};
}
async function renderTTImport(){
 const book=ttImport;if(!book)return;
 const data=await book.sheet(book.index);let analysis;
 try{analysis=await ttImportFields(book)}catch{analysis={rows:ttHeaderRows(data),fields:[]}}
 if(book!==ttImport)return;
 book.fields=analysis.fields;
 const sheets=book.sheets.map((sh,i)=>sh.hidden?'':option(String(i),sh.name,String(book.index))).join('');
 const rows=analysis.rows.map(row=>option(String(row.n),'第 '+row.n+' 行 · '+row.cells.filter(c=>c.value).slice(0,3).map(c=>c.value.slice(0,23)).join(' / '),String(book.row))).join('');
 const leaves=ttCategoryOptions().map(([id,c])=>option(id,c.zh||c.name,book.leaf)).join('')+option('new','其他类目',book.leaf);
 const count=book.fields.filter(f=>f.status==='required').length;
 const info=book.fields.length?'<p class="field-note">'+book.fields.length+' 个字段，识别到 '+count+' 个必填标记。下表保留模板原顺序。</p>':'<p class="field-note">请选择包含商品字段的工作表和表头行。</p>';
 const listing=book.fields.map(f=>'<tr><td>'+h(f.label)+'</td><td>'+h(ttFieldMark[f.status])+'</td><td>'+h(f.options.length?'下拉 · '+f.options.length+' 项':f.unresolvedList?'按原表核对选项':'')+'</td></tr>').join('');
 const existing=Object.hasOwn(S.tkTemplates||{},book.leaf);
 modal('导入卖家类目模板','<div class="stack"><p class="small">'+h(book.file)+'</p><div class="inputgrid">'+field('工作表','<select id="ttSheet">'+sheets+'</select>')+field('字段名所在行','<select id="ttHeader">'+rows+'</select>')+field('此模板对应的 TikTok Shop 类目','<select id="ttTargetLeaf">'+leaves+'</select>')+(book.leaf==='new'?field('其他类目的名称或完整路径',input('id="ttNewCategory"',book.name,'请按模板填写')):'')+'</div>'+info+(listing?'<div class="tt-template-cols"><table><thead><tr><th>原表字段</th><th>填写要求</th><th>选项</th></tr></thead><tbody>'+listing+'</tbody></table></div>':'')+'<p class="small">星号、明确的必填文字及红色边框用于识别必填项。复杂联动选项请在卖家后台核对。</p>'+button('ttCommitTemplate',existing?'替换该类目模板':'使用这份模板','primary',book.fields.length?'':'disabled')+'</div>');
}
async function openTTImport(file){
 if(!file)return;
 const book=await parseTTBook(file);book.leaf=ttLeafId()||'new';book.name='';ttImport=book;await renderTTImport();
}
function commitTTImport(){
 const b=ttImport;if(!b?.fields?.length)return;
 const name=b.leaf==='new'?String($('#ttNewCategory')?.value||'').trim():ttLeafName(b.leaf);
 if(!name){toast('请填写模板对应的商品类目。');$('#ttNewCategory')?.focus();return}
 const id=b.leaf==='new'?'sheet:'+name:b.leaf;
 const same=S.tkTemplates?.[id]||{};
 S.tkTemplates??={};
 S.tkTemplates[id]={id,name:same.name||ttLeafRecord(id)?.name||name,zh:same.zh||name,file:b.file,sheet:b.sheets[b.index].name,headerRow:b.row,fields:b.fields,date:new Date().toLocaleDateString('sv-SE')};
 ttImport=null;closeModal();ttChangeLeaf(id);stale();save();render();toast('已使用 '+b.fields.length+' 个原表字段');
}

const ttFeatures={
 en:{
  side:['Your bottle, just outside','Reach for your bottle from the open side pocket, with the main zip still closed.','Bottle in the side pocket.','frame08b'],
  inner:['A separate spot for small things','Slip a card or small notebook into the open pocket inside the main compartment.','A card fits in the inner slip pocket.','p09'],
  front:['Find the yellow pull','The knotted cord marks the front zip. Pull it open to reach the small things you keep up front.','Pull the yellow cord to open the front pocket.','p06'],
  carry:['Pick it up by the loop','Lift the bag by its top handle or hang it from a hook when you get home.','Carry it by the top handle.','p11'],
  straps:['Adjust each strap','Use the two buckles on the back to adjust the shoulder straps.','Adjust both shoulder straps at the buckles.','p05']
 },
 de:{
  side:['Die Flasche griffbereit','Greif über die offene Seitentasche zur Flasche, während das Hauptfach geschlossen bleibt.','Die Flasche passt in die Seitentasche.','frame08b'],
  inner:['Ein Fach für Kleinigkeiten','Im offenen Steckfach im Hauptfach findet eine Karte oder ein kleines Notizbuch Platz.','Die Karte kommt ins Innenfach.','p09'],
  front:['Die gelbe Kordel','Die geknotete Kordel markiert den vorderen Reißverschluss. Damit lässt sich die Vordertasche öffnen.','Öffne die Vordertasche an der gelben Kordel.','p06'],
  carry:['Am Griff tragen','Mit der oberen Schlaufe kannst du den Rucksack anheben oder zu Hause aufhängen.','Am oberen Griff lässt sich der Rucksack tragen.','p11'],
  straps:['Gurte einstellen','Über die Schnallen auf der Rückseite lässt sich die Länge der Schultergurte anpassen.','Die Gurte lassen sich an den Schnallen verstellen.','p05']
 }
};
function ttFeatureOrder(prompt){
 const requested=orderedKeys(prompt),selected=new Set(S.features);
 const explicit=/第一(?:条|点)|首(?:先|条)|先讲|先写|优先(?:展示|介绍|写|讲|突出)/.test(prompt);
 const learn={1:'inner',2:'carry',3:'straps',4:'inner',5:'side',6:'front',7:'inner',8:'straps',9:'side',10:'straps'};
 const observed=pickedRefs().map(r=>learn[r.sampleOrder]).filter(Boolean);
 return [...new Set([...(explicit?requested:[]),...observed,'side','inner','front','carry','straps'])].filter(k=>selected.has(k));
}
function ttEntered(label){
 const f=ttDefList().find(f=>f.label.toLowerCase().replace(/[*]/g,'').trim()===label.toLowerCase());
 return f?ttValue(f):'';
}
function ttCopy(prompt){
 const de=localeBase()==='de',name=[fval('brand'),noun()].filter(Boolean).join(' ');
 if(!sameProduct()){
  const facts=prioritizeFacts(ttAttributeFacts(),prompt),count=promptCount(prompt,'卖点|要点|highlights',3,6);
  const points=facts.slice(0,count).map(f=>({key:'fact-'+f.key,text:f.label+' · '+f.value,gloss:f.label,locked:false}));
  const desc=ttEntered('Product Description')||[name,...facts.slice(0,4).map(f=>f.label+' · '+f.value)].join('. ')+'.';
  return {title:name,highlight:[name,...facts.slice(0,1).map(f=>f.value)].join(' · '),description:desc,search:facts.slice(0,5).map(f=>f.value).join(', '),bullets:points,glossTitle:S.f.name};
 }
 const copy=ttFeatures[localeBase()],keys=ttFeatureOrder(prompt),n=promptCount(prompt,'卖点|要点|Product highlights|highlights',3,6);
 const compact=/每条一句|精简|短句|更短/.test(prompt);
 const title=[name,fval('color')].filter(Boolean).join(' – ');
 const bullets=keys.slice(0,n).map(k=>({key:k,text:compact?copy[k][2]:copy[k][1],gloss:glosses[k],locked:false}));
 const colour=fval('color'),material=fval('material');
 const intro=de?[name,colour,material].filter(Boolean).join(' · ')+'.':name+(material?' is made from '+material.toLowerCase():'')+(colour?' in '+colour.toLowerCase():'')+'.';
 const body=[intro,...keys.slice(0,3).map(k=>copy[k][1])].join(' ');
 const post=keys.length?copy[keys[0]][2]+' '+(de?'Ein Blick auf den ':'A closer look at the ')+noun()+'.':title;
 const search=[fval('style'),material,colour,...keys.slice(0,3).map(k=>({side:de?'Flaschenfach':'bottle pocket',inner:de?'Steckfach':'slip pocket',front:de?'Vordertasche':'front zip pocket',carry:de?'Tragegriff':'top handle',straps:de?'Schultergurte':'adjustable straps'})[k])].filter(Boolean).join(', ');
 return {title,highlight:post,description:body,search,bullets,glossTitle:'品牌、商品名称和颜色',source:'sample'};
}
function ttGallery(){
 const d=D(),prompt=d.prompts.gallery;
 if(!sameProduct()){
  const ids=S.photos.filter(x=>src(x)).slice(0,6);
  return {ids,reasons:Object.fromEntries(ids.map((id,i)=>[id,i?'补充商品细节或用途。':'先交代商品整体外观。']))};
 }
 const ids=['main','p07','p09','p06','p05','p03'];
 const cues=[['侧袋','p07'],['内袋','p09'],['主仓','p09'],['前袋','p06'],['拉链','p06'],['肩带','p05'],['背面','p05']];
 const match=prompt.match(/(?:第二张|首张副图|第一张副图|副图优先)[^，。；\n]{0,18}/g)?.at(-1);
 if(match){const target=cues.find(([s])=>match.includes(s))?.[1];if(target)move(ids,ids.indexOf(target),1)}
 return {ids,reasons:Object.fromEntries(ids.map((id,i)=>[id,i?galleryNotes[id]:'白底正面封面，演示样图。']))};
}
function ttModules(prompt){
 const max=promptCount(prompt,'模块|段落|段|图文',3,6);
 if(!sameProduct()){
  const facts=prioritizeFacts(ttAttributeFacts(),prompt),own=allOwnImages();
  const base=[{title:noun(),body:D().copy?.description||'',image:own[0]||''},...facts.slice(0,max-1).map((f,i)=>({title:f.value,body:f.label,image:own[i+1]||''}))];
  return base.map(m=>({...m,role:'detail',locked:false,prompt:'按实际商品细节写一句手机上容易阅读的说明。'}));
 }
 const copy=ttFeatures[localeBase()];
 const keys=/优先|先讲|首先|第一(?:段|条)/.test(prompt)?ttFeatureOrder(prompt):['side','inner','front','carry','straps'].filter(k=>S.features.includes(k));
 if(!keys.length)return [{role:'detail',title:noun(),body:fval('color'),image:'p02',locked:false,prompt:'介绍商品整体外观。'}];
 return keys.slice(0,max).map(k=>({role:'detail',title:copy[k][0],body:copy[k][1],image:copy[k][3],key:k,locked:false,prompt:'根据这张图说明'+featureNames[k]+'怎样使用，用短标题和一句话。'}));
}
function ttStory(prompt=''){
 if(!sameProduct()){
  const plan=generalStory(prompt);
  for(const shot of plan)shot.action='以竖屏构图拍摄。'+shot.action;
  return plan;
 }
 let plan=B.ttFilm.shots.map(s=>({name:s.name,seconds:s.seconds,kind:s.kind,action:s.action,caption:s.caption?.[localeBase()]||'',prompt:s.kind==='ai'?s.framing||s.action:'',firstId:s.firstId,lastId:s.lastId,photo:s.firstId,frame:'',clipId:s.id}));
 if(/(?:只用|仅用|只保留|全部用)(?:商品|实拍|静态)?(?:原图|照片)/.test(prompt))plan=plan.filter(s=>s.kind==='photo');
 const open=[...prompt.matchAll(/(?:先展示|先拍|第一镜(?:头)?|开头(?:展示|拍)?|开场(?:展示|拍)?)\s*([^，。；、\n]{1,30})/g)].at(-1)?.[1];
 if(open){const term=['水瓶','拉链','内袋','卡片','肩带','提手','全貌','正面'].find(s=>open.includes(s));if(term){const i=plan.findIndex(s=>(s.name+s.action).includes(term));if(i>0)move(plan,i,0)}}
 const count=prompt.match(/(?:共|只要|保留|生成|分成|精简到)\s*([1-9一二两三四五六七八九])\s*个?镜/);
 return count?plan.slice(0,numberWords[count[1]]||Number(count[1])):plan;
}
function ttStorySources(){
 const refs=pickedRefs().filter(r=>r.pictureEvidence?.length);
 const items=refs.map(r=>{const p=r.pictureEvidence.find(x=>x.section==='desc')||r.pictureEvidence[0];return '<figure>'+photoBtn(p.id,'',p.caption)+'<figcaption>'+h(r.brand||r.store)+' · '+h(p.caption)+'</figcaption></figure>'}).join('');
 return '<section class="panel"><div class="panelhead"><h2>分镜参考</h2></div>'+(items?'<div class="tt-shot-sources">'+items+'</div><p class="small">这些是所选商品的相册或详情图，供参考构图。样本中的卖家商品页视频尚未核实。</p>':'<p class="small">当前没有可参考的卖家商品页视频或图片。可返回勾选有图的款式，或直接用自己的素材继续。</p>')+'</section>';
}

let ttPreviewTab='product';
function ttRenderDetails(modules){
 const items=(modules||[]).filter(m=>m&&(m.title||m.body||m.image));
 if(!items.length)return '';
 return '<div class="tt-details-story" lang="'+h(S.lang)+'">'+items.map(m=>{
  const image=m.image&&!String(m.image).startsWith('ttref-')?pic(m.image,'tt-story-photo',m.title):'';
  return '<section class="tt-description-row">'+(image?'<div class="tt-story-image">'+image+'</div>':'')+'<div class="tt-story-text">'+(m.title?'<h3>'+h(m.title)+'</h3>':'')+(m.body?'<p>'+h(m.body)+'</p>':'')+'</div></section>';
 }).join('')+'</div>';
}
function ttVttStamp(time){
 const ms=Math.round(time*1000);
 return String(Math.floor(ms/3600000)).padStart(2,'0')+':'+String(Math.floor(ms/60000)%60).padStart(2,'0')+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+'.'+String(ms%1000).padStart(3,'0');
}
function ttCaptionText(){
 const lang=localeBase(),base=B.ttFilm.vtt[lang],plan=D().story;
 if(!plan?.some(s=>s.clipId&&String(s.caption||'')!==(B.ttFilm.shots.find(x=>x.id===s.clipId)?.caption?.[lang]||'')))return base;
 const blocks=[];
 for(const shot of B.ttFilm.shots){
  const edit=plan.find(s=>s.clipId===shot.id),caption=edit?edit.caption:shot.caption[lang];
  if(!caption?.trim())continue;
  const cue=B.ttFilm.cues.find(c=>c.shot===shot.id);
  const start=cue?.start??shot.start+.07,end=cue?.end??shot.end-.1;
  const safe=String(caption).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/[\r\n]+/g,' ');
  const settings='line:'+(cue?.line??73)+'% position:'+(cue?.position??43)+'% size:'+(cue?.size??70)+'% align:'+(cue?.align||'center');
  blocks.push(shot.id+'\n'+ttVttStamp(start)+' --> '+ttVttStamp(end)+' '+settings+'\n'+safe);
 }
 return 'WEBVTT\n\n'+blocks.join('\n\n')+'\n';
}
function ttMovieDownload(){
 const a=document.createElement('a');a.href=videoBlob();a.download='Fieldwork-TikTok-Shop-9x16.mp4';a.click();
}
function ttVideoPage(){
 const d=D(),can=sameProduct(),use=can&&(d.videoIntent??d.video??'use')==='use';
 const options='<section class="panel"><h2>商品视频</h2><div class="video-choices">'+(can?'<label class="choice"><input type="radio" name="videoChoice" data-video="use" '+(use?'checked':'')+'>采用已剪辑的竖屏视频</label>':'')+'<label class="choice"><input type="radio" name="videoChoice" data-video="skip" '+(!use?'checked':'')+'>只展示商品相册</label></div><p class="field-note">'+(can?'使用本商品已有镜头与配乐，按竖屏重新剪辑。':'该商品的分镜已可编辑。演示成片属于 Fieldwork 双肩包。')+'</p></section>';
 if(!can||!use||d.video!=='use')return '<div class="stack">'+options+'</div>';
 const film=B.ttFilm,c=D().copy||{};
 const meta='<div class="tt-film-info"><h2>竖屏成片</h2><p class="tt-film-meta">'+film.duration+' 秒　·　9:16　·　'+film.width+' × '+film.height+'</p>'+(c.highlight?'<h3>短视频发布配文</h3><p lang="'+h(S.lang)+'">'+h(c.highlight)+'</p>':'')+'<h3>声音与字幕</h3><p>仅配乐 · '+h(film.music.title)+' / '+h(film.music.artist)+'<br>'+h(LANGS[S.lang])+'字幕</p>'+(d.storyEdited?'<p class="field-note">分镜已有修改。字幕按原片时间更新，画面播放已剪好的版本。</p>':'')+'<div class="row">'+button('ttDownload','下载竖屏 MP4','quiet')+button('ttCaptions','下载配套字幕','minor')+'</div><p class="field-note">MP4 保留干净画面，可搭配 WebVTT 字幕使用。 '+link(film.music.sourceUrl,'配乐来源')+'</p></div>';
 return '<div class="stack">'+options+'<section class="tt-film-grid">'+player()+meta+'</section></div>';
}
function ttBuyerStrings(){
 const de=localeBase()==='de';
 return de?{details:'Produktdetails',description:'Produktbeschreibung',highlights:'Produkthighlights',add:'In den Warenkorb',buy:'Jetzt kaufen',preview:'Vorschau',option:'Variante',shop:'Shop',open:'Produkt ansehen',overview:'Übersicht',video:'Video'}:{details:'Product details',description:'Product description',highlights:'Product highlights',add:'Add to cart',buy:'Buy now',preview:'Preview',option:'Option',shop:'Shop',open:'View product',overview:'Overview',video:'Video'};
}
function ttListingOffer(){
 const d=D(),o=offer(),vars=ttValues().variations.filter(v=>v.name?.trim());
 const idx=Math.max(0,Math.min(Number(d.ttVariant)||0,vars.length-1)),v=vars[idx];
 const price=v?.price!==''&&v?.price!=null?v.price:o.price;
 const stock=v?.stock!==''&&v?.stock!=null?v.stock:o.stock;
 const money=price!==''&&price!=null&&Number.isFinite(Number(price))?new Intl.NumberFormat(S.lang,{style:'currency',currency:'USD'}).format(Number(price)):words().price;
 return {vars,idx,money,stock};
}
function ttBuyerHTML(){
 const d=D(),w=ttBuyerStrings(),c=d.copy||{},o=ttListingOffer(),pics=d.gallery.filter(id=>src(id)),video=d.video==='use'&&sameProduct(),title=c.title||noun();
 const toggle=video?'<div class="tt-preview-choice" aria-label="预览位置">'+button('ttPreviewTab','商品详情页','',attr('id','product')+' aria-pressed="'+(ttPreviewTab!=='feed')+'"')+button('ttPreviewTab','挂商品短视频','',attr('id','feed')+' aria-pressed="'+(ttPreviewTab==='feed')+'"')+'</div>':'';
 if(video&&ttPreviewTab==='feed'){
  return toggle+'<article class="tt-feed-demo" lang="'+h(S.lang)+'"><div class="tt-feed-movie">'+player()+'</div><div class="tt-feed-caption"><strong>'+h(fval('brand')||title)+'</strong><p>'+h(c.highlight||title)+'</p><button type="button" data-act="ttViewProduct" class="tt-product-link">'+(pics[0]?pic(pics[0],'',''):'')+'<span>'+h(title)+'<small>'+h(o.money)+'</small></span><b>'+h(w.open)+'</b></button></div></article>';
 }
 const active=viewMedia==='video'&&video?'video':pics.includes(viewMedia)?viewMedia:(pics[0]||(video?'video':''));
 const index=pics.indexOf(active),visual=active==='video'?player():active?'<button type="button" class="tt-large-photo" data-act="zoom" data-id="'+h(active)+'" aria-label="查看商品大图">'+pic(active,'',title,true)+'</button>':'<div class="nomedia">'+h(words().none)+'</div>';
 const thumbs=pics.map((id,i)=>'<button type="button" data-act="selectMedia" data-id="'+h(id)+'" aria-label="'+h(words().photo)+' '+(i+1)+'" aria-pressed="'+(active===id)+'">'+pic(id,'',words().photo+' '+(i+1))+'</button>').join('')+(video?'<button type="button" class="tt-clip-thumb" data-act="selectMedia" data-id="video" aria-label="'+h(w.video)+'" aria-pressed="'+(active==='video')+'">▷<small>'+h(w.video)+'</small></button>':'');
 const hero='<div class="tt-pdp-gallery"><div class="tt-media-window '+(active==='video'?'with-video':'')+'">'+visual+(index>=0?'<span class="tt-media-count">'+(index+1)+' / '+pics.length+'</span>':'')+'</div><div class="tt-thumbs">'+thumbs+'</div></div>';
 const opts=o.vars.length?'<section class="tt-picks"><strong>'+h(w.option)+'</strong><div>'+o.vars.map((v,i)=>button('ttSelectVariant',v.name,'',attr('i',i)+' aria-pressed="'+(i===o.idx)+'"')).join('')+'</div></section>':fval('color')?'<div class="tt-colour"><strong>'+h(words().color)+'</strong> '+h(fval('color'))+'</div>':'';
 const hls=(c.bullets||[]).filter(item=>item.text?.trim());
 const highlights=hls.length?'<section class="tt-highlights"><h3>'+h(w.highlights)+'</h3><ul>'+hls.map(b=>'<li>'+h(b.text)+'</li>').join('')+'</ul></section>':'';
 const info='<div class="tt-pdp-info"><div class="tt-price" id="ttPrice">'+h(o.money)+'</div><h2 id="ttProductTitle">'+h(title)+'</h2>'+(S.f.brand?'<p class="tt-pdp-brand">'+h(words().brand)+' · '+h(S.f.brand)+'</p>':'')+opts+(o.stock!==''&&o.stock!=null?'<p class="tt-stock">'+h(Number(o.stock)>0?words().stock:words().out)+'</p>':'')+'<div class="tt-checkout"><span aria-disabled="true">'+h(w.add)+'</span><span aria-disabled="true">'+h(w.buy)+'</span></div>'+highlights+'</div>';
 const facts=ttAttributeFacts();
 const table=facts.length?'<section class="tt-spec-area"><h3>'+h(w.details)+'</h3><dl>'+facts.map(f=>'<div><dt>'+h(f.label)+'</dt><dd>'+h(f.value)+'</dd></div>').join('')+'</dl></section>':'';
 const blocks=d.aplusOn?ttRenderDetails(d.aplus):'';
 const body=c.description||blocks?'<section class="tt-pdp-description"><h3>'+h(w.description)+'</h3>'+(c.description?'<p class="tt-desc-intro">'+h(c.description)+'</p>':'')+blocks+'</section>':'';
 const leaf=ttLeafRecord(),category=(leaf?.path||[]).map(p=>p.name||p).join(' / ')||leaf?.name||'';
 return toggle+'<article class="tt-pdp" lang="'+h(S.lang)+'"><header class="tt-shop-bar"><strong>TikTok <span>Shop</span></strong><small>'+h(w.preview)+'</small></header><div class="tt-pdp-inner"><div class="tt-crumb">'+h(category)+'</div><div class="tt-buy-grid">'+hero+info+'</div>'+table+body+'</div></article>';
}

function copyPage(){return copyEditor.workspace()}
function photoOptions(ids,current){return ids.map(id=>option(id,aname(id),current)).join('')}
function galleryPage(){
 const d=D(),keys=d.gallery,library=[...new Set([...S.photos,...(sameProduct()?['main','scene']:[]),...d.candidates])].filter(id=>src(id));
 const reason=id=>d.reasons[id]==='白底正面封面，演示样图。'?galleryNotes.main:d.reasons[id]||galleryNotes[id]||'商家选定的图片。';
 const cards=keys.map((id,i)=>`<article class="media-card" draggable="true" data-drag="${i}">${photoBtn(id)}<div class="media-cap"><strong>${i===0?'主图':'副图 '+i} · ${h(aname(id))}</strong><div class="small">${h(reason(id))}</div><div class="itemtools">${i?button('makeMain','设为主图','',attr('i',i)):''}${button('picUp','前移','',attr('i',i)+(i===0?' disabled':''))}${button('picDown','后移','',attr('i',i)+(i===keys.length-1?' disabled':''))}${button('picRemove','移除','',attr('i',i))}</div></div></article>`).join('');
 const chosenRef=d.imgRef&&S.photos.includes(d.imgRef)?d.imgRef:S.photos[0];
 return `<div class="stack">${promptBox('gallery','选图提示词') }
 ${d.photoPlan?`<section class="panel"><div class="panelhead"><h2>商品相册 <span class="small">${keys.length} 张</span></h2>${genButton('重新推荐图片')}</div><div class="media-grid">${cards}</div>${!keys.length?'<p class="empty">当前相册为空，可从素材库添加或返回上传照片。</p>':''}<details><summary>从素材库添加图片</summary><div class="media-grid block-gap">${library.filter(id=>!keys.includes(id)).map(id=>`<div class="media-card">${photoBtn(id)}<div class="media-cap">${h(aname(id))}${button('adopt','加入相册','minor',attr('id',id))}</div></div>`).join('')||'<span class="small">素材库图片已全部加入。</span>'}</div></details></section>`:''}
 <section class="panel"><div class="panelhead"><h2>补一张商品图</h2></div><div class="inputgrid">${field('图片用途','<select data-setting="imgType">'+option('main','方形白底主图',d.imgType)+option('scene','横版场景图',d.imgType)+'</select>')}${field('参考原图','<select data-setting="imgRef">'+photoOptions(S.photos,chosenRef)+'</select>')}</div>
 <div class="candidate">${chosenRef?photoBtn(chosenRef):'<span class="small">先上传商品照</span>'}<div class="small">以自己的商品照为依据，生成后可选择是否加入相册。</div></div>
 ${field('图片提示词（中文）',area('data-prompt="'+h(d.imgType)+'"',d.prompts[d.imgType],3))}
 <div class="row block-gap">${button('genImage',mode==='sample'?'查看候选图':'生成这张图','quiet',chosenRef&&(mode==='live'||sameProduct())?'':'disabled')}</div>
 ${d.candidates.map(id=>`<div class="candidate">${photoBtn(id)}<div><strong>${h(aname(id))}</strong>${button('adopt',keys.includes(id)?'已加入相册':'采用这张图','minor',attr('id',id)+(keys.includes(id)?' disabled':''))}</div></div>`).join('')}</section></div>`;
}
function aplusPage(){
 const d=D();const available=[...new Set([...d.gallery,...S.photos,...(sameProduct()?['scene','main','frame08b','frame04b']:[]),...d.candidates])].filter(id=>src(id));
 const cards=(d.aplus||[]).map((m,i)=>`<article class="module"><div class="panelhead"><h2>${i+1}. ${isTikTok()?'详情段落':m.role==='banner'?'主视觉':'细节图文'}</h2><div class="itemtools">${button('modUp','上移','',attr('i',i)+(i===0?' disabled':''))}${button('modDown','下移','',attr('i',i)+(i===d.aplus.length-1?' disabled':''))}${button('modRemove','移除','',attr('i',i)+(m.locked?' disabled':''))}<label class="choice lock"><input type="checkbox" data-module-lock="${i}" ${m.locked?'checked':''}>锁定</label></div></div>
 <div class="module-grid"><div>${m.image?photoBtn(m.image):''}${field('模块配图','<select aria-label="模块 '+(i+1)+' 配图" '+(m.locked?'disabled ':'')+' data-module="image" data-i="'+i+'">'+option('','不配图',m.image)+photoOptions(available,m.image)+'</select>')}</div><div>${field('标题',input('data-module="title" data-i="'+i+'" '+(m.locked?'readonly':''),m.title))}${field('正文',area('data-module="body" data-i="'+i+'" '+(m.locked?'readonly':''),m.body,2))}</div></div>
 <details><summary>修改本模块的提示词</summary><div class="block-gap">${field('模块提示词',area('data-module="prompt" data-i="'+i+'"',m.prompt,2))}</div>${button('modRewrite','仅重写本模块文字','minor',attr('i',i)+(m.locked?' disabled':''))}<div class="line"></div>${field('配图提示词',area('data-module="imagePrompt" data-i="'+i+'" '+(m.locked?'readonly':''),m.imagePrompt||(m.role==='banner'?d.prompts.scene:'以所选配图为参考，拍清这个细节，保持商品结构与颜色，不加文字。'),2))}<div class="block-gap">${button('modImage',mode==='live'?'生成模块配图':sameProduct()?window.FCListingRich.text('查看备选图','View alternative image'):'生成模块配图','minor',attr('i',i)+(m.locked||!(mode==='live'||sameProduct())||!m.image?' disabled':''))}</div>${m.candidate?'<div class="candidate">'+photoBtn(m.candidate)+'<div><p>'+h(aname(m.candidate))+'</p>'+button('useModImage','采用此配图','minor',attr('i',i)+(m.locked?' disabled':''))+'</div></div>':''}</details></article>`).join('');
return `<div class="stack"><section class="panel skip"><label class="choice"><input type="checkbox" data-setting="aplusOn" ${d.aplusOn?'checked':''}>${isTikTok()?'在商品描述中加入图文段落':'在商品详情页展示 A+ 图文'}</label></section>${d.aplusOn?promptBox('aplus','制作要求')+richReferences()+(d.aplus?`<section class="aplus-stage" id="aplusResult"><div class="aplus-toolbar"><h2>${isTikTok()?'手机端详情图文':'买家看到的 A+ 图文'}</h2><div class="row">${button('editCreative','编辑模块','quiet')}${genButton('重新生成图文')}</div></div><div id="aplusLive">${channelModules(d.aplus)}</div></section><details id="creativeEditor" class="form-fold creative-editor"><summary>编辑图文模块</summary><div class="stack"><div class="row spread"><h2>模块内容</h2>${button('modAdd','添加模块','minor')}</div>${cards||'<p class="empty">可以添加第一个模块。</p>'}</div></details>`:''):'<div class="soft">商品详情页将显示普通商品描述。</div>'}</div>`;
}

function storyboardReference(){
 if(isTikTok())return ttStorySources();
 const refs=storyVideoCandidates(),included=new Set(includedStoryVideos(refs).map(r=>r.id));
 const notice='<p id="storySourceNotice" class="field-note" role="status" '+(storyVideosChanged()?'':'hidden')+'>所选视频已改变。更新分镜后可查看新的镜头来源。</p>';
 const choose=button('nav','选择参考商品','minor',attr('i',1));
 if(!refs.length)return '<section class="panel"><div class="panelhead"><h2>参考商品视频</h2>'+choose+'</div><p class="field-note">当前所选商品没有可参考的图库视频分镜，仍可用自己的商品资料生成分镜。</p>'+notice+'</section>';
 const cards=refs.map(ref=>{
  const label=[ref.brand,ref.short||ref.title].filter(Boolean).join(' · ');
  const frames=ref.shots.map(s=>`<figure>${s.img?photoBtn(s.img,'',s.name):''}<figcaption><strong>${h(s.time)} · ${h(s.name)}</strong><br>${h(s.lesson||s.action||'')}</figcaption></figure>`).join('');
  return `<div class="story-source"><div class="row spread"><label class="choice"><input type="checkbox" data-story-video="${h(ref.id)}" ${included.has(ref.id)?'checked':''}>${h(label)}</label><span class="small">${ref.length?h(ref.length)+' 秒 · ':''}${link(ref.video,'观看原片')}</span></div><details><summary>查看 ${ref.shots.length} 个镜头</summary><div class="story-ref">${frames}</div></details></div>`;
 }).join('');
 return `<section class="panel"><div class="panelhead"><h2>参考商品视频 <span class="small" aria-live="polite" aria-atomic="true">已选 <span id="chosenStoryVideoCount">${included.size}</span> / ${refs.length} 条</span></h2>${choose}</div><p class="field-note">已带入「货源与成本」中所选竞品的视频。可多选，也可以全部取消。</p>${cards}${notice}</section>`;
}
function storyPage(){
 const d=window.FCVideoIteration&&sameProduct()?{...D(),story:isTikTok()?ttStory():makeStory()}:D();let t=0;
 const rows=(d.story||[]).map((s,i)=>{const start=t;t+=Number(s.seconds)||0;const attri=attr('i',i);return `<article class="shot"><div class="shead"><h3>${String(i+1).padStart(2,'0')}　${h(s.name)}</h3><div class="row"><span class="small">${Number(start.toFixed(1))}–${Number(t.toFixed(1))} 秒</span><span class="tag">${h({ai:'AI 动作',photo:'商品照片',existing:'已有视频'}[s.kind])}</span></div></div>
 ${s.reference?`<p class="shot-credit">参考镜头　${link(s.reference.video,s.reference.label+' · '+s.reference.time)}　${h(s.reference.name)}</p>`:''}
 <details><summary>查看或编辑镜头</summary><div class="shotframes"><figure>${(s.firstId||s.frame||s.photo?photoBtn(s.firstId||(s.frame?'frame'+s.frame+'a':s.photo)):'<span class="field-note">待补商品照片</span>')}<figcaption>首帧</figcaption></figure><figure>${(s.lastId||s.frame||s.photo?photoBtn(s.lastId||(s.frame?'frame'+s.frame+'b':s.photo)):'<span class="field-note">待补商品照片</span>')}<figcaption>${s.frame||s.lastId?'尾帧':'尾帧 · 同一原图轻推'}</figcaption></figure></div>
 <div class="shot-row">${field('剪入秒数',input('min="0.1" max="120" step=".1" data-shot="seconds" '+attri,s.seconds,'','number'))}${field('制作方式','<select data-shot="kind" '+attri+'>'+[['photo','商品照片'],['existing','已有视频'],['ai','AI 生成']].map(([k,n])=>option(k,n,s.kind)).join('')+'</select>')}${field('买家字幕',input('data-shot="caption" '+attri,s.caption))}</div>
 ${field('镜头画面（中文）',area('data-shot="action" '+attri,s.action,2))}${s.kind==='ai'?field('AI 动作提示词',area('data-shot="prompt" '+attri,s.prompt,2)):''}<div class="itemtools block-gap">${button('shotUp','上移','',attri+(i===0?' disabled':''))}${button('shotDown','下移','',attri+(i===d.story.length-1?' disabled':''))}</div></details></article>`}).join('');
 return `<div class="stack">${storyboardReference()}${promptBox('story','自己的分镜要求',sameProduct()&&isTikTok()?'按实际竖屏成片加载分镜，可指定开场、镜头数，或直接修改动作和字幕。':sameProduct()?'用已有的 20 秒分镜打底，按所选视频调整拍法。可指定开场、镜头数，也可逐镜修改。':'根据已填商品事实和现有照片制作可编辑分镜。') }${d.story?`<div class="row spread"><h2>分镜稿 <span class="small">${d.story.length} 镜 · ${Number(t.toFixed(1))} 秒</span></h2>${button('resetStory','重新生成分镜','minor')}</div>${rows}`:''}</div>`;
}
function videoPage(){
 const d=D(),can=sameProduct(),skip=d.videoIntent==='skip'||d.video==='skip'||!can;
 const options=`<section class="panel"><h2>视频制作方式</h2><div class="video-choices">${can?`<label class="choice"><input type="radio" name="videoChoice" data-video="use" ${!skip?'checked':''}>采用 AI 视频演示</label>`:''}<label class="choice"><input type="radio" name="videoChoice" data-video="skip" ${skip?'checked':''}>跳过视频，使用商品图片</label></div><p class="field-note">${can?'演示直接播放已完成的 20 秒影片，无需调用视频模型。':'这个商品没有预制成片，分镜会保存在草稿中。'}</p></section>`;
 const result=can&&d.video==='use'&&!skip?`<section class="panel"><div class="panelhead"><h2>成片预览</h2><span class="meta">20 秒 · 仅配乐 · ${h(LANGS[S.lang])}字幕</span></div>${player()}<div class="row spread block-gap"><span class="small">配乐 Good Vibes · HoliznaCC0</span>${link('https://freemusicarchive.org/music/holiznacc0/left-overs/good-vibes/','配乐来源')}<a href="${videoBlob()}" download="Fieldwork-Amazon.mp4">下载横版 MP4</a></div></section>`:'';
 return '<div class="stack">'+options+result+(can&&d.storyEdited?'<p class="field-note">分镜已有修改，演示影片使用此前完成的版本。</p>':'')+'</div>';
}
function amazonBlock(id,body,cls=''){const b=B.blocks[id];return `<${b[0]} id="${id}" class="${h(b[1])} ${cls}">${body}</${b[0]}>`}
function previewPage(){
 return `<div class="stack"><div id="buyerMount">${buyerHTML()}</div><details class="small"><summary>预览依据</summary><p class="block-gap">${isTikTok()?'依据美国站商品页样本，使用当前草稿的相册、款式、价格、短卖点、详情和视频模拟展示。 '+link('https://shop.tiktok.com/us/c/backpacks/601446','双肩包类目页'):'相册、标题、卖点、报价和 A+ 区块沿用存档中的 HTML 元素结构，根据本次草稿填充。真实站点按类目和设备排版。 '+link('https://www.amazon.com/dp/B09MQWWP87','参考商品原页')}</p></details></div>`;
}
function buyerHTML(){
 if(isTikTok())return ttBuyerHTML();
 const d=D(),w=words(),c=d.copy||{title:'',highlight:'',bullets:[],description:''};
 const pics=d.gallery.filter(id=>src(id)),vid=d.video==='use'&&sameProduct(),current=viewMedia&&((viewMedia==='video'&&vid)||pics.includes(viewMedia))?viewMedia:(pics[0]||(vid?'video':''));
 const active=current==='video'?player():current?`<button class="herozoom" data-act="zoom" data-id="${h(current)}" aria-label="${h(w.photo)}">${pic(current,'heroimg',w.photo)}</button>`:`<div class="nomedia">${w.none}</div>`;
 const thumbs=amazonBlock('altImages',pics.map((id,i)=>`<button type="button" data-act="selectMedia" data-id="${h(id)}" aria-label="${w.photo} ${i+1}" aria-pressed="${current===id}">${pic(id,'',w.photo+' '+(i+1))}</button>`).join('')+(vid?`<button type="button" class="video-thumb" data-act="selectMedia" data-id="video" aria-pressed="${current==='video'}" aria-label="${w.video}">▷<br>${w.video}</button>`:''));
 const image=amazonBlock('imageBlock',active+thumbs);
 const title=amazonBlock('title_feature_div',`<h2>${amazonBlock('productTitle',h(c.title||noun()))}</h2>${S.f.brand?amazonBlock('bylineInfo',h(w.brand)+': '+h(S.f.brand)):''}`);
const spec=buyerFacts().slice(0,8);
const structure=amazonBlock('productOverview_feature_div',spec.length?`<h3>${w.spec}</h3><table class="spec"><tbody>${spec.map(f=>'<tr><th scope="row">'+h(f.label)+'</th><td>'+h(f.value)+'</td></tr>').join('')}</tbody></table>`:'');
 const bullets=(c.bullets||[]).filter(b=>String(b.text).trim());const list=amazonBlock('feature-bullets',bullets.length?`<h3>${w.about}</h3><ul>${(showAll?bullets:bullets.slice(0,3)).map(b=>'<li>'+h(b.text)+'</li>').join('')}</ul>${bullets.length>3?button('showBullets',showAll?w.less:w.show,'plain more'):''}`:'');
 const o=offer(),price=o.price!==''&&o.price!==undefined?new Intl.NumberFormat(S.lang,{style:'currency',currency:SITES[S.site].cash}).format(Number(o.price)):w.price;
 const buy=amazonBlock('rightCol',amazonBlock('buybox',`<div class="amprice">${h(price)}</div>${o.stock!==''&&o.stock!==undefined?'<div class="stock">'+(Number(o.stock)>0?w.stock:w.out)+'</div>':''}<div class="ambtn" aria-disabled="true">${w.cart}</div><span class="small">${w.view}</span>`));
 const gs=amazonBlock('ppd',image+amazonBlock('centerCol',title+structure+list)+buy,'amcols');
 const mods=(d.aplus||[]).filter(m=>m.title||m.body||m.image);const ap=d.aplusOn&&mods.length;
 const content=window.FCListingCopyView.paragraphs(c.description||'')+(ap?amazonBlock('aplus',renderAplusExperience(mods)):'');
 return `<article class="amz" lang="${h(S.lang)}"><div class="amzbar"><strong>${h(SITES[S.site].domain.toLowerCase())}</strong><span>${w.store}</span></div><div class="amzin"><p class="ambread">${h(localeBase()==='de'&&S.type==='BACKPACK'?'Rucksäcke':humanType(S.type))}</p>${gs}${ap||c.description?`<section class="product-desc"><h3>${w.product}</h3>${content}</section>`:''}</div></article>`;
}


const promoTabs={home:'推广设置',creators:'达人合作',ads:'广告投放',calendar:'自营账号运营',reports:'数据复盘'};
const promoDocs={
 amazonAds:'https://advertising.amazon.com/library/guides/targeting-with-sponsored-products',
 amazonVideo:'https://advertising.amazon.com/library/guides/sponsored-products-video',
 affiliate:'https://advertising.amazon.com/help/GMANECFAFD49W23Y',
 commissioned:'https://m.media-amazon.com/images/G/01/CC2023/CC_SCR_Brand_Guide.pdf#page=4',
 attribution:'https://advertising.amazon.com/zh-cn/solutions/products/amazon-attribution',
 find:'https://seller-us.tiktok.com/university/essay?knowledge_id=8280083875170049',
 collab:'https://seller-us.tiktok.com/university/essay?knowledge_id=6837873164896001',
 flat:'https://seller-us.tiktok.com/university/essay?knowledge_id=7349214432020270',
 rights:'https://ads.tiktok.com/resources/help/article/differences-between-affiliate-creative-authorization-and-video-code',
 gmv:'https://ads.tiktok.com/resources/help/article/how-to-create-a-product-gmv-max-campaign-in-tiktok-ads-manager?lang=en',
 gmvReport:'https://ads.tiktok.com/resources/help/article/about-attribution-for-gmv-max?lang=en',
 posts:'https://ads.tiktok.com/resources/help/article/add-product-links-tiktok-videos?lang=en',
 account:'https://ads.tiktok.com/resources/help/article/how-to-link-an-official-account-to-your-tiktok-shop-in-seller-center?lang=en',
 ai:'https://seller-us.tiktok.com/university/essay?knowledge_id=491489038501663'
};
let fcPromoting=false;const inPromotion=()=>fcPromoting;
const usesPlan=()=>!!case25()||S.sample&&api.product()?.n===26;
const promoReady=()=>usesPlan()||readyCategory()&&Boolean(S.f.name.trim());
function promoDate(offset=0,base=''){
 const d=base?new Date(base+'T12:00:00'):new Date();
 d.setDate(d.getDate()+offset);
 return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function promotionState(){
 if(usesPlan())return P140.state();
 const d=D();
 if(d.promotion)return d.promotion;
 const sample=sameProduct(),tt=isTikTok(),start=promoDate();
 d.promotion={tab:'home',
  shared:{audience:sample?'日常通勤、需要随手取物的人':'',productId:'',landing:'',cost:'',profit:''},
  creators:{type:tt?'target':S.site==='US'?'affiliate':'external',selected:[],extra:[],delivery:{},start,end:promoDate(30),rate:sample?'12':'',cap:sample&&S.site==='US'?'5000':'',fee:sample?'80':'',samples:sample?'2':'',pieces:sample?'1':'',due:sample?promoDate(14):'',usage:'',prompt:'用所选语言写合作邀请和拍摄要求。说明报酬、具体交付和广告使用权。',result:null,view:'setup'},
  ads:{name:'',target:'auto',targets:[],manual:'',keywords:'',daily:sample?'20':'',bid:sample?'0.65':'',roi:sample?'3':'',start,end:'',media:[],ownUrl:'',archive:false,prompt:'说明这次推广的目标、选择依据，以及投后要先看什么。',result:null,view:'setup'},
  calendar:{start,position:'',focus:'',prompt:'安排首周三条不同的内容，每条回答一个买家问题。用短字幕、只配乐。',entries:null,view:'setup'},
  reports:{kind:'ads',sets:{}}
 };
 return d.promotion;
}
function promoMoney(value){return Number.isFinite(value)?new Intl.NumberFormat(S.lang,{style:'currency',currency:SITES[S.site].cash}).format(value):'—'}
function promoNum(v){if(v==null||String(v).trim()==='')return null;const n=Number(v);return Number.isFinite(n)?n:null}
function promoLabel(){return [S.f.brand,S.f.name].filter(Boolean).join(' · ')}
function promoClipPhoto(){return [...D().gallery,...(sameProduct()?['p02']:[]),...S.photos].find(id=>src(id))||''}
function promoLinkDoc(key,label){return link(promoDocs[key],label)}
function setPromoWorkspace(on){fcPromoting=!!on}
const promotionSlot=()=>window.FCPlan?.slot(api.product())||'promotion';
const currentPromotion=()=>D()[promotionSlot()];
function activePromoTab(){return currentPromotion()?.tab||D().promotionTab||'home'}
function setPromoTab(tab){
 if(promoReady()||currentPromotion())promotionState().tab=tab;
 else D().promotionTab=tab;
}
function promoRender(top=false){
 render();
 if(top)focusWorkspace();
}
function promoGo(tab){
 if(!Object.hasOwn(promoTabs,tab))return;
 setPromoWorkspace(true);setPromoTab(tab);flash='';save();promoRender(true);
}
function promotionNav(){
 const tab=activePromoTab();
 $('#heading').textContent=promoTabs[tab];
 const intros={home:'填写各项推广共用的商品标识、目标买家和单笔成本。',creators:isTikTok()?'安排联盟合作、交付内容和视频授权。':'为按成交付佣或按条采购内容准备合作草稿。',ads:isTikTok()?'为店铺商品准备 Product GMV Max 投放草稿。':'为单个商品准备 Sponsored Products 投放草稿。',calendar:'定下账号受众，把首周内容排到具体日期。',reports:'查看花费、成交和内容表现，决定下一轮调整。'};
 $('#intro').textContent=intros[tab];
}
function pmField(group,key,title,opts={}){
 const v=promotionState()[group][key]??'';
 const id='pm-'+group+'-'+key,atts='id="'+id+'" '+attr('pm-group',group)+' '+attr('pm-key',key)+' '+(opts.attrs||'');
 const control=opts.choices?'<select '+atts+'>'+opts.choices.map(([k,n])=>option(k,n,v)).join('')+'</select>':
  opts.rows?area(atts,v,opts.rows):input(atts,v,opts.placeholder||'',opts.type||'text');
 return field(title,control,opts.wide);
}
function pmNote(text){return '<p class="pm-note">'+h(text)+'</p>'}
function pmSection(title,body,extra=''){return '<section class="pm-section"><div class="pm-section-head"><h2>'+h(title)+'</h2>'+extra+'</div>'+body+'</section>'}
function pmGrid(fields){return '<div class="pm-grid">'+fields.join('')+'</div>'}
function pmActions(...actions){return '<div class="pm-actions">'+actions.join('')+'</div>'}
function pmSummary(rows){return '<dl class="pm-summary">'+rows.map(([key,val])=>'<div><dt>'+h(key)+'</dt><dd>'+h(val??'—')+'</dd></div>').join('')+'</dl>'}
function pmPrompt(group){
 return '<details class="pm-fold"><summary>编辑中文提示词</summary>'+pmField(group,'prompt','生成要求',{rows:3})+
 pmNote(mode==='live'?'点击生成会使用已连接的 GPT。':'可调整选题和内容要求，保存后可下载草稿。')+'</details>';
}
function pmProduct(){
 const photo=promoClipPhoto();
 return '<div class="pm-product">'+(photo?pic(photo,'pm-thumb',S.f.name,true):'')+'<div><strong>'+h(S.f.name)+'</strong><div class="small">'+h([S.f.brand,S.f.sku].filter(Boolean).join(' · '))+'</div></div><span class="pm-price">'+h(promoMoney(promoNum(offer().price)))+'</span></div>';
}
function pmShared(){
 const settings=promotionState().tab==='home'?[
  field('销售站点',isTikTok()?'TikTok Shop 美国站':'<select data-setting="site">'+Object.entries(SITES).map(([k,v])=>option(k,v.name,S.site)).join('')+'</select>'),
  field('买家与达人使用的语言','<select data-setting="lang">'+Object.entries(LANGS).map(([k,v])=>option(k,v,S.lang)).join('')+'</select>')
 ]:[];
 const form=pmGrid([...settings,
  pmField('shared','audience','目标买家'),pmField('shared','productId',isTikTok()?'店铺商品 ID':'自己的 ASIN',{placeholder:'可先留空，后台投放时确认'}),
  pmField('shared','landing','商品页或品牌店链接',{type:'url',placeholder:'https://',wide:true}),
  pmField('shared','cost','每单成本（货品、履约、平台费及退款预留）',{type:'number',attrs:'min="0" step=".01"'}),
  pmField('shared','profit','每单想保留的利润',{type:'number',attrs:'min="0" step=".01"'})
 ])+pmNote('金额单位为 '+SITES[S.site].cash+'。可用推广费从实际售价中扣除上述两项，若还需付达人佣金，要再扣佣金。');
 return settings.length?pmSection('推广资料与单笔成本',form):'<details class="pm-fold"><summary>推广资料与单笔成本</summary>'+form+'</details>';
}
function pmMargin(){
 const p=promotionState().shared,values=[offer().price,p.cost,p.profit].map(promoNum);
 return values.includes(null)?null:values[0]-values[1]-values[2];
}
function pmHome(){
 return '<div class="pm-home">'+pmProduct()+pmShared()+pmNote('草稿保存在本机。真实发布、邀约和付款在商家后台完成。')+'</div>';
}
function promotionPage(){
 const tab=activePromoTab();
 return '<div class="pm-page">'+({home:pmHome,creators:pmCreators,ads:pmAds,calendar:pmCalendar,reports:pmReports}[tab]||pmHome)()+'</div>';
}
function pmValidate(){
 for(const el of document.querySelectorAll('#body input:not([disabled]),#body select,#body textarea')){
  if(!el.validity.valid){const fold=el.closest('details');if(fold)fold.open=true;el.reportValidity();return false}
 }
 return true;
}
function pmError(message){flash=message;$('#notice').innerHTML='<div class="notice warn" role="alert">'+h(message)+'</div>';$('#notice').scrollIntoView({block:'nearest'});}
function pmDownload(text,filename,mime='text/markdown;charset=utf-8'){
 downloadBlob(new Blob([text],{type:mime}),filename);
}
function pmExport(title,body){
 const header=['# '+title,'',platformName()+' · '+marketLabel()+' · '+LANGS[S.lang],promoLabel(),'投放前请在平台核实商品、合作条件和素材授权。',''];
 pmDownload(header.concat(body).join('\n'),(S.f.sku||S.f.name||'商品').replace(/[\\/:*?"<>|]/g,'-')+'-'+title+'.md');
}
function promoTaskControls(group,label){
 return pmActions(button('pm-make',label,'primary',attr('id',group)));
}
async function pmMake(group){
 if(!pmValidate())return;
 const p=promotionState();
 try{
  if(group==='creators')await pmMakeCreators(p);
  else if(group==='calendar')await pmMakeCalendar(p);
  else if(group==='ads')await pmMakeAds(p);
  else return;
  p[group].view='result';save();promoRender(true);
 }catch(error){pmError(error.message||'生成未完成，原草稿仍可查看。')}
}
function pmResultBar(group,title){
 return '<div class="pm-result-bar"><span>'+h(draftLang())+'</span>'+pmActions(button('pm-edit','调整设置','quiet',attr('id',group)),button('pm-export','下载'+title,'primary',attr('id',group)))+'</div>';
}
function pmResultField(group,key,label,value,rows=3){
 return field(label,area(attr('pm-result',group)+' '+attr('pm-key',key),value,rows),true);
}
function promotionAction(act,el){
 const id=el.dataset.id,p=promoReady()?promotionState():null;
 if(act==='pm-open')return promoGo('home');
 if(act==='pm-tab'){if(p&&id==='reports'&&el.dataset.reportKind)p.reports.kind=el.dataset.reportKind;return promoGo(id)}
 if(!p)return;
 if(act==='pm-make'){if(pmValidate())return guarded(()=>pmMake(id));return}
 if(act==='pm-edit'){p[id].view='setup';save();promoRender(true);return}
 if(act==='pm-export'){if(id==='creators')pmExportCreators();else if(id==='ads')pmExportAds();else if(id==='calendar')pmExportCalendar();return}
 if(act.startsWith('pm-cr-'))return pmCreatorAction(act,el);
 if(act.startsWith('pm-ad-'))return pmAdAction(act,el);
 if(act.startsWith('pm-rp-'))return pmReportAction(act,el);
}
function pmChangeSet(list,value,checked){return checked?[...new Set([...list,value])]:list.filter(id=>id!==value)}
document.addEventListener('input',e=>{
 if(!inPromotion()||!promoReady())return;
 const el=e.target,x=el.dataset,p=promotionState();
 if(x.pmLedger){pmLedgerInput(el);return}
 if(x.pmGroup&&el.tagName!=='SELECT'){p[x.pmGroup][x.pmKey]=el.value;soon()}
 if(x.pmResult){p[x.pmResult].result[x.pmKey]=el.value;if(x.pmResult==='creators'&&x.pmKey==='invite'&&$('#pmInvites'))$('#pmInvites').innerHTML=pmInvitePreview(p.creators.result);soon()}
 if(x.pmEntry!==undefined){
  p.calendar.entries[Number(x.pmEntry)][x.pmKey]=el.value;
  const row=el.closest('.pm-calendar-row');
  if(x.pmKey==='topic')row.querySelector('h3').textContent=el.value;
  if(x.pmKey==='hook')row.querySelector('p[lang]').textContent=el.value;
  if(x.pmKey==='date')row.querySelector('.pm-date').textContent=el.value.slice(5).replace('-',' / ');
  soon();
 }
});
document.addEventListener('change',e=>{
 if(!inPromotion()||!promoReady())return;
 const el=e.target,x=el.dataset,p=promotionState();
 if(x.pmGroup&&el.tagName==='SELECT'){
  const group=p[x.pmGroup];group[x.pmKey]=el.value;
  if(x.pmGroup==='creators'&&x.pmKey==='type'&&el.value==='flat'&&group.end===promoDate(30,group.start))group.end=promoDate(119,group.start);
  save();promoRender();return;
 }
 if(x.pmPick){const group=x.pmPick==='selected'?'creators':'ads';p[group][x.pmPick]=pmChangeSet(p[group][x.pmPick],el.value,el.checked);save();return}
 if(x.pmDelivery){pmDeliveryChange(el);return}
 if(el.id==='pmReportFile'){const file=el.files[0];el.value='';if(file)guarded(()=>pmReadReport(file));return}
});


function pmCreatorList(){return promotionState().creators.extra}
function pmSelectedCreators(){const ids=promotionState().creators.selected;return pmCreatorList().filter(c=>ids.includes(c.id))}
function pmCreatorModes(){
 if(isTikTok())return [['target','定向合作 · 邀请指定达人'],['open','公开合作 · 达人报名'],['flat','定向合作 · 固定费用']];
 return [...(S.site==='US'?[['affiliate','Affiliate+ · 按合格成交付佣'],['sponsored','Sponsored Content Requests · 受邀采购']]:[]),['external','站外直接洽谈']];
}
function pmIsNamed(type){return !['affiliate','open'].includes(type)}
function pmCreatorCandidates(c){
 const list=pmCreatorList();
 const rows=list.map(r=>{
  const preview=r.url?link(r.url,'查看代表作品'):'';
  return '<label class="pm-choice"><input type="checkbox" data-pm-pick="selected" value="'+h(r.id)+'" '+(c.selected.includes(r.id)?'checked':'')+'><span><strong>'+h(r.name)+'</strong><span>'+h(r.subject||'')+'</span><span>'+h([r.work,r.why,r.metric].filter(Boolean).join(' · '))+'</span></span></label>'+(preview?'<div class="pm-source-link">'+preview+'</div>':'');
 }).join('');
 return pmSection('选择合作达人',pmNote('按当前品类添加候选，附作品或后台资料作为依据。')+rows+
 '<details class="pm-fold"><summary>添加自己的达人</summary>'+pmGrid([field('名称',input('id="pmCreatorName"')),field('代表作品链接',input('id="pmCreatorUrl"','','https://','url')),field('作品主题与选择理由',area('id="pmCreatorWhy"','',2),true)])+pmActions(button('pm-cr-add','加入候选并勾选','quiet'))+'</details>');
}
function pmCreators(){
 const p=promotionState(),c=p.creators,t=c.type;
 if(c.view==='result'&&c.result&&(!pmIsNamed(t)||pmSelectedCreators().length))return pmCreatorResult(c);
 const modes=pmCreatorModes(),named=pmIsNamed(t);
 const terms=[
  pmField('creators','start','开始日期',{type:'date',attrs:'required'}),pmField('creators','end','结束日期',{type:'date',attrs:'required'})
 ];
 const rates={affiliate:'min="10" max="100" required',target:'min="1" max="80" required',open:'min="1" max="80" required',flat:'min="0" max="80"',external:'min="0" max="100"'};
 if(rates[t])terms.push(pmField('creators','rate',t==='affiliate'?'额外佣金率（%）':'成交佣金率（%）',{type:'number',attrs:rates[t]+' step=".1"'}));
 if(t==='affiliate')terms.push(pmField('creators','cap','佣金预算上限（USD）',{type:'number',attrs:'min="5000" step=".01" required'}));
 if(['flat','external','sponsored'].includes(t))terms.push(pmField('creators','fee','每位固定费用（'+SITES[S.site].cash+'）',{type:'number',attrs:t==='flat'?'min="20" max="10000" step=".01" required':'min=".01" step=".01" required'}));
 if(t!=='affiliate')terms.push(pmField('creators','samples','可寄样数量',{type:'number',attrs:'min="0" step="1"'}));
 if(named){
  if(t!=='flat')terms.push(pmField('creators','pieces','希望每位交付的作品数',{type:'number',attrs:'min="1" step="1"'}));
  terms.push(pmField('creators','due','希望收到作品的日期',{type:'date'}),pmField('creators','usage','希望取得的使用权',{wide:true,placeholder:'例如，本平台店铺广告使用 30 天，另行确认能否剪辑'}));
 }
 const explanation=t==='affiliate'?'美国项目需要符合条件的美国广告账户和品牌身份。参与者自行报名。预算上限至少 5,000 美元，按合格成交结算。':t==='sponsored'?'美国示例。该项目采用邀请制，交付形式、固定费用和付费使用权要逐项确认。':t==='open'?'商品面向符合条件的联盟达人开放，按合作设置处理申请。':t==='flat'?'美国站以一条可购物视频为交付。每位固定费用 20 至 10,000 美元，邀约期 120 至 365 天。':'先核对代表作品和受众，再确定报酬、寄样和交付。';
 const docs=isTikTok()?promoLinkDoc('find','查找真实达人')+' · '+promoLinkDoc(t==='flat'?'flat':'collab','联盟合作说明'):t==='external'?'':promoLinkDoc(t==='sponsored'?'commissioned':'affiliate','Amazon 合作说明');
 const path=isTikTok()?'Seller Center → Affiliate Center → '+(t==='open'?'Open collaboration':'Target collaboration'):t==='affiliate'?'Amazon Ads → Brand content → Creator connections → Create Request → Affiliate+':'';
 return pmProduct()+pmSection('合作方式',pmField('creators','type','选择合作方式',{choices:modes})+pmNote(explanation)+(path?pmNote('后台入口　'+path):''),docs)+
 (named?pmCreatorCandidates(c):'')+pmSection('活动条件',pmGrid(terms))+pmShared()+pmPrompt('creators')+promoTaskControls('creators',c.result?'重新生成合作任务书':'生成合作任务书');
}
function pmCreatorCopy(p,people){
 const c=p.creators,de=localeBase()==='de',named=pmIsNamed(c.type);
 const name=[S.f.brand,noun()].filter(Boolean).join(' ');
 const win=de?'Zeige das Produkt vollständig und anschließend ein verifiziertes Detail im Gebrauch.':'Start with the whole product, then show one verified detail in use.';
 const short=/简短|简洁|一句/.test(c.prompt);
 const who=named?'{{creator}}':'';
 const pay=pmPayText(c,de);
 const invite=de?(who?'Hallo '+who+'! ':'')+'Wir suchen Inhalte zu '+name+'. '+pay+(short?'':' Hast du Interesse?'):
 (who?'Hi '+who+'! ':'')+'We are planning a campaign for '+name+'. '+pay+(short?'':' Would you like to take part?');
 const bottle=sameProduct()&&(/水杯|水瓶|侧袋/.test(c.prompt)||people.some(x=>x.id==='demo-carry'));
 const point=bottle?(de?'Zeige in Nahaufnahme, wie die Flasche in die Seitentasche gleitet.':'Show the bottle sliding into the side pocket in close-up.'):win;
 const units=c.type==='flat'?1:promoNum(c.pieces);
 const schedule=named?[
  units?(de?'Anzahl der Beiträge: ':'Number of posts requested: ')+units+'.':'',
  c.due?(de?'Gewünschter Abgabetermin: ':'Requested delivery date: ')+c.due+'.':''
 ].filter(Boolean).join(' '):'';
 const delivery=de?'Halte die Handgriffe gut sichtbar. Verwende nur bestätigte Produktmerkmale.':'Keep the hands and the product in view. Use only verified product claims.';
 const rights=de?'Bestätige Kanäle, Laufzeit und Bearbeitungsrechte separat vor dem Einsatz in Anzeigen.':'Confirm the channels, license period and editing rights separately before paid use.';
 return {invite,brief:[point,delivery,schedule,rights].filter(Boolean).join('\n')};
}
function pmPayText(c,de){
 const flat=['sponsored','flat','external'].includes(c.type),rate=c.type!=='sponsored'&&Number(c.rate)>0;
 return [flat?(de?'Honorar: ':'Flat fee: ')+promoMoney(Number(c.fee))+'.':'',rate?(de?'Provision auf qualifizierte Verkäufe: ':'Commission on qualifying sales: ')+c.rate+'%.':''].filter(Boolean).join(' ');
}
async function pmMakeCreators(p){
 const c=p.creators,people=pmSelectedCreators(),named=pmIsNamed(c.type);
 if(named&&!people.length)throw Error('请先勾选至少一位达人，或添加自己的候选。');
 const days=(Date.parse(c.end)-Date.parse(c.start))/86400000+1;
 if(!Number.isFinite(days)||days<1)throw Error('结束日期应在开始日期当天或之后。');
 if(c.type==='affiliate'&&(days<30||days>365))throw Error('美国 Affiliate+ 活动应安排 30 至 365 天。');
 if(c.type==='flat'&&(days<120||days>365))throw Error('美国站固定费用邀约的有效期为 120 至 365 天。请调整结束日期。');
 const notes={audience:p.shared.audience,terms:pmCreatorTerms(c),usage:named?c.usage:'',creators:named?people.map(x=>({name:x.name,topic:x.subject})):[]};
 let result=pmCreatorCopy(p,named?people:[]);
 if(mode==='live'){
  const liveText=await live('promotionBrief',c.prompt,context(notes));
  if(!['invite','brief'].every(k=>typeof liveText[k]==='string'&&liveText[k].trim()))throw Error('GPT 未返回完整的邀请和拍摄任务书。');
  result={invite:liveText.invite,brief:liveText.brief};
 }
 c.result={...result,request:c.prompt,names:named?people.map(x=>x.name):[],audience:p.shared.audience,usage:named?c.usage:'',terms:pmCreatorTerms(c),type:c.type};
 c.origin=mode==='live'?'实时 GPT':'离线草稿';
}
function pmCreatorTerms(c){
 const rows=[['合作形式',pmCreatorModes().find(([key])=>key===c.type)?.[1]],['活动日期',c.start+(listingEnglish()?' to ':' 至 ')+c.end]];
 if(c.type!=='sponsored'&&c.rate!=='')rows.push(['佣金率',c.rate+'%']);
 if(c.type==='affiliate')rows.push(['佣金预算上限',promoMoney(Number(c.cap))]);
 if(['flat','sponsored','external'].includes(c.type))rows.push(['固定费用 / 人',promoMoney(Number(c.fee))]);
 if(c.type!=='affiliate'&&c.samples!=='')rows.push(['样品数量',c.samples]);
 if(pmIsNamed(c.type)&&(c.type==='flat'||c.pieces))rows.push(['每位作品数',c.type==='flat'?'1':c.pieces]);
 if(pmIsNamed(c.type)&&c.due)rows.push(['拟议交付日期',c.due]);
 const price=promoNum(offer().price),rate=promoNum(c.rate),margin=pmMargin();
 if(c.type!=='sponsored'&&price!==null&&rate!==null){
  const commission=price*rate/100;rows.push(['按当前售价估算的每单佣金',promoMoney(commission)]);
  if(margin!==null)rows.push(['扣佣后每单可用推广费',promoMoney(margin-commission)]);
 }
 if(['flat','external','sponsored'].includes(c.type))rows.push(['所选达人固定费用合计',promoMoney(Number(c.fee)*pmSelectedCreators().length)]);
 return rows;
}
function pmDelivery(c,id){return c.delivery[id]||{stage:'待联系',right:'待授权',until:'',url:'',sample:false}}
function pmDeliveryAllowed(record,start=promoDate()){
 const useOn=start>promoDate()?start:promoDate();
 return record.stage==='已发布'&&record.right==='已授权'&&Boolean(record.until)&&record.until>=useOn&&!record.sample&&Boolean(safeWeb(record.url));
}
function pmDeliveryPanel(c){
 const list=pmSelectedCreators();
 if(!isTikTok()||!list.length||!pmIsNamed(c.type))return '';
 const selector=(r,key,choices,val)=>'<select aria-label="'+h(r.name+' '+key)+'" '+attr('pm-delivery',r.id)+' '+attr('pm-key',key)+'>'+choices.map(v=>option(v,v,val)).join('')+'</select>';
 const rows=list.map(r=>{
  const d=pmDelivery(c,r.id),allowed=pmDeliveryAllowed(d);
  const fields=[field('交付进度',selector(r,'stage',['待联系','已接受','已寄样','已发布'],d.stage)),field('店铺广告权',selector(r,'right',['待授权','已授权','已撤回'],d.right)),field('授权到期',input(attr('pm-delivery',r.id)+' '+attr('pm-key','until'),d.until,'','date'))];
  if(!d.sample)fields.push(field('已发布的 TikTok 帖子',input(attr('pm-delivery',r.id)+' '+attr('pm-key','url'),d.url,'https://','url')));
  const watch=link(d.url,'打开作品');
  return '<div class="pm-delivery"><div class="pm-section-head"><h3>'+h(r.name)+'</h3><span class="pm-status">'+(allowed?'可加入广告草稿':'暂不可用于广告')+'</span></div>'+pmGrid(fields)+watch+'</div>';
 }).join('');
 return pmSection('交付和广告授权',pmNote('这些是本地跟进记录。真实投放要在后台确认联盟授权或单条视频授权码。')+rows+pmActions(button('pm-tab','去准备广告','quiet',attr('id','ads'))),promoLinkDoc('rights','视频授权方式'));
}
function pmCreatorResult(c){
 const r=c.result;
 return pmResultBar('creators','任务书')+pmSection('合作任务书',pmSummary([...r.terms,...(r.names.length?[['候选达人',r.names.join('、')]]:[]),['目标买家',r.audience||'待补'],...(r.usage?[['拟议使用权',r.usage]]:[])])+
 pmResultField('creators','invite',pmIsNamed(r.type)?'邀请模板（可编辑，{{creator}} 代入姓名）':'活动招募说明（可编辑）',r.invite,3)+(r.names.length?'<details class="pm-fold"><summary>逐人预览邀请</summary><div id="pmInvites">'+pmInvitePreview(r)+'</div></details>':'')+pmResultField('creators','brief','拍摄与交付要求（可编辑）',r.brief,4))+pmDeliveryPanel(c);
}
function pmInvitePreview(result){return result.names.map(name=>'<h3>'+h(name)+'</h3><p>'+h(result.invite.replaceAll('{{creator}}',()=>name))+'</p>').join('')}
function pmExportCreators(){
 const c=promotionState().creators,r=c.result;if(!r)return;
 const lines=[...r.terms.map(([k,v])=>k+'　'+v),'候选达人　'+(r.names.join('、')||'公开招募'),'目标买家　'+(r.audience||'待补'),'拟议使用权　'+(r.usage||'另行确认'),'','## 邀请 / 招募说明','',r.invite,'','## 交付要求','',r.brief,'','商家原始要求　'+r.request];
 for(const name of r.names)lines.push('','### '+name,'',r.invite.replaceAll('{{creator}}',()=>name));
 if(isTikTok()&&pmIsNamed(r.type))for(const creator of pmSelectedCreators()){const d=pmDelivery(c,creator.id);lines.push([creator.name,d.stage,d.right,d.until,d.url].filter(Boolean).join(' · '))}
 pmExport('达人合作任务书',lines);
}
function pmDeliveryChange(el){
 const c=promotionState().creators,id=el.dataset.pmDelivery,key=el.dataset.pmKey,d={...pmDelivery(c,id)};
 if(key==='url'&&el.value&&!pmTikTokPost(el.value)){el.value=d.url;pmError('请填写 HTTPS 的 TikTok 视频帖子链接。');return}
 d[key]=el.value;c.delivery[id]=d;
 if(!pmDeliveryAllowed(d,promotionState().ads.start))promotionState().ads.media=promotionState().ads.media.filter(v=>v!==id);
 save();promoRender();
}
function pmCreatorAction(act,el){
 const c=promotionState().creators,id=el.dataset.id;
 if(act==='pm-cr-add'){
  const name=$('#pmCreatorName').value.trim(),u=$('#pmCreatorUrl').value.trim(),why=$('#pmCreatorWhy').value.trim();
  if(!name||!safeWeb(u)||!why){pmError('请填入达人名称、有效的 HTTPS 作品链接和选择理由。');return}
  if(c.extra.some(r=>r.url===safeWeb(u))){pmError('该作品已在候选清单中。');return}
  const ident='custom-'+(crypto.randomUUID?.()||Date.now());c.extra.push({id:ident,name,url:safeWeb(u),subject:why});c.selected.push(ident);
 }
 save();promoRender();
}

function pmCalendar(){
 const c=promotionState().calendar;
 if(c.view==='result'&&c.entries)return pmCalendarResult(c);
 return pmProduct()+pmSection('账号与首周选题',pmGrid([
  pmField('shared','audience','这个账号给谁看',{placeholder:'填写你想长期服务的人群',attrs:'required'}),
  pmField('calendar','start','首周开始日期',{type:'date',attrs:'required'}),
  pmField('calendar','position','账号准备长期讲什么',{wide:true,placeholder:'例如，给上班族演示日常用品的真实用法'}),
  pmField('calendar','focus','这一周优先回答的问题',{wide:true,placeholder:'可填买家提问，也可从数据复盘带入'})
 ])+pmNote(isTikTok()?'发布时用 Add Link → Products 关联正确的商品。':'每条站外内容可以单独建 Amazon Attribution 跟踪链接，在符合条件的商家后台生成。'),
 isTikTok()?promoLinkDoc('account','自营账号绑定'):promoLinkDoc('attribution','Amazon 引流洞察'))+
 pmPrompt('calendar')+promoTaskControls('calendar',c.entries?'重新生成首周排期':'生成首周排期');
}
function pmCalendarSeeds(p){
 const de=localeBase()==='de',name=noun(),own=promoClipPhoto();
 const material=sameProduct()?[
  ['水瓶放好后露出多少？','How far does the bottle sit inside?','Wie tief sitzt die Flasche?','用侧面近景交代瓶身与袋口接触的位置，松手后停半拍。','Watch where the bottle sits in the side pocket.','So sitzt die Flasche im Seitenfach.','frame08b'],
  ['前袋里的东西怎么拿？','What can you reach from the front pocket?','Was ist vorne griffbereit?','从整包切到黄色拉绳，两只手清楚入画。用自己的钥匙实拍取物结果。','A closer look at the front zip.','Der vordere Reißverschluss im Detail.','p06'],
  ['门禁卡和杂物怎样分开？','Where does the access card go?','Wohin mit der Zugangskarte?','从上方拍主仓，让内袋上沿入画，再把卡片插入。','One card, one inner pocket.','Die Karte kommt ins Innenfach.','p09']
 ]:[
  ['用全貌认识商品','A closer look at '+name,'Ein Blick auf '+name,'用已上传的全貌照交代外观和比例。','A first look at '+name+'.','Ein erster Blick auf '+name+'.',own],
  ['一个已确认的商品细节','Which detail is worth a closer look?','Welches Detail lohnt einen zweiten Blick?','选商家资料中有依据的一项细节，用实物近景说明。','One detail, shown up close.','Ein Detail aus der Nähe.',S.photos[1]||own],
  ['回答买家的使用问题','How would you use '+name+'?','Wie verwendest du '+name+'?','选一个真实买家问题，用实物演示，全程保留关键动作。','See the product in use.','Das Produkt im Gebrauch.',S.photos[2]||own]
 ];
 const question=p.calendar.focus.trim(),priority=question||(p.calendar.prompt.match(/(?:优先|先)[^。！？\n]{0,25}/)||[])[0]||'';
 const details=[/水杯|水瓶|侧袋|bottle|Flasche/i,/拉链|前袋|zip|front pocket|Reißverschluss/i,/门禁|内袋|卡片|card|Innenfach/i];
 const first=sameProduct()?details.findIndex(re=>re.test(priority)):-1;
 if(first>0)material.unshift(material.splice(first,1)[0]);
 if(question&&first<0){
  material[0]=[question,'A buyer asked about '+name,'Eine Frage zu '+name,'拍摄与这个问题直接相关的部位和使用过程。能从实物确认的结论再写进字幕。','A closer look at your question about '+name+'.','Deine Frage zu '+name+' im Detail.',own];
 }
 return material.map((r,i)=>({date:promoDate(i*2,p.calendar.start),topic:i===0&&question?question:r[0],hook:r[de?2:1],action:i===0&&question?'先用实物回答「'+question+'」。'+r[3]:r[3],caption:r[de?5:4],photo:r[6],destination:isTikTok()?(p.shared.productId||S.f.sku||name):(safeWeb(p.shared.landing)||''),tracking:isTikTok()?'':(S.f.sku||'product')+'-social-'+promoDate(i*2,p.calendar.start),status:'待准备'}));
}
async function pmMakeCalendar(p){
 const c=p.calendar,de=localeBase()==='de',audience=p.shared.audience.trim();
 if(!audience)throw Error('请填写这个账号想服务的买家。');
 let entries=pmCalendarSeeds(p);
 let profile=sameProduct()?(de?'Alltagstaschen im Praxistest':'Everyday Carry Notes'):(de?'Im Alltag mit ':'In use: ')+noun();
 let bio=sameProduct()?(de?'Taschenfächer und Handgriffe für den Arbeitsweg, aus der Nähe gezeigt.':'Pocket layouts and everyday carry, shown up close.'):(de?'Praktische Einblicke in ':'Practical looks at ')+noun()+'.';
 if(mode==='live'){
  const v=await live('promotionCalendar',c.prompt,context({audience,position:c.position,question:c.focus,slots:entries.map(x=>({date:x.date,topic:x.topic})),destination:isTikTok()?'TikTok Shop product link':'Amazon external social traffic'}));
  if(typeof v.profile!=='string'||typeof v.bio!=='string'||!Array.isArray(v.entries)||v.entries.length!==3||v.entries.some(x=>!x||['topic','hook','action','caption'].some(k=>typeof x[k]!=='string'||!x[k].trim())))throw Error('GPT 未返回三条完整内容，已有日历仍可查看。');
  profile=v.profile;bio=v.bio;entries=entries.map((e,i)=>({...e,...Object.fromEntries(['topic','hook','action','caption'].map(k=>[k,v.entries[i][k]]))}));
 }
 c.entries=entries;c.result={profile,bio,request:c.prompt,audience,position:c.position};c.origin=mode==='live'?'实时 GPT':'离线草稿';
}
function pmCalField(entry,i,k,label,rows=0,type='text'){
 const att=attr('pm-entry',i)+' '+attr('pm-key',k);
 return field(label,rows?area(att,entry[k],rows):input(att,entry[k],'',type));
}
function pmCalendarResult(c){
 const rows=c.entries.map((e,i)=>{
  const img=e.photo&&src(e.photo)?pic(e.photo,'pm-calendar-photo',aname(e.photo)):'';
  return '<article class="pm-calendar-row"><div class="pm-date">'+h(e.date.slice(5).replace('-',' / '))+'</div><div><h3>'+h(e.topic)+'</h3><p lang="'+h(S.lang)+'">'+h(e.hook)+'</p><details class="pm-fold"><summary>编辑内容和发布安排</summary>'+pmGrid([
   pmCalField(e,i,'date','日期',0,'date'),pmCalField(e,i,'status','进度'),pmCalField(e,i,'topic','选题'),pmCalField(e,i,'hook','开场字幕'),pmCalField(e,i,'action','镜头与动作',2),pmCalField(e,i,'caption','发布配文',2),
   pmCalField(e,i,'destination',isTikTok()?'拟关联商品 ID / SKU':'商品页或真实追踪链接'),...(isTikTok()?[]:[pmCalField(e,i,'tracking','追踪标签名称草稿')])
  ])+'</details></div>'+img+'</article>';
 }).join('');
 const r=c.result;
 return pmResultBar('calendar','内容日历')+pmSection('账号定位',pmSummary([['目标买家',r.audience],...(r.position?[['内容定位',r.position]]:[])])+pmGrid([pmResultField('calendar','profile','账号名称 / 定位建议',r.profile,2),pmResultField('calendar','bio','账号简介',r.bio,2)]))+
 pmSection('首周三条内容',rows)+(isTikTok()?pmNote('发布时关联店铺商品。若使用 AI 生成画面，请核实商品动作并按平台要求标识。')+promoLinkDoc('ai','TikTok Shop 美国站 AI 内容说明'):pmNote('追踪标签是命名草稿。可在 Amazon Attribution 生成对应链接，再粘贴到每条排期里。'))+
 pmActions(button('pm-tab','看内容表现','quiet',attr('id','reports')+' data-report-kind="content"'));
}
function pmExportCalendar(){
 const c=promotionState().calendar,r=c.result;if(!c.entries)return;
 const lines=['账号　'+r.profile,'简介　'+r.bio,'目标买家　'+r.audience,...(r.position?['内容定位　'+r.position]:[]),'原始要求　'+r.request];
 for(const e of c.entries)lines.push('','## '+e.date+'　'+e.topic,'','开场　'+e.hook,'拍摄　'+e.action,'配文　'+e.caption,'进度　'+e.status,'商品 / 落地页　'+(e.destination||'待补'),...(e.tracking?['追踪标签草案　'+e.tracking]:[]));
 pmExport('首周内容日历',lines);
}

function pmTikTokPost(value){
 const url=safeWeb(value);if(!url)return '';
 const u=new URL(url);
 if(['vm.tiktok.com','vt.tiktok.com'].includes(u.hostname)&&u.pathname.length>2)return url;
 return ['www.tiktok.com','m.tiktok.com','tiktok.com'].includes(u.hostname)&&/\/(?:video|v)\/\d+/.test(u.pathname)?url:'';
}
function pmAsin(url){return String(url||'').match(/\/(?:dp|gp\/product)\/([A-Z0-9]{10})(?:[/?#]|$)/i)?.[1]?.toUpperCase()||''}
function pmAdReferences(){
 const a=promotionState().ads,list=pickedRefs().filter(r=>channelReferenceURL(r.url));
 const candidates=a.archive&&sameProduct()&&S.site==='US'?[...list,...B.refs]:list;
 const byId=new Map();for(const r of candidates){const id=pmAsin(r.url);if(id&&!byId.has(id))byId.set(id,{...r,asin:id})}
 return [...byId.values()];
}
function pmTokens(v){return [...new Set(String(v||'').split(/[\n,，;；]+/).map(x=>x.trim()).filter(Boolean))]}
function pmAmazonTargets(a){
 if(a.target==='auto')return pmNote('由 Amazon 根据商品资料和买家搜索匹配流量。投后可用搜索词报告挑选手动定向目标。');
 if(a.target==='keyword')return pmField('ads','keywords','关键词（每行一项）',{rows:4,attrs:'required'})+pmActions(button('pm-ad-terms','带入商品词建议','minor'));
 const refs=pmAdReferences();
 const cards=refs.map(r=>'<label class="pm-choice"><input type="checkbox" data-pm-pick="targets" value="'+h(r.asin)+'" '+(a.targets.includes(r.asin)?'checked':'')+'><span><strong>'+h([r.brand,r.short||r.title].filter(Boolean).join(' · '))+'</strong><small>'+h(r.asin)+'</small></span></label>').join('');
 return pmNote(refs.length?'勾选要投放的同类商品，也可以自行输入 ASIN。':'可使用「货源与成本」中已选的本站竞品，也可以自行输入同类商品的 ASIN。')+
 cards+(sameProduct()&&S.site==='US'&&!a.archive?pmActions(button('pm-ad-refs','查看已存的 10 款双肩包','quiet')):'')+
 pmField('ads','manual','补充竞品 ASIN（每行一项）',{rows:2});
}
function pmMediaOptions(start){
 const p=promotionState(),a=p.ads,c=p.creators,list=[];
 if(sameProduct())list.push({id:'own-film',name:'自有竖版样片',info:'20 秒 · 商家素材，投放前需挂商品并核验账户权限',eligible:true});
 if(pmTikTokPost(a.ownUrl))list.push({id:'own-post',name:'自营账号帖子',url:a.ownUrl,info:'商家填写 · 后台确认帖子和商品绑定',eligible:true});
 if(pmIsNamed(c.type))for(const r of pmSelectedCreators()){
  const d=pmDelivery(c,r.id),eligible=pmDeliveryAllowed(d,start);
  const label=d.stage!=='已发布'?'待交付':d.right!=='已授权'?d.right:!d.until?'待填授权期限':d.until<([start,promoDate()].sort().at(-1))?'授权未覆盖投放日期':!eligible?'待补作品链接':'授权至 '+d.until;
  list.push({id:r.id,name:r.name,url:d.url,info:label,eligible});
 }
 return list;
}
function pmMediaSection(a){
 const options=pmMediaOptions(a.start);
 const list=options.map(m=>'<label class="pm-choice '+(m.eligible?'':'pm-unavailable')+'"><input type="checkbox" data-pm-pick="media" value="'+h(m.id)+'" '+(a.media.includes(m.id)&&m.eligible?'checked ':'')+(m.eligible?'':'disabled')+'><span><strong>'+h(m.name)+'</strong><span>'+h(m.info)+'</span></span></label>').join('');
 return pmSection('备选广告素材',pmField('ads','ownUrl','自营 TikTok 帖子（可选）',{type:'url',placeholder:'https://www.tiktok.com/@…/video/…'})+
 pmActions(button('pm-ad-post','带入自营帖子','minor'))+list+pmNote('只勾这次准备使用的素材，也可以先准备商品卡。GMV Max 在实际后台从合资格素材中优化投放。')+pmActions(button('pm-tab','查看达人交付与授权','minor',attr('id','creators')),...(sameProduct()?[button('pm-ad-play','看自有竖版片','minor')]:[])));
}
function pmFeatureVideo(){
 if(isTikTok()||S.site!=='US')return '';
 return '<details class="pm-fold"><summary>准备商品功能视频（可选）</summary>'+pmField('ads','featureVideo','在广告草稿中附上视频要求',{choices:[['','跳过'],['brief','附上剪辑要求']]})+
 pmNote('每条至少 7 秒，围绕一个能看清的商品功能。横版可用 16:9，Amazon 会移除音轨。最终规格和开放资格以广告后台为准。')+
 (sameProduct()?pmActions(button('pm-ad-play','看已有商品页样片','minor')):'')+promoLinkDoc('amazonVideo','功能视频规范')+'</details>';
}
function pmAds(){
 const a=promotionState().ads;
 if(a.view==='result'&&a.result)return pmAdResult(a);
 const tt=isTikTok(),currency=SITES[S.site].cash;
 const fields=[pmField('ads','name','活动名称',{placeholder:promoCampaignName(),wide:true}),pmField('ads','daily','日预算（'+currency+'）',{type:'number',attrs:'min=".01" step=".01" required'}),
  tt?pmField('ads','roi','目标 ROI（倍）',{type:'number',attrs:'min=".01" step=".01" required'}):pmField('ads','bid','默认点击出价（'+currency+'）',{type:'number',attrs:'min=".01" step=".01" required'}),
  pmField('ads','start','开始日期',{type:'date',attrs:'required'}),...(tt?[]:[pmField('ads','end','结束日期（可选）',{type:'date'})])];
 const targeting=tt?pmMediaSection(a):pmSection('定向',pmField('ads','target','投放方式',{choices:[['auto','自动定向'],['keyword','手动 · 关键词'],['product','手动 · 同类商品 ASIN']]})+pmAmazonTargets(a));
 return pmProduct()+pmSection(tt?'Product GMV Max':'Sponsored Products',pmGrid(fields),promoLinkDoc(tt?'gmv':'amazonAds','平台设置说明'))+targeting+pmFeatureVideo()+pmShared()+pmPrompt('ads')+promoTaskControls('ads',a.result?'更新投放草稿':'生成投放草稿');
}
function promoCampaignName(){return [S.f.brand||S.f.name,isTikTok()?'GMV Max':'Sponsored Products',S.site].join(' · ')}
function pmCampaignTerms(a){
 const eng=localeBase()!=='de';
 if(sameProduct())return eng?['everyday backpack','canvas daypack','backpack with side pocket']:['Alltagsrucksack','Rucksack aus Canvas','Rucksack mit Seitentasche'];
 return [noun(),fval('style'),[fval('material'),noun()].filter(Boolean).join(' ')].filter(Boolean);
}
async function pmMakeAds(p){
 const a=p.ads,tt=isTikTok(),start=a.start;
 if(!tt&&a.end&&a.end<start)throw Error('结束日期应在开始日期当天或之后。');
 let selected=[],media=[],kind='Product GMV Max';
 if(tt){
  if(a.ownUrl&&!pmTikTokPost(a.ownUrl))throw Error('请填写有效的 HTTPS TikTok 视频帖子链接。');
  media=pmMediaOptions(start).filter(x=>x.eligible&&a.media.includes(x.id));
 }else{
  kind={auto:'自动定向',keyword:'手动关键词',product:'手动商品定向'}[a.target];
  if(a.target==='product'){
   const manual=pmTokens(a.manual.toUpperCase());
   if(manual.some(id=>!/^([A-Z0-9]{10})$/.test(id)))throw Error('每个竞品 ASIN 应为 10 位字母或数字。');
   selected=[...new Set([...pmAdReferences().filter(r=>a.targets.includes(r.asin)).map(r=>r.asin),...manual])];
   if(!selected.length)throw Error('请勾选至少一款商品，或填入一个竞品 ASIN。');
  }
  if(a.target==='keyword'){selected=pmTokens(a.keywords);if(!selected.length)throw Error('请至少填入一个关键词。')}
 }
 const rows=[['平台',marketLabel()],['活动',a.name.trim()||promoCampaignName()],['商品',promoLabel()],['自己的商品标识',p.shared.productId||S.f.sku||'待补'],['起始日期',start],...(!tt&&a.end?[['结束日期',a.end]]:[]),['日预算',promoMoney(Number(a.daily))],[tt?'目标 ROI':'默认点击出价',tt?a.roi+'×':promoMoney(Number(a.bid))],['投放方式',kind]];
 if(selected.length)rows.push(['定向目标',selected.join('、')]);
 if(!tt&&S.site==='US'&&a.featureVideo==='brief')rows.push(['商品功能视频剪辑要求','选一个有实物画面支持的功能。剪一段至少 7 秒的 16:9 横片，确保静音也能看懂；导出无叠加字幕的 MP4 或 MOV，另填该功能标题。']);
 const unit=pmMargin(),de=localeBase()==='de';
 if(unit!==null)rows.push(['每单可用推广费（扣佣金前）',promoMoney(unit)]);
 let note=tt?(de?'Prüfe im Shop die Videoautorisierungen. Vergleiche die gemeldeten Verkäufe mit dem organischen Ausgangsniveau.':'Verify the available videos in the shop. Compare reported sales against the organic baseline.'):
 (de?'Prüfe die Suchbegriffe, Klickkosten und zugeordneten Bestellungen.':'Review search terms, click costs and attributed orders before adjusting bids.');
 if(mode==='live'){
  const out=await live('promotionNotes',a.prompt,context({settings:rows,assets:media.map(x=>x.name),audience:p.shared.audience}));
  if(typeof out.note!=='string'||!out.note.trim())throw Error('GPT 未返回投放说明。');note=out.note;
 }
 a.result={rows,media,note,request:a.prompt,start,tt,scope:p.shared.audience};a.origin=mode==='live'?'实时 GPT':'离线草稿';
}
function pmCurrentMedia(result){
 const valid=pmMediaOptions(result.start);
 return result.media.map(item=>{const current=valid.find(m=>m.id===item.id&&(!item.url||m.url===item.url));return {...item,eligible:Boolean(current?.eligible),info:current?.info||'当前授权或作品已变更'}});
}
function pmAdResult(a){
 const r=a.result,tt=r.tt;
 const media=tt?pmCurrentMedia(r):[];
 let assets='';
 if(tt)assets=pmSection('可用于此草稿的素材',media.length?'<ul class="pm-lines">'+media.map(m=>'<li class="'+(m.eligible?'':'pm-unavailable')+'"><strong>'+h(m.name)+'</strong> '+h(m.eligible?m.info:'已排除 · '+m.info)+'</li>').join('')+'</ul>':pmNote('商品卡与后台合资格的自动素材。'));
 const readiness=tt?'后台入口　TikTok Ads Manager → GMV Max → 选择店铺 → Create GMV Max ads → Promote products。先确认广告账户获得店铺授权，商品可售，并核对素材使用权。':'后台入口　Amazon Ads → Campaign Manager → Create campaign → Sponsored Products。核对自己的 ASIN、库存和出价。卖家 SKU 可用于草稿识别。';
 return pmResultBar('ads','广告草稿')+pmSection('投放设置',pmSummary(r.rows)+pmNote(readiness))+assets+pmSection('投后要看什么',pmResultField('ads','note','复盘说明（可编辑）',r.note,3)+(tt?pmNote('GMV Max 报表包括推广商品在活动期间的自然成交。退款、佣金和广告消耗应另外对账。')+promoLinkDoc('gmvReport','归因口径'):'') )+pmActions(button('pm-tab','进入数据复盘','quiet',attr('id','reports')+' data-report-kind="ads"'));
}
function pmExportAds(){
 const r=promotionState().ads.result;if(!r)return;
 const lines=r.rows.map(([k,v])=>k+'　'+v);
 if(r.tt){lines.push('','## 拟用素材','');const media=pmCurrentMedia(r).filter(m=>m.eligible);lines.push(...(media.length?media.map(m=>[m.name,m.info,m.url].filter(Boolean).join(' · ')):['商品卡 / 后台合资格的自动素材']),'授权范围与有效期以平台为准。')}
 lines.push('','目标买家　'+(r.scope||'待补'),'投后复盘　'+r.note,'原始要求　'+r.request);pmExport('广告活动草稿',lines);
}
function pmAdAction(act){
 const a=promotionState().ads;
 if(act==='pm-ad-post'){if(!pmTikTokPost(a.ownUrl)){pmError('请先填入有效的 TikTok 视频帖子链接。');return}a.media=pmChangeSet(a.media,'own-post',true);flash=''}
 if(act==='pm-ad-play'){modal(isTikTok()?'自有竖版样片':'商品页横版样片',player());keepVideo();return}
 if(act==='pm-ad-refs')a.archive=true;
 if(act==='pm-ad-terms')a.keywords=[...new Set([...pmTokens(a.keywords),...pmCampaignTerms(a)])].join('\n');
 save();promoRender();
}

function pmReportColumns(kind){
 if(usesPlan())return P140.columns(kind);
 const content=kind==='content',tt=isTikTok();
 return [
  ['label',content?'内容标题':tt?'商品名称':'搜索词',true],
  ['views',content?'观看量':'展示量',content],
  ['clicks',content?'商品点击':'点击量',content||!tt],
  ['spend','花费',!content],['orders','订单',true],
  ['sales',tt?'成交额':'归因销售额',!content]
 ];
}
const pmAliases={
 label:['达人','达人名称','达人账号','创作者','creator','creator name','广告目标','推广商品','内容标题','商品名称','商品','搜索词','客户搜索词','顾客搜索词','customer search term','search term','video name','video title','content title','post title','product name','title','asin','sku'],
 views:['展示量','展示次数','曝光量','观看量','播放量','impressions','views','video views','product impressions'],
 clicks:['商品点击','点击量','点击次数','clicks','product clicks','destination clicks'],
 spend:['合作成本','含佣合作费','广告费','花费','支出','消耗','广告费','spend','cost','total cost','amount spent'],
 orders:['订单','订单数','购买量','orders','total orders','purchases','sku orders','orders (sku)','attributed orders'],
 sales:['活动期成交额','归因销售额','成交额','销售额','总收入','sales','total sales','attributed sales','gmv','gross revenue','total gross revenue']
};
function pmSplitCSV(text){
 const src=text.replace(/^\uFEFF/,'').trim(),first=src.split(/\r?\n/,1)[0];
 const delimiter=[',',';','\t'].sort((a,b)=>first.split(b).length-first.split(a).length)[0];
 const grid=[];let row=[],cell='',quoted=false;
 for(let i=0;i<src.length;i++){
  const ch=src[i];
  if(ch==='"'){if(quoted&&src[i+1]==='"'){cell+='"';i++}else quoted=!quoted}
  else if(!quoted&&ch===delimiter){row.push(cell.trim());cell=''}
  else if(!quoted&&(ch==='\r'||ch==='\n')){if(ch==='\r'&&src[i+1]==='\n')i++;row.push(cell.trim());if(row.some(Boolean))grid.push(row);row=[];cell=''}
  else cell+=ch;
 }
 if(quoted)throw Error('CSV 有一处引号没有闭合。');
 row.push(cell.trim());if(row.some(Boolean))grid.push(row);
 return {grid,delimiter};
}
function pmMetric(value,delimiter){
 let s=String(value??'').trim();if(!s||s==='—'||s==='-')return null;
 s=s.replace(/^\s*(?:USD|GBP|EUR)\s*|\s*(?:USD|GBP|EUR)\s*$/gi,'').replace(/[$€£\s]/g,'');
 if(delimiter!==','&&/^-?\d{1,3}(?:\.\d{3})*,\d{1,2}$|^-?\d+,\d{1,2}$/.test(s))s=s.replace(/\./g,'').replace(',','.');
 else if(/^-?\d{1,3}(,\d{3})+(?:\.\d+)?$/.test(s))s=s.replace(/,/g,'');
 if(!/^-?\d+(?:\.\d+)?$/.test(s)||!Number.isFinite(Number(s)))throw Error('数字格式无法识别：'+value);
 return Number(s);
}
function pmHeader(x){
 return String(x).toLowerCase().replace(/^\d+\s*[- ]?day[s]?\s*/,'').replace(/(?:usd|gbp|eur)|[\s()（）#_$€£–-]/g,'');
}
function pmParseReport(text,kind){
 const {grid,delimiter}=pmSplitCSV(text);if(grid.length<2)throw Error('至少需要一行表头和一行数据。');
 const columns=pmReportColumns(kind),header=grid[0].map(pmHeader),indexes={};
 for(const [key,title,required] of columns){
  const aliases=pmAliases[key].map(pmHeader);indexes[key]=header.findIndex(x=>aliases.includes(x));
  if(required&&indexes[key]<0)throw Error('缺少「'+title+'」列。可下载模板核对表头。');
 }
 const groups=new Map();
 for(let i=1;i<grid.length;i++){
  const row=grid[i],label=row[indexes.label]?.trim();if(!label||/^(grand total|total|合计|总计)$/i.test(label))continue;
  const output=groups.get(label)||{label};
  for(const [key,title,required] of columns.slice(1)){
   let n;
   try{n=pmMetric(row[indexes[key]],delimiter)}catch{throw Error('第 '+(i+1)+' 行「'+title+'」不是有效数字。')}
   if(required&&n===null)throw Error('第 '+(i+1)+' 行缺少「'+title+'」数值。');
   if(n!==null&&(['views','clicks','orders'].includes(key)&&!Number.isInteger(n)||key!=='sales'&&n<0))throw Error('第 '+(i+1)+' 行「'+title+'」数值不适用。');
   if(n!==null)output[key]=(output[key]||0)+n;else output[key]??=null;
  }
  groups.set(label,output);
 }
 if(!groups.size)throw Error('没有可读取的明细行。');
 if(groups.size>500)throw Error('每份报表最多支持 500 个不同的明细项目，请按活动或日期筛选后导入。');
 return [...groups.values()];
}
async function pmReadReport(file){
 if(file.size>3*1024*1024){pmError('请按日期或活动筛选到 3 MB 以内再导入。');return}
 const p=promotionState(),kind=p.reports.kind;
 try{const rows=pmParseReport(await file.text(),kind);p.reports.sets[kind]={rows,source:'CSV · '+file.name};flash='';if(!usesPlan())save();promoRender()}
 catch(e){pmError(e.message||'无法读取文件。')}
}
const pmLedgerLabels={receipts:'这批订单的商品实收（退款前）',refunds:'已退款金额',commission:'达人佣金',fixed:'固定合作费与寄样成本',costs:'货品、履约、平台费及其他成本'};
function pmLedgerTotal(ledger,spend){
 const values=Object.keys(pmLedgerLabels).map(k=>promoNum(ledger[k]));
 if(!Number.isFinite(spend)||values.some(x=>x===null||x<0))return '待补齐金额';
 const [receipts,refunds,commission,fixed,costs]=values;
 return promoMoney(receipts-refunds-commission-fixed-costs-spend);
}
function pmLedger(set,spend){
 const ledger=set.ledger||{};
 const fields=Object.entries(pmLedgerLabels).map(([key,label])=>field(label,input(attr('pm-ledger',key)+' min="0" step=".01"',ledger[key]??'','无此项填 0','number')));
 return '<details class="pm-fold"><summary>核对这批订单的利润</summary>'+pmNote('用同一批商品、同一期间的结算数据填表。实收扣除退款、佣金、合作与寄样、订单成本和广告费后得到本期利润；其中也包含自然订单。金额单位为 '+SITES[S.site].cash+'。')+pmGrid(fields)+
 '<div class="pm-ledger-result"><span>报表广告费　'+h(promoMoney(spend))+'</span><span>扣除上述成本后的利润　<output id="pmLedgerProfit" '+attr('spend',spend)+'>'+h(pmLedgerTotal(ledger,spend))+'</output></span></div></details>';
}
function pmLedgerInput(el){
 const set=promotionState().reports.sets.ads,total=$('#pmLedgerProfit'),key=el.dataset.pmLedger;
 if(!set||!total||!Object.hasOwn(pmLedgerLabels,key))return;
 set.ledger??={};set.ledger[key]=el.value;
 total.textContent=pmLedgerTotal(set.ledger,promoNum(total.dataset.spend));soon();
}
function pmReports(){
 const r=promotionState().reports,k=r.kind,content=k==='content',tt=isTikTok(),set=r.sets[k];
 const choose=pmField('reports','kind','报表类型',{choices:[['ads',tt?'Product GMV Max 活动报表':'Sponsored Products 搜索词报告'],['content',tt?'自营内容表现':'站外内容与引流表现']]});
 const tools=pmActions('<label class="file-action">导入 CSV<input type="file" class="visually-hidden" id="pmReportFile" accept=".csv,.tsv,text/csv"></label>',button('pm-rp-template','下载 CSV 模板','minor'));
 const help=content?'每条内容记录观看、商品点击和订单。可从表现值得追问的选题继续排下一周。':tt?'GMV Max 的成交额含活动期所选商品的自然成交。报表 ROI 不能直接衡量广告新增利润。':'按搜索词查看花费和归因订单。ACoS = 广告花费 ÷ 广告归因销售额。';
 const input=pmSection('选择数据',choose+tools+pmNote(help));
 if(!set||set.source==='模拟数据 · 首周示例')return input+pmNote('下载模板并按列填写数据，再导入 CSV 查看表现和调整建议。');
 const sums=Object.fromEntries(['views','clicks','spend','orders','sales'].map(key=>{const vals=set.rows.map(x=>x[key]).filter(Number.isFinite);return [key,vals.length?vals.reduce((a,b)=>a+b,0):null]}));
 const ratio=(a,b,percent=false)=>Number.isFinite(a)&&b>0?(percent?(a/b*100).toFixed(1)+'%':(a/b).toFixed(2)+'×'):'—';
 const stats=content?[['观看',sums.views],['商品点击',sums.clicks],['订单',sums.orders]]:[['广告费',promoMoney(sums.spend)],[tt?'活动期成交额':'归因销售额',promoMoney(sums.sales)],[tt?'报表 ROI':'ACoS',tt?ratio(sums.sales,sums.spend):ratio(sums.spend,sums.sales,true)]];
 const cols=pmReportColumns(k).filter(([key])=>set.rows.some(x=>x[key]!=null));
 const table='<div class="pm-scroll"><table class="pm-report"><thead><tr>'+cols.map(([,title])=>'<th scope="col">'+h(title)+'</th>').join('')+'<th scope="col">下一步</th></tr></thead><tbody>'+set.rows.map((row,i)=>{
  const decision=content?button('pm-rp-topic','加入下周选题','minor',attr('i',i)):tt?'与同商品日常成交、佣金和退款对账。':row.orders===0&&row.spend>0?'花费暂无归因订单，核对搜索意图与详情页。':row.orders>0?'已有归因订单，结合单笔利润复核出价。':'继续积累数据。';
  return '<tr>'+cols.map(([key])=>'<td>'+h(['spend','sales'].includes(key)?promoMoney(row[key]):row[key]??'—')+'</td>').join('')+'<td>'+decision+'</td></tr>';
 }).join('')+'</tbody></table></div>';
 return input+pmSection('表现明细',pmSummary(stats)+table+(tt&&!content?pmLedger(set,sums.spend):''),'<span class="small">'+h(set.source)+'</span>');
}
function pmReportAction(act,el){
 if(usesPlan())return P140.reportAction(act,el);
 const p=promotionState(),r=p.reports,kind=r.kind;
 if(act==='pm-rp-template'){const cols=pmReportColumns(kind);pmDownload('\uFEFF'+cols.map(c=>c[1]).join(',')+'\r\n',platformName()+'-'+(kind==='ads'?'广告':'内容')+'报表模板.csv','text/csv;charset=utf-8')}
 if(act==='pm-rp-topic'){const topic=r.sets.content?.rows[Number(el.dataset.i)]?.label;if(topic){p.calendar.focus=topic;p.calendar.view='setup';p.calendar.start=promoDate(7,p.calendar.entries?.[0]?.date||promoDate());promoGo('calendar')}}
}

const smallScreen=matchMedia('(max-width: 900px)');
function updateProductName(){
 if(case25()){$('#productName').textContent=case25().brand||case25().asin;$('#productName').title=S.f.name;return}
 const title=S.f.name.trim()||(readyCategory()?channelProductName():'新商品');
 $('#productName').textContent=title;
 $('#productName').title=title;
}
function navigationDrawer(open){
 const visible=smallScreen.matches&&open;
 $('#studioNav').classList.toggle('is-open',visible);
 $('#studioNav').inert=smallScreen.matches&&!visible;
 $('#showNav').setAttribute('aria-expanded',String(visible));
 $('#main').inert=visible;
 const reset=$('#newDemo');
 if(smallScreen.matches&&!visible)$('.stage-context').append(reset);
 else $('.rail-bottom').prepend(reset);
 $('#navShade').hidden=!visible;
 document.body.classList.toggle('nav-open',visible);
 if(visible){
  $('#hideNav').focus({preventScroll:true});
  const nav=$('#steps'),current=nav.querySelector('[aria-current]');
  if(nav.scrollHeight<=nav.clientHeight+1||current?.dataset.i==='0')nav.scrollTop=0;
  else current?.scrollIntoView({block:'nearest'});
 }
}
function closeNavigation(){navigationDrawer(false)}
smallScreen.addEventListener('change',closeNavigation);
document.addEventListener('keydown',event=>{
 if(event.key==='Escape'&&document.body.classList.contains('nav-open')){
  closeNavigation();$('#showNav').focus();
 }
});
function focusWorkspace(){
 closeNavigation();
 window.scrollTo({top:0,behavior:'instant'});
 $('#heading').focus({preventScroll:true});
}
function stepStatus(d,i){
 if(case25())return i===5||i===6?F31.status(i):i>=2&&i<=4?W130.shortcut(i):d.done.includes(i)?'已完成':'';
 if(d.stale.includes(i))return '待复核';
 if(i===3&&d.skippedPhotos&&!d.gallery?.length||i===4&&!d.aplusOn||i===6&&d.video==='skip')return '已跳过';
 const key=generationKey(i);
 if(key&&d.ranPrompts?.[key]!==undefined&&d.ranPrompts[key]!==d.prompts[key])return '待更新';
 if(i===3&&!d.gallery?.length||i===4&&!d.aplus?.length||i===0&&!promoReady())return '';
 return d.done.includes(i)?'已完成':'';
}
function listingIndex(d,promoting){
 const steps=stepsForChannel();
 return listingStages.map((i,position)=>{
  const [label]=steps[i];
  const current=!promoting&&i===d.stage;
  const status=stepStatus(d,i);
  const done=status==='已完成';
  const flag=done?'<span class="step-tick" aria-label="已完成">✓</span>':status?'<span class="step-state">'+status+'</span>':'';
  return '<button type="button" data-act="nav" data-i="'+i+'" class="step'+(done?' done':'')+'"'+(current?' aria-current="step"':'')+'><span class="step-num">'+String(position+1).padStart(2,'0')+'</span>'+h(label)+flag+'</button>';
 }).join('');
}
let lastListing='',lastPromotion='';
function renderIndex(){
 const d=D(),promoting=inPromotion(),tab=activePromoTab();
 const listing=listingIndex(d,promoting);
 const promotion=Object.entries(promoTabs).map(([id,label])=>button('pm-tab',case25()&&id==='calendar'?(isTikTok()?'自营账号运营':'站外账号运营'):label,'step',attr('id',id)+(promoting&&id===tab?' aria-current="page"':''))).join('');
 const current=promoting?'p-'+tab:'s-'+d.stage;
 const nav=$('#steps'),changed=nav.dataset.current!==current;
 if(lastListing!==listing){$('#listingSteps').innerHTML=listing;lastListing=listing}
 if(lastPromotion!==promotion){$('#promotionSteps').innerHTML=promotion;lastPromotion=promotion}
 if(changed){
  nav.dataset.current=current;
  $(promoting?'#promotionGroup':'#listingGroup').open=true;
  const item=nav.querySelector('[aria-current]');
  if(item){
   const box=nav.getBoundingClientRect(),row=item.getBoundingClientRect();
   if(row.bottom>box.bottom)nav.scrollTop+=row.bottom-box.bottom+5;
   if(row.top<box.top)nav.scrollTop-=box.top-row.top+5;
  }
 }
}
function nav(){
 const d=D(),promoting=inPromotion(),steps=stepsForChannel();
 document.body.dataset.channel=S.channel;
 document.body.classList.toggle('in-promotion',promoting);
 updateProductName();
 $('#newDemo').disabled=busy;
 $('#productSelect').disabled=busy;
 for(const el of document.querySelectorAll('[data-act="platform"]')){
  el.setAttribute('aria-pressed',String(el.dataset.id===S.channel));el.disabled=busy;
 }
 $('#sideDraft').textContent=SITES[S.site].name+' · '+draftLang();
 $('#modeLabel').textContent=promoting?'':mode==='live'?'实时 GPT':'离线演示';
 $('#count').textContent=platformName()+' / '+(promoting?'商品推广':'商品上架');
 $('#work').classList.toggle('final-wrap',!promoting&&d.stage===7);
 const photo=promoClipPhoto();
 const thumb=$('#productThumb');
 if(thumb.dataset.photo!==photo){
  thumb.dataset.photo=photo;
  thumb.innerHTML=photo?pic(photo,'','当前商品',true):'';
 }
 renderIndex();
 if(promoting){promotionNav();if(usesPlan())P140.header();return}
 $('#heading').textContent=steps[d.stage][0];
 $('#intro').textContent=steps[d.stage][1];
 $('#back').disabled=d.stage===0||busy;
 $('#primary').textContent=nextLabel();
 $('#primary').disabled=busy;
 $('#footstep').textContent='步骤 '+(listingStages.indexOf(d.stage)+1)+' / '+listingStages.length;
 if(case25())sync25();
}
function missingRequirement(){
 const d=D();
 if(!inPromotion()&&d.stage===7&&hasDraftInput(S))return null;
 if(!promoReady())return {step:0,title:'先补充商品信息',body:!readyCategory()?'选择商品类目并填写商品名称，其他步骤就能使用这份资料。':'填好商品名称后就能使用这份资料。',action:'填写商品信息'};
 if(inPromotion())return null;
 const needsPhotos=d.stage===3||d.stage===4&&d.aplusOn;
 if(needsPhotos&&!allOwnImages().length&&!d.aplus?.some(m=>m.image&&src(m.image))){
  return {step:0,title:'需要商品照片',body:'上传实拍图后，可用于选图和制作详情图文。',action:'上传商品照片',skip:true};
 }
 if(d.stage===6&&wantsSampleVideo()&&!d.story?.length&&d.video!=='use'){
  return {step:5,title:'先准备视频分镜',body:'确认镜头顺序和展示动作后，再预览示例成片。',action:'准备视频分镜',skip:true};
 }
 return null;
}
function prerequisitePage(need){
 const skip=need.skip?button('skipListing','跳过此步','minor'):'';
 const action=button('requirement',need.action,'primary');
 const demo=need.step===0&&!need.skip&&!S.f.name.trim()?exampleCard():'';
 return '<div class="prerequisite"><div><h2>'+h(need.title)+'</h2><p>'+h(need.body)+'</p><div class="row">'+action+skip+'</div></div>'+demo+'</div>';
}
function openRequirement(){
 const need=missingRequirement();if(!need)return;
 go(need.step);
 if(need.step===0){
  const field=need.skip?$('#droptarget'):!readyCategory()?(isTikTok()?$('#ttLeaf'):$('#typeSearch')):$('[data-f="name"]');
  field?.focus();
 }
}
function go(n){
 if(n===1)n=0;
 if(busy||!listingStages.includes(n))return;
 setPromoWorkspace(false);
 D().stage=n;flash='';viewMedia='';showAll=false;ttPreviewTab='product';save();render();focusWorkspace();
}
function prepareCompetitors(){
 const d=D();
 if(case25())return available25();
 if(d.researchSource==='live')return;
 const archive=isTikTok()?(ttBag()?B.ttRefs:[]):(S.type==='BACKPACK'?B.refs:[]);
 if(!window.FCCompetitorModel.missing(archive,d.refs))return;
 d.refs=window.FCCompetitorModel.restore(archive,d.refs,S.channel);
 if(archive.length)d.researchSource='sample';
 save();
}
function render(){
 if(D().stage===1)D().stage=0;
 queueMicrotask(fcSync);document.body.classList.toggle('is-catalog',!!case25());if(case25())return render25();
 if(inPromotion()&&usesPlan())return P140.display();
 const d=D(),promotion=inPromotion(),st=d.stage;
 nav();
 $('#pageTools').replaceChildren();
 const need=promotion||st>0?missingRequirement():null;
 $('.actions').hidden=promotion||Boolean(need);
 const notice=flash?'<div role="alert" class="notice warn">'+h(flash)+'</div>':'';
 $('#notice').innerHTML=notice+(!promotion&&!need&&d.stale.includes(st)?'<div class="notice warn">商品资料或参考款式有改动，请复核本步内容。 '+button('reviewed','已复核','linkbtn')+'</div>':'');
 if(need){$('#body').innerHTML=prerequisitePage(need);return}
 if(promotion){
  $('#body').innerHTML=promotionPage();
  const result=$('#body .pm-result-bar');
  if(result)$('#pageTools').append(result);
 }else{
  const pages=isTikTok()?[ttFactsPage,null,copyPage,galleryPage,aplusPage,storyPage,ttVideoPage,previewPage]:[factsPage,null,copyPage,galleryPage,aplusPage,storyPage,videoPage,previewPage];
  $('#body').innerHTML=st===0&&S.sample&&S.site==='US'?facts25(null):pages[st]();
  if(st===7&&promoReady())$('#pageTools').innerHTML=button('pm-open','推广这件商品','quiet');
 }
 keepVideo();
}

function exampleProduct(){
 const product=blank();
 product.channel=S.channel;
 product.markets={...S.markets,[S.channel]:{site:S.site,lang:S.lang}};
 product.type='BACKPACK';
 product.tiktok.leaf='601446';
 product.sample=true;
 Object.assign(product.f,factsExample);
 product.features=Object.keys(featureNames);
 product.photos=[...samplePhotoIds];
 product.attrs={'Closure Type':'Zipper','Item Type Name':'Daypack','Backpack Design':'Daypack Backpack','Color Map':'Green','Outer Material':'Canvas','Strap Type':'Adjustable'};
 product.exampleFields=['brand','size','weight','material','sku','price','stock'];
 return product;
}
function seedExampleChannel(channel){
 S.channel=channel;
 const market=S.markets[channel];
 S.site=isTikTok()?'US':market?.site||'US';
 S.lang=market?.lang||SITES[S.site].lang;
 Object.assign(offer(),{price:S.site==='US'?'39.00':S.site==='UK'?'32.00':'36.00',stock:'40'});
 if(isTikTok()){
  ttSeedExample();ttValues().seeded=true;
 }
 D().imgRef='p03';
}
async function prepareExamplePromotion(){
 if(usesPlan()){P140.state();return}
 const p=promotionState();
 if(pmIsNamed(p.creators.type)){
  p.creators.usage='拟在店铺广告中使用 30 天，剪辑权另行确认。';
 }
 if(!pmIsNamed(p.creators.type)||pmSelectedCreators().length)await pmMakeCreators(p);
 if(isTikTok()){
  p.ads.media=['own-film'];
 }else{
  const targets=pmAdReferences().slice(0,2);
  if(targets.length){
   p.ads.target='product';p.ads.targets=targets.map(r=>r.asin);
  }else{
   p.ads.target='keyword';p.ads.keywords=pmCampaignTerms().join('\n');
  }
 }
 await pmMakeAds(p);
 p.calendar.position='给通勤者演示随身物品怎样收纳和取用。';
 await pmMakeCalendar(p);
 for(const task of [p.ads,p.calendar])task.view='result';
 p.creators.view=p.creators.result?'result':'setup';
}
async function prepareCompleteExample(){
 const d=D();
 mark(0);
 await buildListingStep(1);
 const useful=d.refs.filter(r=>isTikTok()?r.pictureEvidence?.length:r.video&&r.shots?.length);
 setReferenceSelection(d,(useful.length?useful:d.refs).slice(0,2).map(r=>r.id));
 for(const step of [2,3,4,5])await buildListingStep(step);
 d.video='use';d.videoIntent='use';mark(6);
 d.stage=7;
 await prepareExamplePromotion();
}
async function loadExample(complete){
 if((dirtySave||!persistence)&&hasDraftInput(S)&&!save())throw Error('当前草稿还未保存，请先保留已填写的资料。');
 const previous=S,previousMode=mode,task=activePromoTab(),promotion=inPromotion();
 S=exampleProduct();
 // Build both drafts in memory so a failure cannot replace the merchant's saved product.
 try{
  if(complete)mode='sample';
  for(const channel of [previous.channel==='amazon'?'tiktok':'amazon',previous.channel]){
   seedExampleChannel(channel);
   if(complete)await prepareCompleteExample();
  }
  if(promotion)setPromoTab(task);
 }catch(error){
  S=previous;mode=previousMode;
  throw error;
 }
 // Selecting either demo replaces the same sample. Preserve an unrelated merchant product.
 if(productIdentity(previous)||previous.photos.length||Object.keys(previous.products).length){
  activeDraftKey='';lastSavedSnapshot=null;rememberDraft('');
 }
 viewMedia='';showAll=false;ttPreviewTab='product';flash='';
 const saved=save();
 render();focusWorkspace();
 if(!saved&&flash)toast(flash);
}

function keepView(){
 const opens=[...document.querySelectorAll('#body details')].map((el,i)=>el.open?i:-1).filter(i=>i>=0);
 render();const all=document.querySelectorAll('#body details');for(const i of opens)if(all[i])all[i].open=true;
}
function move(list,i,j){if(i<0||j<0||i>=list.length||j>=list.length||i===j)return;list.splice(j,0,list.splice(i,1)[0])}
function consent(title,msg,act){modal(title,`<div class="stack"><p>${h(msg)}</p><div class="row">${button('close','取消','quiet')}${button(act,'确认','primary')}</div></div>`)}
function archiveCandidates(records,prompt){
 const match=[...String(prompt||'').matchAll(/(?:只看品牌|仅参考品牌|只参考品牌|仅保留品牌|只看|仅参考|仅保留)\s*([a-z0-9][a-z0-9 &.'-]*)/gi)].at(-1);
 if(!match)return records;
 const query=match[1].trim().toLowerCase();
 return records.filter(r=>[r.brand,r.store,r.short,r.title].some(v=>String(v||'').toLowerCase().includes(query)));
}
function setReferenceSelection(d,ids){
 const requested=new Set(ids),previous=d.selected||[];
 const next=(d.refs||[]).filter(r=>requested.has(r.id)).map(r=>r.id);
 d.selected=next;
 d.excludedStoryVideos=(d.excludedStoryVideos||[]).filter(id=>next.includes(id));
 if(next.length===previous.length&&previous.every(id=>next.includes(id)))return;
 d.stale??=[];
 for(const [step,content] of [[2,d.copy],[3,d.photoPlan],[4,d.aplus],[5,d.story]]){
  if(content&&!d.stale.includes(step))d.stale.push(step);
 }
}
function setReferenceCandidates(d,candidates){
 const manual=(d.refs||[]).filter(r=>r.manual);
 const refreshed=candidates.map(candidate=>{
  const i=manual.findIndex(r=>r.id===candidate.id||r.url===candidate.url);
  if(i<0)return candidate;
  const [saved]=manual.splice(i,1);
  return {...candidate,id:saved.id,manual:true,insight:saved.insight||candidate.insight};
 });
 d.refs=refreshed.concat(manual);
 setReferenceSelection(d,d.selected||[]);
}
function normalizeCopy(o){
 if(typeof o.title!=='string'||!Array.isArray(o.bullets)||!(isTikTok()?['highlight','description','search']:['description','search']).every(k=>typeof o[k]==='string'))throw Error('GPT 未返回完整文案，原稿已保留。');
 return {title:o.title,highlight:o.highlight,description:o.description,search:o.search,bullets:o.bullets.filter(x=>typeof x==='string').slice(0,10).map((text,i)=>({text,gloss:String(o.gloss?.bullets?.[i]||''),key:'live'+i,locked:false})),glossTitle:String(o.gloss?.title||''),source:'live'};
}
function mergeCopy(next,old,locks){
 if(!old)return next;
 for(const key of ['title','highlight','description','search'])if(locks[key]){next[key]=old[key];if(key==='title')next.glossTitle=old.glossTitle}
 const pinned=old.bullets.map((b,i)=>({b,i})).filter(({b})=>b.locked);
 for(const {b} of pinned){const idx=next.bullets.findIndex(n=>n.key===b.key);if(idx>=0)next.bullets.splice(idx,1)}
 for(const {b,i} of pinned)next.bullets.splice(Math.min(i,next.bullets.length),0,b);
 return next;
}
function sampleGallery(){
 if(isTikTok())return ttGallery();
 const d=D(),p=d.prompts.gallery,allowed=S.photos.filter(x=>src(x));let ids=allowed.slice(0,6);
 if(sameProduct()){
 const order=['main','p09','p06','p05','p07','p03'];const requests=[['背面','p05'],['侧袋','p07'],['内袋','p09'],['前袋','p06']];
 const m=p.match(/(?:第二张|首张副图|第一张副图|副图优先)[^，。；\n]{0,14}/g)?.at(-1);if(m){const id=requests.find(([k])=>m.includes(k))?.[1];if(id)move(order,order.indexOf(id),1)}
 ids=order.filter(x=>x==='main'||allowed.includes(x));
 }
 return {ids,reasons:Object.fromEntries(ids.map((id,i)=>[id,galleryNotes[id]||(i?'补充商品其他角度。':'先展示商品整体外观。')]))};
}
function makeStory(instructions=''){
 const w=words();
 let shots=storyRows.map(([name,seconds,kind,photo,action,cap,frame,prompt])=>({name,seconds,kind,photo,action,caption:cap?w[cap]:'',frame,prompt}));
 if(/(?:只用|仅用|只保留|全部用)(?:商品|实拍|静态)?(?:原图|照片)|(?:不要|去掉)(?:所有)?AI动作/i.test(instructions.replace(/\s/g,''))){
  shots=shots.filter(s=>s.kind==='photo');
 }
 const opening=[...instructions.matchAll(/(?:先展示|先拍|第一镜(?:头)?|开头(?:展示|拍)?|开场(?:展示|拍)?)\s*([^，。；、\n]{1,30})/g)].at(-1)?.[1];
 if(opening){
  const match=[[/水瓶|放瓶/,'水瓶进入侧袋'],[/拉链|前袋/,'拉开前袋'],[/卡片/,'卡片插入内袋'],[/内袋|主仓/,'打开主仓'],[/提起|拎起/,'拎起并放回'],[/提手/,'顶部提手'],[/肩带|背面/,'背面与肩带'],[/侧袋/,'侧袋位置'],[/正面|全貌|整包/,'整包正面']].find(([pattern])=>pattern.test(opening));
  if(match){const i=shots.findIndex(s=>s.name===match[1]);if(i>0)move(shots,i,0)}
 }
 const count=[...instructions.matchAll(/(?:共|只要|保留|控制在|生成|压缩为|精简到|分成)\s*([1-9一二两三四五六七八九])\s*(?:个)?镜(?:头)?/g)].at(-1)?.[1];
 return count?shots.slice(0,numberWords[count]||Number(count)):shots;
}
function storyVideoCandidates(){
 if(isTikTok())return [];
 return pickedRefs().filter(ref=>safeWeb(ref.video)).map(ref=>{
  // Earlier drafts stored just the first three frames of these same clips.
  const archive=B.refs.find(sample=>sample.video===ref.video);
  return archive?{...ref,shots:archive.shots}:ref;
 }).filter(ref=>ref.shots?.length);
}
function includedStoryVideos(candidates=storyVideoCandidates()){
 const excluded=D().excludedStoryVideos||[];
 return candidates.filter(ref=>!excluded.includes(ref.id));
}
function storyVideosChanged(){
 const d=D();
 if(!d.story||isTikTok())return false;
 const previous=d.storyVideoIds||[],current=includedStoryVideos();
 return previous.length!==current.length||current.some(ref=>!previous.includes(ref.id));
}
const framingDirections={
 overall:[[/全貌|全身/,'用全景完整展示商品轮廓，在画面边缘留一点空间。'],[/场景中景|场景远景/,'用中远景交代商品与周围环境的位置关系。']],
 detail:[[/俯拍|俯视|斜俯/,'从上方取景，同时拍到这处细节和它在商品上的位置。'],[/特写|近景/,'从商品全貌切到这处细节，让它占据画面中心。']]
};
function referenceDirection(ref,shot,index,useDemo){
 if(useDemo){
  const source=ref.shots.find(s=>s.demoShot===shot.name&&s.direction);
  return source&&{ref,source,direction:source.direction};
 }
 for(const [test,direction] of framingDirections[index===0?'overall':'detail']){
  const source=ref.shots.find(s=>test.test(s.name));
  if(source)return {ref,source,direction};
 }
}
function applyStoryDirections(plan,videos){
 const uses=new Map();
 const demo=sameProduct();
 for(const [index,shot] of plan.entries()){
  const matches=videos.map(ref=>referenceDirection(ref,shot,index,demo)).filter(Boolean);
  if(!matches.length)continue;
  // For equally applicable directions, prefer a reference used less in this plan.
  matches.sort((a,b)=>(uses.get(a.ref.id)||0)-(uses.get(b.ref.id)||0));
  const {ref,source,direction}=matches[0];
  uses.set(ref.id,(uses.get(ref.id)||0)+1);
  shot.action+=' '+direction;
  if(shot.kind==='ai')shot.prompt+=' '+direction;
  const clipURL=new URL(ref.video);
  if(Number.isFinite(source.start)&&Number.isFinite(source.end))clipURL.hash='t='+source.start+','+source.end;
  shot.reference={id:ref.id,label:[ref.brand,ref.short||ref.title].filter(Boolean).join(' · '),video:clipURL.href,time:source.time,name:source.name};
 }
}
function checkModules(raw,ids){
 if(!Array.isArray(raw.modules)||!raw.modules.length)throw Error('GPT 未返回图文模块，原稿已保留。');
 return raw.modules.slice(0,6).map((m,i)=>{if(typeof m.title!=='string'||typeof m.body!=='string')throw Error(channelAspects()+'格式不完整。');return {role:i===0?'banner':'detail',title:m.title,body:m.body,image:ids.includes(m.image)?m.image:(ids[i]||ids[0]||''),prompt:'根据本模块参考图，保持商品事实，按目标语言改写。',locked:false}});
}
const allOwnImages=()=>[...new Set([...D().gallery,...S.photos,...D().candidates,...(sameProduct()?['scene','main']:[])])].filter(x=>src(x));
function imageInventory(ids){return ids.map((id,i)=>({id,cell:i+1,name:aname(id)}))}
async function buildListingStep(st){
 const d=D(),real=mode==='live';
 if(st===1){
 let candidates;
 if(real){
  const result=await live('research',d.prompts.research,context({references:[]}));
  candidates=(result.items||[]).filter(r=>r.id&&channelReferenceURL(r.url)).slice(0,10).map(r=>({...r,short:r.short||r.title,source:marketLabel(),date:new Date().toLocaleDateString('sv-SE'),rank:null,pictures:[],shots:[],video:''}));
 }else{
  const archive=isTikTok()?(ttBag()?B.ttRefs:[]):(S.type==='BACKPACK'?B.refs:[]);
  candidates=archiveCandidates(archive,d.prompts.research);
 }
 setReferenceCandidates(d,candidates);
 d.researchSource=real?'live':'sample';
 }else if(st===2){
 const next=real?normalizeCopy(await live('copy',d.prompts.copy,context())):isTikTok()?ttCopy(d.prompts.copy):makeCopy(d.prompts.copy);
 d.copy=mergeCopy(next,d.copy,d.locks);d.copySource=sourceLabel();
 }else if(st===3){
 const own=S.photos.filter(id=>src(id));let o;
 if(real&&own.length){const ids=own.slice(0,36);o=await live('gallery',d.prompts.gallery,context({inventory:imageInventory(ids)}),[await contactSheet(ids)]);if(!Array.isArray(o.ids))throw Error('GPT 未返回选图建议。');o.ids=[...new Set(o.ids)].filter(id=>ids.includes(id));if(!o.ids.length)throw Error('GPT 未选中素材库里的有效图片。')}
 else o=sampleGallery();
 d.gallery=isTikTok()?o.ids.slice(0,9):o.ids;d.reasons=o.reasons||{};d.photoPlan=true;
 }else if(st===4){
 const ids=allOwnImages();let next;
 if(real){const visible=ids.slice(0,24);next=checkModules(await live('aplus',d.prompts.aplus,context({inventory:imageInventory(visible)}),visible.length?[await contactSheet(visible)]:[]),visible)}
 else next=isTikTok()?ttModules(d.prompts.aplus):makeModules(d.prompts.aplus);
 (d.aplus||[]).forEach((m,i)=>{if(m.locked){if(i<next.length)next[i]=m;else next.push(m)}});d.aplus=next;d.aplusSource=sourceLabel();
 }else if(st===5){
 const make=isTikTok()?ttStory:sameProduct()?makeStory:generalStory;
 d.story=make(d.prompts.story);
 const videos=includedStoryVideos();
 d.storyVideoIds=videos.map(r=>r.id);
 if(videos.length)applyStoryDirections(d.story,videos);
 d.storyEdited=sameProduct()&&JSON.stringify(d.story)!==JSON.stringify(make(''));
 }
 const key=generationKey(st);if(key){d.ranPrompts??={};d.ranPrompts[key]=d.prompts[key]}mark(st);
}
async function generateStep(){
 const st=D().stage;
 const need=missingRequirement();
 if(need)throw Error(need.body);
 await buildListingStep(st);
 save();render();
 if(st===4)$('#aplusResult')?.scrollIntoView({block:'start',behavior:'instant'});
}
async function genImage(){
 const d=D(),id=d.imgRef&&S.photos.includes(d.imgRef)?d.imgRef:S.photos[0],kind=d.imgType;if(!id||!src(id))throw Error('请先选择一张商品原图。');let candidate=kind;
 if(mode==='live'){const r=await live('image',d.prompts[kind],context({kind}),[src(id)]);if(typeof r.src!=='string'||!r.src.startsWith('data:image/'))throw Error('没有收到图像，请检查请求记录。');candidate=await putAsset(r.src,kind==='main'?'白底主图 · 新稿':'场景图 · 新稿','实时 GPT')}
 else if(!sameProduct()||!samplePhotoIds.includes(id))throw Error('这张自有图片可直接加入相册。根据它绘制全新图片需要连接实时 GPT。');
 if(!d.candidates.includes(candidate))d.candidates.push(candidate);save();keepView();toast('候选图已准备好');
}
function adopt(id){const d=D();if(!src(id)||d.gallery.includes(id))return;
 if(isTikTok()&&d.gallery.length>=9){toast('相册最多 9 张。请先移除一张再添加。');return}
 if(id==='main')d.gallery.unshift(id);else d.gallery.push(id);d.photoPlan=true;mark(3);save();keepView();toast('已加入商品相册')}
async function rewriteBullet(i){
 const d=D(),b=d.copy?.bullets[i];if(!b||b.locked)return;
 if(mode==='live'){const o=await live('bullet',d.prompts.copy,context({selectedBullet:b.text}));if(typeof o.text!=='string')throw Error('没有收到改写内容。');b.text=o.text;b.gloss=String(o.gloss||'')}
 else if(isTikTok()&&ttFeatures[localeBase()][b.key]){const v=ttFeatures[localeBase()][b.key];b.text=b.text===v[1]?v[2]:v[1];b.gloss=glosses[b.key]}
 else if(notes[localeBase()][b.key]){const n=notes[localeBase()][b.key];b.text=b.text===n[2]?n[0]+'. '+n[1]:n[2];b.gloss=glosses[b.key]}
 else if(!sameProduct()){const f=buyerFacts().find(x=>'fact-'+x.key===b.key);if(!f)throw Error('可直接编辑这条文案，或用实时 GPT 改写。');b.text=b.text===f.label+' · '+f.value?f.value+' ('+f.label+')':f.label+' · '+f.value}
 else throw Error('这条为自由输入文案，请直接修改，或连接实时 GPT 重写。');
 save();keepView();toast('已重写第 '+(i+1)+' 条');
}
async function rewriteModule(i){
 const d=D(),m=d.aplus[i];if(!m||m.locked)return;
 if(mode==='live'){const ids=allOwnImages(),o=await live('aplus',m.prompt,context({currentModule:m,inventory:imageInventory(ids)}));const next=checkModules(o,ids)[0];m.title=next.title;m.body=next.body}
 else{
 if(isTikTok()){
  const drafts=ttModules(m.prompt),key=S.features.find(k=>featureMatch[k].test(m.prompt||''))||m.key;
  const feature=sameProduct()&&key?ttFeatures[localeBase()][key]:null;
  const next=feature?{title:feature[0],body:m.body===feature[1]?feature[2]:feature[1]}:(drafts[i]||drafts[0]);
  if(next){m.title=next.title;m.body=next.body}save();keepView();toast('已更新本段文字');return
 }
 if(!sameProduct()){const draft=generalModules(m.prompt);const next=draft[i]||draft[0];m.title=next.title;m.body=next.body;save();keepView();toast('已更新本模块');return}
 const p=m.prompt;let k=S.features.find(k=>featureMatch[k].test(p));
 if(!k){const match=Object.keys(galleryNotes).includes(m.image)?({p09:'inner',p17:'inner',p06:'front',p07:'side',p05:'straps',p11:'carry'})[m.image]:null;k=match||null}
 if(k&&notes[localeBase()][k]){const n=notes[localeBase()][k];m.title=n[0];m.body=m.body===n[2]?n[1]:n[2]}
 else {const s=localeBase()==='de'?['Der Rucksack im Überblick','Form, Farbe und Fächer auf einen Blick.']:['A closer look at the backpack','See the overall shape and the layout of the pockets.'];if(m.title===s[0]){const base=makeModules(p)[0];m.title=base.title;m.body=base.body}else{m.title=s[0];m.body=s[1]}}
 }
 save();keepView();toast('已更新本模块');
}
async function guarded(fn){
 if(busy)return;busy=true;flash='';nav();document.body.setAttribute('aria-busy','true');const target=$('#body');target.inert=true;$('#steps').inert=true;$('#modeBtn').disabled=true;
 try{await fn()}catch(e){flash=e?.message||'操作未完成。';keepView();$('#notice').scrollIntoView({block:'nearest'})}
 finally{busy=false;target.inert=false;$('#steps').inert=false;$('#modeBtn').disabled=false;document.body.removeAttribute('aria-busy');nav()}
}
async function moduleImage(i){
 const d=D(),m=d.aplus?.[i];if(!m||m.locked)return;
 const ref=m.image||d.imgRef||S.photos[0];if(!src(ref))throw Error('请先选择模块配图。');
 if(mode==='live'){const out=await live('image',m.imagePrompt||(m.role==='banner'?d.prompts.scene:'以所选配图为参考，清楚展示细节，保持商品结构和颜色，无文字。'),context({kind:'scene',moduleTitle:m.title}),[src(ref)]);
 if(typeof out.src!=='string'||!out.src.startsWith('data:image/'))throw Error('没有收到模块图片。');
 m.candidate=await putAsset(out.src,channelAspects()+' · '+(m.title||'新图'),'实时 GPT');if(!d.candidates.includes(m.candidate))d.candidates.push(m.candidate);
 }else{if(!sameProduct()||!B.assets[ref])throw Error('自有照片的全新变体需连接实时 GPT。');
 const k=S.features.find(k=>featureMatch[k].test(m.imagePrompt||m.prompt||''));const detail={front:'p06',inner:'p17',side:'p07',carry:'p11',straps:'p08'};
 m.candidate=m.role==='banner'?'scene':(detail[k]||({p09:'p17',p06:'p12',p07:'p04',p11:'p03',p05:'p08'}[ref]||ref));}
 save();keepView();toast('模块候选图已备好');
}
function fullBuyer(){if($('#buyerMount'))$('#buyerMount').innerHTML='';modal('买家预览',buyerHTML());$('#dialog').classList.add('buyer-dialog');keepVideo()}
function refreshBuyer(){const d=$('#dialog');if(d.open&&d.classList.contains('buyer-dialog')){$('#dialogBody').innerHTML=buyerHTML()}else{$('#buyerMount').innerHTML=buyerHTML()}keepVideo()}
function startNext(){
 const d=D(),st=d.stage;
 if(st===7){fullBuyer();return}
 if(st===0&&!promoReady()){
  flash=!readyCategory()?(isTikTok()?'请先选择 TikTok Shop 商品类目。':'请先选择商品类型。'):'请先填写商品名称。';
  render();(!readyCategory()?(isTikTok()?$('#ttLeaf'):$('#typeSearch')):$('[data-f="name"]'))?.focus();
  return;
 }
 if(st>0&&missingRequirement())return openRequirement();
 if(st===2)return copyEditor.primary();
 if(st===5&&storyVideosChanged())return consent('更新分镜','将按当前所选视频和提示词更新分镜，替换已有的镜头编辑。','confirmStory');
 if(newInstructions()||(st===3&&!d.photoPlan)||(st===4&&d.aplusOn&&!d.aplus)||(st===5&&!d.story))return guarded(generateStep);
 if(st===6&&wantsSampleVideo()&&d.video!=='use'){d.video='use';d.videoIntent='use';mark(6);save();render();document.querySelector('video.movie')?.scrollIntoView({block:'center'});return}
if(st===6&&(!sameProduct()||d.videoIntent==='skip'))d.video='skip';
 mark(st);go(nextListingStage(st));
}
function photoLibrary(){
 modal('原始商品照片',`<div class="media-grid">${S.photos.map(id=>`<div class="media-card">${photoBtn(id)}<div class="media-cap">${h(aname(id))}<span class="small">${h(asset(id).kind)}</span></div></div>`).join('')}</div>`);
}
function currentOverlayZoom(id,label){
 if(!src(id))return;
 const old=$('#dialog').open?($('#dialog').classList.contains('buyer-dialog')?'buyer':$('#dialogTitle').textContent==='原始商品照片'?'photos':''):'';
 const title=label&&($('.c25-photoarea')||D().stage===3)?label:
  listingEnglish()&&B.assets[id]?label||imageLabel(aname(id)):aname(id);
 $('#dialog').classList.remove('buyer-dialog');
 modal(title,`<img class="fullimg" src="${h(src(id))}" alt="${h(title)}">${old?'<div class="block-gap">'+button(old==='buyer'?'fullBuyer':'allPhotos',old==='buyer'?'返回买家预览':'返回照片','quiet')+'</div>':''}`);
}
document.addEventListener('click',async event=>{
 const el=event.target.closest('[data-act]');if(!el||el.disabled||busy)return;
 const act=el.dataset.act,i=Number(el.dataset.i),id=el.dataset.id,d=D();
 if(act.startsWith('pm-'))return promotionAction(act,el);
 if(act==='showNav')return navigationDrawer(true);
 if(act==='hideNav'){closeNavigation();$('#showNav').focus();return}
 if(act==='newDemo')return newDemo();
 if(act==='requirement')return openRequirement();
 if(act==='skipListing'){
  if(d.stage===6){d.videoIntent='skip';d.video='skip'}
  if(d.stage===3)d.skippedPhotos=true;
  if(d.stage===4)d.aplusOn=false;
  return go(nextListingStage(d.stage));
 }
 if(act==='platform')return chooseChannel(id);
 if(act==='ttCommitTemplate')return commitTTImport();
 if(act==='ttAddVariant'){ttValues().variations.push({name:'',sku:'',price:'',stock:''});save();keepView();return}
 if(act==='ttDropVariant'){ttValues().variations.splice(i,1);d.ttVariant=0;save();keepView();return}
 if(act==='ttSelectVariant'){d.ttVariant=i;save();refreshBuyer();return}
 if(act==='ttPreviewTab'||act==='ttViewProduct'){ttPreviewTab=act==='ttViewProduct'?'product':id;viewMedia='';refreshBuyer();return}
 if(act==='ttDownload')return ttMovieDownload();
 if(act==='ttCaptions')return downloadBlob(new Blob([captionText()],{type:'text/vtt'}),'Fieldwork-'+S.lang+'.vtt');
 if(act==='primary'){startNext();return}
 if(act==='back')return go(previousListingStage(d.stage));if(act==='nav')return go(i);
 if(act==='settings'){closeNavigation();return settings()}if(act==='close')return closeModal();
 if(act==='useSample'||act==='useLive'){mode=act==='useLive'&&serverToken?'live':'sample';closeModal();render();return}
 if(act==='connector'){downloadBlob(new Blob([B.connector],{type:'text/x-python;charset=utf-8'}),'listing_studio.py');return}
 if(act==='prefill'||act==='completeExample')return guarded(()=>loadExample(act==='completeExample'));
 if(act==='openTypes'){const input=$('#typeSearch');if(!input)return;if(!$('#typeOptions').hidden){closePicker();return}input.focus();openPicker('');return}
if(act==='pickType'){activateType(id);$('#type-summary')?.focus({preventScroll:true});return}
if(act==='moreTypes'){const list=$('#typeOptions'),top=list.scrollTop;searchLimit+=32;openPicker(pickerQuery);list.scrollTop=top;return}
if(act==='jumpFields'){const more=$('.more-fields');if(more)more.open=true;const first=$('[data-source-field]');first?.closest('.form-section')?.scrollIntoView({block:'start'});first?.focus({preventScroll:true});return}
if(act==='extractFacts')return guarded(prefillFacts);
if(act==='editCreative'){const editor=$('#creativeEditor');editor.open=true;editor.scrollIntoView({block:'start'});editor.querySelector('input[data-module="title"]')?.focus({preventScroll:true});return}
 if(act==='generate')return guarded(generateStep);
 if(act==='genImage')return guarded(genImage);
 if(act==='bulletRewrite')return guarded(()=>rewriteBullet(i));
 if(act==='modRewrite')return guarded(()=>rewriteModule(i));
 if(act==='modImage')return guarded(()=>moduleImage(i));
 if(act==='useModImage'){const m=d.aplus[i];if(m.candidate&&!m.locked){m.image=m.candidate;m.candidate='';save();keepView();toast('已采用模块配图')}return}
 if(act==='zoom'){currentOverlayZoom(id,el.dataset.photoLabel);return}
 if(act==='allPhotos')return photoLibrary();
 if(act==='selectMedia'){viewMedia=id;refreshBuyer();return}
 if(act==='showBullets'){showAll=!showAll;refreshBuyer();return}
 if(act==='fullBuyer')return fullBuyer();
 if(act==='adopt')return adopt(id);
 if(act==='resetStory'){consent('重新生成分镜','将按当前提示词重新生成分镜，替换已编辑的镜头。','confirmStory');return}
 if(act==='confirmStory'){closeModal();return guarded(generateStep)}
 if(act==='reviewed'){mark(d.stage);save();keepView();return}
 if(act==='addBullet')d.copy.bullets.push({key:'user'+Date.now(),text:'',gloss:'',locked:false});
 if(act==='bulletUp'||act==='bulletDown')move(d.copy.bullets,i,i+(act==='bulletUp'?-1:1));
 if(act==='bulletRemove'&&!d.copy.bullets[i].locked)d.copy.bullets.splice(i,1);
 if(act==='makeMain')move(d.gallery,i,0);
 if(act==='picUp'||act==='picDown')move(d.gallery,i,i+(act==='picUp'?-1:1));
 if(act==='picRemove')d.gallery.splice(i,1);
 if(act==='modAdd')d.aplus.push({role:'detail',title:'',body:'',image:d.gallery[0]||'',locked:false,prompt:'根据参考图说明这处细节。'});
 if(act==='modUp'||act==='modDown')move(d.aplus,i,i+(act==='modUp'?-1:1));
 if(act==='modRemove'&&!d.aplus[i].locked)d.aplus.splice(i,1);
 if(act==='shotUp'||act==='shotDown'){move(d.story,i,i+(act==='shotUp'?-1:1));d.storyEdited=true}
 save();keepView();
});
function updateFact(k,v){
 if(offerKeys.includes(k)){offer()[k]=v;S.exampleFields=S.exampleFields.filter(key=>key!==k);return}
 const previous=S.f[k];S.f[k]=v;
 if(isTikTok())for(const el of document.querySelectorAll('[data-tt-attr]')){
  const f=ttDefList().find(f=>f.id===el.dataset.ttAttr);
  if(f&&ttMap(f.label)===k&&el!==document.activeElement&&el.value!==v&&!Object.hasOwn(ttValues().attrs,f.id))el.value=v;
 }
 for(const el of document.querySelectorAll('[data-f],[data-source-field]')){if(el!==document.activeElement&&(el.dataset.f===k||sourceFacts[el.dataset.sourceField]===k)&&el.value!==v)el.value=v}S.exampleFields=S.exampleFields.filter(key=>key!==k);
 if(['size','capacity','weight','sku','pack'].includes(k)){
 for(const d of Object.values(S.drafts)){for(const [stage,text] of [[2,d.copy],[4,d.aplus],[5,d.story]]){if(previous&&text&&JSON.stringify(text).includes(previous)&&!d.stale.includes(stage))d.stale.push(stage)}}
 }else stale();
}
document.addEventListener('input',e=>{
 const el=e.target,d=D(),x=el.dataset,i=Number(x.i);
 if(el.id==='ttNewCategory'&&ttImport){ttImport.name=el.value;return}
 if(x.ttAttr){const f=ttDefList().find(v=>v.id===x.ttAttr);if(f)ttWriteValue(f,el.value);soon();return}
 if(x.ttPackage){ttValues().package[x.ttPackage]=el.value;soon();return}
 if(x.ttVar){const v=ttValues().variations[i];if(v)v[x.ttVar]=el.value;soon();return}
 if(el.id==='typeSearch'){searchLimit=24;openPicker(el.value);return}
if(x.sourceField){setRecorded(x.sourceField,el.value);soon();return}
if(x.f){updateFact(x.f,el.value);soon();renderIndex();return}
 if(x.prompt){d.prompts[x.prompt]=el.value;if(x.prompt==='story'&&d.story)d.storyEdited=true;if(case25())sync25();else $('#primary').textContent=nextLabel();soon();renderIndex();return}
 if(x.copy&&!d.locks[x.copy]){d.copy[x.copy]=el.value;if(x.copy==='title')d.copy.glossTitle='';soon();return}
 if(x.bullet!==undefined){const b=d.copy.bullets[Number(x.bullet)];if(!b.locked){b.text=el.value;b.gloss='';soon()}return}
 if(x.module&&el.tagName!=='SELECT'){const m=d.aplus[i];if(!m.locked||x.module==='prompt'){m[x.module]=el.value;if((x.module==='title'||x.module==='body')&&$('#aplusLive'))$('#aplusLive').innerHTML=channelModules(d.aplus);soon()}return}
 if(x.shot&&el.tagName!=='SELECT'){const shot=d.story[i];if(x.shot==='seconds'){if(el.value===''||!el.validity.valid)return;shot.seconds=Number(el.value)}else shot[x.shot]=el.value;d.storyEdited=true;soon()}
});
document.addEventListener('change',e=>{
 const el=e.target,d=D(),x=el.dataset,i=Number(x.i);
 if(el.id==='productSelect'){
  const key=el.value;
  if(key&&key!==activeDraftKey)return guarded(()=>switchProduct(key));
  return;
 }
 if(el.id==='ttLeaf')return ttChangeLeaf(el.value);
 if(el.id==='ttWorkbook'){const file=el.files[0];el.value='';if(file)guarded(()=>openTTImport(file));return}
 if(el.id==='ttSheet'||el.id==='ttHeader'||el.id==='ttTargetLeaf'){
  if(!ttImport)return;
  if(el.id==='ttSheet'){ttImport.index=Number(el.value);ttImport.row=0}
  if(el.id==='ttHeader')ttImport.row=Number(el.value);
  if(el.id==='ttTargetLeaf')ttImport.leaf=el.value;
  guarded(renderTTImport);return
 }
 if(x.ttAttr||x.ttPackage||x.ttVar){save();return}
 if(el.id==='files'){const f=[...(el.files||[])];el.value='';guarded(()=>upload(f)).then(fcSync);return}
 if(x.f){if(el.type==='number'&&el.value&&!el.validity.valid){const val=x.f==='stock'?Math.max(0,Math.floor(Number(el.value)||0)):Math.max(0,Number(el.value)||0);el.value=String(val);updateFact(x.f,el.value)}save();return}
 if(x.setting==='site')return chooseMarket(el.value,SITES[el.value].lang);
 if(x.setting==='lang')return chooseMarket(S.site,el.value);
 if(x.setting==='imgType'||x.setting==='imgRef')d[x.setting]=el.value;
 if(x.setting==='aplusOn')d.aplusOn=el.checked;
 if(x.feature){S.features=el.checked?[...new Set([...S.features,x.feature])]:S.features.filter(k=>k!==x.feature);stale()}
 if(x.storyVideo){
  const excluded=new Set(d.excludedStoryVideos||[]);
  if(el.checked)excluded.delete(x.storyVideo);else excluded.add(x.storyVideo);
  d.excludedStoryVideos=[...excluded];save();
  $('#chosenStoryVideoCount').textContent=String(includedStoryVideos().length);
  $('#storySourceNotice').hidden=!storyVideosChanged();
  $('#primary').textContent=nextLabel();renderIndex();return;
 }
 if(x.lock)d.locks[x.lock]=el.checked;
 if(x.block!==undefined)d.copy.bullets[Number(x.block)].locked=el.checked;
 if(x.moduleLock!==undefined)d.aplus[Number(x.moduleLock)].locked=el.checked;
 if(x.module&&el.tagName==='SELECT')d.aplus[i][x.module]=el.value;
 if(x.shot){if(x.shot==='kind')d.story[i].kind=el.value;if(x.shot==='seconds'&&!el.validity.valid)el.value=String(d.story[i].seconds);d.storyEdited=true}
 if(x.video){d.videoIntent=x.video;if(x.video==='skip')d.video='skip';else if(d.video!=='use')d.video=null}
 if(x.setting||x.feature||x.lock||x.block!==undefined||x.moduleLock!==undefined||x.video||(x.module&&el.tagName==='SELECT')||x.shot==='kind'||x.shot==='seconds'){save();keepView()}
});
let drag=null;
document.addEventListener('dragstart',e=>{const el=e.target.closest('[data-drag]');if(el){drag=Number(el.dataset.drag);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',String(drag));el.classList.add('dragging')}});
document.addEventListener('dragend',()=>{drag=null;document.querySelectorAll('.dragging').forEach(e=>e.classList.remove('dragging'))});
document.addEventListener('dragover',e=>{const target=e.target.closest('#droptarget,[data-drag]');if(target){e.preventDefault();if(target.id==='droptarget')target.classList.add('over')}});
document.addEventListener('dragleave',e=>e.target.closest('#droptarget')?.classList.remove('over'));
document.addEventListener('drop',e=>{const target=e.target.closest('#droptarget,[data-drag]');if(!target)return;e.preventDefault();target.classList.remove('over');
 if(target.id==='droptarget'){if(!busy)guarded(()=>upload(e.dataTransfer.files)).then(fcSync);return}
 if(drag!==null){
  const from=drag,to=Number(target.dataset.drag);drag=null;
  if(target.hasAttribute('data-shot-id'))return moveIntakePhoto(from,to);
  move(D().gallery,from,to);save();render()
 }});
document.addEventListener('keydown',e=>{if(e.target.id==='droptarget'&&(e.key==='Enter'||e.key===' ')){e.preventDefault();$('#files').click()}});
$('#dialog').addEventListener('close',()=>{if(!$('#dialog').open)ttImport=null;$('#dialog').classList.remove('buyer-dialog');$('#dialogBody').innerHTML='';if($('#buyerMount')&&!$('#buyerMount').firstElementChild){$('#buyerMount').innerHTML=buyerHTML();keepVideo()}});
async function boot(){closeNavigation();openDraftEntry();await loadAssets();if(!persistence)flash='此浏览器只保留本次会话。';render();await probe();if(!persistence)$('#saved').textContent='仅本次会话'}
const C25=state.cat;
const examples25=Object.fromEntries(C25.items.map(x=>[x.asin,x]));
Object.assign(B.assets,C25.assets);
for(const x of C25.items)B.tkRules.categories['local-'+x.asin]={name:x.cat,zh:x.name};
const case25=()=>examples25[S.catalog25];
const refs25=()=>case25()?.[S.channel]||[];
const action25=(a,t,cl='quiet',v='')=>'<button type="button" data-cat="'+h(a)+'" data-val="'+h(v)+'" class="'+h(cl)+'">'+h(t)+'</button>';
const section25=(title,x)=>'<details class="form-fold"><summary>'+h(title)+'</summary>'+x+'</details>';
function libraryButton25(){
 return '<button type="button" class="c25-banner" data-cat="open"><span class="c25-mini">'+[0,6,17].map(i=>pic(C25.items[i].thumb)).join('')+'</span><span><strong>从 25 款商品中选择</strong><small>商品上架、视频分镜、双平台成片与推广</small></span><b aria-hidden="true">›</b></button>';
}
function open25(){
 closeNavigation();
 const groups=[...new Set(C25.items.map(x=>x.group))];
 let html='<div class="c25-toolbar"><input type="search" id="c25-search" aria-label="搜索演示商品" placeholder="搜索商品、品牌或 ASIN"><div class="c25-filters">'+['全部',...groups].map((g,i)=>'<button type="button" data-cat="filter" data-val="'+h(g)+'" aria-pressed="'+(!i)+'">'+h(g)+'</button>').join('')+'</div></div><p><a class="f31-index-link" href="演示成片与分镜目录.html" target="_blank" rel="noopener">按成片与分镜浏览 25 款商品 ↗</a></p><div id="c25-grid"></div>';
 $('#dialog').classList.add('c25-dialog');modal('选择演示商品',html);filter25();$('#dialogBody').scrollTop=0;$('#dialog').scrollTop=0;
}
function filter25(){
 const query=$('#c25-search').value.toLowerCase().trim(),g=$('.c25-filters [aria-pressed="true"]').dataset.val;
 const cases=C25.items.filter(x=>(g==='全部'||g===x.group)&&[x.name,x.asin,x.brand,x.cat,x.original,x.group].join(' ').toLowerCase().includes(query));
 const bag=g==='全部'&&('双肩包 fieldwork backpack'.includes(query)||!query);
 const cards=cases.map(x=>'<button type="button" data-cat="choose" data-val="'+x.asin+'" class="c25-card"'+(S.catalog25===x.asin?' aria-current="true"':'')+'>'+pic(x.thumb,'',x.name)+'<span><small>'+String(x.n).padStart(2,'0')+'　'+h(x.group)+'</small><strong>'+h(x.name)+'</strong><small>'+h(x.brand||x.asin)+' · '+originalSet130(x).length+' 张照片</small></span></button>').join('');
 $('#c25-grid').innerHTML=cards+(bag?'<button type="button" data-cat="bag" class="c25-card">'+pic('p01','','双肩包')+'<span><small>原案例 · 全流程</small><strong>日常双肩包</strong><small>Fieldwork</small></span></button>':'')+(!cards&&!bag?'<p class="small">没有匹配的商品，请换个关键词。</p>':'');
}
$('#dialog').addEventListener('close',()=>$('#dialog').classList.remove('c25-dialog'));
async function choose25(asin){
 const x=examples25[asin];if(!x)return;focus122='';const from140=!!case25()&&inPromotion(),tab140=activePromoTab();
 if(dirtySave&&!save()){toast('请先保留当前修改');return}
 const channel=S.channel;
 closeModal();closeNavigation();refreshProducts();
 const key=productsByKey.get('catalog25.'+asin)?.key;
 if(key&&restoreStoredDraft(key)){
  await loadAssets();
 }else{
  S=blank();activeDraftKey='';lastSavedSnapshot=null;stored={};
  S.catalog25=x.asin;S.type=x.code;S.tiktok.leaf='local-'+x.asin;
  S.f={...S.f,name:x.workingTitle141||x.original,brand:x.brand,sku:api.product().sku,color:x.color,material:x.material,size:x.spec,modelNumber:x.specs['型号']||'',pack:x.specs['包装内容']||x.specs['包装规格']||'',brief:''};
  S.attrs={'Product Type':x.code,'Item Type Name':x.cat};
  if(x.n===18)S.attrs['Maximum Operating Pressure']='100 PSI';
  if(x.n===21)S.attrs['Number of Pieces']='200';
  if(x.n===24)S.attrs['Theme']=x.specs['主题'];
  if(x.n===22)S.f.modelNumber='D110';
  if(x.n===7)S.f.capacity=x.spec;
  if(x.n===25)S.f.weight='1 kg';
  const official={...(x.live?.specs||{})};
  if(x.n===11)for(const k of ['Size','Pattern','Product Dimensions','Item Dimensions L x W'])delete official[k];
  if(x.n===25)for(const k of ['Brand','Manufacturer','Model Name','Model Number','Special Feature'])delete official[k];
  S.f.weight=S.f.weight||official['Item Weight']||'';S.f.model=official['Model Name']||'';
  S.f.manufacturer=official['Manufacturer']||'';S.f.capacity=S.f.capacity||x.specs['容量']||official.Capacity||'';
  S.f.style=official['Style']||'';S.f.size=S.f.size||official['Product Dimensions']||official.Size||'';
  for(const [k,v] of Object.entries(official))if(!sourceFacts[k]&&!['Item Highlight','Bullet Point','Product Description'].includes(k))S.attrs[k]=v;
  S.specs25={...x.specs};S.photos=originalSet130(x);S.photos122=x.asin;S.exampleFields=['sku','price'];
  S.offers={US:{price:x.price,stock:''},'tiktok/US':{price:x.price,stock:''}};
 }
 x.listing?.prepare(S,originalSet130(x),offerKey);
 S.channel=channel;S.site='US';S.lang=S.markets[channel]?.lang||'en-US';
 mode='sample';viewMedia='';flash='';showAll=false;setPromoWorkspace(from140);
 if(from140)setPromoTab(tab140);else D().stage=0;save();refreshProducts();render();focusWorkspace();
}
function sync25(){return W130.sync()}
// Composition pickers still use asset metadata; the intake gallery only uses positions.
function name122(id,x){
 if(id===x.img)return listingCopy('原款主图');
 return imageLabel(asset(id).shot||aname(id).replace(x.name+' · ',''));
}
let focus122='';
function prepare122(x){
 if(!x||S.photos122===x.asin)return;
 if(!Array.isArray(S.photos))S.photos=[];
 if(S.photos.length===1&&S.photos[0]===x.img)S.photos=originalSet130(x);
 S.photos122=x.asin;
}
function refresh122(){
 const root=$('.c25-photoarea');
 if(root)root.outerHTML=mainPhotos25();
}
function mainPhotos25(){
 prepare122(case25());
 const photos=S.photos,n=photos.length;
 if(!photos.includes(focus122))focus122=photos[0]||'';
 const id=focus122,cur=photos.indexOf(id);
 const label=i=>listingEnglish()?'Product photo '+(i+1):'商品照片 '+(i+1);
 const strip=photos.map((k,i)=>
  '<button type="button" class="shot122" draggable="true" data-drag="'+i+'" data-shot-id="'+h(k)+'" aria-label="'+h(label(i))+'" aria-pressed="'+(i===cur)+'" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight">'+
  pic(k,'',label(i))+(i===0?'<span>首图</span>':'')+'</button>'
 ).join('');
 const arrow=(delta,title,d)=>'<button type="button" class="arrow122" data-turn122="'+delta+'" aria-label="'+title+'"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="'+d+'" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round"/></svg></button>';
 const hero=id?'<div class="c25-hero hero122">'+photoBtn(id,'',label(cur))+(n>1?arrow(-1,'上一张','M12.5 5 7.5 10 12.5 15')+arrow(1,'下一张','M7.5 5 12.5 10 7.5 15'):'')+'</div>'+
  '<div class="row122"><strong>'+(cur===0?'首图':'')+'</strong><div class="tools122">'+(cur!==0?action25('main','设为首图','plain',id):'')+'<button type="button" class="plain" data-get122="'+h(id)+'">下载</button>'+action25('remove','移除','plain',id)+'</div></div>'+
  '<div class="thumbs122" role="group" aria-label="已选商品照片">'+strip+'</div>':'';
 const count=n?(cur+1)+' / '+n:'0';
 return '<section class="intake-aside-section c25-photoarea"><div class="form-heading"><h2>商品照片</h2><span class="plain-meta">'+count+'</span></div>'+hero+uploadZone()+'</section>';
}
function moveIntakePhoto(from,to){
 if(busy||from===to||to<0||to>=S.photos.length)return;
 focus122=S.photos[from];
 move(S.photos,from,to);save();refresh122();
 $('.shot122[aria-pressed="true"]')?.focus({preventScroll:true});
}
document.addEventListener('keydown',e=>{
 const thumb=e.target.closest('[data-shot-id]');
 if(!thumb||!e.altKey||!['ArrowLeft','ArrowRight'].includes(e.key))return;
 e.preventDefault();
 const from=Number(thumb.dataset.drag);
 moveIntakePhoto(from,from+(e.key==='ArrowLeft'?-1:1));
});
document.addEventListener('click',e=>{
 const a=e.target.closest('[data-shot-id],[data-turn122],[data-get122]');if(!a)return;
 e.preventDefault();e.stopImmediatePropagation();
 const ds=a.dataset;
 if(ds.get122){
  const url=src(ds.get122),ext=url.match(/^data:image\/(png|webp|jpeg)/i)?.[1]||url.match(/\.(png|webp|jpe?g)$/i)?.[1]||'jpg';
  const t=document.createElement('a');t.href=url;t.download='product-'+(S.photos.indexOf(ds.get122)+1)+'.'+ext;
  document.body.append(t);t.click();t.remove();return;
 }
 if(ds.shotId)focus122=ds.shotId;
 else if(ds.turn122)focus122=S.photos[(S.photos.indexOf(focus122)+Number(ds.turn122)+S.photos.length)%S.photos.length];
 refresh122();
 const current=ds.shotId?$('.shot122[aria-pressed="true"]'):document.querySelector('[data-turn122="'+ds.turn122+'"]');
 current?.focus({preventScroll:true});
},true);
function apply122(action,id){
 const index=S.photos.indexOf(id);
 if(index<0)return;
 if(action==='main')return moveIntakePhoto(index,0);
 // Only the intake selection changes. Existing compositions may still use this asset.
 S.photos.splice(index,1);
 focus122=S.photos[Math.min(index,S.photos.length-1)]||'';
 save();refresh122();
}

function backpackSpecs(){
 const features=Object.entries(featureNames).map(([k,t])=>'<label class="choice"><input type="checkbox" data-feature="'+k+'" '+(S.features.includes(k)?'checked':'')+'>'+h(t)+'</label>').join('');
 const attrs=isTikTok()?ttDefList().filter(f=>!ttMap(f.label)).map(f=>ttFieldControl(f,true)):
  (record()?.fields||[]).filter(k=>!sourceFacts[k]&&!['Bullet Point','Product Description','Product Type','List Price'].includes(k)).map(recordedControl);
 return '<div class="inputgrid">'+commonControl('model')+commonControl('pack')+attrs.join('')+'</div><div class="feature-list">'+features+'</div>';
}
function facts25(x){
 const grid=content=>'<div class="inputgrid">'+content+'</div>';
 const controls=keys=>keys.map(commonControl).join('');
 const name=S.f.name.length>75?area('data-f="name" required',S.f.name,2):input('data-f="name" required',S.f.name);
 const general=field('商品名称',name,true)+controls(['brand','sku','color','material'])+
  field('尺寸、件数或规格',input('data-f="size"',S.f.size,'按商品或包装填写'))+commonControl('modelNumber');
 const specs=x?grid(Object.entries(S.specs25).filter(([k])=>!['型号','包装内容','包装规格'].includes(k))
  .map(([k,v])=>field(k,input('data-spec25="'+h(k)+'"',v===x.specs[k]?listingCopy(v):v),true)).join('')+commonControl('pack')):backpackSpecs();
 const category=x?.cat||(isTikTok()?ttLeafRecord()?.name:humanType(S.type))||'Backpacks';
 const tag='<div class="c25-identifier"><div><span>'+h((isTikTok()?'TikTok Shop':'Amazon')+' · '+category)+'</span></div><span>'+h(api.product().sku)+'</span></div>';
 const basics=formSection('基本资料',grid(general));
 const spec=formSection('商品规格',specs);
 const more=formSection('更多资料与商品编码',grid(controls(['manufacturer','style','weight','capacity','idType','gtin','brief'])));
 // Prices belong to the active storefront and remain visible under the shared fact tabs.
 const pricing='<div class="intake-offer">'+formSection('报价与库存',
  grid(controls(isTikTok()?['price','stock']:offerKeys))+(!x&&isTikTok()?ttOfferPanel(true):''),
  '<span class="plain-meta">'+(isTikTok()?'TikTok Shop':'Amazon')+'</span>')+'</div>';
 return tag+'<div class="intake-layout c25-intake"><div class="intake-main">'+basics+spec+more+pricing+'</div><aside class="intake-aside">'+mainPhotos25()+'</aside></div>';
}

function candidate25(r){
 const tt=isTikTok(),pics=r.gallery||[r.img].filter(Boolean);
 const brand=tt?(r.facts['店铺']||'TikTok Shop'):(r.facts['品牌']||r.facts.Brand||'');
 return {id:r.id,catalogItem:r.id,brand,store:tt?brand:'',short:r.short,title:r.title,url:r.url,pictures:pics,
    pictureEvidence:tt?pics.map((id,n)=>({id,caption:r.short+' · 图 '+(n+1),role:n?'附图':'主图'})):[],
    source:tt?'TikTok Shop':'近一周'+r.metric+' · Amazon.com',date:'2026-12-06',
    displayedSold:tt?'已售 '+r.metric.replace(/\s*已售$/,''):'',metric:r.metric,rank:null,shots:[],video:''};
}
function available25(){
 const d=D(),x=case25(),tt=isTikTok();
 if(!d.catalogLoaded){
  d.prompts.research='在'+platformName()+' 美国站查找与「'+x.name+'」相近的商品，'+(tt?'按单品已售数筛选':'按近一周购买档位筛选')+'，对比标题、卖点、规格和图片。';
 }
 if(!d.catalogLoaded||d.catalogRevision!==121||window.FCCompetitorModel.missing(refs25(),d.refs)){
  const records=refs25().map(candidate25);
  d.refs=window.FCCompetitorModel.restore(records,d.refs,S.channel);
  d.catalogLoaded=true;d.catalogRevision=121;d.researchSource='sample';
  save();
 }
}
function renderCompetitors(container,notify){
 prepareCompetitors();
 const d=D();
 window.FCCompetitorView.mount(container,{
  platform:S.channel,market:S.site,records:refs25(),refs:d.refs,selected:d.selected,src,
  notify,
  isAplus:id=>asset(id).name==='A+ 图文',
  videos(ref){
   const clips=isTikTok()?[]:vd121.products[ref.catalogItem||ref.id]?.clips||[];
   if(!clips.length)return safeWeb(ref.video)?[{url:safeWeb(ref.video),title:referenceTitle(ref)}]:[];
   return clips.map(clip=>{
    const file=vd121.files[clip.k];
    return {url:uri121(file.f),poster:file.poster,title:clip.t,duration:mvfmt121(file.s)};
   });
  },
  async save(refs,selected,added){
   if(!container.isConnected||busy||D()!==d||added&&!channelReferenceURL(added.url))throw Error();
   const previous={refs:d.refs,selected:d.selected,copyRefIds:d.copyRefIds,done:d.done,stale:d.stale,excludedStoryVideos:d.excludedStoryVideos};
   d.refs=refs;d.stale=[...d.stale];d.done=d.done.filter(i=>i!==1);
   setReferenceSelection(d,selected);
   // The original backpack may have preselected examples. Only explicit choices carry over to copy.
   if(!case25())d.copyRefIds=d.selected.filter(id=>!previous.selected?.includes(id)||previous.copyRefIds?.includes(id));
   if(!save()){Object.assign(d,previous);throw Error()}
  }
 });
}

function render25(){return W130.display()}
document.addEventListener('input',e=>{
 const el=e.target;
 if(el.id==='c25-search')filter25();
 if(case25()&&el.dataset.spec25){S.specs25[el.dataset.spec25]=el.value;soon()}
});
document.addEventListener('click',async e=>{
 const el=e.target.closest('[data-cat],#primary,#modeBtn');if(!el||el.disabled||busy)return;
 const a=el.dataset.cat,v=el.dataset.val;
 if(!a&&!case25())return;
 e.stopImmediatePropagation();e.preventDefault();
 try{
  if(a==='open')return open25();
  if(a==='filter'){
   for(const b of document.querySelectorAll('.c25-filters button'))b.setAttribute('aria-pressed',String(el===b));filter25();return;
  }
  if(a==='choose')return await choose25(v);
  if(a==='bag'){
   closeModal();setPromoWorkspace(false);refreshProducts();const key=backpackDraft();
   if(key){const channel=S.channel;await switchProduct(key);if(S.channel!==channel)chooseChannel(channel);go(0)}
   else await loadExample(false);return;
  }
  if(['main','remove'].includes(a)&&el.closest('.c25-photoarea'))return apply122(a,v);
  if(!case25())return;
  if(el.id==='modeBtn'){closeNavigation();return modal('离线演示','<p>25 款商品分别提供 Amazon 和 TikTok Shop 美国站的英文示例。左侧可直接进入视频分镜、视频成片或商品推广。达人、金额与报表均为演示数据，推广计划可以编辑和下载。</p><p>成品使用预先编写的文案、已选原图和同款演示画面。页面会执行提示框下的快捷指令，其他自由输入只保存到当前浏览器。每款的横竖成片和逐镜时间来自已完成的剪辑。没有调用付费服务，也不会向平台发布。</p>')}
  if(el.id==='primary')return await W130.primary();
 }catch(err){toast(err.message||'未能切换商品')}
},true);

const vd121=state.movies;
const by121=id=>document.getElementById('mv121'+id);
const film121=by121('video'),screen121=by121(''),mvesc121=v=>String(v??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[m]);
const mvfmt121=s=>Math.floor(Math.round(s)/60)+':'+String(Math.round(s)%60).padStart(2,'0');
let seq121=[],at121=0,object121='',playing121=null;
function uri121(path){try{const u=new URL(path);if(u.protocol==='https:'&&u.hostname==='m.media-amazon.com')return u.href}catch{}return path.split('/').map(encodeURIComponent).join('/')}
function vstop121(){
 film121.onerror=null;film121.pause();film121.removeAttribute('src');film121.load();
 if(object121){URL.revokeObjectURL(object121);object121=''}
}
function play121(n){
 const rec=seq121[n];if(!rec)return;
 vstop121();at121=n;
 const a=vd121.products[rec.a],v=vd121.files[rec.k],demo=by121('clip'+rec.k);
 playing121=rec;
 by121('title').textContent=a.short;by121('caption').textContent=rec.t;
 by121('info').textContent='Amazon · '+rec.a+'　/　'+mvfmt121(v.s)+'　/　'+(demo?'内置全长预览':'来源视频')+' · 默认静音';
 by121('page').href='https://www.amazon.com/dp/'+rec.a;
 by121('pos').textContent=(n+1)+' / '+seq121.length;by121('next').disabled=n>=seq121.length-1;by121('prev').disabled=n<=0;
 by121('fail').hidden=true;by121('file').hidden=false;by121('file').href=uri121(v.f);
 by121('file').textContent=demo?'打开内置影片':'打开来源视频';
 if(!screen121.open)screen121.showModal();
 film121.onerror=()=>{if(playing121!==rec)return;by121('fail').hidden=false;by121('file').hidden=true;by121('fail').textContent=demo?'请用新版 Chrome 或 Safari 打开此文件。':'未能加载来源视频。可打开下方的「原商品页」，或使用完整离线 ZIP 查看归档版本。'};
 if(demo){
  const raw=atob(demo.textContent.trim()),buf=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)buf[i]=raw.charCodeAt(i);
  object121=URL.createObjectURL(new Blob([buf],{type:'video/mp4'}));film121.src=object121;by121('file').href=object121;
 }else film121.src=uri121(v.f);
 film121.muted=true;film121.play().catch(()=>{});
}
function mvOpen121(a,k,list){
 seq121=list||vd121.products[a]?.clips||[];
 if(!seq121.length)return;
 play121(Math.max(0,seq121.findIndex(r=>r.a===a&&r.k===k)));
}
document.addEventListener('click',ev=>{
 const btn=ev.target.closest('[data-movie121]');if(!btn)return;
 ev.preventDefault();ev.stopPropagation();
 const a=btn.dataset.movie121,k=btn.dataset.moviekey;
 mvOpen121(a,k,btn.dataset.filmset==='grid'&&typeof activeSet121==='function'?activeSet121():undefined)
},true);
by121('close').onclick=()=>screen121.close();
by121('prev').onclick=()=>play121(at121-1);
by121('next').onclick=()=>play121(at121+1);
screen121.addEventListener('close',()=>{playing121=null;vstop121()});
screen121.addEventListener('click',e=>{if(e.target===screen121){const r=screen121.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)screen121.close()}});

const C130=state.art,Copy=window.FCListingCopy,Rich=window.FCListingRich;
const V130=(()=>{
const byID=Object.fromEntries(C130.items.map(x=>[x.asin,x])),e=v=>String(v??'').replace(/[<>&"']/g,a=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[a]));
const names=['主图','场景与全貌','细节一','细节二','使用方式','补充视角','详情首图','详情收尾'];
const ttOrder=[null,[1,2,4,3,5],[1,2,5,3,4],[1,2,4,3,5],[1,2,3,5,4],[1,4,3,2,5],[1,3,2,4,5],[1,2,5,3,4],[1,3,2,4,5],[1,2,4,3,5],[1,4,2,5,3],[1,2,3,4,5],[1,2,4,3,5],[1,2,4,3,5],[1,2,3,5,4],[1,2,4,3,5],[1,3,4,2,5],[1,2,3,5,4],[1,3,2,5,4],[1,3,4,2,5],[1,2,4,3,5],[1,3,2,4,5],[1,3,4,2,5],[1,2,4,3,5],[1,2,3,4,5],[1,3,2,5,4]];
const store=new Map(),clone=v=>JSON.parse(JSON.stringify(v));
function load(id,uploads){
 if(uploads?.has(id))return new Promise((resolve,reject)=>{
  const im=new Image();im.onload=()=>resolve(im);im.onerror=()=>reject(Error('图片读取失败'));im.src=uploads.get(id)
 });
 if(!store.has(id)){if(store.size>28)store.delete(store.keys().next().value);
  store.set(id,new Promise((resolve,reject)=>{let im=new Image();im.onload=()=>resolve(im);im.onerror=()=>{store.delete(id);reject(Error('图片读取失败 '+id))};im.src=C130.pix[id]||(typeof src==='function'?src(id):'')}))}
 return store.get(id)
}
const channel=tt=>tt?'TikTok Shop':'Amazon';
const galleryProfile=x=>examples25[x.asin]?.listing?.gallery;
const defaultPrompt=(x,tt,step)=>step===4?Rich.brief(x,tt):(step===3&&galleryProfile(x)?.prompt)||x.prompts[Number(tt)][step-2];
function originalGallery(x,tt,legacy=false){
 let gallery=[0,...(tt?ttOrder[x.n]:[1,2,3,4,5])].map((i,j)=>({p:i,t:i?x.ah[i-1]:'',b:i?x.features[i-1][1]:'',plain:j===0||tt&&j===1}));
 if(!tt&&!legacy)gallery=[gallery[0],...x.art.gallery.map(s=>amazonRow(x,s))];
 if(!legacy&&x.mock141!=null)gallery[0].p=x.mock141;
 return gallery
}
function upgradeGallery(work,x,tt){
 const profile=galleryProfile(x);
 return profile?.prepare(work,x.prompts[Number(tt)],()=>originalGallery(x,tt))||false
}
function base(x,tt,legacy=false){
 const copy=Copy.defaults(x,tt?'tiktok':'amazon').copy;
 const profile=!legacy&&galleryProfile(x);
 const gallery=profile?profile.defaults():originalGallery(x,tt,legacy);
 let all=x.features.map(([t,b],i)=>({t,b,p:i+1}));
 if(!tt){all[0].p=6;all[0].b=x.more[0];all[4].p=7;all[4].b=x.more[1];if(x.n===14)all[4].t='Carry it your way';if(x.n===15){all[0].t='Start with the fit';all[4].t='Adjust the strap'}if(x.n===16)all[0].t='Shape, refine and buff';if(x.n===22)all[0].t='Start with a name';if(x.n===23)all[4].t='Find the same shade';if(x.n===7)all[0].t='A low, flowing stream'}
 if(!tt&&!legacy){
  for(const [i,p] of Object.entries(x.art.ap))all[+i].p=p;
  if(x.n===18){all[4].t='Cord, hose and adapters';all[4].b='This inflator plugs into a 12V DC vehicle outlet. Check the fittings and power cord before you leave.'}
  if(x.n===9)all[4].b='When the curtains are open, lower the platform and check that each suction cup sits firmly against the glass.';
 }
 let rich={look:'original',rows:tt?clone(x.mobile):all};
 return legacy?{copy,gallery,rich,legacy:true}:{copy,gallery,rich:Rich.defaults(x,tt,rich)}
}
// Amazon layouts refer to the selected subject. Exports and both previews use this same path.
function photoName(x,p){
 return typeof p==='number'?(p===0?'Main image':p<6?x.ah[p-1]:p<8?names[p]:x.art.extra[p-8]):'Photo'
}
function amazonRow(x,s){
 const v=clone(s);
 v.plain=!s.style;v.place='auto';
 v.t=s.t||({9:{8:'Window perch',10:'By the window'},10:{4:'Removable bowls'},18:{4:'Carry handle',9:'On the go'}}[x.n]?.[s.p])||photoName(x,s.p);
 if(!s.style&&/[一-龥]/.test(v.t))v.t='';
 v.b=s.b||'';return v
}
const layouts={nw:'左上角',ne:'右上角',sw:'左下角',se:'右下角',head:'上方留白',side:'右侧留白',dark:'暗底参数',pin:'局部指示线',measure:'尺寸标注',sizes:'双尺寸对照',count:'套装数量',dual:'对照标注',steps:'分步标注',stack:'上下对照'};
function matchRow(x,p){
 const profile=galleryProfile(x);
 if(profile&&typeof p==='string')return profile.row(p);
 const prev=x.art.gallery.find(a=>a.p===p);
 return amazonRow(x,prev||{p,fit:true})
}
function arrangement(r){
 return r.plain?'不叠字':layouts[r.place&&r.place!=='auto'?r.place:r.style||'head']||'短标注'
}
function drawGallery(c,x,r,im,other){
 const auto=!r.place||r.place==='auto',show=!r.plain&&!!(r.t.trim()||r.b.trim()),mode=show?auto?(r.style||'head'):r.place:'photo';
 const ink=x.ink,body='#263038',ser=([1,3,4,6,8,10,12,13,14,15,24].includes(x.n)),headline=ser?'book':'head';
 const title=r.t.trim(),sub=r.b.trim();
 function shot(X,Y,W,H,opt={}){
  const key=opt.other?r.pair:r.p,photo=opt.other?other:im;
  const [id,area,mul]=card(key,x);
  if(mul===2){box(c,x,key,photo,X,Y,W,H,{fit:true});return}
  const [a,b,w,h]=area,tw=photo.width*w/100,th=photo.height*h/100;
  const [u,v,kw,kh]=(!opt.other&&r.trim)||[0,0,1,1];
  const sx=photo.width*a/100+tw*u,sy=photo.height*b/100+th*v,sw=tw*kw,sh=th*kh;
  const fit=opt.fit??r.fit,sc=fit?Math.min(W/sw,H/sh):Math.max(W/sw,H/sh),dw=sw*sc,dh=sh*sc;
  const ax=fit?.5:opt.x??r.x??.5,ay=fit?.5:opt.y??r.y??.5;
  c.save();c.beginPath();c.rect(X,Y,W,H);c.clip();
  c.drawImage(photo,sx,sy,sw,sh,Math.floor(X+(W-dw)*ax),Math.floor(Y+(H-dh)*ay),Math.ceil(dw),Math.ceil(dh));c.restore()
 }
 function images(X=0,Y=0,W=1500,H=1500){
  if(!other)return shot(X,Y,W,H);
  const gap=12,hh=(H-gap)/2;
  shot(X,Y,W,hh,{other:r.style==='steps'});shot(X,Y+hh+gap,W,hh,{other:r.style!=='steps'})
 }
 function line(x1,y1,x2,y2,col=ink,lw=4){
  c.save();c.strokeStyle=col;c.lineWidth=lw;c.beginPath();c.moveTo(x1,y1);c.lineTo(x2,y2);c.stroke();c.restore()
 }
 function block(X,Y,W,H,sz,col=ink,align='left',font=headline){
  let dy=text(c,title,X,Y,W,Math.round(H*(sub?.60:.96)),sz,col,font,align,2);
  if(sub)text(c,sub,X,Y+dy+(dy?20:0),W,Math.max(75,H-dy-22),Math.min(62,Math.round(sz*.60)),col==='#fff'?'#fff':body,'body',align,2)
 }
 if(mode==='photo'){images();return}
 if(['nw','ne','sw','se'].includes(mode)){
  images();
  const left=mode.endsWith('w'),top=mode[0]==='n',light=auto&&r.light;
  const X=left?82:244,Y=top?80:sub?1202:1285;
  const g=c.createLinearGradient(0,top?0:1500,0,top?530:970),color=light?'255,255,255':'7,13,17';
  g.addColorStop(0,'rgba('+color+','+(light?.95:.76)+')');g.addColorStop(.54,'rgba('+color+','+(light?.71:.40)+')');g.addColorStop(1,'rgba('+color+',0)');
  c.fillStyle=g;c.fillRect(0,top?0:970,1500,530);
  const col=light?ink:'#fff';
  let dy=text(c,title,X,Y,1174,sub?122:140,sub?94:86,col,headline,left?'left':'right',1);
  if(sub)text(c,sub,X,Y+dy+13,1174,94,56,col,'body',left?'left':'right',1);return
 }
 if(mode==='side'){
  const narrow=x.n===23;
  images(0,55,narrow?808:902,1390);
  const X=narrow?867:955;
  block(X,sub?524:581,1448-X,564,96,ink,'left',headline);return
 }
 if(mode==='sizes'){
  shot(24,85,778,1330,{fit:true});
  const X=853;
  const two=(str,yy)=>{
   const match=str.match(/^(.*?\bin)\s+(.+)$/i);
   let dy=text(c,match?match[1]:str,X,yy,590,146,99,ink,'head','left',2);
   if(match)text(c,match[2],X,yy+dy+12,568,145,56,body,'body','left',2)
  };
  two(title,sub?425:634);
  if(sub){line(X,735,1396,735,mix(ink,.7),3);two(sub,850)}return
 }
 if(mode==='measure'){
  const y=192;
  c.save();c.font='bold 97px Arial';let tw=Math.min(1120,c.measureText(title).width+78);c.restore();
  if(title){for(const dir of [-1,1]){let edge=750+dir*653;line(edge,y-35,edge,y+35);line(edge,y,750+dir*(tw/2),y)}}
  text(c,title,750-tw/2,y-54,tw,119,97,ink,'head','center',1);
  if(sub)text(c,sub,90,283,1320,113,54,body,'body','center',1);
  shot(74,384,1352,1054,{fit:true});return
 }
 if(mode==='pin'){
  shot(33,355,1434,1115,{fit:true});
  block(83,61,1334,255,87,ink,'left','head');
  const tx=1500*r.pin[0],ty=1500*r.pin[1];line(95,295,tx,295,ink,5);line(tx,295,tx,ty,ink,5);
  c.beginPath();c.arc(tx,ty,16,0,Math.PI*2);c.fillStyle=ink;c.fill();c.lineWidth=6;c.strokeStyle='#fff';c.stroke();return
 }
 if(mode==='steps'||mode==='stack'){
  if(mode==='steps'){
   shot(0,0,1500,742,{other:true});shot(0,758,1500,742);
   [title,sub].forEach((label,i)=>{if(!label)return;let Y=i*758+40;c.save();c.font='bold 54px Arial';let ww=Math.min(1397,Math.ceil(c.measureText(label).width+70));c.restore();
    rect(c,44,Y,ww,101,'rgba(255,255,255,.95)');text(c,label,79,Y+21,ww-70,70,54,ink,'head','left',1)})
  }else{block(70,50,1360,238,90,ink,'center');shot(20,311,1460,555,{other:true,fit:true});shot(0,905,1500,587,{fit:true})}return
 }
 if(mode==='dark'){
  rect(c,0,0,1500,1500,'#000');shot(0,0,1500,1500,{x:.22,fit:false});block(72,555,745,500,115,'#fff','left','head');return
 }
 if(mode==='dual'){
  const words=[title,sub].filter(Boolean);shot(0,304,1500,1196,{fit:false});
  words.forEach((s,i)=>{const cw=1380/words.length;text(c,s,60+i*cw+22,113,cw-44,126,74,ink,'head','center',1)});
  if(words.length===2)line(750,88,750,228,mix(ink,.7),3);return
 }
 if(mode==='count'){
  block(65,205,1370,356,114,ink,'center',headline);
  if(x.n===7){shot(0,452,1500,655,{fit:true})}else images(30,557,1440,785);return
 }
 const yy=sub?347:238;
 block(70,sub?77:66,1360,sub?247:150,sub?98:100,ink,'center');
 images(0,yy,1500,1500-yy)
}

function aCopy(d){
 return d.rich.rows.map((r,i)=>['0'+(i+1)+'   '+r.t,r.b].join('\n')).join('\n\n')
}
function liveA(x,d){
 const rows=d.rich.rows,h=d.rich.look,heavy=h==='ink'||(h!=='paper'&&[7,12,14,17,18,19,20,25].includes(x.n)),left=d.rich.left??[3,5,7,8,10,12,14,16,18,21,22,24].includes(x.n);
 const balance=Rich.profile(x,false)?' style="text-wrap:balance"':'';
 const pic=i=>'<button type="button" class="a131-img" data-open-a="'+i+'" aria-label="放大 A+ 配图 '+(i+1)+'"><canvas data-q130="a" data-ix="'+i+'" role="img" aria-label="'+e(rows[i].t)+'"></canvas></button>';
 const copy=i=>'<div class="a131-copy">'+(i===0&&x.brand?'<div class="a131-by">'+e(x.brand)+'</div>':'')+'<h3 data-live-title="'+i+'"'+balance+'>'+e(rows[i].t)+'</h3><p data-live-body="'+i+'">'+e(rows[i].b)+'</p>'+(i===4?'<div class="a131-spec">'+x.facts.map(f=>'<span>'+e(f)+'</span>').join('')+'</div>':'')+'</div>';
 const hero=(i,flag)=>'<div class="a131-hero '+(flag?'':'a131-reverse')+'">'+pic(i)+copy(i)+'</div>';
 return '<section class="a131 '+(serif.includes(x.n)?'a131-serif ':'')+(h==='paper'?'a131-paper':'')+'" lang="en" style="--a-ink:'+x.ink+';--a-bg:'+(heavy?x.ink:h==='paper'?'#fff':mix(x.ink,.91))+';--a-fg:'+(heavy?'#fff':x.ink)+';--a-body:'+(heavy?'#f8f9fa':'#303940')+'">'+hero(0,left)+'<div class="a131-features">'+[1,2,3].map(i=>'<div>'+pic(i)+copy(i)+'</div>').join('')+'</div>'+hero(4,!left)+'</section>'
}
function updateA(root,d,i){
 const r=d.rich.rows[i];
 for(const key of ['title','body']){let v=root.querySelector('[data-live-'+key+'="'+i+'"]');if(v)v.textContent=key==='title'?r.t:r.b}
 const cv=root.querySelector('canvas[data-q130="a"][data-ix="'+i+'"]');if(cv)cv.setAttribute('aria-label',r.t)
}


function adapt(x,tt,step,prompt,current){
 if(step===2)return Copy.adapt(x,tt?'tiktok':'amazon',prompt,current);
 const orig=defaultPrompt(x,tt,step),q=prompt.replace(orig,'').trim(),v=base(x,tt);
 const title=q.match(/(?:题目|标题|标题改成|标题改为|标题写成|标题用|标题写|标题设为|标题换成)\s*[：:为]?\s*[「“"《]([^」”"》\n]+)[」”"》]/)
  ||q.match(/change\s+(?:the\s+)?(?:first\s+section\s+)?title\s+to\s*[“"]([^”"\n]+)[”"]/i)
  ||q.match(/change\s+(?:the\s+)?(?:first\s+section\s+)?title\s+to\s*‘([^’\n]+)’/i);
 if(step===3){
  let out=v.gallery;
  if(/只用原图|恢复原主图/.test(q)&&x.mock141!=null)out[0].p=0;
  if(/只用原图|不加字|不要文字|无字|不放文字|去掉文字|纯图|不要图注|去掉标注|不叠字/.test(q))out.forEach(t=>t.plain=true);
  if(!tt&&/只留规格|只标尺寸/.test(q))out.forEach(t=>{if(!['measure','sizes'].includes(t.style)&&!/[0-9]/.test(t.t+' '+t.b))t.plain=true});
  if(!tt&&/按商品恢复|恢复默认标注/.test(q))out=base(x,tt).gallery;
  if(/加上图注|保留图注/.test(q))out.slice(1).forEach(t=>t.plain=false);
  if(/细节优先|先看细节/.test(q))out.splice(1,0,out.splice(2,1)[0]);
  let count=q.match(/(?:只要|只留|保留|只做)\s*([3456三四五六])\s*张/);if(count)out.length=Number(count[1])||'零一二三四五六'.indexOf(count[1]);
  return out
 }
 const out=v.rich;
 const presetLines=new Set(q.split('\n').map(line=>line.trim().toLowerCase().replace(/\.$/,'')));
 if(/浅色|白底|白色背景|留白版/.test(q)||presetLines.has('white background'))out.look='paper';
 if(/深色|深底|深背景/.test(q)||presetLines.has('dark background'))out.look='ink';
 if(/图在左|图片放左|左图右文/.test(q)||presetLines.has('image on the left'))out.left=true;
 if(/图在右|图片放右|右图左文/.test(q)||presetLines.has('image on the right'))out.left=false;
 if(title)out.rows[0].t=title[1];
 if(/精简说明|只留小标题/.test(q)||presetLines.has('shorten the copy'))out.rows.slice(1).forEach(a=>a.b='');return out
}
const range=n=>Array.from({length:n},(_,i)=>i), serif=[1,2,3,4,6,8,10,12,13,14,15,16,24];
function mix(hex,f=.89){return '#'+hex.slice(1).match(/../g).map(k=>Math.round(parseInt(k,16)*(1-f)+255*f).toString(16).padStart(2,'0')).join('')}
const wrap=(c,s,width)=>{
 let words=String(s||'').split(/\s+/),arr=[],line='';
 for(let w of words){if(!w)continue;if(c.measureText(w).width>width){let a='';for(const l of w){if(a&&c.measureText(a+l).width>width){if(line)arr.push(line);arr.push(a);line='';a=''}a+=l}w=a}
  const l=line?line+' '+w:w;if(line&&c.measureText(l).width>width){arr.push(line);line=w}else line=l}
 if(line)arr.push(line);return arr
}
function text(c,s,x,y,w,h,sz,col,style='body',align='left',max=4){
 if(!s||!w||!h)return 0;
 const font=style==='book'?'Georgia, "Times New Roman",serif':'"Helvetica Neue",Arial,sans-serif',weight=style==='book'?400:style==='head'?700:style==='small'?600:400;
 let n=sz,lines=[],lh=1;
 for(;n>=10;n--){c.font=weight+' '+n+'px '+font;lines=wrap(c,s,w);lh=Math.round(n*(style==='body'?1.29:1.12));if(lines.length<=max&&lh*lines.length<=h)break}
 c.save();c.fillStyle=col;c.textBaseline='top';c.textAlign=align;
 lines.forEach((l,i)=>c.fillText(l,x+(align==='center'?w/2:align==='right'?w:0),y+i*lh,w));c.restore();return lh*lines.length
}
function rect(ctx,x,y,w,h,color){ctx.fillStyle=color;ctx.fillRect(x,y,w,h)}
function card(p,x){
 if(x.richLayout?.frames?.[p])return x.richLayout.frames[p];
 if(typeof p==='string')return [p,[0,0,100,100],1];return x.photos[p]||x.photos[0]
}
function box(c,x,p,im,X,Y,W,H,opt={}){
 let [id,rc,num]=card(p,x);const [a,b,w,h]=rc;let sx=im.width*a/100,sy=im.height*b/100,sw=im.width*w/100,sh=im.height*h/100;
 c.save();c.beginPath();c.rect(X,Y,W,H);c.clip();
 if(num===2){const sc=Math.min(H/sh,W/(sw*2.12)),dw=sw*sc,dh=sh*sc;
 for(const j of [0,1])c.drawImage(im,sx,sy,sw,sh,X+W/2+(j?dw*.055:-1.055*dw),Y+(H-dh)/2,dw,dh);c.restore();return}
 const ratio=Math.max((sw/sh)/(W/H),(W/H)/(sw/sh)),contain=opt.fit===true||(!opt.force&&(ratio>(opt.tol||1.46)||[3,5,14,15,19,21,23,24,25].includes(x.n)&&p!==1&&ratio>1.14||x.n===3&&[1,2].includes(p)||x.n===25||x.n===23||x.n===24));
 const factor=contain?Math.min(W/sw,H/sh):Math.max(W/sw,H/sh);
 const nw=sw*factor,nh=sh*factor;
 c.drawImage(im,sx,sy,sw,sh,Math.round(X+(W-nw)/2),Math.round(Y+(H-nh)/2),Math.ceil(nw),Math.ceil(nh));
 c.restore()
}
const fmt=(s)=>s.replace(/\.$/,'');
async function paint(cv,x,tt,kind,idx,data){
 const single=kind==='a',gal=kind==='g',rows=single?[data.rich.rows[idx]]:gal?[data.gallery[idx]]:tt?[data.rich.rows[idx]]:idx===0?[data.rich.rows[0]]:idx===1?data.rich.rows.slice(1,4):[data.rich.rows[4]];
 if(!rows[0])return;
 // A layout is local to this paint operation. Never alter the shared photo table.
 const layout=gal?null:Rich.profile(x,tt);
 if(layout)x={...x,richLayout:layout};
 const token=Symbol();cv.v130=token;
 const photos=await Promise.all([...rows.map(r=>load(card(r.p,x)[0],data.uploads)),...(gal&&!tt&&rows[0].pair!=null?[load(card(rows[0].pair,x)[0],data.uploads)]:[])]);if(cv.v130!==token)return;
 if(single){
  let r=rows[0],im=photos[0],[id,rc,n]=card(r.p,x),u=im.width*rc[2]/100*n,v=im.height*rc[3]/100,ratio=Math.min(1,2200/Math.max(u,v));
  cv.width=Math.max(1,Math.round(u*ratio));cv.height=Math.max(1,Math.round(v*ratio));
  const shotRatio=cv.width/cv.height;
  cv.classList.toggle('a131-bleed',layout?.bleed?.includes(r.p)||shotRatio>=.94&&shotRatio<=(idx===0||idx===4?2.13:1.92)&&![3,5,15,19,21,23,24,25].includes(x.n)&&typeof r.p==='number');
  const g=cv.getContext('2d',{alpha:false});rect(g,0,0,cv.width,cv.height,'#fff');g.imageSmoothingQuality='high';box(g,x,r.p,im,0,0,cv.width,cv.height,{fit:true});return
 }
 const managed=gal&&galleryProfile(x)&&examples25[x.asin].listing.photoIds.includes(rows[0].p);
 // Compose on a square grid. Limit raster enlargement on narrower source photos.
 const edge=managed?Math.min(1500,Math.max(600,Math.round(photos[0].naturalWidth*(idx&&rows[0].trim?rows[0].trim[2]:1)))):1500;
 const w=gal?edge:tt?1000:1464,h=gal?edge:tt?1130:[630,650,536][idx];cv.width=w;cv.height=h;
 // Render captions in the same detached canvas environment as the JPEG exporter.
 // Connected canvases can inherit different font metrics from the page.
 const surface=cv.isConnected&&((managed&&idx&&!rows[0].plain)||(tt&&!gal))?document.createElement('canvas'):cv;
 if(surface!==cv){surface.width=w;surface.height=h}
 const c=surface.getContext('2d',{alpha:false});c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';rect(c,0,0,w,h,'#ffffff');
 let r=rows[0],p=r.p,im=photos[0],ink=x.ink,light=mix(ink,.91),dark='#182128',heading=!tt&&serif.includes(x.n)?'book':'head',txt='#30373d';
 let photo=(x0,y0,ww,hh,opt)=>box(c,x,p,im,x0,y0,ww,hh,opt);
 const orient=card(p,x)[1],ratio=im.width*orient[2]/(im.height*orient[3]);
 const whitespace=[3,5,15,21,23,24,25].includes(x.n);
 if(gal){
  if(idx===0){const gap=x.n===11||x.n===20?60:48;photo(gap,gap,w-gap*2,h-gap*2,{fit:true});return}
  if(managed||(!tt&&!data.legacy)){
   c.scale(w/1500,h/1500);
   drawGallery(c,x,r,im,photos[1]);
   if(surface!==cv)cv.getContext('2d',{alpha:false}).drawImage(surface,0,0);
   return
  }
  if(r.plain){photo(0,0,w,h,{fit:true});return}
  const style=tt?3:ratio<.79?2:([1,2,4,6,8,10,11,12,13,14,15,16,21,24].includes(x.n)?1:0);
  if(style===2){
   const goal=Math.max(680,Math.min(875,ratio*1380));photo(0,75,goal,1350,{fit:true});
   const X=goal+54,W=w-X-58;
   rect(c,X,559,72,7,ink);let n=text(c,r.t,X,609,W,316,82,ink,heading,'left',3);text(c,r.b,X,642+n,W,348,45,txt,'body','left',5);
  }else if(style===1){
   const goal=ratio>1.9?820:ratio>1.36?975:1050;
   const upper=idx===2||idx===5;
   const pad=whitespace?44:0;
   const ay=upper?h-goal:0,ty=upper?0:goal,th=h-goal;
   rect(c,0,ty,w,th,light);photo(pad,ay+pad,w-pad*2,goal-pad*2,{tol:1.48});
   const Y=ty+(th-266)/2;
   let n=text(c,r.t,80,Y,1340,124,87,ink,heading,'center',1);
   text(c,r.b,135,Y+n+32,1230,165,46,txt,'body','center',2)
  }else if(style===3){
   const dh=ratio<.90?1070:ratio>1.8?828:1000;
   photo(0,0,w,dh,{tol:1.23});rect(c,0,dh,w,h-dh,'#ffffff');rect(c,75,dh+64,82,9,ink);
   let n=text(c,r.t,75,dh+108,1350,138,85,ink,'head','left',1);text(c,r.b,75,dh+143+n,1300,h-dh-n-175,50,txt,'body','left',3)
  }else{
   const dh=ratio>1.85?804:ratio<1.13?1070:960;
   photo(0,0,w,dh,{tol:1.40});rect(c,0,dh,w,h-dh,ink);
   let y=dh+Math.max(67,(h-dh-236)/2),n=text(c,r.t,88,y,1324,130,85,'#ffffff','head','left',1);
   text(c,r.b,90,y+n+30,1295,170,47,mix(ink,.91),'body','left',2)
  }return
 }
 const rich=data.rich,paper=rich.look==='paper',deep=rich.look==='ink',deepDefault=[7,12,14,17,18,19,20,25].includes(x.n);
 const heavy=deep||!paper&&deepDefault,bg=heavy?ink:paper?'#ffffff':light,fg=heavy?'#ffffff':ink,blend=heavy?mix(ink,.87):txt;
 if(tt){
  const dh=layout?.frames?.[p]?Math.min(870,Math.round(w/ratio)):ratio>1.57?584:710,sw=(idx===0?bg:'#ffffff');rect(c,0,dh,w,h-dh,sw);
  photo(0,0,w,dh,{tol:1.33});let y=dh+55;
  const high=idx===0&&heavy,h1=text(c,r.t,55,y,888,154,60,high?'#ffffff':ink,'head','left',2);
  text(c,r.b,56,y+h1+21,875,h-dh-h1-109,35,high?blend:txt,'body','left',5);
  if(surface!==cv)cv.getContext('2d',{alpha:false}).drawImage(surface,0,0);
  return
 }
 if(idx===0){
  const left=rich.left??[3,5,7,8,10,12,14,16,18,21,22,24].includes(x.n);
  let ww=ratio<.9?575:ratio<1.27?708:ratio>2.05?928:862;
  const X=left?ww+56:62,W=w-ww-118;
  rect(c,0,0,w,h,bg);rect(c,left?0:w-ww,0,ww,h,'#fff');
  photo(left?0:w-ww,0,ww,h,{tol:1.46});
  if(x.brand)text(c,x.brand.toUpperCase(),X,76,W,42,24,fg,'small','left',1);
  rect(c,X,142,60,4,fg);
  let l=text(c,r.t,X,187,W,202,64,fg,heading,'left',r.t===layout?.rows[0].t?1:3);text(c,r.b,X,213+l,W,h-242-l,30,blend,'body','left',7);return
 }
 if(idx===1){
  const cw=448,gap=27;
  for(let i=0;i<3;i++){let a=rows[i],X=33+(cw+gap)*i;
   box(c,x,a.p,photos[i],X,36,cw,340,{tol:1.45});
   let l=text(c,a.t,X,418,cw-9,92,37,ink,heading,'left',2);text(c,a.b,X,435+l,cw-16,h-456-l,25,txt,'body','left',4)
  }return
 }
 const left=!(rich.left??[3,5,7,8,10,12,14,16,18,21,22,24].includes(x.n));let ww=ratio<.9?525:ratio<1.35?615:805;
 const X=left?ww+54:57,W=w-ww-108;
 const darkEnd=deep||heavy&&layout?.darkEnd;
 rect(c,0,0,w,h,paper?'#fff':darkEnd?ink:light);rect(c,left?0:w-ww,0,ww,h,'#fff');photo(left?0:w-ww,0,ww,h,{tol:1.34,force:layout?.bleed?.includes(p)});
 const z=darkEnd?'#fff':ink,z2=darkEnd?blend:txt;
 let l=text(c,r.t,X,40,W,114,51,z,heading,'left',r.t===layout?.rows[4].t?1:2);
 text(c,r.b,X,58+l,W,306-l-40,28,z2,'body','left',6);
 rect(c,X,330,W,1,darkEnd?mix(ink,.45):mix(ink,.65));
 x.facts.forEach((a,i)=>text(c,a,X,354+i*49,W,42,28,z,'small','left',1))
}
function strip(x,tt,d){if(!tt)return liveA(x,d);return [0,1,2].map((n)=>'<canvas role="img" width="1000" height="1130" data-q130="r" data-ix="'+n+'" aria-label="'+e(tt?d.rich.rows[n].t:n===1?d.rich.rows.slice(1,4).map(r=>r.t).join(' · '):d.rich.rows[n?4:0].t)+'"></canvas>').join('')}
function stage(x,tt,d,which,price,includeFilm=true){
 const cp=d.copy,thumbs=d.gallery.map((s,i)=>'<button type="button" class="v130-mini" data-vpic="'+i+'" aria-pressed="'+(i===which)+'" aria-label="图片 '+(i+1)+'"><canvas data-q130="g" data-ix="'+i+'"></canvas></button>').join('');
 const view=window.FCListingCopyView;
 const highlight='';
 const facts='<div class="v130-facts">'+x.facts.map(s=>'<span>'+e(s)+'</span>').join('')+'</div>';
 const points=cp.bullets.filter(s=>s.trim()).map(v=>'<li>'+view.point(v)+'</li>').join('');
 return '<article class="v130-shop '+(tt?'v130-tt':'')+'" lang="en"><div class="v130-top"><div class="v130-media">'+(d.gallery[which]?'<button type="button" class="v130-large" aria-label="查看大图" data-vfull="'+which+'"><canvas role="img" data-q130="g" data-ix="'+which+'" aria-label="'+e(d.gallery[which].t||cp.title)+'"></canvas></button>':'')+FG31.box(x,tt,includeFilm)+'<div class="v130-roll">'+thumbs+FG31.thumb(x,tt,includeFilm)+'</div></div>'+
 '<div class="v130-text" data-user-content><h1>'+e(cp.title)+'</h1>'+highlight+(x.brand?'<div class="v130-brand">'+e(x.brand)+'</div>':'')+
 (price?'<div class="v130-price">$'+e(Number(price).toFixed(2))+'</div>':'')+(tt?'':'<h2>Top highlights</h2>')+facts+
 (points?'<h2>'+(tt?'Product Highlights':'About This Item')+'</h2><ul>'+points+'</ul>':'')+'</div></div>'+
 '<div class="v130-description"><div class="lc-buyer-desc" data-user-content><h2>Product Description</h2>'+view.paragraphs(cp.desc)+'</div>'+
 '<div class="v130-art">'+strip(x,tt,d)+'</div></div></article>'
}
async function draw(root,x,tt,d){
 let canvases=[...root.querySelectorAll('canvas[data-q130]')];let done=new Map();
 for(const c of canvases){const k=c.dataset.q130,i=Number(c.dataset.ix),id=k+i;
  if(done.has(id)){let old=done.get(id);c.width=old.width;c.height=old.height;c.getContext('2d').drawImage(old,0,0)}
  else{await paint(c,x,tt,k,i,d);done.set(id,c)}
  c.dataset.valid='1'
 }return canvases.length
}
function bl(canvas){return new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('图像导出失败')),'image/jpeg',.943))}
async function file(x,tt,d,k,i){let c=document.createElement('canvas');await paint(c,x,tt,k,i,d);const b=await bl(c);c.width=c.height=1;return b}
function save(b,n){let u=URL.createObjectURL(b),a=document.createElement('a');a.href=u;a.download=n;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),10000)}
function words(x,tt,d){
 return [Copy.exportText(d.copy,tt?'tiktok':'amazon'),'',tt?'Product details':'A+ Content',...d.rich.rows.map(r=>r.t+'\n'+r.b)].join('\n')
}
async function bundle(x,tt,d){
 const fileList=[['Listing.txt',new Blob([words(x,tt,d)])]];
 if(x.review141)fileList.push(['Review-before-use.txt',new Blob([x.note])]);
 for(let k of ['g','r'])for(let j of range(k==='g'?d.gallery.length:3))fileList.push([(k==='g'?'Gallery':tt?'Description':'Aplus')+'-'+('0'+(j+1)).slice(-2)+'.jpg',await file(x,tt,d,k,j)]);
 if(!tt){
  fileList.push(['Aplus/Copy.txt',new Blob([aCopy(d)])]);
  for(let j=0;j<5;j++)fileList.push(['Aplus/Photo-0'+(j+1)+'.jpg',await file(x,false,d,'a',j)])
 }
 const enc=new TextEncoder(),loc=[],catalog=[];let off=0,csize=0;
 const table=range(256).map(u=>{for(let j=0;j<8;j++)u=(u&1)?0xedb88320^(u>>>1):u>>>1;return u});
 function buf(n,items){let b=new Uint8Array(n),v=new DataView(b.buffer);for(const [i,w,val] of items)v[w==2?'setUint16':'setUint32'](i,val,true);return b}
 for(const [name,blob] of fileList){const key=enc.encode(name),ab=new Uint8Array(await blob.arrayBuffer());let crc=-1;for(let b of ab)crc=(crc>>>8)^table[(crc^b)&255];crc=(crc^-1)>>>0;
  let hdr=[[4,2,20],[6,2,2048],[12,2,0x5d86],[14,4,crc],[18,4,ab.length],[22,4,ab.length],[26,2,key.length]];
  loc.push(buf(30,[[0,4,0x04034b50],...hdr]),key,ab);catalog.push(buf(46,[[0,4,0x02014b50],[4,2,20],...hdr.map(([o,z,v])=>[o+2,z,v]),[42,4,off]]),key);off+=30+key.length+ab.length;csize+=46+key.length}
 const n=fileList.length;return new Blob([...loc,...catalog,buf(22,[[0,4,0x06054b50],[8,2,n],[10,2,n],[12,4,csize],[16,4,off]])],{type:'application/zip'})
}
return {byID,e,names,channel,photoName,matchRow,defaultPrompt,upgradeGallery,arrangement,updateA,aCopy,layouts,base,adapt,paint,draw,strip,stage,file,save,words,bundle,clone,range,card}
})();

const overrides141={"9":{"warn":"空床白底图为 AI 模拟。请核对支架、四个吸盘及外罩件数，正式使用前换成空床实拍。","workingTitle141":"AMOSIJOY Foldable Cat Window Perch, Large Gray Hammock with Metal Frame and 4 Suction Cups","specs":{"安装方式":"4 个吸盘","床面":"绒面与网面","结构":"可折叠"}},"11":{"warn":"选品表标 35 × 24 英寸，相册图标 36 × 24 英寸。默认草稿暂留空，请平铺复量长宽。","workingTitle141":"Motsamla Gray Cat Litter Mat, Looped PVC Litter Trapping Pad for Litter Box Areas","spec":""},"23":{"warn":"每盒 24 支，共两盒 48 支。双盒图由同一张单盒照排版，发布前请补拍两盒同框及实物试色。","workingTitle141":"Crayola Colored Pencils, 2 Boxes of 24 Pre-Sharpened Pencils, 48 Pencils Total for School and Home","spec":"2 盒 × 24 支，共 48 支","specs":{"包装规格":"每盒 24 支，共 2 盒","套装总数":"48 支"}},"24":{"warn":"到手是钩针材料包，玩偶是成品示例。现有局部图取自同一张套装照，需核对配件并补拍材料平铺和起针过程。","workingTitle141":"PIPAPI Beginner Crochet Kit, 3 DIY Animal Patterns with Yarn, Crochet Hook, Accessories and Step-by-Step Video Tutorials","spec":"DIY 材料包 · 3 种动物图案","specs":{"主题":"猫头鹰、企鹅、青蛙","包装内容":"毛线、钩针及辅件，含教程","商品形态":"DIY 材料包"}},"25":{"warn":"白底线盘为 AI 模拟，花瓶仅作打印示例。资料中的品牌和盘型有冲突，品牌栏暂留空，请按实物标签核对品牌、盘型与净重。","workingTitle141":"Silk Purple PLA 3D Printer Filament, 1.75 mm, 1 kg Spool, Glossy Dark Violet Finish for Compatible FDM Printers","name":"1.75 mm 丝绸紫 PLA 3D 打印线材","brand":""}};
for(const row of C25.items)if(overrides141[row.n])Object.assign(row,overrides141[row.n]);
const originals130={};
for(const item of C130.items){
 const x=examples25[item.asin],ids=Array.from(new Set(item.photos.map(p=>p[0]).filter(id=>!id.startsWith('mock141_'))));
 const counts={v:0,a:0,g:0,o:0};
 for(const id of ids){
  const kind=id.split('_')[1].slice(0,1),label=({v:'同款演示画面',a:'原详情图',g:'商品相册',o:'原款主图'})[kind]+' '+(++counts[kind]);
  B.assets[id]={src:C130.pix[id],name:item.name+' · '+label,shot:label,kind:'own',simulated:false};
 }
 originals130[x.asin]=[x.img,...ids.filter(k=>!k.endsWith('_o1'))];
 for(const id of x.shots122)if(B.assets[id])B.assets[id].simulated=true;
}
function originalSet130(x){return originals130[x.asin].slice()}

const W130=(()=>{
const V=V130,fieldKeys={2:'copy',3:'gallery',4:'rich'},steps=listingStages,name=st=>stepsForChannel()[st][0];
const x=()=>V.byID[S.catalog25],tt=()=>isTikTok(),idx=()=>Number(tt());
let preview=0;
function read(){
 const d=D();if(!d.w130)d.w130={p:[...x().prompts[idx()]],ran:{},res:{},edited:{}};
 const copyChanged=Copy.upgrade(d.w130,x(),S.channel);
 const galleryChanged=V.upgradeGallery(d.w130,x(),tt());
 const richChanged=Rich.upgrade(d.w130,x(),tt(),()=>V.base(x(),tt(),true).rich);
 if(copyChanged||galleryChanged||richChanged)soon();
 return d.w130
}
function ready(stage){return !!read().res[fieldKeys[stage]]}
function changed(stage){const r=read();return ready(stage)&&r.ran[stage]!==r.p[stage-2]}
function data(){return Object.assign(V.base(x(),tt()),read().res)}
const btn=(a,msg,val='',cl='plain',extra='')=>'<button type="button" data-w130="'+a+'" data-z="'+h(val)+'" class="'+cl+'" '+extra+'>'+h(msg)+'</button>';
const slot=(k,i)=>'<canvas data-q130="'+k+'" data-ix="'+i+'" role="img" aria-label="'+(k==='g'?'商品图':'图文模块')+' '+(i+1)+'"></canvas>';
const tool=(a,msg,i,c)=>btn(a,msg,i,c||'plain');
function sync(){
 const st=D().stage,r=read(),n=steps.indexOf(st),item=x(),ps=st>=2&&st<=4;
 $('#heading').textContent=name(st);
 $('#intro').textContent=st===0?'两平台共用商品资料。上架图文优先采用原商品图片与同款使用画面。':st===7?'预览美国站英文商品页。未生成的部分先展示示例，手动修改以当前草稿为准。':item.name+' · '+(st===2?(tt()?'英文商品名、三条短卖点与描述':'英文标题、商品亮点、卖点、描述与搜索关键词'):st===3?'主图和副图可换图、排序或单张下载。':tt()?'在手机宽度下检查三段详情图文。':'查看完整 A+，编辑图文后可下载每个模块。');
 $('#productName').textContent=case25().brand||item.asin;$('#sideDraft').textContent=item.name;
 $('#count').textContent=platformName()+' 美国站　/　商品上架';
 $('#modeLabel').textContent=st===3?'':'离线演示';
 $('#footstep').textContent='第 '+(n+1)+' 步，共 '+steps.length+' 步';
 $('#primary').disabled=busy;
 $('#primary').textContent=st===2?copyEditor.primaryLabel():st===7?'下载本款图文包':ps&&!ready(st)?'生成'+name(st):ps&&changed(st)?st===4&&!api.materials()?'按要求更新':'按提示词更新'+name(st):'下一步 · '+name(steps[n+1]);
 $('#back').disabled=busy||st===0;
 if(st===5||st===6)F31.sync(st);
 if(api.materials()&&st>=2){$('#footstep').textContent='素材 '+(st-1)+' / 6';$('#back').disabled=busy||st===2}
}
function refs(){
 const selected=pickedRefs();
 const chosen=(selected.length?'<details class="v130-proof"><summary>我选的参考商品 · '+selected.length+'</summary><div class="v130-examples">'+selected.map(v=>'<div>'+(v.pictures?.[0]?photoBtn(v.pictures[0],'',v.title||v.short):'')+'<div><span data-user-content>'+h(v.title||v.short)+'</span><br>'+link(v.url,'查看商品 ↗')+'</div></div>').join('')+'</div></details>':'');
 if(D().stage===3)return chosen;
 const item=x(),r=item.ref[S.channel];
 const title=a=>listingEnglish()?referenceTitle(a):a.short;
 const original=item.why[idx()],englishNote=window.FCCampaignReferenceNotes?.[item.n]?.[idx()];
 const evidence=listingEnglish()&&!englishNote
  ?'<details lang="zh-Hans" data-user-content><summary lang="en">Original reference notes</summary><p>'+h(original)+'</p></details>'
  :'<p>'+h(listingEnglish()?englishNote:original)+'</p>';
 const metrics=a=>listingEnglish()
  ?[listingCopy(a.period),listingCopy(a.metric),a.photos+' product images',a.aplus?a.aplus+' A+ modules':''].filter(Boolean).join(' · ')
  :a.period+' · '+a.metric+' · '+a.photos+' 张商品图'+(a.aplus?' · '+a.aplus+' 个 A+ 模块':'');
 return '<details class="v130-proof"><summary>样稿参考了什么<span>'+h(r.map(title).join(listingEnglish()?' / ':'　/　'))+'</span></summary><div class="v130-evidence">'+evidence+
 '<div class="v130-examples">'+r.map(a=>'<div>'+photoBtn(a.img,'',title(a))+'<div><b>'+h(title(a))+'</b><small>'+h(metrics(a))+'</small>'+link(a.url,'原商品页 ↗')+'</div></div>').join('')+
 '</div><p class="small">样稿依据存档编写。「货源与成本」中勾选的竞品供对照，离线演示不会根据新链接重写。</p></div></details>'+
 chosen;
}
function promptCopy(st,value) {
 const profile=case25().listing?.gallery;
 if(st===3&&profile&&(value===profile.prompt||value.startsWith(profile.prompt+'\n'))){
  const tail=value.slice(profile.prompt.length);
  if(listingEnglish())return profile.promptEnglish+tail.replace(/\n(副图不加字|只留规格|细节优先|只留四张)。(?=\n|$)/g,(_,line)=>'\n'+listingCopy(line)+'.');
  if(window.UII18n?.locale==='zh-Hant')return window.UII18n.toT(profile.prompt)+tail.replace(/\n(副图不加字|只留规格|细节优先|只留四张)。(?=\n|$)/g,line=>window.UII18n.toT(line));
 }
 if(st!==4)return value;
 const original=Rich.brief(x(),tt()),translated=Rich.profile(x(),tt())?.english||window.FCCampaignRichPrompts?.[x().n-1]?.[idx()];
 if(!api.materials())return Rich.requestText(value,original,translated);
 if(!listingEnglish()||!translated)return value;
 const copy=value===original||value.startsWith(original+'\n')?translated+value.slice(original.length):value;
 return copy.replace(/\n(白色背景|深色背景|精简说明|图在左|图在右)。(?=\n|$)/g,(_,line)=>'\n'+listingCopy(line)+'.');
}

function prompt(st){
 const current=read(),copy=promptCopy(st,current.p[st-2]),presets=st===3?(tt()?['副图不加字','细节优先','只留四张',...(x().mock141!=null?['恢复原主图']:[])]:['副图不加字','只留规格','细节优先','只留四张',...(x().mock141!=null?['恢复原主图']:[])]):tt()?['白色背景','深色背景','精简说明']:['白色背景','深色背景','图在左','图在右'];
 if(st===3||!api.materials())return '<section class="v130-request"><div class="lc-settings-heading"><label for="v130-prompt">制作要求</label>'+btn('reset','恢复默认')+'</div><textarea rows="3" id="v130-prompt" data-write130="request">'+h(copy)+'</textarea><div class="v130-help">'+presets.map(v=>btn('append',v,v,'quiet')).join('')+'</div></section>'+(st===4?richReferences():refs());
 const tip=st===3?(tt()?'可在生成后更换照片、调整顺序或图注。':'生成后可逐张开关标注、更换位置和排序。原片已印的字会保留。'):'还支持写「首屏标题改为“你的英文标题”」。';
 return '<section class="panel v130-request"><div class="panelhead"><h2><label for="v130-prompt">商家给 AI 的提示词</label></h2>'+btn('reset','恢复示例')+'</div><textarea rows="3" id="v130-prompt" data-write130="request">'+h(copy)+'</textarea><div class="v130-help"><span>试试追加</span>'+presets.map(v=>btn('append',v,v,'quiet')).join('')+'</div><p class="small">离线演示会套用预制英文稿和上方指令。'+tip+' 其他自由要求会保存，未接入实时生成。</p></section>'+refs()+(x().note?'<p class="v130-note">'+h(x().note)+'</p>':'')
}
function resultHeader(st){
 return '<div class="v130-hd"><h2>'+h(st===3?'商品相册':tt()?'手机详情图文':'A+ 展示效果')+'</h2><div>'+btn('regen','重新生成')+'</div></div>'
}
const edit=(label,value,what,i='0',k='',rows=1)=>'<label class="v130-entry"><span>'+h(label)+'</span><textarea data-write130="'+what+'" data-z="'+i+'" data-property="'+k+'" rows="'+rows+'">'+h(value)+'</textarea></label>';
function galleryOptions(p){
 const item=x(),listing=case25().listing;
 if(listing?.gallery){
  const ids=[...listing.photoIds,...S.photos.filter(id=>S.assetMeta[id]&&src(id))];
  // An edited legacy row can still be displayed, without making its obsolete
  // crop or video frame available for new selections.
  const current=ids.includes(p)?'':'<option hidden disabled selected>'+listingCopy('当前配图')+'</option>';
  return current+ids.map((id,i)=>option(id,S.assetMeta[id]?'上传图片 '+(i-listing.photoIds.length+1):
   listingEnglish()?asset(id).english:asset(id).name,p)).join('');
 }
 const choices=item.photos.map((v,j)=>{
  const label=j===item.mock141?'白底主图':j===0?(item.mock141!=null?'场景图':'主图'):V.photoName(item,j);
  return option(j,label,p);
 });
 const photos=S.photos.map((id,i)=>option(id,(S.assetMeta[id]?'上传图片 ':'商品照片 ')+(i+1),p));
 return '<optgroup label="主图与细节备选">'+choices.join('')+'</optgroup>'+
  (photos.length?'<optgroup label="商品照片">'+photos.join('')+'</optgroup>':'');
}
function choose(p,scope,i){
 if(scope==='gallery')return '<label class="v130-select"><span>配图</span><select data-switch130="gallery" data-z="'+i+'">'+galleryOptions(p)+'</select></label>';
 if(scope==='rich'&&!api.materials()){
  const item=x(),t=Rich.text;
  const choices=item.photos.map((_,j)=>option(j,Rich.photoLabel(item,j,j,V.photoName(item,j)),p));
  const ids=typeof p==='string'&&!S.photos.includes(p)&&src(p)?[...S.photos,p]:S.photos;
  const photos=ids.map((id,j)=>option(id,Rich.photoLabel(item,id,j,asset(id).shot||aname(id)),p));
  return '<label class="v130-select" data-no-i18n><span>'+t('配图','Image')+'</span><select data-switch130="rich" data-z="'+i+'">'+
   '<optgroup label="'+t('主图与细节备选','Main and detail images')+'">'+choices.join('')+'</optgroup>'+
   '<optgroup label="'+t('商品信息中的其他照片','Product photos')+'">'+photos.join('')+'</optgroup></select></label>';
 }
 return '<label class="v130-select"><span>配图</span><select data-switch130="'+scope+'" data-z="'+i+'"><optgroup label="主图与细节备选">'+x().photos.map((v,j)=>option(j,j===0?(x().mock141!=null?'原始场景图':'主图'):j<6?x().ah[j-1]:j<8?V.names[j]:V.photoName(x(),j),p)).join('')+'</optgroup><optgroup label="商品信息中的其他照片">'+S.photos.map(k=>option(k,name122(k,case25())+(asset(k).simulated?' · 模拟':''),p)).join('')+'</optgroup></select></label>'
}
function markControls(r,i){
 if(tt())return '<label class="v130-tick"><input type="checkbox" data-vtext="'+i+'" '+(!r.plain?'checked':'')+'> 显示图注</label>'+edit('图片标题',r.t,'gallery',i,'t',2)+edit('一句说明',r.b,'gallery',i,'b',3);
 let loc=['auto','nw','ne','sw','se','head','side'];
 let sel='<label class="v131-layout">标注位置<select data-place131="'+i+'">'+loc.map(v=>option(v,v==='auto'?'按画面建议 · '+V.layouts[r.style||'head']:V.layouts[v],r.place||'auto')).join('')+'</select></label>';
 return '<label class="v130-tick"><input type="checkbox" data-vtext="'+i+'" '+(!r.plain?'checked':'')+'> 在图上加字</label><div class="v131-controls" '+(r.plain?'hidden':'')+'>'+sel+edit('短标注',r.t,'gallery',i,'t',1)+edit('补充信息（选填）',r.b,'gallery',i,'b',2)+'</div>'+btn('default-photo','恢复这张的建议排版',i,'plain v131-reset')
}
function tally(g){
 const n=g.slice(1).filter(r=>!r.plain&&(r.t.trim()||r.b.trim())).length;
 return '副图中有 '+(g.length-1-n)+' 张不加字，'+n+' 张带标注。'
}
function refreshMarks(){
 if(tt())return;const g=read().res.gallery;if(!g)return;
 const h=document.getElementById('am131-tally');if(h)h.textContent=tally(g);
 document.querySelectorAll('[data-mark131]').forEach(el=>{const r=g[+el.dataset.mark131];if(r)el.textContent=(!r.t.trim()&&!r.b.trim())?'不叠字':V.arrangement(r)})
}
function photos(d){
 return (tt()?'':'<div class="v131-summary"><span id="am131-tally">'+tally(d.gallery)+'</span></div>')+'<div class="v130-edit-grid">'+d.gallery.map((r,i)=>'<section><button class="v130-poster" type="button" data-w130="bigg" data-z="'+i+'" aria-label="查看第 '+(i+1)+' 张大图">'+slot('g',i)+'</button><div class="v130-gtitle"><b>'+(i?'副图 '+i:'主图')+(!tt()&&i?'<span class="v131-state" data-mark131="'+i+'">'+h(V.arrangement(r))+'</span>':'')+'</b>'+tool('saveg','下载',i)+'</div><div class="v130-ops">'+(i?tool('front','设为主图',i):'')+(i>1?tool('prev','前移',i):'')+(i>0&&i<d.gallery.length-1?tool('next','后移',i):'')+(i?tool('drop','移除',i):'')+'</div><details><summary>调整图片'+(i?(tt()?'与图注':'与标注'):'')+'</summary>'+choose(r.p,'gallery',i)+(i?markControls(r,i):'<p class="small">主图仅展示图片。</p>')+'</details></section>').join('')+'</div>'+(d.gallery.length<6?'<div class="v130-more">'+btn('add','增加一张副图','','quiet')+'</div>':'')
}
function story(d){
 return '<div class="v130-pub '+(tt()?'v130-phone-layout':'')+'"><div class="v130-art '+(tt()?'v130-mobile':'')+'">'+V.strip(x(),tt(),d)+'</div><aside class="v130-edit"><div class="v130-hd"><h3>编辑图文</h3></div>'+d.rich.rows.map((r,i)=>'<details '+(!i?'open':'')+'><summary>'+(tt()?'第 '+(i+1)+' 屏':(['首屏','细节一','细节二','细节三','收尾'])[i])+'</summary>'+choose(r.p,'rich',i)+edit('标题',r.t,'rich',i,'t',2)+edit('正文',r.b,'rich',i,'b',4)+'</details>').join('')+'<div class="v130-savearea">'+(tt()?'':'<b>分开下载</b><div>'+btn('copy-a','A+ 正文','','quiet')+[0,1,2,3,4].map(i=>tool('savea','配图 '+(i+1),i,'quiet')).join('')+'</div><p class="small">上方预览中图片与文字分别排版，点图可放大。下方另提供三幅合成效果图。</p>')+'<b>'+(tt()?'下载图文':'下载整幅效果图')+'</b><div>'+[0,1,2].map(i=>tool('saver','第 '+(i+1)+(tt()?' 屏':' 幅'),i,'quiet')).join('')+'</div></div></aside></div>'
}
// The presentation controls are scoped to a product and platform. The original draft is
// created only after the merchant explicitly uses the base material or generates it.
const workViews = new Map();
function workView(stage) {
 const key=[S.catalog25,S.channel,stage].join('/');
 if(!workViews.has(key))workViews.set(key,{editing:false,settings:false,index:0});
 return workViews.get(key);
}
function optionButton(kind,title,i,selected){
 return btn(kind,title,i,'lc-selector','aria-pressed="'+String(selected)+'"');
}
function albumWorkspace(d,view) {
 const rows=d.gallery, count=rows.length;
 if(!count)return '<div class="empty">相册暂无图片。</div>';
 const index=Math.min(view.index,count-1), row=rows[index];
 const thumbs=rows.map((r,i)=>'<button type="button" data-w130="select-asset" data-z="'+i+'" aria-pressed="'+(i===index)+'" aria-label="'+(i?'副图 '+i:'主图')+'">'+slot('g',i)+'<span>'+(i?'副图 '+i:'主图')+'</span></button>').join('');
 const actions=view.editing?'<div class="lc-image-actions">'+(index?tool('front','设为主图',index):'')+(index>1?tool('prev','前移',index):'')+(index>0&&index<count-1?tool('next','后移',index):'')+(index?tool('drop','移除',index):'')+(count<6?btn('add','添加副图'):'')+'</div>':'';
 const inspector=view.editing?'<section class="lc-inspector"><h3>'+(index?'副图 '+index:'主图')+'</h3>'+choose(row.p,'gallery',index)+(index?markControls(row,index):'')+actions+'</section>':'';
 return '<div class="lc-album '+(view.editing?'lc-editing':'')+'"><div class="lc-album-canvas"><button type="button" data-w130="bigg" data-z="'+index+'" class="lc-photo-hero" aria-label="放大当前图片">'+slot('g',index)+'</button><div class="lc-album-footer"><b>'+(index?'副图 '+index:'主图')+'</b><span>'+(index+1)+' / '+count+'</span>'+tool('saveg','下载图片',index)+'</div></div>'+inspector+'<nav class="lc-thumbs" aria-label="相册图片">'+thumbs+'</nav></div>';
}
function richWorkspace(d,view) {
 const rows=d.rich.rows,i=Math.min(view.index,rows.length-1),r=rows[i];
 const names=tt()?rows.map((_,idx)=>'第 '+(idx+1)+' 屏'):['首屏','细节一','细节二','细节三','收尾'];
 const tabs=names.map((n,idx)=>optionButton('select-asset',n,idx,i===idx)).join('');
 const editPanel=view.editing&&r?'<aside class="lc-inspector"><div class="lc-selector-bar" aria-label="图文模块">'+tabs+'</div>'+choose(r.p,'rich',i)+edit('标题',r.t,'rich',i,'t',2)+edit('正文',r.b,'rich',i,'b',4)+(tt()?tool('saver','下载本屏',i):tool('savea','下载配图',i))+'</aside>':'';
 const downloads='<div class="lc-rich-downloads">'+btn('copy-a','导出正文')+[0,1,2].map(n=>tool('saver','下载第 '+(n+1)+(tt()?' 屏':' 幅'),n)).join('')+'</div>';
 return '<div class="lc-rich '+(view.editing?'lc-editing ':'')+(tt()?'lc-phone':'')+'"><div class="lc-rich-stage"><div class="v130-art '+(tt()?'v130-mobile':'')+'">'+V.strip(x(),tt(),d)+'</div></div>'+editPanel+'</div>'+downloads;
}
function editorWorkspace(st) {
 const d=data(),view=workView(st),isReady=ready(st);
 if(!isReady)view.editing=false;
 const title=st===3?'商品相册':tt()?'手机详情图文':'A+ 图文';
 const output=st===3?albumWorkspace(d,view):richWorkspace(d,view);
 const status=!isReady?(st===4?Rich.text('草稿','Draft'):'默认相册'):changed(st)?'要求已更改':read().edited[st]?'已编辑':'已生成';
 return '<div class="lc-workspace"><section id="v130-output"><header class="lc-output-head"><div><span class="lc-status">'+status+'</span><h2>'+title+'</h2></div><div class="lc-output-actions">'+
 btn('edit-visual',view.editing?'查看效果':st===4?Rich.text('编辑图文','Edit content'):'编辑',st,'quiet','aria-pressed="'+String(view.editing)+'"')+
 btn('visual-settings','制作设置',st,'plain','aria-expanded="'+String(view.settings)+'"')+
 '</div></header>'+output+'</section>'+
 (view.settings?'<aside class="lc-settings">'+prompt(st)+'<div class="lc-settings-actions">'+btn('regen',isReady?'按要求更新':'按要求生成',st,'quiet')+'</div></aside>':'')+'</div>';
}

function body(st){
 if(st===2)return copyEditor.workspace();
 if(st>=3&&st<=4&&!api.materials())return editorWorkspace(st);
 if(st===5)return F31.story();if(st===6)return F31.video();
 const r=read(),d=data();
 if(st===7){preview=0;return '<div class="lc-buyer-frame '+(tt()?'lc-phone':'')+'"><div class="lc-buyer-top"><strong>'+V.channel(tt())+'</strong><span>美国站 · 买家视图</span></div><div class="v130-result">'+V.stage(x(),tt(),d,0,offer().price,window.FCVideoLab?true:F31.state().include)+'</div></div>'}
 if(api.materials()&&!ready(st)){
  const preview=st===4?V.strip(x(),tt(),d):'<div class="fc-gallery-preview">'+d.gallery.map((row,i)=>'<button data-vfull="'+i+'" type="button" aria-label="查看第 '+(i+1)+' 张图片">'+slot('g',i)+'</button>').join('')+'</div>';
  return '<div class="v130-flow">'+prompt(st)+'<div id="v130-output">'+(st===3?'':'<div class="fc-preview-note"><strong>样稿预览</strong><span>按上方要求生成后，可在这里编辑。</span></div>')+'<div class="fc-material-preview '+(tt()?'is-shop':'')+'">'+preview+'</div></div></div>';
 }
 return '<div class="v130-flow">'+prompt(st)+'<div id="v130-output">'+(ready(st)?resultHeader(st)+(st===3?photos(d):story(d)):'<div class="v130-await">确认提示词后，点下方「生成'+h(name(st))+'」。</div>')+'</div></div>'
}
function paint(){
 let root=$('#body');if(!case25()||!x()||!root.querySelector('[data-q130]'))return;
 V.draw(root,x(),tt(),data()).catch(err=>{console.error(err);toast('有图片未成功载入')})
}
function display(){
 if(inPromotion())return P140.display();
 const st=D().stage;if(!steps.includes(st)){D().stage=7;return display()}
 read();nav();$('.actions').hidden=false;
 $('#pageTools').innerHTML=(st===7?button('nav','查看分镜','plain',attr('i',5))+button('pm-open','推广这件商品','primary'):btn('preview','查看成品','','plain'))+action25('open',st===3?'切换商品':'切换演示商品','quiet');
 $('#notice').innerHTML=flash?'<div class="notice warn">'+h(flash)+'</div>':'';
 $('#body').innerHTML=st===0?facts25(case25()):(st===7&&x().review141?'<p class="c25-conflict"><strong>发布前核对</strong>　'+h(x().note)+'</p>':'')+body(st);paint()
}
function generate(st,force=false){
 const w=read();
 if(w.edited[st]&&!force){modal('保留手动修改吗？','<p>重新生成会替换本步骤已经编辑的内容，其他步骤不变。</p><div class="v130-ops">'+button('close','保留修改','quiet')+btn('redo','替换本步内容',st,'primary')+'</div>');return}
 const q=w.p[st-2];if(!q.trim()){toast(st===4&&!api.materials()?Rich.text('请填写制作要求','Enter production requirements'):'请先填写提示词');$('#v130-prompt')?.focus();return}
 w.res[fieldKeys[st]]=V.adapt(x(),tt(),st,q,w.res.copy);w.ran[st]=q;w.edited[st]=false;mark(st);save();render();
 $('#v130-output')?.scrollIntoView({block:'start'});toast(st===3?'已更新商品相册':st===4&&!api.materials()?Rich.text('图文已更新','Content updated'):'已生成'+name(st)+' · 离线示例')
}
async function primary(){
 const st=D().stage;
 if(st===2)return copyEditor.primary();
 if(st===5||st===6)return F31.primary(st);
 if(st===7)return download();
 if(st>=2&&st<=4&&(!ready(st)||changed(st)))return generate(st);
 mark(st);go(nextListingStage(st))
}
function markEdit(st){read().edited[st]=true;mark(st);soon()}
function light(k,i){
 modal(k==='g'?'商品图片 '+(i+1):k==='a'?'A+ 配图 '+(i+1):(tt()?'详情图文 ':'A+ 图文 ')+(i+1),'<div class="v130-view">'+slot(k,i)+'</div><div class="v130-ops">'+tool('save'+k,'下载这张图片',i,'quiet')+'</div>');
 V.draw($('#dialogBody'),x(),tt(),data())
}
async function download(){
 const el=$('#primary'),item=x(),t=tt(),d=data();el.disabled=true;el.textContent='正在打包…';
 try{V.save(await V.bundle(item,t,d),api.product().asin+'-'+V.channel(t)+'-Listing.zip')}finally{if(case25())sync()}
}
function reroot(){let prev=window.scrollY;save();keepView();window.scrollTo(0,prev)}
const shortcut=(step)=>{let w=read();return !ready(step)?'':changed(step)?'待更新':w.edited[step]?'已编辑':'已完成'};
document.addEventListener('click',async ev=>{
 if(!case25()||busy)return;
 const el=ev.target.closest('[data-w130],[data-vpic],[data-vfull],[data-open-a],canvas[data-q130="r"],#back');if(!el)return;
 const a=el.dataset.w130,z=el.dataset.z,i=Number(z),st=D().stage,w=read();
 if(el.disabled)return;
 ev.stopImmediatePropagation();ev.preventDefault();
 try{
 if(el.id==='back')return go(previousListingStage(st));
 if(el.hasAttribute('data-vpic')){preview=Number(el.dataset.vpic);const root=$('#body .v130-media');root.querySelectorAll('[data-vpic]').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===preview)));let box=root.querySelector('.v130-large');box.dataset.vfull=preview;
  let cv=box.querySelector('canvas');cv.dataset.ix=preview;cv.setAttribute('aria-label',data().gallery[preview].t||data().copy.title);await V.paint(cv,x(),tt(),'g',preview,data());return}
 if(el.hasAttribute('data-vfull'))return light('g',Number(el.dataset.vfull));
 if(el.tagName==='CANVAS'){if(!el.closest('#dialog'))light('r',Number(el.dataset.ix));return}
 if(el.hasAttribute('data-open-a'))return light('a',+el.dataset.openA);
 if(a==='copy-a')return V.save(new Blob([V.aCopy(data())],{type:'text/plain;charset=utf-8'}),api.product().asin+(tt()?'-Details-Copy.txt':'-Aplus-Copy.txt'));
 if(a==='preview')return go(7);
 if(['edit-visual','visual-settings','select-asset'].includes(a)){
  const view=workView(st);
  if(a==='edit-visual'){
   if(!ready(st)){
    w.res[fieldKeys[st]]=V.clone(data()[fieldKeys[st]]);
    w.ran[st]=V.defaultPrompt(x(),tt(),st);
    mark(st);save();
   }
   view.editing=!view.editing;
  }else if(a==='visual-settings')view.settings=!view.settings;
  else view.index=i;
  reroot();
  if(st===4){
   // The sticky footer can hide newly opened controls on shorter screens.
   const target=a==='edit-visual'&&view.editing?$('.lc-rich .lc-selector-bar'):
    a==='visual-settings'&&view.settings?$('.lc-settings'):null;
   // Wait for translated labels to wrap before measuring the panel.
   if(target)requestAnimationFrame(()=>{
    if(!target.isConnected)return;
    const edge=$('.actions')?.getBoundingClientRect().top??window.innerHeight;
    if(target.getBoundingClientRect().bottom>Math.min(edge,window.innerHeight))
     target.scrollIntoView({block:'center',behavior:'instant'});
   });
  }
  return
 }
 if(a==='reset'||a==='append'){
   const input=$('#v130-prompt');if(!input)return;
   const previous=w.p[st-2];
   const hasPreset=previous.split('\n').some(line=>line===z+'。'||line===listingCopy(z)+'.');
   const next=a==='reset'?V.defaultPrompt(x(),tt(),st):hasPreset?previous:previous.trim()+'\n'+z+'。';
   w.p[st-2]=next;input.value=promptCopy(st,next);sync();renderIndex();soon();input.focus();return;
 }
 if(a==='regen')return generate(st);
 if(a==='redo'){closeModal();return generate(i,true)}
 if(a==='bigg')return light('g',i);
 if(a==='saveg'||a==='saver'||a==='savea'){const k=a.at(-1),item=x(),flag=tt();return V.save(await V.file(item,flag,data(),k,i),api.product().asin+'-'+V.channel(flag)+'-'+(k==='g'?'Gallery':k==='a'?'Aplus-Photo':flag?'Details':'Aplus')+'-'+(i+1)+'.jpg')}
 let g=w.res.gallery;if(!g)return;
 if(a==='default-photo'){g[i]=V.matchRow(x(),g[i].p)}
 else if(a==='front'&&case25().listing?.gallery){[g[0],g[i]]=[g[i],g[0]]}
 else if(a==='front'){[g[0],g[i]]=[g[i],g[0]];if(!g[i].t){g[i].t=x().facts[0];g[i].b=x().facts.slice(1).join(' · ')}g[i].plain=true;if(!tt()){g[0].plain=true;g[i]=V.matchRow(x(),g[i].p);if(!g[i].p){g[i].t=x().facts[0];g[i].plain=true;g[i].fit=true;delete g[i].style;delete g[i].pair}}}
 else if(a==='prev'||a==='next')move(g,i,i+(a==='next'?1:-1));
 else if(a==='drop')g.splice(i,1);
 else if(a==='add'){let base=V.base(x(),tt()).gallery.slice(1);g.push(base.find(r=>!g.some(y=>y.p===r.p&&y.style===r.style))||base[0])}
 else return;
 const view=workView(3);
 if(a==='front')view.index=0;
 if(a==='prev')view.index=i-1;
 if(a==='next')view.index=i+1;
 if(a==='add')view.index=g.length-1;
 if(a==='drop')view.index=Math.min(i,g.length-1);
 markEdit(3);reroot()
 }catch(err){console.error(err);toast('请检查本步骤的商品资料')}
},true);
document.addEventListener('input',ev=>{
 const el=ev.target,action=el.dataset.write130;if(!action||!case25())return;
 const w=read(),st=D().stage,k=el.dataset.property,i=+el.dataset.z;
 if(action==='request'){w.p[st-2]=el.value;sync();renderIndex();soon();return}
 if(action==='rich'||action==='gallery'){
  (action==='rich'?w.res.rich.rows:w.res.gallery)[i][k]=el.value;
  if(action==='gallery')refreshMarks();
  if(action==='rich'&&!tt()){V.updateA($('#body'),data(),i);markEdit(st);renderIndex();return}
  const ix=action==='rich'?tt()?i:!i?0:i===4?2:1:i;const canvases=document.querySelectorAll('#body canvas[data-q130="'+(action==='rich'?'r':'g')+'"][data-ix="'+ix+'"]');
  for(const c of canvases)V.paint(c,x(),tt(),c.dataset.q130,ix,data())
 }
 markEdit(st);renderIndex()
});
document.addEventListener('change',ev=>{
 const el=ev.target;if(!case25())return;
 const w=read(),k=el.dataset.switch130;
 if(el.dataset.place131!==undefined){let i=+el.dataset.place131;w.res.gallery[i].place=el.value;refreshMarks();markEdit(3);paint();return}
 if(k){let i=+el.dataset.z,r=(k==='rich'?w.res.rich.rows:w.res.gallery)[i],p=/^\d+$/.test(el.value)?Number(el.value):el.value;
  if(k==='gallery'&&case25().listing?.gallery){
   if(r.p===p)return;
   w.res.gallery[i]=V.matchRow(x(),p);markEdit(3);reroot();return
  }
  if(!tt()&&k==='gallery'&&i>0){w.res.gallery[i]=V.matchRow(x(),p);
   const details=el.closest('details');
   if(details)details.innerHTML='<summary>调整图片与标注</summary>'+choose(p,'gallery',i)+markControls(w.res.gallery[i],i);
   else{markEdit(3);reroot();return}
   refreshMarks()
  }else r.p=p;markEdit(D().stage);paint()}
 if(el.dataset.vtext!==undefined){let i=+el.dataset.vtext;w.res.gallery[i].plain=!el.checked;const ctrl=el.closest('details,.lc-inspector')?.querySelector('.v131-controls');if(ctrl)ctrl.hidden=!el.checked;refreshMarks();markEdit(3);paint()}
});
return {display,primary,read,shortcut,sync,data,generate}
})();

// The original backpack uses object bullets and field locks. Adapt those at
// the edge so both draft formats can keep their original storage keys.
function legacyCopy(c){
 return c&&{title:c.title,highlight:c.highlight,bullets:c.bullets.map(b=>b.text),desc:c.description,keywords:c.search};
}
function copyState(){
 const d=D(),item=V130.byID[S.catalog25],w=item&&W130.read(),platform=S.channel;
 const defaults=item?Copy.defaults(item,platform):{prompt:startingPrompts().copy};
 const request=item?w.p[0]:d.prompts.copy,used=(item?w.ran[2]:d.ranPrompts?.copy)??defaults.prompt;
 const t=window.FCListingCopyView.text;
 const selected=pickedRefs().filter(r=>item||r.manual||d.copyRefIds?.includes(r.id));
 const references=selected.length?'<details class="v130-proof"><summary>'+t('参考竞品','Selected competitors')+' · '+selected.length+'</summary>'+
  selected.map(r=>'<p><span data-user-content>'+h(r.title||r.short)+'</span> '+link(r.url,t('查看商品 ↗','View product ↗'))+'</p>').join('')+'</details>':'';
 const hero=item?'<canvas data-q130="g" data-ix="0" role="img" aria-label="'+t('商品主图','Main product image')+'"></canvas>':pic(d.gallery[0]||S.photos[0],'',S.f.name);
 const locks=item?null:{title:d.locks.title,highlight:d.locks.highlight,desc:d.locks.description,keywords:d.locks.search,bullets:(d.copy?.bullets||[]).map(b=>b.locked)};
 return {draft:d,item,platform,category:item?.cat||S.type,overrides:item?.copyRules,defaults,request,used,pending:used!==request,
  promptEnglish:item?.copyDefaults?.[platform]?.promptEnglish,brand:item?.brand||S.f.brand,hero,references,locks,
  saved:item?!!w.res.copy:!!d.copy,copy:item?w.res.copy||defaults.copy:legacyCopy(d.copy)};
}
async function prepareCopy(m,shortcut){
 if(m.item)return {copy:V130.adapt(m.item,isTikTok(),2,m.request,m.copy)};
 // The original object-bullet editor must not reinterpret a title shortcut
 // as a request to rewrite every unlocked selling point.
 if(shortcut&&mode!=='live'&&Copy.present(m.copy)){
  const prev=m.draft.copy;
  const revised=Copy.revise(m.copy,m.platform,m.request.replace(m.defaults.prompt,''),{
   specs:[fval('size'),fval('color')].filter(Boolean).join(' · '),intro:m.copy.bullets.find(b=>b.trim())
  });
  const next={...prev,title:revised.title,description:revised.desc,
   glossTitle:revised.title===prev.title?prev.glossTitle:'',
   bullets:revised.bullets.map((text,i)=>({...prev.bullets[i],text,gloss:text===prev.bullets[i]?.text?prev.bullets[i].gloss:''}))};
  const source=mergeCopy(next,prev,m.draft.locks);
  return {source,copy:legacyCopy(source)};
 }
 let proposal;
 await guarded(async()=>{
  const next=mode==='live'?normalizeCopy(await live('copy',m.request,context())):isTikTok()?ttCopy(m.request):makeCopy(m.request);
  const source=mergeCopy(next,m.draft.copy,m.draft.locks);
  proposal={source,copy:legacyCopy(source)};
 });
 return proposal;
}
function commitCopy(m,c,proposal,locks){
 const d=m.draft,restore=proposal?.restore;
 const before={done:[...d.done],stale:[...d.stale],copyAt:d.copyAt};
 d.copyAt=Math.max(Date.now(),(d.copyAt||0)+1);
 if(m.item){
  const w=W130.read();
  before.w130={...w,res:{...w.res},ran:{...w.ran},p:[...w.p],edited:{...w.edited}};
  if(restore)w.p[0]=m.defaults.prompt;
  w.res.copy=c;w.ran[2]=proposal?w.p[0]:m.used;w.edited[2]=!restore;
 }else{
  Object.assign(before,{copy:d.copy,locks:d.locks,prompts:{...d.prompts},ranPrompts:{...d.ranPrompts}});
  if(restore){
   d.prompts.copy=m.defaults.prompt;
   d.copy=mergeCopy(isTikTok()?ttCopy(d.prompts.copy):makeCopy(d.prompts.copy),d.copy,d.locks);
  }else{
   const source=proposal?.source||d.copy||{};
   d.locks={...d.locks,title:locks.title,highlight:locks.highlight,description:locks.desc,search:locks.keywords};
   d.copy={...source,title:c.title,highlight:c.highlight||'',description:c.desc,search:c.keywords,
    glossTitle:c.title===source.title?source.glossTitle:'',
    bullets:c.bullets.map((text,i)=>{
     const prev=source.bullets?.[i]||{key:'user'+i};
     return {...prev,text,locked:!!locks.bullets[i],gloss:prev.text===text?prev.gloss:''};
    })};
  }
  d.ranPrompts.copy=proposal?d.prompts.copy:m.used;
 }
 mark(2);
 if(save())return true;
 Object.assign(d,before);
 return false;
}
const copyEditor=window.FCListingCopyView.create({
 document,read:copyState,prepare:prepareCopy,commit:commitCopy,busy:()=>busy,toast,render:keepView,
 changeRequest(value){
  if(case25())W130.read().p[0]=value;else D().prompts.copy=value;
  soon();renderIndex();
 },
 download(value){V130.save(new Blob([value],{type:'text/plain;charset=utf-8'}),api.product().asin+'-'+S.channel+'.txt')},
 next(){mark(2);go(3)}
});


/* Listing Studio · campaign editor. The preview and export share the plan model. */
const P140=(()=>{
// The working copy never participates in auto-save, handoff, previews or export.
let working=null;
const editForDraft=()=>working?.draft===D()&&working.slot===promotionSlot()?working:null;
const currentPrice=()=>editForDraft()?.price??offer().price;
const item=()=>V130.byID[S.catalog25]||api.product(),plan=()=>window.FCPromotionCatalog[item().n],tt=()=>isTikTok(),price=()=>num(currentPrice()),usd=promoMoney,when=promoDate;
const num=v=>window.FCPlan.number(v),rd=n=>Math.round((n+Number.EPSILON)*100)/100;
const list=pmTokens,full=()=>case25()?W130.data().copy.title||item().name:S.f.name||item().name;
const product=()=>item().name;
const custom=()=>window.FCPlan.profile(api.product());
const source=()=>({draft:D(),price:price(),sku:S.f.sku,brand:S.f.brand});
const context=()=>{
 const sourceData=source();
 if(case25()){
  const data=W130.data();
  sourceData.listing={title:data.copy.title,qty:data.gallery.length};
 }
 const plan=window.FCPlan.context(api.product(),tt(),sourceData,state());
 // Older plans can still contain multiple creators. Preserve their full export.
 return {...plan,singleCreator:plan.selected.length<=1};
};
const ideas=()=>custom()?.creators().ideas()||window.FCEditorial?.ideas(api.product().n)||plan().ideas;
const campaignProduct=()=>context().name;
const asUser=value=>'<span data-user-content>'+h(value)+'</span>';
function campaignValue(key,value) {
 if(['audience','goal','position','objective','rights','adName'].includes(key))return context()[key];
 const entry=key.match(/^calendar\.entries\.(\d+)\.(topic|shot|format|kpi)$/);
 return entry?context().entries[+entry[1]]?.[entry[2]]??value:value;
}

const btn=(type,label,cl='quiet',n='')=>'<button type="button" class="'+cl+'" data-p140="'+type+'" data-n="'+h(n)+'">'+h(label)+'</button>';
const box=(label,inner,op=false)=>'<details class="p14-fold" '+(op?'open':'')+'><summary>'+h(label)+'</summary><div>'+inner+'</div></details>';
const note=s=>'<p class="p14-note">'+h(s)+'</p>',warn=s=>'<p class="p14-warn" role="status">'+h(s)+'</p>';
const grid=(arr,n=2)=>'<div class="p14-grid c'+n+'">'+arr.join('')+'</div>';
const block=(head,body,extra='')=>'<section class="p14-block"><header><h2>'+h(head)+'</h2>'+extra+'</header>'+body+'</section>';
const stat=(a)=>'<dl class="p14-stats">'+a.map(([key,v])=>'<div><dt>'+h(key)+'</dt><dd>'+h(v)+'</dd></div>').join('')+'</dl>';
const statusNames=['待沟通','已沟通','已确认合作','已寄样','已交付'],permissions=['未授权','已核验广告授权','已到期或撤销'];
const docs=(key,lbl)=>promoLinkDoc(key,lbl+' ↗');
const asins=()=>{if(!case25())return [];const seen=new Set([item().asin,api.product().asin]),output=[];for(let r of [...pickedRefs(),...item().ref.amazon]){let id=pmAsin(r.url)||(/^[A-Z0-9]{10}$/.test(r.id)?r.id:'');if(id&&!seen.has(id)){seen.add(id);output.push({id,name:referenceTitle(r)||r.indexTitle||id,url:'https://www.amazon.com/dp/'+id})}}return output};
const name=i=>window.FCPlanBook.person(context(),i);
const isCC=()=>!tt()&&state().route==='cc';
const hydrated=new WeakMap();
function state(){
 if(editForDraft())return working.plan;
 const d=D(),slot=promotionSlot();
 if(hydrated.has(d[slot])&&hydrated.get(d[slot])===S.f.sku)return d[slot];
 d[slot]=window.FCPlan.prepare(api.product(),tt(),{...source(),targets:[asins()[0]?.id].filter(Boolean)});
 hydrated.set(d[slot],S.f.sku);return d[slot];
}
function get(path){if(path==='price')return currentPrice();return path.split('.').reduce((a,k)=>a[k],state())}
function put(path,v){if(path.startsWith('strategy.')){state().strategy??={};state().strategy[path.split('.')[1]]??={}}if(path==='price'){working.price=v;return}let a=path.split('.'),k=a.pop(),obj=a.reduce((o,part)=>o[part],state());obj[k]=v}
function ctrl(key,title,o={}){
 const attrs='data-f140="'+h(key)+'" '+(o.attrs||''),val=campaignValue(key,(o.val??get(key))??''),type=o.type||'text',ch=o.options;
 const el=ch?'<select '+attrs+'>'+ch.map((r,i)=>{const [v,t]=Array.isArray(r)?r:[String(i),r];return option(String(v),t,String(val))}).join('')+'</select>':o.rows?area(attrs,val,o.rows):input(attrs,val,o.ph||'',type);
 return field(title,el,!!o.wide);
}
const money=(k,t,opts={})=>ctrl(k,t,{type:'number',attrs:'min="0" step="0.01"',...opts});
const pct=(k,t)=>money(k,t,{attrs:'min="0" max="100" step="0.01"'});
const date=(k,t)=>ctrl(k,t,{type:'date'});
const tick=(k,txt,checked,ex='')=>'<label class="p14-check"><input type="checkbox" data-c140="'+h(k)+'" '+(checked?'checked ':'')+ex+'><span>'+h(txt)+'</span></label>';
const identity=()=>tt()?'TikTok Shop':'Amazon';
const method=()=>tt()?'Product GMV Max':'Sponsored Products';
const isActive=id=>tt()?!!id.trim()&&/^\d+$/.test(id.trim()):/^[A-Z0-9]{10}$/i.test(id.trim());
const pinned=()=>tt()?'Shop 商品 ID':'自有 ASIN';
const titleLine=()=>'<div class="p14-product"><canvas data-hero140 aria-label="当前商品主图"></canvas><div><strong>'+h(campaignProduct())+'</strong><span>'+h([S.f.brand,context().sku,usd(price())].filter(Boolean).join('　·　'))+'</span></div>'+button('nav','查看商品页','plain',attr('i','7'))+'</div>';
function calc(){return window.FCPlan.economy(state(),price())}
const fmt=(v,d=2,s='')=>Number.isFinite(v)?v.toFixed(d)+s:'—';
const boundary=()=>{let m=calc();return m.avail===undefined?'请补齐有效售价、成本、目标利润和佣金比例。':m.avail<=0?'目前没有可用广告空间。请复核售价、成本和保留利润。':''};
function figures(){
 const p=state(),m=calc(),a=[['每单预计佣金',usd(m.comm)],['每单可用广告费',m.avail>0?usd(m.avail):m.avail===undefined?'—':usd(0)],[tt()?'测算最低收入花费比':'测算 ACoS 上限',tt()?fmt(m.ratio,2,'×'):fmt(m.acos,1,'%')]];
 return stat(a)+(boundary()?warn(boundary()):'')+note('售价减去每单成本、希望保留的利润和平均佣金，就是每单可用广告费。固定合作费和寄样另计。'+(tt()?'这里按每单经济性估算，平台 ROI 含自然成交。':'ACoS 是广告费占归因销售额的比例。'));
}
function home(){
 const p=state();
 return '<div class="p14-lead"><canvas data-hero140 aria-label="当前商品主图"></canvas><div><div class="p14-meta">'+h([S.f.brand,context().sku].filter(Boolean).join('　/　'))+'</div><h2>'+h(campaignProduct())+'</h2><p data-user-content>'+h(full())+'</p>'+button('nav','查看商品页','plain',attr('i','7'))+'</div></div>'+
 block('推广策略',window.FCPlan.strategy(context()).map(({id,fields})=>{
  const key='strategy.'+(id==='home-0'?'audience':id.slice(9))+'.';
  return ctrl(key+'title','章节标题',{val:fields.title})+ctrl(key+'body','正文',{rows:3,val:fields.body});
 }).join(''))+
 block('这次推广给谁看',grid([ctrl('audience','目标买家',{rows:2}),ctrl('goal','商家要求',{rows:2})])+note('商家要求会保存在方案里，供达人和自营账号拍摄时核对。'))+
 block('每卖一件，能花多少广告费',grid([money('price','售价（与上架同步，USD）'),money('cost','货品、履约及平台费 / 单（USD）'),money('profit','希望保留的利润 / 单（USD）'),pct('rate','佣金率（%）'),pct('share','预计计佣订单占比（%）'),money('daily','广告日预算（USD）')],3)+'<div id="p14-finance" aria-live="polite">'+figures()+'</div>')+
 box('店铺与商品链接',grid([ctrl('productId',pinned(),{ph:tt()?'填写已上架的店铺商品编号':'填写自己的 10 位 ASIN'}),ctrl('landing','商品页链接',{ph:'https://…'})])+note('投放前确认店铺、商品可售状态、库存和账号资格。'))+
 box('本周准备做什么',pmSummary([['合作内容',context().entries[0].topic],['广告形式',method()],['账号定位',campaignValue('position',p.position)],['复盘重点',tt()?'核对自然成交与广告费，查看扣除佣金和退款后的利润。':'按搜索词看订单与实际花费，复核高花费无订单的词。']]))
}
function chosen(){return state().people.map((p,i)=>p.chosen?i:null).filter(i=>i!==null)}
const tiktokURL=s=>window.FCPlan.tikTokURL(s);
const endDate=()=>window.FCPlan.endDate(state());
function mediaOK(r){return window.FCPlan.eligibleMedia(r,endDate())}
function terms(){
 const p=state(),n=chosen().length,rate=num(p.rate),fee=num(p.fee),units=num(p.sample),count=units===null?null:n*units;
 if(isCC())return stat([['佣金预算上限',usd(num(p.cap))],['奖励佣金率',fmt(rate,1,'%')],['计划周期',p.period+' 天']])+((num(p.cap)||0)<5000||rate===null||rate<10||rate>100||+p.period<30||+p.period>365||!Number.isInteger(+p.period)?warn('请核对美国站活动条件。佣金预算至少 $5,000，佣金率至少 10%，周期 30 至 365 天。'):'')+note('仅合资格的美国站广告账号和品牌可用。预算是奖励佣金上限，按符合条件的成交计佣。活动面向符合条件的创作者开放。');
 const fixed=tt()?0:fee===null?null:rd(n*fee),unit=price()&&rate!==null&&rate<=100?rd(price()*rate/100):null;
 return stat([['合作人选',n+' 位'],['计划寄样',count===null?'—':count+' 件'],[tt()?'每笔计佣订单估算':'约稿费合计',usd(tt()?unit:fixed)]])+note(tt()?'按商品售价和约定佣金率试算，实际结算基数以平台为准。寄样、运费需要另外计入。':'每人约一份原创内容。固定费用按已选人数计算，寄样与广告使用权另谈。');
}
function autoText(i,which){return window.FCPlanBook.auto(context(),i,which)}
function outreach(i,k){return state().people[i][k]??autoText(i,k)}
function ccText(){return window.FCPlanBook.activity(context())}
function signature(i){return window.FCPlan.signature(state(),S.f.brand,plan(),i,tt())}
function staleInvite(p){return window.FCPlan.messageKeys.some(k=>p[k]!=null)&&p.sign!==signature(state().people.indexOf(p))}
function followUpEditor(i){
 const c=context(),items=window.FCPlanBook.followUps(c,i),{t}=c;
 if(!items.length)return '';
 const rows=items.map(({key,label,hint,text},n)=>
  '<details class="fp-follow-edit" data-message="'+key+'" '+(n===0?'open':'')+'>'+
  '<summary data-step="0'+(n+1)+'">'+h(label)+'</summary>'+note(hint)+
  ctrl('people.'+i+'.'+key,label,{rows:5,val:text})+
  '<div class="fp-follow-reset" '+(c.people[i][key]==null?'hidden':'')+'>'+
  btn('resetFollowUp',t('恢复这封底稿','Restore this draft'),'plain',i)+'</div></details>'
 ).join('');
 return '<section class="fp-follow-editor" data-no-i18n><h4>'+h(t('英文跟进消息','Follow-up messages'))+'</h4>'+rows+'</section>';
}
function perPerson(i){
 const p=state(),a=p.people[i],r=ideas()[i],key='people.'+i+'.',tag=tt()?'带商品链接的短视频':'站外原创内容';
 return '<article class="p14-person"><header><h3 data-user-content>'+h(name(i))+'</h3><span class="p14-meta">'+tag+'　·　'+h(statusNames[+a.stage])+'</span></header>'+note(listingEnglish()?r.brief:tt()?r.shoot:r.amazonShot)+
 grid([ctrl(key+'handle','称呼或账号',{ph:'@',attrs:a.creator?'readonly':''}),ctrl(key+'stage','跟进状态',{options:statusNames})])+
 '<div class="p14-stale">'+(staleInvite(a)?warn('合作条件已改，请核对手动修改的内容。'):'')+'</div>'+
 ctrl(key+'invite','英文邀约',{rows:7,val:outreach(i,'invite')})+
 box('拍摄任务与使用范围',ctrl(key+'brief','英文拍摄任务书',{rows:8,val:outreach(i,'brief')})+'<p class="p14-note" data-user-content>'+h(campaignValue('rights',p.rights))+'</p>')+
 followUpEditor(i)+
 box('交付链接与广告授权',grid([ctrl(key+'url',tt()?'TikTok 原帖链接':'发布链接',{ph:'https://…'}),ctrl(key+'license','广告使用权',{options:permissions}),date(key+'expiry','授权截止日'),ctrl(key+'memo','凭据或跟进备注',{ph:'如合同编号或约定范围'})])+note(tt()?'仅已交付、已核验广告权限且覆盖测试期的有效视频链接，可加入广告备选。需在平台复核授权。':'单独记录是否已取得广告使用权。Sponsored Products 方案使用商品详情页。'),+a.stage===4)+
 '<div class="p14-row">'+btn('copyInvite','复制邀约','quiet',i)+((a.invite!=null||a.brief!=null)?btn('resetInvite','恢复按条件生成的底稿','plain',i):'')+'</div></article>'
}
function creators(){
 const p=state(),cc=isCC();
 let input=tt()?[pct('rate','成交佣金（%）')]:[money('fee','每位约稿费（USD）')];
 let cond=cc?grid([money('cap','佣金预算上限（USD）'),pct('rate','奖励佣金（%）'),money('period','活动天数',{attrs:'min="30" max="365" step="1"'}),date('ccStart','活动开始日')]):grid([...input,money('sample','每人寄样数',{attrs:'min="0" step="1"'}),date('due','期望交稿日')],3);
 return titleLine()+block('合作方式',tt()?'<b>TikTok Shop Affiliate · 定向合作</b>'+note('在联盟中心按受众、同类带货内容和成交记录筛人。确认样品和交稿方式后，再向选中的达人发出邀请。'):ctrl('route','选择合作方式',{options:[['fee','站外定向约稿 · 按条付费'],['cc','Creator Connections · 按成交奖励']]}),docs(tt()?'collab':'affiliate',tt()?'联盟合作说明':'美国站品牌合作说明'))+
 block(cc?'活动条件':'合作条件',cond+'<div id="p14-terms" aria-live="polite">'+terms()+'</div>'+box('商家要求和授权范围',ctrl('goal','拍摄重点',{rows:2})+ctrl('rights','使用范围',{rows:2})+ctrl('creatorNotes','补充说明',{rows:2})),tt()?docs('rights','查看广告授权'):'')+
 (cc?block('英文活动说明',note('在广告后台创建 Affiliate+ 活动，再选品牌和已上架的 ASIN。这里准备面向符合条件创作者的公开说明。')+ctrl('ccDraft','给创作者的消息',{rows:8,val:p.ccDraft??ccText()})+(p.ccDraft!==null?btn('resetCC','按当前条件恢复底稿','plain'):'')+'<div id="p14-ccwarn">'+(p.ccDraft!==null&&p.ccSign!==signature()?warn('合作条件有变动，请复核活动说明。'):'')+'</div>'):
 (chosen().length?block('邀约与跟进',chosen().map(perPerson).join('')):''))
}
function goalList(){
 const p=state();
 if(tt())return '商品卡'+p.media.map(i=>'、待拍「'+(p.calendar.entries[i]?.topic||'')+'」').join('')+(tiktokURL(p.post)?'、自有视频链接':'')+p.people.map((r,i)=>r.chosen&&r.use&&mediaOK(r)?'、'+name(i)+' 已核验原帖':'').join('');
 if(p.mode==='auto')return '自动匹配商品信息与搜索流量';
 if(p.mode==='keyword')return p.match+'　'+list(p.terms).join(' / ');
 return [...new Set([...p.targets,...list(p.custom.toUpperCase()).filter(x=>/^[A-Z0-9]{10}$/.test(x))])].join(' / ')
}
function adFigures(){
 const p=state(),m=calc(),{days,bid,roi,budget:test}=context();
 const extra=tt()?[['目标 ROI',fmt(roi,2,'×')],['达到目标所需成交额',usd(roi&&test?rd(roi*test):null)]]:[['预估可承受 CPC',usd(m.cpc)],['起始竞价',usd(bid)]];
 let alerts=[];if(boundary())alerts.push(boundary());
 if(!test||days>365||!p.start)alerts.push('请填开始日、正数日预算和 1 至 365 天的整数观察期。');
 if(tt()){
  if(!roi)alerts.push('请填写正数目标 ROI。');
  else if(m.ratio&&roi<m.ratio)alerts.push('当前目标低于按每单成本推算的参考值，复核成本或目标。');
  if(p.post&&!tiktokURL(p.post))alerts.push('自有原帖请填完整的 TikTok 视频网页链接。');
 }else{
  if(!bid||num(p.cvr)===null||num(p.cvr)>100||+p.cvr===0)alerts.push('请检查竞价和预估转化率。');
  else if(m.cpc!==null&&bid>m.cpc)alerts.push('竞价高于按当前转化率估算的单次点击可用金额。');
  if(p.mode==='keyword'&&!list(p.terms).length)alerts.push('请先填写至少一个关键词。');
  if(p.mode==='product'&&!goalList())alerts.push('请勾选目标商品或填入同类 ASIN。');
  if(p.mode==='product'&&list(p.custom).some(x=>!/^[A-Z0-9]{10}$/i.test(x)))alerts.push('格式不符的 ASIN 已排除。');
 }
 if(p.productId&&!isActive(p.productId))alerts.push(listingEnglish()?'Check the product ID.':'请检查'+pinned()+'格式。');
 const period=endDate()?(listingEnglish()?p.start+' to '+endDate()+'. ':p.start+' 至 '+endDate()+'。'):'';
 const budgetHint=listingCopy('日预算乘观察天数仅用于规划，不代表平台实际扣款上限。');
 const estimateHint=listingCopy(tt()?'上方成交额按预算用满计算，含自然成交。':'可承受 CPC 按每单可用广告费乘预估点击转化率估算，向下取整到美分。');
 return stat([['观察期预算估算',usd(test)],...extra])+note(period+budgetHint+(listingEnglish()?' ':'')+estimateHint)+(alerts.length?warn(alerts.map(listingCopy).join(' ')):'')
}
function targeting(){
 const p=state();
 const choices=ctrl('mode','定向方式',{options:[['keyword','手动 · 关键词'],['product','手动 · 同类商品'],['auto','自动定向']]});
 const a=p.mode==='auto'?note('让 Amazon 根据商品信息匹配相关搜索与商品。观察搜索词报告，把持续带来订单的查询单独整理为手动词。'):p.mode==='keyword'?grid([ctrl('terms','关键词，每行一个',{rows:4}),ctrl('match','匹配方式',{options:['精准匹配','词组匹配','广泛匹配'].map(x=>[x,x])})]):'<div class="p14-refs">'+asins().map(r=>'<div>'+tick('targets',r.name,p.targets.includes(r.id),' value="'+h(r.id)+'"')+link(r.url,r.id+' ↗')+'</div>').join('')+'</div>'+ctrl('custom','补充同类 ASIN，每行一个',{rows:2})+note('先列出上架时选过的商品，再补上本款图文使用的对照款。这里只选定向对象，不会把竞品设置成自己的商品。');
 return choices+a+(p.mode==='product'?'':ctrl('neg','建议排除的搜索词，每行一个',{rows:2})+note('先核对真实搜索报告，再决定是否添加否定关键词。'));
}
function assets(){
 const p=state(),rows=context().entries;
 const opts=rows.map((r,i)=>'<div>'+tick('media',r.topic,p.media.includes(i),' value="'+i+'"')+'<small>'+h(r.hook)+'</small></div>').join('');
 const acts=chosen().map(i=>{const r=p.people[i],ok=mediaOK(r);return tick('people.'+i+'.use',name(i)+'　·　'+(ok?'已记录授权，加入备选':'待交付或授权未覆盖观察期'),r.use&&ok,ok?'':' disabled')}).join('');
 return note('商品卡随商品准备。下面勾选的是自营待拍题目，发布并关联商品后才有原帖。平台从合资格的素材中优化展示。')+
 '<div class="p14-media">'+opts+'</div>'+ctrl('post','自有、已获投放许可的 TikTok 原帖（可选）',{ph:'https://www.tiktok.com/@…/video/…'})+
 '<div class="p14-authorized"><b>达人视频</b>'+(acts||note('尚未选择合作达人。'))+'</div>'+note('仅将已核验、有效期覆盖观察期的帖子计入方案。仍需在广告后台检查实际权限。');
}
function ads(){
 const p=state();
 return titleLine()+block(method(),grid([ctrl('adName','活动名'),ctrl('productId',pinned(),{ph:'待上架后补充'})])+
 grid([date('start','观察开始日'),money('days','观察天数',{attrs:'min="1" max="365" step="1"'}),money('daily','日预算（USD）')],3)+
 (tt()?grid([money('roi','目标 ROI（倍）'),pct('share','预计计佣订单占比（%）')]):grid([money('bid','起始竞价（USD）'),pct('cvr','预估点击转化率（%）')]))+
 '<div id="p14-adfig" aria-live="polite">'+adFigures()+'</div>',docs(tt()?'gmv':'amazonAds','官方设置说明'))+
 block(tt()?'商品与素材':'选择定向对象',tt()?assets():targeting(),tt()?docs('rights','授权方式'):'')+
 block('投放前核对',ctrl('objective','本轮想验证什么',{rows:2})+
 note(tt()?'在 Ads Manager 核对店铺授权和已有活动，选择本商品、目标 ROI、日预算和排期。复盘时核对自然成交、退款与佣金。':'核对广告资格、商品在售状态和库存。在广告后台选 Sponsored Products，核对价格、定向和预算后再提交。')+ctrl('adsNotes','给投手的备注',{rows:2})+'<p class="p14-note">商家要求　'+asUser(campaignValue('goal',p.goal))+'</p>'+'<div class="p14-row">'+btn('adsReport','查看复盘','quiet')+'</div>')
}
function scheduleCount(){
 const entries=state().calendar.entries,published=entries.filter(r=>r.published).length;
 return listingEnglish()?entries.length+' planned · '+published+' published':entries.length+' 条计划　·　已发布 '+published+' 条';
}
function calendar(){
 const p=state(),entries=context().entries;
 const actions=entries.map((r,i)=>{
  const key='calendar.entries.'+i+'.';
  return '<article class="p14-post"><div class="p14-stamp"><small>'+h(r.date||'日期待定')+'</small><b data-user-content>'+h(campaignValue(key+'format',r.format))+'</b></div><div><div class="p14-posthead"><h3 data-user-content>'+h(r.topic)+'</h3>'+tick(key+'published','已发布',r.published)+'</div><p lang="en" class="p14-line" data-user-content>'+h(r.hook)+'</p><p data-user-content>'+h(r.shot)+'</p><p class="p14-end" lang="en" data-user-content>'+h(r.end)+'</p>'+
   box('编辑日期、文案与拍法',grid([date(key+'date','计划日期'),ctrl(key+'format','内容形式'),ctrl(key+'topic','选题'),ctrl(key+'hook',tt()?'英文开场':'英文标题')])+ctrl(key+'shot','怎么拍',{rows:2})+ctrl(key+'body',custom()?'英文口播':'英文制作要求',{rows:3})+(custom()?ctrl(key+'caption','英文发布文案',{rows:3})+grid([ctrl(key+'tags','话题标签'),ctrl(key+'kpi','观察指标')]):'')+ctrl(key+'end','结尾引导')+ctrl(key+'link',tt()?'发布后的帖子链接':'对应内容的跟踪链接',{ph:'https://…'}))+'</div></article>'
 }).join('');
 return titleLine()+block('账号定位',grid([ctrl('position','持续讲什么',{rows:2}),ctrl('audience','主要给谁看',{rows:2})])+note(tt()?'首周用同一商品回答三个具体问题。发布前绑定可用账号，添加对应 Shop 商品链接，并检查审核结果。':'在品牌自己的站外账号发布。若账号符合条件，可为每篇内容单独建 Amazon Attribution 跟踪链接，区分各自带来的商品点击和购买。'),docs(tt()?'posts':'attribution',tt()?'商品链接说明':'Amazon Attribution'))+
 block(custom()?'30 天排期':'首周排期','<p class="p14-note">商家要求　'+asUser(campaignValue('goal',p.goal))+'</p>'+actions+'<div class="p14-schedule">'+date('calendar.start','调整首日')+btn('reschedule','按首日重新排期','quiet')+'</div>'+note('按原计划的间隔更新未发布内容，保留已发布的日期和全部文案。'),'<span class="p14-meta">'+scheduleCount()+'</span>')+
 block('下轮备选',p.calendar.next.map((r,i)=>'<div class="p14-queue"><div><b>'+h(r.topic)+'</b>'+note(r.date+'　·　'+r.shot)+'</div>'+btn('unqueue','移除','plain',i)+'</div>').join('')+(p.calendar.next.length?'':note('从「数据复盘」里的内容报表选一条加入下轮，再补充要改的地方。'))+ctrl('calendarNotes','下一轮要验证的事',{rows:2})+'<div class="p14-row">'+btn('contentReport','查看内容复盘','quiet')+'</div>')
}
function columns(k){
 const content=k==='content',cr=k==='creators';
 return [['label',content?'内容标题':cr?'达人名称':tt()?'商品名称':state().mode==='product'?'广告目标':'搜索词',true],['views',content||cr?'观看量':'展示量',content],['clicks',content||cr?'商品点击':'点击量',content||(!cr&&!tt())],['spend',cr?'合作成本':'花费',!content],['orders','订单',true],['sales',tt()?'成交额':'归因销售额',!content]];
}
const reportLabel=k=>k==='ads'?(tt()?'GMV Max 活动':state().mode==='product'?'SP 商品定向':'SP 搜索词'):k==='creators'?'达人合作':tt()?'自营内容':'站外内容';
function sum(rows){return Object.fromEntries(['views','clicks','spend','orders','sales'].map(k=>{let a=rows.map(x=>x[k]).filter(Number.isFinite);return [k,a.length?rd(a.reduce((t,u)=>t+u,0)):null]}))}
function dataSet(k){
 const a=state().reports.sets[k];
 return a&&!a.demo&&Array.isArray(a.rows)?a:{rows:[],source:'尚未导入报表'};
}
function totalsFor(k,rows){
 const t=sum(rows),ratio=(a,b,pc=false)=>Number.isFinite(a)&&b>0?(pc?fmt(a/b*100,1,'%'):fmt(a/b,2,'×')):'—';
 if(k==='content')return [['观看量',t.views??'—'],['商品点击率',ratio(t.clicks,t.views,true)],['订单',t.orders??'—']];
 if(k==='creators')return [['合作成本',usd(t.spend)],['关联订单',t.orders??'—'],['关联销售额',usd(t.sales)]];
 return [['广告花费',usd(t.spend)],[tt()?'活动期成交额':'归因销售额',usd(t.sales)],[tt()?'报表 ROI':'ACoS',tt()?ratio(t.sales,t.spend):ratio(t.spend,t.sales,true)]]
}
function decision(k,row){return window.FCPlanBook.decision(context(),k,row)}
const reminder=k=>k==='content'?'按内容核对商品点击和订单。各报表的订单可能重叠，不可相加。':k==='creators'?'合作成本含约稿费、样品与佣金，导入时请使用同一口径。此表单独核算，避免与广告归因重复计单。':tt()?'GMV Max 包含活动期所选商品的自然成交。报表 ROI 无法单独说明广告带来了多少新增利润。':'ACoS 等于广告花费除以归因销售额。先对照可用广告费，再决定是否调整出价。';
function ledger(a){
 const spend=sum(a.rows).spend,fields=Object.entries(pmLedgerLabels).map(([key,label])=>field(label,input('data-ledger140="'+key+'" min="0" step="0.01"',a.ledger?.[key]??'','无此项填 0','number')));
 return box('核对同一批订单的利润',note('金额均以 USD 计。用实收扣除退款、佣金、约稿与寄样、履约等成本和广告费。'+(tt()?'这批订单可能包含自然成交。':''))+grid(fields,3)+'<div class="p14-sum">扣除费用后　<output id="p14-profit">'+h(pmLedgerTotal(a.ledger||{},spend))+'</output></div>',true)
}
function reports(){
 const p=state(),k=p.reports.kind,a=dataSet(k),cols=columns(k).filter(([key])=>a.rows.some(o=>o[key]!=null));
 const types=ctrl('reports.kind','选择报表',{options:['ads','creators','content'].map(k=>[k,reportLabel(k)])});
 const tools='<div class="p14-row"><label class="file-action">导入 CSV<input class="visually-hidden" id="pmReportFile" type="file" accept=".csv,.tsv,text/csv"></label>'+btn('template','下载模板','plain')+'</div>';
 const rows=a.rows.map((r,i)=>'<tr>'+cols.map(([key])=>{
  let value=r[key];
  return '<td'+(key==='label'?' data-user-content':'')+'>'+h(value==null?'—':['spend','sales'].includes(key)?usd(value):value)+'</td>';
 }).join('')+'<td>'+h(decision(k,r))+(k==='content'?btn('queue',state().calendar.next.some(e=>e.topic===r.label)?'已加入下轮':'加入下轮选题','plain',i):'')+'</td></tr>').join('');
 const table='<div class="pm-scroll"><table class="pm-report"><thead><tr>'+cols.map(c=>'<th scope="col">'+h(c[1])+'</th>').join('')+'<th>下一步</th></tr></thead><tbody>'+rows+'</tbody></table></div>';
 return titleLine()+'<div class="p14-filter">'+types+tools+'</div>'+
 block('表现明细',note(reminder(k))+(a.rows.length?stat(totalsFor(k,a.rows))+table:note('下载模板并按列填写数据，再导入 CSV 查看表现和调整建议。'))+(k==='ads'&&a.rows.length?ledger(a):'')+ctrl('note','复盘记录',{rows:2})+(k==='ads'&&tt()?docs('gmvReport','GMV Max 归因口径'):''),'<span class="p14-source">'+h(a.source)+'</span>')
}
function reportAction(act,el){
 if(act==='pm-rp-template')return template();
 if(act==='pm-rp-topic')return queue(+el.dataset.i);
}
function template(){const k=state().reports.kind;pmDownload('\uFEFF'+columns(k).map(r=>r[1]).join(',')+'\r\n',identity()+'-'+reportLabel(k)+'-报表模板.csv','text/csv;charset=utf-8')}
function queue(i){
 const p=state(),a=dataSet('content').rows[i];if(!a)return;
 markCampaignTab('calendar');
 let t=p.calendar.next;if(!t.some(e=>e.topic===a.label)){let own=p.calendar.entries.find(v=>v.topic===a.label);
 t.push({topic:a.label,date:when((custom()?30:7)+t.length*2,p.calendar.start||when()),shot:own?'保留原场景，换一个开头再测试。原拍法为'+own.shot:'保留原商品与受众，只换开头，对照两次的点击率和订单。'})}
 if(!commit())return;
 if(window.FCTree?.active&&!window.FCTree.active.steps.includes('calendar')){
  window.FCHub.open(api.product().n,tt()?'tiktok':'amazon','calendar');return
 }
 promoGo('calendar')
}
function header(){
 const tab=activePromoTab(),pName=identity();
 const intros={home:'先确认买家和单笔成本，或从左侧直接进入任何一项推广。',creators:tt()?'挑选合适的达人，准备英文邀约，跟进寄样和视频授权。':'选定向约稿或品牌联盟活动，准备合作条件和英文拍摄要求。',ads:tt()?'准备单品 GMV Max 方案，核对预算、目标 ROI 和可用素材。':'准备 Sponsored Products 方案，比较投放目标、竞价和预算。',calendar:tt()?'首周围绕三个问题拍三条短视频，可修改开场、拍法和结尾。':'首周用三篇站外内容回答买家的问题，分别跟踪商品点击和订单。',reports:'对照广告、达人和自营内容表现。导入本地 CSV 后，可用自己的数字复盘。'};
 $('#intro').textContent=tab==='calendar'&&custom()?'首月按阶段安排内容，按商品点击、订单和退款调整下一轮选题。':intros[tab];
 $('#heading').textContent=tab==='calendar'&&!tt()?'站外账号运营':promoTabs[tab];
 $('#sideDraft').textContent=product();$('#count').textContent=pName+(innerWidth<510?' / 商品推广':' 美国站　/　商品推广');
 $('#modeLabel').textContent='';
}
function startEdit(){
 working={draft:D(),slot:promotionSlot(),price:offer().price,plan:structuredClone(state()),url:location.href};
}
function begin(){startEdit();render()}
let nextCreatorAction;
function creatorSource(){
 const c=context(),p=c.p,i=c.selected[0],person=p.people[i],draft=D(),slot=promotionSlot();
 if(!c.cc&&!person)return null;
 const fields=c.cc?{ccDraft:p.ccDraft??ccText()}:{invite:outreach(i,'invite'),brief:outreach(i,'brief')};
 const terms=c.cc?{cap:p.cap,bonusPercent:p.rate,start:p.ccStart,days:p.period}:
   {handle:person.handle,angle:name(i),idea:person.creator?.idea||person.creator?.setting,
    ...(tt()?{commissionPercent:c.rate}:{postFeeUSD:c.fee}),samples:c.sample,due:c.due};
 const action=nextCreatorAction;nextCreatorAction=null;
 return {id:c.cc?'CC':'C'+(i+1),account:c.cc?'cc':person.handle.toLowerCase(),fields,action,
  title:c.cc?c.t('英文活动说明','Campaign invitation'):name(i),
  facts:{...terms,filming:c.goal,usage:c.rights,requirements:p.creatorNotes,brand:c.brand,product:c.q.english},
  apply(values){
   if(D()!==draft||promotionSlot()!==slot||state()!==p||working||!active()||activePromoTab()!=='creators')return false;
   const updated=structuredClone(p);
   if(c.cc){updated.ccDraft=values.ccDraft;updated.ccSign=signature()}
   else{
    const r=updated.people[i];
    for(const k of ['invite','brief'])if(values[k]!==fields[k])r[k]=values[k];
    r.sign=signature(i);
   }
   updated.editedAt=Math.max(Date.now(),(p.editedAt||0)+1);
   (updated.editedTabs??={}).creators=true;
   draft[slot]=updated;
   if(!save()){draft[slot]=p;return false}
   render();return true;
  }};
}
function mountCreators(host){
 const c=context(),p=c.p;
 if(c.cc)return;
 const panel=document.createElement('div'),current=c.selected[0];
 const nav=host.querySelector('.fp-nav');
 if(current!=null){
  const fold=document.createElement('details'),label=document.createElement('summary');
  fold.className='cp-switch';
  label.textContent=c.t('更换达人或拍摄方向','Change creator or content angle')+' · '+name(current);
  fold.append(label,panel);nav.after(fold);
 }else nav.after(panel);
 const angles=ideas().map((r,i)=>c.custom?c.custom.creators().niches(c)[i]:
   c.t(r.niche,window.FCCampaignSamples?.[c.product.n-1]?.niches?.[i]||r.brief));
 const records=window.FCPlan.creatorRecords(p);
 const saved=records.filter(r=>r.person.creator).map(({person,index})=>({...person.creator,angle:index}));
 function editCreator(index,apply){
  if(!panel.isConnected||state()!==p||activePromoTab()!=='creators')return;
  if(!editForDraft())startEdit();
  apply(working.plan);
  render();
  const invite=$('[data-f140="people.'+index+'.invite"]');
  invite?.focus({preventScroll:true});
  invite?.closest('.p14-block')?.scrollIntoView({block:'start'});
 }
 window.FCCreatorPicker.mount(panel,{
   productId:c.product.id,product:product(),english:c.q.english,keywords:c.q.kw,scope:[c.product.id,c.sku,tt()].join('/'),
   shopEnabled:tt(),angles,angle:current??0,selected:p.people[current]?.handle,saved,
   onGenerate:(person,index)=>editCreator(index,plan=>window.FCPlan.selectCreator(plan,person,index))
 });
 records.forEach(({person,index},position)=>{
  if(person.creator||person.chosen)return;
  const restore=document.createElement('button');
  restore.type='button';
  restore.textContent=[c.t('恢复手填稿','Restore draft'),person.handle,angles[index]].filter(Boolean).join(' · ');
  restore.onclick=()=>editCreator(index,plan=>window.FCPlan.restoreCreator(plan,position));
  panel.append(restore);
 });
}
function changed(){
 return working&&(working.price!==offer().price||JSON.stringify(working.plan)!==JSON.stringify(working.draft[working.slot]));
}
function commit(){
 const edit=editForDraft();
 if(!edit)return !working;
 const invalid=$('.fp-editor input:invalid');
 if(invalid){invalid.reportValidity();return false}
 const {draft,slot,plan,price}=edit,old=draft[slot],original=offer().price;
 if(price!==original||JSON.stringify(plan)!==JSON.stringify(old))plan.editedAt=Math.max(Date.now(),(old?.editedAt||0)+1);
 working=null;draft[slot]=plan;offer().price=price;
 if(save())return true;
 draft[slot]=old;offer().price=original;working=edit;
 toast(window.FCPlan.language('未能保存，请检查浏览器存储或其他窗口的改动。','Could not save. Check storage and changes in other tabs.'));
 return false;
}
function leaveEditor(){
 if(changed()&&!confirm(window.FCPlan.language('放弃尚未保存的修改？','Discard unsaved changes?')))return false;
 working=null;
 return true;
}
window.addEventListener('beforeunload',event=>{
 if(changed()){event.preventDefault();event.returnValue=''}
});
window.addEventListener('popstate',event=>{
 if(!working)return;
 const {url}=working;
 if(!leaveEditor()){event.stopImmediatePropagation();history.pushState(history.state,'',url)}
},true);
window.addEventListener('click',event=>{
 if(!working)return;
 const target=event.composedPath()[0]?.closest?.('button,a,[data-route]');
 if(!target||target.closest('.fp-nav')||target.matches('[data-tree-save]'))return;
 if(target.closest('.fp-editor')&&!target.matches('[data-act="nav"],[data-p140="adsReport"],[data-p140="contentReport"]'))return;
 if(!target.matches('[data-step],[data-tree-back],[data-route],[data-engine],[data-area],[data-library],[data-channel],[data-switch],[data-restart],[data-act="nav"],[data-p140="adsReport"],[data-p140="contentReport"]'))return;
 if(!leaveEditor()){event.preventDefault();event.stopImmediatePropagation()}
},true);
function display(){
 const tab=activePromoTab();
 nav();$('.actions').hidden=true;
 $('#pageTools').innerHTML='';
 $('#notice').innerHTML=flash?'<div class="notice warn" role="alert">'+h(flash)+'</div>':'';
 if(!editForDraft())working=null;
 const fields=working?'<div class="fp-editor">'+({home,creators,ads,calendar,reports}[tab]||home)()+'</div>':'';
 $('#body').innerHTML='<div class="p14" data-tab="'+h(tab)+'">'+fields+'</div>';
 const host=$('#body .p14');
 const finish=()=>{render();focusWorkspace()};
 window.FCPlanView.mount(host,context(),tab,begin,working?()=>{if(commit())finish()}:null,()=>{working=null;finish()});
 if(tab==='creators'){
  mountCreators(host);
  if(working&&window.FCCreation){
   for(const el of host.querySelectorAll('[data-f140$=".invite"],[data-f140$=".brief"],[data-f140="ccDraft"]')){
    const field=el.dataset.f140.split('.').pop();
    const group=document.createElement('div');
    group.className='p14-row';group.dataset.noI18n='';
    for(const mode of ['edit','regenerate']){
     const b=document.createElement('button');
     b.type='button';b.className='fp-action';b.dataset.creatorField=field;
     b.textContent=mode==='edit'?window.FCPlan.language('AI 修改','AI edit'):window.FCPlan.language('重新生成','Regenerate');
     b.onclick=()=>{
      if(changed()&&!confirm(window.FCPlan.language('先保存当前编辑，再开始修改文案？','Save current edits before revising copy?')))return;
      if(!commit())return;
      nextCreatorAction={mode,field};render();
     };
     group.appendChild(b);
    }
    el.closest('label').after(group);
   }
  }
 }
 const cv=$('#body [data-hero140]');if(cv&&!case25())cv.outerHTML=pic(api.product().image,'p14-fallback',product());
 else if(cv)V130.paint(cv,item(),tt(),'g',0,W130.data()).catch(()=>{if(cv.isConnected)cv.outerHTML=pic(case25().thumb,'p14-fallback',product())})
}
function replaceIf(id,fn){const el=$(id);if(el)el.innerHTML=fn()}
function update(){
 replaceIf('#p14-finance',figures);replaceIf('#p14-terms',terms);replaceIf('#p14-adfig',adFigures);
 const p=state();if(activePromoTab()==='creators'){
 for(const i of chosen()){
 const a=p.people[i],inv=$('[data-f140="people.'+i+'.invite"]');
 if(inv)for(const item of window.FCPlanBook.followUps(context(),i)){
   const row=inv.closest('article').querySelector('[data-message="'+item.key+'"]');
   if(!row)continue;
   const field=row.querySelector('textarea');
   if(a[item.key]==null&&field.value!==item.text)field.value=item.text;
   const hint=row.querySelector('.p14-note');
   if(hint.textContent!==item.hint)hint.textContent=item.hint;
   row.querySelector('.fp-follow-reset').hidden=a[item.key]==null;
 }
 const brief=$('[data-f140="people.'+i+'.brief"]');
 if(brief&&a.brief===null&&brief!==document.activeElement)brief.value=autoText(i,'brief');
 if(inv){if(a.invite===null&&inv!==document.activeElement)inv.value=autoText(i,'invite');
 let text=inv.closest('article').querySelector('.p14-stale');text.innerHTML=staleInvite(a)?warn('合作条件已变动，请核对手动修改的内容。'):'';
 }
 }
 const cc=$('[data-f140="ccDraft"]');if(cc&&p.ccDraft===null)cc.value=ccText();
 replaceIf('#p14-ccwarn',()=>p.ccDraft!==null&&p.ccSign!==signature()?warn('条件已变动，请核对活动说明。'):'')
 }
}
function focusRefresh(){const y=window.scrollY;render();window.scrollTo(0,y)}
function active(){return usesPlan()&&inPromotion()}
// Merely entering the editor seeds all tabs. Only identify sections the merchant touched.
function markCampaignTab(tab=activePromoTab()){
 if(['ads','creators','calendar'].includes(tab))(state().editedTabs??={})[tab]=true;
}
document.addEventListener('input',ev=>{
 if(!active())return;
 const el=ev.target,key=el.dataset.f140,ledger=el.dataset.ledger140;
 if(ledger&&Object.hasOwn(pmLedgerLabels,ledger)){
  const m=state().reports.sets;if(!m.ads||m.ads.demo)return;m.ads.ledger??={};m.ads.ledger[ledger]=el.value;
  const a=dataSet('ads');$('#p14-profit').textContent=pmLedgerTotal(a.ledger,sum(a.rows).spend);return
 }
 if(!key||el.tagName==='SELECT')return;
 markCampaignTab();
 put(key,el.value);
 if(/^people\.\d+\.(invite|brief|noReply|confirm|dispatch|delivery|renew)$/.test(key)){
   const i=+key.split('.')[1],a=state().people[i];a.sign=signature(i);
   if(!el.closest('.fp-follow-edit')){
     const acts=el.closest('article').querySelector('[data-p140=copyInvite]').parentElement;
     if(!acts.querySelector('[data-p140=resetInvite]'))acts.insertAdjacentHTML('beforeend',btn('resetInvite','恢复按条件生成的底稿','plain',i));
   }
 }
 if(/^people\.\d+\.handle$/.test(key)){const i=+key.split('.')[1];el.closest('article').querySelector('h3').textContent=name(i);}
 if(key==='ccDraft'){state().ccSign=signature();if(!$('[data-p140=resetCC]'))el.closest('label').insertAdjacentHTML('afterend',btn('resetCC','按当前条件恢复底稿','plain'))}
 if(key.startsWith('calendar.entries.')){
  const art=el.closest('article'),k=key.split('.')[3],sel={topic:'h3',hook:'.p14-line',shot:'.p14-line+p',end:'.p14-end',date:'.p14-stamp small',format:'.p14-stamp b'}[k];
  if(sel&&art)art.querySelector(sel).textContent=el.value;
 }
 if(/^people\.\d+\.(url|expiry)$/.test(key)){const a=state().people[+key.split('.')[1]];if(!mediaOK(a))a.use=false}
 if(key==='days'||key==='start')for(let a of state().people)if(!mediaOK(a))a.use=false;
 update()
});
document.addEventListener('change',ev=>{
 if(!active())return;let el=ev.target,key=el.dataset.f140,c=el.dataset.c140;
 if(c||key&&el.tagName==='SELECT')markCampaignTab();
 if(c){
  if(c==='targets'||c==='media'){const p=state(),v=c==='media'?Number(el.value):el.value;p[c]=pmChangeSet(p[c],v,el.checked)}
  else put(c,el.checked);
  if(c.endsWith('.chosen')&&!el.checked)state().people[+c.split('.')[1]].use=false;
  if(c.endsWith('.published')){const x=$('#body .p14-block:nth-of-type(2) header .p14-meta');if(x)x.textContent=scheduleCount();return}
  if(c==='targets'||c==='media'||c.endsWith('.use')){update();return}
  focusRefresh();return
 }
 if(!key)return;
 if(el.tagName==='SELECT'){
   put(key,el.value);if(key.startsWith('people.')){let a=state().people[+key.split('.')[1]];if(!mediaOK(a))a.use=false}
   focusRefresh();return
 }
 if((key==='days'||key==='start')&&tt()&&$('#body .p14-authorized')){
  const holder=document.createElement('div');holder.innerHTML=assets();$('#body .p14-authorized').innerHTML=holder.querySelector('.p14-authorized').innerHTML
 }
});
document.addEventListener('click',async ev=>{
 const el=ev.target.closest('[data-p140]');if(!el||!active())return;
 const a=el.dataset.p140,p=state(),i=Number(el.dataset.n);
 if(['reschedule','unqueue','resetInvite','resetCC'].includes(a))markCampaignTab();
 if(a==='copyInvite'){const field=$('[data-f140="people.'+i+'.invite"]');try{await navigator.clipboard.writeText(field.value);toast('已复制英文邀约')}catch{field.focus();field.select();try{if(document.execCommand('copy'))return toast('已复制英文邀约')}catch{}toast('已选中邀约，可直接复制')}return}
 if(a==='resetFollowUp'){
   const row=el.closest('.fp-follow-edit'),key=row?.dataset.message;
   if(!working||!window.FCPlan.followUpKeys.includes(key))return;
   markCampaignTab();
   p.people[i][key]=null;
   update();row.querySelector('textarea').focus({preventScroll:true});return
 }
 if(a==='resetInvite'){Object.assign(p.people[i],{invite:null,brief:null});focusRefresh();return}
 if(a==='resetCC'){p.ccDraft=null;p.ccSign='';focusRefresh();return}
 if(a==='reschedule'){if(!p.calendar.start)return toast('先选一个首日');window.FCPlan.reschedule(p.calendar);focusRefresh();toast('已更新排期');return}
 if(a==='adsReport'||a==='contentReport'){p.reports.kind=a==='adsReport'?'ads':'content';promoGo('reports');return}
 if(a==='template')return template();
 if(a==='queue')return queue(i);
 if(a==='unqueue'){p.calendar.next.splice(i,1);focusRefresh();return}
});
return {creatorSource,state,display,header,commit,columns,reportAction,calc,goalList,mediaOK,dataSet,asins,reportLabel}
})();

const F31=(()=>{
 const items=FG31.items;
 const platform=()=>isTikTok()?'tiktok':'amazon',film=()=>items[S.catalog25]?.platforms[platform()],ch=()=>isTikTok()?'TikTok Shop 竖版':'Amazon 横版';
 const seconds=(frames,fps)=>(frames/fps).toFixed(2).replace(/\.?0+$/,'')||'0';
 const sample=(n,f)=>seconds(n,f)+' 秒';
 const copyRow=(r)=>({id:r.id,frames:r.end-r.start,action:r.action,caption:r.caption});
 const orderPrompt=()=> '按'+ch()+'成片的实际顺序生成分镜。逐镜保留素材类型、展示动作、时长、画面字幕和品牌片尾。';
 function state(){let d=D();if(!d.film31)d.film31={request:d.fcScript?.trim()||orderPrompt(),ran:null,rows:null,edited:false,include:true,confirmed:false};return d.film31}
 const baseRow=(i)=>film().shots.find(s=>s.id===Number(i));
 const escCsv=(s)=>{let v=String(s??'');if(/^[=+@-]/.test(v))v="'"+v;return '"'+v.replace(/"/g,'""')+'"'};
 function parseDraft(f,q){
  let rs=f.shots.map(copyRow),logo=rs.pop();const terms=q.split(/[。！!；;\n]+/).map(s=>s.trim()).filter(Boolean);let cap=null,front='';
  for(const part of terms){
   if(/(?:实拍|动作)(?:镜头|演示)?(?:优先|开场|在前)|(?:用|让)(?:第一个)?(?:实拍|动作)(?:演示|镜头)?开场/.test(part))front='action';
   if(/(?:产品|商品)(?:全貌|图)(?:优先|开场|在前)/.test(part))front='photo';
   if(/恢复原片顺序|保留原片顺序/.test(part))front='';
   const m=part.match(/(?:精简(?:到|为)|保留|压缩(?:到|为)|共)\s*([0-9]{1,2}|[一二两三四五六七八九十])\s*(?:个)?镜/);
   if(m){const zn='〇一二三四五六七八九十';let n=Number(m[1])|| (m[1]==='两'?2:zn.indexOf(m[1]));if(n>=2)cap=n;}
  }
  if(front){const k=rs.findIndex(s=>{let r=f.shots[s.id-1];return front==='photo'?r.kind==='photo':['matched-video','generic-demo'].includes(r.kind)});if(k>0)rs.unshift(rs.splice(k,1)[0])}
  if(cap&&rs.length>cap-1){const need=cap-1,src=rs;rs=Array.from({length:need},(_,j)=>src[need===1?0:Math.round(j*(src.length-1)/(need-1))])}
  return [...rs,logo]
 }
 function expected(){const f=film();return f.shots.map(copyRow)}
 function differs(w){return !!w.rows&&JSON.stringify(w.rows)!==JSON.stringify(expected())}
 function generate(force=false){
  const w=state();if(!w.request.trim()){toast('请先填写分镜要求');document.querySelector('#f31-request')?.focus();return}
  if(w.edited&&!force){modal('替换已编辑的分镜？','<p>这会替换当前商品、当前平台的分镜草稿。另一平台的分镜和已剪成片保持不变。</p><div class="f31-tools">'+button('close','保留我的修改','quiet')+btn('replace','重新生成','primary')+'</div>');return}
  w.rows=parseDraft(film(),w.request);w.ran=w.request;w.edited=false;mark(5);save();render();document.querySelector('#f31-story-result')?.scrollIntoView({block:'start'});toast('已按当前成片生成分镜草稿')
 }
 function status(st){
  const w=D().film31;if(!w)return '';
  if(st===5)return !w.rows?'':w.ran!==w.request?'待更新':w.edited?'已编辑':'已完成';
  if(st===6)return w.include===false?'已跳过':w.confirmed?'已完成':'';
  return ''
 }
 function sync(st){
  const w=state(),f=film();
  if(st===5){$('#intro').textContent='以这款商品的实际成片为底稿。先确认要求，再逐镜检查画面、时间和英文字幕。';$('#primary').textContent=!w.rows?'生成分镜草稿':w.ran!==w.request?'按新要求生成分镜':'下一步 · '+stepsForChannel()[6][0]}
  if(st===6){$('#intro').textContent='播放本款已剪成片，决定是否在买家详情页展示。';$('#primary').textContent='下一步 · 详情页预览'}
 }
 function primary(st){
  const w=state();
  if(st===5&&(!w.rows||w.ran!==w.request))return generate();
  if(st===5){mark(5);go(6);return}
  if(st===6){w.confirmed=true;mark(6);go(7)}
 }
 function btn(op,label,cl='plain',extra=''){return '<button type="button" data-f31="'+op+'" class="'+cl+'" '+extra+'>'+h(label)+'</button>'}
 function movie(f,{poster=true}={}){return '<video class="f31-film '+(isVertical(f)?'is-vertical':'')+'" preload="metadata" playsinline controls aria-label="'+h(ch())+'商品成片" src="'+h(f.file)+'"'+(poster?' poster="'+h(f.poster)+'"':'')+'></video>'}
 const isVertical=f=>f.h>f.w;
 function mediaInfo(){let f=film();return h(ch())+'　·　'+h(sample(f.frames,f.fps))+'　·　'+f.w+' × '+f.h+'　·　'+f.fps+' fps'}
 function refs(){
  const selected=pickedRefs()||[];
  if(!selected.length)return '<p class="small">还没有选择竞品。可以直接按成片生成，或前往「货源与成本」勾选竞品。</p>';
  return '<details class="f31-refs"><summary>已选参考款　'+selected.length+'</summary><p class="small">这些是你勾选的对照商品，未作为本片取景来源的证据。</p><ul>'+selected.map(r=>'<li>'+h(r.short||r.title||r.id)+(safeWeb(r.url)?'　<a href="'+h(r.url)+'" target="_blank" rel="noopener">商品页 ↗</a>':'')+'</li>').join('')+'</ul></details>'
 }
 function archivedDirection(shot) {
  const localized=listingCopy(shot.action);
  if(!listingEnglish()||!/\p{Script=Han}/u.test(localized))return '<p>'+h(localized)+'</p>';
  const summary=shot.caption&&!/\p{Script=Han}/u.test(shot.caption)?shot.caption.split('\n').filter(Boolean).at(-1):listingCopy(shot.type);
  return '<p>'+h(summary)+'</p><details data-user-content lang="zh-Hans"><summary lang="en">Original shot direction</summary><p>'+h(shot.action)+'</p></details>';
 }
 let activeShot=0, shotScope='';
 function story() {
  const w=state(),f=film(),editable=!window.FCVideoIteration && Boolean(w.rows),rows=editable?w.rows:expected();
  const scope=S.catalog25+'/'+S.channel;
  if(shotScope!==scope){shotScope=scope;activeShot=0}
  activeShot=Math.min(activeShot,rows.length-1);
  let clock=0;
  const timing=rows.map(s=>{const from=clock;clock+=s.frames;return seconds(from,f.fps)+'–'+seconds(clock,f.fps)+' 秒'});
  const shots=rows.map((s,i)=>{
   const o=baseRow(s.id);
   return '<button type="button" class="lc-strip-shot" data-f31="select-shot" data-i="'+i+'" aria-label="镜头 '+(i+1)+' · '+h(o.type)+'" aria-pressed="'+String(i===activeShot)+'"><img loading="lazy" src="'+h(o.thumb)+'" alt=""><span>'+String(i+1).padStart(2,'0')+'</span></button>';
  }).join('');
  const cards=rows.map((s,i)=>{
   const o=baseRow(s.id);
   const tools=editable?'<div class="lc-shot-tools"><label>时长（秒）<input type="number" step="any" min="0.03" max="120" value="'+seconds(s.frames,f.fps)+'" data-f31-field="duration" data-i="'+i+'"></label>'+btn('up','前移','plain','data-i="'+i+'" '+(!i||o.kind==='endcard'?'disabled':''))+btn('down','后移','plain','data-i="'+i+'" '+(i>=rows.length-2?'disabled':''))+'</div>':'';
   const fields=editable?'<label>画面与动作<textarea rows="2" data-f31-field="action" data-i="'+i+'" maxlength="1500">'+h(s.action)+'</textarea></label><label>画面字幕<textarea rows="2" data-f31-field="caption" data-i="'+i+'" maxlength="1200">'+h(s.caption)+'</textarea></label>':'<div><h4>画面与动作</h4>'+archivedDirection({...s,type:o.type})+'</div>'+(s.caption?'<div class="lc-script-quote"><h4>画面字幕</h4><p>'+h(s.caption)+'</p></div>':'');
   return '<article class="lc-shot-detail" data-row31="'+i+'" '+(i!==activeShot?'hidden':'')+'><button class="lc-shot-still" type="button" data-f31="watch" data-i="'+i+'" aria-label="播放原镜 '+o.id+'"><img src="'+h(o.thumb)+'" loading="lazy" alt="原镜 '+o.id+' 截帧"><span>▶ 播放原镜</span></button><div class="lc-shot-copy"><header><strong>镜头 '+String(i+1).padStart(2,'0')+'</strong><span>'+h(o.type)+'</span><span class="f31-time">'+timing[i]+'</span></header>'+fields+tools+'</div></article>';
  }).join('');
  const prompt='<section class="lc-settings" data-lc-panel hidden><label for="f31-request">分镜要求</label><textarea id="f31-request" rows="3" maxlength="4000">'+h(w.request)+'</textarea><div class="f31-tools">'+['动作镜头开场','精简到 5 镜','恢复原片顺序'].map(q=>btn('preset',q,'quiet','data-value="'+q+'"')).join('')+btn('prompt-default','恢复默认')+btn('generate','按要求生成','primary')+'</div>'+refs()+'</section>';
  return '<div class="f31 lc-workspace" id="f31-story-result"><header class="lc-output-head"><div><span class="lc-status">'+(editable?'分镜草稿':'原片分镜')+'</span><h2>镜头时间线</h2></div><div class="lc-output-actions">'+btn('generate',editable?'重新生成':'生成编辑稿','quiet')+(editable?btn('export','导出 CSV'):'')+'<button type="button" data-lc-settings aria-expanded="false">制作设置</button></div></header>'+
  '<div id="f31-total">'+rows.length+' 镜 · '+sample(clock,f.fps)+' · '+(isVertical(f)?'9:16':'16:9')+'</div><nav class="lc-shot-strip" aria-label="选择镜头">'+shots+'</nav>'+cards+prompt+'</div>';
 }
 function csv(){const w=state(),f=film(),rows=w.rows||expected();let t=0;const tab=[['商品','ASIN','平台','草稿镜号','草稿起始秒','草稿结束秒','时长秒','帧数','帧率','素材类型','画面与动作','画面字幕','原片镜号','原片起始秒','原片结束秒','配乐','已应用的分镜要求','待应用的新要求']];
  rows.forEach((s,i)=>{const o=baseRow(s.id),st=t;t+=s.frames;tab.push([items[S.catalog25].name,api.product().asin,ch(),i+1,seconds(st,f.fps),seconds(t,f.fps),seconds(s.frames,f.fps),s.frames,f.fps,o.type,s.action,s.caption,s.id,seconds(o.start,f.fps),seconds(o.end,f.fps),f.music,w.ran||orderPrompt(),w.ran!==null&&w.request!==w.ran?w.request:''])});
  V130.save(new Blob(['\ufeff'+tab.map(line=>line.map(escCsv).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}),api.product().asin+'-'+platform()+'-分镜.csv');
 }
 function usageNotes(notes){
  const list=items=>'<ul>'+items.map(item=>'<li>'+h(item)+'</li>').join('')+'</ul>';
  if(!listingEnglish())return list(notes);
  const translated=[], originals=[];
  for(const source of notes){
   const copy=listingCopy(source);
   if(/\p{Script=Han}/u.test(copy))originals.push(source);else translated.push(copy);
  }
  return list(translated)+(originals.length?'<details data-user-content lang="zh-Hans"><summary lang="en">Original source notes</summary>'+list(originals)+'</details>':'');
 }
 function video() {
  const w=state(),f=film(),altered=differs(w);
  const included='<label class="lc-film-switch"><input type="checkbox" data-f31-include '+(w.include?'checked':'')+'>在商品详情页展示</label>';
  return '<div class="f31 lc-workspace"><section class="lc-film-board"><div class="lc-film-stage">'+movie(f)+'</div><aside class="lc-film-inspector"><header><span class="lc-status">'+(isVertical(f)?'竖屏':'横屏')+'</span><h2>'+h(isTikTok()?'TikTok Shop':'Amazon')+' 成片</h2></header><dl class="lc-film-spec"><div><dt>时长</dt><dd>'+sample(f.frames,f.fps)+'</dd></div><div><dt>分辨率</dt><dd>'+f.w+' × '+f.h+'</dd></div><div><dt>帧率</dt><dd>'+f.fps+' fps</dd></div></dl>'+included+
   (altered?'<p class="lc-source-note">分镜草稿已经修改，播放器显示原片。</p>':'')+
   '<div class="lc-film-actions"><a href="'+h(f.file)+'" download>下载 MP4</a>'+btn('goto-story','查看分镜')+(w.rows?btn('export','导出分镜 CSV'):'')+'</div></aside></section><section class="lc-film-credits"><button type="button" data-lc-settings aria-expanded="false">素材与使用范围</button><div data-lc-panel hidden><p>配乐 · '+h(f.music)+'　字幕 · '+h(f.font)+'</p>'+usageNotes(f.limitations)+'</div></section></div>';
 }
 function refresh(){const w=state(),f=film();if(!w.rows)return;let n=0;document.querySelectorAll('[data-row31]').forEach((el,i)=>{let s=w.rows[i],a=n;n+=s.frames;el.querySelector('.f31-time').textContent=seconds(a,f.fps)+'–'+seconds(n,f.fps)+' 秒'});let el=document.getElementById('f31-total');if(el)el.textContent=w.rows.length+' 镜 · 草稿 '+sample(n,f.fps)+' · 原片 '+sample(f.frames,f.fps)}
 function watch(i){
  const f=film(),o=baseRow((state().rows||expected())[i].id),start=o.start/f.fps,end=o.end/f.fps;
  modal('成片原镜 '+o.id+'　·　'+o.type,'<div class="f31 f31-watch">'+movie(f,{poster:false})+'<p>'+h(seconds(o.start,f.fps)+'–'+seconds(o.end,f.fps))+' 秒</p>'+archivedDirection(o)+'<div class="f31-tools">'+btn('replay','重播这一镜','quiet')+button('close','返回分镜','quiet')+'</div></div>');
  const v=$('#dialogBody video');v.preload='auto';v.dataset.start=start;v.dataset.end=end;v.addEventListener('loadedmetadata',()=>{v.currentTime=start;v.play().catch(()=>{})},{once:true});
  let timer=0;function bound(){if(!v.isConnected||!$('#dialog').open){v.pause();return}if(v.paused)return;if(v.currentTime>=end-.013){v.pause();v.currentTime=Math.max(start,end-1/f.fps);return}timer=requestAnimationFrame(bound)}
  v.addEventListener('play',()=>{cancelAnimationFrame(timer);timer=requestAnimationFrame(bound)});$('#dialog').addEventListener('close',()=>{cancelAnimationFrame(timer);v.pause();v.removeAttribute('src');v.load()},{once:true});
 }
 function changed(){state().edited=true;mark(5);soon();renderIndex()}
 document.addEventListener('input',ev=>{
  const el=ev.target;if(!case25()||inPromotion())return;
  if(el.id==='f31-request'){state().request=el.value;soon();sync(5);renderIndex();return}
  let k=el.dataset.f31Field;if(!k)return;let s=state().rows?.[+el.dataset.i];if(!s)return;
  if(k==='duration'){if(!el.value.trim()||!el.validity.valid)return;const f=film();s.frames=Math.max(1,Math.round(Number(el.value)*f.fps));refresh()}else s[k]=el.value;
  changed()
 });
 document.addEventListener('change',ev=>{const el=ev.target;if(!case25()||inPromotion())return;if(el.hasAttribute('data-f31-include')){state().include=el.checked;state().confirmed=true;mark(6);save();renderIndex();return}if(el.dataset.f31Field==='duration')el.value=seconds(state().rows[+el.dataset.i].frames,film().fps)});
 document.addEventListener('click',ev=>{
  const settings=ev.target.closest('[data-lc-settings]');
  if(!settings)return;
  const scope=settings.closest('.lc-film-credits,.lc-workspace');
  const panel=scope?.querySelector('[data-lc-panel]');
  if(panel){panel.hidden=!panel.hidden;settings.setAttribute('aria-expanded',String(!panel.hidden))}
 });
 document.addEventListener('click',ev=>{let b=ev.target.closest('[data-f31]');if(!b||b.disabled||!case25()||inPromotion())return;let a=b.dataset.f31,i=Number(b.dataset.i),w=state();
  if(a==='preset'||a==='prompt-default'){w.request=a==='prompt-default'?orderPrompt():w.request.trim().replace(/[。\s]+$/,'')+'。'+b.dataset.value+'。';const el=$('#f31-request');el.value=w.request;el.dispatchEvent(new Event('input',{bubbles:true}));el.focus();return}
  if(a==='select-shot'){
   activeShot=i;
   for(const tab of document.querySelectorAll('[data-f31="select-shot"]'))tab.setAttribute('aria-pressed',String(Number(tab.dataset.i)===i));
   for(const row of document.querySelectorAll('[data-row31]'))row.hidden=Number(row.dataset.row31)!==i;
   return
  }
  if(a==='replace'){closeModal();return generate(true)}if(a==='generate')return generate();if(a==='export')return csv();
  if(a==='up'||a==='down'){let j=i+(a==='up'?-1:1);if(j<0||j>=w.rows.length-1||i===w.rows.length-1)return;[w.rows[i],w.rows[j]]=[w.rows[j],w.rows[i]];activeShot=j;changed();save();return keepView()}
  if(a==='goto-story')return go(5);if(a==='watch')return watch(i);if(a==='replay'){const v=$('#dialogBody video');if(v){v.currentTime=Number(v.dataset.start);v.play().catch(()=>{})}}
 });
 function route(){const u=new URL(location.href),id=u.searchParams.get('film'),p=u.searchParams.get('platform'),st=u.searchParams.get('step');if(!items[id]||!['amazon','tiktok'].includes(p)||!['story','video','preview'].includes(st)||performance.getEntriesByType('navigation')[0]?.type==='reload')return;return (async()=>{await choose25(id);if(S.channel!==p)chooseChannel(p);go({story:5,video:6,preview:7}[st])})()}
 return {film,state,story,video,primary,status,sync,route};
})();

function fcSync(){
 if(!api.product())return;
 if(!case25()&&api.materials()&&!inPromotion()&&D().stage>=2){
  $('#footstep').textContent='素材 '+(D().stage-1)+' / 6'; $('#back').disabled=busy||D().stage===2;
 }
 const d=D(),promo=inPromotion(),st=d.stage;
 api.sync({sku:S.f.sku,platform:S.channel,stage:st,area:promo?'promotion':'listing',tab:activePromoTab(),i:case25()?.n||26,selected:d.selected?.length||0,done:d.done||[],busy});
}
function supply(n,pack){
 Object.assign(B.assets,pack.assets);Object.assign(C25.assets,pack.assets);
 for(const [id,src] of Object.entries(pack.pix)){
  C130.pix[id]=src;if(B.assets[id])B.assets[id].src=src;
 }
 const x=C25.items[n-1];
 if(pack.references)Object.assign(x,pack.references);
 for(const id of x.shots122)if(B.assets[id])B.assets[id].simulated=true;
}
async function restoreProduct(p,platform){
 if(busy)return;
 if(dirtySave)save();
 if($('#dialog').open)closeModal();
 if(screen121.open)screen121.close();
 if((p.n<=25&&S.catalog25!==p.original)||(p.n===26&&!S.sample)){
  setPromoWorkspace(false);
  if(p.n===26){
   refreshProducts();const k=backpackDraft();
   if(k)await switchProduct(k);else await loadExample(true);
   if(!S.fcVisuals){
    for(const d of Object.values(S.drafts))if(d.story?.length&&d.done.includes(6)){d.video='use';d.videoIntent='use'}
    S.fcVisuals=true;save()
   }
  }else await choose25(p.original);
 }
 if(S.channel!==platform)chooseChannel(platform);
}
async function enter(p,platform,step){
 if(busy)return;
 await restoreProduct(p,platform);
 if(Object.hasOwn(promoTabs,step))promoGo(step);
 else go(Number(step));
}
function leave(){
 for(const panel of document.querySelectorAll('.cmp-dialog[open]'))panel.close();
 if(dirtySave)save();
 clearTimeout(toastTime);$('#toast').classList.remove('show');
 if(screen121.open)screen121.close();
 if($('#dialog').open)closeModal();
 for(const el of document.querySelectorAll('video'))el.pause();
}
// The production editor consumes the same product, listing copy and archived cut as the visible studio.
function videoContext(){
 const p=api.product(),d=D(),item=case25(),copy=(item?W130.data().copy:d.copy)||{};
 const images=[];
 for(const id of S.photos){
  const im=asset(id);
  if(!im.src||im.simulated||!/^(?:data:image\/(?:png|jpeg|webp);base64,|studio\/listing-media\/)/i.test(im.src))continue;
  // An archived public product image is already available for this sample; keep additional merchant uploads.
  if(item?.live?.image && !S.assetMeta[id])continue;
  images.push({url:im.src,label:im.name||aname(id)||p.name});
  if(images.length===3)break;
 }
 const base={title:copy.title,highlight:isTikTok()?copy.highlight||'':'',bullets:copy.bullets,description:copy.description??copy.desc,images,facts:{...S.f}};
 if(item?.listing){
  base.listingPhotos=S.photos.filter(id=>src(id)&&(item.listing.photoIds.includes(id)||S.assetMeta[id]))
   .slice(0,9).map(id=>({url:src(id),label:aname(id)}));
  base.facts={...S.specs25,...S.f};
 }
 if(window.FCVideoLab){
  base.includeFilm=D().film31?.include!==false;
  base.album=S.photos.filter(id=>src(id)).map(id=>({id,url:src(id),label:aname(id)}));
  base.facts={...S.specs25,...S.f};
 }
 if(item)return {...base,film:F31.film()};
 const shots=isTikTok()?ttStory():makeStory();
 const frames=Math.round(shots.reduce((sum,sh)=>sum+sh.seconds,0)*24);
 return {...base,film:{file:videoBlob(),poster:p.image,fps:24,frames,
  shots:shots.map((sh,i)=>({...sh,id:i+1,thumb:src(sh.firstId||sh.photo),type:sh.name}))}};
}
function summaryFacts(){
 const {name,brand,sku,color,size,material,pack,brief}=S.f;
 return {name,brand,sku,color,size,material,pack,brief};
}
function summary({forHandoff=false}={}){
 if(!api.product())return null;
 // A stale tab can still redraw or close after another tab saved a newer draft.
 if(forHandoff&&activeDraftKey){
  try{if(localStorage.getItem(activeDraftKey)!==lastSavedSnapshot)return null}catch{return null}
 }
 if(!case25()){
  if(!S.sample)return null;
  const p=api.product(),d=D(),ad=currentPromotion()||d.promotion||{};
  return {n:p.n,id:p.id,sku:S.f.sku,platform:S.channel,facts:summaryFacts(),title:d.copy?.title||p.name,highlight:isTikTok()?d.copy?.highlight||'':'',bullets:d.copy?.bullets.map(b=>b.text)||[],desc:d.copy?.description,keywords:d.copy?.search,price:offer().price,qty:d.gallery?.length||0,
   promoted:inPromotion()||!!ad.ads?.result,budget:ad.daily??ad.ads?.daily??'',shots:d.story?.length||0,include:d.video==='use'};
 }
 const d=W130.data(),p=api.product(),ad=currentPromotion();
 return {n:p.n,id:p.id,sku:S.f.sku,platform:S.channel,facts:summaryFacts(),copyRevision:D().w130?.copyRevision,title:d.copy.title,highlight:isTikTok()?d.copy.highlight||'':'',bullets:[...d.copy.bullets],desc:d.copy.desc,keywords:d.copy.keywords,price:offer().price,brand:S.f.brand,qty:d.gallery.length,rich:d.rich.rows.map(v=>[v.t,v.b]),position:ad?.position||"",schedule:ad?.calendar?.entries||[],references:D().selected?.length||0,goal:ad?.goal||'',audience:ad?.audience||'',budget:ad?.daily||'',promoted:ad?.edition===140,days:ad?.days||'',adName:ad?.adName||'',people:ad?.people?.filter(v=>v.chosen).length||0,shots:D().adoptedFilm?.shots??D().film31?.rows?.length??0,include:!!D().adoptedFilm||D().film31?.include!==false,video:D().adoptedFilm?.src||F31.film()?.file};
}
closeNavigation();refreshProducts();
function creationSource(){
 const p=api.product(),d=D(),local=videoContext(),x=V130.byID[S.catalog25],data=x?W130.data():d;
 const resolve=r=>{
  const k=typeof r==='number'?x?.photos[r]?.[0]:r;
  return C130.pix[k]||src(k)||'';
 };
 const gallery=(data.gallery||[]).map((r,i)=>({image:resolve(r?.p??r),role:r.t||'',prompt:r.b||''}));
 const rich=(data.rich?.rows||d.aplus||[]).map(r=>({headline:r.t??r.title,body:r.b??r.body,image:resolve(r.p??r.image),baked:!!(r.baked||r.textEmbedded)}));
 const photos=(local.listingPhotos||local.album||local.images).map(r=>r.url).filter(Boolean);
 const film=local.film||{},rows=x?d.film31?.rows:d.story;
 const shots=(rows||film.shots||[]).map((row,i)=>{
  const s=film.shots?.find(k=>k.id===row.id)||film.shots?.[i]||{};
  return {title:row.name||s.type||'',action:row.action||s.action||'',camera:row.camera||s.camera||'',
   subtitle:row.caption||s.caption||'',prompt:row.prompt||'',voice:row.voice||'',
   seconds:row.seconds||s.seconds||((row.frames||s.end-s.start)/film.fps)||3};
 });
 const listingPrice=offer().price||p.price||p.planningPrice;
 const plan=window.FCPlan.prepare(p,isTikTok(),{draft:structuredClone(d),price:listingPrice,brand:S.f.brand,sku:S.f.sku});
 const tt=isTikTok()
 // Use each archived image's own crop, pairing and layout. The raw product photo
 // remains available separately for vision and model input.
 const layout=x?async id=>{
   const i=Number(id.slice(1))-1,kind=id[0]==='G'?'g':'a'
   if(!(kind==='g'?data.gallery:data.rich.rows)?.[i])return
   return V130.file(x,tt,data,kind,i)
 }:null
 return {p,platform:S.channel,facts:summaryFacts(),copyAt:d.copyAt,copy:data.copy||{},gallery,rich,photos,shots,film:film.file,price:listingPrice,plan,layout};
}
return {creationSource,creatorSource:()=>P140.creatorSource(),savePlan:()=>P140.commit(),adoptFilm(film){D().adoptedFilm=film;return save()},promotionArt:{file:V130.file,byID:V130.byID,getDB},supply,enter,leave,save,refresh:render,sync:fcSync,go,promoGo,videoContext,chooseChannel,
 summary(options){
  const snapshot=summary(options);
  // The existing product/platform handoff can locate this draft without duplicating content.
  if(snapshot&&(S.catalog25||S.sample)&&activeDraftKey){
   snapshot.studioDraftKey=activeDraftKey;
   snapshot.studioDraftScope=keyOf();
  }
  return snapshot;
 },
 async costCompetitors(p,platform,container,notify){
  if(busy)throw Error('Studio busy');
  await restoreProduct(p,platform);
  if(container.isConnected)renderCompetitors(container,notify);
 },
 async reset(){
 const p=api.product(),ch=S.channel;
 newDemo();await enter(p,ch,0)
},isBusy:()=>busy};

};
