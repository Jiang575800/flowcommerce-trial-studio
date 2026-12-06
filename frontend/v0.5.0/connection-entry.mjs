import {createApiClient} from './api-client.mjs';
import {installMonitorAdapter} from './backend-adapters.mjs';
import {installNativeBackend} from './native-backend.mjs';
import {installConnectionUI} from './connection-ui.mjs';
import {installLegalConnect} from './legal-connect.mjs';
import {redact} from './audit-status.mjs';

if (!window.FlowConnectionInstalled) {
  window.FlowConnectionInstalled=true;
  const O=window.Operations;
  const journal={
    get:async key=>O.data().nativeBackend?.requestKeys?.[key],
    set:async(key,value)=>O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.requestKeys||={};s.nativeBackend.requestKeys[key]=value;return true}),
    delete:async key=>O.tx(s=>{delete s.nativeBackend?.requestKeys?.[key];return true}),
  };
  const onTrace=async trace=>{await O.tx(s=>{s.nativeBackend||={version:1,records:{}};s.nativeBackend.auditTraces||=[];s.nativeBackend.auditTraces.push(redact({...trace,id:crypto.randomUUID()}));s.nativeBackend.auditTraces=s.nativeBackend.auditTraces.slice(-100);return true});window.dispatchEvent(new CustomEvent('flow-api-trace',{detail:redact(trace)}))};
  const client=createApiClient({fetcher:window.fetch.bind(window),journal,onTrace});
  window.FlowApiClient=client;
  let health=null,metadata=null,connectionError='';
  try { [health,metadata]=await Promise.all([client.read('/api/health'),client.read('/api/v1/catalog/metadata')]); }
  catch(error){connectionError=error.message;}
  // Local functionality remains usable even when health or metadata cannot be read.
  window.FlowServiceAdapter=installMonitorAdapter(window,client,metadata||{datasetVersions:[],coverage:[]});
  const native=installNativeBackend(window);
  window.FlowConnectionUI=installConnectionUI(window,{client,native,health,metadata,connectionError});
  window.CategorySearch?.enhance();
  window.LegalConnect=installLegalConnect(window,{client,native,health});
  window.FlowSiteVersion=health?.siteVersion||'0.5.0';
  window.__resolveFlowConnection?.();
}
