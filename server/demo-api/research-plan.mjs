import { digest, fields, MODES, RequestError, requireInput, validId } from './research-common.mjs';
import { evaluateSelectedStockPlan, validateSelectedStockOptions } from './product-plan.mjs';
import { priceSnapshotDigest } from './supplier-research.mjs';
import { legalMetadata } from './legal-screening.mjs';

const nonempty = value => typeof value === 'string' && value.trim().length > 0;
const validSnapshotStatuses = ['ready', 'partial'];

function readSelection(store, context, selectionId) {
  const selection = store.getRecord('selection', selectionId, context.id);
  if (store.getCurrent(context.id, 'selection') !== selectionId ||
      store.getCurrent(context.id, 'suppliers') !== selection.snapshotId) {
    throw new RequestError(409, 'STALE_SUPPLIER_SELECTION', '供应快照或当前选择已变更，请重新选择。');
  }
  const snapshot = store.getRecord('snapshot', selection.snapshotId, context.id);
  const candidate = store.getRecord('candidate', selection.candidateId, context.id);
  const confirmation = selection.quoteUnitConfirmation;
  const validConfirmation = confirmation === undefined ? selection.quoteUnitConfirmationDigest === undefined :
    confirmation?.source === 'user_confirmed' && confirmation.candidateId === candidate.id &&
    confirmation.snapshotId === snapshot.id && candidate.quote?.unit === null && nonempty(confirmation.unit) &&
    selection.quoteUnitConfirmationDigest === digest(confirmation);
  if (!validConfirmation || snapshot.stage !== 'suppliers' || snapshot.mode !== context.modes.sourcing || !MODES.includes(snapshot.mode) ||
      !validSnapshotStatuses.includes(snapshot.status) || snapshot.digest !== digest(snapshot.payload) ||
      candidate.snapshotId !== snapshot.id || selection.purchaseQuantity !== context.purchaseQuantity ||
      candidate.quote?.purchaseQuantity !== context.purchaseQuantity || selection.priceSnapshotDigest !== priceSnapshotDigest(snapshot, candidate) ||
      selection.unitConversionDigest !== digest(selection.unitConversion)) {
    throw new RequestError(409, 'SOURCE_MISMATCH', '候选、供应快照或冻结的采购参数不一致，请重新选择。');
  }
  return { selection, snapshot, candidate, effectiveQuoteUnit: confirmation?.unit ?? candidate.quote.unit };
}

function pricing(candidate, selection, effectiveQuoteUnit) {
  const { itemId, skuId, quote, conditions } = candidate;
  const { unitConversion, purchaseQuantity } = selection;
  const ratio = unitConversion?.purchaseUnitsPerSalesUnit;
  const salesQuantity = purchaseQuantity / ratio;
  const purchaseCnyPerSalesUnit = quote.priceCny * ratio;
  const totalPurchaseCny = quote.priceCny * purchaseQuantity;
  const missing = new Set(candidate.missing ?? []);
  if (!nonempty(itemId)) missing.add('itemId');
  if (!nonempty(skuId)) missing.add('skuId');
  if (!Number.isFinite(quote.priceCny) || quote.priceCny <= 0 || quote.priceType !== 'listing_reference' ||
      !Number.isFinite(totalPurchaseCny * 1000000)) missing.add('priceCny');
  if (nonempty(effectiveQuoteUnit)) missing.delete('unit');
  else missing.add('unit');
  if (!Number.isSafeInteger(conditions.moq) || conditions.moq <= 0) missing.add('moq');
  else if (conditions.moq > purchaseQuantity) missing.add('purchaseQuantityBelowMoq');
  if (!unitConversion || unitConversion.purchaseUnit !== effectiveQuoteUnit || !nonempty(unitConversion.salesUnit) ||
      !['user_confirmed', 'simulation'].includes(unitConversion.source) ||
      !Number.isSafeInteger(ratio) || ratio < 1 || ratio > 10000 ||
      !Number.isSafeInteger(salesQuantity) || salesQuantity < 1) missing.add('unitConversion');
  return { missingInputs: [...missing], salesQuantity, purchaseCnyPerSalesUnit, totalPurchaseCny };
}

