// 在独立评分库与独立本地端口验收；不修改用户正在使用的评分。
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {createReadStream, copyFileSync, mkdtempSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {defaultDbPath} from '../server/demo-api/market-product.mjs';
import {SelectionScoreStore} from '../server/demo-api/selection-score-store.mjs';

const project=fileURLToPath(new URL('../',import.meta.url));
const sourcePath=process.env.US_MARKET_DB_PATH || defaultDbPath;
const scorePath=process.env.SELECTION_SCORES_DB_PATH || join(project,'.demo-data/selection-scores.sqlite');
const output=process.argv[2] ? resolve(process.argv[2]) : join(tmpdir(),'五维评分真实HTTP验收.json');
const folder=mkdtempSync(join(tmpdir(),'five-factor-http-'));
const isolatedScorePath=join(folder,'selection-scores.sqlite');
const target='B09FCBZ4YK';
const calls=[];
let child;
async function digest(path) {
  const hash=createHash('sha256');
  for await(const bytes of createReadStream(path)) hash.update(bytes);
  return hash.digest('hex');
}
async function stop() {
  if(child && child.exitCode===null && child.signalCode===null) { const ended=once(child,'exit'); child.kill(); await ended; }
  child=undefined;
}
async function start() {
  child=spawn(process.execPath,['local.mjs'],{cwd:project,env:{...process.env,PORT:'0',
    US_MARKET_DB_PATH:sourcePath,SELECTION_SCORES_DB_PATH:isolatedScorePath},stdio:['ignore','pipe','pipe']});
  return new Promise((resolve,reject)=>{
    let out='',err='';
    const timer=setTimeout(()=>reject(new Error('隔离后端启动超时')),10000);
    child.stderr.on('data',chunk=>{err+=chunk;});
    child.once('exit',code=>{clearTimeout(timer);reject(new Error(`后端提前退出 ${code}: ${err}`));});
    child.stdout.on('data',chunk=>{
      out+=chunk;const match=out.match(/http:\/\/127\.0\.0\.1:\d+/);
      if(match){clearTimeout(timer);resolve(match[0]);}
    });
  });
}
async function request(base,path,body,method='POST',status=200) {
  const started=Date.now();
  const response=await fetch(base+path,{method,headers:{'Content-Type':'application/json'},
    ...(body===undefined?{}:{body:JSON.stringify(body)}),signal:AbortSignal.timeout(120000)});
  const value=await response.json();
  calls.push({请求:{path,method,...(body===undefined?{}:{body})},状态码:response.status,耗时毫秒:Date.now()-started,响应:value});
  assert.equal(response.status,status,JSON.stringify(value));
  console.log(JSON.stringify({path,status:response.status,耗时毫秒:Date.now()-started,首位:value.items?.[0]?.asin}));
  return value;
}
try {
  const store=new SelectionScoreStore({sourcePath,scorePath});
  try { store.seed(); } finally { store.close(); }
  const before={母库:await digest(sourcePath),正式评分库:await digest(scorePath)};
  copyFileSync(scorePath,isolatedScorePath);
  let base=await start();
  const metadata=await request(base,'/api/v1/selection/score-metadata',undefined,'GET');
  assert.equal(metadata.scoredProductCount,metadata.snapshot.rowCount);
  const first=await request(base,'/api/v1/selection/rank',{market:'US',platform:'amazon',pageSize:3});
  const original=await request(base,'/api/v1/selection/scores/read',{asins:[target]});
  const edited=await request(base,'/api/v1/selection/scores',{expectedRevision:original.revision,note:'仅隔离验收库：目标商品五项设为100',
    items:[{asin:target,scores:{demand:100,competition:100,margin:100,supply:100,content:100}}]},'PUT');
  const second=await request(base,'/api/v1/selection/rank',{market:'US',platform:'amazon',pageSize:3});
  assert.equal(second.items[0].asin,target);
  assert.equal(second.items[0].score,100);
  assert.equal(second.items[0].scoreSource.mode,'manual');
  assert.equal(second.pagination.total,first.pagination.total);
  await request(base,'/api/v1/selection/rank',{scoreRevision:first.scoreRevision},'POST',409);
  await stop();base=await start();
  const persisted=await request(base,'/api/v1/selection/scores/read',{asins:[target]});
  assert.equal(persisted.revision,edited.revision);
  assert.deepEqual(persisted.items[0].scores,edited.items[0].scores);
  const reranked=await request(base,'/api/v1/selection/rank',{asins:[target,'B086KSDTQ4'],
    weights:{demand:20,competition:15,margin:25,supply:15,content:25}});
  assert.equal(reranked.items[0].asin,target);
  const after={母库:await digest(sourcePath),正式评分库:await digest(scorePath)};
  assert.deepEqual(after,before);
  const report={验收日期:new Date().toISOString(),范围:'真实母表与隔离评分副本、实际本地HTTP；无外部接口调用',
    覆盖:{商品总数:metadata.snapshot.rowCount,评分行数:metadata.scoredProductCount,法规筛后候选:first.pagination.total,
      修改前首位:first.items[0]?.asin,修改后首位:second.items[0]?.asin,修改后总分:second.items[0]?.score,
      重启持久化:true,过期分页版本拒绝:true,正式评分与母库保持原字节:true},来源校验:{before,after},回执:calls};
  writeFileSync(output,JSON.stringify(report,null,2)+'\n',{flag:'wx'});
  console.log('验收完成：'+output);
} finally {await stop();rmSync(folder,{recursive:true,force:true});}
