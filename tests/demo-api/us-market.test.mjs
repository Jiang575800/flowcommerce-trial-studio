import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {after, test} from 'node:test';
import {demoFetch} from '../../server/demo-api/http.mjs';
import {createResearchFetch} from '../../server/demo-api/research-http.mjs';
import {ResearchStore} from '../../server/demo-api/research-store.mjs';

const folder = mkdtempSync(join(tmpdir(), 'flowcommerce-us-test-'));
const dbPath = join(folder, 'us-market.sqlite');
const endpoint = 'http://127.0.0.1/api/v1/research/us-market';
process.env.US_MARKET_DB_PATH = dbPath;
after(() => rmSync(folder, {recursive: true, force: true}));

async function query(body, expectedStatus = 200, translateQuery) {
  const response = await demoFetch(new Request(endpoint, {
    method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body),
  }), {translateQuery});
  const result = await response.json();
  assert.equal(response.status, expectedStatus, JSON.stringify(result));
  assert.ok(result.requestId);
  return result;
}

test('研究查询先校验请求并明确区分数据未准备', async () => {
  assert.equal((await query({query: '  '}, 400)).code, 'INVALID_INPUT');
  assert.equal((await query({query: 'coffee mug', pageSize: 101}, 400)).code, 'INVALID_INPUT');
  assert.equal((await query({query: 'coffee mug'}, 404)).code, 'US_MARKET_DATASET_NOT_FOUND');
});

test('导入商品快照并按同一匹配集计算统计与分页', async () => {
  const products = join(folder, 'products.csv');
  const categories = join(folder, 'categories.csv');
  writeFileSync(categories, "id,category_name\n110,Men's Clothing\n170,Kitchen & Dining\n199,Outdoor Recreation\n");
  writeFileSync(products, [
    'asin,title,productURL,stars,reviews,price,category_id,boughtInLastMonth',
    'B000000001,Mens Boxer Briefs,https://www.amazon.com/dp/B000000001,4.1,7,10,110,100',
    'B000000002,Men Cotton Boxer-Brief Pack,https://www.amazon.com/dp/B000000002,4.2,6,20,110,0',
    'B000000003,"Cotton Boxer Briefs, three pairs",https://www.amazon.com/dp/B000000003,4.3,5,30,110,100',
    'B000000004,Air Mesh Boxer Briefs,https://www.amazon.com/dp/B000000004,4.4,4,60,110,300',
    'B000000005,Boxer Briefs with Seamless Design,https://www.amazon.com/dp/B000000005,0,0,0,110,',
    'B000000006,Boxer Briefs Picture Coffee Mugs,https://www.amazon.com/dp/B000000006,4.5,3,1,170,200',
    'B000000007,Foldable Camping Chair,https://www.amazon.com/dp/B000000007,4.6,6,40,199,50',
    'B000000008,Camping Folding Chairs,https://www.amazon.com/dp/B000000008,4.2,5,20,199,0',
    'B000000009,Ceramic Coffee Mug,https://www.amazon.com/dp/B000000009,4.1,5,35,170,',
    'B000000010,Boxer Training Briefs,https://www.amazon.com/dp/B000000010,4.0,5,70,110,',
    'B000000011,Wireless Rechargeable Mouse,https://www.amazon.com/dp/B000000011,4.2,10,13,199,50',
  ].join('\n') + '\n');
  execFileSync('python3', [fileURLToPath(new URL('../../scripts/seed-us-market.py', import.meta.url)),
    '--products', products, '--categories', categories, '--output', dbPath], {encoding: 'utf8'});

  const before = readFileSync(dbPath);
  const first = await query({query: '男士平角内裤', pageSize: 2});
  assert.equal(first.market, 'US');
  assert.equal(first.platform, 'amazon');
  assert.equal(first.snapshot.month, '2023-09');
  assert.equal(first.snapshot.rowCount, 11);
  assert.equal(first.snapshot.categoryCount, 3);
  assert.equal(first.match.mode, 'mapped_chinese');
  assert.equal(first.match.category, "Men's Clothing");
  assert.equal(first.match.count, 5);
  assert.equal(first.status, 'insufficient_sample');
  assert.deepEqual(first.metrics, {
    pricedCount: 4, priceP25: 17.5, priceMedian: 25, priceP75: 37.5,
    purchaseSignalCount: 3, purchaseTiers: [{value: 100, count: 2}, {value: 300, count: 1}],
  });
  assert.deepEqual(first.pagination, {page: 1, pageSize: 2, total: 5});
  assert.equal(first.products[0].asin, 'B000000004');
  assert.equal(first.products[0].url, 'https://www.amazon.com/dp/B000000004');
  assert.ok(first.evidenceGaps.length);
  const traditional = await query({query: '男士平角內褲', pageSize: 2}, 200, async () => {
    throw new Error('已有映射时无需翻译');
  });
  assert.deepEqual(traditional.match, first.match);
  assert.deepEqual(traditional.products, first.products);

  const last = await query({query: '男士内裤', page: 3, pageSize: 2});
  assert.deepEqual(last.metrics, first.metrics);
  assert.equal(last.products.length, 1);
  assert.equal(last.products[0].price, null);
  assert.equal(last.products[0].stars, null);
  assert.equal(last.products[0].reviews, null);
  assert.equal(last.products[0].purchaseSignal, null);

  assert.equal((await query({query: '折叠露营椅'})).match.count, 2);
  assert.equal((await query({query: '咖啡马克杯'})).match.count, 2);
  const mouse = await query({query: '无线鼠标'});
  assert.equal(mouse.match.mode, 'mapped_chinese');
  assert.equal(mouse.match.category, null);
  assert.equal(mouse.products[0].asin, 'B000000011');
  const english = await query({query: 'sturdy coffee OR mug'});
  assert.equal(english.match.mode, 'english');
  assert.equal(english.match.count, 0);
  assert.equal((await query({query: 'ceramic COFFEE mug'})).products[0].asin, 'B000000009');
  const unmapped = await query({query: '不存在 品类 coffee'}, 200, async () => ' nonexistent coffee ');
  assert.equal(unmapped.match.mode, 'translated_chinese');
  assert.equal(unmapped.status, 'no_match');
  assert.equal(unmapped.match.count, 0);
  assert.equal(unmapped.metrics.priceMedian, null);
  assert.equal((await query({query: 'azzznoresult'})).status, 'no_match');
  assert.deepEqual(readFileSync(dbPath), before);
});

