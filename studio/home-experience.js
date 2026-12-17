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
      play:'播放', pause:'暂停', seek:'播放进度', captions:'字幕', full:'全屏',
      error:'视频暂时无法播放', retry:'重新加载', direct:'打开视频',
      chapters:['选品','成本','商品','上架','仓储','推广','监控']
    },
    'zh-Hant': {
      enter:'進入工作台', title:'從選品到經營監控', parts:'跳轉至影片章節',
      play:'播放', pause:'暫停', seek:'播放進度', captions:'字幕', full:'全螢幕',
      error:'影片暫時無法播放', retry:'重新載入', direct:'開啟影片',
      chapters:['選品','成本','商品','上架','倉儲','推廣','監控']
    },
    en: {
      enter:'Open workspace', title:'From product research to monitoring', parts:'Jump to a video chapter',
      play:'Play', pause:'Pause', seek:'Playback position', captions:'Captions', full:'Full screen',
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
  function clock(seconds) {
    const whole = Math.floor(seconds);
    return Math.floor(whole / 60) + ':' + String(whole % 60).padStart(2,'0');
  }

  function connectTimeline(video, slider, timecode, chapters) {
    // The bundled film runs 64s. Its metadata takes precedence as soon as it arrives.
    let duration = 64;
    let requested = null;
    let preview = null;
    let activeChapter = -1;

    function draw() {
      const position = Math.min(duration, Math.max(0, preview ?? requested ?? video.currentTime ?? 0));
      const label = clock(position) + ' / ' + clock(duration);
      if (preview === null) slider.value = String(position);
      slider.style.setProperty('--played', (position / duration * 100) + '%');
      slider.setAttribute('aria-valuetext', label);
      if (timecode.textContent !== label) timecode.textContent = label;
      const index = starts.filter(time => time <= position).length - 1;
      if (index === activeChapter) return;
      if (activeChapter >= 0) chapters.children[activeChapter].setAttribute('aria-pressed','false');
      if (index >= 0) chapters.children[index].setAttribute('aria-pressed','true');
      activeChapter = index;
    }
    function canSeek(target) {
      const ranges = video.seekable;
      if (!ranges.length) return true;
      for (let i = 0; i < ranges.length; i++) {
        if (target >= ranges.start(i) && target <= ranges.end(i)) return true;
      }
      return false;
    }
    function sync() {
      if (Number.isFinite(video.duration) && video.duration > 0) duration = video.duration;
      slider.max = String(duration);
      if (requested !== null && video.readyState >= 1) {
        const target = Math.min(requested, duration);
        // A server without byte ranges may make only the downloaded portion seekable.
        if (canSeek(target)) {
          if (video.currentTime !== target) video.currentTime = target;
          if (Math.abs(video.currentTime - target) < .25) requested = null;
        }
      }
      draw();
    }
    function seek(seconds) {
      preview = null;
      requested = Math.max(0, Math.min(seconds, duration));
      video.preload = 'auto';
      sync();
    }
    slider.addEventListener('input', () => {
      preview = Number(slider.value);
      draw();
    });
    slider.addEventListener('change', () => seek(Number(slider.value)));
    // Returning the thumb to its initial value can suppress the native change event.
    for (const event of ['pointerup','keyup','lostpointercapture','blur']) {
      slider.addEventListener(event, () => { if (preview !== null) seek(preview); });
    }
    slider.addEventListener('pointercancel', () => { preview = null; draw(); });
    // Arrow keys move one second with the native range step. Home and End select the endpoints.
    for (const event of ['loadedmetadata','durationchange','progress','canplay','seeked']) {
      video.addEventListener(event,sync);
    }
    for (const event of ['timeupdate','ended']) video.addEventListener(event,draw);
    slider.max = String(duration);
    draw();
    return seek;
  }

  function makePlayer() {
    const figure = document.createElement('figure');
    figure.className = 'fc-home-film';
    figure.dataset.noI18n = '';
    figure.innerHTML = '<figcaption><h2 id="fc-home-film-title"></h2></figcaption>'
      + '<div class="fc-film-view"><video controls playsinline preload="metadata" aria-labelledby="fc-home-film-title"><track kind="captions" srclang="zh-Hans" label="简体中文"></video>'
      + '<div class="fc-film-controls" hidden><button type="button" class="fc-film-play"><svg viewBox="0 0 24 24" aria-hidden="true"><path class="play-shape" d="M7 4v16l13-8z"/><path class="pause-shape" d="M5 4h5v16H5zm9 0h5v16h-5z"/></svg></button>'
      + '<input class="fc-film-progress" type="range" min="0" step="1" value="0"><span class="fc-film-duration"></span>'
      + '<button type="button" class="fc-film-captions" aria-pressed="false">CC</button>'
      + '<button type="button" class="fc-film-full"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2" d="M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6"/></svg></button></div></div>'
      + '<p class="fc-film-error" role="status" hidden><span></span> <button type="button"></button> <a></a></p>'
      + '<nav class="fc-film-chapters"></nav>';
    const view = figure.querySelector('.fc-film-view');
    const video = view.querySelector('video');
    const controls = view.querySelector('.fc-film-controls');
    const play = controls.querySelector('.fc-film-play');
    const captions = controls.querySelector('.fc-film-captions');
    const full = controls.querySelector('.fc-film-full');
    const chapters = figure.querySelector('nav');
    const failure = figure.querySelector('.fc-film-error');

    function startPlayback() {
      video.play().catch(() => { if (video.error) failure.hidden = false; });
    }
    function togglePlayback() {
      if (video.paused || video.ended) startPlayback();
      else video.pause();
    }
    function updatePlayback() {
      const playing = !video.paused && !video.ended;
      play.dataset.playing = String(playing);
      const copy = words[locale()];
      play.setAttribute('aria-label', play.title = playing ? copy.pause : copy.play);
    }

    const seek = connectTimeline(video, controls.querySelector('input'), controls.querySelector('.fc-film-duration'), chapters);
    for (const start of starts) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed','false');
      btn.addEventListener('click', () => {
        if (video.error) video.load();
        seek(start);
        startPlayback();
      });
      chapters.append(btn);
    }

    play.addEventListener('click',togglePlayback);
    video.addEventListener('click',togglePlayback);
    for (const event of ['play','pause','ended','emptied']) video.addEventListener(event,updatePlayback);
    const track = video.querySelector('track');
    captions.hidden = !track.track;
    captions.addEventListener('click', () => {
      track.track.mode = track.track.mode === 'showing' ? 'disabled' : 'showing';
      captions.setAttribute('aria-pressed', String(track.track.mode === 'showing'));
    });

    const canEnterFullscreen = document.fullscreenEnabled && typeof view.requestFullscreen === 'function';
    const canExpand = typeof view.showPopover === 'function';
    full.hidden = !canEnterFullscreen && !canExpand && typeof video.webkitEnterFullscreen !== 'function';
    view.addEventListener('toggle',event=>{
      if (event.newState === 'closed') view.removeAttribute('popover');
    });
    full.addEventListener('click', async () => {
      if (view.hasAttribute('popover')) return view.removeAttribute('popover');
      if (document.fullscreenElement === view) return document.exitFullscreen().catch(() => {});
      // 部分 WebKit 浏览器提供视频全屏方法，但当前设备不能进入原生全屏。
      try {
        if (canEnterFullscreen) return await view.requestFullscreen();
        if (typeof video.webkitEnterFullscreen === 'function' && video.webkitSupportsFullscreen !== false) {
          return video.webkitEnterFullscreen();
        }
      } catch { /* 继续使用页内播放器 */ }
      if (canExpand && view.isConnected && !home.hidden) {
        view.popover = 'auto';
        view.showPopover();
      }
    });
    video.addEventListener('error', () => { failure.hidden = false; });
    video.addEventListener('loadedmetadata', () => { failure.hidden = true; });
    failure.querySelector('button').addEventListener('click', () => { video.load(); startPlayback(); });
    video.poster = url('poster.jpg');
    track.src = url('workflow.zh.vtt');
    video.src = url('workflow.mp4');
    failure.querySelector('a').href = video.src;
    video.controls = false;
    controls.hidden = false;
    updatePlayback();
    return figure;
  }
  function translatePlayer(figure, lang) {
    if (figure.lang === lang) return;
    const copy = words[lang];
    figure.lang = lang;
    figure.querySelector('h2').textContent = copy.title;
    const play = figure.querySelector('.fc-film-play');
    for (const [el, label] of [
      [play, play.dataset.playing === 'true' ? copy.pause : copy.play],
      [figure.querySelector('.fc-film-progress'), copy.seek],
      [figure.querySelector('.fc-film-captions'), copy.captions],
      [figure.querySelector('.fc-film-full'), copy.full]
    ]) el.setAttribute('aria-label', el.title = label);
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
      player?.querySelector('.fc-film-view')?.removeAttribute('popover');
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
