import {createHash} from 'node:crypto';
import {digest, fields, publicError, record, requireInput, RequestError, sanitize, textField, validId} from './research-common.mjs';
import {loadResearchFixture} from './research-fixtures/fixtures.mjs';
import {request1688, supplierRows} from './supplier-adapter.mjs';
import {supplierGatewayFetch} from './supplier-transport.mjs';

const adapterVersion = 'supplier-adapter-1';
const supplierTimeoutMs = 15_000;
const maxPayloadBytes = 4 * 1024 * 1024;
const success = new Set(['ready', 'empty', 'partial']);
const nullableText = value => typeof value === 'string' && value.trim() ? value.trim() : null;
const identifier = value => Number.isSafeInteger(value) && value >= 0 ? String(value) : nullableText(value);
const decimal = value => typeof value === 'number' ? value
  : typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value.trim()) ? Number(value) : NaN;
const positivePrice = value => Number.isFinite(value) && value > 0 ? value : null;
const count = (value, minimum) => Number.isSafeInteger(value) && value >= minimum ? value : null;
const list = value => Array.isArray(value) ? value : [];

function url(value) {
  try {
    const link = new URL(value);
    return ['http:', 'https:'].includes(link.protocol) && !link.username && !link.password ? link.href : null;
  } catch {
    return null;
  }
}

function sourceFindRequest(store, context, input) {
  fields(input, ['tags', 'refresh']);
  requireInput(input.refresh === undefined || typeof input.refresh === 'boolean', 'refresh');
  const tags = input.tags === undefined ? [] : input.tags;
  requireInput(Array.isArray(tags) && tags.length <= 5, 'tags', '至多选择五个属性词');
  const selected = tags.map((tag, index) => {
    const field = `tags[${index}]`;
    fields(tag, ['text', 'claimId'], field);
    const text = textField(tag.text, field + '.text', 20);
    const claimId = validId(tag.claimId, field + '.claimId');
    const claim = store.getRecord('claim', claimId, context.id);
    requireInput(claim.status === 'supported_excerpt', field + '.claimId', '仅接受本研究有有效引文的观点');
    return {text, claimId};
  });

  return {
    query: [context.productType, ...new Set(selected.map(tag => tag.text))].join(' '),
    productType: context.productType,
    purchaseQuantity: context.purchaseQuantity,
    tags: selected,
    mode: context.modes.sourcing,
  };
}

async function defaultLookup(request, {accessKey, signal, market, platform}) {
  if (request.mode === 'live') {
    return request1688(request, {
      accessKey: accessKey ?? process.env.ALI_1688_AK, signal, fetcher: supplierGatewayFetch,
      contentMd5: bytes => createHash('md5').update(bytes).digest('base64'),
    });
  }
  const fixture = loadResearchFixture(request);
  if ((market && fixture.market !== market) || (platform && fixture.platform !== platform))
    throw new RequestError(404, 'REPLAY_NOT_FOUND', '当前市场或平台没有匹配的供应样本。');
  return {status: 'ready', response: fixture.suppliers, version: fixture.version, retrievedAt: fixture.generatedAt};
}

async function invokeSupplier(lookup, signal) {
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal?.addEventListener('abort', cancel, {once: true});
  if (signal?.aborted) cancel();
  const timer = setTimeout(cancel, supplierTimeoutMs);
  const timedOut = {
    status: 'timeout', response: null,
    error: publicError('SUPPLIER_TIMEOUT', '1688 请求已截止。', true),
  };
  try {
    if (controller.signal.aborted) return timedOut;
    const cutoff = new Promise(resolve => controller.signal.addEventListener('abort', () => resolve(timedOut), {once: true}));
    return await Promise.race([cutoff, Promise.resolve().then(() =>
      controller.signal.aborted ? timedOut : lookup(controller.signal))]);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', cancel);
  }
}

