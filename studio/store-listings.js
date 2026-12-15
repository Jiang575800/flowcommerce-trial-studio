/* 上架记录只保存店铺、平台和商品的关系，不改写选品资料、平台草稿或仓库账。 */
(() => {
  'use strict';
  const prefix = 'fc.demo.listings.v2.';
  const stores = {A:'Maple & Loom', B:'Pawberry Co.'};
  const platforms = {amazon:'Amazon', tiktok:'TikTok Shop'};
  const initial = {A:['FC-02','FC-04'], B:['FC-08']};
  const app = () => window.Integration;
  const text = (zh, en) => window.UII18n?.locale === 'en' ? en :
    window.UII18n?.locale === 'zh-Hant' ? window.UII18n.toT(zh) : zh;
  const keys = Object.keys(stores).flatMap(store => Object.keys(platforms).map(channel => store + '.' + channel));
  function read(key) {
    try { return window.localStorage.getItem(prefix + key); } catch { return null; }
  }
  function write(key, value) {
    try { window.localStorage.setItem(prefix + key, value); return true; }
    catch {
      app()?.notify(text('浏览器未能保存店铺记录，请检查可用空间和存储权限。','Unable to save store records. Check storage and permissions.'));
      return false;
    }
  }
  const views = [...keys, ...Object.keys(stores).map(key => key + '.all')];
  const saved = read('active');
  let [active, channel] = views.includes(saved) ? saved.split('.') : ['A','amazon'];
  let changingScope = false;
  const editorPlatform = () => channel === 'all' ? 'amazon' : channel;
  const storeKey = () => active;
  const platform = () => channel;
  const scopeKey = () => active + '.' + channel;
  const label = (key = active) => stores[key];
  const platformName = (code = channel) => code === 'all' ? text('全部平台','All platforms') : platforms[code];
  const currentStore = () => label();
  const memory = new Map();
  function ids(key) {
    if (memory.has(key)) return memory.get(key);
    const value = read(key);
    let values;
    if (value == null) {
      const [store, site] = key.split('.');
      const seed = site === 'amazon' ? initial[store] : [];
      values = (window.FCproducts || []).filter(p => seed.includes(p.sku)).map(p => 'flow:' + p.id);
    } else {
      try { values = JSON.parse(value); } catch { return new Set(); }
      if (!Array.isArray(values) || !values.every(id => typeof id === 'string')) return new Set();
    }
    const set = new Set(values);
    memory.set(key, set);
    return set;
  }
  const onPlatforms = (id, key = active) => Object.keys(platforms).filter(site => ids(key + '.' + site).has(id));
  const isListed = (id, site = channel) => site === 'all' ? onPlatforms(id).length > 0
    : Object.hasOwn(platforms,site) && ids(active + '.' + site).has(id);
  function listedProducts(catalog = app()?.catalog() || [], key = active, site = channel) {
    return catalog.flatMap(p => {
      const listingPlatforms = onPlatforms(p.id,key).filter(code => site === 'all' || site === code);
      if (!listingPlatforms.length) return [];
      return [{...p, store:label(key), storeKey:key, listingPlatforms, scopeKey:key + '.' + site,
        listingPlatform:listingPlatforms.length === 1 ? listingPlatforms[0] : null}];
    });
  }
  const allListings = (catalog, key = active) => listedProducts(catalog,key,'all');
  const directory = () => Object.keys(stores).map(key => ({key, count:allListings(undefined,key).length}));
  const forRoute = (route, catalog) => route === 'catalog' ? allListings(catalog) :
    route === 'monitor' ? listedProducts(catalog) : catalog;
  function render() {
    const bar = document.getElementById('fc-current-store');
    if (!bar || !app()) return;
    const route = app().route;
    bar.hidden = !['catalog','fc-listing','monitor','stores'].includes(route);
    if (bar.hidden) return;
    if (!bar.children.length) {
      const names = document.createElement('select');
      names.id = 'fc-store-select';
      for (const key of Object.keys(stores)) names.add(new Option(stores[key],key));
      names.addEventListener('change', () => { if (!switchStore(names.value)) names.value = active; });
      bar.append(names);
      for (const code of ['all', ...Object.keys(platforms)]) {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.fcPlatform = code;
        button.textContent = platformName(code);
        button.addEventListener('click', () => switchPlatform(code));
        bar.append(button);
      }
    }
    const select = bar.querySelector('select');
    select.setAttribute('aria-label',text('当前店铺','Current store'));
    select.value = active;
    for (const button of bar.querySelectorAll('button')) {
      button.hidden = route !== 'monitor';
      button.textContent = platformName(button.dataset.fcPlatform);
      button.setAttribute('aria-pressed',String(button.dataset.fcPlatform === channel));
    }
  }
  function changed(next) {
    const api = app();
    render();
    if (!api) return;
    document.dispatchEvent(new CustomEvent('fc-store-listings-change', {detail:{key:active, platform:channel, scopeKey:scopeKey()}}));
    if (next) api.show(next, next === 'catalog' ? 'flow' : api.engine);
  }
  function switchScope(store, site, route) {
    if (!Object.hasOwn(stores,store) || (site !== 'all' && !Object.hasOwn(platforms,site))) return false;
    if (app()?.bridge.a.current().locked) {
      app().notify(text('视频正在导出，请稍后再切换。','Wait for the video export to finish.'));
      return false;
    }
    const key = store + '.' + site;
    if (key !== scopeKey() && !write('active',key)) return false;
    active = store;
    channel = site;
    changingScope = true;
    try { changed(route); } finally { changingScope = false; }
    return true;
  }
  const switchStore = (key, route = app()?.route) => switchScope(key,channel,route);
  const switchPlatform = (site, route = app()?.route) => site === channel || switchScope(active,site,route);
  function setListed(id, listed, key = scopeKey()) {
    if (!keys.includes(key) || !key.startsWith(active + '.') || typeof listed !== 'boolean' || !app()?.catalog().some(item => item.id === id)) return false;
    const current = ids(key);
    if (!memory.has(key)) {
      app().notify(text('店铺记录无法读取，原数据已保留。','Store records could not be read. Original data was kept.'));
      return false;
    }
    const next = new Set(current);
    if (next.has(id) === listed) return true;
    if (listed) next.add(id);
    else next.delete(id);
    if (!write(key, JSON.stringify([...next]))) return false;
    memory.set(key, next);
    changed(['catalog','stores','monitor'].includes(app().route) ? app().route : null);
    return true;
  }
  function actionTitle(id) {
    return isListed(id) ? text('已上架 · 配置投流','Listed · Set up campaign') : text('登记上架状态','Record listing status');
  }
  function listAndPromote(id, key) {
    const api = app();
    if (api.route !== 'fc-listing' || id !== api.current()?.id || api.bridge.a.current().locked || key !== scopeKey()) return;
    const wasListed = isListed(id);
    if (!setListed(id, true, key)) return;
    api.bridge.b.draft().productIds = [api.current().flowId];
    api.show('work','trial');
    const where = label() + ' · ' + platformName();
    if (!wasListed) api.notify(text('已登记 ' + where + ' 的上架状态，仅更新本工作台。', 'Recorded listing status for ' + where + ' in this workspace only.'));
  }
  for (const event of ['integration-route-change','flow-basic-ready','ui-language-change']) document.addEventListener(event,render);
  window.addEventListener('storage', event => {
    if (!event.key?.startsWith(prefix)) return;
    const key = event.key.slice(prefix.length);
    if (!keys.includes(key)) return;
    memory.delete(key);
    if (!app() || app().bridge.a.current().locked) return;
    if (key.startsWith(active + '.') || app().route === 'stores') {
      const route = app().route;
      changed(['catalog','monitor','stores','fc-listing'].includes(route) ? route : null);
    }
  });
  window.FCStoreListings = Object.freeze({currentStore, storeKey, platform, scopeKey, label, platformName,
    directory, listedProducts, allListings, onPlatforms, isListed, forRoute, switchStore, switchPlatform, setListed,
    get changingScope(){return changingScope;}, editorPlatform,
    actionTitle, listAndPromote, text});
})();
