// Local acceptance only. Do not inherit an operator's generation credentials.
import {mkdirSync,copyFileSync,existsSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {join,resolve} from 'node:path'
process.chdir(fileURLToPath(new URL('../',import.meta.url)))
const folder=resolve('.demo-data/video-preview')
for(const dir of ['tmp','cache','legacy','production'])mkdirSync(join(folder,dir),{recursive:true})
const db=join(folder,'catalog.sqlite')
if(!existsSync(db))copyFileSync('data/catalog.sqlite',db)
const flag=process.env.FC_VIDEO_LAB_ENABLED??'1'
if(!['0','1'].includes(flag))throw Error('FC_VIDEO_LAB_ENABLED expects 0 or 1')
Object.assign(process.env,{
  PORT:'43386',FLOW_LISTEN_HOST:'127.0.0.1',FLOW_PUBLIC_STATIC_DEMO:'1',
  FC_VIDEO_LAB_ENABLED:flag,DEMO_DB_PATH:db,FLOW_VIDEO_PUBLIC_ORIGIN:'',
  FLOW_VIDEO_DATA_DIR:join(folder,'legacy'),FC_VIDEO_LAB_DATA_DIR:join(folder,'production'),
  XDG_CACHE_HOME:join(folder,'cache'),HF_HOME:join(folder,'cache'),TMPDIR:join(folder,'tmp'),
  OPENAI_API_KEY:'',OPENROUTER_API_KEY:'',NIGUANG_API_KEY:'',NG_API_KEY:'',DEEPSEEK_API_KEY:''
})
await import('../local.mjs')
