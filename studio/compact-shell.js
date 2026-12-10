/* Keep the global workspace controls usable on narrow screens. */
(() => {
  const style = document.createElement('link');
  style.rel = 'stylesheet';
  style.href = new URL('compact-shell.css', document.currentScript.src).href;
  document.head.append(style);
})();
