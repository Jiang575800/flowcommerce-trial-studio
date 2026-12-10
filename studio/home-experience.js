/* Keep the original home navigation and product actions; use the research route for workspace entry. */
(() => {
  'use strict';
  const assets = new URL('./', document.currentScript.src);
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('home-experience.css', assets).href;
  document.head.append(style);

  const words = {
    'zh-Hans': {
      enter:'进入工作台', title:'从选品到经营监控', parts:'跳转到视频章节',
      error:'视频暂时无法播放', retry:'重新加载', direct:'打开视频',
      chapters:['选品','成本','商品','上架','仓储','推广','监控']
    },
    'zh-Hant': {
      enter:'進入工作台', title:'從選品到經營監控', parts:'跳轉至影片章節',
      error:'影片暫時無法播放', retry:'重新載入', direct:'開啟影片',
      chapters:['選品','成本','商品','上架','倉儲','推廣','監控']
    },
    en: {
      enter:'Open workspace', title:'From product research to monitoring', parts:'Jump to a video chapter',
      error:'The video could not be played', retry:'Reload', direct:'Open video',
      chapters:['Research','Costs','Catalog','Listing','Stock','Promotion','Monitor']
    }
  };
  const starts = [4,13,23,30,40,47,54];
  const url = name => new URL('tutorial/' + name, assets).href;
  function locale() {
    const value = window.UII18n?.locale || document.documentElement.lang || 'zh-Hans';
    if (value.startsWith('en')) return 'en';
    return /Hant|TW|HK/i.test(value) ? 'zh-Hant' : 'zh-Hans';
  }
  let player;
  let home;
  function makePlayer() {
    const figure = document.createElement('figure');
    figure.className = 'fc-home-film';
    figure.dataset.noI18n = '';
    figure.innerHTML = '<figcaption><h2 id="fc-home-film-title"></h2><span class="fc-film-duration"></span></figcaption>'
      + '<video controls playsinline preload="none" aria-labelledby="fc-home-film-title"><track kind="captions" srclang="zh-Hans" label="简体中文"></video>'
      + '<p class="fc-film-error" role="status" hidden><span></span> <button type="button"></button> <a></a></p>'
      + '<nav class="fc-film-chapters"></nav>';
    const video = figure.querySelector('video');
    video.poster = url('poster.jpg');
    video.src = url('workflow.mp4');
    video.querySelector('track').src = url('workflow.zh.vtt');
    const chapters = figure.querySelector('nav');
    const failure = figure.querySelector('.fc-film-error');
    failure.querySelector('a').href = video.src;
    function updateChapter() {
      const active = starts.findLastIndex(time => video.currentTime >= time);
      for (const [i, btn] of Array.from(chapters.children).entries()) {
        btn.setAttribute('aria-pressed', String(i === active));
      }
    }
    starts.forEach(start => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed','false');
      btn.addEventListener('click', () => {
        if (video.error) video.load();
        // Seeking before metadata is available sets the media element's default playback start position.
        video.currentTime = start;
        video.play().catch(() => {});
        updateChapter();
      });
      chapters.append(btn);
    });
    video.addEventListener('timeupdate',updateChapter);
    video.addEventListener('seeked',updateChapter);
    video.addEventListener('error', () => {failure.hidden=false;});
    video.addEventListener('loadedmetadata', () => {
      failure.hidden = true;
      const seconds = Math.round(video.duration);
      if (Number.isFinite(seconds)) figure.querySelector('.fc-film-duration').textContent =
        Math.floor(seconds/60) + ':' + String(seconds%60).padStart(2,'0');
    });
    failure.querySelector('button').addEventListener('click', () => {
      video.load();
      video.play().catch(() => {});
    });
    return figure;
  }
  function translatePlayer(figure, lang) {
    if (figure.lang === lang) return;
    const copy = words[lang];
    figure.lang = lang;
    figure.querySelector('h2').textContent = copy.title;
    const nav = figure.querySelector('nav');
    nav.setAttribute('aria-label',copy.parts);
    Array.from(nav.children).forEach((b,i) => {
      b.textContent = copy.chapters[i];
      b.title = '0:' + String(starts[i]).padStart(2,'0') + ' · ' + copy.chapters[i];
    });
    figure.querySelector('.fc-film-error span').textContent = copy.error;
    figure.querySelector('.fc-film-error button').textContent = copy.retry;
    figure.querySelector('.fc-film-error a').textContent = copy.direct;
  }
  function render() {
    const headerEntry = document.querySelector('.site-header .showcase-nav button.primary[data-route]');
    if (headerEntry) headerEntry.dataset.route = 'research';
    if (!home || home.hidden || (window.Integration && window.Integration.route !== 'home')) {
      const video = player?.querySelector('video');
      if (video && !video.paused) video.pause();
      return;
    }
    const hero = home.querySelector('#welcome .v2-hero-copy') || home.querySelector('.intro-hero .hero-copy');
    if (!hero) return;
    const lang = locale();
    const entry = hero.querySelector('[data-route=research]');
    const actions = hero.querySelector('.actions');
    if (entry && actions) {
      if (!actions.contains(entry)) {
        const sample = actions.querySelector('[data-demo]');
        if (sample) {
          sample.className = 'text-link';
          entry.replaceWith(sample);
        }
        entry.className = 'primary';
        actions.prepend(entry);
      }
      entry.dataset.noI18n = '';
      if (entry.textContent !== words[lang].enter) entry.textContent = words[lang].enter;
    }
    const explore = home.querySelector('.faq-intro button[data-route=work]');
    if (explore) explore.dataset.route = 'research';
    const start = home.querySelector('.closing button[data-next]');
    if (start) {
      start.removeAttribute('data-next');
      start.dataset.route = 'research';
    }
    if (!player) player=makePlayer();
    if (player.parentElement !== hero) hero.append(player);
    translatePlayer(player,lang);
  }
  function init() {
    const target = document.getElementById('home');
    if (target && target !== home) {
      home = target;
      // Native home sections are replaced when tabs change. Reuse the same player when they do.
      new MutationObserver(render).observe(home, {childList:true});
    }
    render();
  }
  for (const event of ['DOMContentLoaded','flow-basic-ready','integration-route-change','ui-language-change']) {
    document.addEventListener(event,init);
  }
  init();
})();