function responsePayload(request, response) {
  const raw = {request, response: response ?? null};
  if (Buffer.byteLength(JSON.stringify(raw)) > maxPayloadBytes) return null;
  const clean = {request, response: sanitize(raw.response)};
  return Buffer.byteLength(JSON.stringify(clean)) > maxPayloadBytes ? null : clean;
}

function candidate(entry, context, snapshot) {
  const {purchaseQuantity, productType} = context;
  const itemId = identifier(entry.itemId);
  const skuId = identifier(entry.skuId);
  const title = nullableText(entry.title);
  const skuTitle = nullableText(entry.skuTitle);
  const priceCny = positivePrice(decimal(entry.currentPrice));
  const unit = nullableText(entry.unit);
  const moq = count(decimal(entry.quantityBegin), 1);
  const terms = [productType, ...snapshot.payload.request.tags.map(({text}) => text)];
  const description = [title, skuTitle, ...list(entry.sellingPoints).filter(value => typeof value === 'string')].join(' ');
  const matchedTerms = [...new Set(terms)].filter(term => description.includes(term));
  const meetsMoq = moq === null ? null : purchaseQuantity >= moq;
  const missing = Object.entries({itemId, skuId, priceCny, unit, moq}).filter(([, value]) => value === null).map(([key]) => key);
  const group = priceCny !== null && unit ? unit : null;
  return {
    contextId: context.id, snapshotId: snapshot.id, itemId, skuId,
    display: {
      title, skuTitle, company: nullableText(entry.company),
      url: url(entry.detailUrl), imageUrl: url(entry.imageUrl),
    },
    quote: {priceCny, unit, purchaseQuantity, priceType: 'listing_reference'},
    conditions: {
      moq, stock: count(decimal(entry.storeAmount), 0), serviceInfos: list(entry.serviceInfos),
      sellingPoints: list(entry.sellingPoints), score: entry.score ?? null, yxIndex: entry.yxIndex ?? null,
      relevance: matchedTerms.length, matchedTerms, meetsMoq,
    },
    missing,
    priceGroup: group,
    rankingReasons: [
      matchedTerms.length ? '标题、款式或卖点匹配查询词。' : '返回文本中未找到完整查询词。',
      meetsMoq === null ? '起订量待核。' : meetsMoq ? '本次采购量达到起订量。' : '本次采购量低于起订量。',
      group ? `挂牌价只在「${group}」组内比较。` : '挂牌价或计价单位待核。',
    ],
    quoteSource: {snapshotId: snapshot.id, mode: snapshot.mode, retrievedAt: snapshot.retrievedAt, version: snapshot.version},
  };
}

const cmp = (left, right) => left === right ? 0 : left < right ? -1 : 1;
const moqRank = value => value === true ? 0 : value === false ? 2 : 1;

function orderCandidates(a, b) {
  return Number(a.priceGroup === null) - Number(b.priceGroup === null)
    || cmp(a.priceGroup ?? '', b.priceGroup ?? '')
    || b.conditions.relevance - a.conditions.relevance
    || moqRank(a.conditions.meetsMoq) - moqRank(b.conditions.meetsMoq)
    || (a.priceGroup === null ? 0 : a.quote.priceCny - b.quote.priceCny)
    || cmp(a.itemId ?? '', b.itemId ?? '')
    || cmp(a.skuId ?? '', b.skuId ?? '');
}

