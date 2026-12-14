import test from 'node:test'
import assert from 'node:assert/strict'
import '../studio/guided/commands.js'
const {command,example}=globalThis.FlowGuide

const field = (key, unit, min = 0, step = 0.01) => ({key, label:key, unit, min, step})
const select = (key, ...rows) => ({key, label:key, options:rows.map(([value,label]) => ({value,label}))})
const cost = [
  field('qty','件',60,1), select('offer',[0,'样例供应商甲'],[1,'样例供应商乙']),
  field('retail','USD',0.01), field('fx','元/USD',0.01), field('freight','元/件'), field('pack','元/件'),
  field('customs','元/件'), field('rebate','元/件'), field('fee','%'), field('loss','元/件'), field('fixed','元'),
]
const research = [
  select('market',['US','美国'],['SG','新加坡']), select('platform',['Amazon','Amazon'],['TikTok','TikTok Shop']),
  field('budget','元'), select('scheme',['profit','利润优先'],['platform','平台推荐']),
  {...field('weight0','%'),label:'市场需求权重'},
]
const monitor = [
  select('source',['original','原页面数据'],['public','公开零售数据']),
  select('period',[7,'近 7 天'],[30,'近 30 天']),
  select('metric',['units','销量'],['revenue','销售额']),
]
const parse = (flow, list, index, raw) => command(flow, list, list[index], raw)
test('十个成本参数按页面顺序返回，解析不写表单', () => {
  const text = '平台费 12%，采购 160 件，售价 24.9 美元，运费 12 元，包装费 1.5 元，汇率 7.1，税费 3，退税 0.5，售后损失 4，固定支出 100 元'
  assert.deepEqual(parse('cost',cost,0,text),[
    ['qty',160],['retail',24.9],['fx',7.1],['freight',12],['pack',1.5],['customs',3],
    ['rebate',0.5],['fee',12],['loss',4],['fixed',100],
  ])
})
test('当前步骤可回答数字、带单位数字或准确选项', () => {
  for (const [index,raw,pair] of [[0,'改成１２０',['qty',120]],[1,'样例供应商乙',['offer',1]],[1,'0',['offer',0]],
    [2,'$25.99',['retail',25.99]],[4,'12元',['freight',12]],[4,'12%',['fee',12]],[0,'单件运费改成9.5',['freight',9.5]]]) {
    assert.deepEqual(parse('cost',cost,index,raw),[pair])
  }
  assert.deepEqual(parse('cost',cost,0,'采购160件 售价24.9美元 运费12元'),[['qty',160],['retail',24.9],['freight',12]])
  assert.deepEqual(parse('research',research,1,'tiktok shop'),[['platform','TikTok']])
  assert.deepEqual(parse('research',research,2,'¥5,000'),[['budget',5000]])
  assert.deepEqual(parse('research',research,4,'市场需求权重33.33%'),[['weight0',33.33]])
})
test('全部示例可执行，售价币种跟随市场，起订量跟随报价', () => {
  for (const [unit, name] of [['USD','美元'],['GBP','英镑'],['SGD','新元']]) {
    const list=cost.map(s => s.key === 'retail' ? {...s,unit} : s.key === 'qty' ? {...s,min:200} : s)
    const text = example('cost',list,list[0])
    assert.ok(text.includes(name))
    assert.deepEqual(parse('cost',list,0,text),[['qty',200],['retail',24.9],['freight',12],['pack',1.5],['fee',12]])
    assert.throws(()=>parse('cost',list,0,'售价24.9'+(unit === 'USD' ? '英镑' : '美元')))
  }
})
test('选品及监控示例、历史数据、预算不限', () => {
  assert.deepEqual(parse('research',research,0,example('research',research,research[0])),
    [['platform','TikTok'],['budget',3000],['scheme','profit']])
  assert.deepEqual(parse('research',research,0,'预算不限'),[['budget',0]])
  assert.deepEqual(parse('monitor',monitor,0,example('monitor',monitor,monitor[0])),
    [['source','public'],['period',7],['metric','revenue']])
  assert.deepEqual(parse('monitor',monitor,0,'看样例近30天的销量'),[['source','original'],['period',30],['metric','units']])
})
test('整句拒绝否定、遗漏、条件、越界、错误单位和未知动作', () => {
  for (const message of ['不要改成160件','采购200件然后不要改售价','如果销量好就采购160件','采购160件，立即下单',
    '改成50件','60.5件','运费 -10','采购100件或200件','售价20元','物流费14美元','售价$20元','平台费12元',
    '采购 200 件，运费 12.123 元','采购100件，售价','售价是多少？','采购160件，退货6','运费8元，运费8元',
    '佣金101%','汇率0','采购1e3件','买100件，10','别改运费','包装费1.5元，改成2元','售价25美元？','采购100件，','采购100 200件','采购100，200件']) {
    assert.throws(()=>parse('cost',cost,0,message),undefined,message)
  }
  for (const message of ['预算3000美元','亚马逊或者TikTok','预算3000，别选利润','市场需求权重20%，优先利润','不看利润']) {
    assert.throws(()=>parse('research',research,0,message),undefined,message)
  }
  for (const message of ['不要看公开数据','看公开数据90天','7天或30天','实时销量','订单量','看样例近7天的销量并发布']) {
    assert.throws(()=>parse('monitor',monitor,0,message),undefined,message)
  }
})
test('仅操作当前可用步骤，可选项原文与人工步骤分开处理', () => {
  const steps=[{manual:true,key:'review'},select('query',['尺寸是多少？','询问尺寸']),field('weight','',400,100)]
  assert.equal(example('other',steps,steps[0]),'')
  assert.equal(example('other',steps,steps[1]),'询问尺寸')
  assert.equal(example('other',steps,steps[2]),'400')
  assert.deepEqual(parse('other',steps,1,'尺寸是多少？'),[['query','尺寸是多少？']])
  assert.throws(()=>parse('other',steps,0,'50'))
  assert.throws(()=>parse('other',steps,2,'450'))
  assert.throws(()=>parse('cost',cost.slice(1),0,'采购160件，运费12元'))
})

