import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, chmodSync } from 'node:fs'
import { join } from 'node:path'
import type { Attempt, Board, Clip, Confirmation, Feedback, Frozen, Plan, Project, Proposal, Run, Snapshot, StoryOperation, Trace, Video } from '../../contracts/records.ts'
import type { Scratch } from '../../contracts/scratch.ts'
import { Problem } from '../../contracts/schemas.ts'
import { config } from '../config.ts'
import { hash } from '../common.ts'

mkdirSync(config.dbDir,{recursive:true,mode:0o700})
chmodSync(config.dbDir,0o700)
const db=new DatabaseSync(join(config.dbDir,'lab.sqlite'))
db.exec(`
  PRAGMA journal_mode=WAL;
  PRAGMA busy_timeout=5000;
  CREATE TABLE IF NOT EXISTS records(
    seq INTEGER PRIMARY KEY, kind TEXT NOT NULL, id TEXT NOT NULL, project TEXT NOT NULL,
    parent TEXT, body TEXT NOT NULL CHECK(json_valid(body)), UNIQUE(kind,id)
  );
  CREATE INDEX IF NOT EXISTS history ON records(project,kind,seq);
  CREATE INDEX IF NOT EXISTS children ON records(project,kind,parent,seq);
  CREATE TABLE IF NOT EXISTS operations(
    project TEXT NOT NULL, key TEXT NOT NULL, fingerprint TEXT NOT NULL, result TEXT NOT NULL,
    PRIMARY KEY(project,key)
  );
`)
type Tables={scratch:Scratch; confirmation:Confirmation; story_op:StoryOperation; project:Project; input:Snapshot; board:Board; proposal:Proposal; plan:Plan; run:Run;
  frozen:Frozen; attempt:Attempt; clip:Clip; video:Video; feedback:Feedback; trace:Trace}
type Kind=keyof Tables
const idKeys={scratch:'scratch_id',confirmation:'confirmation_id',story_op:'operation_id',project:'project_id',input:'input_id',board:'board_id',proposal:'proposal_id',plan:'plan_id',
  run:'run_id',frozen:'run_id',attempt:'attempt_id',clip:'clip_id',video:'video_id',feedback:'feedback_id',trace:'trace_id'} as const
const add=db.prepare('INSERT INTO records(kind,id,project,parent,body) VALUES(?,?,?,?,?)')
const update=db.prepare("UPDATE records SET body=?, parent=coalesce(?,parent) WHERE kind=? AND id=? AND project=?")
const select=db.prepare('SELECT body FROM records WHERE project=? AND kind=? AND id=?')
const list=db.prepare('SELECT body FROM records WHERE project=? AND kind=? ORDER BY seq DESC')
const children=db.prepare('SELECT body FROM records WHERE project=? AND kind=? AND parent=? ORDER BY seq DESC')
const globalList=db.prepare('SELECT body FROM records WHERE kind=? ORDER BY seq DESC')
const decode=(row:Record<string,unknown>)=>JSON.parse(String(row.body))
function identify<T extends Kind>(kind:T, row:Tables[T]):string {
  return (row as unknown as Record<string,string>)[idKeys[kind]]
}
export function insert<K extends Kind>(kind:K,row:Tables[K],parent?:string) {
  add.run(kind,identify(kind,row),row.project_id,parent??null,JSON.stringify(row))
  return row
}
export function save<K extends 'project'|'run'|'attempt'|'trace'|'proposal'|'scratch'|'story_op'>(kind:K,row:Tables[K]){
  const parent=kind==='trace'?(row as Trace).run_id??null:null
  if(!update.run(JSON.stringify(row),parent,kind,identify(kind,row),row.project_id).changes) throw missing(kind)
  return row
}
function missing(kind:string){return new Problem('NOT_FOUND','当前项目下找不到资源 '+kind,kind+'_id',404)}
export function get<K extends Kind>(p:string,kind:K,id:string):Tables[K] {
  const row=select.get(p,kind,id)
  if(!row) throw missing(kind)
  return decode(row)
}
export function all<K extends Kind>(p:string,kind:K,parent?:string):Tables[K][] {
  return (parent===undefined?list.all(p,kind):children.all(p,kind,parent)).map(decode)
}
export function inventory<K extends 'project'|'run'>(kind:K):Tables[K][] {
  return globalList.all(kind).map(decode)
}
export function deleteScratch(p:string,id:string) {
  db.prepare("DELETE FROM records WHERE project=? AND kind='scratch' AND id=?").run(p,id)
}
// 与视频操作共享幂等键表。含斜杠的内部键无法通过视频接口的键校验。
export function storyKey(p:string,key:string){
  return db.prepare('SELECT fingerprint,result FROM operations WHERE project=? AND key=?').get(p,'story/'+key)
}
export function rememberStoryKey(p:string,key:string,op:StoryOperation) {
  db.prepare('INSERT INTO operations VALUES(?,?,?,?)').run(p,'story/'+key,op.fingerprint,op.operation_id)
}
export function hasProviderTask(task:string) {
  return !!db.prepare("SELECT 1 FROM records WHERE kind='attempt' AND json_extract(body,'$.task_id')=? LIMIT 1").get(task)
}
// Transactions only contain synchronous operations. No provider call runs inside a transaction.
export function atomic<T>(fn:()=>T) {
  db.exec('BEGIN IMMEDIATE')
  try {const result=fn(); db.exec('COMMIT'); return result}
  catch(e) {db.exec('ROLLBACK');throw e}
}
export function once(p:string,key:string|undefined,payload:unknown,fn:()=>{run_id:string}) {
  if(!key||!/^[-\w.:]{1,160}$/.test(key)) throw new Problem('KEY_REQUIRED','请提供有效的 Idempotency-Key','Idempotency-Key',400)
  const fingerprint=hash(payload)
  return atomic(()=>{
    const row=db.prepare('SELECT fingerprint,result FROM operations WHERE project=? AND key=?').get(p,key)
    if(row) {
      if(row.fingerprint!==fingerprint) throw new Problem('IDEMPOTENCY_CONFLICT','同一幂等键不能提交不同内容','Idempotency-Key',409)
      return JSON.parse(String(row.result)) as {run_id:string}
    }
    const result=fn()
    db.prepare('INSERT INTO operations VALUES(?,?,?,?)').run(p,key,fingerprint,JSON.stringify(result))
    return result
  })
}
