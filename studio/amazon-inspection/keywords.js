// 每个表达式对应一个概念，不把商品名按空格拆成单个词。
const concepts = {
  category: [
    /(?:(?:travel|hiking|laptop|school)[ -])?backpacks?|(?:旅行|户外|戶外|双肩|雙肩)?背包|リュック(?:サック)?|バックパック/gi,
    /(?:travel[ -])?toiletry bags?|dopp kits?|洗漱包|洗面ポーチ/gi,
    /crossbody bags?|斜[挎跨]包|ショルダーバッグ/gi,
    /travel duffels?|garment bags?|旅行袋|旅行包|ボストンバッグ/gi,
    /(?:travel |squeeze |water |sports? )?bottles?|(?:旅行)?分[装裝]瓶|水瓶|水壶|水壺|ボトル|水筒/gi,
    /(?:coffee |travel )?(?:mugs?|tumblers?)|保温杯|保溫杯|马克杯|馬克杯|マグカップ/gi,
    /power banks?|充[电電][宝寶]|行動電源|モバイルバッテリー/gi,
    /(?:digital )?cameras?|相[机機]|カメラ/gi,
    /(?:wireless |bluetooth )?(?:earbuds?|headphones?|earphones?)|耳[机機]|イヤホン|ヘッドホン/gi,
    /(?:gaming |wireless )?(?:mouse|mice)|鼠[标標]|滑鼠|マウス/gi,
    /(?:mechanical |wireless )?keyboards?|[键鍵][盘盤]|キーボード/gi,
    /(?:smart)?phone cases?|手机壳|手機殼|スマホケース/gi,
    /(?:usb[ -]?c |wireless )?chargers?|充[电電]器/gi,
    /(?:usb[ -]?c |charging )?cables?|充[电電][线線]|ケーブル/gi,
    /(?:running |walking )?(?:shoes?|sneakers?)|跑鞋|[运運][动動]鞋|スニーカー/gi,
    /(?:t[ -]?)?shirts?|t恤衫?|衬衫|襯衫|シャツ/gi,
    /(?:boxer )?briefs|boxers|underwear|平角内裤|內褲|内裤|ボクサーパンツ/gi,
    /(?:floating[ -])?(?:wall[ -])?shel(?:f|ves)|(?:悬浮|壁[挂掛])?置物架|收[纳納]架|壁掛け棚/gi,
    /(?:window )?(?:privacy )?film|[贴貼]膜|窓フィルム/gi,
    /(?:picture|photo) frames?|相框|フォトフレーム/gi,
    /(?:throw )?(?:pillow|cushion) covers?|抱枕套|クッションカバー/gi,
    /(?:cat|pet) (?:water |drinking )?fountains?|猫饮水机|貓飲水機|猫用給水器/gi,
    /tire inflators?|air compressors?|充[气氣]泵|空気入れ/gi,
    /(?:thermal )?label (?:makers?|printers?)|标签打印机|標籤列印機|ラベルプリンター/gi
  ],
  material: [
    /(?:ripstop )?nylon|尼[龙龍]|ナイロン/gi, /(?:genuine )?leather|真皮|本革|革製/gi,
    /(?:pu|synthetic|vegan|faux) leather|人造革|合成皮革/gi,
    /polyester|聚酯纤维|聚酯纖維|涤纶|滌綸|ポリエステル/gi,
    /(?:organic )?cotton|(?:纯|純)?棉|コットン/gi, /canvas|帆布|キャンバス/gi,
    /(?:food[ -]grade )?silicone|硅胶|矽膠|シリコン/gi,
    /stainless[ -]steel|不[锈鏽][钢鋼]|ステンレス/gi,
    /(?:solid )?wood(?:en)?|实木|木质|實木|木質|木製/gi, /plastic|塑料|塑膠|プラスチック/gi
  ],
  color: [/black|黑色?|黒色?|ブラック/gi, /white|白色?|ホワイト/gi, /red|[红紅]色?|赤色?|レッド/gi,
    /blue|[蓝藍]色?|青色?|ブルー/gi, /green|[绿綠]色?|緑色?|グリーン/gi, /gr[ae]y|灰色|グレー/gi],
  feature: [
    /water[ -]resistant|water[ -]repellent|防[泼潑]水|撥水|防滴/gi, /waterproof|防水/gi,
    /laptop (?:compartment|sleeve|pocket)|[电電][脑腦]隔[层層]|パソコン収納/gi,
    /rfid(?:[ -]blocking)?|防盗刷|防盜刷/gi, /foldable|可折[叠疊]|折りたたみ/gi,
    /noise[ -]cancell?ing|降噪|ノイズキャンセリング/gi, /bluetooth|[蓝藍]牙/gi,
    /wireless|[无無][线線]|ワイヤレス/gi, /lightweight|[轻輕]量|軽量/gi
  ],
  audience: [/women(?:['’]s)?|ladies|女士|女性|レディース/gi, /men(?:['’]s)?|男士|男性|メンズ/gi,
    /kids?(?:['’]s)?|children(?:['’]s)?|[儿兒]童|子供/gi, /adults?|成人|大人/gi]
};

