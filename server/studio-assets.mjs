import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {stat, realpath, readFile} from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {Readable} from 'node:stream';

const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.jpg':'image/jpeg','.jpeg':'image/jpeg','.png':'image/png','.webp':'image/webp','.mp4':'video/mp4','.vtt':'text/vtt; charset=utf-8'};
function assetName(url){
  const p=new URL(url).pathname;
  if(/%(?:2f|5c)/i.test(p))return null;
  let name;try{name=decodeURIComponent(p.slice(1)).normalize('NFC')}catch{return null}
  if(name.includes('\\')||/[\x00-\x1f]/.test(name)||name.split('/').some(x=>!x||x.startsWith('.')))return null;
  if(!Object.hasOwn(types,path.extname(name).toLowerCase()))return null;
  return name==='00-START-HERE.html'||name==='商品视频索引.html'||name==='static-demo/supplier-quotes.json'||
    /^(?:studio\/|成片与分镜\/(?:media|posters|shots)\/|商品视频\/相册封面\/)/.test(name)?name:null;
}
function byteRange(header,size){
  if(!header||!header.startsWith('bytes='))return null;
  const m=/^bytes=(\d*)-(\d*)$/.exec(header);
  if(!m||(!m[1]&&!m[2])||size===0)return false;
  const n1=Number(m[1]),n2=Number(m[2]);if(!Number.isSafeInteger(n1)||!Number.isSafeInteger(n2))return false;
  const start=m[1]?n1:Math.max(0,size-n2),end=m[1]&&m[2]?Math.min(n2,size-1):size-1;
  return start>=size||start>end?false:[start,end];
}
// Development serves the same classic script emitted by build.mjs, without
// keeping a second checked-in copy of the transaction archive.
const sourceRoot = new URL('../',import.meta.url);
export async function retailSnapshotScript() {
  const json = await readFile(new URL('frontend/monitor/public-snapshot.json',sourceRoot),'utf8');
  return 'window.FlowPublicSnapshot=' + json + ';\n';
}
export function createStudioAssets(directory=sourceRoot){
  const root=realpath(fileURLToPath(directory));
  return async function studioAsset(request){
    const name=assetName(request.url);if(!name)return null;
    if(!['GET','HEAD'].includes(request.method))return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    if(name==='studio/retail-snapshot.js' && directory.href===sourceRoot.href) {
      const script=await retailSnapshotScript();
      return new Response(request.method==='HEAD'?null:script,{headers:{
        'Content-Type':types['.js'],'Content-Length':String(Buffer.byteLength(script)),
        'X-Content-Type-Options':'nosniff'
      }});
    }
    let info,location;
    try{
      const base=await root;location=await realpath(path.join(base,name));
      if(!location.startsWith(base+path.sep))return new Response(null,{status:404});
      info=await stat(location);if(!info.isFile())return new Response(null,{status:404});
    }catch{return new Response(null,{status:404})}
    const {size}=info,range=byteRange(request.headers.get('range'),size);
    const headers={'Content-Type':types[path.extname(name).toLowerCase()],'Accept-Ranges':'bytes','X-Content-Type-Options':'nosniff'};
    if(range===false)return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+size}});
    const [start,end]=range||[0,size-1];
    headers['Content-Length']=String(end-start+1);
    if(range)headers['Content-Range']=`bytes ${start}-${end}/${size}`;
    const body=request.method==='HEAD'||size===0?null:Readable.toWeb(createReadStream(location,{start,end}));
    return new Response(body,{status:range?206:200,headers});
  };
}
