import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {check, hasText, record, unique} from './shared.mjs';
import {RequestError} from './shared.mjs';
import {getLegalStore} from './legal-store.mjs';
import {validateCountry,validateDynamicProduct,screenWithRulePack,rulePackMetadata} from './legal-rule-engine.mjs';

const ruleDirectory = new URL('./法规初筛离线样例/', import.meta.url);
const documents = Object.fromEntries([
  ['CN', '中国出口规则.json'], ['US', '美国进口规则.json'], ['JP', '日本进口规则.json'],
].map(([country, file]) => [country, JSON.parse(readFileSync(new URL(file, ruleDirectory), 'utf8'))]));
const countryNames = {US: '美国', JP: '日本'};
const allowedAttributes = new Set(Object.values(documents).flatMap((document) => document.规则.flatMap((rule) => Object.keys(rule.商品条件))));
const productKeys = new Set(['productId', 'title', 'category', 'attributes', 'attributeSource']);
const unknownValue = /未知|不明|不详|待核|待确认|不确定|未核实|未提供|unknown|unsure|pending/i;
const labels = {
  excluded: '命中当前离线明确禁止案例，从推荐候选排除',
  needs_review: '必要属性、许可或检疫条件待核，暂不进入推荐',
  not_flagged: documents.CN.未命中含义,
};

// 这些词只召回对应案例，不能用于认定条款中的商品事实。
const recall = {
  'CN-EXP-CHARCOAL': /木炭|竹炭|果壳炭|果核炭|机制炭|椰壳炭|烧烤炭|\bcharcoal\b/i,
  'CN-EXP-LICENSE': /出口.*许可|出口目录|export.*licen[cs]e/i,
  'US-IMP-DOG-CAT-FUR': /皮毛|真皮|猫皮|狗皮|犬皮|人造毛|\bfur\b/i,
  'JP-IMP-IPR': /侵权|假冒|仿牌|counterfeit|授权.*(?:未知|不明|缺)/i,
  'JP-IMP-ANIMAL-QUARANTINE': /猪肉|牛肉|鸡肉|羊肉|香肠|\b(?:pork|beef|sausage|meat)\b/i,
};

function plainObject(value) {
  return record(value) && [Object.prototype, null].includes(Object.getPrototypeOf(value));
}

function checkMarket(market) {
  validateCountry(market);
  check(market !== 'CN', '起运国固定为CN，请提供其他目的国。');
}

function dynamicPack(market,version,store=getLegalStore()) {
  const pack=store.getRulePack(version);
  if(pack.market!==market || pack.origin!=='CN') throw new RequestError(409,'LEGAL_RULE_PACK_SCOPE_MISMATCH','法规版本的起运国或目的国与本次请求不一致。');
  return pack;
}
function checkVersion(market,version) {
  if(version!==undefined && !version.startsWith('online-') && version!==legalMetadata(market).version)
    throw new RequestError(409,'LEGAL_RULE_VERSION_MISMATCH','法规版本已改变，请重新筛选。');
}
function validateUnconfigured(product) {
  check(plainObject(product) && Object.keys(product).every(key=>productKeys.has(key)),'商品包含未支持的字段。');
  checkText(product.productId,128,'商品编号');checkText(product.title,2000,'商品标题');
  if(product.category!==undefined)checkText(product.category,200,'商品类别');
  check(product.attributes===undefined || plainObject(product.attributes),'商品属性须为对象。');
  check(Object.keys(product.attributes ?? {}).length<=128,'商品属性最多128项。');
  for(const [field,value] of Object.entries(product.attributes ?? {})){
    checkText(field,100,'属性名');
    check(!['__proto__','constructor','prototype'].includes(field) && (value===null || typeof value==='boolean' || (typeof value==='number' && Number.isFinite(value)) || (typeof value==='string' && value.length<=300)),'商品属性须为有限数值、布尔值、短文本或null。');
  }
  check(product.attributeSource===undefined || ['simulation','provided','unknown'].includes(product.attributeSource),'商品属性来源无效。');
}
export function validateLegalProduct(product,market,ruleVersion,options={}) {
  checkMarket(market);check(ruleVersion===undefined || typeof ruleVersion==='string','法规版本须为文本。');
  if(ruleVersion?.startsWith('online-'))return validateDynamicProduct(product,dynamicPack(market,ruleVersion,options.store));
  checkVersion(market,ruleVersion);
  return countryNames[market]?validateProduct(product):validateUnconfigured(product);
}

