import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const window={};
function load(file){
  const code=readFileSync(new URL('../studio/'+file+'.js',import.meta.url),'utf8');
  runInNewContext(code,{window},{filename:file+'.js'});
}
load('catalog');
const ids=window.FCproducts.map(product=>product.id);
const groups=['home','pets','travel','auto','craft'];
const counts=[];
for(const group of groups){
  const before=Object.keys(window.FCCreatorPicks||{}).length;
  load('promotion/creator-picks-'+group);
  counts.push(Object.keys(window.FCCreatorPicks).length-before);
}
const picks=window.FCCreatorPicks;
const rows=Object.values(picks).flat();

test('五份推荐名单按稳定商品 ID 合并，覆盖商品目录且每款恰好五人',()=>{
  groups.forEach((group,i)=>assert.ok(counts[i]>0,group+' 未新增商品'));
  assert.deepEqual(Object.keys(picks).sort(),Array.from(ids).sort());
  for(const id of ids){
    assert.ok(Array.isArray(picks[id]),id);
    assert.equal(picks[id].length,5,id);
  }
});

test('推荐账号全库唯一，有昵称、合规粉丝量及中英文拍摄建议',()=>{
  const seen=new Set();
  for(const {handle,name,followers,why,idea} of rows){
    assert.match(handle,/^@[\w.]{1,24}$/);
    assert.ok(!seen.has(handle.toLowerCase()),'重复账号 '+handle);
    seen.add(handle.toLowerCase());
    assert.match(name,/\S/,handle);
    assert.ok(Number.isSafeInteger(followers)&&followers>=1000&&followers<=500000,handle);
    assert.match(why,/\p{Script=Han}/u,handle);
    assert.match(idea,/[a-z]+\s+[a-z]+/i,handle);
    assert.doesNotMatch(idea,/\p{Script=Han}/u,handle);
  }
});

test('每位达人都有公开 HTTPS 来源，个人主页和 TikTok 作品链接与账号一致',()=>{
  for(const {handle,source,clip} of rows){
    const url=new URL(source);
    assert.equal(url.protocol,'https:',handle);
    assert.ok(url.hostname.includes('.')&&!url.username&&!url.password,source);
    assert.doesNotMatch(url.hostname,/(?:^|\.)(?:example\.(?:com|net|org)|localhost|invalid|test)$/i);
    assert.notEqual(url.pathname,'/',source);
    assert.doesNotMatch(url.pathname,/\/search(?:\/|$)/i);
    const profile=url.pathname.match(/^\/(?:@|tiktok\/|(?:all\/)?creator\/)([\w.]+)\/?$/i);
    if(profile)assert.equal('@'+profile[1].toLowerCase(),handle.toLowerCase(),source);
    if(clip==null)continue;
    const post=clip.match(/^https:\/\/(?:www\.)?tiktok\.com\/(@[\w.]+)\/video\/[1-9]\d{14,19}\/?$/i);
    assert.ok(post,clip);
    assert.equal(post[1].toLowerCase(),handle.toLowerCase(),clip);
  }
});

test('均播仅可填正整数，缺失时留空，话题榜上的播放量不作为均播',()=>{
  for(const {handle,source,avgViews} of rows){
    if(avgViews!=null)assert.ok(Number.isSafeInteger(avgViews)&&avgViews>0,handle);
    const {hostname,pathname}=new URL(source);
    if(hostname==='tokranks.com'&&pathname.includes('/tag/'))assert.ok(avgViews==null,handle);
  }
  assert.ok(rows.some(row=>row.avgViews==null));
  assert.ok(rows.some(row=>row.avgViews!=null));
});
