/* Reuse the listing export without entering the editor or changing its active draft. */
'use strict';
window.FCPromotionMedia = (() => {
  function excerpt(text,limit) {
    return text.length<=limit ? text : text.slice(0,limit-1).replace(/\s+\S*$/,'').trimEnd()+'…';
  }
  function photoPost(data,product,source) {
    const work=source.draft.w130, saved=work?.res?.copy;
    const copy=saved && (window.FCListingCopy?.handoff(product,'tiktok',{...saved,copyRevision:work.copyRevision}) || saved);
    const publisher=String(source.brand??'').trim() || product.brand || 'Shop';
    const title=typeof copy?.title==='string' ? copy.title.trim() : undefined;
    const post=title!==undefined && title!==data.post?.fullTitle
      ? {...data.post,fullTitle:title,shortTitle:excerpt(title,48)} : data.post;
    // The feed uses the opening paragraph, not the full product description.
    const caption=typeof copy?.desc==='string' ? copy.desc.trim().split(/\n\s*\n/)[0] : undefined;
    return {...data,publisher,post,caption:caption===undefined ? data.caption : excerpt(caption,150)};
  }

  // Only open images selected in this product's album. The editor may be on a different product.
  async function photos(art,item,rows,stored) {
    const uploads=new Map(),ids=new Set();
    for(const {p} of rows) {
      if(Number.isInteger(p) && item.photos[p])continue;
      if(typeof p!=='string' || !stored.photos?.includes(p))throw Error('Unknown listing photo');
      if(Object.hasOwn(stored.assetMeta||{},p))ids.add(p);
    }
    if(ids.size) {
      const db=await art.getDB();
      const images=db.transaction('images','readonly').objectStore('images');
      await Promise.all(Array.from(ids,id=>new Promise((resolve,reject)=>{
        const req=images.get(id);
        req.onerror=()=>reject(req.error);
        req.onsuccess=()=>{
          if(!/^data:image\/(?:jpeg|png|webp);base64,/i.test(req.result))return reject(Error('Missing listing upload'));
          uploads.set(id,req.result);
          resolve();
        };
      })));
    }
    return uploads;
  }
  async function render(product,tt,rich,stored) {
    const art=await window.FCHub.promotionArt(product),item=art.byID[product.original];
    const {rows}=rich;
    if(item?.asin!==product.original || item.n!==product.n || !Array.isArray(rows) ||
       rows.length!==(tt?3:5) || rows.some(r=>typeof r?.t!=='string'||typeof r.b!=='string'))
      throw Error('Invalid listing artwork');
    const uploads=await photos(art,item,rows,stored);
    // Same three JPEGs and grouping as the listing download, including the three-column middle A+ image.
    const groups=tt ? rows.map(r=>[r]) : [rows.slice(0,1),rows.slice(1,4),rows.slice(4)];
    return Promise.all(groups.map(async(group,i)=>({
      blob:await art.file(item,tt,{rich,uploads},'r',i),
      copy:group.map(({t,b})=>[t,b])
    })));
  }
  function show({panel,data,product,tt,viewer,state,readError}) {
    const source=window.FCPlan.read(product,tt);
    if(data.n!==product.n || data.original!==product.original ||
       (source.stored && source.stored.catalog25!==product.original)) {
      panel.append(readError());
      return;
    }
    const current=tt ? photoPost(data,product,source) : data;
    const display=value=>tt ? viewer.cards(panel,value,state) : viewer.aplus(panel,value);
    const rich=source.draft.w130?.res?.rich;
    if(!rich)return display(current);

    const key=tt?'cards':'aplus',urls=[];
    let disposed=false,dismiss;
    const release=()=>urls.splice(0).forEach(url=>URL.revokeObjectURL(url));
    panel.setAttribute('aria-busy','true');
    render(product,tt,rich,source.stored).then(frames=>{
      if(disposed)return;
      const images=frames.map(({blob,copy},i)=>{
        const src=URL.createObjectURL(blob);
        urls.push(src);
        return {...current[key][i],src,copy};
      });
      dismiss=display({...current,[key]:images});
    }).catch(()=>{
      if(disposed)return;
      release();
      panel.append(readError());
    }).finally(()=>{if(!disposed)panel.removeAttribute('aria-busy')});
    return ()=>{
      if(disposed)return;
      disposed=true;
      panel.removeAttribute('aria-busy');
      dismiss?.();
      release();
    };
  }
  return {show};
})();
