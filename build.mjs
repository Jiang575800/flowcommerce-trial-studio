import {buildListingAssets} from './server/listing-assets.mjs';
import {composeStudio as composeMonitor} from './frontend/monitor/compose-studio.mjs';
import {retailSnapshotScript} from './server/studio-assets.mjs';
import {cp, copyFile, mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {basename} from 'node:path';

const project = new URL('./', import.meta.url);
const [html, routes] = await Promise.all([
  readFile(new URL('index.html', project), 'utf8').then(composeMonitor),
  readFile(new URL('routes.js', project), 'utf8'),
]);

const server = new URL('dist/server/', project);
const publicDir = new URL('dist/public/',project);
const hosting = new URL('dist/.openai/', project);
await Promise.all([
  mkdir(new URL('studio/amazon-inspection/', server), {recursive: true}),
  mkdir(new URL('server/demo-api/', server), {recursive: true}),
  mkdir(new URL('frontend/monitor/', server), {recursive: true}),
  mkdir(hosting, {recursive: true}),
  mkdir(new URL('studio/packs/',publicDir), {recursive:true}),
  mkdir(new URL('studio/offline/',publicDir), {recursive:true}),
  mkdir(new URL('static-demo/',publicDir), {recursive:true}),
]);
await Promise.all([
  writeFile(new URL('index.html',publicDir),html.replace('<script src="studio/bridge.js">','<script data-offline-archive="offline/" src="studio/bridge.js">')),
  retailSnapshotScript().then(script => writeFile(new URL('studio/retail-snapshot.js',publicDir),script)),
  copyFile(new URL('static-demo/supplier-quotes.json',project),new URL('static-demo/supplier-quotes.json',publicDir)),
  // Projected HTTP assets and the file:// archives have distinct paths.
  cp(new URL('studio/',project),new URL('studio/',publicDir),{recursive:true,
    filter:p=>!['.DS_Store','offline','packs','data.js','portable-monitor-data.js'].includes(basename(p))}),
  ...['00-START-HERE.html','商品视频索引.html','商品视频','成片与分镜'].map(name =>
    cp(new URL(name,project),new URL(name,publicDir),{recursive:true,filter:p=>!p.endsWith('/offline')&&!p.endsWith('/.DS_Store')})),
  copyFile(new URL('server/studio-assets.mjs',project),new URL('server/studio-assets.mjs',server)),
  ...(await readdir(new URL('server/', project)))
    .filter(name => name==='creation' || name==='listing-assets.mjs' || name==='video-lab' || name.startsWith('video-generation') || name.startsWith('video-storyboard'))
    .map(name => cp(new URL('server/' + name, project), new URL('server/' + name, server), {recursive:true})),
  writeFile(new URL('index.js', server), [
    'const SITE_HTML = ' + JSON.stringify(html) + ';',
    routes,
    'const site = createSite(SITE_HTML);',
    "const isStudioPath = p => ['/00-START-HERE.html','/商品视频索引.html','/static-demo/supplier-quotes.json'].includes(p) || ['/studio/','/成片与分镜/','/商品视频/相册封面/'].some(x => p.startsWith(x));",
    "let serveStudio = null, serveVideo = null;",
    "export default { async fetch(request, env = {}) {",
    " let p;try {p = decodeURIComponent(new URL(request.url).pathname)} catch {return new Response(null,{status:400})}",
    " if(p.startsWith('/api/creation/v1/')){",
    "   if(typeof process==='undefined' || !process.versions?.node) return Response.json({error:'需要 Node 服务。'},{status:503});",
    "   return (await import('./server/creation/service.mjs')).service({...process.env,...env}).handle(request);",
    " }",
    " if(p.startsWith('/api/video-generation/')){",
    "   if(typeof process==='undefined' || !process.versions?.node) return Response.json({error:'视频生成需要 Node 服务。'},{status:503});",
    "   if((await import('./server/creation/config.mjs')).isCloud({...process.env,...env})&&!['GET','HEAD'].includes(request.method))return Response.json({error:'请在创作工作台内操作'},{status:403});",
    "   if(p.startsWith('/api/video-generation/lab/')) return (await import('./server/video-lab/service.mjs')).handle(request);",
    "   serveVideo ??= (await import('./server/video-generation.mjs')).createVideoGenerationHandler();",
    "   return (await serveVideo(request,{...process.env,...env})) ?? new Response(null,{status:404});",
    " }",
    " if(isStudioPath(p)){",
    "   if(env.ASSETS?.fetch)return env.ASSETS.fetch(request);",
    "   if(typeof process!=='undefined' && process.versions?.node){serveStudio ??= (await import('./server/studio-assets.mjs')).createStudioAssets(new URL('../public/',import.meta.url));const res=await serveStudio(request);if(res)return res}",
    " }return site.fetch(request,env);",
    "} };",
    '',
  ].join('\n')),
  ...['monitor-data.mjs','public-snapshot.json'].map(file => {
    const path = 'frontend/monitor/' + file;
    return copyFile(new URL(path, project), new URL(path, server));
  }),
  ...['server/creator-search.mjs','server/creator-profiles.mjs','server/socialcrawl.mjs','server/creator-ranking.mjs',
      'server/amazon-inspect.mjs','studio/amazon-inspection/parse.js'].map(name =>
    copyFile(new URL(name, project), new URL(name, server))),
  copyFile(new URL('server/monitor.mjs', project), new URL('server/monitor.mjs', server)),
  copyFile(new URL('server/demo-api/supplier-adapter.mjs', project), new URL('server/demo-api/supplier-adapter.mjs', server)),
  copyFile(new URL('.openai/hosting.json', project), new URL('hosting.json', hosting)),
]);

// Local file:// previews keep embedded images for untainted canvas exports.
await cp(new URL('studio/packs/', project), new URL('studio/offline/packs/', publicDir), {recursive:true});
await copyFile(new URL('studio/data.js', project), new URL('studio/offline/data.js', publicDir));
await buildListingAssets(publicDir);
