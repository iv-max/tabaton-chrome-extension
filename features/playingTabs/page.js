// The parts of the sound view that run inside a page (the page's own world): the player's
// commands, the best video of a frame, and Full tab (a video stretched edge to edge in its tab).
// A function here is sent to the page as it is, so it uses nothing outside itself. Shared by the
// panel and by the background (the button on a video starts Full tab from there).

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];


// a command for the player: seek, speed, next or previous (the page's own world, the frame that plays).
// It stays in the frame afterwards (window.__tgpMediaAct), so the speed picked on a full tab's own
// buttons holds the same way as the speed picked in the panel ('keep' only leaves it there)
function pageMedia(cmd, arg) {
  const act = (cmd, arg) => {
    if (cmd === 'keep') return true;
    const out = [];
    const walk = (r) => { for (const x of r.querySelectorAll('video, audio')) out.push(x); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
    walk(document);
    const els = out.filter((x) => x.readyState > 0);
    const m = els.sort((a, b) => ((b.paused ? 0 : 1) - (a.paused ? 0 : 1)) || ((b.duration || 0) - (a.duration || 0)))[0];
    const yt = /(^|\.)youtube\.com$/.test(location.hostname) && document.getElementById('movie_player');
    const ytOk = !!(yt && typeof yt.getCurrentTime === 'function');
    const keys = (navigator.mediaSession && navigator.mediaSession.__tgp) || {};
    const end = m && Number.isFinite(m.duration) ? m.duration : Infinity;
    if (cmd === 'seek') {
      if (ytOk) yt.seekTo(Math.max(0, yt.getCurrentTime() + arg), true);
      else if (m) m.currentTime = Math.max(0, Math.min(end, m.currentTime + arg));
    } else if (cmd === 'seekTo') {
      if (ytOk) yt.seekTo(arg, true);
      else if (m) m.currentTime = Math.max(0, Math.min(end, arg));
    } else if (cmd === 'rate') {
      const rates = ytOk && yt.getAvailablePlaybackRates ? yt.getAvailablePlaybackRates() : [];
      if (ytOk && rates.includes(arg)) yt.setPlaybackRate(arg);
      else if (m) {
        // a player that puts its own speed back (Panopto does) cannot: while the speed picked here
        // holds, the player's own setting of it is let through only when the person just pressed
        // something in the page (its speed menu), and that ends the hold. The next video of the
        // page gets the same speed.
        const H = window.__tgpRate || (window.__tgpRate = { rate: 0, touched: 0, seen: new WeakSet() });
        H.rate = arg;
        const native = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'playbackRate');
        const hold = (x) => {
          if (H.seen.has(x)) return;
          H.seen.add(x);
          try {
            Object.defineProperty(x, 'playbackRate', { configurable: true, get() { return native.get.call(this); },
              set(val) {
                if (H.rate && val !== H.rate) {
                  if (Date.now() - H.touched > 1500) return;
                  H.rate = val;   // picked in the player's own menu: that speed is the one held now
                }
                native.set.call(this, val);
              } });
          } catch (e) {}
        };
        hold(m);
        // the page's own player first, where it has a known way to set the speed (its menu then
        // shows the new speed too): Plyr, video.js, JW Player, Kaltura
        try {
          if (m.plyr) m.plyr.speed = arg;
          const vjs = window.videojs && window.videojs.getPlayers ? Object.values(window.videojs.getPlayers())
            .find((p) => p && typeof p.el === 'function' && p.el() && p.el().contains(m)) : null;
          if (vjs) vjs.playbackRate(arg);
          const jw = typeof window.jwplayer === 'function' ? window.jwplayer() : null;
          if (jw && jw.setPlaybackRate && jw.getContainer && jw.getContainer() && jw.getContainer().contains(m)) jw.setPlaybackRate(arg);
          if (window.KalturaPlayer && window.KalturaPlayer.getPlayers) for (const p of Object.values(window.KalturaPlayer.getPlayers())) if (p) p.playbackRate = arg;
        } catch (e) {}
        m.playbackRate = arg;
        if (!H.wired) {
          H.wired = true;
          // only a press on a control counts (the player's speed menu), not one on the video or
          // on an empty place: some players put their old speed back on any click
          // (a "button" as big as the video is the player's click layer, not a control)
          const CONTROL = 'button, select, input, a, li, [role=menuitem], [role=menuitemradio], [role=option], [role=button], [role=radio]';
          const touch = (e) => {
            const x = e.composedPath ? e.composedPath()[0] : e.target;
            const c = x && x.nodeType === 1 && x.tagName !== 'VIDEO' && x.closest ? x.closest(CONTROL) : null;
            if (e.type === 'keydown') {
              // the speed keys of players (< >), or Enter / space on a control (a menu item)
              if (e.key === '<' || e.key === '>' || (c && (e.key === 'Enter' || e.key === ' '))) H.touched = Date.now();
              return;
            }
            if (!c) return;
            const r = c.getBoundingClientRect();
            const layer = [...document.querySelectorAll('video')].some((v) => {
              const q = v.getBoundingClientRect();
              return q.width * q.height > 0 && r.width * r.height >= q.width * q.height * 0.5 &&
                r.left < q.right && r.right > q.left && r.top < q.bottom && r.bottom > q.top;
            });
            if (!layer) H.touched = Date.now();
          };
          addEventListener('pointerdown', touch, true);
          addEventListener('keydown', touch, true);
          document.addEventListener('play', (e) => {
            const x = e.target;
            if (!H.rate || !x || !('playbackRate' in x)) return;
            hold(x);
            if (native.get.call(x) !== H.rate) native.set.call(x, H.rate);
          }, true);
        }
      }
    } else if (cmd === 'next') {
      if (ytOk) yt.nextVideo(); else if (keys.nexttrack) keys.nexttrack({ action: 'nexttrack' }); else return false;
    } else if (cmd === 'prev') {
      if (ytOk) yt.previousVideo(); else if (keys.previoustrack) keys.previoustrack({ action: 'previoustrack' }); else return false;
    }
    return true;
  };
  window.__tgpMediaAct = act;
  return act(cmd, arg);
}

