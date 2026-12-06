const DEFAULTS = Object.freeze({query: '男士平角内裤', budgetCny: 10000, quantity: 100, priceUsd: 24.99, cpcUsd: 0.45, conversionPct: 10, shipping: 'sea', purchaseDeltaCny: 0, complianceScenario: 'complete', trialScenario: 'steady', day: 7});
const STAGES = [
  {id: 'scope', name: '研究范围', input: p => `商品：${p.query || '未填写'}；预算 ¥${number(p.budgetCny)}；首批 ${number(p.quantity)} 套。`, logic: '先检查商品是否属于已覆盖主题，再固定目标市场、销售单位和本轮条件。'},
  {id: 'market', name: '市场初筛', input: () => '同一目标市场下的仿真商品、价格、销量及竞争样本。', logic: '对样本做去重和汇总，观察需求与竞争；样本范围内的信号不等同于完整市场。'},
  {id: 'zhihu', name: '社区痛点', input: () => '仿真知乎讨论中的原句、问题描述与改进建议。', logic: '用有限主题词典识别主张，再去重计数；形成改进候选，直接进入询价验样。目标市场接受度待小批试销验证。'},
  {id: 'sourcing', name: '询价与验样', input: p => `知乎提出的改进候选、三种产品规格与仿真供货报价；两种改款方案加价 ¥${number(p.purchaseDeltaCny)} / 套，基础版不变。`, logic: '把改进候选映射为可询价、可验样的规格，检查报价版本、采购数量与单位是否匹配；供货可行性不代表目标市场接受度。'},
  {id: 'compliance', name: '资料与规则', input: () => '各方案当前规格、证明资料及仿真规则清单。', logic: '按演练条件逐项核对；必要资料缺失或版本失效时不放行。本步骤不构成真实法规审批。'},
  {id: 'economics', name: '成本与现金', input: p => `售价 $${number(p.priceUsd)} / 套；CPC $${number(p.cpcUsd)}；转化率 ${number(p.conversionPct)}%；${p.shipping === 'air' ? '空运' : '海运'}。`, logic: '统一货币与销售单位，分别计算单套贡献、整批固定支出、首批所需现金和预算余量。'},
  {id: 'trial', name: '试销复盘', input: p => `截至第 ${p.day} 天的仿真曝光、点击、订单、广告支出与退货事件。`, logic: '按截至日期累计事件，结合利润、现金与证据给出继续、调整或停止信号；没有发起真实交易。'},
];
const STATUS = {
  ready: ['可进入仿真试销', 'success'], needs_evidence: ['需要补充证据', 'warning'], blocked: ['当前条件不满足', 'danger'], unsupported: ['主题暂未覆盖', 'neutral'],
  passed: ['演练条件满足', 'success'], pass: ['演练条件满足', 'success'], clear: ['演练条件满足', 'success'], complete: ['资料齐全', 'success'], supported: ['已覆盖', 'success'],
  warning: ['需关注', 'warning'], watch: ['继续观察', 'warning'], caution: ['需关注', 'warning'], insufficient: ['证据不足', 'warning'], missing: ['缺少资料', 'warning'], conflict: ['存在反例', 'warning'],
  failed: ['条件未满足', 'danger'], fail: ['条件未满足', 'danger'], rejected: ['当前不建议', 'danger'], stop: ['停止试销', 'danger'], paused: ['暂停', 'warning'],
  continue: ['继续观察', 'success'], hold: ['暂缓', 'warning'], skip: ['未进入此步骤', 'neutral'], skipped: ['未进入此步骤', 'neutral'], unknown: ['待核实', 'neutral'], pending: ['待核实', 'neutral'],
  observe: ['继续观察', 'neutral'], adjust: ['调整后复核', 'warning'], scale: ['小幅追加验证', 'success'], scale_limited: ['小幅追加验证', 'success'],
};
const ROLE = {support: '支持证据', supported: '支持证据', refute: '反例证据', oppose: '反例证据', conflict: '冲突证据', contradict: '反例证据', neutral: '中性信息', unknown: '信息待核实', context: '背景信息', source: '原始材料', rule: '演练规则', calculation: '计算依据'};
const AUDIT_LABELS = {ruleVersion: '规则版本', rulesVersion: '规则版本', fixtureVersion: '仿真数据版本', version: '版本', asOf: '仿真数据日期', method: '识别方法', limitations: '适用边界', boundaries: '边界说明', synthetic: '是否全仿真', currency: '货币口径', unit: '数量口径', quantityUnit: '数量单位', rounding: '取整方法', notes: '说明', assumptions: '计算假设', sources: '来源范围', deterministic: '是否可重复计算', noRealTransactions: '是否无真实交易', exchangeRate: '演练汇率', extraction: '文本识别方法', evidence: '证据说明', rules: '规则说明'};
const PRESETS = {baseline: {}, changed: {complianceScenario: 'changed'}, missing: {complianceScenario: 'missing'}, budget: {budgetCny: 1200}, costly: {trialScenario: 'costly', day: 30}};
const PRESET_STAGES = {changed: 'compliance', missing: 'compliance', budget: 'economics', costly: 'trial'};
const NUMERIC_FIELDS = {budgetCny: [0, 10000000], quantity: [1, 10000, true], priceUsd: [0, 1000], cpcUsd: [0, 100], conversionPct: [0, 100], purchaseDeltaCny: [0, 10000], day: [1, 30, true]};
const FIELD_NAMES = {budgetCny: '试销预算', quantity: '首批数量', priceUsd: '销售价格', cpcUsd: '广告单次点击', conversionPct: '广告转化率', purchaseDeltaCny: '改款采购加价', day: '试销日期'};
const form = document.querySelector('#research-form');
const resultRegion = document.querySelector('#research-result');
const runButton = document.querySelector('#run-button');
const runLabel = document.querySelector('#run-button-label');
const runStatus = document.querySelector('#run-status');
const errorBox = document.querySelector('#error-box');
const exportButton = document.querySelector('#export-button');
const navigation = document.querySelector('#step-navigation');
const stagePanel = document.querySelector('#stage-panel');
let result = null;
let submittedInputs = null;
let activeStage = 0;
let sequence = 0;
let controller = null;
let dirty = false;

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}
function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? new Intl.NumberFormat('zh-CN', {maximumFractionDigits: 2}).format(value) : String(value ?? '待核实');
}
function valueText(value, depth = 0) {
  if (value === undefined || value === null || value === '') return '待核实';
  if (typeof value === 'number') return number(value);
  if (typeof value === 'boolean') return value ? '是' : '否';
  if (typeof value === 'string') return value;
  if (depth >= 3) return '详见下载的完整仿真数据';
  if (Array.isArray(value)) return value.map(item => valueText(item, depth + 1)).join('；') || '无记录';
  if (typeof value === 'object') return Object.entries(value).map(([key, item]) => `${AUDIT_LABELS[key] || key}：${valueText(item, depth + 1)}`).join('；');
  return String(value);
}
function statusPill(status, customLabel) {
  const [label, tone] = STATUS[status] || [status || '待核实', 'neutral'];
  const badge = element('span', 'status-pill', customLabel || label);
  badge.dataset.tone = tone;
  return badge;
}
function metricNode(metric, className = 'metric') {
  const item = element('div', className);
  item.append(element('p', 'metric-label', metric.label), element('p', 'metric-value', valueText(metric.value)));
  return item;
}
function list(value) { return Array.isArray(value) ? value : []; }
function setLoading(loading) {
  runButton.disabled = loading;
  runLabel.textContent = loading ? '正在重算完整研究…' : '运行完整研究';
  resultRegion.setAttribute('aria-busy', String(loading));
}
function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
  runStatus.textContent = result ? '本次未更新，页面仍为上一次研究结果。' : '研究未完成，请检查参数后重试。';
  resultRegion.classList.add('research-error');
  if (!result) {
    const empty = element('div', 'empty-state');
    empty.append(element('h3', '', '还没有可用的研究结果'), element('p', '', '请检查上方提示，再点击“运行完整研究”。'));
    stagePanel.replaceChildren(empty);
    const summary = document.querySelector('#decision-summary');
    summary.replaceChildren(element('p', 'eyebrow', '当前研究结论'), element('h2', '', '研究暂未完成'), element('p', '', '连接或参数问题解决后，所有步骤会重新计算。'));
  }
}
function clearError() { errorBox.hidden = true; errorBox.textContent = ''; resultRegion.classList.remove('research-error'); }
function markDirty() {
  if (controller) controller.abort();
  sequence += 1;
  setLoading(false);
  dirty = true;
  resultRegion.classList.toggle('result-stale', Boolean(result));
  runStatus.classList.add('dirty');
  runStatus.textContent = result ? '参数已变更，请运行完整研究以更新结论。' : '参数已变更，运行后查看研究结论。';
  document.querySelector('#journey-caption').textContent = result ? '参数已改动，以下为上次计算结果' : '每一步都能查看输入、判断与原始证据';
  exportButton.disabled = true;
  for (const button of document.querySelectorAll('[data-preset]')) { button.classList.remove('active'); button.setAttribute('aria-pressed', 'false'); }
  clearError();
}
function updateDay() {
  const day = form.elements.day.value;
  document.querySelector('#day-output').textContent = `第 ${day} 天`;
  for (const button of document.querySelectorAll('[data-day]')) button.setAttribute('aria-pressed', String(button.dataset.day === day));
}
function applyInputs(inputs) {
  for (const [key, value] of Object.entries(inputs)) if (form.elements[key]) form.elements[key].value = String(value);
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
  updateDay();
}
function readInputs() {
  const inputs = {};
  for (const field of form.querySelectorAll('[aria-invalid]')) field.removeAttribute('aria-invalid');
  inputs.query = form.elements.query.value.trim();
  if (!inputs.query) {
    form.elements.query.setAttribute('aria-invalid', 'true');
    form.elements.query.focus();
    throw new Error('请填写要研究的商品，例如“男士平角内裤”。');
  }
  for (const [key, [minimum, maximum, integer]] of Object.entries(NUMERIC_FIELDS)) {
    const input = form.elements[key];
    const raw = input.value.trim();
    const value = Number(raw);
    if (raw === '' || !Number.isFinite(value) || value < minimum || value > maximum || (integer && !Number.isInteger(value))) {
      input.setAttribute('aria-invalid', 'true');
      const details = input.closest('details');
      if (details) details.open = true;
      input.focus();
      throw new Error(`${FIELD_NAMES[key]}需要填写 ${number(minimum)}–${number(maximum)} 之间的${integer ? '整数' : '有效数字'}。`);
    }
    inputs[key] = value;
  }
  for (const key of ['shipping', 'complianceScenario', 'trialScenario']) inputs[key] = form.elements[key].value;
  return inputs;
}
function renderSummary() {
  const summary = result.summary || {};
  const container = document.querySelector('#decision-summary');
  container.className = 'decision-summary';
  container.dataset.status = summary.status || 'unknown';
  const main = element('div');
  const topline = element('div', 'summary-topline');
  topline.append(element('p', 'eyebrow', '当前研究结论'), statusPill(summary.status));
  main.append(topline, element('h2', '', summary.title || '研究结果已生成'), element('p', 'summary-reason', summary.reason || '请查看各步骤中的证据和判定。'));
  const recommended = list(result.plans).find(plan => plan.id === summary.recommendedPlanId);
  const meta = [`本次：${submittedInputs.query || '未填写商品'}`, `预算 ¥${number(submittedInputs.budgetCny)}`, `${submittedInputs.quantity} 套（三条装）`, `上架后第 ${submittedInputs.day} 天`];
  if (result.asOf) meta.push(`样本版本日期 ${valueText(result.asOf)}`);
  main.append(element('p', 'summary-meta', meta.join(' · ')));
  const side = element('div', 'summary-side');
  if (recommended) side.append(element('span', '', '当前推荐方案'), element('strong', '', recommended.title));
  else side.append(element('span', '', '当前推荐方案'), element('strong', '', '暂不推荐'));
  side.append(element('span', 'summary-scope', result.supported === false ? '主题未覆盖，研究已停止' : '美国 Amazon · 全仿真'));
  container.replaceChildren(main, side);
}
function renderNavigation() {
  navigation.style.setProperty('--stage-count', String(STAGES.length));
  document.querySelector('#journey-title').textContent = `${STAGES.length} 步，走完研究闭环`;
  navigation.replaceChildren(...STAGES.map((step, index) => {
    const stage = list(result?.stages).find(item => item.id === step.id);
    const button = element('button', 'step-button');
    button.type = 'button';
    button.setAttribute('aria-controls', 'stage-panel');
    button.setAttribute('aria-label', `第 ${index + 1} 步：${step.name}${stage ? `，${stage.status === 'ready' ? '本步条件满足' : STATUS[stage.status]?.[0] || stage.status || '待核实'}` : ''}`);
    if (index === activeStage) button.setAttribute('aria-current', 'step');
    const ordinal = element('span', 'step-number', `0${index + 1}`);
    const dot = element('span', 'step-dot');
    dot.dataset.tone = STATUS[stage?.status]?.[1] || 'neutral';
    dot.setAttribute('aria-hidden', 'true');
    ordinal.append(dot);
    button.append(ordinal, element('span', 'step-name', step.name));
    button.addEventListener('click', () => selectStage(index, true));
    return button;
  }));
  document.querySelector('#previous-step').disabled = !result || activeStage === 0;
  document.querySelector('#next-step').disabled = !result || activeStage === STAGES.length - 1;
  document.querySelector('#step-progress').textContent = `第 ${activeStage + 1} / ${STAGES.length} 步`;
  document.querySelector('#journey-caption').textContent = dirty ? '参数已改动，以下为上次计算结果' : '每一步都能查看输入、判断与原始证据';
}
function renderEvidence(evidence) {
  const details = element('details', 'evidence-details');
  details.append(element('summary', '', `查看原始证据 · ${evidence.length} 条仿真记录`));
  const body = element('div', 'evidence-list');
  if (!evidence.length) body.append(element('p', 'muted', '本步骤没有可展示的原始证据。缺少记录不等于观测值为零。'));
  evidence.forEach(item => {
    const card = element('article', 'evidence-item');
    const meta = element('div', 'evidence-meta');
    meta.append(element('span', 'evidence-source', valueText(item.source)), element('span', '', item.id || '未编号'));
    card.append(meta, element('blockquote', '', valueText(item.text)));
    if (item.role) card.append(element('p', 'evidence-role', ROLE[item.role] || valueText(item.role)));
    body.append(card);
  });
  details.append(body);
  return details;
}
function renderStage() {
  if (!result) return;
  const definition = STAGES[activeStage];
  const stage = list(result.stages).find(item => item.id === definition.id);
  if (!stage) {
    const empty = element('div', 'empty-state');
    empty.append(element('h3', '', result.supported === false ? '该主题暂未覆盖' : '本步骤尚无结果'), element('p', '', result.supported === false ? '当前仅提供美国 Amazon 成人平角内裤的仿真流程。请修改研究商品，再运行完整研究。' : '当前响应没有本步骤数据，请查看研究结论和其他步骤。'));
    stagePanel.replaceChildren(empty);
    return;
  }
  const head = element('div', 'stage-head');
  const heading = element('div');
  heading.append(element('p', 'eyebrow', `步骤 ${String(activeStage + 1).padStart(2, '0')} / ${String(STAGES.length).padStart(2, '0')}`), element('h3', '', stage.title || definition.name), element('p', '', stage.summary || '查看本步骤的证据与判定。'));
  head.append(heading, statusPill(stage.status, stage.status === 'ready' ? '本步条件满足' : undefined));
  const flow = element('div', 'stage-flow');
  const flowItems = [['输入', definition.input(submittedInputs)], ['如何判断', definition.logic], ['本步输出', stage.summary || '见下方指标与逐项结果。']];
  flowItems.forEach(([label, text]) => { const item = element('div', 'flow-item'); item.append(element('p', 'flow-label', label), element('p', '', text)); flow.append(item); });
  const nodes = [head, flow];
  if (definition.id === 'trial') {
    const controls = element('div', 'trial-controls');
    controls.append(element('p', '', `当前计算截至第 ${submittedInputs.day} 天。推进时间会按表单当前参数重算整条链路。`));
    const buttons = element('div');
    for (const day of [3, 7, 30]) {
      const button = element('button', `trial-day-button${submittedInputs.day === day ? ' active' : ''}`, `第 ${day} 天`);
      button.type = 'button'; button.setAttribute('aria-pressed', String(submittedInputs.day === day));
      button.addEventListener('click', () => runForDay(day)); buttons.append(button);
    }
    controls.append(buttons); nodes.push(controls);
  }
  if (list(stage.metrics).length) { const metrics = element('div', 'metric-grid'); metrics.append(...stage.metrics.map(item => metricNode(item))); nodes.push(metrics); }
  if (list(stage.rows).length) {
    const rows = element('div', 'stage-row-list');
    for (const row of stage.rows) {
      const item = element('div', 'stage-row');
      const body = element('div');
      body.append(element('p', 'row-value', valueText(row.value)));
      if (row.detail) body.append(element('p', 'row-detail', valueText(row.detail)));
      item.append(element('p', 'row-label', row.label || '判定项'), body);
      if (row.status) item.append(statusPill(row.status, row.status === 'ready' ? '条件满足' : undefined));
      rows.append(item);
    }
    nodes.push(rows);
  }
  const warnings = list(stage.warnings);
  if (warnings.length || definition.id === 'compliance') {
    const listNode = element('ul', 'warnings');
    if (definition.id === 'compliance') listNode.append(element('li', '', '本步骤核对的是仿真演练条件，资料齐全或规则满足均不代表真实法规审批通过。'));
    warnings.forEach(warning => listNode.append(element('li', '', valueText(warning)))); nodes.push(listNode);
  }
  nodes.push(renderEvidence(list(stage.evidence)));
  stagePanel.replaceChildren(...nodes);
}
function renderPlans() {
  const plans = list(result.plans);
  const container = document.querySelector('#plan-cards');
  if (!plans.length) { container.replaceChildren(element('p', 'muted', result.supported === false ? '当前主题未覆盖，因此没有生成产品方案。' : '本次研究未生成可比较的方案。')); return; }
  container.replaceChildren(...plans.map((plan, index) => {
    const recommended = plan.id === result.summary?.recommendedPlanId;
    const card = element('article', `plan-card${recommended ? ' recommended' : ''}`);
    const topline = element('div', 'plan-topline');
    topline.append(element('span', 'plan-kicker', `方案 0${index + 1}`));
    if (recommended) topline.append(element('span', 'recommended-label', '● 当前推荐'));
    card.append(topline, element('h3', '', plan.title || plan.id), statusPill(plan.status, plan.statusLabel));
    if (list(plan.specs).length) {
      card.append(element('p', 'plan-section-label', '产品规格'));
      const specs = element('dl', 'plan-specs');
      for (const spec of plan.specs) { const row = element('div'); row.append(element('dt', '', spec.label), element('dd', '', valueText(spec.value))); specs.append(row); }
      card.append(specs);
    }
    if (list(plan.metrics).length) {
      const metrics = element('dl', 'plan-metrics');
      for (const metric of plan.metrics) { const row = element('div'); row.append(element('dt', '', metric.label), element('dd', '', valueText(metric.value))); metrics.append(row); }
      card.append(metrics);
    }
    card.append(element('p', 'plan-section-label', '为什么得出这个判断'));
    const reasons = element('ul', 'plan-reasons');
    for (const reason of list(plan.reasons)) reasons.append(element('li', '', valueText(reason)));
    if (!list(plan.reasons).length) reasons.append(element('li', '', '本方案尚无充分的判定说明。'));
    card.append(reasons);
    if (list(plan.costs).length) {
      const costsDetails = element('details', 'cost-details');
      costsDetails.open = true;
      costsDetails.append(element('summary', '', `费用明细 · 人民币 · ${plan.costs.length} 项`));
      const costs = element('dl', 'plan-costs');
      for (const cost of plan.costs) {
        const row = element('div', 'cost-row');
        const value = element('dd', '', cost.amountCny === null || cost.amountCny === undefined ? '待核实' : `¥${number(cost.amountCny)}`);
        value.append(element('span', 'cost-basis', valueText(cost.basis)));
        row.append(element('dt', '', cost.label), value); costs.append(row);
      }
      costsDetails.append(costs); card.append(costsDetails);
    }
    return card;
  }));
}
function renderAudit() {
  const body = element('dl', 'audit-list');
  const audit = result.audit && typeof result.audit === 'object' ? result.audit : {};
  const records = {version: result.version, asOf: result.asOf};
  for (const key of ['ruleVersion', 'rulesVersion', 'fixtureVersion', 'method', 'limitations', 'boundaries', 'currency', 'unit', 'quantityUnit', 'rounding', 'notes', 'deterministic', 'noRealTransactions', 'exchangeRate']) {
    const value = audit[key];
    if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') records[key] = value;
    else if (Array.isArray(value) && value.every(item => typeof item === 'string')) records[key] = value.slice(0, 8);
  }
  for (const [key, value] of Object.entries(records)) {
    if (value === undefined || value === null) continue;
    const row = element('div'); row.append(element('dt', '', AUDIT_LABELS[key] || key), element('dd', '', valueText(value))); body.append(row);
  }
  document.querySelector('#audit-data').replaceChildren(body);
  document.querySelector('#audit-data').append(element('p', '', '完整输入、原始数据与算法审计记录可通过页面顶部“下载输入与结果”保存。'));
}
function render() { renderSummary(); renderNavigation(); renderStage(); renderPlans(); renderAudit(); }
function selectStage(index, focus = false) {
  activeStage = Math.max(0, Math.min(STAGES.length - 1, index));
  renderNavigation(); renderStage();
  if (focus) { stagePanel.focus({preventScroll: true}); stagePanel.scrollIntoView({behavior: 'smooth', block: 'start'}); }
}
async function runResearch() {
  let inputs;
  try { inputs = readInputs(); } catch (error) { showError(error.message); return; }
  if (controller) controller.abort();
  controller = new AbortController();
  const requestId = ++sequence;
  const requestController = controller;
  clearError(); setLoading(true);
  runStatus.classList.remove('dirty');
  runStatus.textContent = `正在用这组参数重新计算 ${STAGES.length} 个研究步骤…`;
  exportButton.disabled = true;
  const timeout = setTimeout(() => requestController.abort('timeout'), 30000);
  try {
    const response = await fetch('/api/v1/research/simulation', {method: 'POST', headers: {'Content-Type': 'application/json', 'Accept': 'application/json'}, body: JSON.stringify(inputs), signal: requestController.signal});
    let payload;
    try { payload = await response.json(); } catch { throw new Error('服务未返回可读取的研究结果，请确认本地演示服务已启动。'); }
    if (!response.ok) {
      const description = typeof payload?.error === 'string' ? payload.error : payload?.error?.message || payload?.message;
      throw new Error(description || `研究请求未成功（HTTP ${response.status}），请检查参数后重试。`);
    }
    if (!payload || payload.synthetic !== true || !payload.summary || !Array.isArray(payload.stages)) throw new Error('研究响应格式与全仿真演示接口不一致，请检查本地服务版本。');
    if (requestId !== sequence) return;
    result = payload;
    submittedInputs = {...inputs};
    dirty = false;
    resultRegion.classList.remove('result-stale');
    if (result.supported === false) activeStage = 0;
    render();
    const state = result.summary.status;
    runStatus.textContent = state === 'unsupported' ? '当前主题未覆盖，请调整商品后重试。' : `研究已更新 · ${STAGES.length} 步 · 截至第 ${inputs.day} 天 · 全部为仿真数据`;
    exportButton.disabled = false;
  } catch (error) {
    if (requestId !== sequence) return;
    if (requestController.signal.aborted && requestController.signal.reason !== 'timeout') return;
    const message = error instanceof TypeError ? '无法连接研究服务，请确认本地演示服务正在运行，再重新尝试。' : error.message || '连接失败，请确认本地演示服务正在运行。';
    showError(requestController.signal.reason === 'timeout' ? '研究请求超时，请确认本地服务正在运行，再重新尝试。' : message);
  } finally {
    clearTimeout(timeout);
    if (requestId === sequence) { controller = null; setLoading(false); }
  }
}
function runForDay(day) { form.elements.day.value = String(day); updateDay(); markDirty(); void runResearch(); }

