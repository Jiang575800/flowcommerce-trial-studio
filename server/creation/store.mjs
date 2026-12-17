import {DatabaseSync} from 'node:sqlite'
import {mkdirSync,writeFileSync,readFileSync,existsSync} from 'node:fs'
import {join} from 'node:path'
import {sha,uuid,check} from './domain.mjs'

export function store(dir) {
  const root=join(dir,'media')
  mkdirSync(root,{recursive:true,mode:0o700})
  const db=new DatabaseSync(join(dir,'creation.sqlite'))
  db.exec("PRAGMA busy_timeout=6000; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; CREATE TABLE IF NOT EXISTS docs(bucket TEXT,id TEXT,owner TEXT,parent TEXT,state TEXT,data TEXT, PRIMARY KEY(bucket,id)); CREATE INDEX IF NOT EXISTS member ON docs(bucket,owner,parent); CREATE INDEX IF NOT EXISTS todo ON docs(bucket,state);")
  function atomic(fn){
    if(db.isTransaction)return fn()
    db.exec('BEGIN IMMEDIATE')
    try{const r=fn();db.exec('COMMIT');return r}catch(e){db.exec('ROLLBACK');throw e}
  }
  const put=(type,row)=>{
    db.prepare('INSERT INTO docs VALUES(?,?,?,?,?,?) ON CONFLICT(bucket,id) DO UPDATE SET state=excluded.state,data=excluded.data')
      .run(type,row.id,row.owner||'',row.scope||'',row.state||'',JSON.stringify(row))
    return row
  }
  const get=(type,id,owner)=>{
    if(!id)return
    const row=db.prepare('SELECT data FROM docs WHERE bucket=? AND id=?').get(type,id)
    if(!row)return
    const value=JSON.parse(row.data)
    if(owner===undefined||value.owner===owner)return value
  }
  const list=(type,owner,scope,active=false)=>db.prepare("SELECT data FROM docs WHERE bucket=?"+
   (owner!==undefined?' AND owner=?':'')+(scope?' AND parent=?':'')+(active?" AND state NOT IN ('done','failed','cancelled','held','invalid','download_failed','post_failed')":'')+
   " ORDER BY rowid DESC").all(type,...(owner===undefined?[]:[owner]),...(scope?[scope]:[])).map(x=>JSON.parse(x.data))
  const path=a=>join(root,a.digest+'.'+a.ext)
  function writable(){
    // Exercise the same volume and SQLite write lock as the queue without retaining a heartbeat.
    const id=uuid()
    db.exec('BEGIN IMMEDIATE')
    try{put('probe',{id});return get('probe',id)?.id===id}finally{db.exec('ROLLBACK')}
  }
  return {...operations({atomic,get,put,list,path}),writable,close:()=>db.close()}
}

// The business rules and operation idempotency are identical across stores.
export function operations({atomic,get,put,list,path}){
  function requireRow(...args){const v=get(...args);check(v,'找不到这份内容',404);return v}
  function once(owner,op,input,fn){
    check(/^[a-z0-9-]{12,100}$/i.test(op||''),'请重新确认操作')
    const id=sha([owner,op]),digest=sha(input)
    return atomic(()=>{
      const prior=get('operation',id)
      if(prior){check(prior.digest===digest,'本次操作已经登记，请刷新查看',409);return prior.value}
      const value=fn()
      put('operation',{id,owner,digest,value})
      return value
    })
  }
  function save(owner,product,buf,ext,meta={}){
    const digest=sha(buf),id=sha([owner,product,digest,ext])
    const prior=get('asset',id)
    const a={id,owner,scope:product,digest,ext,bytes:buf.length,revision:1,...meta}
    if(!existsSync(path(a))){
      try{writeFileSync(path(a),buf,{flag:'wx',mode:0o600})}
      catch(e){if(e.code!=='EEXIST')throw e}
    }
    return prior||put('asset',a)
  }
  function asset(owner,product,id){
    const a=requireRow('asset',id,owner)
    check(a.scope===product,'请使用当前商品的素材')
    return a
  }
  function read(a){
    const buf=readFileSync(path(a))
    check(sha(buf)===a.digest,'文件校验失败')
    return buf
  }
  return {atomic,put,get,require:requireRow,list,once,path,save,asset,read}
}
