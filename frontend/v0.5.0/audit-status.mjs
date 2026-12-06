// Presentation-only interpretation of returned states; no compliance or cost algorithm.
export function validateSourcingTags(claims, tags) {
  if (!Array.isArray(tags) || tags.length > 5) throw new Error('最多選擇 5 個找貨屬性 / Select up to 5 sourcing attributes.');
  return tags.map(tag => {
    const claim = claims.find(x => x.id === tag.claimId), text = String(tag.text || '').trim();
    if (claim?.status !== 'supported_excerpt') throw new Error('觀點缺少有效引文 / The claim needs a supported excerpt.');
    if (!text || text.length > 20) throw new Error('請填寫 1–20 字的找貨屬性 / Enter a sourcing attribute of 1–20 characters.');
    return {text, claimId: claim.id};
  });
}
export function legalEvidenceSummary({job,pack,screen}={}) {
  const value=pack?.pack||pack||{};
  const evidence=value.evidence||job?.evidence||[],rules=value.rules||[],rulesKnown=Array.isArray(value.rules);
  const officialDocuments=evidence.filter(x=>x.official===true&&x.status==='readable'&&!x.summaryOnly&&!!x.text?.trim());
  const effective=rules.filter(x=>x.status==='active');
  const online=!!(job||value.version?.startsWith('online-')||screen?.metadata?.mode==='online');
  const effectiveCount=rulesKnown?effective.length:screen?.metadata?.coverage?.ruleCount??null;
  const review=job?.status==='needs_review'||value.status==='needs_review'||online&&effectiveCount===0||screen?.results?.some(x=>x.status==='needs_review');
  const excluded=screen?.results?.some(x=>x.status==='excluded');
  return {online,officialDocuments:officialDocuments.length,extraction:job?.completedAt?'completed-with-result':job?'pending':'not-requested',
    extractedRules:rulesKnown?rules.length:null,effectiveRules:online?effectiveCount:null,version:value.version||job?.ruleVersion||screen?.metadata?.version||null,
    status:excluded?'excluded':review?'needs_review':screen?.results?.length>0&&screen.results.every(x=>x.status==='not_flagged')?'not_flagged':'unknown',
    canProceed:!review&&!excluded&&!!screen?.results?.length&&screen.results.every(x=>x.status==='not_flagged'),
    missing:screen?.results?.flatMap(x=>x.missingAttributes||[])||value.missingEvidence||job?.missingEvidence||[],
    evidence:officialDocuments.map(x=>({id:x.id,url:x.url,retrievedAt:x.retrievedAt,status:x.status})),
    limitation:'HTTP 成功、取得正文或完成抽取，不等於有效規則或正式合規認證。'};
}
export function supplierEvidenceSummary(value) {
  const candidates=value?.candidates||value?.workflow?.suppliers?.candidates||[];
  return {status:value?.status||value?.workflow?.suppliers?.status||'unknown',candidateCount:candidates.length,
    unknownUnits:candidates.filter(x=>!x.quote?.unit).length,completeCandidates:candidates.filter(x=>x.quote?.unit&&x.quote?.priceCny>0&&x.conditions?.moq>0&&!x.missing?.length).length,
    canConclude:false,limitation:'取得候選不等於確認單位；完整試算仍須後端選擇及換算驗證。'};
}
export function planEvidenceSummary(handoff) {
  const p=handoff?.result?.plans?.[0],trial=p?.trial;
  return {status:handoff?.status||'not_requested',hasCalculation:!!handoff?.calculationInput,trialDecision:trial?.action||null,
    recommendedPlanId:handoff?.result?.summary?.recommendedPlanId||null,missing:handoff?.missingInputs||handoff?.result?.missingInputs||[],
    simulationOnly:trial?.simulationOnly!==false,calculation:handoff?.calculationInput||null,
    limitation:'evaluated 只表示已計算；試銷決策、推薦資格、缺項及模擬假設分別判斷。'};
}
export function redact(value) {
  if(Array.isArray(value))return value.map(redact);
  if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,/authorization|cookie|password|secret|api.?key|access.?token|refresh.?token|email|phone|联系|地址/i.test(k)?'[REDACTED]':redact(v)]));
  if(typeof value==='string')return value.replace(/([?&](?:token|key|secret|access_token)=)[^&#\s]+/gi,'$1[REDACTED]').replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi,'[REDACTED_EMAIL]').replace(/\b1[3-9]\d{9}\b/g,'[REDACTED_PHONE]');
  return value;
}