function purchaseSources(context, snapshot, candidate, selection, effectiveQuoteUnit) {
  const confirmation = selection.quoteUnitConfirmation;
  const purchaseUnit = confirmation ? {
    kind: 'user_confirmed', sourceId: selection.id, unit: confirmation.unit, simulated: false,
    snapshotId: confirmation.snapshotId, candidateId: confirmation.candidateId,
    evidenceUrl: confirmation.evidenceUrl, note: confirmation.note,
  } : {
    kind: 'listing_reference', mode: snapshot.mode, sourceId: snapshot.id, candidateId: candidate.id,
    unit: candidate.quote.unit, simulated: snapshot.mode === 'simulation',
  };
  const source = {
    kind: 'listing_reference', mode: snapshot.mode, simulated: snapshot.mode === 'simulation',
    sourceId: snapshot.id, candidateId: candidate.id, itemId: candidate.itemId, skuId: candidate.skuId,
    version: snapshot.version, retrievedAt: snapshot.retrievedAt, recordingVersion: snapshot.recordingVersion ?? null,
    label: { live: '1688 实时挂牌参考价', recorded: '1688 存档挂牌参考价', simulation: '1688 仿真挂牌参考价' }[snapshot.mode],
    unit: effectiveQuoteUnit, upstreamUnit: candidate.quote.unit, unitSource: purchaseUnit,
    priceCny: candidate.quote.priceCny, purchaseQuantity: context.purchaseQuantity,
    conversion: selection.unitConversion,
  };
  const conversion = selection.unitConversion && {
    kind: selection.unitConversion.source, sourceId: selection.id, simulated: selection.unitConversion.source === 'simulation',
    unit: effectiveQuoteUnit, conversion: selection.unitConversion,
  };
  const moq = { ...source, purchaseMoq: candidate.conditions.moq, formula: '向上取整(供应单位MOQ÷每销售单位采购量)' };
  return { source, conversion, moq, purchaseUnit };
}

