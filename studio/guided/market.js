;(() => {
'use strict'
// Only the selection engine can rank products or confirm a selection. Keep
// historical records, presentation samples and the offline catalogue distinct.
const labels = {US:'美国', GB:'英国', SG:'新加坡'}
const scopeName = ({market, platform}) => labels[market] + ' · ' + (platform === 'TikTok' ? 'TikTok Shop' : platform)
function marketResearch(app) {
  const trial = app.bridge.a, root = app.roots['trial-host']
  const signature = () => {
    const {market, platform} = trial.current()
    return JSON.stringify([market,platform,trial.selectionWeights?.(),root.querySelector('[data-static-query]')?.value])
  }
  function check() {
    if (app.route !== 'research' || trial.current().locked) throw Error('请先进入选品研究并等待当前任务结束。')
    if ([...root.querySelectorAll('#sharedFacts input, #budgetFilter input, [data-weight-form] input')].some(el => el.value !== el.defaultValue)) {
      throw Error('请先保存或取消原页面的商品资料、预算或权重修改。')
    }
  }
  function setScope({market, platform}) {
    check()
    const before = trial.current()
    if ((market !== before.market || platform !== before.platform) && !trial.chooseResearchScope(market,platform)) {
      throw Error('该市场或平台暂不可用。')
    }
    if (trial.current().market !== market || trial.current().platform !== platform) throw Error('原筛选器没有接受此市场和平台。')
    if (window.NativeBackend && !window.NativeBackend.openRecommendations()) throw Error('请先保存当前商品依据。')
    root.querySelector('[data-rw-view="candidates"][aria-pressed="false"]')?.click()
  }
  function current(result) {
    if (!result || app.route !== 'research' || result.key !== signature()) return false
    if (window.NativeBackend && !root.querySelector('[data-selection-recommendations]')) return false
    if (result.kind === 'history' && result.records.length) {
      return result.records[0].asin === root.querySelector('[data-recommended-asin]')?.dataset.recommendedAsin
    }
    return true
  }
  async function read(alive) {
    check()
    const {market, platform} = trial.current()
    const base = {market,platform,key:signature(),name:scopeName({market,platform}),records:[],links:[]}
    const missing = '暂无该站点的历史商品数据。'
    if (window.NativeBackend) {
      const {records, month, pool, destinationScreening: screen, pagination, weights} = await window.NativeBackend.recommendations()
      if (!alive() || !current(base)) return
      const source = records[0]
      const links = screen.rules.map(r => [r.authority,r.url])
      if (source?.datasetUrl) links.unshift(['Amazon Products Dataset 2023',source.datasetUrl])
      const screening = '标题初筛 ' + screen.scannedCount.toLocaleString('zh-CN') + ' 款，排除 ' + screen.excludedCount + ' 款。'
      if (market !== 'US' || platform !== 'Amazon') {
        return {...base,kind:'unavailable',links,source:missing + '原页面仅用美国 Amazon 历史商品做目的地初筛。',note:screening}
      }
      return {...base,kind:'history',links,
        source:month + ' 美国 Amazon 历史快照' + (source?.sourceVersion ? ' · ' + source.sourceVersion : ''),
        note:screening + '候选共 ' + pagination.total.toLocaleString('zh-CN') + ' 款。前 ' + pool.featuredCount +
          ' 名优先从 ' + pool.count + ' 款样品池中产生。五维分数为模拟或人工值，当前价格、库存与销量待核。',
        weights:Object.values(weights).join(' / '),
        records:records.map(r => ({
          id:r.id,asin:r.selectionRef.sourceAsin,rank:r.rank,name:r.productType || r.title,
          price:r.price,score:r.score,stars:r.stars,reviews:r.reviews,url:r.url,
        }))}
    }
    if (window.FCStaticDemo) {
      // Reuse the screened, weighted and keyword-filtered projection. The
      // static host deliberately disables the historical API.
      const until = performance.now()+10000
      let panel
      while (alive() && performance.now()<until) {
        panel = root.querySelector('[data-static-ready="true"]')
        if (panel?.dataset.staticMarket === market) break
        if (/失败|失敗|could not load/i.test(root.querySelector('[data-recommendation-content]')?.textContent)) break
        await new Promise(resolve=>setTimeout(resolve,60))
      }
      if (!alive()) return
      if (panel?.dataset.staticMarket !== market) throw Error('选品依据未能加载，请重新打开选品研究后再试。')
      const records = [...panel.querySelectorAll('[data-static-search]:not([hidden])')].map(card => {
        const info = card.querySelector('[data-static-score]').dataset
        const n = card.querySelector('[data-static-view]').dataset.staticView
        const sample = window.FCproducts.find(item => String(item.n)===n)
        return {id:'flow:'+sample.id,n,name:card.querySelector('h3').textContent,rank:info.rank,
          score:info.scoreValue ? Number(info.scoreValue) : null,sku:sample.sku}
      })
      return {...base,key:signature(),kind:'static',source:'演示样品库 · 模拟评分，沿用当前权重及关键词筛选',
        note:(panel.querySelector('.static-screening p')?.textContent || '') + '。该入口不提供完整历史市场或实时行情。请在原页查看依据并确认选品。',
        links:[['样品依据与来源','/static-demo/evidence.json']],records}
    }
    const records = (window.FCproducts || []).filter(p =>
      p.markets?.includes(market) && p.platforms?.includes(platform) && app.catalog().some(c => c.flowId === p.id)
    ).map((p,i) => ({id:'flow:'+p.id,rank:i+1,name:p.name,sku:p.sku}))
    return {...base,kind:'offline',source:'离线演示 · 来自本机样品目录 studio/catalog.js',
      note:missing + '仅按样品标注的市场和平台筛选，按目录顺序列出。历史推荐请从本机服务入口查看。',records}
  }
  async function choose(result, record, alive) {
    check()
    if (!current(result) || !result.records.includes(record)) throw Error('条件已变化，请重新查询候选。')
    if (result.kind === 'history') {
      await window.NativeBackend.viewRecommendation(record.id,alive)
    } else if (result.kind === 'static') {
      const button = root.querySelector('[data-static-search]:not([hidden]) [data-static-view="'+CSS.escape(record.n)+'"]')
      if (!button) throw Error('候选已变化，请重新查询。')
      button.click()
      return 'confirm'
    } else if (result.kind === 'offline' && app.select(record.id,result.market)) {
      app.show('research','trial')
    }
    if (!alive()) return
    if (app.current()?.id !== record.id || app.db().context?.market !== result.market || trial.current().platform !== result.platform) {
      throw Error('工作台没有确认所选商品，请在原页面核对。')
    }
    if (!window.FCStoreListings?.switchPlatform(result.platform.toLowerCase(),null)) throw Error('请在商品上架页核对平台。')
    return 'selected'
  }
  return {read, setScope, choose, current, scopeName}
}
Object.assign(globalThis.FlowGuide ??= {}, {marketResearch})
})()
