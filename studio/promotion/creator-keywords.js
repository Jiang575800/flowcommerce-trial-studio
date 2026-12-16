// 根据品名和已有关键词识别商品。中英文只用于本地匹配，检索短语不含商品编号。
window.FCCreatorKeywords=(()=>{
  'use strict';
  // 商品词、同义表达或创作者常拍的具体动作。同类商品共用，不依赖目录顺序。
  const vocabulary=[
    [/\b(?:floating|wall) shel(?:f|ves)\b|[悬懸]浮置物架|壁[挂掛]置物架/,'floating shelves','wall shelves','wall shelf styling','floating shelf installation'],
    [/\b(?:window|privacy) film\b|[窗玻璃].*(?:[贴貼]膜|[隐隱]私膜)/,'window privacy film','static cling window film','window film installation','bathroom window privacy ideas'],
    [/\b(?:picture|photo|gallery wall) frames?\b|相框/,'picture frames','gallery wall frames','photo wall layout','how to hang frames'],
    [/\b(?:pillow|cushion) (?:covers?|cases?)\b|抱枕套|靠垫套|靠墊套/,'throw pillow covers','cushion covers','sofa pillow styling','changing couch pillow covers'],
    [/\b(?:tension|curtain) rods?\b|窗[帘簾][杆桿]/,'curtain rod','tension rod','tension rod installation','no drill curtain ideas'],
    [/\b(?:fake|artificial) ivy\b|仿真常春藤/,'artificial ivy','fake ivy vines','ivy wall decor','hanging vines bedroom makeover'],
    [/\b(?:cat|pet) (?:water |drinking )?fountains?\b|[猫貓].*[饮飲]水[机機]/,'cat water fountain','pet drinking fountain','pet fountain cleaning','cat fountain filter change'],
    [/\b(?:cardboard|cat) (?:scratcher|scratching|scratch)\b|[猫貓]抓板/,'cat scratcher','cat scratching pad','cat scratcher unboxing','cardboard scratcher refill'],
    [/\bcat (?:window perch|hammock)\b|[猫貓](?:吊床|窗台)/,'cat window perch','cat window hammock','cat perch installation','window setup for cats'],
    [/\bcat (?:food )?bowls?\b|[猫貓]碗/,'cat bowls','raised cat bowl','cat feeding station setup','ceramic cat bowl cleaning'],
    [/\blitter (?:trapping )?mats?\b|[猫貓]砂.*[垫墊]/,'cat litter mat','litter trapping mat','litter box area setup','cleaning a litter mat'],
    [/\b(?:toiletr(?:y|ies) (?:bag|organizer)|dopp kit|wash ?bag)s?\b|洗漱包|盥洗包/,'travel toiletry bag','dopp kit','pack my toiletry bag','carry on packing essentials','pack with me business trip'],
    [/\b(?:travel bottles?|toiletry containers?)\b|旅行分[装裝]瓶/,'travel toiletry bottles','refillable travel bottles','refill my travel bottles','packing liquids for flights'],
    [/\b(?:garment (?:duffel|bag)|suit travel bag)\b|西[装裝].*袋/,'garment travel bag','garment duffel','packing suits for travel','garment bag packing tutorial'],
    [/\bcrossbody\b|斜挎包|斜背包/,'crossbody bag','sling purse','crossbody bag essentials','styling a crossbody bag'],
    [/\b(?:nail files?|emery boards?)\b|指甲[锉銼]/,'nail files','emery boards','nail filing tutorial','shaping natural nails'],
    [/\btire (?:pressure )?(?:gauge|checker)\b|胎[压壓][计計]/,'tire pressure gauge','digital tire gauge','tire pressure check','road trip tire inspection'],
    [/\btire (?:inflator|pump)\b|[车車胎].*充[气氣]泵/,'tire inflator','portable tire pump','inflating car tires','portable air compressor review'],
    [/\b(?:auto(?:motive)?|car) trim (?:removal|tool)\b|[车車][内內][饰飾]拆卸/,'trim removal tools','panel pry tools','car trim removal','car door panel removal'],
    [/\b(?:truck|pickup) bed (?:storage |cargo )?net\b|[货貨]斗.*[网網]/,'truck bed cargo net','pickup bed net','truck bed organization','truck cargo net installation'],
    [/\blaminating (?:pouches|sheets)\b|塑封膜|[护護][贝貝]膜/,'laminating pouches','laminating sheets','laminating classroom materials','how to laminate flashcards'],
    [/\blabel (?:maker|printer)s?\b|[标標][签籤簽](?:打印|列印)[机機]/,'label maker','thermal label printer','labeling pantry jars','printing labels from phone'],
    [/\bcolou?red pencils?\b|彩色[铅鉛][笔筆]/,'colored pencils','colouring pencils','colored pencil drawing','pencil color blending tutorial'],
    [/\bcrochet (?:animal |starter )?(?:kit|set)\b|[钩鉤][针針].*(?:包|套[装裝])/,'crochet kit','beginner crochet kit','crochet animal tutorial','first amigurumi project'],
    [/\b(?:pla|3d printer) filament\b|3d\s*(?:打印|列印)[线線]材/,'3d printer filament','pla filament','3d filament review','silk pla test prints'],
    [/\b(?:backpacks?|day ?packs?)\b|[双雙]肩包|後背包|背[包囊]/,'backpack','commuter daypack','daily backpack essentials','pack my work backpack'],
    [/\btech pouch\b|[数數][码碼]收[纳納]包/,'tech pouch','cable organizer pouch','travel tech essentials','organizing chargers and cables'],
    [/\blaptop stand\b|[笔筆][记記][本型].*支架/,'laptop stand','laptop riser','laptop stand setup','small desk laptop setup'],
    [/\bpacking cubes?\b|旅行收[纳納]袋/,'packing cubes','luggage organizers','packing cube organization','packing a carry on'],
    [/\b(?:t ?shirt|cotton tee)s?\b|t\s*恤/,'t shirt','cotton tee','t shirt styling','oversized tee outfits'],
    [/\bblenders?\b|[搅攪]拌[机機]|果汁[机機]/,'blender','smoothie blender','blender review','making fruit smoothies'],
    [/\bumbrellas?\b|雨[伞傘]/,'umbrella','rain umbrella','umbrella review','umbrella wind test'],
    [/\bwater bottles?\b|水[壶壺瓶杯]|保[温溫]杯/,'water bottle','refillable bottle','water bottle review','water bottle cleaning routine'],
    [/\bphone cases?\b|手[机機][壳殼]/,'phone case','phone cover','phone case review','phone case collection'],
    [/\btote bags?\b|托特包/,'tote bag','carryall tote','tote bag essentials','pack my work tote'],
    [/\bheadphones?\b|[头頭]戴式耳[机機]/,'headphones','over ear headphones','headphone review','headphones sound test'],
    [/\bearbuds?\b|[蓝藍]牙耳[机機]/,'earbuds','in ear headphones','earbud review','earbuds fit test']
  ];
  const text=value=>typeof value==='string'?value.slice(0,512).normalize('NFKC'):'';
  const privateText=/[@_:=<>]|\w+\.[a-z]{2,}\b|\b(?:token|secret|password|internal|email|api|private|confidential|bearer)\b/i;
  const noise=/^(?:set|of|and|with|pack|packs|boxes|pieces?|strands|women|men|letter|fc|id|item|default|blank|untitled|info|notes?|pcs?|x|to|oz|ml|in|inch|inches|cm|mm|kg|lb|lbs|psi|size|small|medium|large|xl|xxl|black|white|gray|grey|blue|green|red|pink|teal|purple|violet|brown|yellow|silver|gold|beige|one|two|three|four|five|six|seven|eight|nine|ten|twelve|new|hot|sale|gift|best|premium|brand|model|sku|asin|demo|sample|test|product|unknown|undefined|null)$/;
  function clean(raw){
    if(!raw||privateText.test(raw))return '';
    const words=raw.replace(/\d+(?:\.\d+)?\s*[×x]\s*\d+(?:\.\d+)?/gi,' ')
      .replace(/[,;|、].*$/,'').replace(/[-‐‑–—]/g,' ').trim().split(/\s+/);
    const terms=[];
    for(const word of words){
      const term=word.toLowerCase();
      if(/^(?:for|with|and|plus|of|by)$/.test(term)&&terms.length)break;
      if(term!=='3d'&&(!/^[a-z]{2,18}$/.test(term)||noise.test(term)))continue;
      if(/^[A-Z]{3,}$|[a-z][A-Z]/.test(word)&&!['led','usb','uv','rfid','pla','pvc'].includes(term))continue;
      if(!terms.includes(term))terms.push(term);
      if(terms.length===5)break;
    }
    return terms.join(' ');
  }
  function suggest({product,english,keywords}={}){
    const names=[text(english),text(product)], keys=text(keywords).split(/[;,，；、|\r\n]+/);
    const namesClean=names.map(clean);
    const terms=keys.map(clean).filter(Boolean);
    const title=namesClean.find(s=>s.includes(' '));
    for(const raw of title?names:[...names,keys[0]]){
      if(privateText.test(raw))continue;
      const item=vocabulary.find(([pattern])=>pattern.test(raw.toLowerCase().replace(/[-‐‑–—]/g,' ')));
      if(!item)continue;
      const [pattern,...phrases]=item;
      // 已有五组完整搜索词时保留原顺序。其他词组可加入一条商品自身的细分关键词。
      if(phrases.length===5)return phrases;
      const words=s=>s.replace(/s$/,'').split(' ');
      const existing=phrases.map(words);
      const exact=terms.find(s=>{
        const tokens=words(s);
        return tokens.length<=4&&pattern.test(s)&&!existing.some(group=>tokens.every(word=>group.includes(word)));
      });
      if(exact)phrases.splice(exact.includes(phrases[0])?0:1,0,exact);
      return phrases;
    }
    // 没有对应词条时，只保留与英文品名共享实词的搜索词。
    const anchor=title||terms.find(s=>s.includes(' '));
    if(!anchor)return [];
    const noun=anchor.split(' ').at(-1);
    const similar=terms.filter(s=>s!==anchor&&s.includes(' ')&&s.split(' ').includes(noun));
    const review=anchor.split(' ').slice(-4).join(' ')+' review';
    return [...new Set([anchor,...similar,review])].slice(0,3);
  }
  return {suggest};
})();
