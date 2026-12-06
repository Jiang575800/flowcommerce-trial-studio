import {digest} from './research-common.mjs';

const communitySteps = new Set(['zhihu_search', 'question_recommend', 'question_answers', 'claim_extract']);
const supplementSteps = new Set(['global_search', 'knowledge_search']);
const supplierStatusesWithCandidates = new Set(['ready', 'partial']);

function readClaims(store, contextId, summaries, collectionStages, result) {
  const evidence = new Map(store.listRecords('evidence', contextId).map(item => [item.id, item]));
  const stageById = new Map(summaries.map(stage => [stage.id, stage.stage]));
  const collectionStageIds = new Set(collectionStages.map(stage => stage.id));
  const currentClaimIds = new Set(result?.claims.map(claim => claim.id));
  const claims = [], historicalClaims = [], supplementalClaims = [];
  for (const { id, type, text, status, stance, scope, evidenceRefs = [] } of store.listRecords('claim', contextId)) {
    const snapshotIds = new Set();
    const validRefs = evidenceRefs.filter(({ evidenceId, fragmentId, quote }) => {
      const item = evidence.get(evidenceId);
      const fragment = item?.fragments?.find(value => value.fragmentId === fragmentId);
      if (typeof quote !== 'string' || !quote || !fragment?.text.includes(quote)) return false;
      const sources = fragment.sources?.map(source => source.snapshotId) ?? item.snapshotIds ?? [];
      for (const snapshotId of sources) {
        if (stageById.has(snapshotId)) snapshotIds.add(snapshotId);
      }
      return true;
    });
    const claim = {
      id, type, text, stance, scope, evidenceRefs: validRefs, snapshotIds: [...snapshotIds],
      status: status === 'supported_excerpt' && (!validRefs.length || validRefs.length !== evidenceRefs.length)
        ? 'needs_review' : status,
    };
    const isCurrent = result ? currentClaimIds.has(id) : claim.snapshotIds.some(snapshotId => collectionStageIds.has(snapshotId));
    if (isCurrent) claims.push(claim);
    else if (claim.snapshotIds.some(snapshotId => supplementSteps.has(stageById.get(snapshotId)))) supplementalClaims.push(claim);
    else historicalClaims.push(claim);
  }
  return { claims, historicalClaims, supplementalClaims };
}

function readCommunity(store, context, summaries) {
  const resultId = store.getCurrent(context.id, 'community');
  const result = resultId ? store.getRecord('community_result', resultId, context.id) : null;
  const latestSearch = summaries.findLast(stage => stage.stage === 'zhihu_search');
  const hasNewerSearch = latestSearch && !result?.stages.some(stage => stage.id === latestSearch.id);
  const recorded = hasNewerSearch ? null : result;
  const recordedStageIds = new Set(recorded?.stages.map(stage => stage.id));
  const stages = recorded
    ? summaries.filter(stage => recordedStageIds.has(stage.id))
    : summaries.filter(stage => communitySteps.has(stage.stage) &&
      (!latestSearch || stage.requestKey === latestSearch.requestKey));
  // 超时会保留已取到的阶段；结束前没有保存汇总时，仍能从这些阶段恢复进度。
  const observedStatus = stages.some(stage => ['ready', 'partial'].includes(stage.status)) ? 'partial'
    : stages.findLast(stage => stage.status !== 'not_requested')?.status;
  const evidence = (recorded?.evidence ?? []).flatMap(item => {
    const fragment = item.fragments?.find(entry => ['search_excerpt','answer_summary'].includes(entry.textExtent));
    const url = item.sourceMetadata?.url;
    const title = item.fragments?.find(entry => entry.textExtent === 'title_only')?.text;
    return fragment && url ? [{title, url, excerpt: fragment.text.slice(0,360), extent: fragment.textExtent}] : [];
  }).slice(0,8);
  return {
    status: recorded?.status ?? observedStatus ?? 'not_requested',
    mode: context.modes.community,
    resultId: recorded?.id ?? null,
    ...readClaims(store, context.id, summaries, stages, recorded),
    coverage: recorded?.coverage ?? null,
    evidence,
    stages,
  };
}

function readSuppliers(store, context) {
  const snapshotId = store.getCurrent(context.id, 'suppliers');
  const snapshot = snapshotId ? store.getRecord('snapshot', snapshotId, context.id) : null;
  return {
    status: snapshot?.status ?? 'not_requested',
    mode: context.modes.sourcing,
    snapshotId,
    candidates: supplierStatusesWithCandidates.has(snapshot?.status)
      ? store.listRecords('candidate', context.id).filter(candidate => candidate.snapshotId === snapshotId) : [],
    selectedTags: snapshot?.payload.request?.tags ?? [],
    error: snapshot?.error ?? null,
  };
}

function readEvaluation(handoff) {
  const current = handoff?.current === true;
  const result = current ? handoff.result : null;
  const trial = result?.plans[0]?.trial;
  return {
    status: current ? handoff.status : handoff ? 'stale' : 'not_requested',
    current,
    handoffId: handoff?.id ?? null,
    calculationInput: current ? handoff.calculationInput ?? null : null,
    ...(current && handoff.referenceCost ? {referenceCost: handoff.referenceCost} : {}),
    sourceMap: current ? handoff.sourceMap ?? null : null,
    result: result ?? null,
    trialDecision: trial ? { action: trial.action, reason: trial.reason, simulationOnly: trial.simulationOnly } : null,
    recommendedPlanId: result?.summary?.recommendedPlanId ?? null,
  };
}

