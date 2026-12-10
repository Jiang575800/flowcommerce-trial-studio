;(() => {
'use strict'
// Parse a complete instruction before returning any editable fields. A leftover
// word, duplicate field or mismatched unit invalidates the entire instruction.
const normalize = text => String(text).normalize('NFKC').toLowerCase().replace(/\s+/g, '')
  .replace(/(\d),(?=\d{3}(?:\D|$))/g, '$1')
const currency = { USD: ['美元', '美金', 'usd', '$', 'us$'], GBP: ['英镑', 'gbp', '£'], SGD: ['新元', '新加坡元', '新币', 'sgd', 's$'] }
const cny = ['元', '人民币', '人民币元', '元人民币', 'cny', 'rmb', '¥']
const names = {
  qty: '首批采购件数|首批采购量|首批数量|采购数量|采购量|进货量|备货量|首批采购|采购|进货|备货|数量|买入|进|买',
  retail: '单件零售价|销售单价|零售价|销售价|售价|定价|卖价|卖',
  fx: '换算汇率|假设汇率|汇率',
  freight: '头程与履约|头程和履约|头程\\+履约|单件运费|运费|物流费|物流|头程费|头程',
  pack: '单件包装费|包装成本|包装费|包装',
  customs: '预估税费|进口税费|关税|税费',
  rebate: '预估退税|退税额|退税',
  fee: '平台费率|平台费用|平台费|平台佣金|佣金率|佣金|抽成|费率',
  loss: '预计售后损失|售后损失|售后预留|售后费|售后',
  fixed: '其他首批固定支出|首批固定支出|固定支出|固定成本|固定费用|固定费',
}
const prefix = /^(?:请)?(?:帮我)?(?:把|将)?/
const assign = /^(?:调整为|调整到|设置为|设置成|改成|改为|改到|调到|设为|设成|填入|填写|变为|选择|就选|选|为|是|到|:|=)?/
const costFields = Object.entries(names).map(([key, aliases]) => [key, new RegExp('^(?:' + aliases + ')')])
// A second named field may follow a value without a comma.
const boundary = new RegExp('(\\d(?:元/件|美元|英镑|新元|新加坡元|usd|gbp|sgd|件|元|%)?)(?=' + Object.values(names).join('|') + ')', 'g')
const number = /^(us\$|s\$|usd|gbp|sgd|cny|人民币|[$¥£])?(\d+(?:\.\d+)?)(元\/(?:usd|gbp|sgd|美元|英镑|新元|件)|人民币元|元人民币|人民币|新加坡元|新元|新币|美元|美金|英镑|us\$|s\$|usd|gbp|sgd|cny|rmb|元|件|%|天)?$/
const invalid = () => { throw Error('未执行。请给出明确的参数和数值，或选择当前问题的选项。') }

function option(step, answer) {
  const rows = (step.options || []).filter(o => [o.label, o.value].some(v => normalize(v) === answer))
  if (rows.length > 1) invalid()
  return rows[0]?.value
}
function check(step, value) {
  if (!step || step.manual) invalid()
  if (step.options) {
    const item = step.options.find(o => normalize(o.value) === normalize(value))
    if (!item) throw Error('请从当前可用的' + step.label + '选项中选择。')
    return item.value
  }
  const stride = step.step ?? 0.01
  const min = step.min ?? (step.key === 'qty' ? 1 : ['retail','fx'].includes(step.key) ? 0.01 : 0)
  const max = step.max ?? (step.unit === '%' || step.key === 'fee' ? 100 : 99999999)
  const count = (value - min) / stride
  if (!Number.isFinite(value) || value < min || value > max || !Number.isSafeInteger(Math.round(count)) ||
      Math.abs(count - Math.round(count)) > 1e-6 || (step.key === 'qty' && !Number.isInteger(value))) {
    throw Error('请核对' + step.label + '的范围及小数位。')
  }
  return value
}
function units(step, retail) {
  if (step.key === 'retail') return currency[retail]
  if (step.key === 'fx') return ['元', ...currency[retail].map(v => '元/' + v)]
  if (step.key === 'qty') return [step.unit || '件']
  if (step.key === 'period') return ['天']
  if (step.key === 'fee' || step.unit === '%') return ['%']
  if (step.unit === '元' || step.unit?.startsWith('元/') || step.key === 'budget') {
    return step.unit?.startsWith('元/') ? [...cny, normalize(step.unit)] : cny
  }
  return step.unit ? [normalize(step.unit)] : []
}
function numeric(raw, step, retail) {
  if (step && step.unit && ['qty','freight'].includes(step.key)) {
    const unit=normalize(step.unit)
    const digits=raw.endsWith(unit) && raw.slice(0,-unit.length)
    if (digits && /^\d+(?:\.\d+)?$/.test(digits)) return Number(digits)
  }
  const match = raw.match(number)
  if (!step || !match) invalid()
  const [, before, digits, after] = match
  const valid = units(step, retail)
  if ([before, after].some(token => token && !valid?.includes(token))) {
    throw Error('请核对' + step.label + '的单位，应为' + (step.unit || valid?.[0] || '当前单位') + '。')
  }
  return Number(digits)
}
function research(part) {
  if (/^(?:在)?(?:tiktok(?:shop)?|抖音)(?:选品)?$/.test(part)) return ['platform', 'TikTok']
  if (/^(?:在)?(?:amazon|亚马逊)(?:选品)?$/.test(part)) return ['platform', 'Amazon']
  const market = part.match(/^(美国|英国|新加坡)站?$/)?.[1]
  if (market) return ['market', { 美国: 'US', 英国: 'GB', 新加坡: 'SG' }[market]]
  const preference = part.match(/^(?:优先看|优先|看重|侧重)?(需求|市场需求|利润|盈利|供货|供应|货源|内容|平台推荐|平台默认|默认)(?:优先)?$/)?.[1]
  if (preference) return ['scheme', { 需求:'demand', 市场需求:'demand', 利润:'profit', 盈利:'profit',
    供货:'supply', 供应:'supply', 货源:'supply', 内容:'content' }[preference] || 'platform']
}
function monitor(part, add) {
  const match = part.match(/^(?:查看|看看|看)?(公开零售数据|公开数据|公开|uci|原页面数据|工作台样例|原始数据|样例数据|样例|示例)?(?:(?:最近|近)?(\d+)天)?(?:的)?(销售额|营收|销量|件数)?$/)
  if (!match || !match.slice(1).some(Boolean)) invalid()
  if (match[1]) add('source', /^(公开|uci)/.test(match[1]) ? 'public' : 'original')
  if (match[2]) add('period', Number(match[2]))
  if (match[3]) add('metric', /销售额|营收/.test(match[3]) ? 'revenue' : 'units')
}

function command(flow, steps, current, text) {
  const raw = normalize(text ?? '').replace(/[。!]$/, '')
  if (!raw || raw.length > 500) invalid()
  const byKey = new Map(steps.map(step => [step.key, step]))
  const active = byKey.get(current?.key)
  const values = new Map()
  const retail = byKey.get('retail')?.unit || 'USD'
  function add(key, value) {
    if (values.has(key)) throw Error('同一参数请只给出一个值。')
    values.set(key, check(byKey.get(key), value))
  }
  // A named UI choice may itself include a question mark or a negative label.
  const exact = active && !active.manual ? option(active, raw) : undefined
  if (exact !== undefined) return [[active.key, exact]]
  if (/\d\s+\d/.test(String(text).normalize('NFKC')) || /[0-9０-９]，[0-9０-９]/.test(text)) invalid()
  if (/不(?!限)|别|勿|取消|停止|无需|撤销|或者|还是|是否|多少|能否|[?<>≈]|最多|至少|大于|小于|以上|以下/.test(raw)) invalid()
  const separated = flow === 'cost' ? raw.replace(boundary, '$1,') : raw
  const clauses = separated.split(/[,、;。]|以及|然后|并且|和(?!(?:履约))/)
  for (const clause of clauses) {
    const part = clause.replace(prefix, '')
    if (!part) invalid()
    const answer = part.replace(assign, '')
    if (clauses.length === 1 && active && !active.manual) {
      const found = option(active, answer)
      if (found !== undefined) { add(active.key, found); continue }
    }
    if (flow === 'cost') {
      const field = costFields.find(([, pattern]) => pattern.test(part))
      if (field) {
        const [key, pattern] = field
        add(key, numeric(part.replace(pattern, '').replace(assign, ''), byKey.get(key), retail))
        continue
      }
    }
    if (flow === 'research') {
      const selected = research(answer)
      if (selected) { add(...selected); continue }
      if (/^(?:投入|试销)?预算/.test(part) || answer === '不限') {
        const amount = part.replace(/^(?:投入|试销)?预算/, '').replace(assign, '')
        add('budget', amount === '不限' ? 0 : numeric(amount, byKey.get('budget'), retail))
        continue
      }
      const weight = steps.find(step => /^weight\d$/.test(step.key) && part.startsWith(step.label))
      if (weight) {
        add(weight.key, numeric(part.slice(weight.label.length).replace(assign, ''), weight, retail))
        continue
      }
    }
    if (flow === 'cost' && clauses.length === 1 && ['qty','freight'].includes(active?.key) &&
        active.unit && answer.endsWith(normalize(active.unit))) {
      add(active.key,numeric(answer,active,retail))
      continue
    }
    const match = answer.match(number)
    if (match) {
      const unit = match[3] || match[1]
      let key = clauses.length === 1 ? active?.key : undefined
      if (flow === 'cost' && unit === '件') key = 'qty'
      if (flow === 'cost' && unit === '%') key = 'fee'
      if (flow === 'cost' && currency[retail]?.includes(unit)) key = 'retail'
      if (flow === 'research' && cny.includes(unit)) key = 'budget'
      if (flow === 'monitor' && unit === '天') key = 'period'
      const step = byKey.get(key)
      if (step?.options && !['period','budget'].includes(key)) invalid()
      add(key, numeric(answer, step, retail))
      continue
    }
    if (flow === 'monitor') { monitor(answer, add); continue }
    invalid()
  }
  // Each weight edit redistributes all the others. Never promise simultaneous values.
  if ([...values.keys()].filter(k => k === 'scheme' || /^weight\d$/.test(k)).length > 1) {
    throw Error('每次调整会重新分配权重，请一次只改一个权重或评分方案。')
  }
  if (!values.size) invalid()
  return steps.filter(s => values.has(s.key)).map(s => [s.key, values.get(s.key)])
}

function example(flow, steps, current) {
  const get = key => steps.find(s => s.key === key)
  const code = get('retail')?.unit || 'USD'
  const examples = {
    cost: '采购 ' + Math.max(160, get('qty')?.min ?? 1) + ' 件，售价 24.9 ' + (currency[code]?.[0] || code) + '，运费 12 元，包装费 1.5 元，平台费 12%',
    research: '在 TikTok 选品，预算 3000 元，优先看利润',
    monitor: '看公开数据近 7 天的销售额',
  }
  const step = get(current?.key)
  const choices = step && !step.manual ? step.options : null
  const sample = choices?.find(o => o.value !== step.read?.()) || choices?.[0]
  const fallback = sample?.label ?? (step && !step.manual && !choices && step.step ?
    String(Math.min(step.max ?? Infinity, Math.max(step.min ?? 0, step.step, 10))) : '')
  for (const text of [examples[flow], fallback]) {
    if (!text) continue
    try { command(flow, steps, current, text); return text } catch { /* Skip unavailable options. */ }
  }
  return ''
}

Object.assign(globalThis.FlowGuide ??= {}, {command,example})
})()