function checkText(value, maximum, label) {
  check(hasText(value) && value.length <= maximum, `${label}须为非空文本且不超过${maximum}字符。`);
}

function validateProduct(product) {
  check(plainObject(product), '商品须为对象。');
  check(Object.keys(product).every((key) => productKeys.has(key)), '商品包含未知字段，请使用约定字段名。');
  checkText(product.productId, 128, '商品编号');
  checkText(product.title, 2000, '商品标题');
  if (product.category !== undefined) checkText(product.category, 200, '商品类别');
  const attributes = product.attributes === undefined ? {} : product.attributes;
  check(plainObject(attributes), '商品属性须为对象，未知属性值请使用 null。');
  for (const [field, value] of Object.entries(attributes)) {
    check(allowedAttributes.has(field), `不支持的商品属性：${field}。请使用离线规则的中文属性名。`);
    if (value !== null) checkText(value, 300, `属性「${field}」`);
  }
  const attributeSource = product.attributeSource ?? 'unknown';
  check(product.attributeSource !== null && ['simulation', 'provided', 'unknown'].includes(attributeSource), '属性来源仅支持 simulation、provided 或 unknown。');
  return {attributes: Object.fromEntries(Object.entries(attributes).map(([field, value]) => [field, value?.trim() ?? null])), attributeSource};
}

function rulesFor(market) {
  return [...documents.CN.规则.filter((rule) => rule.适用目的国.includes(countryNames[market])), ...documents[market].规则];
}

const known = (value) => typeof value === 'string' && !unknownValue.test(value);
const matches = (value, condition) => Array.isArray(condition) ? condition.includes(value) : value === condition;
const review = (missingAttributes, reason) => ({status: 'needs_review', missingAttributes, reason, matched: false});
const outside = (reason) => ({status: 'not_flagged', missingAttributes: [], reason, matched: false});
const matched = (rule) => ({status: rule.类型 === '明确禁止' ? 'excluded' : 'needs_review', missingAttributes: [], reason: rule.命中动作, matched: true});

function charcoal(rule, attributes) {
  const conditions = rule.商品条件;
  const type = attributes.商品类型;
  const material = attributes.原料;
  const process = attributes.工艺;
  const explicitException = rule.不适用范围.includes(type);
  const nonCharcoalType = known(type) && type !== conditions.商品类型 && !/炭/.test(type);
  const materialException = known(material) && /^(?:竹|竹材|竹子|椰壳|果壳|果核)$/.test(material);
  const processException = known(process) && /^(?:机制成型|机制加工|机制)$/.test(process);
  // 竹、果壳、果核是原料例外；机制炭是工艺例外，允许使用非竹木材。
  const incompatibleMaterial = explicitException && type !== '机制炭' && material === conditions.原料;
  const incompatibleProcess = (explicitException || nonCharcoalType) && material === conditions.原料 && process === conditions.工艺;
  if (incompatibleMaterial || incompatibleProcess) return review(['商品类型', '原料', '工艺'], '商品类型与原料或烧制工艺事实冲突，须核对结构化证据；未知工艺不能消解已知原料冲突。');
  if (explicitException || materialException || processException) return outside(`结构化属性符合已收录例外：${rule.不适用范围.join('、')}。`);
  if (nonCharcoalType) {
    return outside('结构化商品类型不属于当前木炭案例。');
  }
  const missingAttributes = Object.keys(conditions).filter((field) => !matches(attributes[field], conditions[field]));
  return missingAttributes.length ? review(missingAttributes, rule.缺少必要属性时) : matched(rule);
}