function hasConfirmedQuoteUnit(candidate, selection, snapshotId) {
  const confirmation = selection?.quoteUnitConfirmation;
  return selection?.status === 'selected' && selection.candidateId === candidate.id &&
    selection.snapshotId === snapshotId && confirmation?.source === 'user_confirmed' &&
    confirmation.candidateId === candidate.id && confirmation.snapshotId === snapshotId &&
    candidate.quote.unit === null && candidate.missing.length === 1 && candidate.missing[0] === 'unit' &&
    typeof confirmation.unit === 'string' && confirmation.unit.trim().length > 0 &&
    selection.unitConversion?.purchaseUnit === confirmation.unit &&
    selection.quoteUnitConfirmationDigest === digest(confirmation);
}

function readProgress(contextId, blocked, community, suppliers, selection, evaluation) {
  const base = '/api/v1/research/contexts/' + contextId;
  const action = (code, method, suffix, requiredInputs, reason) => ({
    code, method, path: base + suffix, requiredInputs, reason,
  });
  if (blocked) {
    const review = action('review_legal', 'GET', '', [], '查看法规初筛结果和待核条件。');
    return { status: 'blocked', nextAction: review, availableActions: [review] };
  }

  const collect = action('collect_community', 'POST', '/community', ['action'], '收集可回查的知乎公开观点。');
  const hasConfirmedSelection = suppliers.candidates.some(candidate => candidate.conditions.meetsMoq === true &&
    hasConfirmedQuoteUnit(candidate, selection, suppliers.snapshotId));
  const hasUsableCandidate = hasConfirmedSelection || suppliers.candidates.some(candidate =>
    candidate.missing.length === 0 && candidate.conditions.meetsMoq === true);
  const search = action('search_suppliers', 'POST', '/suppliers', [],
    '按商品类型找现货，已有有据观点时可以选择属性词。');
  if (suppliers.snapshotId) {
    search.requestTemplate = {
      body: { refresh: true, tags: suppliers.selectedTags },
      requiredHeaders: ['Idempotency-Key'],
    };
    search.reason = suppliers.candidates.length && !hasUsableCandidate
      ? '当前候选的款式、挂牌价、计价单位或起订条件待核。使用新的幂等键刷新找货。'
      : '使用新的幂等键刷新当前找货查询。';
  }
  const needsDifferentSupplier = selection?.status === 'needs_inputs' &&
    selection.missingInputs.some(field => field !== 'unitConversion');
  const select = action('select_supplier', 'POST', '/supplier-selection', ['candidateId', 'snapshotId', 'unitConversion'],
    needsDifferentSupplier ? '改选采购资料齐备且满足起订条件的候选。'
      : '选择当前候选的款式并确认采购单位与销售单位。');
  const missingAssumptions = evaluation.result?.missingInputs?.map(field => 'options.' + field) ?? [];
  const calculate = action('calculate_plan', 'POST', '/plan', ['selectionId', ...missingAssumptions],
    '使用当前货源与单位试算成本、评分、现金和模拟试销。');
  const review = action('review_evaluation', 'GET', '', [], '核对试算来源、经营门槛和模拟试销判断。');
  const availableActions = [collect, search];
  const progress = (status, nextAction) => ({ status, nextAction, availableActions });

  if (!suppliers.snapshotId) {
    return community.status === 'not_requested' ? progress('awaiting_community', collect)
      : progress('awaiting_suppliers', search);
  }
  if (!suppliers.candidates.length) return progress('supplier_unavailable', search);
  if (!hasUsableCandidate) return progress('needs_inputs', search);

  availableActions.push(select);
  if (!selection || selection.status === 'stale') return progress('awaiting_selection', select);
  const hasConfirmation = selection.quoteUnitConfirmation !== undefined || selection.quoteUnitConfirmationDigest !== undefined;
  if (selection.status === 'needs_inputs' || (hasConfirmation && !hasConfirmedSelection)) {
    return progress('needs_inputs', select);
  }

  availableActions.push(calculate);
  if (!evaluation.current) return progress('awaiting_plan', calculate);
  if (evaluation.status === 'needs_inputs') return progress('needs_inputs', calculate);

  availableActions.push(review);
  return progress('evaluated', review);
}

export function readResearchWorkflow(store, context, summary) {
  const marketSnapshot = context.marketSnapshot;
  const entryScreening = marketSnapshot.entryScreening ?? null;
  const market = {
    status: entryScreening?.status ?? marketSnapshot.status ?? context.status,
    source: entryScreening?.source ?? marketSnapshot.product?.source ?? marketSnapshot.source ?? marketSnapshot.snapshot ?? null,
    entryScreening,
    selectedDirection: context.selectedDirection ?? null,
    product: marketSnapshot.product ?? null,
    legal: marketSnapshot.legal ?? null,
  };
  const community = readCommunity(store, context, summary.stages);
  const suppliers = readSuppliers(store, context);
  const selection = summary.selection ?? null;
  const evaluation = readEvaluation(summary.latestPlan);
  const blocked = context.status === 'blocked' || ['excluded', 'needs_review'].includes(market.legal?.status);
  return {
    version: 'selection-workflow-v1',
    ...readProgress(context.id, blocked, community, suppliers, selection, evaluation),
    market, community, suppliers, selection, evaluation,
  };
}
