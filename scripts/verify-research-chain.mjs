import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {dirname,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {selectSimulationProfile} from '../server/demo-api/plan-scenarios.mjs';

const root='/api/v1/research/contexts';
const project=fileURLToPath(new URL('../',import.meta.url));
const modesList=['simulation','recorded','live'];
const caseNames=['us-underwear','jp-phone'];
const idPattern=/^[a-zA-Z0-9_-]{1,160}$/;
const stageReady=['ready','partial'];

function assertCalculation(plan,candidate,quantity,ratio,sourcing) {
  const {calculationInput,result,sourceMap,sourceRef}=plan.handoff;
  const expectedTotal=candidate.quote.priceCny*quantity;
  const actualTotal=calculationInput.totalPurchaseCny;
  assert.ok(Number.isFinite(actualTotal) && Number.isFinite(expectedTotal),'采购金额须为有限数值');
  assert.equal(Math.round(actualTotal*100),Math.round(expectedTotal*100),'采购总额按分核对');
  assert.equal(calculationInput.salesQuantity,quantity/ratio);
  assert.equal(result.plans.length,1);
  assert.equal(result.plans[0].variant,'base');
  if(sourcing==='live') {
    assert.equal(sourceRef.snapshotId,candidate.snapshotId);
    assert.equal(sourceRef.candidateId,candidate.id);
    assert.equal(sourceMap.totalPurchaseCny.mode,'live');
    assert.equal(result.plans[0].quotation.sourceMode,'live');
  }
}

function verifyCommunity(community) {
  return ['zhihu_search','question_recommend','question_answers','claim_extract'].every(stage=>(community.stages??[])
    .some(item=>item.stage===stage&&item.status==='ready')) &&
    (community.claims??[]).some(claim=>claim.status==='supported_excerpt');
}

function summarizeSuppliers(suppliers) {
  const candidates=(suppliers.candidates??[]).map(candidate=>({
    candidateId:candidate.id, itemId:candidate.itemId, skuId:candidate.skuId,
    title:candidate.display?.title??null, skuTitle:candidate.display?.skuTitle??null,
    priceCny:candidate.quote.priceCny, unit:candidate.quote.unit, priceType:candidate.quote.priceType,
    moq:candidate.conditions.moq, meetsMoq:candidate.conditions.meetsMoq, missing:candidate.missing,
  }));
  return {snapshotId:suppliers.snapshot?.id??null,candidates};
}

async function getSavedSuppliers(request,path,context,requestKey) {
  const snapshot=context.stages.findLast(stage=>stage.stage==='suppliers');
  assert.ok(snapshot && snapshot.mode==='live' && stageReady.includes(snapshot.status) && snapshot.requestKey===requestKey,
    '当前实时供应快照不属于该验收采集，或已刷新，请重新采集候选');
  // 当前快照确认是由本脚本的固定请求键保存，POST只回放此键对应的已保存响应。
  const suppliers=await request(path+'/suppliers',{},requestKey);
  assert.equal(suppliers.httpStatus,200,'读取保存的供应响应失败');
  assert.equal(suppliers.snapshot?.id,snapshot.id,'供应快照已变更');
  assert.equal(suppliers.snapshot?.mode,'live','供应快照须为实时来源');
  return suppliers;
}

export async function verifyResearchChain({modes,cases,repeat=1,request,contextId,confirmation,receipt={cases:[]},log=()=>{}}) {
  assert.equal(Boolean(contextId),Boolean(confirmation),'继续验收须指定研究和全部确认参数');
  if(contextId) assert.ok(modes.sourcing==='live' && cases.length===1 && repeat===1,'只可继续一个实时货源案例');
  for(const name of cases) for(let run=1;run<=repeat;run++) {
    const phone=name==='jp-phone', productType=phone?'手机壳':'男士平角内裤',query=phone?'iphone 14 case':productType;
    const record={name,run,modes,steps:{},snapshots:[],calculations:[],completed:false};
    receipt.cases.push(record);
    let id=contextId;
    let quantity=120;
    let savedContext;
    if(contextId) {
      savedContext=await request(root+'/'+contextId);
      assert.equal(savedContext.httpStatus,200,'无法读取指定研究');
      assert.equal(savedContext.contextId,contextId);
      assert.equal(savedContext.status,'ready','研究法规初筛未放行');
      assert.deepEqual(savedContext.modes,modes,'继续验收必须使用原研究模式');
      assert.equal(savedContext.context.productType,productType,'指定案例与原研究不同');
      quantity=savedContext.context.purchaseQuantity;
    } else {
      const market=await request('/api/v1/research/'+(phone?'simulated-market':'us-market'),{query,pageSize:20,...(phone?{market:'JP',platform:'amazon'}:{})});
      record.market={httpStatus:market.httpStatus,snapshot:market.snapshot,simulation:market.simulation,match:market.match,metrics:market.metrics,status:market.status};
      const product=market.products?.find(item=>selectSimulationProfile(item).id===(phone?'phone_case':'underwear'));
      assert.ok(product,'市场本页未返回该品类可引用商品');
      const created=await request(root,{query,productType,selectionRef:product.selectionRef,purchaseQuantity:quantity,modes},'verify_'+randomUUID());
      record.steps.create=created;
      record.contextId=created.contextId;
      if(created.httpStatus!==201 || created.status==='blocked') {record.status=created.status??'create_failed';continue;}
      id=created.contextId;
      record.steps.community=await request(root+'/'+id+'/community',{action:'collect'});
      record.communityVerified=verifyCommunity(record.steps.community);
    }
    record.contextId=id;
    const path=root+'/'+id;
    const requestKey=modes.sourcing==='live'?'verify_suppliers_'+id:undefined;
    const suppliers=contextId?await getSavedSuppliers(request,path,savedContext,requestKey):await request(path+'/suppliers',{},requestKey);
    record.steps.suppliers=suppliers;
    record.supplierDiscovery=summarizeSuppliers(suppliers);

    const expectedUnit=phone?'个':'条';
    const eligible=candidate=>!candidate.missing.length && candidate.conditions.meetsMoq && Boolean(candidate.quote.unit);
    let chosen=[];
    if(confirmation) {
      const candidate=suppliers.candidates.find(item=>item.id===confirmation.candidateId);
      assert.ok(candidate && candidate.snapshotId===suppliers.snapshot.id,'指定候选不在当前供应快照');
      const confirmedUnit=confirmation.quoteUnitConfirmation?.unit;
      const unitOnly=candidate.quote.unit===null && candidate.missing.length===1 && candidate.missing[0]==='unit';
      assert.ok(eligible(candidate) || (unitOnly && typeof confirmedUnit==='string' && confirmedUnit.trim() && candidate.conditions.meetsMoq),
        '候选的商品、款式、价格、单位或MOQ仍待核实');
      assert.equal(quantity%confirmation.ratio,0,'采购量须能被每销售单位采购数量整除');
      chosen=[candidate];
    } else if(modes.sourcing!=='live') {
      chosen=(suppliers.candidates??[]).filter(item=>eligible(item) && item.quote.unit===expectedUnit).slice(0,2);
    }
    const ratio=confirmation?.ratio??(phone?1:3);
    const salesUnit=confirmation?.salesUnit??(phone?'单件销售盒':'三条装销售套');
    for(const candidate of chosen) {
      const selection=await request(path+'/supplier-selection',{
        candidateId:candidate.id,snapshotId:suppliers.snapshot.id,
        ...(confirmation?.quoteUnitConfirmation ? {quoteUnitConfirmation:confirmation.quoteUnitConfirmation} : {}),
        unitConversion:{purchaseUnit:candidate.quote.unit??confirmation?.quoteUnitConfirmation?.unit,salesUnit,purchaseUnitsPerSalesUnit:ratio,
          source:modes.sourcing==='simulation'?'simulation':'user_confirmed'},
      });
      if(confirmation) {
        assert.equal(selection.status,'selected','实时供应选择需要完整确认');
        assert.equal(selection.selection?.candidateId,candidate.id);
        assert.equal(selection.selection?.snapshotId,suppliers.snapshot.id);
      }
      const plan=selection.selection?await request(path+'/plan',{selectionId:selection.selection.id,options:{budgetCny:20000,shipping:'air',day:30}}):null;
      record.calculations.push({selection,plan});
      if(plan?.handoff?.result?.plans?.[0]?.economics) {
        assertCalculation(plan,candidate,quantity,ratio,modes.sourcing);
        if(confirmation?.quoteUnitConfirmation) {
          assert.equal(candidate.quote.unit,null,'人工补充不得覆盖上游已知单位');
          assert.equal(plan.handoff.sourceMap.purchaseUnit.kind,'user_confirmed','人工核验的单位不得标为实时上游字段');
          assert.equal(plan.handoff.calculationInput.purchaseUnit,confirmation.quoteUnitConfirmation.unit);
        }
      }
    }
    record.summary=await request(path);
    for(const stage of record.summary.stages??[]) record.snapshots.push(await request(path+'?view=evidence&snapshotId='+stage.id));
    record.completed=record.calculations.some(item=>item.plan?.handoff?.result?.plans?.[0]?.economics);
    if(confirmation && record.completed) {
      const {selection,plan}=record.calculations[0];
      assert.equal(record.summary.selection?.id,selection.selection.id,'试算引用的供应选择已失效');
      assert.equal(record.summary.latestPlan?.id,plan.handoff.id,'试算交接已变更');
      assert.equal(record.summary.latestPlan?.current,true,'试算交接已失效');
    }
    if(modes.sourcing==='live' && !confirmation && record.supplierDiscovery.candidates.length) {
      record.status=record.supplierDiscovery.candidates.some(candidate=>!candidate.missing.length && candidate.meetsMoq && candidate.unit)
        ? 'awaiting_selection' : 'needs_inputs';
      record.nextStep='查看真实候选及计价单位，再使用同一服务、研究ID和明确的包装换算继续。';
    } else {
      record.status=record.completed?'completed':record.calculations[0]?.plan?.status??suppliers.status;
    }
    log(JSON.stringify({case:name,run,contextId:id,status:record.status,community:record.steps.community?.status,
      communityVerified:record.communityVerified,sourcing:suppliers.status,supplierDiscovery:modes.sourcing==='live'?record.supplierDiscovery:undefined,
      nextStep:record.nextStep,procurementTotals:record.calculations.map(item=>item.plan?.handoff?.calculationInput?.totalPurchaseCny??null),
      completed:record.completed}));
  }
  if(repeat===2) for(const name of cases) {
    const results=receipt.cases.filter(item=>item.name===name).map(item=>item.calculations.map(row=>({
      input:row.plan.handoff.calculationInput,
      numbers:Object.fromEntries(Object.entries(row.plan.handoff.result.plans[0].economics).filter(([,value])=>typeof value==='number')),
    })));
    assert.deepEqual(results[0],results[1]);
  }
  receipt.scope=contextId?'live_sourcing':'research_chain';
  receipt.success=receipt.cases.every(item=>item.completed && (contextId || item.communityVerified));
  return receipt;
}

async function main() {
  const strings=['mode','community-mode','sourcing-mode','case','repeat','base-url','output','context-id','candidate-id','purchase-units-per-sales-unit','sales-unit','quote-unit','quote-unit-evidence-url','quote-unit-note'];
  const {values}=parseArgs({options:{...Object.fromEntries(strings.map(key=>[key,{type:'string'}])),help:{type:'boolean'}}});
  if(values.help) {
    console.log('后端验收：node scripts/verify-research-chain.mjs --mode simulation|recorded|live [--case us-underwear|jp-phone|all] [--repeat 2] [--community-mode live] [--sourcing-mode simulation] [--base-url http://127.0.0.1:43220] [--output 文件.json]\n实时找货须使用 --base-url。初次运行只采集候选；继续时同时提供 --context-id、--candidate-id、--purchase-units-per-sales-unit 和 --sales-unit，并保持原案例及模式。\n若原始报价仅缺单位，须先人工核验，再同时追加 --quote-unit、--quote-unit-evidence-url、--quote-unit-note；原始缺项不改写。\n非实时找货未给base-url时启动仅回环临时端口与独立研究验收库。三模式不自动降级，recorded缺失返回404。');
    return;
  }
  const modes={community:values['community-mode']??values.mode,sourcing:values['sourcing-mode']??values.mode};
  assert.ok(Object.values(modes).every(mode=>modesList.includes(mode)),'须明确选择两阶段模式');
  const caseName=values.case??'all';
  assert.ok([...caseNames,'all'].includes(caseName),'未知案例');
  const cases=caseName==='all'?caseNames:[caseName];
  const repeat=Number(values.repeat??'1');
  assert.ok([1,2].includes(repeat),'repeat仅支持1或2');
  assert.ok(repeat===1 || Object.values(modes).every(mode=>mode!=='live'),'实时探测不自动重复消费');
  const contextId=values['context-id'];
  const candidateId=values['candidate-id'];
  const ratioText=values['purchase-units-per-sales-unit'];
  const salesUnit=values['sales-unit']?.trim();
  const quoteUnit=values['quote-unit']?.trim();
  const quoteUnitUrl=values['quote-unit-evidence-url']?.trim();
  const quoteUnitNote=values['quote-unit-note']?.trim();
  const quoteUnitRequested=[quoteUnit,quoteUnitUrl,quoteUnitNote].some(value=>value!==undefined);
  const confirmationRequested=quoteUnitRequested || [contextId,candidateId,ratioText,salesUnit].some(value=>value!==undefined);
  let confirmation;
  if(confirmationRequested) {
    const ratio=Number(ratioText);
    assert.ok(modes.sourcing==='live' && cases.length===1 && repeat===1 && idPattern.test(contextId??'') && idPattern.test(candidateId??'') &&
      /^[1-9]\d{0,4}$/.test(ratioText??'') && ratio<=10000 && salesUnit && [...salesUnit].length<=60,
    '继续验收须为一个实时案例，同时提供有效的研究ID、候选ID、每销售单位采购数量（1–10000整数）和销售单位');
    confirmation={candidateId,ratio,salesUnit};
    if(quoteUnitRequested) {
      assert.ok(quoteUnit && quoteUnitUrl && quoteUnitNote,'人工核验报价单位须同时提供单位、原商品详情链接和核验说明');
      confirmation.quoteUnitConfirmation={unit:quoteUnit,evidenceUrl:quoteUnitUrl,note:quoteUnitNote};
    }
  }
  let child,baseUrl=values['base-url'];
  assert.ok(modes.sourcing!=='live' || baseUrl,'实时找货须通过 --base-url 使用同一长期运行的回环服务');
  const output=resolve(values.output??`${project}/.demo-data/research-verification/${Date.now()}-${modes.community}-${modes.sourcing}.json`);
  const receipt={version:'008-http-verification-v3',executedAt:new Date().toISOString(),node:process.version,modes,
    notice:'市场数据为2023年9月历史母表，日本归属为仿真分区；社区与供应模式逐阶段标明；物流、税费和试销仍为仿真假设。',cases:[]};
  try {
    if(!baseUrl) {
      child=spawn(process.execPath,['local.mjs'],{cwd:project,env:{...process.env,PORT:'0',RESEARCH_DB_PATH:process.env.RESEARCH_DB_PATH??resolve(project,'.demo-data/research-verification.sqlite')},stdio:['ignore','pipe','pipe']});
      child.stderr.on('data',()=>{});
      baseUrl=await new Promise((resolve,reject)=>{
        const timer=setTimeout(()=>reject(Error('本机服务启动超时')),10000);
        child.stdout.once('data',data=>{clearTimeout(timer);resolve(data.toString().trim());});
        child.once('error',()=>{clearTimeout(timer);reject(Error('本机服务未启动'));});
      });
    }
    const url=new URL(baseUrl);
    assert.ok(['127.0.0.1','localhost','[::1]'].includes(url.hostname) && ['http:','https:'].includes(url.protocol) &&
      !url.username && !url.password,'只验收回环服务');
    const request=async(path,body,key)=>{
      const response=await fetch(url.origin+path,{method:body===undefined?'GET':'POST',
        headers:{'Content-Type':'application/json',...(key?{'Idempotency-Key':key}:{})},
        body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(125000)});
      const data=await response.json();
      return {httpStatus:response.status,...data};
    };
    await verifyResearchChain({modes,cases,repeat,request,contextId,confirmation,receipt,log:console.log});
  } catch(error) {receipt.success=false;receipt.error={message:error.message};}
  finally {
    if(child?.pid && child.exitCode===null && child.signalCode===null) {
      const stopped=new Promise(resolve=>child.once('exit',resolve));
      child.kill();
      await stopped;
    }
    await mkdir(dirname(output),{recursive:true});
    await writeFile(output,JSON.stringify(receipt,null,2)+'\n',{flag:'wx'});
    console.log(JSON.stringify({success:receipt.success,output}));
  }
  if(!receipt.success) process.exitCode=2;
}

if(process.argv[1] && fileURLToPath(import.meta.url)===resolve(process.argv[1])) await main();
