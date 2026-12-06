import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import http from 'node:http';
import {fileURLToPath} from 'node:url';

for (const path of ['/api/v1/research/contexts', '/api/v1/research/us-market', '/x/../api/v1/research/us-market', '/api/collect', '/api/model', '/api/model/status'])
test(`${path} 真实HTTP入口未接收完超大chunked正文就返回413`,async()=>{
  const child=spawn(process.execPath,['local.mjs'],{cwd:fileURLToPath(new URL('../../',import.meta.url)),env:{...process.env,PORT:'0'},stdio:['ignore','pipe','pipe']});
  try {
    const url=await new Promise((resolve,reject)=>{
      const timer=setTimeout(()=>reject(Error('本地服务启动超时')),3000);
      child.stdout.once('data',data=>{clearTimeout(timer);resolve(data.toString().trim());});
      child.once('error',reject);
    });
    const status=await new Promise((resolve,reject)=>{
      const request=http.request(url,{path,method:'POST'},response=>{resolve(response.statusCode);response.resume();request.destroy();});
      request.on('error',reject); request.setTimeout(500,()=>{request.destroy();reject(Error('服务等待完整超大正文后才拒绝'));});
      request.write('x'.repeat(65537));
    });
    assert.equal(status,413);
    const declared=await new Promise((resolve,reject)=>{
      const request=http.request(url,{path,method:'POST',headers:{'Content-Length':'70000'}},response=>{resolve(response.statusCode);response.resume();request.destroy();});
      request.on('error',reject);request.setTimeout(500,()=>{request.destroy();reject(Error('未在超限请求头时拒绝'));});request.write('x');
    });
    assert.equal(declared,413);
  } finally {child.kill();await new Promise(resolve=>child.once('exit',resolve));}
});
