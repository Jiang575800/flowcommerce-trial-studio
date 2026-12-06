import {checkPreferences, factors, preferenceFocus, scenarioOverrides, schemes} from './selection-preferences.mjs';

const main = {productId: 'FC-SG-TEE-001', title: '宽松棉 T 恤'};
const pages = {
  research: {title: '选品评估', path: 'selection/evaluate', action: '查询并评估'},
  cost: {title: '全链成本', path: 'cost/estimate', action: '计算成本'},
  work: {title: '推流与素材要求', path: 'promotion/plan', action: '生成推流建议'},
  monitor: {title: '竞品和站点监控', path: 'monitoring/check', action: '检查监控快照'},
};
const usMarketPage = {title: '美国站市场初筛', path: 'research/us-market', action: '生成市场初筛卡'};
const simulatedMarketPage = {title: '多市场仿真初筛', path: 'research/simulated-market', action: '生成仿真市场初筛卡'};
const marketLabels = {US: '美国', JP: '日本'};
const platformLabels = {amazon: 'Amazon', tiktok_shop: 'TikTok Shop'};
const usExamples = ['男士平角内裤', '咖啡马克杯', '折叠露营椅'];
const preferenceKey = 'flowcommerce.demo.selection-preferences.v1';
const defaultPreferences = {budget: '11000', scheme: 'platform', weights: [...schemes.platform.weights]};
function readPreferences() {
  try { return checkPreferences(JSON.parse(localStorage.getItem(preferenceKey))); }
  catch { return null; }
}
const storedPreferences = readPreferences();
const state = {
  route: null, metadata: null, metadataError: '', metadataPending: false,
  researchMode: 'research', usMarket: {query: '', page: 1, sourceMode: 'historical', market: 'US', platform: 'amazon'},
  active: main, picked: new Map(),
  selection: {query: '宽松棉 T 恤', category: '', quantity: '500', page: 1},
  preferences: storedPreferences ?? defaultPreferences, preferenceNotice: '', preferencesOpen: false,
  cost: {budget: '12000', quantities: new Map(), units: new Map()},
  promotion: {stage: 'attention_test'},
  extraMarkets: ['US', 'GB'], results: new Map(),
};
const panel = document.createElement('section');
const simulationEntry = document.createElement('a');
simulationEntry.id = 'synthetic-demo-entry';
simulationEntry.href = '/simulation';
simulationEntry.textContent = '打开男士内裤全仿真闭环';
simulationEntry.setAttribute('data-no-i18n', '');
simulationEntry.style.cssText = 'display:inline-block;margin:0 0 1rem;padding:.7rem 1rem;border-radius:8px;background:#174e45;color:#fff;text-decoration:none;font-weight:600';
document.querySelector('#trial-host').before(simulationEntry);
panel.id = 'demo-api-panel';
panel.setAttribute('data-no-i18n', '');
panel.setAttribute('aria-labelledby', 'demo-api-heading');
document.querySelector('#trial-host').before(panel);

const style = document.createElement('style');
style.textContent = `
#demo-api-panel{margin:0 0 1.35rem;padding:clamp(1rem,2vw,1.5rem);border:1px solid #cdc9be;border-radius:14px;background:#fffdf8;color:#24281f}
#content:has(#demo-api-panel[data-demo-selection-active]) > :is(#trial-host,#flow-host){display:none!important}
#content:has(#demo-api-panel[data-us-market-active]) > :is(#context,#trial-host,#flow-host){display:none!important}
#content:has(#demo-api-panel[data-us-market-active]) .context-shortcuts{display:none!important}
#demo-api-panel [hidden]{display:none!important}
#demo-api-panel header{display:flex;gap:.75rem;justify-content:space-between;align-items:baseline;flex-wrap:wrap}
#demo-api-panel h2,#demo-api-panel h3,#demo-api-panel p{margin:.3rem 0 .65rem}
#demo-api-panel h2{font-size:1.35rem}
#demo-api-panel p,#demo-api-panel small{overflow-wrap:anywhere}
#demo-api-panel ul{margin:.3rem 0 .8rem;padding-inline-start:1.4rem}
#demo-api-panel fieldset{border:1px solid #dedacf;border-radius:8px;margin:.7rem 0;padding:.6rem;min-width:0}
#demo-api-panel .demo-fields{display:flex;align-items:end;gap:.75rem;flex-wrap:wrap;margin:.55rem 0}
#demo-api-panel .demo-fields label{display:grid;gap:.2rem;font-size:.9rem}
#demo-api-panel label:has(input[type=checkbox],input[type=radio]){display:inline-flex;gap:.35rem;align-items:center;margin-inline-end:.65rem}
#demo-api-panel label input:is([type=checkbox],[type=radio]){margin:0;width:auto}
#demo-api-panel small.demo-caption{display:inline}
#demo-api-panel input,#demo-api-panel select{border:1px solid #a9a69c;border-radius:6px;background:white;color:#24281f;padding:.4rem .55rem;max-width:100%}
#demo-api-panel button{border:1px solid #a9a69c;border-radius:7px;background:white;color:#24281f;padding:.4rem .65rem;cursor:pointer}
#demo-api-panel button[type=submit]{background:#233f35;color:white;border-color:#233f35}
#demo-api-panel button:disabled{opacity:.5;cursor:default}
#demo-api-panel button[aria-pressed=true]{background:#e5ede5;border-color:#577263;color:#244637}
#demo-api-panel .demo-preference-weights{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,6rem),1fr));gap:.55rem}
#demo-api-panel .demo-preference-weights label{display:grid;gap:.25rem;min-width:0}
#demo-api-panel .demo-preference-weights input{width:100%;min-width:0}
#demo-api-panel .us-market-search label{flex:1 1 16rem;min-width:0}
#demo-api-panel .us-market-summary{border:1px solid #a9c0ac;border-radius:10px;background:#f3f7ed;padding:1rem;margin:.9rem 0}
#demo-api-panel .us-market-metrics{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,10rem),1fr));gap:.6rem;margin:.8rem 0}
#demo-api-panel .us-market-metrics>div{background:#fffdf8;padding:.6rem;border-radius:6px}
#demo-api-panel .us-market-metrics dd{margin:0;font-size:1.05rem;font-weight:600;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}
#demo-api-panel .us-market-metrics dt{font-size:.86rem;color:#575b52}
#demo-api-panel .us-market-gaps{border-inline-start:3px solid #b7813d;padding-inline-start:.75rem}
#demo-api-panel .us-market-results{margin:.8rem 0}
#demo-api-panel .us-market-results h3{overflow-wrap:anywhere}
#demo-api-panel .demo-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,17rem),1fr));gap:.7rem;margin:.75rem 0}
#demo-api-panel .demo-cards>article{border:1px solid #dedacf;border-radius:8px;padding:.75rem;min-width:0}
#demo-api-panel .demo-actions{display:flex;flex-wrap:wrap;align-items:center;gap:.45rem;margin:.45rem 0}
#demo-api-panel .demo-caption{font-size:.86rem;color:#575b52}
#demo-api-panel .demo-error{color:#a63229}
#demo-api-panel details{margin:.55rem 0}
#demo-api-panel summary{cursor:pointer}
#demo-api-panel pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:23rem;overflow:auto;font-size:.8rem;background:#f4f2ed;padding:.65rem}
#demo-api-panel img,#demo-api-panel video{display:block;width:min(100%,17rem);max-height:11rem;object-fit:contain}
`;
document.head.append(style);

