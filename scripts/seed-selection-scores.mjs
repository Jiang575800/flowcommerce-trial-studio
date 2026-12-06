import {SelectionScoreStore} from '../server/demo-api/selection-score-store.mjs';

try {
  const store = new SelectionScoreStore();
  try {
    const {inserted, total, revision} = store.seed();
    console.log(`美国站选品演示评分 · 新增 ${inserted.toLocaleString('zh-CN')} 条 · 共 ${total.toLocaleString('zh-CN')} 条 · 修订号 ${revision}`);
  } finally {
    store.close();
  }
} catch (error) {
  console.error(`生成评分失败 · ${error.message}`);
  process.exitCode = 1;
}
