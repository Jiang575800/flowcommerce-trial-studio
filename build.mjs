import {composeStudio as composeMonitor} from './frontend/monitor/compose-studio.mjs';
import {cp, copyFile, mkdir, readFile, writeFile} from 'node:fs/promises';

const project = new URL('./', import.meta.url);
const [html, routes] = await Promise.all([
  readFile(new URL('index.html', project), 'utf8').then(composeMonitor),
  readFile(new URL('routes.js', project), 'utf8'),
]);

const server = new URL('dist/server/', project);
const publicDir = new URL('dist/public/',project);
const hosting = new URL('dist/.openai/', project);
await Promise.all([
  mkdir(new URL('server/demo-api/', server), {recursive: true}),
  mkdir(new URL('frontend/monitor/', server), {recursive: true}),
  mkdir(hosting, {recursive: true}),
  mkdir(new URL('static-demo/',publicDir), {recursive:true}),
]);
await Promise.all([
  writeFile(new URL('index.html',publicDir),html),
  copyFile(new URL('static-demo/supplier-quotes.json',project),new URL('static-demo/supplier-quotes.json',publicDir)),
  ...['00-START-HERE.html','商品视频索引.html','studio','商品视频','成片与分镜'].map(name =>
    cp(new URL(name,project),new URL(name,publicDir),{recursive:true,filter:p=>!p.endsWith('/offline')&&!p.endsWith('/.DS_Store')})),
  copyFile(new URL('server/studio-assets.mjs',project),new URL('server/studio-assets.mjs',server)),
  writeFile(new URL('index.js', server), [
    'const SITE_HTML = ' + JSON.stringify(html) + ';',
    routes,
    'const site = createSite(SITE_HTML);',
    "const isStudioPath = p => ['/00-START-HERE.html','/商品视频索引.html','/static-demo/supplier-quotes.json'].includes(p) || ['/studio/','/成片与分镜/','/商品视频/相册封面/'].some(x => p.startsWith(x));",
    "let serveStudio = null;",
    "export default { async fetch(request, env = {}) {",
    " let p;try {p = decodeURIComponent(new URL(request.url).pathname)} catch {return new Response(null,{status:400})}",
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
  copyFile(new URL('server/monitor.mjs', project), new URL('server/monitor.mjs', server)),
  copyFile(new URL('server/demo-api/supplier-adapter.mjs', project), new URL('server/demo-api/supplier-adapter.mjs', server)),
  copyFile(new URL('.openai/hosting.json', project), new URL('hosting.json', hosting)),
]);