test('速算按当前报价的计价单位解析数量和运费', () => {
  const steps=[field('qty','套',1,1),field('freight','元/套')]
  assert.deepEqual(parse('cost',steps,0,'采购160套，运费9元/套'),[['qty',160],['freight',9]])
  assert.deepEqual(parse('cost',steps,0,'200套'),[['qty',200]])
  assert.deepEqual(parse('cost',steps,1,'12元/套'),[['freight',12]])
  assert.throws(()=>parse('cost',steps,0,'采购100件'))
  assert.throws(()=>parse('cost',steps,1,'运费10元/件'))
})

test('自然语言识别站点，保留原有整句校验和步骤顺序', () => {
  const {destination}=globalThis.FlowGuide
  for (const text of ['我想做美国amazon市场','我想在美国 Amazon 选品','请帮我看看亚马逊美国站','我计划做美国的亚马逊市场']) {
    assert.deepEqual(destination(text),{market:'US',platform:'Amazon'})
    assert.deepEqual(parse('research',research,0,text),[['market','US'],['platform','Amazon']])
  }
  assert.deepEqual(destination('切换到英国 TikTok Shop 市场'),{market:'GB',platform:'TikTok'})
  assert.deepEqual(parse('research',research,1,'我想做新加坡tiktok市场，优先看利润'),[['market','SG'],['platform','TikTok'],['scheme','profit']])
  for(const text of ['不要做美国amazon市场','美国amazon还是英国亚马逊','我想做美国amazon市场并上架','美国亚马逊或TikTok','美国amazon市场，立即扣款','日本amazon市场']){
    assert.equal(destination(text),undefined)
    assert.throws(()=>parse('research',research,0,text))
  }
})

test('整理与调研只查看推荐清单，完整的试销指令允许选用首款', () => {
  const {destination,listRequested}=globalThis.FlowGuide
  for(const text of ['请帮我调研美区 Amazon 的候选商品','把美国站 Amazon 上适合试销的商品整理给我',
    '请帮我把美国站亚马逊的候选商品整理一下给我。','帮我整理一下适合在美国 Amazon 上试销的产品',
    '将 Amazon 美国站的候选商品清单整理一下','麻烦帮我整理一下美区 Amazon 的推荐商品',
    '帮我看看美国站亚马逊的市场资料']){
    assert.deepEqual(destination(text),{market:'US',platform:'Amazon'},text)
    assert.equal(listRequested(text),true,text)
    assert.deepEqual(parse('research',research,0,text),[['market','US'],['platform','Amazon']],text)
  }
  for(const text of ['我想做美国 Amazon 市场','我想做美国亚马逊市场，优先看利润']){
    assert.equal(listRequested(text),false)
    assert.equal(parse('research',research,0,text)[0][1],'US')
  }
  for(const text of ['不要整理美区 Amazon 的候选商品','请别把美区 Amazon 的商品整理给我',
    '美国站 Amazon 上适合试销的商品有哪些？','可以帮我整理一下美国站 Amazon 上适合试销的商品吗',
    '整理一下美国 Amazon 的推荐商品？','整理一下美国 Amazon 和英国 Amazon 的商品',
    '把美国站 Amazon 上适合试销的商品整理给我，然后上架','整理一下美国亚马逊的候选商品并下单']){
    assert.equal(destination(text),undefined,text)
    assert.throws(()=>parse('research',research,0,text),undefined,text)
  }
})

test('各步骤模板使用同一套校验，手动步骤只允许定位',()=>{
  const {template,reviewStep}=globalThis.FlowGuide
  const daily={...field('adDaily','USD',1),label:'广告日预算'}
  const review={key:'publish',label:'上架前复核',manual:true}
  const list=[daily,review]
  assert.deepEqual(parse('fc-promotion',list,0,'请把广告日预算改为25美元'),[['adDaily',25]])
  assert.throws(()=>parse('fc-promotion',list,0,'广告日预算改成25元'))
  const message=template('fc-promotion',list,daily,true)
  assert.deepEqual(parse('fc-promotion',list,0,message),[['adDaily',20]])
  assert.equal(reviewStep(list,template('fc-listing',list,review,false)),review)
  assert.equal(reviewStep(list,'帮我查看上架前复核然后发布'),undefined)
  assert.equal(reviewStep(list,'不要帮我查看上架前复核'),undefined)
  assert.throws(()=>parse('fc-listing',list,1,'立即上架'))
})
