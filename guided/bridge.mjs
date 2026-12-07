// Only the standalone trial engine is supported. Every edit goes through a native
// form control, so the original calculator and scoring rules remain authoritative.
const costFields = ['qty', 'retail', 'freight', 'fee']
const filters = {
  platform: ['Amazon', 'TikTok'],
  budget: [0, 1500, 3000, 5000],
  scheme: ['platform', 'demand', 'profit', 'supply', 'content'],
}
// The original page persists the five weights but forgets the quick preset on reload.
const presetNames = {
  '40,15,20,15,10': 'demand',
  '20,15,40,15,10': 'profit',
  '20,10,20,40,10': 'supply',
  '20,10,20,10,40': 'content',
}

export async function connect(frame) {
  if (!frame) throw Error('找不到原页面。')
  if (!frame.contentWindow?.Integration || frame.contentDocument?.readyState !== 'complete') {
    await new Promise((resolve, reject) => {
      const timeout = setTimeout(() => finish(Error('原页面加载超时，请刷新重试。')), 20000)
      function finish(error) {
        clearTimeout(timeout)
        frame.removeEventListener('load', loaded)
        frame.removeEventListener('error', failed)
        if (error) reject(error)
        else resolve()
      }
      function loaded() {
        if (frame.contentWindow?.location.href !== 'about:blank') finish()
      }
      function failed() { finish(Error('无法加载原页面。')) }
      frame.addEventListener('load', loaded)
      frame.addEventListener('error', failed)
    })
  }

  const win = frame.contentWindow
  const app = win.Integration
  const trial = app?.bridge?.a
  const root = app?.roots?.['trial-host']
  if (!win.FlowBasicFrontend || !trial || !root) throw Error('请使用独立版试销页面。')

  let stale = false
  win.addEventListener('storage', event => {
    if (!event.key || event.key === 'integration.v1.trial-store-v1') stale = true
  })
  function guard(flow, opening = false) {
    if (flow !== 'research' && flow !== 'cost') throw Error('不支持此流程。')
    if (stale || win.Integration !== app) throw Error('原页面数据有更新，请刷新后继续。')
    const { locked, market, id } = trial.current()
    if (locked) throw Error('原页面有任务运行中，请完成后继续。')
    if (!opening && (app.route !== flow || app.engine !== 'trial' || market !== 'US' ||
      trial.viewPage() !== (flow === 'cost' ? 1 : 0) || (flow === 'cost' && id !== 'shirt'))) {
      throw Error('原页面已切换，请重新打开流程。')
    }
  }
  function open(flow) {
    guard(flow, true)
    if (app.route !== flow || app.engine !== 'trial' || trial.current().market !== 'US' ||
      (flow === 'cost' && trial.current().id !== 'shirt')) {
      if (!app.select('trial:shirt', 'US')) throw Error('无法选择演示商品。')
      app.show(flow, 'trial')
    }
    const details = win.document.querySelector('#compact-native-cost')
    if (flow === 'cost' && details) details.open = true
    return read(flow)
  }
  function read(flow) {
    guard(flow)
    if (flow === 'cost') {
      const { project, cost } = trial.summary()
      const { qty, retail, freight, fee, pack, fx, loss, customs, fixed, rebate = 0 } = project
      const { cost: unit, landed, capital, margin, rev } = cost
      return { platform:trial.state().platform, qty, retail, freight, fee, pack, fx, loss, customs, fixed, rebate, unit, landed, capital, margin, rev }
    }
    const state = trial.state()
    const custom = state.weightMode === 'custom'
    const weights = custom ? [...state.weights] :
      [...root.querySelectorAll('.weight-row [data-weight-value][aria-pressed="true"]')]
        .map(button => Number(button.dataset.weightValue.split(':')[1]))
    const scheme = custom ? presetNames[weights.join(',')] || 'custom' : 'platform'
    const scores = [...root.querySelectorAll('.productGrid .product:not([hidden]) .titleline')]
      .map(row => ({ name: row.querySelector('h3').textContent.trim(), score: Number(row.querySelector('.score').textContent) }))
    return { platform: state.platform, budget: Number(state.budget || 0), scheme, weights, scores }
  }

  function element(flow, key, value) {
    guard(flow)
    if (flow === 'cost') return costFields.includes(key) ? root.getElementById(key) : null
    if (!Object.hasOwn(filters, key)) return null
    const selector = key === 'scheme' ? '.quick-line [data-weight-scheme]' : '[data-filter="' + key + '"]'
    const buttons = [...root.querySelectorAll(selector)]
    const selected = value ?? read(flow)[key]
    return buttons.find(button => (button.dataset.weightScheme ?? button.dataset.value) ===
      (selected === 0 ? '' : String(selected))) || null
  }

  function write(flow, key, value) {
    const before = read(flow)
    if (flow === 'cost') {
      if (!costFields.includes(key) || !Number.isFinite(value) || value < 0 ||
        (key === 'fee' && value > 100) || (key === 'qty' && !Number.isSafeInteger(value))) {
        throw Error('请检查成本参数和数值范围。')
      }
    } else if (!Object.hasOwn(filters, key) || !filters[key].includes(value)) {
      throw Error('请选择原页面支持的筛选条件。')
    }
    if (before[key] === value) return before
    const input = element(flow, key, value)
    if (!input || input.disabled) throw Error('原页面控件不可用。')
    if (flow === 'cost') {
      const { project } = trial.summary()
      if (project.offer !== 0 || project.confirmed || (key === 'qty' && project.results?.length)) {
        throw Error('已有选品或货源记录，请在原页面手动修改。')
      }
      if (key === 'qty' && value < trial.originalQuotes()[0].moq) throw Error('数量低于示例供应商的起订量。')
      if (costFields.some(field => root.getElementById(field)?.valueAsNumber !== before[field])) {
        throw Error('原页面有尚未确认的输入，请先完成编辑。')
      }
      const previous = input.value
      input.value = String(value)
      if (!input.validity.valid) {
        input.value = previous
        throw Error('数值不符合原页面要求，请检查金额或小数位。')
      }
      input.dispatchEvent(new win.Event('change', { bubbles: true }))
    } else {
      if ((key === 'scheme' && before.scheme === 'custom') ||
        (key === 'budget' && !filters.budget.includes(before.budget))) {
        throw Error('已有自定义设置，请在原页面手动修改。')
      }
      input.click()
    }
    const after = read(flow)
    if (after[key] !== value) throw Error('原页面未应用本次修改，请重试。')
    return after
  }
  return { open, read, write, element }
}
