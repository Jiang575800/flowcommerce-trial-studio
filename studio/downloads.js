// A published visual workspace may stream the original MP4 from a media host.
// Browsers ignore the download attribute on cross-origin links. Save a local
// Blob after a user click so the editor and the current draft stay in place.
(() => {
 'use strict';
 if (!/^https?:$/.test(location.protocol)) return;
 document.addEventListener('click', async event => {
  const button = event.composedPath().find(node => node?.matches?.('a[download],button[data-act="ttDownload"]'));
  if (!button || button.getRootNode().host?.id !== 'fc-content') return;
  const href = button.getAttribute('href') || (button.dataset.act === 'ttDownload' ? window.FCsampleData?.bundle?.ttFilm?.videoPath : null);
  if (!href) return;
  const url = new URL(href, location.href);
  if (url.protocol !== 'https:' || url.origin === location.origin || !url.pathname.toLowerCase().endsWith('.mp4')) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  if (button.getAttribute('aria-busy') === 'true') return;
  button.setAttribute('aria-busy', 'true');
  try {
   const response = await fetch(url, {credentials:'omit'});
   if (!response.ok) throw Error('Video unavailable');
   const file = URL.createObjectURL(new Blob([await response.blob()], {type:'video/mp4'}));
   const link = document.createElement('a');
   link.href = file; link.download = button.download || url.pathname.split('/').pop();
   document.body.append(link); link.click(); link.remove();
   setTimeout(() => URL.revokeObjectURL(file), 60000);
  } catch {
   window.Integration?.notify('视频下载失败，请稍后重试。');
  } finally {
   button.removeAttribute('aria-busy');
  }
 }, true);
})();

// On file:// a cross-file anchor can navigate away from the editor. Load only the
// requested video after a click and create a same-document Blob for the browser.
(()=>{
 const jobs=new Map();
 function fail(job){
  job.el.removeAttribute('aria-busy');job.el.textContent=job.label;
  job.node.remove();jobs.delete(job.name);
  // A plain Git checkout contains each original MP4 once. Offer a new-tab link without leaving the editor.
  const href=job.src;
  if(href&&!(job.el.nextElementSibling?.dataset?.filmSaveAs)){
   const a=document.createElement('a');a.href=href;a.target='_blank';a.rel='noopener';a.dataset.filmSaveAs='1';a.textContent='打开成片另存为';job.el.after(a)
  }
  window.Integration?.notify('可点「打开成片另存为」保存原 MP4。完整离线包支持直接下载。')
 }
 window.FCvisual=(name,data)=>{
  const job=jobs.get(name);if(!job)return;
  try{
   const chunks=[];
   for(let start=0;start<data.length;start+=262144){
    const binary=atob(data.slice(start,start+262144)),bytes=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
    chunks.push(bytes)
   }
   const url=URL.createObjectURL(new Blob(chunks,{type:'video/mp4'})),a=document.createElement('a');
   a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),30000);
   job.el.textContent=job.label;job.el.removeAttribute('aria-busy');jobs.delete(name);job.node.remove()
  }catch{fail(job)}
 };
 if(location.protocol!=='file:')return;
 document.addEventListener('click',e=>{
  const el=e.composedPath().find(n=>n?.matches?.('a[download][href$=".mp4"],button[data-act=ttDownload]'));
  if(!el||el.getRootNode().host?.id!=='fc-content')return;
  const src=el.getAttribute('href')||el.getRootNode().querySelector('#body video.movie')?.getAttribute('src');
  const name=src?.split('/').pop();if(!/^\d\d-(?:amazon|tiktok)\.mp4$/i.test(name))return;
  e.preventDefault();e.stopImmediatePropagation();
  if(jobs.has(name))return;
  const node=document.createElement('script'),job={node,name,src,el,label:el.textContent};
  el.setAttribute('aria-busy','true');el.textContent='准备下载…';jobs.set(name,job);
  node.src='成片与分镜/offline/'+name+'.js';node.onerror=()=>fail(job);
  node.onload=()=>{if(jobs.has(name))fail(job)};
  document.head.append(node)
 },true)
})();
