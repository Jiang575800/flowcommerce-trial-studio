import test from 'node:test'
import assert from 'node:assert/strict'
import '../studio/guided/commands.js'
import '../studio/guided/more-steps.js'

const {campaignRequest: parse,campaignNavigate: navigate,campaignChannels}=globalThis.FlowGuide

test('投流助手识别完整的多商品预览、序号、版位和单款配置指令',()=>{
  for(const [text,action,index,method,view] of [
    ['请帮我打开联合预览','open'],['对照所有商品','overview'],['查看全部已选商品','overview'],
    ['看第4款','show',3],['查看第四款商品','show',3],['查看第二十一件','show',20],
    ['切换至电脑端预览','view',undefined,undefined,'desktop'],
    ['看手机效果','view',undefined,undefined,'mobile'],
    ['切换到原素材','view',undefined,undefined,'original'],
    ['方案明细','view',undefined,undefined,'plan'],
    ['查看第３款 Amazon 广告的手机预览','view',2,'am-ads','mobile'],
    ['打开第3款的 TikTok 视频配置','configure',2,'tt-video'],
    ['进入第四款配置','configure',3],['改第2款的投放文案','copy',1],
    ['帮我编辑第2款商品资讯','info',1],['打开预算与排期','schedule'],
    ['返回多商品配置','back']
  ]){
    const result=parse(text)
    assert.deepEqual([result?.action,result?.index,result?.method,result?.view],[action,index,method,view],text)
  }
  for(const [id,label] of campaignChannels) assert.equal(parse('查看'+label).method,id)
})

test('不把问句、否定、混合指令、无效序号或真实投放当成预览',()=>{
  for(const phrase of ['不看手机','请不要切到电脑','能看第4款吗','打开第3款？','查看第1 2款',
    '第0款','查看第0件','打开第1或第2款','打开预览并确认','编辑第2款文案并保存',
    '如果是TikTok就切换到手机','选中所有商品','开启广告投放','保存草稿','立即投放','请定位到联合预览']){
    assert.equal(parse(phrase),undefined,phrase)
  }
})

test('歧义、缺货品、未勾选的方式、锁定和未应用内容都不触发点击',()=>{
  const draft={productIds:['b','a','b','gone'],channels:['amazon','tiktok'],methods:['am-ads','tt-video']}
  const products=['a','b'].map(id=>({id}))
  const methods=[{id:'am-ads',channel:'amazon'},{id:'tt-video',channel:'tiktok'}]
  const flow={products:()=>products,draft:()=>draft,listingMethods:()=>methods}
  let clicks=0,locked=false,editing=false
  const root={querySelector:s=>s==='#modal-root > *' ? editing : {isConnected:true,closest:()=>null,getAttribute:()=>null,click(){clicks++}}}
  const app={route:'work',engine:'flow',roots:{'flow-host':root},bridge:{a:{current:()=>({locked})},b:flow}}
  const win={Integration:app,document:{querySelector:()=>null},FlowGuide:globalThis.FlowGuide}
  const send=s=>navigate(win,parse(s))
  assert.deepEqual(win.FlowGuide.campaignContext(win).products.map(p=>p.id),['b','a'])
  assert.throws(()=>send('查看第三款'),/2 款/)
  assert.throws(()=>send('查看 TikTok 图文'),/没有勾选/)
  assert.throws(()=>send('手机预览'),/指定一种/)
  assert.throws(()=>send('编辑Amazon广告'),/指定要编辑第几款/)
  locked=true
  assert.throws(()=>send('打开联合预览'),/等待/)
  locked=false;editing=true
  assert.throws(()=>send('查看全部商品'),/取消/)
  editing=false;draft.productIds=[]
  assert.throws(()=>send('打开联合预览'),/勾选/)
  assert.equal(clicks,0)
})