function fur(rule, attributes) {
  const conditions = rule.商品条件;
  const material = attributes.材料类型;
  const species = attributes.材料物种;
  // 仅辨认明确不属于皮毛的常见材料，不据此新增法规或推断全面准入。
  const nonFurMaterial = ['棉布', '塑料', '硅胶', '陶瓷'].includes(material) || /^(?:聚酯)?人造毛$/.test(material ?? '');
  if (nonFurMaterial) {
    if (matches(species, conditions.材料物种)) return review(['材料类型', '材料物种'], '非皮毛材料与猫狗材料物种互相冲突，须核实实际组成。');
    return outside('结构化材料明确不属于皮毛，或属于原规则已列明的人造毛例外。');
  }
  // 名称白名单仅识别明确的其他物种；陌生名称或错字不能充当“不是猫狗”的事实。
  if (['牛', '羊', '山羊', '绵羊', '兔', '狐狸', '水貂', '貉', '鹿'].includes(species)) {
    return outside('结构化材料物种不是当前规则列明的家猫或家犬。');
  }
  const missingAttributes = Object.keys(conditions).filter((field) => !matches(attributes[field], conditions[field]));
  return missingAttributes.length ? review(missingAttributes, rule.缺少必要属性时) : matched(rule);
}

function intellectualProperty(rule, attributes) {
  const field = Object.keys(rule.商品条件)[0];
  if (matches(attributes[field], rule.商品条件[field])) return matched(rule);
  if (rule.不适用范围.includes(attributes[field])) return outside('结构化侵权状态符合原规则列明的不适用范围。');
  return review([field], rule.缺少必要属性时);
}

function conditional(rule, attributes, scopeField, stateField, satisfied, outOfScope) {
  if (outOfScope.includes(attributes[scopeField])) return outside('结构化适用性已明确不属于当前附条件限制案例。');
  const scopeMatches = matches(attributes[scopeField], rule.商品条件[scopeField]);
  if (scopeMatches && matches(attributes[stateField], rule.商品条件[stateField])) return matched(rule);
  if (scopeMatches && attributes[stateField] === satisfied) return outside('已提供当前条件满足的结构化事实；仅表示未命中本案例，其他要求仍须核实。');
  const missingAttributes = [];
  if (!scopeMatches) missingAttributes.push(scopeField);
  if (![satisfied, rule.商品条件[stateField]].includes(attributes[stateField])) missingAttributes.push(stateField);
  return review(missingAttributes, rule.缺少必要属性时);
}

const evaluators = {
  'CN-EXP-CHARCOAL': charcoal,
  'US-IMP-DOG-CAT-FUR': fur,
  'JP-IMP-IPR': intellectualProperty,
  'CN-EXP-LICENSE': (rule, attributes) => conditional(rule, attributes, '目录适用性', '许可状态', '已取得', ['已核实不适用', '已核实无需出口许可证']),
  'JP-IMP-ANIMAL-QUARANTINE': (rule, attributes) => conditional(rule, attributes, '产品范围', '必要检疫条件', '已满足', ['已核实不属于指定检疫范围']),
};

export function screenProduct(product, market, ruleVersion, options={}) {
  checkMarket(market);
  check(ruleVersion===undefined || typeof ruleVersion==='string','法规版本须为文本。');
  if(ruleVersion?.startsWith('online-'))return screenWithRulePack(product,dynamicPack(market,ruleVersion,options.store));
  checkVersion(market,ruleVersion);
  if(!countryNames[market]){
    validateUnconfigured(product);
    return {productId:product.productId,status:'needs_review',label:'尚无本次国家及商品范围的已核查法规版本',checks:[],missingAttributes:[],matchedRuleIds:[],attributeSource:product.attributeSource ?? 'unknown',missingEvidence:['请先完成目的国与商品类别的法规研究，并传入ruleVersion。']};
  }
  const {attributes, attributeSource} = validateProduct(product);
  const checks = [];
  const matchedRuleIds = [];
  const text = `${product.title}\n${product.category ?? ''}`;
  for (const rule of rulesFor(market)) {
    // 商业销售是共同场景，单独提供用途不能证明商品涉及真实皮毛。
    const scopeFields = Object.keys(rule.商品条件).filter((field) => rule.规则编号 !== 'US-IMP-DOG-CAT-FUR' || field !== '用途');
    const attributePresent = scopeFields.some((field) => Object.hasOwn(attributes, field));
    if (!attributePresent && !recall[rule.规则编号].test(text)) continue;
    const outcome = evaluators[rule.规则编号](rule, attributes);
    if (outcome.matched) matchedRuleIds.push(rule.规则编号);
    checks.push({
      ruleId: rule.规则编号, name: rule.名称, status: outcome.status, reason: outcome.reason,
      missingAttributes: outcome.missingAttributes, source: rule.来源,
      rawEvidence: [...rule.原始证据], conditions: structuredClone(rule.商品条件),
      exceptions: [...(rule.不适用范围 ?? [])], clause: rule.条款 ?? null, boundary: rule.边界,
    });
  }
  const status = checks.some((item) => item.status === 'excluded') ? 'excluded'
    : checks.some((item) => item.status === 'needs_review') ? 'needs_review' : 'not_flagged';
  return {
    productId: product.productId, status, label: labels[status], checks,
    missingAttributes: unique(checks.flatMap((item) => item.missingAttributes)), matchedRuleIds, attributeSource,
  };
}

