// 根据品名和已有关键词识别商品。中英文只用于本地匹配，检索短语不含商品编号。
window.FCCreatorKeywords=(()=>{
  'use strict';
  // 商品词、同义表达或创作者常拍的具体动作。同类商品共用，不依赖目录顺序。
  const vocabulary=[
    [/\b(?:floating|wall) shel(?:f|ves)\b|[悬懸]浮置物架|壁[挂掛]置物架/,'floating shelves','wall shelf styling'],
    [/\b(?:window|privacy) film\b|[窗玻璃].*(?:[贴貼]膜|[隐隱]私膜)/,'window privacy film','window film installation'],
    [/\b(?:picture|photo|gallery wall) frames?\b|相框/,'picture frames','gallery wall frames'],
    [/\b(?:pillow|cushion) (?:covers?|cases?)\b|抱枕套|靠垫套|靠墊套/,'throw pillow covers','cushion covers'],
    [/\b(?:tension|curtain) rods?\b|窗[帘簾][杆桿]/,'curtain rod','tension rod installation'],
    [/\b(?:fake|artificial) ivy\b|仿真常春藤/,'artificial ivy','ivy wall decor'],
    [/\b(?:cat|pet) (?:water |drinking )?fountains?\b|[猫貓].*[饮飲]水[机機]/,'cat water fountain','pet fountain cleaning'],
    [/\b(?:cardboard|cat) (?:scratcher|scratching|scratch)\b|[猫貓]抓板/,'cat scratcher','cat scratching pad'],
    [/\bcat (?:window perch|hammock)\b|[猫貓](?:吊床|窗台)/,'cat window perch','cat window hammock'],
    [/\bcat (?:food )?bowls?\b|[猫貓]碗/,'cat bowls','raised cat bowl'],
    [/\blitter (?:trapping )?mats?\b|[猫貓]砂.*[垫墊]/,'cat litter mat','litter trapping mat'],
    [/\b(?:toiletry (?:bag|organizer)|dopp kit)s?\b|洗漱包|盥洗包/,'travel toiletry bag','dopp kit packing'],
    [/\b(?:travel bottles?|toiletry containers?)\b|旅行分[装裝]瓶/,'travel toiletry bottles','refillable travel bottles'],
    [/\b(?:garment (?:duffel|bag)|suit travel bag)\b|西[装裝].*袋/,'garment travel bag','garment duffel packing'],
    [/\bcrossbody\b|斜挎包|斜背包/,'crossbody bag','crossbody bag essentials'],
    [/\b(?:nail files?|emery boards?)\b|指甲[锉銼]/,'nail files','nail filing tutorial'],
    [/\btire (?:pressure )?(?:gauge|checker)\b|胎[压壓][计計]/,'tire pressure gauge','tire pressure check'],
    [/\btire (?:inflator|pump)\b|[车車胎].*充[气氣]泵/,'tire inflator','portable tire pump'],
    [/\b(?:auto(?:motive)?|car) trim (?:removal|tool)\b|[车車][内內][饰飾]拆卸/,'trim removal tools','car trim removal'],
    [/\b(?:truck|pickup) bed (?:storage |cargo )?net\b|[货貨]斗.*[网網]/,'truck bed cargo net','pickup bed net'],
    [/\blaminating (?:pouches|sheets)\b|塑封膜|[护護][贝貝]膜/,'laminating pouches','laminating sheets'],
    [/\blabel (?:maker|printer)s?\b|[标標][签籤簽](?:打印|列印)[机機]/,'label maker','thermal label printer'],
    [/\bcolou?red pencils?\b|彩色[铅鉛][笔筆]/,'colored pencils','colored pencil drawing'],
    [/\bcrochet (?:animal |starter )?(?:kit|set)\b|[钩鉤][针針].*(?:包|套[装裝])/,'crochet kit','beginner crochet kit'],
    [/\b(?:pla|3d printer) filament\b|3d\s*(?:打印|列印)[线線]材/,'3d printer filament','3d filament review'],
    [/\b(?:backpacks?|day ?packs?)\b|[双雙]肩包|後背包|背[包囊]/,'backpack','backpack essentials'],
    [/\btech pouch\b|[数數][码碼]收[纳納]包/,'tech pouch','cable organizer pouch'],
    [/\blaptop stand\b|[笔筆][记記][本型].*支架/,'laptop stand','laptop stand setup'],
    [/\bpacking cubes?\b|旅行收[纳納]袋/,'packing cubes','packing cube organization'],
    [/\b(?:t ?shirt|cotton tee)s?\b|t\s*恤/,'t shirt','t shirt styling'],
    [/\bblenders?\b|[搅攪]拌[机機]|果汁[机機]/,'blender','blender review'],
    [/\bumbrellas?\b|雨[伞傘]/,'umbrella','umbrella review'],
    [/\bwater bottles?\b|水[壶壺瓶杯]|保[温溫]杯/,'water bottle','water bottle review'],
    [/\bphone cases?\b|手[机機][壳殼]/,'phone case','phone case review'],
    [/\btote bags?\b|托特包/,'tote bag','tote bag essentials'],
    [/\bheadphones?\b|[头頭]戴式耳[机機]/,'headphones','headphone review'],
    [/\bearbuds?\b|[蓝藍]牙耳[机機]/,'earbuds','earbud review']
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
      const [pattern,base,related]=item;
      const distinct=s=>[base,related].every(phrase=>phrase.replace(/s$/,'')!==s.replace(/s$/,''));
      const exact=terms.find(s=>distinct(s)&&s.split(' ').length<=4&&pattern.test(s));
      const relevant=exact&&exact.includes(base)?[exact,base,related]:[base,exact,related];
      return relevant.filter(Boolean);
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
