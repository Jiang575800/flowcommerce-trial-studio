import test from 'node:test';
import assert from 'node:assert/strict';
import {createAutomaticZhihuResearch} from '../studio/zhihu-auto.js';

const product = (id, name, extra = {}) => ({id, name, category:'旅行收纳', source:'flow', demo:false, ...extra});
const item = {title:'旅行收纳经验',url:'https://www.zhihu.com/question/1',summary:'先确认尺寸和收纳方式。'};
const flush = async () => { await new Promise(resolve => setImmediate(resolve)); };
const memoryStorage = () => {
  const data = new Map();
  return {data, getItem:key=>data.get(key), setItem:(key,value)=>data.set(key,value)};
};

test('新增商品用商品名和品类自动检索并整理，旧商品和演示品不消耗额度', async () => {
  const calls = [];
  const storage = memoryStorage();
  const previous = product('old','旧收纳包');
  const added = product('new','便携收纳袋');
  const demo = product('demo','演示收纳袋',{demo:true});
  const options = {
    storage,
    search:async (key, query) => { calls.push(['search', key, query]); return [item]; },
    suggest:async (key, name, sources) => { calls.push(['suggest', key, name, sources]); return [{source:1,action:'标注展开尺寸'}]; },
  };
  const research = createAutomaticZhihuResearch(options);
  research.observe([previous]);
  research.observe([previous, added, demo]);
  assert.equal(calls.length, 0);
  assert.equal(research.get(added).status, 'waiting');
  research.connect('example-key');
  await flush();
  assert.deepEqual(calls, [
    ['search','example-key','便携收纳袋 旅行收纳 选购 使用'],
    ['suggest','example-key','便携收纳袋',[item]],
  ]);
  assert.equal(research.get(added).suggestions[0].action, '标注展开尺寸');
  assert.equal(research.get(previous), undefined);
  assert.equal(research.get(demo), undefined);
  assert.ok(!JSON.stringify([...storage.data]).includes('example-key'));

  const reloaded = createAutomaticZhihuResearch(options);
  reloaded.observe([previous, added]);
  reloaded.connect('example-key');
  await flush();
  assert.equal(reloaded.get(added).status, 'done');
  assert.equal(calls.length, 2);
});

test('限流和网络失败暂停后续自动调用，恢复后继续处理队列', async () => {
  for (const code of ['rate_limited', 'network', 'upstream']) {
    const storage = memoryStorage();
    const added = product('new','便携收纳袋');
    const another = product('next','压缩收纳袋');
    let count = 0;
    const research = createAutomaticZhihuResearch({storage,
      search:async () => {
        if (++count === 1) throw Object.assign(new Error('请求受限'),{code});
        return [];
      },
      suggest:async () => assert.fail('搜索空结果时无需请求直答'),
    });
    research.observe([]);
    research.connect('example-key');
    research.observe([added, another]);
    await flush();
    assert.equal(count, 1);
    assert.equal(research.get(added).status, 'waiting');
    research.resume();
    await flush();
    assert.equal(count, 3);
    assert.equal(research.get(another).status, 'done');
  }
});

test('同一商品编号的名称或类目变化后重新整理，旧结果不显示', async () => {
  const research = createAutomaticZhihuResearch({
    storage:memoryStorage(),
    search:async () => [item],
    suggest:async (key, name) => [{source:1,action:name}],
  });
  const original = product('x','原商品');
  const updated = product('x','新商品',{category:'美妆个护'});
  research.observe([]);
  research.connect('key');
  research.observe([original]);
  await flush();
  assert.equal(research.get(original).suggestions[0].action, '原商品');
  research.observe([updated]);
  assert.equal(research.get(updated).suggestions, undefined);
  await flush();
  assert.equal(research.get(updated).suggestions[0].action, '新商品');
});
