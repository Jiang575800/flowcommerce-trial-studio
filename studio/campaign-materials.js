// Read-only projection for one column in the campaign comparison. Never switch
// the active catalogue product or ask the creative editor to generate an asset.
window.FCCampaignMaterials = (() => {
  'use strict';
  // Workflow format IDs and the separately archived preview keys differ.
  const methods = {
    'tt-video':   ['TikTok', ['clip'], 'film'],
    'tt-image':   ['TikTok', ['carousel'], 'cards'],
    'tt-own':     ['TikTok', ['growth', 'script'], 'incubation'],
    'tt-creator': ['TikTok', ['partner'], 'partners'],
    'tt-ads':     ['TikTok', ['traffic'], 'ads'],
    'am-aplus':   ['Amazon', ['aplus'], 'aplus'],
    'am-video':   ['Amazon', ['demo'], 'film'],
    'am-ads':     ['Amazon', ['ad'], 'ads'],
  };
  const t = (zh, en) => window.FCStoreListings.text(zh, en);
  const market = () => window.Integration?.bridge?.a?.current()?.market || 'US';
  const localModules = {
    'tt-video':'video', 'tt-image':'images', 'tt-own':'incubation', 'tt-creator':'partners',
    'tt-ads':'traffic', 'am-aplus':'detail', 'am-video':'amazon-video', 'am-ads':'ads'
  };
  function element(tag, cls, text) {
    const node = document.createElement(tag);
    node.className = cls;
    if (text) node.textContent = text;
    return node;
  }
  const empty = () => element('p', 'cm-empty', t('该商品暂无对应内容。', 'No matching content for this product.'));
  function copy(box, value, heading = false) {
    if (typeof value === 'string' && value.trim()) {
      box.append(heading ? element('strong', 'cm-title', value) : element('p', 'cm-copy', value));
    }
  }
  function lines(box, pairs) {
    if (!Array.isArray(pairs)) return;
    for (const pair of pairs) {
      if (!Array.isArray(pair)) continue;
      copy(box, pair[0], true);
      copy(box, pair[1]);
    }
  }
  function media(box, kind, src, label, poster) {
    const node = element(kind, 'cm-media');
    if (kind === 'video') {
      node.preload = 'none';
      node.controls = node.playsInline = true;
      node.setAttribute('aria-label', label);
      if (poster) node.poster = poster;
    } else {
      node.alt = label;
      node.loading = 'lazy';
      node.decoding = 'async';
    }
    node.addEventListener('error', () => {
      node.replaceWith(element('p', 'cm-empty', t('无法读取这份素材。', 'Unable to load this material.')));
    }, {once: true});
    node.src = src;
    box.append(node);
  }

  // The archive is shipped with the catalogue. Match all identity fields before
  // showing sample content. A similar name, SKU or position is not sufficient.
  function matches(product) {
    const sample = window.FCPromotionExamples?.[product.id];
    return Number.isInteger(product.n) && product.n >= 1 && product.n <= 25 && product.original &&
      sample?.n === product.n && sample.original === product.original;
  }
  function reference(box, product, platform, key) {
    if (market() !== 'US' || !matches(product)) return;
    const sample = window.FCPromotionExamples[product.id];
    const n = String(sample.n).padStart(2, '0');
    if (key === 'film' && platform === 'Amazon') {
      media(box, 'video', '成片与分镜/media/' + n + '-Amazon.mp4', product.name + ' · Amazon',
        '成片与分镜/posters/' + n + '-Amazon.jpg');
    } else if (key === 'film') {
      const film = sample.film;
      if (film?.src !== '成片与分镜/media/' + n + '-TikTok.mp4' ||
          film.poster !== '成片与分镜/posters/' + n + '-TikTok.jpg') return;
      media(box, 'video', film.src, product.name + ' · TikTok', film.poster);
    } else if (key === 'aplus' || key === 'cards') {
      const items = sample[key];
      if (!Array.isArray(items)) return;
      items.forEach((item, i) => {
        if (item.src !== 'studio/promotion-previews/' + n + '/' + key + '-' + (i + 1) + '.jpg') return;
        media(box, 'img', item.src, product.name + ' · ' + platform + ' ' + (i + 1));
        lines(box, item.copy);
      });
      if (key === 'cards') copy(box, sample.caption);
    } else {
      const record = sample[platform];
      if (!record?.[key]) return;
      copy(box, record.audience, true);
      for (const paragraph of record[key].split(/\n\s*\n/)) {
        const text = paragraph.trim();
        if (/^https:\/\/(ads\.tiktok\.com|seller-us\.tiktok\.com|advertising\.amazon\.com)\/\S+$/.test(text)) {
          const link = element('a', 'cm-reference', t('平台参考说明', 'Platform guide'));
          link.href = text;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          box.append(link);
        } else {
          copy(box, text.replace(/^###\s+/, ''), /^(### |英文邀约$|拍摄任务$)/.test(text));
        }
      }
    }
    if (box.childElementCount) {
      const label = ['ads', 'partners', 'incubation'].includes(key)
        ? t('参考方案 · 金额与排期仅供参考', 'Reference plan · Illustrative amounts and dates')
        : t('参考成品', 'Reference material');
      box.prepend(element('small', 'cm-source', label));
    }
  }

  function saved(box, entry, product) {
    // A newer revision may still be pending while an older confirmed version
    // is current. Follow the same pointer as the campaign confirmation step.
    if (!Array.isArray(entry.versions) || !Number.isInteger(entry.current)) return;
    const version = entry.versions.find(v => v?.version === entry.current);
    if (!version) return;
    const {layers, output, videoOutput} = version;
    const asset = version.asset || {};
    const region = window.Integration?.bridge?.a?.campaignRegion?.();
    const scope = version.reference?.market || asset.market || entry.market;
    if ((scope && scope !== market()) || (region && asset.region && region !== asset.region)) return;
    if ((asset.platform && asset.platform !== entry.platform) || (asset.id && asset.id !== entry.format)) return;
    const isVideo = entry.format === 'clip' || entry.format === 'demo';
    const label = product.name + ' · ' + entry.platform + ' · v' + version.version;
    // Saved assets contain data URIs. Do not fetch external URLs from an import.
    const photo = output || layers?.productImage || version.reference?.photo;
    const image = /^data:image\/(png|webp|jpeg);base64,/i.test(photo) ? photo : null;
    if (isVideo && /^data:video\/(mp4|webm)(;codecs=[\w.,-]+)?;base64,/i.test(videoOutput)) {
      media(box, 'video', videoOutput, label, image);
    } else if (image && (output || isVideo || ['aplus','carousel'].includes(entry.format))) {
      media(box, 'img', image, label);
    }
    const text = layers?.text;
    copy(box, text?.title ?? asset.title, true);
    if (text?.body != null && !isVideo) copy(box, text.body);
    else lines(box, asset.lines);
    copy(box, text?.promotion);
    copy(box, text?.footer);
    copy(box, asset.notes);
    if (!box.childElementCount) box.append(empty());
    const state = version.generation === 'storyboard' ? t('分镜', 'Storyboard')
      : version.confirmation === 'confirmed' ? t('已确认', 'Confirmed') : t('待确认', 'Pending review');
    box.prepend(element('small', 'cm-source', [asset.type, 'v' + version.version, state].filter(Boolean).join(' · ')));
  }

  // Outside the US sample editor, these are the actual settings from the
  // merchant's single-item form. Do not create new records during inspection.
  function localSettings(trialId, id, site) {
    if (!trialId) return;
    const row = window.Integration?.bridge?.a?.campaignSettings?.(trialId, site);
    if (row?.market !== site) return;
    const options = row.options || {};
    const values = {angle:options['angle-' + localModules[id]]};
    if (id === 'tt-own') values.voice = options.voice;
    if (id === 'tt-creator') values.creator = row.creator;
    if (id === 'am-ads' || id === 'tt-ads') {
      const tiktok = id === 'tt-ads';
      values.goal = options[tiktok ? 'trafficObjective' : 'objective'];
      values.daily = options[tiktok ? 'trafficBudget' : 'adBudget'];
    }
    if(row.reports?.[localModules[id]])values.sections=row.reports[localModules[id]];
    if (Object.values(values).some(Boolean)) return {...values, currency:row.currency};
  }

  // Use the native editor's saved pointers for the visible products. No catalogue
  // scan or editor activation. The state key uses the original reference ASIN.
  function readSettings(products, method) {
    const result = new Map();
    if (!Object.hasOwn(methods, method?.id)) return result;
    const [platform, , kind] = methods[method.id], channel = platform.toLowerCase();
    const tab = {partners:'creators', incubation:'calendar', ads:'ads'}[kind];
    const site = market();
    const catalog = window.Integration?.catalog?.() || [];
    for (const product of products) {
      if (site !== 'US' || !matches(product)) {
        const trialId = catalog.find(p=>p.flowId === product.id)?.trialId;
        const local = localSettings(trialId, method.id, site);
        if (local) result.set(product.id, {id:product.id, method:method.id, market:site, local});
        continue;
      }
      try {
        const handoff = JSON.parse(window.localStorage.getItem('fc-handoff.' + product.id + '-' + channel));
        const key = handoff?.studioDraftKey;
        if (handoff?.id !== product.id || handoff.n !== product.n || handoff.platform !== channel ||
            typeof key !== 'string' || !/^flowcommerce\.studio\.local\.v1(?:\.draft\.[\w-]+)?$/.test(key)) continue;
        const state = JSON.parse(window.localStorage.getItem(key));
        if (state?.catalog25 !== product.original) continue;
        // An editor can change product and channel together. Its current channel
        // may no longer match this handoff, so retain the exact market/language.
        const prefix = channel === 'tiktok' ? 'tiktok/US/' + state.tiktok?.leaf + '/' : 'US/';
        const scope = handoff.studioDraftScope;
        if (typeof scope !== 'string' || !scope.startsWith(prefix) || !/^[a-z]{2}-[A-Z]{2}$/.test(scope.slice(prefix.length))) continue;
        const draft = state.drafts?.[scope];
        const plan = draft?.[window.FCStaticDemo ? 'presentationPromotion' : 'promotion'];
        let settings;
        if (tab && plan?.edition === 140 && plan.editedTabs?.[tab] === true) {
          settings = {plan};
        } else if (kind === 'film' && draft?.film31?.edited && Array.isArray(draft.film31.rows)) {
          settings = {shots:draft.film31.rows};
        } else if (['cards','aplus'].includes(kind) && draft?.w130?.edited?.[4] && Array.isArray(draft.w130.res?.rich?.rows)) {
          settings = {rows:draft.w130.res.rich.rows};
        }
        if (settings) result.set(product.id, {...settings, id:product.id, method:method.id, market:site});
      } catch { /* Storage may be unavailable or a user may have removed the original draft. */ }
    }
    return result;
  }

  function editorContent(box, settings, platform, kind) {
    const p = settings.plan;
    const value = (label, raw, suffix = '') => {
      if (typeof raw !== 'string' && typeof raw !== 'number') return;
      if (String(raw).trim()) copy(box, label + ' · ' + raw + suffix);
    };
    if (settings.local) {
      const {angle, voice, goal, creator, daily, currency, sections} = settings.local;
      if (Array.isArray(sections)) {
        for(const item of sections){
          copy(box,item.title,true);
          lines(box,item.lines);
          copy(box,item.notes);
        }
        return;
      }
      const angles = {spec:t('尺寸与材质','Dimensions and materials'), issue:t('回答买家疑问','Buyer questions'), scene:t('生活场景','Everyday use')};
      const voices = {daily:t('日常分享','Daily life'), test:t('样品实测','Product tests'), guide:t('选购教程','Buying guides')};
      const goals = {visit:t('商品页访问','Product page visits'), sale:t('商品成交','Product sales')};
      value(t('内容重点','Focus'), angles[angle]);
      value(t('账号定位','Voice'), voices[voice]);
      value(t('复盘目标','Objective'), goals[goal]);
      value(t('合作达人','Creator'), creator?.name);
      value(t('成交佣金','Commission'), creator?.rate, '%');
      value(t('单品草稿日预算','Individual draft per day'), daily, ' ' + currency);
      if (daily) copy(box, t('不计入组合预算。','Separate from the shared budget.'));
    } else if (settings.rows) {
      for (const row of settings.rows) {
        copy(box, row?.t, true);
        copy(box, row?.b);
      }
    } else if (settings.shots) {
      for (const shot of settings.shots) {
        copy(box, shot?.action, true);
        copy(box, shot?.caption);
      }
    } else if (p && kind === 'ads') {
      copy(box, p.adName, true);
      copy(box, p.objective);
      value(t('观察开始','Starts'), p.start);
      value(t('观察天数','Days'), p.days);
      value(t('单品草稿日预算','Individual draft per day'), p.daily, ' USD');
      copy(box, t('不计入组合预算。','Separate from the shared budget.'));
      if (platform === 'Amazon') {
        value(t('起始竞价','Starting bid'), p.bid, ' USD');
        value(t('预估转化率','Expected conversion'), p.cvr, '%');
        if (p.mode === 'keyword') value(p.match || t('关键词','Keywords'), p.terms);
        if (p.mode === 'auto') copy(box,t('自动定向','Automatic targeting'));
        if (p.mode === 'product') {
          if (Array.isArray(p.targets)) value('ASIN', p.targets.join(' · '));
          copy(box,p.custom);
        } else value(t('排除词','Exclusions'),p.neg);
      } else {
        value(t('目标 ROI','Target ROI'), p.roi, '×');
        value(t('计佣订单占比','Commissioned orders'), p.share, '%');
        for (const i of Array.isArray(p.media) ? p.media : []) copy(box, p.calendar?.entries?.[i]?.topic);
        copy(box, p.post);
      }
      copy(box, p.adsNotes);
    } else if (p && kind === 'partners') {
      value(t('成交佣金','Commission'), p.rate, '%');
      value(t('每人寄样','Samples per creator'), p.sample);
      value(t('期望交稿日','Due'), p.due);
      copy(box, p.goal);
      copy(box, p.rights);
      copy(box, p.creatorNotes);
      const people = Array.isArray(p.people) ? p.people.filter(person => person?.chosen) : [];
      value(t('已选达人','Creators selected'), people.length);
      for (const person of people) {
        copy(box, person.handle, true);
        copy(box, person.invite);
        copy(box, person.brief);
        copy(box, person.memo);
      }
    } else if (p && kind === 'incubation') {
      copy(box, p.position, true);
      copy(box, p.audience);
      copy(box, p.calendarNotes);
      for (const rows of [p.calendar?.entries, p.calendar?.next]) {
        if (!Array.isArray(rows)) continue;
        for (const row of rows) {
          if (!row) continue;
          copy(box, [row.date, row.topic, row.format].filter(Boolean).join(' · '), true);
          for (const field of ['hook','shot','body','end','link']) copy(box, row[field]);
        }
      }
    }
    if (box.childElementCount) box.prepend(element('small', 'cm-source',
      t('已编辑的单品草稿 · 未发布', 'Edited product draft · Unpublished')));
  }

  function render(container, {product, catalogId, method, assets = [], settings, onMedia}) {
    container.replaceChildren();
    if (product && Object.hasOwn(methods, method?.id)) {
      const [platform, formats, key] = methods[method.id];
      const section = {partners:'creators',incubation:'calendar',ads:'ads'}[key];
      if (section && market()==='US' && (matches(product)||product.n===26&&product.id==='demo-fieldwork') && window.FCPlanView) {
        const c = window.FCPlan.preview(product,platform==='TikTok');
        window.FCPlanView.render(container,c,section,{preview:true});
        if (section==='ads') container.prepend(element('p','cm-source',t('单品预算独立于组合预算。','Individual and shared budgets are separate.')));
        return () => {};
      }
      if (['aplus','cards'].includes(key) && market()==='US' && matches(product) &&
          window.FCPromotionMedia && window.FCPlan?.read(product,key==='cards').draft.w130?.res?.rich) {
        const display=(box,current)=>{
          const content=element('section','cm-material');
          for(const [i,frame] of current[key].entries()){
            media(content,'img',frame.src,product.name+' · '+platform+' '+(i+1));
            lines(content,frame.copy);
          }
          if(key==='cards')copy(content,current.caption);
          box.replaceChildren(content);
          onMedia?.(content,current);
        };
        return window.FCPromotionMedia.show({
          panel:container,product,tt:key==='cards',data:window.FCPromotionExamples[product.id],
          viewer:{cards:display,aplus:display},
          readError:()=>element('p','cm-empty',t('请在商品上架中检查所选图片。','Check the selected images in the listing.'))
        })||(()=>{});
      }
      const entries = formats.map(format => catalogId && Array.isArray(assets) && assets.find(a =>
        a?.productId === catalogId && a.platform === platform && a.format === format)).filter(Boolean);
      if (settings && settings.id === product.id && settings.method === method.id && settings.market === market() &&
          (settings.local || (settings.market === 'US' && matches(product)))) {
        const box = element('section', 'cm-material');
        editorContent(box, settings, platform, key);
        if (box.childElementCount) container.append(box);
      }
      const edited = container.childElementCount > 0;
      for (const entry of entries) {
        const box = element('section', 'cm-material');
        saved(box, entry, product);
        if (box.childElementCount) container.append(box);
      }
      if (edited || !entries.length) {
        const box = element('section','cm-material');
        reference(box, product, platform, key);
        if (edited && box.childElementCount) {
          const disclosure = element('details','cm-material');
          disclosure.append(element('summary','cm-reference',t('展开参考示例','Show reference example')),box);
          container.append(disclosure);
        } else if (box.childElementCount) container.append(box);
      }
    }
    if (!container.childElementCount) container.append(empty());
    const videos = container.querySelectorAll('video');
    if (product && market()==='US' && matches(product) && window.FCVideoIteration && videos.length) {
      const ctx=window.FCVideoIterationModel.sampleContext(product,method.channel,'promotion');
      for (const video of videos) window.FCVideoIteration.preview(video,ctx);
    }
    return () => {
      for (const video of videos) {
        video.pause();
        video.removeAttribute('src');
        video.load();
      }
    };
  }
  return {render, readSettings};
})();
