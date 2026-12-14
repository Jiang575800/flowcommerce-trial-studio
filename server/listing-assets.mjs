// Only the HTTP entry uses these projections. The original self-contained archives
// remain usable on file://, where cross-file canvas exports would otherwise fail.
import {createHash} from 'node:crypto';
import {existsSync} from 'node:fs';
import {readFile, mkdir, writeFile} from 'node:fs/promises';
import {gzipSync} from 'node:zlib';

const root = new URL('../studio/', import.meta.url);
const read = file => readFile(new URL(file, root), 'utf8');
const scriptType = 'text/javascript; charset=utf-8';
const archiveName = n => n ? 'packs/' + n + '.js' : 'data.js';

function parseArchive(source, n, media) {
  const start = n ? 'window.FCpack(' + n + ',' : 'window.FCsampleData=';
  const end = n ? ');' : ';';
  const js = source.trimEnd();
  if (!js.startsWith(start) || !js.endsWith(end)) throw Error('Unexpected listing archive: ' + archiveName(n));
  // Replace only whole embedded image values. No evaluation of the source archive.
  return JSON.parse(js.slice(start.length, -end.length), (_, value) => {
    if (typeof value !== 'string' || !value.startsWith('data:image/')) return value;
    const match = /^data:image\/(webp|jpeg|png);base64,([a-zA-Z0-9+/=]+)$/.exec(value);
    if (!match) return value;
    const bytes = Buffer.from(match[2], 'base64');
    const digest = createHash('sha256').update(bytes).digest('hex').slice(0, 32);
    const file = digest + '.' + (match[1] === 'jpeg' ? 'jpg' : match[1]);
    media.set(file, {bytes, type:'image/' + match[1]});
    return 'studio/listing-media/' + n + '/' + file;
  });
}

export function projectListing(source, n, references = new Map()) {
  const media = new Map();
  const data = parseArchive(source, n, media);
  if (!n) {
    for (const item of data.cat.items) {
      references.set(item.n, {amazon:item.amazon, tiktok:item.tiktok});
      delete item.amazon;
      delete item.tiktok;
    }
  } else {
    if (!references.has(n)) throw Error('Missing sample ' + n);
    data.references = references.get(n);
  }
  const json = JSON.stringify(data);
  const code = n ? 'window.FCpack(' + n + ',' + json + ');' : 'window.FCsampleData=' + json + ';';
  return {bytes:Buffer.from(code), media, references};
}

// Bound the number of decoded archives. Pending requests for a given product
// share the same read, including a burst of lazy <img> requests.
function archiveLoader(transform = text => text) {
  const cache = new Map();
  async function load(n) {
    const refs = n ? (await get(0)).references : undefined;
    const raw = await read(archiveName(n));
    const chunk = projectListing(n ? raw : transform(raw), n, refs);
    chunk.compressed = gzipSync(chunk.bytes, {level: 3});
    return chunk;
  }
  function get(n) {
    let pending = cache.get(n);
    if (!pending) {
      pending = load(n).catch(error => {
        if (cache.get(n) === pending) cache.delete(n);
        throw error;
      });
    }
    cache.delete(n);
    cache.set(n, pending);
    if (cache.size > 4) cache.delete([...cache.keys()].find(key => key !== 0));
    return pending;
  }
  return get;
}

const mediaPath = /^\/studio\/listing-media\/(\d|1\d|2[0-5])\/([0-9a-f]{32}\.(?:jpg|png|webp))$/;
const archive = archiveLoader();
const built = !existsSync(root);

// Video Lab imports the local original directly. Never round-trip the album
// through the browser or treat a client-supplied URL as a network location.
export async function readListingImage(src) {
  const media = mediaPath.exec('/' + src);
  if (!media) return null;
  const [, pack, name] = media;
  if (!built) return (await archive(Number(pack))).media.get(name)?.bytes;
  const bytes = await readFile(new URL('../../public/studio/listing-media/' + pack + '/' + name, import.meta.url));
  return createHash('sha256').update(bytes).digest('hex').startsWith(name.slice(0,32)) ? bytes : null;
}

export function createListingAssets(transform) {
  const get = transform ? archiveLoader(transform) : archive;
  return async request => {
    if (!['GET','HEAD'].includes(request.method)) return null;
    const path = new URL(request.url).pathname;
    const script = /^\/studio\/(?:data|packs\/([1-9]|1\d|2[0-5]))\.js$/.exec(path);
    const media = mediaPath.exec(path);
    if (!script && !media) return null;
    const chunk = await get(Number((script || media)[1] || 0));
    const headers = {'X-Content-Type-Options':'nosniff'};
    let body;
    if (script) {
      headers['Content-Type'] = scriptType;
      headers['Cache-Control'] = 'no-cache';
      headers.Vary = 'Accept-Encoding';
      body = chunk.bytes;
      if (/\bgzip\b(?!\s*;\s*q=0(?:\.0+)?(?:\s*,|$))/.test(request.headers.get('accept-encoding') || '')) {
        headers['Content-Encoding'] = 'gzip';
        body = chunk.compressed;
      }
    } else {
      const image = chunk.media.get(media[2]);
      if (!image) return new Response(null, {status:404});
      headers['Cache-Control'] = 'public, max-age=31536000, immutable';
      headers['Content-Type'] = image.type;
      body = image.bytes;
    }
    headers['Content-Length'] = String(body.length);
    return new Response(request.method === 'HEAD' ? null : body, {headers});
  };
}

export async function buildListingAssets(publicDir) {
  const refs = new Map();
  for (let n=0; n<=25; n++) {
    const source = await read(archiveName(n));
    const {bytes, media} = projectListing(source,n,refs);
    const dir = new URL('studio/listing-media/' + n + '/', publicDir);
    await mkdir(dir,{recursive:true});
    await writeFile(new URL('studio/' + archiveName(n),publicDir),bytes);
    for (const [name,file] of media) await writeFile(new URL(name,dir),file.bytes);
  }
}
