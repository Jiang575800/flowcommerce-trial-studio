import { readFileSync } from 'node:fs';

const manifest = JSON.parse(readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));

export function loadResearchFixture({ productType, mode } = {}) {
  const entry = mode === 'simulation' && typeof productType === 'string'
    ? manifest.scenarios.find(scene => scene.productType === productType.trim())
    : undefined;

  if (!entry) {
    throw Object.assign(new Error('没有匹配商品类型和来源模式的固定研究场景。'), {
      code: 'REPLAY_NOT_FOUND',
      status: 404,
      statusCode: 404,
    });
  }

  return JSON.parse(readFileSync(new URL(entry.path, import.meta.url), 'utf8'));
}

export function loadCommunityRecording({ productType, market, platform, action }) {
  const entry = action === 'collect' && manifest.recordedCommunity.find(scene =>
    scene.productType === productType && scene.market === market && scene.platform === platform);
  if (!entry) {
    throw Object.assign(new Error('当前市场、平台、商品类型和动作没有匹配的真实社区回执。'), {
      code: 'REPLAY_NOT_FOUND',
      status: 404,
      statusCode: 404,
    });
  }
  return JSON.parse(readFileSync(new URL(entry.path, import.meta.url), 'utf8'));
}
