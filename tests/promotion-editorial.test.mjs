import {test} from 'node:test'
import assert from 'node:assert/strict'
globalThis.window=globalThis
for(const name of ['catalog','field-notes','scripts','editorial','fc12-creators','fc12-ads','fc12-calendar','fc12','model','book'])await import('../studio/promotion/'+name+'.js')

test('52 promotion plans preserve records, provide five full creator directions and 728 scripts',()=>{
  const bodies=new Set(),hooks=new Set()
  let total=0
  for(let n=1;n<=26;n++)for(const tt of [true,false]){
    const product={n,name:'Product '+n,id:n===12?'demo-B08JTPNQP1':'product-'+n,original:n===12?'B08NC27SNG':null,sku:'FC-'+n}
    const source={draft:{},price:n===12?(tt?14.99:15.99):29.99}
    const p=FCPlan.prepare(product,tt,source)
    const c=FCPlan.context(product,tt,source,p)
    assert.equal(p.people.length,5)
    const entries=p.calendar.entries
    assert.deepEqual(entries.map(e=>e.day),FCEditorial.days)
    for(const e of entries){
      for(const k of ['format','topic','hook','shot','body','caption','end','tags','kpi'])assert.ok(e[k],n+'/'+e.day+'/'+k)
      bodies.add(e.body);hooks.add(e.hook);total++
    }
    for(const k of ['body','caption','tags','end'])assert.equal(entries[12][k],entries[1][k])
    for(let i=0;i<5;i++){
      const detail=FCEditorial.creator(n,i,tt)
      assert.ok(detail.brief.length>250&&detail.invite.length>170)
      for(const v of Object.values(detail))assert.ok(v&&!v.includes('undefined'))
    }
    for(const section of ['home','ads','creators','calendar','reports']){
      const doc=FCPlanBook.build(c,section)
      assert.ok(doc.sections.length>0)
    }
    const prior=structuredClone(p)
    prior.calendar.entries=prior.calendar.entries.slice(0,3)
    prior.calendar.entries[0].body='hand written'
    prior.calendar.entries[0].published=true
    prior.calendar.entries[0].link='https://example.com/post'
    prior.people[1].invite='already invited'
    source.draft[FCPlan.slot(product)]=prior
    const updated=FCPlan.prepare(product,tt,source)
    assert.equal(updated.calendar.entries.length,14)
    assert.equal(updated.people[1].invite,'already invited')
    assert.equal(updated.calendar.entries[0].body,'hand written')
    assert.equal(updated.calendar.entries[0].link,'https://example.com/post')
  }
  assert.equal(total,728)
  console.log({total,distinctBodies:bodies.size,distinctHooks:hooks.size})
})
