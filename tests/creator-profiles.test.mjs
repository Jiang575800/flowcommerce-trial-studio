import assert from 'node:assert/strict';
import {test} from 'node:test';
import {creatorProfiles} from '../server/creator-profiles.mjs';

const request = handles=>new Request('http://localhost/api/creators/profiles',{method:'POST',body:JSON.stringify({handles})});

test('公开主页查询只向 TikTok 请求合法且不重复的账号，拒绝整段 URL 和超量请求', async()=>{
  let calls=0;
  for(const value of [null,[],['https://example.com'],['@a/../../b'],['@x?y'],[3],Array(7).fill('@a')]){
    assert.equal((await creatorProfiles(request(value),()=>{calls++})).status,400);
  }
  assert.equal(calls,0);
});

test('公开主页查询保留可核对的账号，拒绝错配、第三方脚本、错误响应和隐含的粉丝数', async()=>{
  const urls=[];
  const result=await creatorProfiles(request(['@One','@one','@two','@three','@four']),async(url,options)=>{
    urls.push(url);
    assert.equal(options.redirect,'error');
    if(url.endsWith('@three')) throw Error('network error');
    if(url.endsWith('@four')) return new Response('missing',{status:404});
    return Response.json({author_name:'One',author_url:'https://www.tiktok.com/@One',html:'<script></script>',followers:123});
  });
  assert.deepEqual(urls,['one','two','three','four'].map(x=>'https://www.tiktok.com/oembed?url=https://www.tiktok.com/@'+x));
  assert.deepEqual(await result.json(),{items:[{name:'One',handle:'@one'}],unavailable:['@two','@three','@four']});
});
