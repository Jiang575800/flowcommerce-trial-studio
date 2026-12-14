// US listing fields. Keep plain strings and string[] compatible with existing Studio drafts.
(() => {
  'use strict';

  const limits = {
    amazon: {min: 1, max: 75, highlight: 125, points: 5},
    tiktok: {min: 25, max: 200, words: 30, points: 3}
  };
  // Category overrides belong to a platform and market, never to the UI language.
  function rules(platform, category, overrides = {}) {
    return {...limits[platform], ...overrides[platform]?.US?.[category]};
  }
  const characters = value => Array.from(value || '').length;
  const words = value => (value?.match(/[A-Za-z]+(?:['’-][A-Za-z]+)*/g) || []).length;

  function measure(key, value, rule) {
    const english = key === 'desc';
    const count = english ? words(value) : characters(value);
    const min = english ? rule.words : key === 'title' ? rule.min : 0;
    const max = english ? undefined : key === 'title' ? rule.max : rule.highlight;
    const short = count < min || (key === 'title' && !value.trim());
    const over = count > max;
    return {count, min, max, short, over, near: !over && count >= max * 0.9};
  }

  // The promotion workspace can be opened before Studio's larger data file.
  // Keep the original catalog strings for reading old, unversioned summaries.
  const catalog = new Map();
  function register(asin, profiles) {
    const product = window.FCproducts?.find(p => p.original === asin);
    const brief = window.FCbrief?.[product?.id];
    if (!product || !brief || catalog.has(asin)) return;
    const previous = {};
    for (const [platform, profile] of Object.entries(profiles)) {
      previous[platform] = brief[platform];
      brief[platform] = structuredClone(profile.copy);
    }
    catalog.set(asin, {id:product.id, profiles, previous});
    bind(window.FCsampleData?.art?.items);
  }

  function bind(items = []) {
    for (const item of items) {
      const entry = catalog.get(item.asin);
      if (entry) item.copyDefaults = entry.profiles;
    }
  }

  function handoff(product, platform, saved) {
    const entry = catalog.get(product.original);
    const profile = entry?.profiles[platform];
    if (!profile || entry.id !== product.id || (saved.copyRevision ?? 0) >= profile.revision) return saved;
    const updated = {...saved};
    upgradeFields(updated, entry.previous[platform], profile.copy);
    return updated;
  }

  function defaults(item, platform) {
    const tt = platform === 'tiktok';
    const profile = item.copyDefaults?.[platform];
    return {
      copy: structuredClone(profile?.copy || (tt ? item.tt : item.am)),
      prompt: profile?.prompt ?? item.prompts[Number(tt)][0]
    };
  }

  // Only replace recognized old defaults. A saved blank, reordered or shortened
  // list and any additional merchant fields survive a revision.
  function upgrade(work, item, platform) {
    const profile = item.copyDefaults?.[platform];
    if (!profile) return false;
    const tt = platform === 'tiktok';
    const copyRevision = work.copyRevision ?? 0;
    const promptRevision = profile.promptRevision ?? profile.revision;
    const updatePrompt = (work.copyPromptRevision ?? copyRevision) < promptRevision;
    if (updatePrompt) {
      // Requirements can change without reopening any saved buyer-facing fields.
      const previous = item.prompts[Number(tt)];
      const migrate = value => {
        if (!value) return value;
        if (previous[0] && value.includes(previous[0])) return value.replace(previous[0], () => profile.prompt);
        for (const [source, replacement] of profile.legacyPromptParts || []) {
          if (previous[0].includes(source)) value = value.replace(source, () => replacement);
        }
        return value || profile.prompt;
      };
      work.p ??= [...previous];
      work.ran ??= {};
      work.p[0] = migrate(work.p[0]) ?? profile.prompt;
      if (work.ran[2] != null) work.ran[2] = migrate(work.ran[2]);
      work.copyPromptRevision = promptRevision;
    }
    if (copyRevision >= profile.revision) return updatePrompt;
    if (work.res.copy) upgradeFields(work.res.copy, tt ? item.tt : item.am, profile.copy);
    work.copyRevision = profile.revision;
    return true;
  }

  function upgradeFields(saved, previous, next) {
    for (const key of ['title', 'highlight', 'desc', 'keywords']) {
      if (key in next && (saved[key] == null || saved[key] === previous?.[key])) saved[key] = next[key];
    }
    saved.bullets = saved.bullets?.map((text, i) =>
      text === previous?.bullets?.[i] ? next.bullets[i] ?? text : text) ?? [...next.bullets];
  }

  function present(copy) {
    return Boolean(copy && [copy.title, copy.desc, copy.highlight, copy.keywords,
      ...(copy.bullets || [])].some(value => value?.trim()));
  }

  function compactTitle(title, max) {
    const head = title.split(/,\s+|\s+[–—|]\s+/)[0];
    if (characters(head) >= 25 && head !== title && characters(head) <= max) return head;
    const noun = head.split(/\s+(?:with|for|featuring)\s+/i)[0];
    if (characters(noun) >= 20 && characters(noun) <= max) return noun;
    const points = Array.from(head);
    if (points.length <= max) return head;
    const part = points.slice(0, max).join('').trimEnd();
    const boundary = part.lastIndexOf(' ');
    return boundary > 0 && points[max] !== ' ' && points[max - 1] !== ' ' ? part.slice(0, boundary) : part;
  }

  function adapt(item, platform, prompt, current) {
    const base = defaults(item, platform);
    // An explicitly empty record stays blank until the merchant requests a proposal.
    return revise(present(current) ? current : base.copy, platform, prompt.replace(base.prompt, '').trim(), {
      max:rules(platform, item.cat, item.copyRules).max,
      intro:item.features?.[0]?.[1], specs:item.facts?.join(' · ')
    });
  }

  function lead(desc, line) {
    if (!line || desc.startsWith(line)) return desc;
    // Reuse a complete sentence already present in the description.
    const i = desc.indexOf(line);
    if (i >= 0 && (i === 0 || /\s/.test(desc[i - 1])) && (!desc[i + line.length] || /\s/.test(desc[i + line.length]))) {
      const before = desc.slice(0,i), after = desc.slice(i + line.length);
      desc = before.trimEnd() + (before.endsWith('\n') ? '\n\n' : ' ') + after.trimStart();
    } else if (i >= 0) return desc;
    return [line,desc.trim()].filter(Boolean).join('\n\n');
  }

  function revise(copy, platform, q, {max = limits.amazon.max, intro, specs} = {}) {
    const out = structuredClone(copy);
    if (platform === 'amazon') {
      if (/精简标题|短标题|标题短|简短标题|标题精简|标题再短|shorten (?:the )?title/i.test(q))
        out.title = compactTitle(out.title, max);
      if (/只留三条|3条|三条卖点|只要三|keep (?:only )?(?:three|3) (?:bullets|points)/i.test(q))
        out.bullets = out.bullets.slice(0, 3);
      if (/描述简短|缩短描述|精简描述|一句话描述|shorten (?:the )?description/i.test(q))
        out.desc = out.desc.split(/(?<=[.!?])\s+|\n/)[0];
    } else {
      if (/用途优先|场景开头|(?:uses?|usage) first/i.test(q)) out.desc = lead(out.desc,intro);
      if (/规格放在开头|规格优先|规格前置|specifications first/i.test(q)) out.desc = lead(out.desc,specs);
    }
    const title = q.match(/(?:题目|标题(?:改成|改为|写成|用|写|设为|换成)?|change (?:the )?title to)\s*[：:为]?\s*[「“"《‘]([^」”"》’\n]+)[」”"》’]/i);
    const first = q.match(/(?:第一条|首条卖点|change (?:the )?first bullet to)(?:改成|写成|改为)?[：: ]*[「“"](.+?)[」”"]/i);
    if (title) out.title = title[1];
    if (first) out.bullets[0] = first[1];
    return out;
  }

  function exportText(copy, platform) {
    const tt = platform === 'tiktok';
    return [copy.title, ...(tt || !copy.highlight ? [] : ['', 'Item Highlights', copy.highlight]),
      '', tt ? 'Product Highlights' : 'About This Item', ...copy.bullets.filter(text => text.trim()).map(text => '• ' + text),
      '', 'Product Description', copy.desc, '', tt ? 'Search Keywords (seller reference)' : 'Search Terms',
      copy.keywords].join('\n');
  }

  window.FCListingCopy = Object.freeze({rules, measure, register, bind, handoff, defaults, upgrade, present, adapt, revise, exportText});
})();
