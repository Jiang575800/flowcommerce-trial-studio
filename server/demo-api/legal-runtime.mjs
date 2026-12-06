import {RequestError} from './shared.mjs';

export function legalResearchMode(env = process.env) {
  return env.LEGAL_RESEARCH_MODE === 'live' ? 'live' : 'offline';
}

export function requireLiveLegalResearch(mode) {
  if (mode !== 'live') {
    throw new RequestError(503, 'LEGAL_RESEARCH_DISABLED', '联网法规研究已关闭，可使用内置示例规则筛选。');
  }
}