const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (character) =>
  ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[character]));
const money = (value) => value ? new Intl.NumberFormat('zh-CN', {style: 'currency', currency: value.currency})
  .format(value.amountMinor / 100) : '待核';
const moneyRange = (value) => !value ? '待核' : value.low.amountMinor === value.high.amountMinor
  ? money(value.low) : money(value.low) + ' 至 ' + money(value.high);
const budget = (value) => value === '' ? undefined : {amountMinor: Math.round(Number(value) * 100), currency: 'CNY'};
const label = (value) => ({
  eligible: '可试', blocked: '门槛未达', needs_evidence: '待核', calculated: '已计算', not_feasible: '采购量未达',
  covered: '预算可覆盖', exceeded: '超预算', not_set: '未输入预算', complete: '覆盖完整', partial: '部分数据待补',
  unsupported: '当前范围未覆盖', comparable: '可比较', needs_source: '待补来源', not_covered: '未覆盖',
  incompatible: '口径不可比', applicable: '适用', below_moq: '未达起订量', expired: '已过有效期',
  added: '新增', removed: '移除', changed: '变化', allowed: '通过', restricted: '待核限制', prohibited: '阻断',
  unknown: '待核', export: '出口', import: '进口', listing: '刊登', fit: '版型',
  demand: '需求', competition: '竞争友好度', margin: '毛利潜力', supply: '供货', content: '素材就绪度',
  impressions: '曝光', clicks: '点击', ctr: '点击率', orders: '订单', conversion_rate: '转化率', acquisition_cost: '获客成本',
  procurement: '采购', packaging: '包装', domestic_freight: '国内提货', linehaul: '头程海运', customs_tax: '税清',
  warehouse_receiving: '海外仓入库', warehouse_storage: '海外仓仓储', warehouse_handling: '海外仓拣货',
  last_mile: '尾程服务', platform_shipping: '平台邮费', commission: '平台抽佣', other: '其他',
  at_stocking: '备货时', at_order: '订单时',
})[value] ?? value;

const text = escapeHtml;
const entryList = (entries) => entries.length ? '<ul>' + entries.map((entry) => '<li>' + entry + '</li>').join('') + '</ul>' : '';
const evidence = (ids) => ids?.length ? ' <small class="demo-caption">[' + text(ids.join('、')) + ']</small>' : '';
const cardGrid = (cards) => '<div class="demo-cards">' + cards.map((card) => '<article>' + card + '</article>').join('') + '</div>';
const chooseRows = () => state.picked.size ? [...state.picked.values()] : [{product: state.active, quantity: 500}];
const actionButton = (action, title, more = '') => `<button type="button" data-demo-action="${action}" ${more}>${title}</button>`;
const currentView = () => state.route === 'research' ? state.researchMode : state.route;
const currentMarketPage = () => state.usMarket.sourceMode === 'simulated' ? simulatedMarketPage : usMarketPage;
const number = new Intl.NumberFormat('zh-CN');
const dollars = new Intl.NumberFormat('en-US', {style: 'currency', currency: 'USD'});
const formatCount = (value) => Number.isFinite(value) ? number.format(value) : '待核';
const formatPrice = (value) => Number.isFinite(value) ? dollars.format(value) : '待核';
const factorTitles = {
  demand: '市场需求', competition: '竞争机会', margin: '盈利空间', supply: '供应可行性', content: '内容潜力',
};
const usEvidenceToCollect = {
  demand: '优先补美国站同类商品的近期需求和价格走势。',
  competition: '优先补美国站同类商品的品牌分布和竞争情况。',
  margin: '优先补同规格供应商确认价、头程、平台费和履约费。',
  supply: '优先补同规格货源的起订量、交期和装箱资料。',
  content: '优先核对美国站买家评论与知乎场景，再验证可展示的卖点。',
};

function trialPreset() {
  return state.metadata?.weightPresets.find(preset => preset.id === state.metadata.defaultWeightPresetId);
}

