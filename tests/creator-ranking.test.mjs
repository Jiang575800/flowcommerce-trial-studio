import test from 'node:test';
import assert from 'node:assert/strict';
import {rankCreators,screenCreators} from '../server/creator-ranking.mjs';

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
    ext:{author_id:'123',region:'us',author_followers:1200}, published_at:'2026-12-12T10:11:12Z'
  });
  const [result] = rank([row],[keywords[0]]);
  assert.ok(Number.isInteger(result.score) && result.score>0 && result.score<=100);
  assert.deepEqual(result,{
    name:'Alice',handle:'@alice',followers:1200,region:'US',matchType:'product',score:result.score,
    matchedKeywords:[keywords[0]],videoCount:1,
    video:{url:'https://www.tiktok.com/@alice/video/'+id,caption:'My travel toiletry bag!',
      views:26000,likes:1320,posted:'2026-12-12T10:11:12.000Z'}
  });
});

test('跨关键词重复作品只计一次，按作者编号和大小写归并，保留最相关的作品数据', () => {
  const first = item('alice','101',keywords[0],{ext:{author_id:'4001',region:'US',author_followers:2435}});
  const second = item('old_name','102',keywords[1],{ext:{author_id:'4001'},engagement:{views:1400,likes:36}});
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
  assert.deepEqual(results.map(x=>x.handle),['@expert']);
});

test('同等匹配时优先近期、目标作品地区和较好表现，粉丝规模不决定排序', () => {
  const rows = rank([
    item('old','200',keywords[0],{published_at:'2025-12-10T00:00:00Z',ext:{region:'US',author_followers:400000}}),
    item('outside','201',keywords[0],{ext:{region:'DE',author_followers:10000}}),
    item('local','202'),
    item('low','203',keywords[0],{engagement:{likes:0,views:12}})
  ]);
  assert.equal(rows[0].handle,'@local');
  assert.equal(rows.at(-1).handle,'@old');
  assert.equal(rows.find(x=>x.handle==='@outside').region,'DE');
});

test('标签、无空格语言和发布时间秒数兼容', () => {
  const [row] = rank([item('travels','300','',{author:{handle:'@travels'},ext:{
    region:'XXX',hashtags:['#TravelToiletryBag'],published_at_epoch:1792371884,author_followers:1300
  },published_at:null})]);
  assert.equal(row.region,'');
  assert.equal(row.followers,1300);
  assert.equal(row.video.posted,'2026-10-19T01:04:44.000Z');
  assert.equal(rank([item('case','303','For your next trip #toiletrybag')],[keywords[0]]).length,1);
  const [cjk] = rank([item('neko','301','今天试试猫咪饮水机',{published_at:'invalid'})],['猫咪饮水机']);
  assert.equal(cjk.video.likes,1320);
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

test('粉丝范围含上下限，不接受缺失、异常数字或过期粉丝数，不拿不合格账号凑数',()=>{
  const items=[0,999,1000,500000,500001,undefined,-3,'8000'].map((n,i)=>
    item('creator'+i,String(600+i),keywords[0],{ext:{author_followers:n}}));
  items.push(item('creator0','800',keywords[0],{published_at:'2026-10-10T02:22:00Z'}));
  const {items:rows,stats}=screenCreators([{items}],{keywords,now});
  assert.deepEqual(rows.map(row=>row.followers),[1000,500000]);
  assert.deepEqual(stats,{matched:8,followers:6,activity:0,brand:0,qualified:2});
});

test('同条作品播放、赞数和点赞率都要达标，拒绝缺失、异常计数和多数作品低互动的账号',()=>{
  const items=[[499,50],[500,9],[500,10],[1001,10],[1000,10],[null,15],[1000,null],[500,501],[900,false]]
    .map(([views,likes],i)=>item('creator'+i,String(101+i),keywords[0],{engagement:{views,likes}}));
  items.push(item('creator2','600',keywords[0],{engagement:{views:500000,likes:250}}));
  assert.deepEqual(rank(items).map(row=>row.handle).sort(),['@creator2','@creator4']);
  const low=item('creator2','601',keywords[0],{engagement:{views:90,likes:22}});
  const rows=rank([...items,low,items[2],items[2]]);
  assert.deepEqual(rows.map(row=>row.handle),['@creator4']);
  assert.deepEqual(rank([items[0],item('creator0','999',keywords[0],{engagement:{views:1000,likes:9}})]),[]);
});

test('品牌自有话题、定制销售和明确自营会排除整位作者，第三方测评和带货可保留',()=>{
  const items=[
    item('packpro_us.life','101','Travel toiletry bag #packpro',{author:{username:'packpro_us.life',display_name:'PACKPRO.US'}}),
    item('bluefoxleathercraft','102','Travel toiletry bag with personalization available'),
    item('jane_shopping','103','Honest review of the PackPro travel toiletry bag #packpro #ad #tiktokshop'),
    item('bags','104','Travel toiletry bag from our new collection'),
    item('bags','105','Travel toiletry bag tips'),
    item('trips.shop','106'),
    item('travelofficialstore','107'),
    item('travelco_official','108',keywords[0],{author:{username:'travelco_official',display_name:'TravelCo Official'}}),
    item('travelsale','109',keywords[0],{author:{username:'travelsale',display_name:'TravelCo Store'}}),
    item('reviewer','110',keywords[0],{author:{username:'reviewer',display_name:'Jess | TikTok Shop'}})
  ];
  const {items:rows,stats}=screenCreators([{items}],{keywords,now});
  assert.deepEqual(rows.map(row=>row.handle),['@jane_shopping','@reviewer']);
  assert.deepEqual(stats,{matched:9,brand:7,followers:0,activity:0,qualified:2});
});

test('打包场景能拓展品类，弱相关泛旅行词不入选，同等互动下优先直接展示商品的作品',()=>{
  const terms=['travel toiletry bag','dopp kit','pack my toiletry bag','carry on packing essentials','pack with me business trip'];
  const rows=rank([item('dopp','801','My Dopp kit'),item('tour','802','Business trip downtown'),
    item('trip','803','#packwithme #businesstrip'),item('case','804','My #carryon #packingessentials'),
    item('pack','805','Packing my toiletry bag'),item('life','806','Packing for a business trip')],terms);
  assert.equal(rows[0].handle,'@dopp');
  assert.deepEqual(rows.filter(r=>r.matchType==='product').map(r=>r.handle).sort(),['@dopp','@pack']);
  assert.deepEqual(rows.filter(r=>r.matchType==='scene').map(r=>r.handle).sort(),['@case','@life','@trip']);
});