// ---- Full tab: a video player stretched edge to edge inside its own tab ----

// the best video of a frame: a playing one first, then the biggest
function pageVideoInfo() {
  const vids = [];
  const walk = (r) => { for (const v of r.querySelectorAll('video')) vids.push(v); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  const shown = vids.filter((v) => area(v) > 0);
  if (!shown.length) return null;
  return { playing: shown.some((v) => !v.paused && !v.ended), area: Math.max(...shown.map(area)) };
}

// Full tab inside the page; every frame of the tab runs this same code:
//   'arm'   gets a frame ready to stretch the frame (iframe) its video sits in, for a few seconds
//   'video' stretches this frame's player, adds our buttons (play / pause, the speed, and the one
//           that puts it back), and asks the frame around it (if any) to stretch this frame, which
//           asks the one around it, up to the top
//   'off'   puts this frame back
// speeds: the speeds the speed button offers (the panel's own list)
// What is stretched goes into the page's top layer (where Chrome draws full-screen elements and
// popovers): nothing of the page is drawn over it then, however the page stacks its own parts.
// Esc anywhere in the tab, or our button, tells the top frame, which tells every frame, so the
// whole tab goes back at once. Nothing is kept: a reload of the page also puts it back.
// split (the top frame only): the video takes the top part of the tab, that many hundredths of its
// height (below zero: a height that fits the video), and the page stays below it, scrolled by
// itself, with a line between them to drag; 0 is the whole tab. 'split' changes it on a full tab.
function pageFull(mode, speeds, words, split, force) {
  const W = window;
  const kept = W.__tgpFullEls || (W.__tgpFullEls = []);
  // What is set stays set: a player that puts its own sizes and offsets on its video again (it does
  // when the window is resized) writes over an important value too (a plain write replaces the
  // declaration, importance and all), so when something held lost its importance, everything held
  // on that element is set again (all of it, in the order it was set). A page that keeps fighting
  // for it is left alone after a while.
  const held = [W.__tgpHold || (W.__tgpHold = new Map()), W.__tgpHoldS || (W.__tgpHoldS = new Map())];
  const watch = W.__tgpWatch || (W.__tgpWatch = new MutationObserver((list) => {
    const now = Date.now();
    if (now - (W.__tgpFightAt || 0) > 1000) { W.__tgpFightAt = now; W.__tgpFights = 0; }
    for (const el of new Set(list.map((m) => m.target))) {
      // 1.5.56: once the stretched sizes are set again, the ones of the video on top go over them
      // again too (they share the height: before, the whole tab won on a page that kept writing its
      // frame's size, as Canvas does, and the video stayed in the middle of the tab)
      let again = false;
      for (const map of held) {
        const want = map.get(el);
        if (!want) continue;
        if (!again && !Object.keys(want).some((k) => el.style.getPropertyPriority(k) !== 'important')) continue;
        if (!again && ++W.__tgpFights > 300) { watch.disconnect(); return; }
        for (const [k, val] of Object.entries(want)) el.style.setProperty(k, val, 'important');
        again = true;
      }
    }
  }));
  const hold = (map, el, props) => {
    const want = map.get(el) || {};
    for (const [k, val] of Object.entries(props)) {
      el.style.setProperty(k, val, 'important');
      want[k] = val;
    }
    map.set(el, want);
    watch.observe(el, { attributes: true, attributeFilter: ['style'] });
  };
  const set = (el, props) => {
    kept.push({ el, style: el.getAttribute('style') });
    hold(held[0], el, props);
  };
  const up = (n) => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
  // Some pages (YouTube) refuse any HTML put in as a string (Trusted Types), so what is added to
  // the page is built from elements, and its styles go in through the style object / a sheet
  const NS = 'http://www.w3.org/2000/svg';
  const svg = (shapes, attrs) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    for (const [k, val] of Object.entries(attrs || {})) s.setAttribute(k, val);
    for (const sh of shapes) {
      const e = document.createElementNS(NS, sh.tag || 'path');
      for (const [k, val] of Object.entries(sh)) if (k !== 'tag') e.setAttribute(k, val);
      s.append(e);
    }
    return s;
  };
  const sheet = (root, css) => {
    try { const sh = new CSSStyleSheet(); sh.replaceSync(css); root.adoptedStyleSheets = [sh]; } catch (e) {
      const st = document.createElement('style');
      st.textContent = css;
      root.append(st);
    }
  };
  const tag = (name, cls) => { const e = document.createElement(name); if (cls) e.className = cls; return e; };
  const FILL = { position: 'fixed', inset: '0', top: '0', left: '0', right: 'auto', bottom: 'auto', width: '100vw', height: '100vh',
    'max-width': 'none', 'max-height': 'none', margin: '0', padding: '0', border: '0', 'z-index': '2147483647',
    background: '#000', transform: 'none', overflow: 'hidden', opacity: '1', visibility: 'visible' };
  // into the top layer (a page's own popover is left as it is); without it, the boxes around that
  // would trap a stretched box or draw over it are undone instead
  const lift = (el) => {
    if (typeof el.showPopover === 'function' && !el.hasAttribute('popover')) {
      try {
        el.setAttribute('popover', 'manual');
        el.showPopover();
        kept.push({ el, pop: true });
        return;
      } catch (e) { el.removeAttribute('popover'); }
    }
    for (let n = up(el); n && n !== document.documentElement; n = up(n)) {
      const cs = getComputedStyle(n);
      if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || (cs.contain && cs.contain !== 'none') ||
        cs.willChange !== 'auto' || Number(cs.opacity) < 1 || cs.isolation === 'isolate' || cs.mixBlendMode !== 'normal') {
        set(n, { transform: 'none', filter: 'none', perspective: 'none', contain: 'none', 'will-change': 'auto', opacity: '1',
          isolation: 'auto', 'mix-blend-mode': 'normal' });
      }
      if (cs.position !== 'static') set(n, { 'z-index': '2147483647' });
    }
  };
  // video on top, the page below: the stretched box gets a height, the page's body becomes the
  // part under it with its own scrolling (nothing of the page is moved, only styles, as above)
  const splitOff = () => {
    const ks = W.__tgpSplitEls;
    if (!ks) return;
    held[1].clear();
    const y = W.__tgpScroll0 != null ? W.__tgpScroll0 : (document.body ? document.body.scrollTop : 0);
    for (let i = ks.length - 1; i >= 0; i--) { const k = ks[i]; if (k.style == null) k.el.removeAttribute('style'); else k.el.style.cssText = k.style; }
    W.__tgpSplitEls = null;
    clearInterval(W.__tgpSplitWatch);
    if (W.__tgpSplitBar) { W.__tgpSplitBar.remove(); W.__tgpSplitBar = null; }
    W.__tgpSplit = 0;
    scrollTo(0, y);
  };
  // vh: the part of the tab for the video, in percent; below 0, as tall as the video is at the width
  // of the tab (whole tab when that is nearly all of it, unless `force`: the button on the video).
  // 1.5.49: in a narrow, tall window the video's box is just as tall as the video at that width, so
  // there are no black bands above and below it (a player's subtitles keep the video's size too)
  // and the page shows right under it; a height pulled by hand is kept for this tab
  const splitSet = (vh, force) => {
    const before = !!W.__tgpSplitEls;
    splitOff();
    const box = W.__tgpTopBox, root = document.documentElement, body = document.body;
    if (!vh || W !== W.top || !W.__tgpFull || !box || !box.isConnected || !body) { dispatchEvent(new Event('resize')); return 0; }
    // the page as it was before the first time, to give it back exactly
    if (!before && W.__tgpScroll0 == null) W.__tgpScroll0 = scrollY;
    // a height pulled by hand is kept for this tab (not for the site), until the page is loaded again
    if (vh < 0) {
      const fit = innerWidth * (W.__tgpRatio || 9 / 16) / innerHeight * 100;
      if (fit >= 90 && !force) { dispatchEvent(new Event('resize')); return 0; }
      vh = W.__tgpSplitUser || Math.ceil(fit);
    }
    vh = Math.max(15, Math.min(90, vh));
    const ks = (W.__tgpSplitEls = []);
    const setS = (el, props) => {
      ks.push({ el, style: el.getAttribute('style') });
      hold(held[1], el, props);
    };
    const y = scrollY;
    setS(root, { '--tgp-h': vh + 'vh', overflow: 'hidden', height: '100vh' });
    setS(body, { position: 'fixed', top: 'var(--tgp-h)', left: '0', right: '0', bottom: '0', width: 'auto', height: 'auto',
      'min-height': '0', 'max-height': 'none', overflow: 'auto' });
    setS(box, { height: 'var(--tgp-h)' });
    body.scrollTop = y;
    // the page below starts after the place the player had: that place stays empty while the video
    // is on top (on YouTube it keeps the video's height), so it is scrolled past, unless the page
    // was already further down. Only a place about the player's size counts (not a whole column).
    const slot = up(box);
    if (slot && slot !== body && slot !== root) {
      const s = slot.getBoundingClientRect(), b = body.getBoundingClientRect();
      const end = s.bottom - b.top + body.scrollTop;
      if (s.height > 0 && s.height <= (W.__tgpBoxH || innerHeight) * 1.5 + 48 && end > body.scrollTop) body.scrollTop = end;
    }
    W.__tgpSplit = vh;
    if (vh !== W.__tgpSplitLast) W.__tgpSplitDrag = 0;
    W.__tgpSplitLast = vh;
    // the video gone from the page (a "Next" that changes the page without loading it): the page
    // is given back its whole height, nothing is left on top
    W.__tgpSplitWatch = setInterval(() => { if (!box.isConnected) offEverywhere(); }, 1000);
    // the line between the two, dragged up and down
    const h = document.createElement('tabaton-split');
    const r = h.attachShadow({ mode: 'closed' });
    sheet(r, 'div{height:100%;display:grid;align-items:center;cursor:ns-resize;touch-action:none}' +
      'i{display:block;height:4px;background:rgba(128,128,128,.6)}div:hover i,div.on i{background:#8ab4f8}');
    const d = tag('div');
    d.append(tag('i'));
    r.append(d);
    h.style.cssText = 'position:fixed!important;inset:calc(var(--tgp-h) - 6px) 0 auto 0!important;width:100vw!important;height:12px!important;' +
      'margin:0!important;padding:0!important;border:0!important;background:transparent!important;overflow:visible!important;' +
      'z-index:2147483647!important;display:block!important;opacity:1!important;visibility:visible!important';
    d.onpointerdown = (e) => { e.preventDefault(); d.setPointerCapture(e.pointerId); d.classList.add('on'); };
    d.onpointermove = (e) => {
      if (!d.hasPointerCapture(e.pointerId)) return;
      const v = Math.round(Math.max(15, Math.min(90, e.clientY / innerHeight * 100)));
      if (v === W.__tgpSplit) return;
      W.__tgpSplit = W.__tgpSplitLast = v;
      W.__tgpSplitDrag = 1;
      root.style.setProperty('--tgp-h', v + 'vh', 'important');
    };
    d.onpointerup = d.onpointercancel = () => { d.classList.remove('on'); if (W.__tgpSplitDrag) W.__tgpSplitUser = W.__tgpSplit; dispatchEvent(new Event('resize')); };
    root.append(h);
    try { h.setAttribute('popover', 'manual'); h.showPopover(); } catch (e) { h.removeAttribute('popover'); }
    W.__tgpSplitBar = h;
    dispatchEvent(new Event('resize'));
    // the page may set its player's boxes again when it hears the resize: look again after it has,
    // and if the video's box is not at the top left of the tab, move it there
    const level = () => {
      if (W.__tgpSplitEls !== ks || !box.isConnected) return;
      const q = box.getBoundingClientRect();
      const dy = Math.round(q.top), dx = Math.round(q.left);
      if (Math.abs(dy) > 1 || Math.abs(dx) > 1) {
        const cur = getComputedStyle(box);
        setS(box, { top: (parseFloat(cur.top) || 0) - dy + 'px', left: (parseFloat(cur.left) || 0) - dx + 'px' });
      }
    };
    requestAnimationFrame(() => requestAnimationFrame(level));
    setTimeout(level, 250);
    return vh;
  };
  W.__tgpSplitSet = splitSet;
  const restore = () => {
    splitOff();
    held[0].clear();
    watch.disconnect();
    W.__tgpScroll0 = null;
    W.__tgpSplitDrag = 0;
    W.__tgpWantSplit = 0;
    W.__tgpTopBox = null;
    for (let i = kept.length - 1; i >= 0; i--) {
      const k = kept[i];
      if (k.pop) {
        try { if (k.el.matches(':popover-open')) k.el.hidePopover(); } catch (e) {}
        k.el.removeAttribute('popover');
      } else if (k.style == null) k.el.removeAttribute('style');
      else k.el.style.cssText = k.style;
    }
    kept.length = 0;
    if (W.__tgpExit) {
      W.__tgpExit.remove();
      W.__tgpExit = null;
      removeEventListener('pointermove', W.__tgpExitMove, true);
      if (W.__tgpExitUnwatch) W.__tgpExitUnwatch();
      W.__tgpExitUnwatch = null;
    }
    const was = W.__tgpFull;
    W.__tgpFull = false;
    if (was) dispatchEvent(new Event('resize'));
  };
  // the word goes to the top frame, which passes it to every frame
  const offEverywhere = () => {
    restore();
    try { W.top.postMessage({ tabaton: 'full-off' }, '*'); } catch (e) {}
  };
  const askParent = () => { if (W !== W.top) try { W.parent.postMessage({ tabaton: 'full-frame', ratio: W.__tgpRatio || 0 }, '*'); } catch (e) {} };
  W.__tgpFullOff = restore;
  W.__tgpFullEsc = offEverywhere;
  W.__tgpFullFrame = (f) => {
    set(f, FILL);
    set(document.documentElement, { overflow: 'hidden' });
    lift(f);
    W.__tgpFull = true;
    W.__tgpTopBox = f;
    if (W === W.top && W.__tgpWantSplit) splitSet(W.__tgpWantSplit);
    askParent();
  };
  if (!W.__tgpFullWired) {
    W.__tgpFullWired = true;
    addEventListener('message', (e) => {
      const m = e.data;
      if (!m || typeof m !== 'object' || typeof m.tabaton !== 'string') return;
      if (m.tabaton === 'full-off') {
        W.__tgpFullOff();
        for (let i = 0; i < frames.length; i++) try { frames[i].postMessage({ tabaton: 'full-off' }, '*'); } catch (err) {}
      } else if (m.tabaton === 'full-split') {
        // the button on the video: the top part of the tab, or the whole of it again
        if (W === W.top && W.__tgpFull) {
          W.__tgpSplitSet(W.__tgpSplit ? 0 : (W.__tgpSplitLast || -1), true);
          W.__tgpSplitPick = (W.__tgpSplitPick || 0) + 1;   // the panel keeps this way for the next Full tab
        }
      } else if (m.tabaton === 'full-frame' && (W.__tgpArmed || 0) > Date.now()) {
        const f = [...document.querySelectorAll('iframe, frame')].find((x) => x.contentWindow === e.source);
        if (m.ratio > 0) W.__tgpRatio = m.ratio;
        if (f) W.__tgpFullFrame(f);
      }
    });
    addEventListener('keydown', (e) => {
      if (e.key !== 'Escape' || !W.__tgpFull) return;
      e.stopPropagation();
      W.__tgpFullEsc();
    }, true);
  }

  if (mode === 'off') { restore(); return false; }
  if (mode === 'arm') { W.__tgpArmed = Date.now() + 8000; W.__tgpWantSplit = W === W.top ? split || 0 : 0; return true; }
  if (mode === 'split') return W === W.top && W.__tgpFull ? splitSet(split || 0, force) : 0;
  if (W.__tgpFull) return true;
  const vids = [];
  const walk = (r) => { for (const v of r.querySelectorAll('video')) vids.push(v); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  // the one the button on a video was pressed on, else a playing one, else the biggest
  const picked = vids.find((x) => x.hasAttribute('data-tgp-pick'));
  for (const x of vids) x.removeAttribute('data-tgp-pick');
  const v = picked && area(picked) > 0 ? picked
    : vids.filter((x) => area(x) > 0).sort((a, b) => ((b.paused ? 0 : 1) - (a.paused ? 0 : 1)) || (area(b) - area(a)))[0];
  if (!v) return false;
  // the player: the highest box around the video that is still about its size, so the player's
  // own buttons, drawn over the video, come along. On YouTube it is the player's own box: the boxes
  // around it are about the video's size too in a wide window, but they hold the title, the
  // description and the comments as well, and one of them keeps the video's place with a padding
  // as tall as the video (stretched, it pushed the video down by that much)
  const r = v.getBoundingClientRect();
  W.__tgpBoxH = r.height;
  let box = (v.closest && v.closest('.html5-video-player')) || v;
  if (box === v) {
    for (let p = up(v); p && p !== document.body && p !== document.documentElement; p = up(p)) {
      const q = p.getBoundingClientRect();
      if (q.width > r.width * 1.15 + 24 || q.height > r.height * 1.35 + 48) break;
      box = p;
    }
  }
  set(box, FILL);
  // the page behind gives up its scroll bar while the video fills the tab
  set(document.documentElement, { overflow: 'hidden' });
  // (a player that places its video by itself, with an offset of its own, is put back at the corner)
  for (let n = v; n && n !== box; n = up(n)) set(n, { width: '100%', height: '100%', 'max-width': 'none', 'max-height': 'none', top: '0', left: '0' });
  set(v, { 'object-fit': 'contain' });
  W.__tgpRatio = v.videoWidth > 0 && v.videoHeight > 0 ? v.videoHeight / v.videoWidth : 9 / 16;
  lift(box);
  W.__tgpFull = true;
  W.__tgpTopBox = box;

  // our buttons, top right: play / pause, the speed, top part / whole tab, and the one that puts the video back; shown
  // while the pointer moves, gone a moment after it stops; their own little world, so the page's
  // styles cannot touch them, and in the top layer after the player. A page that has no buttons of
  // its own over the video (a course's player, say) can be paused and sped up right there.
  const host = document.createElement('tabaton-exit');
  const root = host.attachShadow({ mode: 'closed' });
  const PLAY = [{ d: 'M8 5.5v13l10.5-6.5z', fill: 'currentColor', stroke: 'none' }];
  const PAUSE = [{ d: 'M7 5h3.6v14H7zM13.4 5H17v14h-3.6z', fill: 'currentColor', stroke: 'none' }];
  const LINES = { fill: 'none', stroke: 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round' };
  sheet(root, '.bar{display:flex;gap:6px;opacity:0;transition:opacity .25s}' +
    '.bar.on,.bar:hover,.bar:focus-within{opacity:1}' +
    'button,select{all:initial;box-sizing:border-box;height:36px;border-radius:8px;cursor:pointer;' +
    'background:rgba(0,0,0,.55);color:#fff;font:600 14px/36px system-ui,sans-serif}' +
    'button{width:36px;display:grid;place-items:center}select{padding:0 10px;text-align:center}' +
    'button:hover,select:hover{background:rgba(0,0,0,.75)}option{color:#000;background:#fff}' +
    'button:focus-visible,select:focus-visible{outline:2px solid #fff}svg{width:20px;height:20px;display:block}');
  const bar = tag('div', 'bar');
  const pp = tag('button', 'pp');
  const sp = tag('select');
  const half = tag('button', 'half');
  const btn = tag('button', 'out');
  for (const b of [pp, half, btn]) b.type = 'button';
  // the video in the top part of the tab, or in the whole of it: a tab with an arrow up and one down
  half.append(svg([{ tag: 'rect', x: '4', y: '3', width: '16', height: '18', rx: '2' }, { d: 'M12 7.5v9M9.5 10 12 7.5l2.5 2.5M9.5 14 12 16.5l2.5-2.5' }], LINES));
  btn.append(svg([{ d: 'M8 3v5H3M16 3v5h5M8 21v-5H3M16 21v-5h5' }], LINES));
  btn.title = (words || {}).out || '';
  btn.setAttribute('aria-label', btn.title);
  sp.title = (words || {}).speed || '';
  sp.setAttribute('aria-label', sp.title);
  bar.append(pp, sp, half, btn);
  root.append(bar);
  host.style.cssText = 'position:fixed!important;inset:12px 12px auto auto!important;width:auto!important;height:36px!important;' +
    'margin:0!important;padding:0!important;border:0!important;background:transparent!important;overflow:visible!important;' +
    'z-index:2147483647!important;display:block!important;opacity:1!important;visibility:visible!important';
  btn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); offEverywhere(); };
  half.title = (words || {}).split || '';
  half.setAttribute('aria-label', half.title);
  half.onclick = (e) => { e.preventDefault(); e.stopPropagation(); try { W.top.postMessage({ tabaton: 'full-split' }, '*'); } catch (err) {} };
  // the video the buttons act on: the one playing in the stretched box (a player may put a new video
  // in after a moment, an advert first, say), else the one picked, while it is still on the page
  const vidsIn = () => { const l = [...box.querySelectorAll('video')]; if (box.tagName === 'VIDEO') l.push(box); return l; };
  const cur = () => {
    const l = vidsIn();
    return l.find((x) => !x.paused && !x.ended) || (v.isConnected ? v : l[0] || v);
  };
  // play / pause: the stretched video itself
  const showPlay = () => {
    const c = cur();
    const on = !c.paused && !c.ended;
    pp.replaceChildren(svg(on ? PAUSE : PLAY));
    pp.title = on ? (words || {}).pause || '' : (words || {}).play || '';
    pp.setAttribute('aria-label', pp.title);
  };
  pp.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const c = cur();
    if (c.paused || c.ended) { const p = c.play(); if (p && p.catch) p.catch(() => {}); } else c.pause();
  };
  // the speed: through the same command as the panel's speed, so a player that puts its own speed
  // back keeps this one too (the press on our button is not taken for the player's own menu)
  const showRate = () => {
    const now = Math.round(cur().playbackRate * 100) / 100;
    const list = [...new Set([...(speeds && speeds.length ? speeds : [1]), now])].sort((a, b) => a - b);
    sp.replaceChildren(...list.map((r) => { const o = document.createElement('option'); o.value = String(r); o.textContent = r + '×'; return o; }));
    sp.value = String(now);
  };
  sp.onchange = (e) => {
    e.stopPropagation();
    const r = Number(sp.value);
    if (W.__tgpRate) W.__tgpRate.touched = 0;
    if (typeof W.__tgpMediaAct === 'function') W.__tgpMediaAct('rate', r); else cur().playbackRate = r;
    if (W.__tgpRate) W.__tgpRate.touched = 0;
  };
  for (const ev of ['click', 'pointerdown', 'keydown']) sp.addEventListener(ev, (e) => e.stopPropagation());
  showPlay();
  showRate();
  // what the video does by itself (it starts on its own, the site sets its speed, a new video comes
  // in) is heard on the page as a whole, so the buttons show it; a new video's shape, in the top
  // part of the tab, sets the height of the video's part again (unless pulled by hand)
  const seen = (e) => {
    const x = e.target;
    if (!x || x.tagName !== 'VIDEO' || !(x === v || box.contains(x))) return;
    if (e.type === 'loadedmetadata' && x.videoWidth > 0 && x.videoHeight > 0 && x === cur()) {
      const ratio = x.videoHeight / x.videoWidth;
      if (Math.abs(ratio - (W.__tgpRatio || 0)) > 0.01) {
        W.__tgpRatio = ratio;
        askParent();
        if (W === W.top && W.__tgpSplit && !W.__tgpSplitUser) splitSet(-1, true);
      }
    }
    showPlay();
    showRate();
  };
  const evs = ['play', 'playing', 'pause', 'ended', 'ratechange', 'loadedmetadata', 'emptied'];
  for (const ev of evs) document.addEventListener(ev, seen, true);
  // and once more a moment after it is set up (a player that starts by itself a little later)
  for (const ms of [400, 1500]) setTimeout(() => { if (W.__tgpExit === host) { showPlay(); showRate(); } }, ms);
  // the browser's own full screen (the player's ⛶, or F): our buttons step aside until it is over
  const fs = () => host.style.setProperty('display', document.fullscreenElement || document.webkitFullscreenElement ? 'none' : 'block', 'important');
  document.addEventListener('fullscreenchange', fs);
  document.addEventListener('webkitfullscreenchange', fs);
  W.__tgpExitUnwatch = () => {
    for (const ev of evs) document.removeEventListener(ev, seen, true);
    document.removeEventListener('fullscreenchange', fs);
    document.removeEventListener('webkitfullscreenchange', fs);
  };
  let hideAt = 0;
  W.__tgpExitMove = () => {
    if (!bar.classList.contains('on')) { showPlay(); showRate(); }
    bar.classList.add('on');
    const at = (hideAt = Date.now() + 2500);
    setTimeout(() => { if (hideAt === at) bar.classList.remove('on'); }, 2600);
  };
  addEventListener('pointermove', W.__tgpExitMove, true);
  document.documentElement.append(host);
  try { host.setAttribute('popover', 'manual'); host.showPopover(); } catch (e) { host.removeAttribute('popover'); }
  W.__tgpExit = host;

  askParent();
  if (W === W.top && split) splitSet(split); else dispatchEvent(new Event('resize'));
  return true;
}