function preferencesView(isUs) {
  const preferences = state.preferences;
  const title = schemes[preferences.scheme]?.label ?? '自定义权重';
  const cap = preferences.budget === '' ? '预算不限' : money(budget(preferences.budget));
  const preset = trialPreset();
  const effective = preset ? {...preset.weights, ...scenarioOverrides(preferences, preset)} : null;
  const note = isUs
    ? state.usMarket.sourceMode === 'simulated'
      ? '已保留备货预算和权重。当前只展示仿真分区的商品样本；预算与综合评分需后续规格、报价及履约数据，尚不参与本页市场统计。'
      : `已带入备货预算和权重。预算在拿到美国站对应的采购与履约报价后核对。历史初筛仍按本页关键词查样本。<br><strong>按当前侧重点</strong> · ${usEvidenceToCollect[preferenceFocus(preferences)]}`
    : effective
      ? '本次样例的预算参与准入，需求与供货权重锁定。其余权重按偏好比例分配。实际权重 ' +
        factors.map(factor => factorTitles[factor] + ' ' + effective[factor] + '%').join(' · ')
      : '预算用于首批备货。样例目录载入后会显示本次实际生效的权重。';
  return `<details id="demo-shared-preferences" ${state.preferencesOpen ? 'open' : ''}>
    <summary>共享试销偏好 · ${text(cap)} · ${text(title)}</summary>
    <form data-demo-preferences>
      <fieldset><legend>在市场初筛与新加坡样例间保留</legend>
        <div class="demo-fields">
          <label>首批备货预算（人民币）<input type="number" name="preferenceBudget" min="0" step="0.01" placeholder="留空为不限" value="${text(preferences.budget)}"></label>
          <label>选品侧重点<select name="preferenceScheme">
            ${[...Object.entries(schemes).map(([key, scheme]) => [key, scheme.label]), ['custom', '自定义权重']]
              .map(([key, label]) => `<option value="${key}" ${key === preferences.scheme ? 'selected' : ''}>${text(label)}</option>`).join('')}
          </select></label>
        </div>
        <div class="demo-preference-weights">${factors.map((factor, index) =>
          `<label>${factorTitles[factor]}（%）<input name="weight:${factor}" type="number" min="0" max="100" step="0.01" required value="${text(preferences.weights[index])}"></label>`).join('')}</div>
        <div class="demo-actions"><button type="submit">保存偏好</button>
          ${actionButton('import-preferences', '带入旧页面偏好')}
        </div>
        <p class="demo-caption">手动调整时，五项合计 100%。</p>
        <p class="demo-error" data-preference-error role="alert" hidden></p>
      </fieldset>
    </form>
  </details>
  <p class="demo-caption" data-preference-effect>${note}</p>
  ${state.preferenceNotice ? '<p class="demo-caption" role="status">' + text(state.preferenceNotice) + '</p>' : ''}`;
}

function storePreferences(input, errorTarget) {
  const checked = checkPreferences(input);
  if (!checked) {
    errorTarget.textContent = '请核对预算，以及每项 0% 至 100%、合计 100% 的权重。';
    errorTarget.hidden = false;
    return;
  }
  capture(currentView(), evaluationForm(true));
  state.preferences = checked;
  state.results.delete('research');
  state.preferencesOpen = false;
  try {
    localStorage.setItem(preferenceKey, JSON.stringify(state.preferences));
    state.preferenceNotice = '已保存。切换站点可继续使用这份偏好。';
  } catch {
    state.preferenceNotice = '偏好已应用到本次会话，浏览器未能保存。';
  }
  render();
  panel.querySelector('#demo-shared-preferences summary')?.focus({preventScroll: true});
}

function kaggleLink(url) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' && parsed.hostname === 'www.kaggle.com' && !parsed.username && !parsed.password) return parsed.href;
  } catch {}
  return null;
}