const units = [
  ['volume',1000,/lit(?:er|re)s?|l|升|公升|リットル/gi],
  ['volume',1,/ml|millilit(?:er|re)s?|毫升|ミリリットル/gi],
  ['mass',1000,/kg|kilograms?|公斤|千克/gi], ['mass',1,/g|grams?|克/gi],
  ['length',1,/mm|毫米/gi], ['length',10,/cm|厘米|公分/gi],
  ['length',25.4,/inches|inch|in(?!\s+\d)|英[寸吋]|インチ|["″]/gi],
  ['power',1,/w|watts?|瓦/gi], ['voltage',1,/v|volts?|伏/gi],
  ['battery',1,/mah|毫安[时時]/gi], ['count',1,/packs?|pcs|pieces?|件套|个装|個裝|個入り/gi]
].map(([kind,scale,unit]) => [kind,scale,new RegExp(
  '(?<![a-z0-9.])(\\d{1,7}(?:\\.\\d{1,6})?(?:\\s*[×x]\\s*\\d{1,7}(?:\\.\\d{1,6})?){0,2})\\s*-?\\s*(?:'+unit.source+')(?![a-z])','gi')]);

const axes = [
  /\bwidth\b|\bwide\b|[宽寬幅]/, /\bdepth\b|\bdeep\b|深|奥行/,
  /\bheight\b|\btall\b|\bhigh\b|高/, /\blength\b|\blong\b|[长長]/, /\bdiameter\b|直[径徑]/
];
function measureAxis(left,right) {
  // 只识别紧邻当前数值的尺寸名称，避免把同一句中的宽和深混在一起。
  const before = left.match(/[a-z\u3040-\u9fff]+[:\s]*$/)?.[0] || '';
  const after = right.match(/^\s*[a-z\u3040-\u9fff]+/)?.[0] || '';
  return axes.find(axis=>axis.test(after)) || axes.find(axis=>axis.test(before));
}
const clean = value => typeof value === 'string' ? value.trim() : '';
// 等长替换，方便从原文截取全角数字和连字符。
const fold = text => text.replace(/[！-～]/g,c => String.fromCharCode(c.charCodeAt(0)-65248)).replace(/[‐‑–—]/g,'-').replace(/[A-Z]/g,c=>c.toLowerCase());
const edge = /[a-z]/i;
const qualifier = /\b(?:no|not|never|without|unlike|compatible with|fits?|holds?|designed for|supports?|available in|accessories for|instead of|to display|accessories|optional)\b|不含|不是|非|不支持|[适適]配|兼容|相容|可容[纳納]|[适適]用|不[带帶]|同梱/;
const accessory = /^\s*(?:-?free\b|not included|(?:trim|strap|zipper|lining|holder|pocket|sleeve|cover|protector|case|accessor|pouch|adapter|bracket|compartment|cable|belt|loop|handle|base|buckle)|配件|口袋|肩[带帶]|[内內]衬|では|非対応|用|対応|専用)/;

// 未收录品类沿用标题里的短语，不为陌生商品猜测类目。
function heading(text,brand) {
  const value = brand && fold(text).startsWith(fold(brand)+' ') ? text.slice(brand.length).trim() : text;
  const phrase = value.split(/[\d０-９,，;；:：|•。!?、\n]|\s+(?:with|for|and|by|includes?|compatible)\s+/i)[0].trim();
  const words = [...phrase.matchAll(/[\p{L}\d][\p{L}\d'’-]*/gu)];
  if (!words.length || !/\p{L}{2}/u.test(phrase) || phrase.length>100) return '';
  return phrase.slice(words.at(-3)?.index ?? words[0].index);
}

function extract(text,brand,phrase,vocabulary=concepts) {
  const normalized = fold(text);
  const candidates = [];
  function add(start,raw,kind,key) {
    const end = start+raw.length;
    if ((edge.test(raw[0]) && edge.test(normalized[start-1]||'')) ||
        (edge.test(raw.at(-1)) && edge.test(normalized[end]||''))) return;
    candidates.push({kind,key,start,end,term:text.slice(start,end)});
  }
  for (const [kind,patterns] of Object.entries(vocabulary)) {
    for (const pattern of patterns) {
      for (const found of normalized.matchAll(pattern)) add(found.index,found[0],kind,pattern.source);
    }
  }
  // 连接符两侧都带英寸符号时，按完整尺寸组核对，避免把宽和长当成两个孤立数值。
  for (const found of normalized.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)\s*(?:["″]|in(?:ch(?:es)?)?)\s*[x×]\s*(\d+(?:\.\d+)?)\s*(?:["″]|in(?:ch(?:es)?)?)(?![a-z])/g)){
    add(found.index,found[0],'length',found.slice(1).map(n=>Number((Number(n)*25.4).toPrecision(10))).join('×'));
  }
  for (const [kind,scale,pattern] of units) {
    for (const found of normalized.matchAll(pattern)) {
      const key = found[1].split(/[x×]/).map(v=>Number((Number(v)*scale).toPrecision(10))).join('×');
      add(found.index,found[0],kind,key);
    }
  }
  for (const found of normalized.matchAll(/\b(?:set|pack) of (\d+)\b/g)) add(found.index,found[0],'count',found[1]);
  for (const [kind,word] of [['brand',brand],['phrase',phrase]]) {
    if (!word) continue;
    const key = fold(word), index = normalized.indexOf(key);
    if (index >= 0) add(index,key,kind,key);
  }
  // 同一起点优先保留长短语；配件、否定和兼容性描述只留给人工复核。
  candidates.sort((a,b)=>a.start-b.start || b.end-a.end);
  let until = 0;
  const out = [];
  for (const candidate of candidates) {
    const {start,end,kind} = candidate;
    if (start < until) continue;
    until = end;
    const left = normalized.slice(Math.max(0,start-50),start).split(/[，,;。；、\n•]|\.(?!\d)/).at(-1);
    const right = normalized.slice(end,end+26);
    const indirect = qualifier.test(left) || accessory.test(right) ||
      (!['audience','feature'].includes(kind) && /\b(?:for|includes?(?!\s+(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)))\b/.test(left)) ||
      /^(?:\s*(?:water )?(?:bottles?|laptops?|tablets?|backpacks?|ボトル|水瓶|背包))?\s*(?:holder|pocket|slot|cover|case|liner|対応|専用|用|收纳袋|口袋|水袋|保护套)/.test(right) ||
      (kind==='length' && /^\s*(?:laptop|tablet|笔记本|ノートパソコン)/.test(right));
    let from = Math.max(0,start-42), to = end+52;
    if (/[\uDC00-\uDFFF]/.test(text[from])) from--;
    if (/[\uDC00-\uDFFF]/.test(text[to])) to++;
    const snippet = text.length<=110 ? text : text.slice(from,to);
    const axis = kind==='length' ? measureAxis(left,right) : undefined;
    out.push({...candidate,indirect,snippet,axis});
  }
  return out;
}

function judge(item,known,basis,locale) {
  const say = (cn,tw,en) => locale.startsWith('en') ? en : locale === 'zh-Hant' ? tw : cn;
  const label = basis === 'reference' ? say('商品资料','商品資料','product reference') : say('标题','標題','listing title');
  const {term,field,snippet,kind,key} = item;
  const verdict = (verdict,reason) => ({term,field,snippet,verdict,reason});
  if (basis==='none' || (basis==='title' && field==='title')) {
    return verdict('review',say('缺少可对照的资料。','缺少可對照的資料。','No separate evidence to compare.'));
  }
  if (item.indirect) return verdict('review', say('核对是否仅为配件、适配或限定说明。','核對是否僅為配件、適配或限定說明。','Check for accessory, compatibility or qualifying language.'));
  const peers = known.filter(k=>k.kind===kind && !k.indirect && (!k.axis || !item.axis || k.axis===item.axis));
  const same = peers.find(k=>k.key===key);
  if (same) {
    const value = same.term;
    return verdict('match',say('与'+label+'中的「'+value+'」一致。','與'+label+'中的「'+value+'」一致。','Matches the '+label+' “'+value+'”.'));
  }
  // 单个未注明方向的尺寸不能与另一方向的尺寸判冲突。
  if (kind==='length' && (!item.axis || !peers.some(k=>k.axis===item.axis))) {
    return verdict('review',say('请对照相同方向的尺寸。','請對照相同方向的尺寸。','Check the same dimension, such as width or depth.'));
  }
  if (peers.length===1 && !['feature','audience','brand','phrase'].includes(kind)) {
    const value = peers[0].term;
    return verdict('conflict',say('与'+label+'中的「'+value+'」不一致。','與'+label+'中的「'+value+'」不一致。','Differs from the '+label+' “'+value+'”.'));
  }
  return verdict('review',say(label+'未能印证此项，需核对。',label+'未能印證此項，需核對。','Check this claim against the '+label+'.'));
}

function primary(text,brand) {
  const base = extract(text,brand);
  const phrase = base.some(item=>item.kind==='category') ? '' : heading(text,brand);
  const terms = phrase ? extract(text,brand,phrase) : base;
  const seen = new Set();
  return terms.filter(({kind,key,axis,indirect})=>{
    const id = [kind,key,axis,indirect].join('|');
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export function extractTitleTerms(title,brand='') {
  return primary(clean(title),clean(brand)).filter(item=>item.kind!=='brand').map(item=>item.term);
}

// 只在查询当前详情时扩展展示词，不改变风险记录使用的属性和判定规则。
const listingConcepts={
  ...concepts,
  material:[...concepts.material,/vinyl|乙烯基|乙烯樹脂|ビニール/gi,/aluminium|aluminum|铝合金|鋁合金|アルミ/gi],
  feature:[...concepts.feature,/static[ -]cling|静电吸附|靜電吸附/gi,/non[ -]adhesive|无胶|無膠/gi,
    /reusable|可重复使用|可重複使用/gi,/UV[ -](?:blocking|protection)|防紫外线|防紫外線/gi,
    /heat control|隔热|隔熱/gi,/adjustable|可调节|可調節/gi,/removable|可拆卸/gi]
};

export function listingKeywords({title,brand,bullets=[],description}={}) {
  title=clean(title);
  brand=clean(brand);
  const result=[],seen=new Set();
  const add=({term,key,kind})=>{
    const id=kind+':'+key;
    if(!term||term.length>42||result.length>=10||seen.has(id)||fold(term)===fold(brand))return;
    if(result.some(existing=>fold(existing).includes(fold(term))))return;
    seen.add(id);
    result.push(term);
  };
  const read=value=>extract(clean(value),brand,'',listingConcepts);
  const terms=read(title);
  const direct=terms.filter(item=>!item.indirect&&item.kind!=='brand');
  // 保留标题中的商品短语，跳过开头的品牌、容量和结尾的规格，不切掉 3D 等型号。
  let start=0;
  for(const item of terms){
    if(title.slice(start,item.start).trim()||item.kind in listingConcepts)break;
    start=item.end;
  }
  const dimension=terms.find(item=>item.start>=start&&!(item.kind in listingConcepts));
  const [first,extra]=title.slice(start,dimension?.start).split(/[,，;；|•。!?、\n]|\s+[-–—]\s+/);
  const lead=first.split(/\s+(?:with|for|by|includes?|compatible|available|without|and)\s+/i)[0].trim();
  const phrase=lead.split(/\s+/).length<=4?lead:heading(lead,brand);
  const usable=value=>/\p{L}{2}/u.test(value)&&!qualifier.test(fold(value))&&
    !/\b(?:strap|holder|accessory|liner|pocket|compatible|available)s?\b/i.test(value)&&!read(value).some(t=>t.indirect);
  const category=direct.find(item=>item.kind==='category');
  // “Shoe Rack” 等短语中，已知单词 Shoe 只是修饰词，保留完整名称。
  const compound=category&&phrase.startsWith(category.term+' ')&&read(phrase).length===1;
  if((!category||compound)&&usable(phrase)){
    add({term:phrase,kind:'phrase',key:fold(phrase)});
  }else if(category)add(category);
  const secondary=clean(extra);
  if(secondary&&/\s/.test(secondary)&&usable(secondary)&&!read(secondary).length){
    add({term:secondary,kind:'phrase',key:fold(secondary)});
  }
  for(const item of direct)if(item.kind!=='category')add(item);
  // 正文可能同时介绍多个规格，仅补充直接描述的功能和未在标题中明确的材质。
  const hasMaterial=direct.some(item=>item.kind==='material');
  for(const field of [...[bullets].flat(),description]){
    if(result.length>=10)break;
    for(const item of read(field)){
      if(!item.indirect&&(item.kind==='feature'||(!hasMaterial&&item.kind==='material')))add(item);
    }
  }
  return result;
}

export function reviewKeywords({title,bullets=[],description='',brand='',reference='',locale='zh-Hans'}={}) {
  const source = clean(reference) || clean(title);
  const basis = clean(reference) ? 'reference' : source ? 'title' : 'none';
  brand = clean(brand);
  const known = primary(source,brand);
  const phrase = known.find(item=>item.kind==='phrase')?.term;
  const fields = [['title',title],...[bullets].flat().map(value=>['bullets',value]),['description',description]];
  const items = [], seen = new Set();
  let compared = false;
  for (const [field,value] of fields) {
    if (field==='title' && basis==='title') continue;
    const terms = field==='title' ? primary(clean(value),brand) : extract(clean(value),brand,phrase);
    for (const item of terms) {
      const result = judge({...item,field},known,basis,locale);
      // 品牌相同不能单独证明商品或规格一致。
      if (item.kind!=='brand' && result.verdict!=='review') compared = true;
      const id = [field,item.kind,item.key,item.axis,result.verdict].join('|');
      if (!seen.has(id)) { items.push(result); seen.add(id); }
    }
  }
  // 标题与正文没有可比证据时仍给出待核短语，不能让标题自证。
  if (!compared && basis==='title') {
    for (const item of known) items.push(judge({...item,field:'title'},known,basis,locale));
  }
  const priority = ['conflict','review','match'];
  items.sort((a,b)=>priority.indexOf(a.verdict)-priority.indexOf(b.verdict));
  const status = !compared ? 'unknown' : items[0].verdict==='match' ? 'aligned' : items[0].verdict;
  return {status,basis,items};
}
