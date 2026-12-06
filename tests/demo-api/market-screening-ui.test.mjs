import test from 'node:test';
import assert from 'node:assert/strict';
import {destinationScreeningMarkup} from '../../frontend/v0.5.0/native-backend.mjs';

const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');

test('推荐区只用后端结果显示规则来源和排除件数', () => {
  const html = destinationScreeningMarkup({scannedCount:36285, excludedCount:1,
    rules:[{label:'婴儿自助喂奶枕', authority:'英国 OPSS 产品安全警示', url:'https://www.gov.uk/test', excludedCount:1}]}, escape);
  assert.match(html, /已初筛 36,285 件/);
  assert.match(html, /按商品标题预先排除婴儿自助喂奶枕 1 件/);
  assert.match(html, /href="https:\/\/www\.gov\.uk\/test"/);
  assert.doesNotMatch(html, /<button|<input|<select|仿真/);
});

test('规则说明转义商品类型并拒绝非 HTTPS 链接', () => {
  const html = destinationScreeningMarkup({scannedCount:12, excludedCount:0,
    rules:[{label:'<img onerror=alert(1)>', authority:'OPSS', url:'javascript:alert(1)', excludedCount:0}]}, escape);
  assert.match(html, /&lt;img/);
  assert.doesNotMatch(html, /<img|javascript:|href=/);
});
