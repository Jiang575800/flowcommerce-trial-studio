import test from 'node:test';
import assert from 'node:assert/strict';
import {rankCreators} from '../server/creator-ranking.mjs';

const now = Date.parse('2026-12-16T00:00:00Z');
const keywords = ['travel toiletry bag', 'hanging toiletry organizer', 'pack my toiletry bag'];
function item(user, id, text=keywords[0], changes={}) {
  return {post:{
    id, url:'https://www.tiktok.com/@'+user+'/video/'+id,
    content:{text}, author:{username:user,display_name:user.toUpperCase()},
    engagement:{views:26000,likes:1320}, published_at:'2026-12-14T00:00:00Z',
    ext:{region:'US',author_followers:1800}, ...changes
  }};
}
const rank = (items, terms=keywords) => rankCreators([{keyword:terms[0],items}],{market:'US',keywords:terms,now});

test('作品链接保留精确 ID，仅输出单条作品的观测值，兼容账号前缀和数字类型', () => {
  const id = '7698178582895529236';
  const row = item('alice',id,'My travel toiletry bag!',{
    id:Number(id),author:{username:'@alice',display_name:'Alice'},
    url:'https://tiktok.com/@alice/video/'+id+'?share=1',
    ext:{author_id:'123',region:'us',author_followers:0}, published_at:'2026-12-12T10:11:12Z'
  });
  const [result] = rank([row],[keywords[0]]);
  assert.ok(Number.isInteger(result.score) && result.score>0 && result.score<=100);
  assert.deepEqual(result,{
    name:'Alice',handle:'@alice',followers:0,region:'US',score:result.score,
    matchedKeywords:[keywords[0]],videoCount:1,
    video:{url:'https://www.tiktok.com/@alice/video/'+id,caption:'My travel toiletry bag!',
      views:26000,likes:1320,posted:'2026-12-12T10:11:12.000Z'}
  });
});

test('跨关键词重复作品只计一次，按作者编号和大小写归并，保留最相关的作品数据', () => {
  const first = item('alice','101',keywords[0],{ext:{author_id:'4001',region:'US',author_followers:435}});
  const second = item('old_name','102',keywords[1],{ext:{author_id:'4001'},engagement:{views:10,likes:0}});
  const third = item('Alice','103',keywords[2]);
  const pages = [{keyword:keywords[0],items:[first]},{keyword:keywords[1],items:[first,second,third]}];
  const rows = rankCreators(pages,{market:'US',keywords,now});
  assert.equal(rows.length,1);
  assert.equal(rows[0].videoCount,3);
  assert.deepEqual(rows[0].matchedKeywords,keywords);
  assert.equal(rows[0].video.views,26000);
  assert.deepEqual(rank([first,first]),rank([first]));
  assert.ok(rows[0].score>rank([first])[0].score);
});

test('品类文本比热度更重要，过滤无关作品、已删除作品、明显店铺和垃圾内容', () => {
  const results = rank([
    item('seller_shop','100',keywords[0],{author:{username:'seller_shop',display_name:'Bag Official Store'}}),
    item('deleted','101',keywords[0],{flags:{deleted:true}}),
    item('viral','102','My travel bag',{engagement:{views:30000000,likes:2000000}}),
    item('expert','103','Travel toiletry bags',{engagement:{views:740,likes:30}}),
    item('offtopic','104','Cheap travel, book my flight #tiktokshop'),
    {...item('spam','105'),computed:{relevance:{spam:0.99}}},
  ],[keywords[0]]);
  assert.deepEqual(results.map(x=>x.handle),['@expert','@viral']);
});

test('同等匹配时优先近期、目标作品地区和较好表现，粉丝规模不决定排序', () => {
  const rows = rank([
    item('old','200',keywords[0],{published_at:'2025-12-10T00:00:00Z',ext:{region:'US',author_followers:40000000}}),
    item('outside','201',keywords[0],{ext:{region:'DE'}}),
    item('local','202'),
    item('low','203',keywords[0],{engagement:{likes:0,views:12}})
  ]);
  assert.equal(rows[0].handle,'@local');
  assert.equal(rows.at(-1).handle,'@old');
  assert.equal(rows.find(x=>x.handle==='@outside').region,'DE');
});

test('标签、无空格语言和发布时间秒数兼容，异常及缺失计数不会被补零', () => {
  const [row] = rank([item('travels','300','',{author:{handle:'@travels'},ext:{
    region:'XXX',hashtags:['#TravelToiletryBag'],published_at_epoch:1792371884,author_followers:-3
  },published_at:null,engagement:{views:null,likes:false}})]);
  assert.equal(row.region,'');
  assert.equal(row.followers,null);
  assert.equal(row.video.views,null);
  assert.equal(row.video.likes,null);
  assert.equal(row.video.posted,'2026-10-19T01:04:44.000Z');
  assert.equal(rank([item('case','303','For your next trip #toiletrybag')],[keywords[0]]).length,1);
  const [cjk] = rank([item('neko','301','今天试试猫咪饮水机',{published_at:'invalid',engagement:{views:100,likes:101}})],['猫咪饮水机']);
  assert.equal(cjk.video.likes,null);
  assert.equal(cjk.video.posted,'');
  assert.equal(rank([item('other','302','my vacation catalog')],['cat']).length,0);
});

test('拒绝外站、账号不符、作品编号不符、非视频及不完整数据', () => {
  const urls = [undefined,'http://www.tiktok.com/@alice/video/101','https://www.tiktok.com.evil.com/@alice/video/101',
    'https://www.tiktok.com@evil.com/@alice/video/101','https://www.tiktok.com/@bob/video/101',
    'https://www.tiktok.com/@alice/video/102','https://www.tiktok.com/@alice/photo/101',
    'https://www.tiktok.com/@alice/video/101/../102','javascript:alert(1)'];
  assert.deepEqual(rank([null,{},...urls.map(url=>item('alice','101',keywords[0],{url}))]),[]);
  assert.deepEqual(rankCreators([null,{items:{}}],{keywords}),[]);
  assert.deepEqual(rank([item('empty','100')],[]),[]);
});

test('结果最多 12 人，顺序稳定，作品摘要有长度上限', () => {
  const items = Array.from({length:16},(_,i)=>item('user_'+i,String(i+1),keywords[0]+' abc'.repeat(300)));
  const rows = rank(items);
  assert.equal(rows.length,12);
  assert.deepEqual(rank([...items].reverse()),rows);
  assert.ok(rows.every(row=>row.video.caption.length<=200));
});
