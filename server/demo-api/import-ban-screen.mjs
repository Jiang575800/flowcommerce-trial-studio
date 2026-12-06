import {openMarketDatabase} from './market-product.mjs';
import {fetchOfficialDocument} from './legal-fetch.mjs';
import {RequestError,check,record} from './shared.mjs';

const checkedAt = '2026-12-06';
const rules = Object.freeze({
  US: {title:'猫狗皮毛及含该皮毛商品的商业进口禁令', authority:'19 U.S.C. § 1308(a)–(b)', url:'https://uscode.house.gov/us/usc/119-136/t19/s1308/', kind:'prohibition', anchors:[/dog or cat fur product/i,/import into/i]},
  GB: {title:'猫狗皮毛制品商业进口限制', authority:'HMRC 英国商业行李限制指引（仅本条核实范围）', url:'https://www.gov.uk/guidance/restricted-goods-merchandise-in-baggage', kind:'prohibition', anchors:[/cat and dog fur/i,/prohibited unless the goods are of a non-commercial nature/i]},
  DE: {title:'猫狗皮毛及含该皮毛商品的普通商业进口禁令', authority:'欧盟条例 (EC) 1523/2007 第 2–4 条；德国适用的欧盟规定', url:'https://eur-lex.europa.eu/eli/reg/2007/1523', kind:'prohibition', anchors:[/cat and dog fur/i,/(?:shall be prohibited|bans the placing on the market and the import to)/i], alternate:['https://food.ec.europa.eu/animals/animal-welfare/protecting-welfare-dogs-and-cats/cat-and-dog-fur_en']},
  AU: {title:'猫狗皮毛制品未经许可且未出示许可不得进口', authority:'Customs (Prohibited Imports) Regulations 1956, reg. 4W(2)–(3)', url:'https://www.legislation.gov.au/F1996B03651/2026-11-30/2026-11-30/text/original/epub/OEBPS/document_1/document_1.html', kind:'conditional_prohibition', anchors:[/importation into australia of cat fur/i,/permission is produced/i]},
  JP: {title:'土壤及附着土壤的植物进口禁令', authority:'日本农林水产省植物防疫所进口禁止品指引', url:'https://www.maff.go.jp/pps/j/introduction/english.html', kind:'prohibition', anchors:[/items whose import is prohibited in japan/i,/plants attached with soil/i]},
});
const cache = new Map();
const pending = new Map();
const normalize = value => String(value || '').replace(/\s+/g,' ').trim();

async function lookup(country, fetcher) {
  const rule=rules[country];
  const urls=[rule.url,...(rule.alternate??[])];
  const receipts=await Promise.all(urls.map(url=>fetcher(url,{timeoutMs:7000,maxBytes:2_097_152})));
  const proper=receipts.find(r=>{
    try {
      return r.status==='readable' && urls.some(u=>new URL(u).hostname===new URL(r.url).hostname) && rule.anchors.every(p=>p.test(normalize(r.text)));
    } catch { return false; }
  });
  if (proper) return {status:'official_text_confirmed',url:proper.url,checkedAt:proper.retrievedAt,sha256:proper.sha256};
  return {status:'official_text_not_confirmed',url:rule.url,checkedAt:new Date().toISOString(),
    code:receipts.find(r=>r.error)?.error?.code??'IMPORT_RULE_PASSAGE_NOT_FOUND'};
}
async function namedSource(country, fetcher) {
  if(fetcher!==fetchOfficialDocument)return lookup(country,fetcher);
  const saved=cache.get(country);
  if(saved&&saved.until>Date.now())return saved.source;
  if(!pending.has(country))pending.set(country,lookup(country,fetcher).then(source=>{
    cache.set(country,{source,until:Date.now()+(source.status==='official_text_confirmed'?300_000:15_000)});
    return source;
  }).finally(()=>pending.delete(country)));
  return pending.get(country);
}

