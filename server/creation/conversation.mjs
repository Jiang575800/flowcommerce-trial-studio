// Read-time projection also covers pre-chainId records. Never migrate a merchant's history on read.
export function conversations(jobs,proposal){
  const byId=new Map(jobs.map(j=>[j.id,j]))
  const replied=new Set(),broken=new Set(),roots=new Map()
  for(const j of jobs){
    let p=j
    const seen=new Set([j.id])
    while(p.spec?.parent){
      const q=byId.get(p.spec.parent)
      if(!q||q.owner!==j.owner||q.scope!==j.scope||q.base!==j.base||seen.has(q.id)||
        q.spec.section!==j.spec.section||!proposal(q)){
        broken.add(j.id);break
      }
      seen.add(q.id)
      p=q
    }
    if(!broken.has(j.id)){
      roots.set(j.id,p.id)
      if(j.spec?.parent)replied.add(j.spec.parent)
    }
  }
  function state(p){
    if(!p)return
    if(broken.has(p.id)||!byId.has(p.id))return 'archived'
    if(replied.has(p.id)&&['pending','clarify'].includes(p.state))return 'answered'
    return p.state
  }
  function context(id){
    if(broken.has(id))return []
    const turns=[]
    for(let j=byId.get(id);j;j=byId.get(j.spec?.parent)){
      const p=proposal(j)
      turns.unshift({id:j.id,instruction:j.spec.instruction,answer:j.spec.answer,question:p?.question})
    }
    return turns
  }
  return {state,context,root:id=>roots.get(id)||id}
}
export function forMerchant(message,question=false){
  if(!message||/[\u3400-\u9fff]/u.test(message))return message
  if(question&&/bottle|cap/i.test(message))return '请说明要修改哪个瓶子、瓶盖的位置和颜色，以及哪些部分需要保持不变。'
  return question?'请补充要修改的具体位置和期望效果。':'已根据修改意见调整，请核对新稿。'
}