async function api(path, body) {
  const response = await fetch('/api/v1/' + path, body === undefined ? {} : {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(value.message || '本机接口未响应。');
  return value;
}

async function loadMetadata() {
  if (state.metadataPending || state.metadata) return;
  state.metadataPending = true;
  state.metadataError = '';
  render();
  try { state.metadata = await api('catalog/metadata'); }
  catch (error) { state.metadataError = error.message; }
  finally { state.metadataPending = false; render(); }
}

function selectionForm() {
  const {query, quantity, category} = state.selection;
  const options = [{id: '', label: '全部类目'}, ...state.metadata.categories].map(({id, label: title}) =>
    `<option value="${text(id)}" ${category === id ? 'selected' : ''}>${text(title)}</option>`).join('');
  return `<div class="demo-fields">
    <label>商品关键词<input name="query" maxlength="120" value="${text(query)}"></label>
    <label>类目<select name="category">${options}</select></label>
    <label>采购量<input name="quantity" type="number" min="1" step="1" required value="${text(quantity)}"></label>
  </div>`;
}

function inputFields(route) {
  if (route === 'usMarket') return `<div class="demo-fields us-market-search">
    ${state.usMarket.sourceMode === 'simulated' ? `
    <label>仿真国家<select name="usCountry">${Object.entries(marketLabels).map(([value, name]) => `<option value="${value}" ${state.usMarket.market === value ? 'selected' : ''}>${name}</option>`).join('')}</select></label>
    <label>仿真平台<select name="usPlatform">${Object.entries(platformLabels).map(([value, name]) => `<option value="${value}" ${state.usMarket.platform === value ? 'selected' : ''}>${name}</option>`).join('')}</select></label>` : ''}
    <label>商品关键词<input name="usQuery" maxlength="120" required placeholder="例如：男士平角内裤或 boxer briefs" value="${text(state.usMarket.query)}"></label>
  </div>
  <div class="demo-actions" aria-label="示例关键词">${usExamples.map((query) =>
    actionButton('us-example', text(query), `data-query="${text(query)}"`)).join('')}</div>
  <p class="demo-caption">支持英文标题关键词和部分中文映射词；未映射中文请改用英文。${state.usMarket.sourceMode === 'simulated' ? '四个市场由同一美国历史母表分配生成，每条商品只分到一处；价格与购买档位仍是美国 2023 年 9 月来源值。' : '类目和商品匹配基于 2023 年 9 月公开快照。'}</p>`;
  if (route === 'research') return selectionForm();
  if (route === 'cost') return `<fieldset><legend>报价商品与采购量</legend>${chooseRows().map(({product, quantity}) => {
    const id = product.productId;
    return `<div class="demo-fields">
      <strong>${text(product.title)} · ${text(id)}</strong>
      <label>采购量<input type="number" min="1" step="1" required name="qty:${text(id)}" value="${text(state.cost.quantities.get(id) || quantity)}"></label>
      <label>每单件数<input type="number" min="1" step="1" required name="units:${text(id)}" value="${text(state.cost.units.get(id) || 1)}"></label>
    </div>`;
  }).join('')}</fieldset>
  <div class="demo-fields"><label>联合预算（CNY）<input name="budget" type="number" min="0" step="0.01" value="${text(state.cost.budget)}"></label></div>`;
  if (route === 'work') return `<fieldset><legend>推广阶段</legend>
    <label><input name="stage" type="radio" value="attention_test" ${state.promotion.stage === 'attention_test' ? 'checked' : ''}> 曝光试测</label>
    <label><input name="stage" type="radio" value="conversion_test" ${state.promotion.stage === 'conversion_test' ? 'checked' : ''}> 转化验证</label></fieldset>`;
  return `<fieldset><legend>监控站点</legend><span>SG（基准）</span>
    ${['US', 'GB'].map((market) => `<label><input type="checkbox" name="markets" value="${market}" ${state.extraMarkets.includes(market) ? 'checked' : ''}> ${market}</label>`).join('')}</fieldset>`;
}

function capture(route, form) {
  if (!form) return;
  const data = new FormData(form);
  if (route === 'usMarket') {
    state.usMarket.query = data.get('usQuery') ?? state.usMarket.query;
    setMarketSelection({market: data.get('usCountry') ?? state.usMarket.market,
      platform: data.get('usPlatform') ?? state.usMarket.platform});
  }
  else if (route === 'research') {
    const {query, category, quantity} = Object.fromEntries(data);
    Object.assign(state.selection, {query, category, quantity});
  } else if (route === 'cost') {
    state.cost.budget = data.get('budget');
    for (const {product: {productId: id}} of chooseRows()) {
      state.cost.quantities.set(id, data.get('qty:' + id));
      state.cost.units.set(id, data.get('units:' + id));
    }
  } else if (route === 'work') state.promotion.stage = data.get('stage');
  else state.extraMarkets = data.getAll('markets');
}

function requestFor(route) {
  if (route === 'usMarket') return {query: state.usMarket.query.trim(), page: state.usMarket.page, pageSize: 12,
    ...(state.usMarket.sourceMode === 'simulated' ? {market: state.usMarket.market, platform: state.usMarket.platform} : {})};
  const context = {datasetVersion: state.metadata.defaultDatasetVersion, market: 'SG', platform: 'amazon'};
  if (route === 'research') {
    const params = state.selection;
    const preset = trialPreset();
    return {...context, productQuery: params.query.trim() || undefined, categoryId: params.category || undefined,
      quantity: Number(params.quantity), budget: budget(state.preferences.budget), page: params.page,
      weightPresetId: preset?.id, weightOverrides: scenarioOverrides(state.preferences, preset)};
  }
  if (route === 'cost') return {...context, budget: budget(state.cost.budget), items: chooseRows().map(({product: {productId}, quantity}) => ({
    productId, quantity: Number(state.cost.quantities.get(productId) || quantity), unitsPerOrder: Number(state.cost.units.get(productId) || 1),
  }))};
  if (route === 'work') return {...context, productId: state.active.productId, stage: state.promotion.stage};
  return {...context, productId: state.active.productId, markets: ['SG', ...state.extraMarkets]};
}

function usMarketResult(data) {
  const {query, snapshot, simulation, match, metrics, products, evidenceGaps, status, pagination} = data;
  const isSimulated = Boolean(simulation);
  const marketName = `${marketLabels[data.market] ?? data.market} · ${platformLabels[data.platform] ?? data.platform}`;
  const {count, terms, category, mode} = match;
  const {pricedCount, priceP25, priceMedian, priceP75, purchaseSignalCount, purchaseTiers} = metrics;
  const pageCount = Math.max(1, Math.ceil(pagination.total / pagination.pageSize));
  const statusLabel = {
    historical_lead: '有历史样本 · 近期表现待核',
    simulation_lead: '有仿真样本 · 目标市场实际表现待核',
    insufficient_sample: isSimulated ? '仿真分区样本较少 · 证据不足' : '历史样本较少 · 证据不足',
    no_match: isSimulated ? '当前仿真市场未找到匹配商品' : '本快照未找到匹配商品',
  }[status] ?? '证据待核';
  const date = typeof snapshot.month === 'string' && /^\d{4}-\d{2}$/.test(snapshot.month)
    ? snapshot.month.replace('-', ' 年 ') + ' 月' : '采集月份待核';
  const source = kaggleLink(snapshot.datasetUrl);
  const matchBasis = terms.length ? '标题词：' + terms.join('、') + (category ? ' · 类目：' + category : '')
    : mode === 'unsupported_chinese' ? '请换用英文商品词，或使用上方已有映射的中文示例。' : '';
  const priceBand = Number.isFinite(priceP25) && Number.isFinite(priceP75)
    ? formatPrice(priceP25) + '–' + formatPrice(priceP75) : '待核';
  return `<section class="us-market-results" aria-label="市场初筛结果">
    <div class="us-market-summary">
      <h3>${text(query)} · ${text(statusLabel)}</h3>
      ${isSimulated ? `<p><strong>${text(marketName)} · 仿真市场</strong></p>
        <p class="demo-caption">国家和平台由母表分配生成，非目标市场实测。价格、评分和购买档位沿用美国 Amazon 历史来源，价格单位 USD。仿真版本 ${text(simulation.version)}。</p>` : ''}
      <p class="demo-caption">${isSimulated ? '来源数据日期' : '数据日期'} ${text(date)} · 美国 Amazon 历史快照${source ? ` · <a href="${text(source)}" target="_blank" rel="noreferrer">Asaniczka / Kaggle v17 / ODC-By</a>` : ''}</p>
      ${matchBasis ? '<p class="demo-caption">' + text(matchBasis) + '</p>' : ''}
      <dl class="us-market-metrics">
        ${isSimulated ? `<div><dt>历史母表商品总量</dt><dd>${formatCount(snapshot.rowCount)}</dd></div>
        <div><dt>当前仿真市场分区</dt><dd>${formatCount(simulation.marketRowCount)}</dd><small>${formatCount(simulation.marketCategoryCount)} 个来源类目</small></div>` : ''}
        <div><dt>${isSimulated ? '分区内匹配商品' : '匹配商品（ASIN）'}</dt><dd>${formatCount(count)}</dd></div>
        <div><dt>中间 50% 历史刊登价（USD）</dt><dd>${priceBand}</dd><small>中位数 ${formatPrice(priceMedian)} · 有价 ${formatCount(pricedCount)} 款</small></div>
        <div><dt>记录到正数购买档位</dt><dd>${formatCount(purchaseSignalCount)} / ${formatCount(count)}</dd><small>缺信号或零值按未知处理</small></div>
      </dl>
      ${purchaseTiers.length ? '<details><summary>查看购买信号分布</summary>' +
        entryList(purchaseTiers.map(({value, count: items}) => formatCount(value) + '+ 档 · ' + formatCount(items) + ' 款')) + '</details>' : ''}
      ${simulation?.markets?.length ? '<details><summary>查看四个仿真市场的商品分配</summary>' +
        entryList(simulation.markets.map(item => text(`${marketLabels[item.market] ?? item.market} · ${platformLabels[item.platform] ?? item.platform}`) + '：' + formatCount(item.rowCount) + ' 条')) + '</details>' : ''}
    </div>
    <section class="us-market-gaps" aria-label="证据还差什么">
      <h3>证据还差什么</h3>
      ${entryList(evidenceGaps.map((gap) => '<strong>' + text(gap.label) + '</strong> · ' + text(gap.detail)))}
    </section>
    ${products.length ? `<h3>匹配商品</h3>
      <p class="demo-caption">列表按来源记录的购买档位、评分数排列。${isSimulated ? '当前仿真市场内的全部匹配商品' : '全部匹配商品'}计入初筛统计；购买档位不是精确月销量。</p>
      ${cardGrid(products.map((product) => {
        const sourceAsin = product.sourceAsin ?? product.asin;
        const link = /^[A-Z0-9]{10}$/.test(sourceAsin)
          ? `<a href="https://www.amazon.com/dp/${sourceAsin}" target="_blank" rel="noreferrer">${isSimulated ? '美国历史来源商品' : '查看 Amazon 美国站商品'}</a>` : '';
        return `<h3>${text(product.title)}</h3>
          ${isSimulated ? `<p class="demo-caption">模拟记录 ${text(product.simulationId)} · ${text(marketName)}</p>` : ''}
          <p class="demo-caption">${isSimulated ? '来源 ASIN ' : ''}${text(sourceAsin)}${product.category ? ' · ' + text(product.category) : ''}</p>
          <p>${formatPrice(product.price)} · 评分 ${product.stars > 0 ? text(product.stars) : '待核'} ·
          ${product.reviews > 0 ? formatCount(product.reviews) + ' 条评分' : '评分数待核'}</p>
          <p>购买信号 ${product.purchaseSignal > 0 ? formatCount(product.purchaseSignal) + '+ 档' : '未知'} ${link}</p>`;
      }))}
      <div class="demo-actions" aria-label="市场商品分页">
        ${actionButton('us-page', '上一页', `data-page="${pagination.page - 1}" ${pagination.page <= 1 ? 'disabled' : ''}`)}
        <span>第 ${formatCount(pagination.page)} / ${formatCount(pageCount)} 页</span>
        ${actionButton('us-page', '下一页', `data-page="${pagination.page + 1}" ${pagination.page >= pageCount ? 'disabled' : ''}`)}
      </div>` : ''}
    <details><summary>查看初筛接口回包</summary><pre>${text(JSON.stringify(data, null, 2))}</pre></details>
  </section>`;
}

function selectionResult(data) {
  const weights = data.scoring?.effectiveWeights ?? {};
  const pagesTotal = Math.max(1, Math.ceil(data.total / data.pageSize));
  return `<p>命中 ${data.total} 条 · 第 ${data.page} / ${pagesTotal} 页 · ${Object.entries(weights).map(([key, value]) => text(label(key)) + ' ' + value + '%').join(' / ')}</p>
    ${cardGrid(data.items.map((row) => {
      const {product, status, tradeGate, logistics, stockingCash, reviewSummary, improvements, factors} = row;
      const id = text(product.productId);
      return `<h3>${text(product.title)}</h3><p>${id} · <strong>${label(status)}</strong>
        ${row.score === null ? '' : ' · ' + row.score + ' 分'}</p>
        ${entryList(row.reasons.map(text))}
        <p>${logistics.grossWeightG == null ? '运输条件待核' : logistics.cartonCount + ' 箱 · ' + (logistics.grossWeightG / 1000).toFixed(1) + ' kg · ' + logistics.unitsPerCarton + ' 件/箱'}
        · 备货 ${moneyRange(stockingCash)}${evidence(logistics.evidenceIds)}</p>
        ${tradeGate.checks ? '<p>' + Object.entries(tradeGate.checks).map(([key, value]) => label(key) + ' ' + label(value)).join(' · ') + evidence(tradeGate.evidenceIds) + '</p>' : ''}
        ${row.score !== null ? '<p class="demo-caption">' + Object.entries(factors).map(([key, value]) => label(key) + ' ' + (value ?? '待核')).join(' · ') + '</p>' : ''}
        ${reviewSummary ? '<details><summary>评论样本 ' + reviewSummary.sampleSize + ' 条</summary>' +
          entryList([...reviewSummary.positive.map((item) => ['优评', item]), ...reviewSummary.negative.map((item) => ['差评', item])]
            .map(([kind, item]) => kind + ' · ' + text(item.summary) + '（' + item.count + '）' + evidence(item.evidenceIds))) +
          entryList(improvements.map((item) => text(item.action + ' ' + item.verification) + evidence(item.evidenceIds))) + '</details>' : ''}
        <div class="demo-actions"><label><input type="checkbox" data-demo-pick="${id}" ${state.picked.has(product.productId) ? 'checked' : ''}> 加入核价</label>
        ${actionButton('open-product', '设为演示商品', `data-product="${id}"`)}</div>`;
    }))}
    <div class="demo-actions">${actionButton('page', '上一页', `data-page="${data.page - 1}" ${data.page <= 1 ? 'disabled' : ''}`)}
    ${actionButton('page', '下一页', `data-page="${data.page + 1}" ${data.page >= pagesTotal ? 'disabled' : ''}`)}</div>`;
}

function costResult(data) {
  const {combined} = data;
  return `<p><strong>合计备货 ${moneyRange(combined.stockingCash)}</strong> · ${label(combined.budgetStatus)} · 已知小计 ${moneyRange(combined.knownStockingSubtotal)}</p>
    ${combined.deduplicatedFees.length ? '<p class="demo-caption">同笔费用去重 ' + text(combined.deduplicatedFees.join('、')) + '</p>' : ''}
    ${cardGrid(data.items.map((item) => `<h3>${text(item.title)} · ${item.quantity} 件</h3>
      <p>${text(item.productId)} · ${label(item.status)} · 每单 ${item.unitsPerOrder} 件</p>
      <p>采购 ${money(item.purchaseTotal)} · 首批现金 ${moneyRange(item.stockingCash)}</p>
      <p>每单贡献 ${moneyRange(item.contributionPerOrder)} · 单件贡献 ${moneyRange(item.contributionPerUnit)}</p>
      <p>每单已知成本 ${moneyRange(item.knownFeesSubtotal)}</p>
      ${entryList(item.quotes.map((quote) => text(quote.supplier) + ' · ' + label(quote.status) + ' · ' + money(quote.unitPrice) + ' / 件' + evidence(quote.evidenceIds)))}
      <details><summary>查看费用和到账口径</summary>
      ${entryList(item.fees.map((fee) => label(fee.kind) + ' · ' + moneyRange(fee.amount) + ' · ' + text(fee.basisDefinition) +
        (fee.includedInFeeId ? ' · 已含于 ' + text(fee.includedInFeeId) : '') + evidence(fee.evidenceIds)))}
      ${entryList(item.taxAdjustments.map((item) => text(item.label) + ' · ' + money(item.amount) + ' · 资格和到账待核' + evidence(item.evidenceIds)))}</details>`))}`;
}

function promotionResult(data) {
  const review = data.creativeReview;
  return `<p>受众假设 · ${text(data.audience.description)}${evidence(data.audience.evidenceIds)}</p>
    ${entryList(data.facts.map((fact) => text(fact.label) + ' · ' + text(fact.value ?? '待核') + evidence(fact.evidenceIds)))}
    ${cardGrid([...data.organic.map((item) => ['自然内容', item]), ...data.paid.map((item) => ['可选付费', item])].map(([kind, item]) =>
      `<h3>${kind} · ${text(item.tactic)}</h3><p>${text(item.reason ?? item.stopCondition)}${evidence(item.evidenceIds)}</p>
      <p>观察 ${item.metrics.map((metric) => label(metric)).join('、')}</p>`))}
    <h3>素材审核</h3>
    ${entryList([
      review.aiVideoNoVisibleFace ? 'AI 视频逐镜检查，画面无可见人脸。' : '',
      review.amazonAiImageVideoDisclosure ? 'Amazon 商品详情 AI 图片和视频须有可见标识，预览和导出成品分别核对。' : '',
      review.restrictedTermsCheck ? '团队禁词示例 · ' + text(review.restrictedTerms?.join('、')) : '',
    ].filter(Boolean))}
    ${cardGrid((data.assets ?? []).map((asset) => `<h3>${text(asset.label)}</h3>${asset.type === 'video'
      ? `<video controls playsinline preload="metadata" src="${text(asset.url)}"></video>`
      : `<img src="${text(asset.url)}" alt="${text(asset.label)}">`}${evidence(asset.evidenceIds)}`))}`;
}

function monitoringResult(data) {
  return `${entryList(data.activityObservations.map((row) => text(row.market + ' · ' + row.label) +
    (row.window ? ' · ' + text(row.window.start.slice(0, 10)) + ' 起' : '') + evidence(row.evidenceIds)))}
    ${entryList(data.metricComparisons.map((row) => text(row.basis) + ' · ' + (row.metric === 'period_units' ? '销量' : '退货') +
      ' · ' + (row.before ?? '待补') + ' → ' + (row.after ?? '待补') + ' 件 · ' +
      (row.changePct === null ? text(row.reason ?? label(row.status)) : (row.changePct > 0 ? '+' : '') + row.changePct + '%') + evidence(row.evidenceIds)))}
    ${cardGrid(data.listingDiffs.map((row) => `<h3>${text(row.market)} · ${label(row.status)}</h3>
      <p>${text(row.mappedListingId)}${evidence(row.evidenceIds)}</p>
      <p class="demo-caption">${text(row.beforeObservedAt ?? '待补')} → ${text(row.afterObservedAt ?? '待补')}</p>
      ${entryList([...row.variants, ...row.keywords].map((change) => text(change.key) + ' · ' + label(change.change) +
        ' · ' + text(change.before ?? '空') + ' → ' + text(change.after ?? '空') + evidence(change.evidenceIds)))}`))}
    <p>${text(data.interpretation)}</p>`;
}

const resultView = {research: selectionResult, cost: costResult, work: promotionResult, monitor: monitoringResult};

function resultContent(route, data) {
  const sources = data.sources.map((source) => {
    const link = source.url && /^https:\/\//.test(source.url) ? ` <a href="${text(source.url)}" target="_blank" rel="noreferrer">上游记录</a>` : '';
    return text(source.id + ' · ' + source.label + (source.basis ? ' · ' + source.basis : '')) + link;
  });
  return `<p class="demo-caption">接口回包 · ${label(data.dataStatus)} · ${text(data.datasetVersion)}</p>
    ${resultView[route](data)}
    ${data.missing.length ? '<details><summary>待补数据 ' + data.missing.length + ' 项</summary>' + entryList(data.missing.map((item) =>
      text([item.productId, item.market, item.reason].filter(Boolean).join(' · ')))) + '</details>' : ''}
    <details><summary>证据来源 ${sources.length} 项</summary>${entryList(sources)}</details>
    <details><summary>接口原始回包 · ${text(data.requestId)}</summary><pre>${text(JSON.stringify(data, null, 2))}</pre></details>`;
}

function render() {
  const route = currentView();
  const isUs = route === 'usMarket';
  const isSimulated = isUs && state.usMarket.sourceMode === 'simulated';
  panel.toggleAttribute('data-demo-selection-active', state.route === 'research');
  panel.toggleAttribute('data-us-market-active', isUs);
  panel.hidden = !pages[state.route];
  if (panel.hidden) return;
  const page = isUs ? currentMarketPage() : pages[route];
  const result = state.results.get(route);
  const notice = (!isUs && state.metadataError) || result?.error || '';
  panel.innerHTML = `<header><h2 id="demo-api-heading">${page.title} · 流程演示</h2>
    <small class="demo-caption">${isSimulated ? text(marketLabels[state.usMarket.market] + ' · ' + platformLabels[state.usMarket.platform]) + ' · 仿真分区' : isUs ? 'Amazon 美国站 · Kaggle 公开历史数据' : 'Amazon SG · ' + text(state.metadata?.defaultDatasetVersion ?? '本机样例')}</small></header>
    ${isUs ? `<p class="demo-caption">${isSimulated ? '选择仿真国家、平台，再输入商品关键词。统计在对应分区内计算；法规过滤和任意品类的试销闭环尚未接入本页。' : '输入想做的商品，按标题筛出可对照样本，并生成历史市场初筛卡。'}</p>`
      : '<p class="demo-caption">当前演示商品 ' + text(state.active.title) + ' · ' + text(state.active.productId) + ' · 模拟业务数据</p>'}
    ${isUs ? '' : `<div class="demo-actions" aria-label="新加坡演示流程">
    ${Object.entries(pages).map(([key, {title}]) => actionButton('go', title, `data-page-route="${key}" ${key === state.route ? 'disabled' : ''}`)).join('')}
    </div>`}
    ${state.route === 'research' ? `<div class="demo-actions" aria-label="选择选品演示范围">
      ${actionButton('market-mode', '多市场 · 仿真初筛', `data-research-mode="usMarket" data-source-mode="simulated" aria-pressed="${isSimulated}"`)}
      ${actionButton('market-mode', '美国站 · 历史原表', `data-research-mode="usMarket" data-source-mode="historical" aria-pressed="${isUs && !isSimulated}"`)}
      ${actionButton('market-mode', '新加坡站 · 试销核算样例', `data-research-mode="research" aria-pressed="${!isUs}"`)}
    </div>` : ''}
    ${state.route === 'research' ? preferencesView(isUs) : ''}
    ${isUs || state.metadata ? `<form data-demo-evaluate><fieldset ${result?.pending && !isUs ? 'disabled' : ''}>
      ${inputFields(route)}<div class="demo-actions"><button type="submit" ${result?.pending ? 'disabled' : ''}>${page.action}</button>
      ${route === 'research' ? actionButton('go', '核价已选 ' + state.picked.size + ' 款', 'id="demo-cost-picks" data-page-route="cost" ' + (state.picked.size ? '' : 'disabled')) : ''}
      </div></fieldset></form>` : state.metadataPending ? '<p role="status">正在读取本机目录…</p>' : actionButton('retry', '重试读取本机目录')}
    ${notice ? '<p class="demo-error" role="alert">' + text(notice) + '</p>' : ''}
    <div aria-live="polite">${result?.pending ? '<p>正在请求演示接口…</p>' :
      result?.data ? isUs ? usMarketResult(result.data) : resultContent(route, result.data) : ''}</div>`;
}

function evaluationForm(onlyEnabled = false) {
  const form = panel.querySelector('form[data-demo-evaluate]');
  return onlyEnabled && !form?.querySelector('fieldset:enabled') ? null : form;
}

async function run(route, page = 1) {
  const form = evaluationForm();
  if (!form || !form.reportValidity() || state.results.get(route)?.pending) return;
  capture(route, form);
  if (route === 'research') state.selection.page = page;
  if (route === 'usMarket') state.usMarket.page = page;
  const body = requestFor(route);
  const pending = {pending: true};
  state.results.set(route, pending);
  render();
  let result;
  try { result = {data: await api((route === 'usMarket' ? currentMarketPage() : pages[route]).path, body), body}; }
  catch (error) { result = {error: error.message}; }
  if (state.results.get(route) !== pending) return;
  state.results.set(route, result);
  if (currentView() === route) {
    render();
    if (route === 'usMarket') panel.querySelector('[name=usQuery]')?.focus({preventScroll: true});
  }
}

function setMarketSelection({sourceMode = state.usMarket.sourceMode, market = state.usMarket.market, platform = state.usMarket.platform}) {
  if (!['historical', 'simulated'].includes(sourceMode) || !Object.hasOwn(marketLabels, market) || !Object.hasOwn(platformLabels, platform)) return false;
  if (sourceMode === state.usMarket.sourceMode && market === state.usMarket.market && platform === state.usMarket.platform) return false;
  Object.assign(state.usMarket, {sourceMode, market, platform, page: 1});
  // 清除同一个 pending 对象，使较晚返回的旧市场回执无法覆盖新选择。
  state.results.delete('usMarket');
  return true;
}

function setResearchMode(mode, sourceMode) {
  if (mode !== 'research' && mode !== 'usMarket') return;
  if (state.route === 'research') capture(currentView(), evaluationForm(true));
  if (state.researchMode !== mode) {
    state.usMarket.page = 1;
    state.results.delete('usMarket');
  }
  if (mode === 'usMarket' && sourceMode) setMarketSelection({sourceMode});
  state.researchMode = mode;
  render();
  if (state.route === 'research' && mode === 'research') loadMetadata();
  if (state.route === 'research' && mode === 'usMarket') panel.querySelector('[name=usQuery]')?.focus({preventScroll: true});
}

function syncPage() {
  const route = window.Integration?.route;
  if (route === state.route) return;
  if (pages[state.route]) capture(currentView(), evaluationForm(true));
  state.route = route;
  render();
  if (pages[route] && currentView() !== 'usMarket') loadMetadata();
}

panel.addEventListener('submit', (event) => {
  event.preventDefault();
  if (event.target.matches('form[data-demo-preferences]')) {
    const values = new FormData(event.target);
    storePreferences({
      budget: values.get('preferenceBudget'),
      scheme: values.get('preferenceScheme'),
      weights: factors.map(factor => Number(values.get('weight:' + factor))),
    }, event.target.querySelector('[data-preference-error]'));
  } else run(currentView());
});
panel.addEventListener('toggle', (event) => {
  if (event.target.id === 'demo-shared-preferences' && event.target.isConnected) {
    state.preferencesOpen = event.target.open;
  }
}, true);
panel.addEventListener('input', (event) => {
  if (event.target.name?.startsWith('weight:')) event.target.form.elements.preferenceScheme.value = 'custom';
});
panel.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-demo-action]');
  if (!button) return;
  const {demoAction, pageRoute, page, product: productId} = button.dataset;
  if (demoAction === 'retry') loadMetadata();
  if (demoAction === 'go') window.Integration.show(pageRoute);
  if (demoAction === 'page') run('research', Number(page));
  if (demoAction === 'market-mode') setResearchMode(button.dataset.researchMode, button.dataset.sourceMode);
  if (demoAction === 'import-preferences') {
    const imported = window.Integration?.bridge.a.selectionPreferences?.();
    storePreferences({...imported, scheme: 'custom'}, panel.querySelector('[data-preference-error]'));
  }
  if (demoAction === 'us-page') {
    const prior = state.results.get('usMarket')?.body?.query;
    if (prior) panel.querySelector('[name=usQuery]').value = prior;
    run('usMarket', Number(page));
  }
  if (demoAction === 'us-example') {
    panel.querySelector('[name=usQuery]').value = button.dataset.query;
    run('usMarket');
  }
  if (demoAction === 'open-product') {
    const product = state.results.get('research')?.data.items.find((row) => row.product.productId === productId)?.product;
    if (!product) return;
    capture('research', evaluationForm());
    state.active = product;
    for (const route of ['work', 'monitor', 'cost']) state.results.delete(route);
    render();
  }
});
panel.addEventListener('change', (event) => {
  if (event.target.name === 'usCountry' || event.target.name === 'usPlatform') {
    const focusName = event.target.name;
    capture('usMarket', event.target.form);
    render();
    panel.querySelector(`[name=${focusName}]`)?.focus({preventScroll: true});
    return;
  }
  if (event.target.name === 'preferenceScheme') {
    const scheme = schemes[event.target.value];
    if (scheme) factors.forEach((factor, i) => { event.target.form.elements['weight:' + factor].value = scheme.weights[i]; });
    return;
  }
  const productId = event.target.dataset.demoPick;
  if (!productId) return;
  const last = state.results.get('research');
  const product = last?.data.items.find((row) => row.product.productId === productId)?.product;
  if (!product) return;
  if (event.target.checked) {
    state.picked.set(productId, {product, quantity: last.body.quantity});
    state.cost.quantities.delete(productId);
  } else state.picked.delete(productId);
  state.results.delete('cost');
  const button = panel.querySelector('#demo-cost-picks');
  button.disabled = !state.picked.size;
  button.textContent = '核价已选 ' + state.picked.size + ' 款';
});

