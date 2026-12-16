import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync} from 'node:fs'
import vm from 'node:vm'
import {blocks,applyChanges,revise,sha,snapshot} from '../server/creation/domain.mjs'

const win={UII18n:{locale:'zh-Hans'}}
win.window=win
const ctx=vm.createContext(Object.assign(win,{structuredClone,URL,localStorage:{getItem:()=>null}}))
for(const f of ['catalog','campaign-locale','listing/copy-model','listing/fc12-copy','promotion/catalog','promotion/field-notes','promotion/scripts','promotion/editorial','promotion/fc12-creators','promotion/fc12-ads','promotion/fc12-calendar','promotion/fc12','promotion/model','promotion/book','promotion/view','creation/book'])
  vm.runInContext(readFileSync(new URL('../studio/'+f+'.js',import.meta.url),'utf8'),ctx,{filename:f})
const {FCPlan,FCBook,FCPlanView,FCPlanBook,FCproducts,FCbrief,FCEditorial}=win
const headings=['试销目标与定位','目标客群与购买顾虑','渠道与投放顺序','投放节奏与预算','复盘与调整']
function sample(p,platform){
  const c=FCPlan.context(p,platform==='tiktok',{draft:{},price:p.price,brand:p.brand,sku:p.sku})
  const copy=FCbrief[p.id]?.[platform]||{title:p.name}
  const source={p,platform,plan:c.p,price:p.price,copy,photos:[],shots:[],rich:[],gallery:[],facts:{name:p.name,title:copy.title}}
  const b=FCBook.build(source,'promotion')
  return {c,book:b,rows:blocks.parse(b.blocks),snap:snapshot.parse(b.snap)}
}
test('catalogue: aligned strategy, execution, five independent briefs, 14 dated posts and file exports',()=>{
  const results=[]
  for(const p of FCproducts)for(const platform of ['amazon','tiktok']){
    const {c,rows,book}=sample(p,platform)
    const home=rows.filter(r=>r.section==='home')
    assert.deepEqual(home.map(FCBook.heading),headings)
    const normal=FCPlanBook.build(c,'home')
    assert.deepEqual(Array.from(normal.sections,v=>v.title),headings)
    assert.ok(normal.sections.every((v,i)=>v.paragraphs.includes(home[i].fields.body)))
    // Reading and export include the selected collaborators only. Exercise all five here.
    for(const person of c.people)person.chosen=true
    const md=FCPlanView.markdown(FCPlan.context(p,c.tt,{draft:{},price:p.price,brand:p.brand,sku:p.sku},c.p))
    assert.ok(md.includes(platform==='amazon'?'Sponsored Products':'Product GMV Max'))
    assert.ok(rows.find(r=>r.id==='ads-4')?.section==='ads')
    const people=rows.filter(r=>r.kind==='creator'),posts=rows.filter(r=>r.kind==='post')
    assert.equal(people.length,5)
    for(const k of ['profile','invite','brief','dispatch','renew','noReply','confirm','delivery']){
      assert.equal(new Set(people.map(r=>r.fields[k])).size,5,p.id+' '+k)
      for(const r of people){
        assert.ok(r.fields[k].length>0)
        if(k!=='profile')assert.doesNotMatch(r.fields[k],/[\u3400-\u9fff]/u)
      }
    }
    for(const r of people){
      assert.ok(md.includes(r.fields.invite.split('\n')[0]))
      assert.ok(r.fields.screen&&r.fields.avoid&&r.terms)
    }
    assert.deepEqual(posts.map(b=>b.day),Array.from(FCEditorial.days))
    assert.ok(posts.every(p=>p.date&&Object.values(p.fields).every(Boolean)))
    assert.equal(book.key.product,p.id)
    if(p.id!=='demo-B08JTPNQP1')assert.doesNotMatch(md,/Vorspack|短途旅行和整理类达人/)
    if(p.n===22){
      for(const heading of ['从输入到贴上','长短标签读得清吗','标签卷有多宽']){
        assert.ok(md.includes(heading))
        assert.ok(!FCPlanView.markdown(c,['home']).includes(heading))
      }
      assert.match(people[1].fields.invite,/folders/)
    }
    if(p.n===12)assert.equal(rows.find(b=>b.id==='highlight')?.fields.text,platform==='amazon'?FCbrief[p.id].amazon.highlight:undefined)
    assert.equal(rows.filter(b=>b.id==='keywords').length,1)
    results.push({sku:p.sku,product:p.id,platform,people:people.length,posts:posts.length,offers:home.length,
      title:!!FCbrief[p.id]?.[platform]?.title,markdown:sha(md),edition:sha(rows)})
  }
  assert.equal(results.length,52)
  if(process.env.FC_MATRIX)writeFileSync(process.env.FC_MATRIX,JSON.stringify(results,null,2))
})
test('zero, inheritance, cents, deselection and independent negotiated terms',()=>{
  const {book}=sample(FCproducts[21],'tiktok')
  const p=book.source.plan
  Object.assign(p,{rate:'12',sample:'1',directFee:'20',due:'2027-01-12'})
  Object.assign(p.people[0],{chosen:true,fee:'0'})
  Object.assign(p.people[1],{chosen:true,rate:'10',sample:'2',fee:'55',due:'2027-01-15'})
  function read(){
    return FCPlan.context(FCproducts[21],true,{draft:{},price:29.99},structuredClone(p))
  }
  const c=read(),r=c.commitments
  assert.deepEqual([r.count,r.samples,r.sampleCost,r.fixed,r.upfront],[2,3,5310,5500,10810])
  assert.deepEqual(Array.from(r.persons.slice(0,2),v=>v.commission),[360,300])
  assert.deepEqual(Array.from(r.persons.slice(0,2),v=>v.dueDate),['2027-01-12','2027-01-15'])
  const exportText=FCPlanView.markdown(c,['creators'])
  for(const text of ['$108.10','$55.00','$0.00','2027-01-15'])assert.ok(exportText.includes(text))
  p.people[1].chosen=false
  assert.equal(read().commitments.upfront,1770)
  p.people[1].chosen=true
  assert.equal(read().commitments.upfront,10810)
  const sign=i=>FCPlan.signature(p,c.brand,c.q,i,true)
  const first=sign(0),second=sign(1)
  p.people[1].invite='My own invitation'
  p.people[1].rate='14'
  assert.equal(sign(0),first)
  assert.notEqual(sign(1),second)
  assert.equal(FCPlanBook.detail(read(),1).invite,'My own invitation')
  assert.equal(FCPlanView.markdown(c,['creators']),exportText)
})
test('merchant, headings, explicit blanks, C2-only edits, locks and two non-adjacent hooks',()=>{
  const other=FCBook.build({merchant:true,p:{id:'own',name:'My product',n:12},copy:{bullets:['x','y']},platform:'amazon',facts:{},photos:[],shots:[],rich:[],gallery:[]})
  assert.equal(other.blocks.find(b=>b.id==='highlight').fields.text,'')
  assert.doesNotMatch(JSON.stringify(other.blocks),/Vorspack|旅行洗漱/)
  blocks.parse(other.blocks)
  const {rows,snap}=sample(FCproducts[21],'tiktok')
  const edit=(id,key,value)=>revise(rows,snap,{id,fields:{[key]:value}}).find(b=>b.id===id)
  assert.equal(FCBook.heading(edit('home-0','title','新的定位')),'新的定位')
  assert.equal(FCBook.heading(edit('C2','profile','档案馆')),'档案馆')
  assert.equal(FCBook.heading(edit('C2','profile','')),'')
  for(const [section,ids,field] of [['creators',['C2'],'invite'],['calendar',['D3','D29'],'hook']]){
    const changes=ids.map(id=>({op:'set',block_id:id,field,value:'A new line for '+id,reason:'突出用途',fact_ids:['name']}))
    const spec={section,ids,field,mode:'edit'}
    const result=applyChanges(rows,snap,spec,{status:'patch',changes})
    const copy=structuredClone(rows)
    for(const c of changes)copy.find(r=>r.id===c.block_id).fields[field]=c.value
    assert.deepEqual(result.blocks,copy)
    assert.equal(applyChanges(copy,snap,spec,{status:'patch',changes}).status,'no_change')
    const locked=revise(rows,snap,{operation:'lock',id:ids[0],locked:[field]})
    assert.throws(()=>applyChanges(locked,snap,spec,{status:'patch',changes}))
    for(const key of ['fee','terms','license','stage','chosen'])assert.throws(()=>applyChanges(rows,snap,spec,{status:'patch',changes:[{...changes[0],field:key}]}))
  }
})
