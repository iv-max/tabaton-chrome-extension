// A small button on a big video, there while the pointer is over it: it fills the tab with that
// video (Full tab, the same as the one in the sound view). It runs in every frame, in the
// extension's own world, and is put on the pages only while Settings › Full tab button on videos
// is on (bg.js). It listens to the pointer entering an element and to the page going full screen
// (the button steps aside then); nothing else watches the page. What it sends goes to the background, which does the stretching.
(() => {
  if (window.__tgpHover) return;
  window.__tgpHover = true;
  const tx = (key) => chrome.i18n.getMessage(key);
  let host = null, vid = null, quiet = 0;

  // a lesson's video, not a preview, a decoration or an ad: big, not a loop, not a short silent clip
  const big = (v) => {
    const r = v.getBoundingClientRect();
    if (r.width < 280 || r.height < 150 || v.loop || (v.muted && v.autoplay)) return false;
    return !(v.duration > 0 && v.duration < 30);
  };
  const inside = (e, r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
  const videoAt = (e) => {
    for (const n of e.composedPath ? e.composedPath() : []) if (n && n.tagName === 'VIDEO') return n;
    let n = e.target;
    for (let i = 0; n && n.nodeType === 1 && i < 8; i++, n = n.parentElement) {
      for (const v of n.querySelectorAll('video')) if (inside(e, v.getBoundingClientRect())) return v;
    }
    return null;
  };

  const build = () => {
    const h = document.createElement('tabaton-fullbtn');
    const root = h.attachShadow({ mode: 'closed' });
    const css = new CSSStyleSheet();
    css.replaceSync('button{all:initial;box-sizing:border-box;width:34px;height:34px;border-radius:8px;cursor:pointer;display:grid;' +
      'place-items:center;background:rgba(0,0,0,.55);color:#fff}button:hover{background:rgba(0,0,0,.78)}' +
      'button:focus-visible{outline:2px solid #fff}svg{width:20px;height:20px;display:block}');
    root.adoptedStyleSheets = [css];
    const b = document.createElement('button');
    b.type = 'button';
    b.title = tx('videobtn_title');
    b.setAttribute('aria-label', b.title);
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 16 16');
    const p = document.createElementNS(NS, 'path');
    p.setAttribute('d', 'M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10');
    for (const [k, val] of Object.entries({ fill: 'none', stroke: 'currentColor', 'stroke-width': '1.6', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) p.setAttribute(k, val);
    s.append(p);
    b.append(s);
    root.append(b);
    h.style.cssText = 'position:fixed!important;width:34px!important;height:34px!important;margin:0!important;padding:0!important;border:0!important;' +
      'background:transparent!important;z-index:2147483647!important;display:block!important;opacity:1!important;visibility:visible!important';
    b.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      // the one the pointer is on is the one that is stretched
      if (vid) vid.setAttribute('data-tgp-pick', '1');
      hide();
      quiet = Date.now() + 3000;
      chrome.runtime.sendMessage({ type: 'fullFromVideo' }).catch(() => {});
    };
    return h;
  };
  const place = (r) => {
    host.style.setProperty('top', Math.max(r.top, 0) + 8 + 'px', 'important');
    host.style.setProperty('left', Math.min(r.right, innerWidth) - 42 + 'px', 'important');
  };
  const hide = () => {
    if (host) host.remove();
    removeEventListener('scroll', hide, true);
    vid = null;
  };
  const show = (v) => {
    // already full: its own buttons are there
    if (document.documentElement.querySelector('tabaton-exit')) return;
    vid = v;
    if (!host) host = build();
    place(v.getBoundingClientRect());
    if (!host.isConnected) document.documentElement.append(host);
    addEventListener('scroll', hide, { capture: true, passive: true, once: true });
  };
  // the browser's own full screen (the player's ⛶, or F): the button goes at once, and comes back
  // on the next hover after it is over
  const fsOn = () => document.fullscreenElement || document.webkitFullscreenElement;
  const fsChange = () => { if (fsOn()) hide(); };
  document.addEventListener('fullscreenchange', fsChange);
  document.addEventListener('webkitfullscreenchange', fsChange);
  document.addEventListener('mouseover', (e) => {
    // (the video grows under the pointer for a moment after the press: no new button then)
    if (fsOn() || Date.now() < quiet) { if (vid && fsOn()) hide(); return; }
    if (host && e.target === host) return;
    if (vid && vid.isConnected) {
      const r = vid.getBoundingClientRect();
      if (inside(e, r)) { place(r); return; }
    }
    const v = videoAt(e);
    if (v && big(v)) show(v); else if (vid) hide();
  }, { capture: true, passive: true });
})();
