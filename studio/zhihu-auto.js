import {searchZhihu, suggestFromZhihu} from './zhihu-mcp.js';

const storageKey = product => 'flowcommerce.zhihu-research.v1/' + encodeURIComponent(product.id);
const eligible = product => product.source === 'flow' && product.demo === false && product.name?.trim();
const identity = product => JSON.stringify([product.name?.trim(), product.category?.trim()]);

export function createAutomaticZhihuResearch({
  storage,
  onChange = () => {},
  search = (key, query, signal) => searchZhihu(key, query, fetch, signal),
  suggest = (key, name, sources, signal) => suggestFromZhihu(key, name, sources, fetch, signal),
} = {}) {
  const states = new Map();
  const pending = new Map();
  let known;
  let secret = '';
  let controller = new AbortController();
  let running = false;
  let paused = false;

  function get(product) {
    if (!states.has(product.id)) {
      let state;
      try {
        const cached = JSON.parse(storage?.getItem(storageKey(product)) ?? 'null');
        if (cached?.identity === identity(product) && ['waiting', 'done'].includes(cached.status)) state = cached;
      } catch {}
      states.set(product.id, state);
    }
    const state = states.get(product.id);
    return state?.identity === identity(product) ? state : undefined;
  }

  function save(product, values) {
    const state = {...get(product), ...values, identity:identity(product)};
    states.set(product.id, state);
    if (state.status !== 'running') {
      try { storage?.setItem(storageKey(product), JSON.stringify(state)); } catch {}
    }
    onChange();
    return state;
  }

  function enqueue(product) {
    if (!eligible(product) || pending.has(product.id)) return;
    const previous = get(product);
    if (previous && previous.status !== 'waiting') return;
    pending.set(product.id, product);
    if (!previous) save(product, {status:'waiting'});
  }

  function observe(products) {
    const listed = new Map(products.map(product => [product.id, product]));
    for (const id of pending.keys()) if (!listed.has(id)) pending.delete(id);
    for (const product of products) {
      const before = known?.get(product.id);
      if (before && identity(before) !== identity(product) && get(before)) {
        pending.delete(product.id);
        enqueue(product);
      } else if ((known && !before) || get(product)?.status === 'waiting') enqueue(product);
    }
    known = listed;
    drain();
  }

  async function drain() {
    if (running || paused || !secret) return;
    running = true;
    try {
      while (!paused && secret && pending.size) {
        const [product] = pending.values();
        const {signal} = controller;
        const key = secret;
        const query = [product.name, product.category === product.name ? '' : product.category, '选购 使用']
          .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 100);
        let sources = get(product)?.sources;
        save(product, {status:'running', note:'正在自动检索知乎…'});
        try {
          sources ??= await search(key, query, signal);
          signal.throwIfAborted();
          if (pending.get(product.id) !== product) continue;
          if (sources.length) save(product, {status:'running', sources, note:'正在依据原文整理改进建议…'});
          const suggestions = sources.length ? await suggest(key, product.name, sources, signal) : [];
          signal.throwIfAborted();
          if (pending.get(product.id) !== product) continue;
          pending.delete(product.id);
          save(product, {status:'done', sources, suggestions,
            note:!sources.length ? '暂无可引用的知乎结果。' : !suggestions.length ? '已找到知乎原文，可查阅下方来源。' : ''});
        } catch (error) {
          if (pending.get(product.id) !== product) continue;
          if (signal.aborted) {
            save(product, {status:'waiting', note:''});
            continue;
          }
          if (error.code === 'authorization') secret = '';
          if (['rate_limited', 'authorization', 'network', 'upstream'].includes(error.code)) {
            paused = true;
            save(product, {status:'waiting', sources, note:error.message});
          } else {
            pending.delete(product.id);
            save(product, {status:'done', sources, suggestions:[], note:error.message});
          }
        }
      }
    } finally {
      running = false;
    }
  }

  function connect(value) {
    if (secret !== value) {
      controller.abort();
      controller = new AbortController();
    }
    secret = value;
    resume();
  }

  function resume() {
    paused = false;
    onChange();
    drain();
  }

  return {observe, get, connect, resume, get connected() { return Boolean(secret); }, get paused() { return paused; }};
}