test('未映射的简繁搜索使用翻译，并能用原中文建立研究', async () => {
  const translateQuery = async input => {
    assert.equal(input, '陶瓷咖啡马克杯');
    return 'Ceramic coffee mug.';
  };
  for (const input of ['陶瓷咖啡马克杯', '陶瓷咖啡馬克杯']) {
    const result = await query({query: input}, 200, translateQuery);
    assert.equal(result.query, input);
    assert.deepEqual(result.match, {mode: 'translated_chinese', terms: ['ceramic', 'coffee', 'mug'], category: null, count: 1});
    assert.equal(result.products[0].asin, 'B000000009');

    const store = new ResearchStore(':memory:');
    try {
      const research = createResearchFetch({store, translateQuery});
      const response = await research(new Request(new URL('/api/v1/research/contexts', endpoint), {
        method: 'POST', body: JSON.stringify({query: input, productType: input, purchaseQuantity: 10,
          selectionRef: result.products[0].selectionRef, modes: {community: 'simulation', sourcing: 'simulation'}}),
      }));
      const context = await response.json();
      assert.equal(response.status, 201, context.message);
      assert.equal(context.context.query, input);
      assert.deepEqual(context.context.marketSnapshot.match, result.match);
    } finally {store.close();}
  }
});

test('翻译失败明确返回服务错误，英文和既有中文映射仍可直接查', async () => {
  const fail = async () => {throw new Error('模型加载失败');};
  const error = await query({query: '陶瓷杯'}, 503, fail);
  assert.equal(error.code, 'SEARCH_TRANSLATION_UNAVAILABLE');
  assert.equal((await query({query: '陶瓷杯'}, 503, async () => '陶瓷杯')).code, error.code);
  assert.equal((await query({query: 'ceramic coffee mug'}, 200, fail)).products[0].asin, 'B000000009');
});