const furTypes=new Set(['皮毛','法条定义包含的皮革']);
const species=new Set(['家猫','家犬']);
const furMention=/\b(?:cat|dog)\s+(?:fur|pelt|hide)\b|猫皮毛|狗皮毛/i;
const soilMention=/\b(?:potting soil|garden soil|topsoil|plants? with soil)\b|种植土|盆栽土|附土植物/i;
const soilTool=/\b(?:meter|tester|test kit|sensor|probe|scoop|shovel|sieve)\b/i;
export function importBanStatus(country, facts={}, title='') {
  if(country==='JP') {
    if(facts.土壤===true||facts.随附土壤===true) return facts.特殊进口许可===false?'excluded':'needs_review';
    return (facts.土壤!==false || facts.随附土壤!==false)&&soilMention.test(title)&&!soilTool.test(title)?'needs_review':'not_flagged';
  }
  const kind=facts.材料类型;
  if(!furTypes.has(kind))return !kind&&furMention.test(title)?'needs_review':'not_flagged';
  if(!facts.材料物种)return 'needs_review';
  if(!species.has(facts.材料物种))return 'not_flagged';
  if(country==='AU')return facts.许可证有效且出示===false?'excluded':facts.许可证有效且出示===true?'not_flagged':'needs_review';
  if(facts.用途!=='商业销售')return 'needs_review';
  if(country==='DE'&&facts.教育或标本例外!==false)return 'needs_review';
  return 'excluded';
}
function parseFacts(s) {
  try { const v=JSON.parse(s);return record(v)?v:{}; } catch { return {}; }
}
function hasTable(db,name) {
  return !!db.prepare("select 1 from sqlite_master where type='table' and name=?").get(name);
}
function readProducts(db,country,includeDemo) {
  const products=db.prepare('select asin,title from market_products order by id').all();
  const verified=new Map();
  if(hasTable(db,'market_verified_import_facts')) {
    for(const row of db.prepare("select asin,attributes_json,evidence_url from market_verified_import_facts where country=? and attribute_source='verified'").all(country)) {
      if(/^https:\/\//i.test(row.evidence_url))verified.set(row.asin,parseFacts(row.attributes_json));
    }
  }
  const demo=new Map();
  if(includeDemo&&hasTable(db,'market_legal_demo_attributes')) {
    for(const row of db.prepare("select asin,attributes_json from market_legal_demo_attributes where attribute_source='simulation'").all())demo.set(row.asin,parseFacts(row.attributes_json));
  }
  return {products,verified,demo};
}

export async function importBanScreen(input,{fetcher=fetchOfficialDocument,readData,onlineEnabled=true}={}) {
  check(record(input)&&Object.keys(input).every(key=>['country','includeDemo','page','pageSize'].includes(key)),'请求只接受国家、演示开关和分页。');
  const country=typeof input.country==='string'?input.country.toUpperCase():'';
  if(!Object.hasOwn(rules,country))throw new RequestError(422,'IMPORT_BAN_COUNTRY_NOT_SUPPORTED','当前仅支持美国、英国、德国、澳大利亚和日本。');
  const {includeDemo=false,page=1,pageSize=10}=input;
  check(typeof includeDemo==='boolean'&&Number.isSafeInteger(page)&&page>=1&&page<=10000&&Number.isSafeInteger(pageSize)&&pageSize>=1&&pageSize<=50,'演示开关或分页参数无效。');
  let source=onlineEnabled?await namedSource(country,fetcher):{status:'online_lookup_disabled',code:'LEGAL_RESEARCH_DISABLED',url:rules[country].url};
  // The source was reviewed on the date shown. During this short window, a transport
  // failure may use that version; an accessible page with a missing passage may not.
  if (source.status==='official_text_not_confirmed' && source.code==='LEGAL_FETCH_FAILED' &&
      Date.now()>=Date.parse('2026-12-06T10:11:00Z') && Date.now()<Date.parse('2026-12-07T10:11:00Z')) {
    source={...source,status:'using_preverified_rule',verifiedAsOf:checkedAt};
  }
  const applied=['official_text_confirmed','using_preverified_rule'].includes(source.status);
  let data;
  if(readData)data=readData(country,includeDemo);
  else {
    const {db}=openMarketDatabase('historical');
    try{data=readProducts(db,country,includeDemo)}finally{db.close()}
  }
  const {products,verified,demo}=data, candidates=[],excluded=[],reasonCounts={needsReview:0,withoutVerifiedFacts:0,verifiedProducts:0};
  const demoCounts={assessed:0,wouldExclude:0,needsReview:0,notFlagged:0};
  for(const p of products){
    const v=verified.get(p.asin);
    if(v)reasonCounts.verifiedProducts++;else reasonCounts.withoutVerifiedFacts++;
    const status=applied?importBanStatus(country,v,p.title):'not_applied';
    if(status==='excluded'&&v)excluded.push(p.asin);
    else {
      if(status==='needs_review')reasonCounts.needsReview++;
      candidates.push({asin:p.asin,title:p.title,status});
    }
    if(demo.has(p.asin)){
      const f=demo.get(p.asin);
      // Demo profiles intentionally approximate the ordinary commercial-use path.
      const state=importBanStatus(country,country==='DE'?{教育或标本例外:false,...f}:f,p.title);
      demoCounts.assessed++;demoCounts[state==='excluded'?'wouldExclude':state==='needs_review'?'needsReview':'notFlagged']++;
    }
  }
  return {country,scope:'one_registered_import_rule_not_a_complete_country_clearance',rule:{id:country+'-import-ban-v1',title:rules[country].title,
     kind:rules[country].kind,authority:rules[country].authority,officialUrl:rules[country].url,registeredReviewDate:checkedAt,source},
    screening:{status:applied?'applied':'not_applied',scannedCount:products.length,excludedCount:applied?excluded.length:null,
      notExcludedCount:applied?candidates.length:null,needsReviewCount:applied?reasonCounts.needsReview:null,...reasonCounts,
      excludedAsins:excluded,candidatePage:applied?{page,pageSize,total:candidates.length,items:candidates.slice((page-1)*pageSize,page*pageSize)}:null},
    ...(includeDemo?{demo:{attributeSource:'simulation',appliedToRealProducts:false,ruleSourceStatus:source.status,...demoCounts}}:{})};
}
