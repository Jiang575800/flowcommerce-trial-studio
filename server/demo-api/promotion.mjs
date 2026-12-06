import {mainProduct} from './db.mjs';
import {check, checkMoney, missing, publicProduct} from './shared.mjs';

const factLabels = {fit: '版型', material: '面料', size: '尺码', color: '颜色'};
const creativeEvidence = ['src-promotion'];
const factEvidence = ['src-facts'];
const stages = {
  attention_test: {
    objective: 'attention', metrics: ['impressions', 'clicks', 'ctr'],
    tactic: '商品详情头图与版型短片', reason: '用平铺和细节镜头让买家先理解面料与版型。',
    paid: 'Sponsored Products 小额点击测试', stopCondition: '同一素材至少观察 3 天，保留有效展示和点击量再复核。',
  },
  conversion_test: {
    objective: 'conversion', metrics: ['orders', 'conversion_rate', 'acquisition_cost'],
    tactic: '补充尺码图与面料细节的 A+ 内容', reason: '以尺码说明减少下单前的疑问，观察订单与退货。',
    paid: 'Sponsored Products 订单验证', stopCondition: '固定商品与关键词观察 7 天，复核订单、转化率和获客成本。',
  },
};

export function planPromotion(input, product) {
  const {stage = 'attention_test', dailyBudget} = input;
  check(Object.hasOwn(stages, stage), '推流阶段须为曝光试测或转化验证。');
  if (dailyBudget !== undefined) checkMoney(dailyBudget, '每日预算');
  const available = Boolean(product.facts) && input.market === 'SG';
  const {objective, metrics, tactic, reason, paid, stopCondition} = stages[stage];
  const problems = [];
  const support = available ? factEvidence : [];
  if (!available) problems.push(missing('facts', 'MISSING_PRODUCT_FACTS', '当前商品或站点缺可核素材事实。', {productId: product.productId, market: input.market}));
  if (available) problems.push(missing('creators.conversion', 'NO_COMPARABLE_SOURCE', '同类达人演示档案没有可核的转化分子和分母。'));
  return {
    product: publicProduct(product), stage, dataStatus: available ? 'partial' : 'unsupported', missing: problems,
    facts: Object.entries(factLabels).map(([key, label]) => ({key, label, value: available ? product.facts[key] ?? null : null, evidenceIds: support})),
    audience: {description: available ? '关注舒适、基础穿搭及尺码信息的买家' : '需补齐商品事实与受众资料', status: available ? 'hypothesis' : 'needs_evidence', evidenceIds: support},
    organic: available ? [{tactic, objective, metrics, reason, evidenceIds: [...factEvidence, ...creativeEvidence]}] : [],
    paid: available ? [{
      tactic: paid, objective, metrics, stopCondition, status: dailyBudget?.amountMinor ? 'ready_to_review' : dailyBudget ? 'not_applicable' : 'needs_review',
      budget: dailyBudget ?? null, evidenceIds: creativeEvidence,
    }] : [],
    creators: available ? [{id: 'creator-demo-1', type: '同类服装测评', status: 'needs_evidence', conversion: null, evidenceIds: creativeEvidence}] : [],
    creativeReview: {
      templateId: 'apparel-amazon-v1', requiredFactKeys: Object.keys(factLabels),
      aiVideoNoVisibleFace: true, amazonAiImageVideoDisclosure: true, restrictedTermsCheck: true,
      restrictedTermsVersion: 'team-sg-amazon-en-v1', restrictedTerms: ['guaranteed results', '100% best'],
      status: 'needs_review', evidenceIds: creativeEvidence,
    },
    assets: available && product.productId === mainProduct ? [
      {type: 'image', label: '主商品平铺图 · 素材参考', url: '/demo-api/media/shirt.jpg', evidenceIds: ['src-media']},
      {type: 'video', label: '收纳包六秒视频 · 格式参考', url: '/demo-api/media/format-reference.mp4', evidenceIds: ['src-media']},
    ] : [],
  };
}