const metadataCache = new Map();
export function legalMetadata(market,ruleVersion,options={}) {
  checkMarket(market);
  check(ruleVersion===undefined || typeof ruleVersion==='string','法规版本须为文本。');
  if(ruleVersion?.startsWith('online-'))return rulePackMetadata(dynamicPack(market,ruleVersion,options.store));
  if(!countryNames[market])return {mode:'unconfigured',version:null,origin:'CN',market,checkedAt:null,sources:[],coverage:{ruleCount:0,limitations:['尚未取得可执行法规版本，不能以空规则放行。']}};
  if (!metadataCache.has(market)) {
    const rules = rulesFor(market);
    const digest = createHash('sha256').update(JSON.stringify({engine: 'legal-screening-2', market, documents: [documents.CN, documents[market]]})).digest('hex');
    metadataCache.set(market, {
      mode: 'offline', version: `offline-CN-${market}-${digest}`, origin: 'CN', market,
      checkedAt: documents[market].核查日期,
      sources: rules.map((rule) => ({
        ruleId: rule.规则编号, name: rule.名称, country: rule.规则编号.startsWith('CN-') ? 'CN' : market,
        url: rule.来源, rawEvidence: [...rule.原始证据], clause: rule.条款 ?? null,
        effectiveDate: rule.生效日期, boundary: rule.边界,
      })),
      coverage: {
        ruleCount: rules.length, ruleIds: rules.map((rule) => rule.规则编号),
        businessScenario: documents.CN.业务场景, notFlaggedMeaning: documents.CN.未命中含义,
        limitations: ['仅执行既有五条案例中适用于所选目的国的规则，未实时检索法律更新。', '标题与类别只召回疑点，属性来源标签不构成法律事实或证据认证。', '未知商品分类、未收录限制、许可真实性及后续修订均未全面核实。'],
      },
    });
  }
  const metadata=metadataCache.get(market);
  if(ruleVersion!==undefined && ruleVersion!==metadata.version)throw new RequestError(409,'LEGAL_RULE_VERSION_MISMATCH','法规版本已改变，请重新筛选。');
  return structuredClone(metadata);
}

export function screenLegal(input,options={}) {
  check(plainObject(input), '法规初筛请求须为对象。');
  check(Object.keys(input).every((key) => ['market', 'products','ruleVersion'].includes(key)), '法规初筛请求包含未知字段。');
  checkMarket(input.market);
  check(Array.isArray(input.products) && input.products.length > 0 && input.products.length <= 500, '商品列表须含1至500个商品。');
  const metadata=legalMetadata(input.market,input.ruleVersion,options);
  const results = input.products.map((product) => screenProduct(product, input.market,input.ruleVersion,options));
  check(new Set(results.map(({productId}) => productId.trim())).size === results.length, '商品编号不得重复。');
  const counts = {total: results.length, excluded: 0, needs_review: 0, not_flagged: 0};
  for (const result of results) counts[result.status]++;
  return {metadata, results, counts};
}
