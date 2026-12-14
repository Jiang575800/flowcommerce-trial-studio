// Export the public demonstration to a new empty directory, without API or SQLite.
// node scripts/build-presentation.mjs /absolute/path [--compact] [--media-base=https://…/media/]
import {createHash} from 'node:crypto';
import {mkdir, readdir, readFile, writeFile} from 'node:fs/promises';
import {dirname, isAbsolute, join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {parseArgs} from 'node:util';
import {createStaticDemoResponse} from '../static-demo/respond.mjs';
import {projectListing} from '../server/listing-assets.mjs';
import {displayStudio} from '../static-demo/display-data.mjs';

const {values,positionals} = parseArgs({allowPositionals:true,options:{
  compact:{type:'boolean'}, 'media-base':{type:'string'},
}});
const [out] = positionals;
if (positionals.length !== 1 || !isAbsolute(out)) throw Error('Provide an absolute output directory.');
const mediaBase = values['media-base'] ? new URL(values['media-base']) : null;
if (mediaBase && (mediaBase.protocol !== 'https:' || mediaBase.username || mediaBase.password ||
    mediaBase.search || mediaBase.hash || !mediaBase.pathname.endsWith('/'))) throw Error('Expected an HTTPS media directory.');
const source = fileURLToPath(new URL('../',import.meta.url));
const sharp = values.compact && (await import('sharp')).default;
await mkdir(out,{recursive:true});
if ((await readdir(out)).length) throw Error('Output directory must be empty.');
const respond = await createStaticDemoResponse();

async function save(path, data) {
  const target = join(out,path);
  await mkdir(dirname(target),{recursive:true});
  await writeFile(target,data);
}
function videos(text) {
  return mediaBase ? text.replace(/成片与分镜\/media\/(\d{2}-(?:Amazon|TikTok)\.mp4)/gi,
    (_,name) => new URL(name,mediaBase).href) : text;
}
// Only optimise the preview copies. Keep canvas inputs same-origin and preserve
// their actual formats. Do not resize a preview which is already smaller.
async function preview(path, bytes) {
  if (!sharp || !/\.(?:jpe?g|webp)$/.test(path) || path.startsWith('studio/cards/')) return bytes;
  const reference = path.startsWith('studio/listing-media/') && path.endsWith('.webp');
  const thumbnail = path.endsWith('.jpeg') || path.includes('相册封面') || path.includes('/shots/');
  const max = reference ? 220 : thumbnail ? 256 : 560;
  const image = sharp(bytes).resize(max,max,{fit:'inside',withoutEnlargement:true});
  const compressed = await (path.endsWith('.webp')
    ? image.webp({quality:52,effort:1})
    : image.jpeg({quality:48})).toBuffer();
  return compressed.length < bytes.length ? compressed : bytes;
}
async function batch(items, operation) {
  for (let i=0;i<items.length;i+=6) await Promise.all(items.slice(i,i+6).map(operation));
}

// Request the filtered public exports, including the redacted catalogue and
// sample evidence. Some static hosts lack a JavaScript MIME mapping for .mjs.
const moduleNames = ['static-demo/app','static-demo/logic','static-demo/quick-cost','frontend/monitor/monitor-data'];
for (const path of [
  'index.html','studio/catalog.js','static-demo/styles.css','static-demo/retail-names-zh.json',
  'static-demo/evidence.json','static-demo/supplier-quotes.json','static-demo/supplier-price-examples.json',
  'frontend/monitor/original-data.js','frontend/monitor/public-snapshot.json','成片与分镜/media-manifest.json',
  ...moduleNames.map(name=>name+'.mjs'),
]) {
  const response = await respond(new Request('https://localhost/'+path));
  if (!response?.ok) throw Error('Missing public projection for '+path);
  const body = (await response.text()).replace(/\b(app|logic|quick-cost|monitor-data)\.mjs\b/g,'$1.js');
  await save(path.replace(/\.mjs$/,'.js'),body);
}

// Include only runtime files. Never copy the offline source packs, the raw
// catalogue, standalone monitor snapshot, developer checkout or working data.
for (const folder of ['studio','成片与分镜/posters','成片与分镜/shots','商品视频/相册封面',
  ...(mediaBase ? [] : ['成片与分镜/media'])]) {
  const paths = await readdir(join(source,folder),{recursive:true,withFileTypes:true});
  await batch(paths.filter(entry=>entry.isFile()), async entry => {
    const path = join(entry.parentPath,entry.name).slice(source.length).replaceAll('\\','/');
    if (!/\.(js|css|vtt|png|webp|jpe?g|mp4)$/.test(path) ||
        /^studio\/(?:(?:packs|offline|listing-media)\/|(?:data|catalog|portable-monitor-data)\.js$)/.test(path)) return;
    const bytes = await readFile(join(source,path));
    await save(path, path==='studio/promotion-previews/examples.js' ? videos(bytes.toString()) : await preview(path,bytes));
  });
}
for (const path of ['00-START-HERE.html','商品视频索引.html']) await save(path,await readFile(join(source,path)));

const refs = new Map();
for (let n=0;n<=25;n++) {
  const path = n ? 'studio/packs/'+n+'.js' : 'studio/data.js';
  const original = await readFile(join(source,path),'utf8');
  const {bytes,media} = projectListing(n ? original : displayStudio(original),n,refs);
  const names = new Map();
  await batch([...media],async ([name,image])=>{
    const dir = 'studio/listing-media/'+n+'/';
    const data = await preview(dir+name,image.bytes);
    const file = createHash('sha256').update(data).digest('hex').slice(0,32) + name.slice(32);
    names.set(name,file);
    await save(dir+file,data);
  });
  const script = videos(bytes.toString()).replace(/(studio\/listing-media\/\d+\/)([a-f0-9]{32}\.(?:webp|jpg|png))/g,
    (_,dir,name)=>dir+names.get(name));
  await save(path,script);
  console.log('Projected',path,media.size,'images');
}