export async function researchSuppliers(store, context, input, {adapter, requestKey, signal, accessKey} = {}) {
  const request = sourceFindRequest(store, context, input);
  if (context.status === 'blocked') return {status: 'blocked', snapshot: null, candidates: [], selectionInvalidated: false};

  const result = await invokeSupplier(attemptSignal => adapter
    ? adapter(request, {signal: attemptSignal})
    : defaultLookup(request, {accessKey, signal: attemptSignal, market: context.selectionRef?.market, platform: context.selectionRef?.platform}),
  signal);
  const cleanPayload = responsePayload(request, result.response);
  const payload = cleanPayload ?? {request, response: null};
  const rows = cleanPayload && success.has(result.status) ? supplierRows(payload.response) : null;
  const validRows = rows?.filter(record) ?? [];
  const invalidShape = success.has(result.status) && (!rows || (rows.length > 0 && !validRows.length));
  const dropped = Boolean(rows && validRows.length !== rows.length);
  const status = !cleanPayload ? 'upstream_error'
    : invalidShape ? 'needs_review'
    : dropped ? 'partial'
    : result.status === 'ready' && !validRows.length ? 'empty' : result.status;
  const error = !cleanPayload ? publicError('UPSTREAM_PAYLOAD_TOO_LARGE', '1688 响应超过4MiB，原文未保存。')
    : invalidShape || dropped ? publicError('SUPPLIER_INVALID_RESPONSE', '1688 含有无法识别的找货结果。') : result.error ?? null;
  const mode = context.modes.sourcing;
  const hash = digest(payload);
  const version = [adapterVersion, result.version ?? (mode === 'simulation' ? 'simulation-injected' : mode), hash].join(':');
  requireInput(mode !== 'recorded' || Boolean(result.recordingVersion && result.retrievedAt), 'snapshot.recordingVersion', '真实重放须保留原回执版本及获取时间');

  return store.transaction(() => {
    const selectionId = store.getCurrent(context.id, 'selection');
    const currentSnapshot = store.getCurrent(context.id, 'suppliers');
    const selectionInvalidated = Boolean(selectionId && store.getRecord('selection', selectionId, context.id).snapshotId === currentSnapshot);
    const snapshot = store.saveSnapshot({
      contextId: context.id, stage: 'suppliers', mode, status,
      retrievedAt: result.retrievedAt ?? store.now(), version,
      ...(mode === 'recorded' ? {recordingVersion: result.recordingVersion} : {}),
      requestKey: requestKey ?? digest(request), payload, digest: hash,
      coverage: {
        requested: 8, returned: rows?.length ?? null, normalized: validRows.length,
        fragmentCount: null, analyzed: null, pagination: null, skippedReason: null,
      },
      error,
    });
    const candidates = validRows.map(entry => candidate(entry, context, snapshot)).sort(orderCandidates)
      .map(entry => store.putRecord('candidate', entry));
    store.setCurrent(context.id, 'suppliers', snapshot.id);
    return {status, snapshot, candidates, selectionInvalidated};
  });
}

function normalizeQuoteUnitConfirmation(value, supplier, snapshot) {
  if (value === undefined) return null;
  const field = 'quoteUnitConfirmation';
  fields(value, ['unit', 'evidenceUrl', 'note'], field);
  requireInput(supplier.quote.unit === null, field, '当次报价已提供计价单位，不能覆盖');
  requireInput(supplier.missing.every(key => key === 'unit') && supplier.conditions.meetsMoq === true,
    field, '只可补充单位；商品、款式、价格和起订条件须可核对');
  const unit = textField(value.unit, field + '.unit', 60);
  const note = textField(value.note, field + '.note', 500);
  requireInput(/\p{Script=Han}/u.test(note), field + '.note', '请用中文说明核验结果');
  const evidenceUrl = url(textField(value.evidenceUrl, field + '.evidenceUrl', 2048));
  const detailUrl = url(supplier.display?.url);
  requireInput(Boolean(evidenceUrl && detailUrl), field + '.evidenceUrl', '须提供当前候选商品详情页');
  const {origin, pathname} = new URL(evidenceUrl);
  const detail = new URL(detailUrl);
  requireInput(origin === detail.origin && pathname === detail.pathname, field + '.evidenceUrl', '须与当前候选详情页的站点和路径一致');
  return {unit, evidenceUrl:origin + pathname, note, source:'user_confirmed', candidateId:supplier.id, snapshotId:snapshot.id};
}

