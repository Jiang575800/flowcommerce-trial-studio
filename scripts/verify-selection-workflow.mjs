import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {mkdir, mkdtemp, open, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {dirname, join, resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';

const root = '/api/v1/research/contexts';
const project = fileURLToPath(new URL('../', import.meta.url));
const productType = '男士平角内裤';
const purchaseQuantity = 120;
const purchaseUnitsPerSalesUnit = 3;
const planOptions = {budgetCny: 20000, shipping: 'air', day: 7};
const factorKeys = ['demand', 'profitability', 'entryOpportunity', 'differentiation', 'replicability', 'supplyChain', 'growth', 'operationalRisk'];

function chooseMarketDirection(entry) {
  assert.equal(entry?.status, 'leads_available', '美国历史样本应有可继续核查的切入方向');
  assert.deepEqual([entry.source.mode, entry.source.market, entry.source.platform, entry.source.month],
    ['historical', 'US', 'amazon', '2023-09'], '确认历史市场来源');
  assert.equal(entry.analyzedCount, entry.scope.retainedCount, '切入点应覆盖法规保留的完整集合');
  assert.equal(entry.scope.rawCount, entry.scope.excludedCount + entry.scope.needsReviewCount + entry.scope.retainedCount);

  const directions = entry.directions.filter(direction => direction.status === 'research_candidate' && direction.representatives.length);
  const direction = directions.find(item => item.priceBand.id === 'usd-20-30' &&
    ['cotton', 'stretch'].every(key => item.direction.titleFeatures.some(feature => feature.key === key))) ?? directions[0];
  assert.ok(direction, '历史样本中缺少可以进入选品的代表商品');
  const [representative] = direction.representatives;
  assert.equal(representative.selectionRef.sourceAsin, representative.asin);
  assert.equal(representative.selectionRef.sourceMode, 'historical');
  return {direction, representative};
}

function confirmClaim(community, workflowCommunity, mode, tagText) {
  assert.equal(workflowCommunity.mode, mode);
  assert.equal(workflowCommunity.status, community.status);
  assert.ok(workflowCommunity.resultId, '研究回读应保留社区分析引用');
  const claims = workflowCommunity.claims.filter(claim => claim.status === 'supported_excerpt');
  const evidence = new Map(community.evidence.map(item => [item.id, item]));
  for (const claim of claims) {
    assert.ok(claim.evidenceRefs.length, '有据观点须保留引文引用');
    for (const ref of claim.evidenceRefs) {
      const fragment = evidence.get(ref.evidenceId)?.fragments.find(item => item.fragmentId === ref.fragmentId);
      assert.ok(ref.quote && fragment?.text.includes(ref.quote), '有据观点须能定位原始片段');
    }
  }
  if (mode === 'recorded') {
    assert.equal(community.status, 'partial');
    assert.equal(community.coverage.calls, 0, '存档重放不能实时调用知乎');
    assert.ok(community.coverage.recordingVersion, '须保留真实社区存档版本');
    assert.ok(community.stages.some(stage => stage.stage === 'question_answers' && stage.status === 'rate_limited'));
    assert.ok(community.stages.every(stage => stage.mode === 'recorded' && stage.retrievedAt && stage.version));
    assert.equal(claims.length, 11);
  }
  const claim = claims.find(item => item.text.includes(tagText));
  assert.ok(claim, '验收选定的属性词需要有可回查的社区观点');
  return {chosenTag: {text: tagText, claimId: claim.id}, supportedClaims: claims};
}

function verifyEstimate(handoff, candidate, selection, selectionRef) {
  const {sourceRef, sourceMap, calculationInput, result} = handoff;
  assert.equal(handoff.status, 'ready', '有完整试算且经营门槛通过才能完成主链');
  assert.equal(handoff.selectionId, selection.id);
  assert.equal(sourceRef.snapshotId, candidate.snapshotId);
  assert.equal(sourceRef.candidateId, candidate.id);
  assert.deepEqual(sourceRef.selectionRef, selectionRef);
  assert.deepEqual(result.selectionRef, selectionRef);
  assert.equal(result.legal.status, 'not_flagged');
  assert.equal(result.audit.simulationOnly, true);
  assert.equal(result.plans.length, 1);
  const [plan] = result.plans;
  const {economics, scoring, trial} = plan;
  assert.equal(plan.variant, 'base');
  assert.equal(plan.quotation.priceType, 'listing_reference');
  assert.equal(plan.quotation.sourceMode, 'simulation');
  assert.deepEqual([calculationInput.purchaseQuantity, calculationInput.purchaseUnit, calculationInput.salesQuantity], [120, '条', 40]);
  const price = candidate.quote.priceCny;
  assert.equal(calculationInput.totalPurchaseCny, price === 8 ? 960 : 1080);
  assert.equal(calculationInput.purchaseCnyPerSalesUnit, price === 8 ? 24 : 27);
  assert.equal(economics.purchaseCnyPerUnit, calculationInput.purchaseCnyPerSalesUnit);
  assert.equal(sourceMap.totalPurchaseCny.sourceId, candidate.snapshotId);
  assert.equal(sourceMap.totalPurchaseCny.skuId, candidate.skuId);
  assert.equal(sourceMap.totalPurchaseCny.mode, 'simulation');
  assert.equal(sourceMap.unitConversion.kind, 'simulation');
  assert.equal(sourceMap.salePriceUsd.kind, 'historical_mother_table');
  assert.equal(sourceMap.salePriceUsd.sourceId, selectionRef.sourceAsin);
  assert.ok(['air', 'dutyRate', 'conversionRate'].every(key => sourceMap[key].simulated));
  assert.equal(plan.shipping.simulated, true);
  assert.equal(trial.simulationOnly, true);
  assert.equal(trial.executed, true);
  assert.ok(['observe', 'continue'].includes(trial.action), '七天试算须保留当前推进判断');
  assert.ok(economics.cashTimeline.length > 0 && trial.cashTimeline.length > 0);
  assert.equal(economics.cashTimeline[0].paidCny, economics.startupCashCny);
  assert.equal(economics.peakCashCny, Math.max(...economics.cashTimeline.map(day => day.intradayPeakCny)));

  assert.equal(scoring.status, 'scored');
  assert.equal(scoring.simulationOnly, true);
  assert.deepEqual(scoring.factors.map(factor => factor.key).sort(), [...factorKeys].sort());
  assert.equal(scoring.factors.reduce((total, factor) => total + factor.weight, 0), 100);
  assert.ok(scoring.factors.every(factor => factor.simulated && factor.missingEvidence.length && factor.inputs.length &&
    factor.inputs.every(input => input.source?.kind) && Number.isFinite(factor.score)));
  const weightedTotal = scoring.factors.reduce((total, factor) => total + factor.score * factor.weight / 100, 0);
  assert.ok(Math.abs(scoring.totalScore - weightedTotal) < 1e-9, '八因素总分须等于逐项加权之和');
  assert.equal(result.comparison.recommendedPlanId, plan.planId);
  return {candidateId: candidate.id, skuId: candidate.skuId, selectionId: selection.id, handoffId: handoff.id,
    listingPriceCny: price, totalPurchaseCny: calculationInput.totalPurchaseCny, salesQuantity: calculationInput.salesQuantity,
    purchaseCnyPerSalesUnit: calculationInput.purchaseCnyPerSalesUnit, startupCashCny: economics.startupCashCny,
    peakCashCny: economics.peakCashCny, contributionBeforeAdsCny: economics.contributionBeforeAdsCny,
    factors: scoring.factors.map(({key, score, weight, inputs}) => ({key, score, weight, sources: inputs.map(input => input.source.kind)})),
    totalScore: scoring.totalScore, trialDecision: trial.action, trialExecuted: trial.executed,
    trialOrders: trial.totalOrders, recommendedPlanId: result.comparison.recommendedPlanId};
}

export async function runSelectionWorkflow({request, communityMode = 'recorded', tagText = '卷边'} = {}) {
  assert.ok(['recorded', 'simulation'].includes(communityMode), '验收社区模式仅支持存档或仿真');
  const call = async (path, body, status = 200, key) => {
    const response = await request(path, body, key);
    assert.equal(response.httpStatus, status, `${path} 返回 ${response.code ?? response.status ?? response.httpStatus}`);
    return response;
  };

  const market = await call('/api/v1/research/us-market', {query: productType, pageSize: 1});
  const {direction, representative} = chooseMarketDirection(market.entryScreening);
  const {selectionRef} = representative;
  const modes = {community: communityMode, sourcing: 'simulation'};
  const created = await call(root, {query: productType, productType, selectionRef, purchaseQuantity, modes, entryDirectionId: direction.id},
    201, `verify_selection_${randomUUID()}`);
  assert.equal(created.status, 'ready');
  assert.equal(created.context.marketSnapshot.legal.status, 'not_flagged');
  assert.deepEqual(created.context.selectionRef, selectionRef);
  const path = `${root}/${created.contextId}`;
  const readWorkflow = async expectedHandoff => {
    const summary = await call(path);
    assert.ok(summary.workflow, '研究读取须返回选品流程');
    assert.equal(summary.contextId, created.contextId);
    assert.deepEqual(summary.modes, modes);
    assert.equal(summary.workflow.market.selectedDirection.id, direction.id);
    assert.equal(summary.workflow.market.entryScreening.analyzedCount, market.entryScreening.analyzedCount);
    if (expectedHandoff) {
      assert.equal(summary.latestPlan?.id, expectedHandoff.id);
      assert.equal(summary.latestPlan.contextId, created.contextId);
      assert.deepEqual(summary.latestPlan.communityClaims, expectedHandoff.communityClaims, '回读方案须保留交接的社区引文');
    }
    return summary.workflow;
  };

  const community = await call(`${path}/community`, {action: 'collect'});
  const {community: savedCommunity} = await readWorkflow();
  // 固定案例显式采用该属性词，供应查询不会自动加入其他观点。
  const {chosenTag, supportedClaims} = confirmClaim(community, savedCommunity, communityMode, tagText);
  const evidenceForPlan = ({id, type, text, status, evidenceRefs}) => ({id, type, text, status, evidenceRefs});
  const expectedClaims = new Map(supportedClaims.map(claim => [claim.id, evidenceForPlan(claim)]));
  const verifyHandoff = handoff => {
    assert.equal(handoff.contextId, created.contextId, '方案须属于当前研究');
    const actualClaims = new Map(handoff.communityClaims.filter(claim => claim.status === 'supported_excerpt')
      .map(claim => [claim.id, evidenceForPlan(claim)]));
    assert.deepEqual(actualClaims, expectedClaims, '交接方案须保留当前研究已核验的社区引文');
  };
  const lookup = await call(`${path}/suppliers`, {tags: [chosenTag]});
  assert.equal(lookup.status, 'ready');
  const {suppliers} = await readWorkflow();
  assert.equal(suppliers.status, 'ready');
  assert.equal(suppliers.mode, 'simulation');
  assert.equal(suppliers.snapshotId, lookup.snapshot.id);
  assert.deepEqual(suppliers.selectedTags, [chosenTag]);
  assert.equal(lookup.snapshot.payload.request.query, `${productType} ${tagText}`);

  const estimates = [];
  let selectionId;
  for (const price of [8, 9]) {
    const candidate = suppliers.candidates.find(item => item.quote.priceCny === price && item.quote.unit === '条' &&
      item.conditions.meetsMoq && !item.missing.length);
    assert.ok(candidate, `缺少 ¥${price}/条的可试算仿真候选`);
    assert.equal(candidate.snapshotId, suppliers.snapshotId);
    const selected = await call(`${path}/supplier-selection`, {candidateId: candidate.id, snapshotId: suppliers.snapshotId,
      unitConversion: {purchaseUnit: '条', salesUnit: '三条装', purchaseUnitsPerSalesUnit, source: 'simulation'}});
    assert.equal(selected.status, 'selected');
    assert.equal(selected.selection.contextId, created.contextId, '所选货源须属于当前研究');
    selectionId = selected.selection.id;
    const {handoff} = await call(`${path}/plan`, {selectionId, options: planOptions});
    verifyHandoff(handoff);
    const estimate = verifyEstimate(handoff, candidate, selected.selection, selectionRef);
    estimates.push(estimate);
    const saved = await readWorkflow(handoff);
    assert.equal(saved.selection.id, selectionId);
    assert.equal(saved.evaluation.current, true);
    assert.equal(saved.evaluation.status, 'ready');
    assert.equal(saved.evaluation.handoffId, handoff.id);
    assert.equal(saved.evaluation.calculationInput.totalPurchaseCny, estimate.totalPurchaseCny);
    assert.equal(saved.evaluation.sourceMap.totalPurchaseCny.sourceId, suppliers.snapshotId);
    assert.equal(saved.evaluation.result.plans[0].scoring.totalScore, estimate.totalScore);
    assert.equal(saved.evaluation.trialDecision.action, estimate.trialDecision);
    assert.equal(saved.evaluation.recommendedPlanId, estimate.recommendedPlanId);
  }
  const stale = await call(`${path}/plan`, {selectionId: estimates[0].selectionId, options: {...planOptions, day: 6}}, 409);
  assert.equal(stale.code, 'STALE_SUPPLIER_SELECTION');

  const budgetProbe = await call(`${path}/plan`, {selectionId, options: {...planOptions, budgetCny: 0}});
  verifyHandoff(budgetProbe.handoff);
  const budgetPlan = budgetProbe.handoff.result.plans[0];
  const blockedBudget = {status: budgetProbe.status, trialDecision: budgetPlan.trial.action, trialExecuted: budgetPlan.trial.executed,
    recommendedPlanId: budgetProbe.handoff.result.comparison.recommendedPlanId};
  assert.deepEqual(blockedBudget, {status: 'blocked', trialDecision: 'blocked', trialExecuted: false, recommendedPlanId: null});
  const blocked = await readWorkflow(budgetProbe.handoff);
  assert.equal(blocked.evaluation.status, 'blocked');
  assert.equal(blocked.evaluation.trialDecision.action, 'blocked');
  assert.equal(blocked.evaluation.recommendedPlanId, null);

  const soldOutProbe = await call(`${path}/plan`, {selectionId, options: {...planOptions, day: 30}});
  verifyHandoff(soldOutProbe.handoff);
  const finalPlan = soldOutProbe.handoff.result.plans[0];
  const soldOut = {trialDecision: finalPlan.trial.action, trialExecuted: finalPlan.trial.executed,
    remainingInventory: finalPlan.trial.remainingInventory, recommendedPlanId: soldOutProbe.handoff.result.comparison.recommendedPlanId};
  assert.deepEqual(soldOut, {trialDecision: 'stop', trialExecuted: true, remainingInventory: 0, recommendedPlanId: null});
  const final = await readWorkflow(soldOutProbe.handoff);
  assert.equal(final.evaluation.handoffId, soldOutProbe.handoff.id);
  assert.equal(final.evaluation.trialDecision.action, 'stop');
  assert.equal(final.evaluation.recommendedPlanId, null);

  return {version: 'selection-workflow-verification-v1', chainCompleted: true, contextId: created.contextId,
    market: {asin: representative.asin, selectionRef, source: market.entryScreening.source, scope: market.entryScreening.scope,
      direction: {id: direction.id, label: direction.direction.label, priceBand: direction.priceBand, metrics: direction.metrics}},
    community: {mode: communityMode, status: community.status, calls: community.coverage.calls, supportedClaimCount: supportedClaims.length,
      recordingVersion: community.coverage.recordingVersion ?? null,
      stages: community.stages.map(({stage, status, mode, retrievedAt, version}) => ({stage, status, mode, retrievedAt, version}))},
    suppliers: {mode: suppliers.mode, status: suppliers.status, snapshotId: suppliers.snapshotId, candidateCount: suppliers.candidates.length,
      selectedTag: chosenTag, priceType: 'listing_reference'},
    operatingInputsSimulated: true, estimates, staleSelection: stale.code, blockedBudget, soldOut};
}

async function withLoopbackService(baseUrl, run) {
  let directory;
  let child;
  try {
    if (!baseUrl) {
      directory = await mkdtemp(join(tmpdir(), 'selection-workflow-'));
      child = spawn(process.execPath, ['local.mjs'], {cwd: project,
        env: {...process.env, PORT: '0', RESEARCH_DB_PATH: join(directory, 'research.sqlite')}, stdio: ['ignore', 'pipe', 'ignore']});
      const signal = AbortSignal.timeout(10_000);
      baseUrl = await Promise.race([
        once(child.stdout, 'data', {signal}).then(([data]) => data.toString().trim()),
        once(child, 'exit', {signal}).then(() => { throw new Error('本机验收服务启动失败'); }),
      ]);
    }
    const url = new URL(baseUrl);
    assert.ok(['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) && ['http:', 'https:'].includes(url.protocol) &&
      !url.username && !url.password, '只可连接回环验收服务');
    const request = async (path, body, key) => {
      const response = await fetch(url.origin + path, {method: body === undefined ? 'GET' : 'POST',
        headers: {'content-type': 'application/json', ...(key ? {'Idempotency-Key': key} : {})},
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error', signal: AbortSignal.timeout(125_000)});
      return {httpStatus: response.status, ...await response.json()};
    };
    return await run({request});
  } finally {
    if (child?.pid && child.exitCode === null && child.signalCode === null) {
      const exited = once(child, 'exit');
      child.kill();
      await exited;
    }
    if (directory) await rm(directory, {recursive: true, force: true});
  }
}

async function main() {
  const {values} = parseArgs({options: {'base-url': {type: 'string'}, output: {type: 'string'}, help: {type: 'boolean'}}});
  if (values.help) {
    console.log('用法：node scripts/verify-selection-workflow.mjs [--base-url 本机服务] [--output 新建JSON路径]\n离线验收美国历史母表、知乎真实存档、仿真货源和试销。未指定本机服务时使用独立临时研究库。');
    return;
  }
  let outputFile;
  try {
    if (values.output) {
      const output = resolve(values.output);
      await mkdir(dirname(output), {recursive: true});
      outputFile = await open(output, 'wx');
    }
    let report;
    try {
      report = await withLoopbackService(values['base-url'], runSelectionWorkflow);
    } catch (error) {
      report = {chainCompleted: false, error: error.message};
      process.exitCode = 2;
    }
    const body = JSON.stringify({...report, executedAt: new Date().toISOString()}, null, 2) + '\n';
    if (outputFile) await outputFile.writeFile(body);
    else process.stdout.write(body);
  } finally {
    await outputFile?.close();
  }
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) await main();
