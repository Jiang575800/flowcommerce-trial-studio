import {createHash} from 'node:crypto';
import {check, hasText, unique} from './shared.mjs';

export const REQUIRED_TOPICS = Object.freeze(['cn_export_restrictions', 'cn_export_licensing', 'import_restrictions', 'import_licensing', 'product_requirements']);
export const LEGAL_ENGINE_VERSION = 'legal-rule-engine-2';
const ENGINE_VERSION = LEGAL_ENGINE_VERSION;
const DAY = 86400000;
const CACHE_LIFETIME = 7 * DAY;
const COUNTRY_CODES = new Set(('AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW').split(' '));
const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const LEAF_OPS = new Set(['eq', 'in', 'gt', 'gte', 'lt', 'lte']);
const UNKNOWN = /未知|不明|不详|待核|待确认|不确定|未核实|未提供|unknown|unsure|pending|^n\/a$/i;
const NOT_FLAGGED_MEANING = '未命中本次已核查范围内的规则，不代表全面合规或准许进口、出口。';
const verifiedPacks = new WeakSet();

const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value) && [null, Object.prototype].includes(Object.getPrototypeOf(value));
const scalar = (value) => ['string', 'boolean'].includes(typeof value) || (typeof value === 'number' && Number.isFinite(value));
const known = (value) => value !== null && value !== undefined && !(typeof value === 'string' && (!value.trim() || UNKNOWN.test(value.trim())));
const compact = (value) => value.replace(/\s+/g, ' ').trim();
const dateOnly = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
const timeValue = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value) ? Date.parse(value) : NaN;

function safeData(value, depth = 0, seen = new Set(), budget = {count: 0}) {
  check(depth <= 40 && ++budget.count <= 100000, '规则或商品数据层级、规模超出限制。');
  if (value === null || value === undefined || scalar(value)) return;
  check(Array.isArray(value) || plain(value), '规则和商品数据仅接受普通 JSON 对象。');
  check(!seen.has(value), '数据不得循环引用。');
  seen.add(value);
  for (const key of Object.keys(value)) {
    check(!FORBIDDEN_KEYS.has(key), '数据不得包含原型或构造器字段。');
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    check(descriptor && Object.hasOwn(descriptor, 'value'), '数据不得包含动态属性。');
    safeData(descriptor.value, depth + 1, seen, budget);
  }
  seen.delete(value);
}