function normalizeConversion(value, quoteUnit, quantity) {
  if (value === undefined || value === null) return null;
  fields(value, ['purchaseUnit', 'salesUnit', 'purchaseUnitsPerSalesUnit', 'source'], 'unitConversion');
  const purchaseUnit = textField(value.purchaseUnit, 'unitConversion.purchaseUnit', 60);
  const salesUnit = textField(value.salesUnit, 'unitConversion.salesUnit', 60);
  const ratio = value.purchaseUnitsPerSalesUnit;
  requireInput(purchaseUnit === quoteUnit, 'unitConversion.purchaseUnit', '必须匹配当次报价的采购单位');
  requireInput(Number.isInteger(ratio) && ratio > 0 && ratio <= 10000 && quantity % ratio === 0,
    'unitConversion.purchaseUnitsPerSalesUnit', '必须为可以整除采购量的正整数');
  requireInput(['user_confirmed', 'simulation'].includes(value.source), 'unitConversion.source');
  return {purchaseUnit, salesUnit, purchaseUnitsPerSalesUnit: ratio, source: value.source};
}

export function priceSnapshotDigest(snapshot, supplier) {
  return digest({
    snapshotDigest: snapshot.digest,
    candidateId: supplier.id,
    itemId: supplier.itemId,
    skuId: supplier.skuId,
    quote: supplier.quote,
    moq: supplier.conditions.moq,
  });
}

export function selectResearchSupplier(store, context, input) {
  fields(input, ['candidateId', 'snapshotId', 'unitConversion', 'quoteUnitConfirmation']);
  const candidateId = validId(input.candidateId, 'candidateId');
  const snapshotId = validId(input.snapshotId, 'snapshotId');
  if (context.status === 'blocked') return {status: 'blocked', selection: null, missingInputs: []};
  return store.transaction(() => {
    const supplier = store.getRecord('candidate', candidateId, context.id);
    const snapshot = store.getRecord('snapshot', snapshotId, context.id);
    if (supplier.snapshotId !== snapshotId || snapshot.stage !== 'suppliers')
      throw new RequestError(409, 'SOURCE_MISMATCH', '候选和供应快照不一致。');
    if (store.getCurrent(context.id, 'suppliers') !== snapshotId)
      throw new RequestError(409, 'STALE_SUPPLIER_SELECTION', '供应快照已刷新，请选择当前候选。');
    const quantity = context.purchaseQuantity;
    if (supplier.quote.purchaseQuantity !== quantity)
      throw new RequestError(409, 'SOURCE_MISMATCH', '候选采购量与研究不一致。');
    const quoteUnitConfirmation = normalizeQuoteUnitConfirmation(input.quoteUnitConfirmation, supplier, snapshot);
    const effectiveQuoteUnit = quoteUnitConfirmation?.unit ?? supplier.quote.unit;
    const unitConversion = normalizeConversion(input.unitConversion, effectiveQuoteUnit, quantity);
    const missingInputs = supplier.missing.filter(key => !quoteUnitConfirmation || key !== 'unit');
    if (supplier.conditions.meetsMoq === false) missingInputs.push('purchaseQuantityBelowMoq');
    if (!unitConversion) missingInputs.push('unitConversion');
    const status = missingInputs.length ? 'needs_inputs' : 'selected';
    const selection = store.putRecord('selection', {
      contextId: context.id, candidateId, snapshotId, purchaseQuantity: quantity, unitConversion, status, missingInputs,
      priceSnapshotDigest: priceSnapshotDigest(snapshot, supplier), unitConversionDigest: digest(unitConversion),
      ...(quoteUnitConfirmation ? {quoteUnitConfirmation, quoteUnitConfirmationDigest:digest(quoteUnitConfirmation)} : {}),
    });
    store.setCurrent(context.id, 'selection', selection.id);
    return {status, selection, missingInputs};
  });
}