for (const [name, [min, max, integer]] of Object.entries(NUMERIC_FIELDS)) {
  const input = form.elements[name]; input.min = String(min); input.max = String(max); if (integer) input.step = '1';
}
form.addEventListener('submit', event => { event.preventDefault(); void runResearch(); });
form.addEventListener('input', event => { if (event.target.name === 'day') updateDay(); markDirty(); });
form.addEventListener('change', event => { if (event.target.name === 'day') { updateDay(); void runResearch(); } });
document.querySelector('#reset-button').addEventListener('click', () => { applyInputs(DEFAULTS); markDirty(); activeStage = 0; const button = document.querySelector('[data-preset="baseline"]'); button.classList.add('active'); button.setAttribute('aria-pressed', 'true'); void runResearch(); });
for (const button of document.querySelectorAll('[data-preset]')) button.addEventListener('click', () => {
  applyInputs({...DEFAULTS, ...PRESETS[button.dataset.preset]}); markDirty();
  button.classList.add('active'); button.setAttribute('aria-pressed', 'true');
  activeStage = Math.max(0, STAGES.findIndex(stage => stage.id === PRESET_STAGES[button.dataset.preset]));
  void runResearch();
});
for (const button of document.querySelectorAll('[data-day]')) button.addEventListener('click', () => runForDay(Number(button.dataset.day)));
document.querySelector('#previous-step').addEventListener('click', () => selectStage(activeStage - 1, true));
document.querySelector('#next-step').addEventListener('click', () => selectStage(activeStage + 1, true));
exportButton.addEventListener('click', () => {
  if (!result || dirty) return;
  const payload = {说明: '全仿真演示：知乎改进候选直接进入询价验样，目标市场接受度待小批试销验证；有限主题规则识别，无真实交易，法规结果仅为演练条件。', 导出时间: new Date().toISOString(), inputs: submittedInputs, result};
  const blob = new Blob([JSON.stringify(payload, null, 2)], {type: 'application/json;charset=utf-8'});
  const url = URL.createObjectURL(blob);
  const link = element('a'); link.href = url; link.download = `全仿真研究-第${submittedInputs.day}天-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.append(link); link.click(); link.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
});
updateDay(); renderNavigation(); void runResearch();