function canonical(value) {
  if (Array.isArray(value)) return `[${value.map((item) => canonical(item ?? null)).join(',')}]`;
  if (plain(value)) return `{${Object.keys(value).filter((key) => value[key] !== undefined).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  return JSON.stringify(value);
}

function freeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

function digest(pack) {
  const {version, ...content} = pack;
  return `online-${createHash('sha256').update(canonical(content)).digest('hex')}`;
}

function checkedClock(now) {
  const value = now();
  const milliseconds = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value);
  check(Number.isFinite(milliseconds), '核查时间无效。');
  return {milliseconds, iso: new Date(milliseconds).toISOString(), day: new Date(milliseconds).toISOString().slice(0, 10)};
}

export function validateCountry(market) {
  check(COUNTRY_CODES.has(market), '目的国须使用真实 ISO 3166-1 二位大写代码；英国为 GB。');
  return market;
}

function evidenceChecker(evidence, clock) {
  const byId = new Map();
  const duplicates = new Set();
  for (const item of evidence) {
    if (!plain(item) || !hasText(item.id)) continue;
    if (byId.has(item.id)) duplicates.add(item.id);
    byId.set(item.id, item);
  }
  return (refs, country, label, errors) => {
    if (!Array.isArray(refs) || refs.length === 0 || refs.length > 30) {
      errors.push(`${label}缺少正文引用。`); return false;
    }
    let valid = true;
    for (const ref of refs) {
      const item = plain(ref) ? byId.get(ref.evidenceId) : null;
      const retrieved = timeValue(item?.retrievedAt);
      let urlValid = false;
      try { const url = new URL(item?.url); urlValid = ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password; } catch {}
      const ok = item && !duplicates.has(item.id) && item.official === true && item.status === 'readable' && item.authorityCountry === country &&
        hasText(item.text) && hasText(ref.quote) && compact(ref.quote).length >= 8 && compact(item.text).includes(compact(ref.quote)) &&
        /^[a-f0-9]{64}$/i.test(item.sha256 ?? '') && urlValid && Number.isFinite(retrieved) && retrieved <= clock.milliseconds &&
        clock.milliseconds - retrieved < CACHE_LIFETIME && item.truncated !== true && item.summaryOnly !== true &&
        (!item.requiredFollowups || (Array.isArray(item.requiredFollowups) && item.requiredFollowups.length === 0));
      if (!ok) { valid = false; errors.push(`${label}的官方身份、正文引文或采集时效无法核实（${ref?.evidenceId ?? '缺少编号'}）。`); }
    }
    return valid;
  };
}

function validateExpression(expression, rule, verifyRefs, errors, fields, path, depth = 0, budget = {count: 0}) {
  if (!plain(expression) || depth > 16 || ++budget.count > 200) { errors.push(`${path}须为受限声明式表达式。`); return false; }
  const op = expression.op;
  if (op === 'all' || op === 'any') {
    if (Object.keys(expression).some((key) => !['op', 'args'].includes(key)) || !Array.isArray(expression.args) || !expression.args.length || expression.args.length > 40) {
      errors.push(`${path}逻辑组合结构无效。`); return false;
    }
    return expression.args.map((child, index) => validateExpression(child, rule, verifyRefs, errors, fields, `${path}.${index}`, depth + 1, budget)).every(Boolean);
  }
  if (op === 'not') {
    if (Object.keys(expression).some((key) => !['op', 'arg'].includes(key)) || !Object.hasOwn(expression, 'arg')) { errors.push(`${path}否定结构无效。`); return false; }
    return validateExpression(expression.arg, rule, verifyRefs, errors, fields, `${path}.not`, depth + 1, budget);
  }
  const allowedKeys = ['op', 'field', 'evidenceRefs', op === 'in' ? 'values' : 'value'];
  if (!LEAF_OPS.has(op) || Object.keys(expression).some((key) => !allowedKeys.includes(key)) || !hasText(expression.field) || expression.field.length > 100 ||
    FORBIDDEN_KEYS.has(expression.field) || /[.\[\]]/.test(expression.field)) {
    errors.push(`${path}包含不支持的运算符或属性。`); return false;
  }
  const values = op === 'in' ? expression.values : [expression.value];
  if (!Array.isArray(values) || !values.length || values.length > 100 || values.some((value) => !scalar(value) || !known(value) || (typeof value === 'string' && value.length > 1000)) ||
    values.some((value) => typeof value !== typeof values[0]) || (!['eq', 'in'].includes(op) && typeof values[0] !== 'number')) {
    errors.push(`${path}比较值无效或类型不一致。`); return false;
  }
  const type = typeof values[0];
  if (fields[expression.field] && fields[expression.field] !== type) errors.push(`${expression.field}在同一规则内类型冲突。`);
  fields[expression.field] = type;
  verifyRefs(expression.evidenceRefs ?? rule.fieldEvidence?.[expression.field], rule.jurisdiction, path, errors);
  return true;
}

// 未知用 null 表示；not(null) 仍是 null，避免缺事实被解释为反证。
function evaluate(expression, attributes) {
  if (expression.op === 'all' || expression.op === 'any') {
    const results = expression.args.map((arg) => evaluate(arg, attributes));
    const decisive = expression.op === 'all' ? false : true;
    if (results.some((result) => result.value === decisive)) return {value: decisive, missing: []};
    const missing = unique(results.filter((result) => result.value === null).flatMap((result) => result.missing));
    return {value: missing.length ? null : !decisive, missing};
  }
  if (expression.op === 'not') {
    const result = evaluate(expression.arg, attributes);
    return {...result, value: result.value === null ? null : !result.value};
  }
  const actual = Object.hasOwn(attributes, expression.field) ? attributes[expression.field] : undefined;
  if (!known(actual)) return {value: null, missing: [expression.field]};
  const expectedType = typeof (expression.op === 'in' ? expression.values[0] : expression.value);
  if (typeof actual !== expectedType) return {value: null, missing: [expression.field]};
  const expected = expression.value;
  const value = expression.op === 'eq' ? actual === expected : expression.op === 'in' ? expression.values.includes(actual)
    : expression.op === 'gt' ? actual > expected : expression.op === 'gte' ? actual >= expected
      : expression.op === 'lt' ? actual < expected : actual <= expected;
  return {value, missing: []};
}

function trigger(rule, attributes) {
  const conditions = [rule.scope, rule.condition];
  if (rule.exception !== null) conditions.push({op: 'not', arg: rule.exception});
  if (rule.kind === 'requirement') conditions.push({op: 'not', arg: rule.requirement});
  return evaluate({op: 'all', args: conditions}, attributes);
}

function validateRule(candidate, index, input, verifyRefs, duplicateIds, conflicts) {
  const errors = [];
  const fields = Object.create(null);
  const rule = plain(candidate) ? structuredClone(candidate) : {};
  if (!hasText(rule.id) || rule.id.length > 128 || duplicateIds.has(rule.id)) errors.push('规则编号缺失或重复。');
  if (!hasText(rule.name) || rule.name.length > 500) errors.push('规则名称缺失或过长。');
  if (!['prohibition', 'requirement'].includes(rule.kind)) errors.push('规则类型未知。');
  if (!['CN', input.market].includes(rule.jurisdiction)) errors.push('规则管辖国与本包不一致。');
  if (!REQUIRED_TOPICS.includes(rule.topic)) errors.push('规则未绑定固定清单中的单一主题。');
  else {
    const country = rule.topic.startsWith('cn_') ? 'CN' : input.market;
    if (rule.jurisdiction !== country) errors.push('规则管辖国与主题对应的起运国或目的国不一致。');
    if (rule.topic.endsWith('_licensing') && rule.kind !== 'requirement') errors.push('许可主题必须是附条件要求，禁止规则不能代替许可核查。');
  }
  if (!Array.isArray(rule.requiredFollowups) || rule.requiredFollowups.length) errors.push('规则仍有必要后续材料或未声明核查结果。');
  if (conflicts || (rule.conflicts && (!Array.isArray(rule.conflicts) || rule.conflicts.length))) errors.push('规则存在尚未消解的冲突。');
  if (!dateOnly(rule.effectiveFrom) || rule.effectiveFrom > input.asOf) errors.push('生效日期未知或尚未生效。');
  if (rule.effectiveTo !== null && (!dateOnly(rule.effectiveTo) || rule.effectiveTo < input.asOf || rule.effectiveTo < rule.effectiveFrom)) errors.push('失效日期未知、矛盾或已失效。');
  if (rule.currentAsOf !== input.asOf) errors.push('未核实请求日期的现行状态。');
  verifyRefs(rule.evidenceRefs, rule.jurisdiction, '规则', errors);
  for (const field of ['exception', 'effectiveFrom', 'currentAsOf']) verifyRefs(rule.fieldEvidence?.[field], rule.jurisdiction, field, errors);
  if (rule.effectiveTo !== null) verifyRefs(rule.fieldEvidence?.effectiveTo, rule.jurisdiction, 'effectiveTo', errors);
  let validExpressions = validateExpression(rule.scope, rule, verifyRefs, errors, fields, 'scope');
  validExpressions = validateExpression(rule.condition, rule, verifyRefs, errors, fields, 'condition') && validExpressions;
  if (rule.exception !== null) validExpressions = validateExpression(rule.exception, rule, verifyRefs, errors, fields, 'exception') && validExpressions;
  if (rule.kind === 'requirement') validExpressions = validateExpression(rule.requirement, rule, verifyRefs, errors, fields, 'requirement') && validExpressions;
  else if (rule.requirement !== null) errors.push('禁止规则不得同时带许可要求表达式。');
  if (!plain(rule.examples)) errors.push('缺少正例、反例与缺事实样例。');
  else if (validExpressions) {
    for (const [key, value] of [['match', true], ['nonMatch', false], ['missing', null]]) {
      if (!plain(rule.examples[key]) || Object.values(rule.examples[key]).some((item) => item !== null && !scalar(item)) || trigger(rule, rule.examples[key]).value !== value) errors.push(`${key}样例与规则表达式不一致。`);
    }
  }
  return {...rule, id: rule.id ?? `invalid-${index + 1}`, fieldDefinitions: {...fields}, status: errors.length ? 'needs_review' : 'active', validationErrors: unique(errors)};
}

export function buildRulePack(input, draft, evidence, {now = () => new Date().toISOString()} = {}) {
  safeData(input); safeData(draft); safeData(evidence);
  check(plain(input), '规则包请求须为对象。');
  validateCountry(input.market);
  check(plain(input.productScope) && hasText(input.productScope.category) && input.productScope.category.length <= 200, '商品范围须含明确类别。');
  check(input.productScope.hsCode === undefined || (typeof input.productScope.hsCode === 'string' && /^\d{6,10}$/.test(input.productScope.hsCode)), 'HS 编码须为6至10位数字文本。');
  check(plain(draft) && Array.isArray(draft.rules) && draft.rules.length <= 200 && Array.isArray(draft.coverage), '规则草稿须含 rules 与 coverage 数组。');
  check(Array.isArray(evidence) && evidence.length <= 200, '证据须为不超过200项的数组。');
  const clock = checkedClock(now);
  check(dateOnly(input.asOf) && input.asOf <= clock.day, '核查日期无效或位于未来。');
  const missingEvidence = Array.isArray(draft.missingEvidence) ? structuredClone(draft.missingEvidence) : draft.missingEvidence === undefined ? [] : ['缺证清单格式无效。'];
  if (input.asOf !== clock.day) missingEvidence.push('历史日期研究不能作为当前可推荐依据。');
  if (!known(input.productScope.category)) missingEvidence.push('商品类别未知，无法确认主管机构覆盖。');
  const verifyRefs = evidenceChecker(evidence, clock);
  const ids = draft.rules.map((rule) => rule?.id);
  const duplicates = new Set(ids.filter((id, index) => ids.indexOf(id) !== index));
  const conflicts = draft.conflicts !== undefined && (!Array.isArray(draft.conflicts) || draft.conflicts.length > 0);
  const rules = draft.rules.map((rule, index) => validateRule(rule, index, input, verifyRefs, duplicates, conflicts));
  const fieldTypes = new Map();
  for (const rule of rules) for (const [field, type] of Object.entries(rule.fieldDefinitions)) {
    if (!fieldTypes.has(field)) fieldTypes.set(field, new Set());
    fieldTypes.get(field).add(type);
  }
  for (const rule of rules) {
    for (const field of Object.keys(rule.fieldDefinitions)) if (fieldTypes.get(field).size > 1) {
      rule.status = 'needs_review'; rule.validationErrors.push(`${field}在不同规则间类型冲突。`);
    }
    if (rule.status !== 'active') missingEvidence.push({ruleId: rule.id, reasons: rule.validationErrors});
  }
  const coverage = REQUIRED_TOPICS.map((topic) => {
    const candidates = draft.coverage.filter((item) => item?.topic === topic);
    const original = plain(candidates[0]) ? structuredClone(candidates[0]) : {topic};
    const errors = [];
    const country = topic.startsWith('cn_') ? 'CN' : input.market;
    if (candidates.length !== 1) errors.push('最低覆盖项缺失或重复。');
    if (!['rules_found', 'verified_not_applicable'].includes(original.status)) errors.push('覆盖项尚未核清。');
    if (!plain(original.scope) || Object.keys(original.scope).some((key) => !['category', 'hsCode'].includes(key)) || canonical(original.scope) !== canonical(input.productScope)) errors.push('覆盖项商品范围与本次核查范围不一致或未明确。');
    if (original.currentAsOf !== input.asOf) errors.push('覆盖项现行状态未核实。');
    if (!Array.isArray(original.requiredFollowups) || original.requiredFollowups.length) errors.push('覆盖项仍有必要后续核查。');
    verifyRefs(original.evidenceRefs, country, topic, errors);
    verifyRefs(original.authorityEvidenceRefs, country, `${topic}主管或目录`, errors);
    if (Array.isArray(original.authorityEvidenceRefs) && original.authorityEvidenceRefs.some((ref) => !plain(ref) || ref.topic !== topic)) errors.push('主管或目录引文必须逐条绑定当前核查主题。');
    if (original.status === 'rules_found' && (!Array.isArray(original.ruleIds) || !original.ruleIds.length || original.ruleIds.some((id) => !rules.some((rule) => rule.id === id && rule.status === 'active' && rule.jurisdiction === country && rule.topic === topic)))) errors.push('覆盖项未关联本主题下已通过校验的适用规则。');
    if (errors.length) missingEvidence.push({topic, reasons: unique(errors)});
    return {...original, topic, status: errors.length ? 'unresolved' : original.status, evidenceRefs: original.evidenceRefs ?? [], authorityEvidenceRefs: original.authorityEvidenceRefs ?? [], requiredFollowups: original.requiredFollowups ?? [], validationErrors: unique(errors)};
  });
  if (!rules.length) missingEvidence.push('规则包为空，尚不能进入推荐。');
  if (draft.coverage.some((item) => !REQUIRED_TOPICS.includes(item?.topic))) missingEvidence.push('存在无法归入最低核查清单的覆盖项。');
  const expirations = [clock.milliseconds + CACHE_LIFETIME];
  // 仅启用依据影响执行有效期；其他旧证据仍作为缺口保留，不能抵消充分禁令。
  const executableEvidence = new Set();
  function collectRefs(value) {
    if (!value || typeof value !== 'object') return;
    if (typeof value.evidenceId === 'string') executableEvidence.add(value.evidenceId);
    for (const child of Object.values(value)) collectRefs(child);
  }
  for (const rule of rules) if (rule.status === 'active') {
    collectRefs(rule);
    if (dateOnly(rule.effectiveTo)) expirations.push(Date.parse(rule.effectiveTo) + DAY);
  }
  for (const item of coverage) if (item.status !== 'unresolved') {
    collectRefs(item.evidenceRefs);
    collectRefs(item.authorityEvidenceRefs);
  }
  for (const item of evidence) if (executableEvidence.has(item?.id)) {
    const retrieved = timeValue(item.retrievedAt);
    if (Number.isFinite(retrieved)) expirations.push(retrieved + CACHE_LIFETIME);
  }
  const pack = {
    engineVersion: ENGINE_VERSION, origin: 'CN', market: input.market, productScope: structuredClone(input.productScope), asOf: input.asOf,
    checkedAt: clock.iso, validUntil: new Date(Math.min(...expirations)).toISOString(),
    status: missingEvidence.length ? 'needs_review' : 'ready', rules, evidence: structuredClone(evidence), coverage,
    missingEvidence, researchDraft: structuredClone(draft),
  };
  pack.version = digest(pack);
  freeze(pack); verifiedPacks.add(pack);
  return pack;
}

function assertPack(pack) {
  check(plain(pack), '必须提供服务端冻结的规则版本。');
  if (verifiedPacks.has(pack)) return;
  safeData(pack);
  check(pack.engineVersion === ENGINE_VERSION && pack.origin === 'CN' && Array.isArray(pack.rules) && Array.isArray(pack.coverage) && Array.isArray(pack.evidence) && Array.isArray(pack.missingEvidence), '规则版本结构无效。');
  check(pack.version === digest(pack), '规则包内容与冻结版本不符，请重新研究。');
  freeze(pack); verifiedPacks.add(pack);
}

function freshness(pack, clock) {
  const checkedAt = timeValue(pack.checkedAt);
  const validUntil = timeValue(pack.validUntil);
  return Number.isFinite(checkedAt) && Number.isFinite(validUntil) && checkedAt <= clock.milliseconds && clock.milliseconds < validUntil &&
    clock.milliseconds - checkedAt < CACHE_LIFETIME && pack.asOf === pack.checkedAt.slice(0, 10);
}

export function validateDynamicProduct(product, pack) {
  safeData(product);
  check(plain(product), '商品须为对象。');
  check(Object.keys(product).every((key) => ['productId', 'title', 'category', 'attributes', 'attributeSource'].includes(key)), '商品包含未知外层字段。');
  check(hasText(product.productId) && product.productId.length <= 128, '商品编号须为1至128字符。');
  check(hasText(product.title) && product.title.length <= 2000, '商品标题须为1至2000字符。');
  check(product.category === undefined || (hasText(product.category) && product.category.length <= 200), '商品类别须为1至200字符。');
  const attributes = product.attributes ?? {};
  check(product.attributes !== null && plain(attributes) && Object.keys(attributes).length <= 200, '商品属性须为普通对象。');
  const definitions = new Map();
  for (const rule of pack.rules ?? []) for (const [field, type] of Object.entries(rule.fieldDefinitions ?? {})) {
    if (!definitions.has(field)) definitions.set(field, new Set());
    definitions.get(field).add(type);
  }
  for (const [field, value] of Object.entries(attributes)) {
    check(hasText(field) && field.length <= 100 && !/[.\[\]]/.test(field), '属性名无效。');
    check(value === null || value === undefined || (scalar(value) && (typeof value !== 'string' || (value.length <= 1000 && hasText(value)))), `属性「${field}」须为有限数值、布尔值、文本或 null。`);
    if (known(value) && definitions.has(field) && definitions.get(field).size === 1) check(definitions.get(field).has(typeof value), `属性「${field}」类型不符合规则定义。`);
  }
  check(attributes.category === undefined || attributes.category === product.category, '属性中的类别与商品类别冲突。');
  const attributeSource = product.attributeSource ?? 'unknown';
  check(product.attributeSource !== null && ['provided', 'simulation', 'unknown'].includes(attributeSource), '属性来源仅支持 provided、simulation 或 unknown。');
  return {attributes: Object.fromEntries(Object.entries(attributes).map(([field, value]) => [field, typeof value === 'string' ? value.trim() : value ?? null])), attributeSource};
}

export function screenWithRulePack(product, pack, {now = () => new Date().toISOString()} = {}) {
  assertPack(pack);
  const {attributes, attributeSource} = validateDynamicProduct(product, pack);
  const clock = checkedClock(now);
  const fresh = freshness(pack, clock);
  const scopeMatches = known(product.category) && product.category === pack.productScope.category && (!pack.productScope.hsCode || attributes.hsCode === pack.productScope.hsCode);
  const facts = {...attributes, category: product.category};
  const checks = [];
  const matchedRuleIds = [];
  if (!fresh) checks.push({ruleId: null, status: 'needs_review', reason: '规则包不是当前可用核查版本或已过有效期，请重新研究。', missingAttributes: []});
  if (!scopeMatches) checks.push({ruleId: null, status: 'needs_review', reason: '商品类别或已确认 HS 编码不在本规则包核查范围。', missingAttributes: [!known(product.category) ? 'category' : pack.productScope.hsCode && !attributes.hsCode ? 'hsCode' : 'productScope']});
  if (pack.status !== 'ready') checks.push({ruleId: null, status: 'needs_review', reason: '最低法规覆盖或必要证据仍有缺口。', missingAttributes: [], missingEvidence: structuredClone(pack.missingEvidence)});
  for (const rule of pack.rules) {
    let result = {value: null, missing: []};
    if (rule.status === 'active' && fresh && scopeMatches) result = trigger(rule, facts);
    const status = result.value === false ? 'not_flagged' : result.value === true && rule.kind === 'prohibition' ? 'excluded' : 'needs_review';
    if (result.value === true) matchedRuleIds.push(rule.id);
    const reason = result.value === false ? '已提供事实不触发本条规则，或满足已核查的例外、许可条件。'
      : result.value === true ? rule.kind === 'prohibition' ? '商品事实满足已核查禁令且已排除例外。' : '已触发条件，但所要求的许可或其他条件尚未满足。'
        : rule.status !== 'active' ? '规则证据、表达式、样例或时效未通过校验。' : '适用范围、当前规则有效性或必要商品事实待核。';
    checks.push({ruleId: rule.id, name: rule.name, status, reason, missingAttributes: result.missing,
      source: rule.evidenceRefs?.map((ref) => pack.evidence.find((item) => item.id === ref.evidenceId)?.url).filter(Boolean)[0] ?? null,
      evidenceRefs: structuredClone(rule.evidenceRefs ?? []), rawEvidence: (rule.evidenceRefs ?? []).map((ref) => ref.evidenceId),
      conditions: structuredClone(rule.condition ?? null), exceptions: structuredClone(rule.exception ?? null),
      matchedFacts: result.value === true ? Object.fromEntries(Object.keys(rule.fieldDefinitions).filter((field) => Object.hasOwn(facts, field)).map((field) => [field, facts[field]])) : {},
      validationErrors: structuredClone(rule.validationErrors), boundary: NOT_FLAGGED_MEANING});
  }
  if (!pack.rules.length && !checks.length) checks.push({ruleId: null, status: 'needs_review', reason: '没有可执行规则。', missingAttributes: []});
  const status = checks.some((item) => item.status === 'excluded') ? 'excluded' : checks.some((item) => item.status === 'needs_review') ? 'needs_review' : 'not_flagged';
  return {productId: product.productId, status, label: status === 'excluded' ? '命中已核查明确禁止依据，从推荐候选排除。' : status === 'needs_review' ? '法规覆盖、证据或必要商品事实待核，暂不进入推荐。' : NOT_FLAGGED_MEANING,
    checks, missingAttributes: unique(checks.flatMap((item) => item.missingAttributes)), matchedRuleIds, attributeSource,
    coverage: {complete: pack.status === 'ready' && fresh, topics: structuredClone(pack.coverage), notFlaggedMeaning: NOT_FLAGGED_MEANING}};
}

export function rulePackMetadata(pack, {now = () => new Date().toISOString()} = {}) {
  assertPack(pack);
  const fresh = freshness(pack, checkedClock(now));
  return {mode: 'online', version: pack.version, engineVersion: pack.engineVersion, origin: pack.origin, market: pack.market,
    productScope: structuredClone(pack.productScope), asOf: pack.asOf, checkedAt: pack.checkedAt, validUntil: pack.validUntil,
    status: pack.status, fresh, sources: pack.evidence.map((item) => Object.fromEntries(
      ['id', 'url', 'title', 'sha256', 'retrievedAt', 'official', 'authorityCountry', 'status', 'authorityEvidence']
        .filter((key) => item[key] !== undefined).map((key) => [key, structuredClone(item[key])]))),
    coverage: {complete: pack.status === 'ready' && fresh, ruleCount: pack.rules.length, ruleIds: pack.rules.map((rule) => rule.id),
      businessScenario: '中国起运的商业货物初筛', topics: structuredClone(pack.coverage), notFlaggedMeaning: NOT_FLAGGED_MEANING,
      limitations: ['仅覆盖本包列明的国家、日期与商品范围。', '来源和原句校验不能替代法律解释复核、许可真实性核实或认证。', '商品标题、模型推测和来源标签不能补成材料、用途或许可事实。']},
    missingEvidence: structuredClone(pack.missingEvidence)};
}