const home = document.querySelector('#home');

function beginResearchDemo(mode, sourceMode) {
  const integration = window.Integration;
  if (!integration.current() && !integration.select('trial:shirt', 'SG')) return;
  setResearchMode(mode, sourceMode);
  integration.show('research');
  syncPage();
  if (mode === 'usMarket') panel.querySelector('[name=usQuery]')?.focus({preventScroll: true});
}

function addHomeDemoEntry() {
  const actions = home.querySelector('#welcome .hero-aside .actions');
  if (!actions || actions.querySelector('#demo-api-start')) return;
  const button = document.createElement('button');
  button.id = 'demo-api-start';
  button.type = 'button';
  button.className = 'primary';
  button.setAttribute('data-no-i18n', '');
  button.textContent = '开始 API 流程演示';
  button.addEventListener('click', () => beginResearchDemo('research'));
  const usButton = document.createElement('button');
  usButton.id = 'demo-api-us-start';
  usButton.type = 'button';
  usButton.className = 'primary';
  usButton.setAttribute('data-no-i18n', '');
  usButton.textContent = '体验美国站市场初筛';
  usButton.addEventListener('click', () => beginResearchDemo('usMarket', 'historical'));
  const simulatedButton = document.createElement('button');
  simulatedButton.id = 'demo-api-simulated-start';
  simulatedButton.type = 'button';
  simulatedButton.className = 'primary';
  simulatedButton.setAttribute('data-no-i18n', '');
  simulatedButton.textContent = '体验多市场仿真初筛';
  simulatedButton.addEventListener('click', () => beginResearchDemo('usMarket', 'simulated'));
  actions.prepend(simulatedButton, usButton, button);
}

new MutationObserver(addHomeDemoEntry).observe(home, {childList: true});
new MutationObserver(syncPage).observe(document.querySelector('#primary'), {childList: true});
addHomeDemoEntry();
syncPage();
const initialDemo = new URLSearchParams(location.search).get('demo');
if (initialDemo === 'us-market') beginResearchDemo('usMarket', 'historical');
if (initialDemo === 'simulated-market') beginResearchDemo('usMarket', 'simulated');