export function calculateResearchPlan(store, context, input) {
  fields(input, ['selectionId', 'options', 'costMode']);
  const selectionId = validId(input.selectionId, 'selectionId');
  const referenceOnly = input.costMode === 'live_reference';
  requireInput(input.costMode === undefined || referenceOnly, 'costMode', '只支持 live_reference');
  requireInput(!referenceOnly || input.options === undefined, 'options', '实时参考试算不接收经营试算参数');
  // blocked与needs_inputs同样不能绕过旧在线版本的撤回、到期和国别检查。
  if (context.selectionRef?.ruleVersion.startsWith('online-')) legalMetadata(context.selectionRef.market, context.selectionRef.ruleVersion);
  const options = input.options === undefined ? {} : input.options;
  const productContext = { ...context.marketSnapshot, selectionRef: context.selectionRef };
  const keywordResearch = context.kind === 'product_keyword';
  const validated = referenceOnly || keywordResearch ? null : validateSelectedStockOptions(productContext, options);
  return store.transaction(() => {
    const saveHandoff = ({ sourceRef, calculationInput, sourceMap, result, communityClaims, referenceCost }) => {
      const status = result.status;
      const handoff = store.putRecord('handoff', {
        contextId: context.id, selectionId, sourceRef, calculationInput, sourceMap, status,
        result, missingInputs: result.missingInputs, communityClaims, createdAt: store.now(),
        ...(referenceCost ? {referenceCost} : {}),
      });
      store.setCurrent(context.id, 'plan', handoff.id);
      return { status, handoff };
    };
    if (context.status === 'blocked' || (keywordResearch ? !referenceOnly : productContext.legal.status !== 'not_flagged')) {
      return saveHandoff({
        sourceRef: null, calculationInput: null, sourceMap: {}, communityClaims: [],
        result: { status: 'blocked', plans: [], missingInputs: [], reasons: [
          keywordResearch ? '关键词研究仅可查资料和参考货款，生成试销方案须重新完成市场与法规核对。'
            : '法规初筛禁止或待核，无法生成试销执行方案',
        ] },
      });
    }
    const { selection, snapshot, candidate, effectiveQuoteUnit } = readSelection(store, context, selectionId);
    if (referenceOnly && snapshot.mode !== 'live')
      throw new RequestError(409, 'SOURCE_MISMATCH', '实时参考试算必须使用当前实时供应快照。');
    const { missingInputs, salesQuantity, purchaseCnyPerSalesUnit, totalPurchaseCny } = pricing(candidate, selection, effectiveQuoteUnit);
    const { source, conversion, moq, purchaseUnit } = purchaseSources(context, snapshot, candidate, selection, effectiveQuoteUnit);
    const sourceRef = {
      selectionRef: context.selectionRef, selectionId, candidateId: candidate.id,
      snapshotId: snapshot.id, snapshotDigest: snapshot.digest,
      priceSnapshotDigest: selection.priceSnapshotDigest, unitConversionDigest: selection.unitConversionDigest,
      ...(selection.quoteUnitConfirmation ? { quoteUnitConfirmationDigest: selection.quoteUnitConfirmationDigest } : {}),
    };
    const quantitySource = { kind: 'user_input', sourceId: context.id, unit: effectiveQuoteUnit };
    if (referenceOnly) {
      const missing = new Set(missingInputs);
      const subtotalMinor = Math.round(totalPurchaseCny * 100);
      if (!Number.isSafeInteger(subtotalMinor)) missing.add('priceCny');
      if (candidate.conditions.meetsMoq === false) missing.add('purchaseQuantityBelowMoq');
      if (selection.unitConversion?.source !== 'user_confirmed') missing.add('unitConversion');
      const hasApplicableQuote = [...missing].every(field => field === 'unit' || field === 'unitConversion');
      const referenceCost = {
        currency: 'CNY',
        purchaseQuantity: context.purchaseQuantity,
        purchaseUnit: effectiveQuoteUnit,
        listingPriceCny: missing.has('priceCny') ? null : candidate.quote.priceCny,
        merchandiseSubtotalCny: hasApplicableQuote ? subtotalMinor / 100 : null,
        freightCny: null,
        taxCny: null,
        landedTotalCny: null,
      };
      const listing = {...source, conversion: null};
      return saveHandoff({
        sourceRef, referenceCost, calculationInput: null,
        sourceMap: {purchaseQuantity: quantitySource, purchaseUnit, purchaseUnitPriceCny: listing, totalPurchaseCny: listing},
        result: {status: 'needs_inputs', plans: [], missingInputs: [...missing, 'freightCny', 'taxCny']},
        communityClaims: [],
      });
    }
    const sourceMap = {
      purchaseQuantity: quantitySource,
      purchaseUnit,
      purchaseUnitPriceCny: source, purchaseCnyPerSalesUnit: source, totalPurchaseCny: source,
      salesQuantity: conversion, unitConversion: conversion, moq,
      salePriceUsd: Object.hasOwn(validated.assumptions, 'salePriceUsd')
        ? { kind: 'user_supplied_simulation', simulated: true, unit: 'USD/销售单位' }
        : { kind: 'historical_mother_table', simulated: false, sourceId: context.selectionRef.sourceAsin,
            version: context.selectionRef.sourceVersion, unit: 'USD', listingUnitVerified: false },
    };
    let calculationInput = null;
    let result = { status: 'needs_inputs', plans: [], missingInputs };
    if (!missingInputs.length && selection.status === 'selected') {
      const unit = selection.unitConversion.salesUnit;
      const salesMoq = Math.ceil(candidate.conditions.moq / selection.unitConversion.purchaseUnitsPerSalesUnit);
      calculationInput = {
        purchaseQuantity: context.purchaseQuantity, purchaseUnit: effectiveQuoteUnit, salesUnit: unit,
        salesQuantity, purchaseUnitPriceCny: candidate.quote.priceCny, purchaseCnyPerSalesUnit, totalPurchaseCny,
        purchaseMoq: candidate.conditions.moq, salesMoq, options,
      };
      const quoteVersion = selection.quoteUnitConfirmation
        ? `${selection.priceSnapshotDigest}:${selection.quoteUnitConfirmationDigest}` : selection.priceSnapshotDigest;
      const assumptions = {
        unitLabel: unit, quoteUnit: unit, quoteVersion, piecesPerUnit: selection.unitConversion.purchaseUnitsPerSalesUnit,
        moq: salesMoq, purchaseTiers: [{ minQuantity: salesMoq, priceCnyPerUnit: purchaseCnyPerSalesUnit }],
      };
      const sources = { unitLabel: conversion, quoteUnit: conversion, piecesPerUnit: conversion, quoteVersion: source, moq, purchaseTiers: source };
      result = evaluateSelectedStockPlan(productContext, validated, options, { salesQuantity, assumptions, sources, source });
      for (const entry of result.audit.assumptions) {
        if (!Object.hasOwn(sourceMap, entry.key)) sourceMap[entry.key] = typeof entry.source === 'string'
          ? { kind: entry.source, simulated: true, basis: ['unitWeightKg', 'packagingCnyPerUnit'].includes(entry.key) ? '每销售单位' : undefined }
          : entry.source;
      }
    } else if (!missingInputs.length) missingInputs.push('selection');
    const communityClaims = store.listRecords('claim', context.id).map(({id, type, text, status, evidenceRefs}) => ({id, type, text, status, evidenceRefs}));
    return saveHandoff({ sourceRef, calculationInput, sourceMap, result, communityClaims });
  });
}
