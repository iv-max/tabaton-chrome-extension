// Playing Tabs (♪): a view of only the tabs that play sound or hold paused audio or video.
//
// Each tab shows play/pause and × at all times, the four corners of Full tab while the pointer is
// on it, and a thin line of how far its player is. Its fold button opens the player (previous,
// back 10 s, the time, forward 10 s, next, speed) and Volume, set through the player itself. A
// tab whose sound was changed from the default gets a pulsing note instead of the arrow, and the
// ♪ button pulses in the normal view, so changed tabs are easy to find. The settings are kept by
// the background (playingTabs/bg.js).
//
// Playing Tabs Plus (solo, the ducker, Always show) and audio routing (Bypass, balance, device)
// plug into this view through soundHook(); it never calls them by name, so each can be left out:
//   rowMarks(t, st) → nodes after a tab's name · rowButtons(t, st) → after play, before ×
//   underRow(t, st) → right under a tab's name (Show video) · playerExtra(t) → in the player's row,
//     between its buttons and the speed
//   controls(t, st) → rows of an open tab, after Volume · folded(t, st) → rows under a folded tab
//   opened() as the view opens · state(fresh) after the stored state changed
//   paint() with the ♪ button · changed() → true while something differs from the default
//   barText() → a message for the bar at the bottom · foot() → more for the bottom line

const SOUND_DEFAULTS = { volume: 100, balance: 0, device: '', bypass: true, ducker: false, dim: 3, autopause: false };
const SOUND_POLL_MS = 2500;

const ICON_NOTE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 12.3V3.7l7-1.5v8.5" fill="none" stroke="currentColor" ' +
  'stroke-width="1.5" stroke-linejoin="round"/><ellipse cx="4.4" cy="12.4" rx="2" ry="1.6" fill="currentColor"/>' +
  '<ellipse cx="11.4" cy="10.8" rx="2" ry="1.6" fill="currentColor"/></svg>';
const ICON_SPLIT = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="2.5" y="2.5" width="11" height="11" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/>' +
  '<path d="M3 3h10v5.5H3z" fill="currentColor"/></svg>';
const ICON_FULL = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" ' +
  'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_PREV = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3.5 3v10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M13 3.2v9.6L5.6 8z" fill="currentColor"/></svg>';
const ICON_NEXT = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12.5 3v10" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/><path d="M3 3.2v9.6L10.4 8z" fill="currentColor"/></svg>';
// a round arrow with 10 in it, back or forward, like a video player's
const tenIcon = (back) => '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="' + (back
  ? 'M3.3 5.6A5.6 5.6 0 1 1 2.6 9.4' : 'M12.7 5.6A5.6 5.6 0 1 0 13.4 9.4') + '" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>' +
  '<path d="' + (back ? 'M3.6 2.4 3.2 5.8l3.3.2' : 'M12.4 2.4l.4 3.4-3.3.2') + '" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>' +
  '<text x="8" y="10.9" text-anchor="middle" font-size="6.2" font-weight="700" font-family="system-ui, sans-serif" fill="currentColor">10</text></svg>';
const ICON_BACK10 = tenIcon(true);
const ICON_FWD10 = tenIcon(false);
const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.8 8z" fill="currentColor"/></svg>';
const ICON_MUTED = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2 6h2.6L8 3v10L4.6 10H2z" fill="currentColor"/><path d="M10.2 6l4 4M14.2 6l-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 3h2.6v10H4.5zM8.9 3h2.6v10H8.9z" fill="currentColor"/></svg>';
const ICON_CHEV = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.4 2.6 7.8 6 4.4 9.4" fill="none" stroke="currentColor" ' +
  'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const HINTS = {
  fold: tx('sound_sound_settings_of_this_tab_a'),
  play: tx('sound_play_or_pause_the_audio_or'),
  full: tx('sound_full_tab_the_video_fills_its'),
  close: tx('sound_close_this_tab'),
  volume: tx('sound_volume_of_this_tab_the_players'),
  volumeNone: tx('sound_this_page_plays_sound_without_a'),
  position: tx('sound_time_played_of_the_whole_to'),
  live: tx('sound_a_live_stream_it_has_no'),
  controls: tx('sound_previous_back_10_seconds_the_time'),
  speed: tx('sound_playback_speed_of_this_tabs_player'),
  playAll: tx('sound_pause_everything_that_plays_press_again')
};

const EMPTY_SOUND = () => ({ tabs: {}, bypassAll: false, routedBefore: [], solo: [], held: {} });
const sound = { found: {}, ready: false, state: EMPTY_SOUND(), polling: false, touched: new Map(),
  open: new Set(), timer: null, notice: null, deepBefore: false };

const soundHooks = {};
function soundHook(name, fn) { (soundHooks[name] ||= []).push(fn); }
const callSound = (name, ...args) => (soundHooks[name] || []).map((fn) => fn(...args));
// the nodes the sockets hand back, in order, empty ones left out
const soundNodes = (name, ...args) => callSound(name, ...args).flat().filter(Boolean);

const soundOf = (id) => ({ ...SOUND_DEFAULTS, ...(sound.state.tabs[id] || {}) });
const isChanged = (s) => s.volume !== 100 || s.balance !== 0 || !!s.device || s.bypass === false || !!s.routed || !!s.ducker || !!s.autopause;
const sameSound = (a, b) => {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of keys) if (JSON.stringify((a || {})[k]) !== JSON.stringify((b || {})[k])) return false;
  return true;
};

// a change here that ↶ can take back (with Undo / Redo in the build): the sound view's own history
const soundUndo = (undoLabel, redoLabel, undo, redo) => undoStep('sound', { undoLabel, redoLabel, undo, redo });

// ---- run inside the page, in every frame ----

// (these run inside the page; a player that keeps its audio or video inside its own shadow
// DOM is looked into too, and the list of such players is only redone when the page changes)
function soundProbe() {
  const media = () => {
    const out = [...document.querySelectorAll('video, audio')];
    if (out.length) return out;
    const c = window.__tgpHosts, n = document.getElementsByTagName('*').length;
    const hosts = c && c.n === n ? c.h : (window.__tgpHosts = { n, h: [...document.querySelectorAll('*')].filter((e) => e.shadowRoot) }).h;
    const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
    for (const h of hosts) if (h.shadowRoot) walk(h.shadowRoot);
    return out;
  };
  const all = media();
  let els = all.filter((m) => m.readyState > 0 && (m.currentTime > 0 || !m.paused));
  // nothing played yet: a player that is ready to (a big video in view, long enough when its
  // length is known; no looping or silent decoration) counts too, shown as paused
  if (!els.length) {
    els = all.filter((m) => {
      if (m.tagName !== 'VIDEO' || m.loop || (m.muted && m.autoplay)) return false;
      if (m.readyState > 0 ? !(m.duration >= 20) : !(m.currentSrc || m.poster || m.querySelector('source'))) return false;
      const r = m.getBoundingClientRect();
      return r.width >= 200 && r.height >= 110 && r.bottom > 0 && r.right > 0;
    });
  }
  if (!els.length) return window.__tgpFull ? { playing: false, video: true, full: true, quiet: true } : null;
  // the one that matters: a playing one first, then the longest
  const m = els.slice().sort((a, b) => ((b.paused ? 0 : 1) - (a.paused ? 0 : 1)) || ((b.duration || 0) - (a.duration || 0)))[0];
  // YouTube is asked through its own player; other pages answer through their media keys, if any
  const yt = /(^|\.)youtube\.com$/.test(location.hostname) && document.getElementById('movie_player');
  const ytOk = !!(yt && typeof yt.getCurrentTime === 'function');
  const keys = (navigator.mediaSession && navigator.mediaSession.__tgp) || {};
  let t = m.currentTime, d = m.duration, vol = Math.round(m.volume * 100), live = !Number.isFinite(m.duration);
  if (ytOk) {
    try {
      t = yt.getCurrentTime(); d = yt.getDuration(); vol = yt.isMuted() ? 0 : yt.getVolume();
      const vd = yt.getVideoData && yt.getVideoData();
      live = !!(vd && vd.isLive);
    } catch (e) { /* the player is busy */ }
  }
  let playlist = false;
  try { playlist = ytOk && !!(yt.getPlaylist && yt.getPlaylist()); } catch (e) { /* no playlist */ }
  return { playing: els.some((x) => !x.paused && !x.ended), video: els.some((x) => x.tagName === 'VIDEO'), full: !!window.__tgpFull,
    info: { t, d: Number.isFinite(d) ? d : 0, live, rate: m.playbackRate, vol, paused: m.paused, now: Date.now() },
    caps: { seek: !live && (ytOk || Number.isFinite(m.duration)), next: ytOk || !!keys.nexttrack,
      prev: (ytOk && playlist) || !!keys.previoustrack, yt: ytOk } };
}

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
function pageFull(mode, speeds, words, split) {
  const W = window;
  const kept = W.__tgpFullEls || (W.__tgpFullEls = []);
  const set = (el, props) => {
    kept.push({ el, style: el.getAttribute('style') });
    for (const [k, val] of Object.entries(props)) el.style.setProperty(k, val, 'important');
  };
  const up = (n) => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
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
    const y = document.body ? document.body.scrollTop : 0;
    for (let i = ks.length - 1; i >= 0; i--) { const k = ks[i]; if (k.style == null) k.el.removeAttribute('style'); else k.el.setAttribute('style', k.style); }
    W.__tgpSplitEls = null;
    clearInterval(W.__tgpSplitWatch);
    if (W.__tgpSplitBar) { W.__tgpSplitBar.remove(); W.__tgpSplitBar = null; }
    W.__tgpSplit = 0;
    scrollTo(0, y);
  };
  const splitSet = (vh) => {
    splitOff();
    const box = W.__tgpTopBox, root = document.documentElement, body = document.body;
    if (!vh || W !== W.top || !W.__tgpFull || !box || !box.isConnected || !body) { dispatchEvent(new Event('resize')); return 0; }
    if (vh < 0) vh = Math.round(Math.max(25, Math.min(70, innerWidth * 9 / 16 / innerHeight * 100)));
    vh = Math.max(15, Math.min(88, vh));
    const ks = (W.__tgpSplitEls = []);
    const setS = (el, props) => {
      ks.push({ el, style: el.getAttribute('style') });
      for (const [k, val] of Object.entries(props)) el.style.setProperty(k, val, 'important');
    };
    const y = scrollY;
    setS(root, { '--tgp-h': vh + 'vh', overflow: 'hidden', height: '100vh' });
    setS(body, { position: 'fixed', top: 'var(--tgp-h)', left: '0', right: '0', bottom: '0', width: 'auto', height: 'auto',
      'min-height': '0', 'max-height': 'none', overflow: 'auto' });
    setS(box, { height: 'var(--tgp-h)' });
    body.scrollTop = y;
    W.__tgpSplit = W.__tgpSplitLast = vh;
    // the video gone from the page (a "Next" that changes the page without loading it): the page
    // is given back its whole height, nothing is left on top
    W.__tgpSplitWatch = setInterval(() => { if (!box.isConnected) offEverywhere(); }, 1000);
    // the line between the two, dragged up and down
    const h = document.createElement('tabaton-split');
    const r = h.attachShadow({ mode: 'closed' });
    r.innerHTML = '<style>div{height:100%;display:grid;align-items:center;cursor:ns-resize;touch-action:none}' +
      'i{display:block;height:4px;background:rgba(128,128,128,.6)}div:hover i,div.on i{background:#8ab4f8}</style><div><i></i></div>';
    h.setAttribute('style', 'position:fixed!important;inset:calc(var(--tgp-h) - 6px) 0 auto 0!important;width:100vw!important;height:12px!important;' +
      'margin:0!important;padding:0!important;border:0!important;background:transparent!important;overflow:visible!important;' +
      'z-index:2147483647!important;display:block!important;opacity:1!important;visibility:visible!important');
    const d = r.querySelector('div');
    d.onpointerdown = (e) => { e.preventDefault(); d.setPointerCapture(e.pointerId); d.classList.add('on'); };
    d.onpointermove = (e) => {
      if (!d.hasPointerCapture(e.pointerId)) return;
      const v = Math.round(Math.max(15, Math.min(88, e.clientY / innerHeight * 100)));
      if (v === W.__tgpSplit) return;
      W.__tgpSplit = W.__tgpSplitLast = v;
      root.style.setProperty('--tgp-h', v + 'vh', 'important');
    };
    d.onpointerup = d.onpointercancel = () => { d.classList.remove('on'); dispatchEvent(new Event('resize')); };
    root.append(h);
    try { h.setAttribute('popover', 'manual'); h.showPopover(); } catch (e) { h.removeAttribute('popover'); }
    W.__tgpSplitBar = h;
    dispatchEvent(new Event('resize'));
    return vh;
  };
  W.__tgpSplitSet = splitSet;
  const restore = () => {
    splitOff();
    W.__tgpWantSplit = 0;
    W.__tgpTopBox = null;
    for (let i = kept.length - 1; i >= 0; i--) {
      const k = kept[i];
      if (k.pop) {
        try { if (k.el.matches(':popover-open')) k.el.hidePopover(); } catch (e) {}
        k.el.removeAttribute('popover');
      } else if (k.style == null) k.el.removeAttribute('style');
      else k.el.setAttribute('style', k.style);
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
  const askParent = () => { if (W !== W.top) try { W.parent.postMessage({ tabaton: 'full-frame' }, '*'); } catch (e) {} };
  W.__tgpFullOff = restore;
  W.__tgpFullEsc = offEverywhere;
  W.__tgpFullFrame = (f) => {
    set(f, FILL);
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
        if (W === W.top && W.__tgpFull) W.__tgpSplitSet(W.__tgpSplit ? 0 : (W.__tgpSplitLast || -1));
      } else if (m.tabaton === 'full-frame' && (W.__tgpArmed || 0) > Date.now()) {
        const f = [...document.querySelectorAll('iframe, frame')].find((x) => x.contentWindow === e.source);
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
  if (mode === 'split') return W === W.top && W.__tgpFull ? splitSet(split || 0) : 0;
  if (W.__tgpFull) return true;
  const vids = [];
  const walk = (r) => { for (const v of r.querySelectorAll('video')) vids.push(v); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  const v = vids.filter((x) => area(x) > 0).sort((a, b) => ((b.paused ? 0 : 1) - (a.paused ? 0 : 1)) || (area(b) - area(a)))[0];
  if (!v) return false;
  // the player: the highest box around the video that is still about its size, so the player's
  // own buttons, drawn over the video, come along
  const r = v.getBoundingClientRect();
  let box = v;
  for (let p = up(v); p && p !== document.body && p !== document.documentElement; p = up(p)) {
    const q = p.getBoundingClientRect();
    if (q.width > r.width * 1.15 + 24 || q.height > r.height * 1.35 + 48) break;
    box = p;
  }
  set(box, FILL);
  for (let n = v; n && n !== box; n = up(n)) set(n, { width: '100%', height: '100%', 'max-width': 'none', 'max-height': 'none' });
  set(v, { 'object-fit': 'contain' });
  lift(box);
  W.__tgpFull = true;
  W.__tgpTopBox = box;

  // our buttons, top right: play / pause, the speed, top part / whole tab, and the one that puts the video back; shown
  // while the pointer moves, gone a moment after it stops; their own little world, so the page's
  // styles cannot touch them, and in the top layer after the player. A page that has no buttons of
  // its own over the video (a course's player, say) can be paused and sped up right there.
  const host = document.createElement('tabaton-exit');
  const root = host.attachShadow({ mode: 'closed' });
  const ICON = { play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M7 5h3.6v14H7zM13.4 5H17v14h-3.6z" fill="currentColor" stroke="none"/>' };
  root.innerHTML = '<style>.bar{display:flex;gap:6px;opacity:0;transition:opacity .25s}' +
    '.bar.on,.bar:hover,.bar:focus-within{opacity:1}' +
    'button,select{all:initial;box-sizing:border-box;height:36px;border-radius:8px;cursor:pointer;' +
    'background:rgba(0,0,0,.55);color:#fff;font:600 14px/36px system-ui,sans-serif}' +
    'button{width:36px;display:grid;place-items:center}select{padding:0 10px;text-align:center}' +
    'button:hover,select:hover{background:rgba(0,0,0,.75)}option{color:#000;background:#fff}' +
    'button:focus-visible,select:focus-visible{outline:2px solid #fff}svg{width:20px;height:20px;display:block}</style>' +
    '<div class="bar"><button type="button" class="pp"></button><select title="Playback speed" aria-label="Playback speed"></select>' +
    '<button type="button" class="half"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round">' +
    '<rect x="4" y="4" width="16" height="16" rx="2"/><path d="M4 13h16"/><path d="M5 5h14v7H5z" fill="currentColor" stroke="none"/></svg></button>' +
    '<button type="button" class="out" title="Put the video back (Esc)" aria-label="Put the video back"><svg viewBox="0 0 24 24" fill="none" ' +
    'stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v5H3M16 3v5h5M8 21v-5H3M16 21v-5h5"/></svg></button></div>';
  host.setAttribute('style', 'position:fixed!important;inset:12px 12px auto auto!important;width:auto!important;height:36px!important;' +
    'margin:0!important;padding:0!important;border:0!important;background:transparent!important;overflow:visible!important;' +
    'z-index:2147483647!important;display:block!important;opacity:1!important;visibility:visible!important');
  const bar = root.querySelector('.bar');
  const btn = root.querySelector('.out');
  btn.onclick = (e) => { e.preventDefault(); e.stopPropagation(); offEverywhere(); };
  const half = root.querySelector('.half');
  half.title = (words || {}).split || '';
  half.setAttribute('aria-label', half.title);
  half.onclick = (e) => { e.preventDefault(); e.stopPropagation(); try { W.top.postMessage({ tabaton: 'full-split' }, '*'); } catch (err) {} };
  // play / pause: the stretched video itself
  const pp = root.querySelector('.pp');
  const showPlay = () => {
    const on = !v.paused && !v.ended;
    pp.innerHTML = '<svg viewBox="0 0 24 24">' + (on ? ICON.pause : ICON.play) + '</svg>';
    pp.title = on ? (words || {}).pause || '' : (words || {}).play || '';
    pp.setAttribute('aria-label', pp.title);
  };
  pp.onclick = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (v.paused || v.ended) { const p = v.play(); if (p && p.catch) p.catch(() => {}); } else v.pause();
  };
  // the speed: through the same command as the panel's speed, so a player that puts its own speed
  // back keeps this one too (the press on our button is not taken for the player's own menu)
  const sp = root.querySelector('select');
  const showRate = () => {
    const now = Math.round(v.playbackRate * 100) / 100;
    const list = [...new Set([...(speeds && speeds.length ? speeds : [1]), now])].sort((a, b) => a - b);
    sp.replaceChildren(...list.map((r) => { const o = document.createElement('option'); o.value = String(r); o.textContent = r + '×'; return o; }));
    sp.value = String(now);
  };
  sp.onchange = (e) => {
    e.stopPropagation();
    const r = Number(sp.value);
    if (W.__tgpRate) W.__tgpRate.touched = 0;
    if (typeof W.__tgpMediaAct === 'function') W.__tgpMediaAct('rate', r); else v.playbackRate = r;
    if (W.__tgpRate) W.__tgpRate.touched = 0;
  };
  for (const ev of ['click', 'pointerdown', 'keydown']) sp.addEventListener(ev, (e) => e.stopPropagation());
  showPlay();
  showRate();
  const evs = [['play', showPlay], ['pause', showPlay], ['ended', showPlay], ['ratechange', showRate]];
  for (const [ev, fn] of evs) v.addEventListener(ev, fn);
  W.__tgpExitUnwatch = () => { for (const [ev, fn] of evs) v.removeEventListener(ev, fn); };
  let hideAt = 0;
  W.__tgpExitMove = () => {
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

async function fullTab(t, on) {
  if (!on) await visitPage({ tabId: t.id, allFrames: true }, pageFull, ['off'], 2500, 'MAIN');
  else {
    const res = await visitPage({ tabId: t.id, allFrames: true }, pageVideoInfo, [], 2500, 'MAIN');
    const best = res.filter((r) => r && r.result)
      .sort((a, b) => (b.result.playing - a.result.playing) || (b.result.area - a.result.area))[0];
    if (!best) { note(tx('sound_no_video_to_stretch_on_this')); return; }
    // a video inside frames: every frame gets ready to stretch the one that holds it
    const split = fullSplit.on ? fullSplit.h[hostOf(t)] || -1 : 0;
    if (best.frameId !== 0) await visitPage({ tabId: t.id, allFrames: true }, pageFull, ['arm', null, null, split], 2500, 'MAIN');
    // the player's commands stay in its frame first, for the speed button on the video
    await visitPage({ tabId: t.id, frameIds: [best.frameId] }, pageMedia, ['keep'], 2500, 'MAIN').catch(() => {});
    await visitPage({ tabId: t.id, frameIds: [best.frameId] }, pageFull, ['video', SPEEDS, { pause: tx('sound_pause'), play: tx('sound_play'), split: tx('sound_full_split_tip') }, split], 2500, 'MAIN');
    split ? splitTabs.set(t.id, split) : splitTabs.delete(t.id);
  }
  if (!on) splitTabs.delete(t.id);
  sound.touched.set(t.id, Date.now());
  sound.found[t.id] = { ...(sound.found[t.id] || { media: true, playing: false }), video: true, full: on };
  on ? fullTabs.add(t.id) : fullTabs.delete(t.id);
  saveFullTabs();
  render();
}

// ---- a full tab seen from the tab list too: its four corners at the end of its row, black,
// as long as the video fills the tab; a press puts the video back. The tabs are remembered for
// the session and looked at again (only those, a quick look) when the list refreshes, since Esc
// in the tab or a reload of the page puts the video back by itself ----
const fullTabs = new Set();
const saveFullTabs = () => chrome.storage.session.set({ fullTabs: [...fullTabs] }).catch(() => {});
chrome.storage.session.get('fullTabs').then(({ fullTabs: ids }) => {
  for (const id of ids || []) fullTabs.add(id);
  if (fullTabs.size && data) render();
}).catch(() => {});
// video on top, the page below: the way last used (for the next Full tab) and the height picked
// on each site; which full tabs are that way now (the height, in hundredths of the tab's)
const fullSplit = { on: false, h: {} };
const splitTabs = new Map();
chrome.storage.local.get('fullSplit').then(({ fullSplit: s }) => { if (s && s.h) Object.assign(fullSplit, s); }).catch(() => {});
const hostOf = (t) => { try { return new URL(t.url).hostname; } catch (e) { return ''; } };
function splitSeen(id, vh) {
  if ((splitTabs.get(id) || 0) === vh) return false;
  vh ? splitTabs.set(id, vh) : splitTabs.delete(id);
  fullSplit.on = !!vh;
  const host = hostOf(data.tabById[id] || {});
  if (vh > 0 && host) {
    delete fullSplit.h[host];
    fullSplit.h[host] = vh;
    const all = Object.keys(fullSplit.h);
    if (all.length > 60) delete fullSplit.h[all[0]];
  }
  chrome.storage.local.set({ fullSplit }).catch(() => {});
  return true;
}
async function splitTab(t) {
  const on = !splitTabs.get(t.id);
  const res = await visitPage({ tabId: t.id, frameIds: [0] }, pageFull, ['split', null, null, on ? fullSplit.h[hostOf(t)] || -1 : 0], 2500, 'MAIN');
  splitSeen(t.id, (res[0] && res[0].result) || 0);
  render();
}
const pageIsFull = () => (window.__tgpFull ? (window === window.top && window.__tgpSplit) || true : false);
let fullChecking = false;
async function checkFullTabs() {
  if (fullChecking || !fullTabs.size) return;
  fullChecking = true;
  let changed = false;
  try {
    for (const id of [...fullTabs]) {
      let full = false, vh = 0;
      try {
        const res = await visitPage({ tabId: id, allFrames: true }, pageIsFull, [], 1500, 'MAIN');
        full = res.some((r) => r && r.result);
        const top = res.find((r) => r && r.frameId === 0);
        vh = top && typeof top.result === 'number' ? top.result : 0;
      } catch (e) { full = false; }
      if (!full) { fullTabs.delete(id); splitTabs.delete(id); changed = true; }
      else if (splitSeen(id, vh)) changed = true;
    }
  } finally { fullChecking = false; }
  if (changed) { saveFullTabs(); render(); }
}
hook('tabEnd', (t) => {
  if (!fullTabs.has(t.id)) return null;
  const b = el('button', 'tabfull');
  b.type = 'button';
  b.innerHTML = ICON_FULL;
  b.title = tx('sound_full_tab_is_on_press_to');
  b.setAttribute('aria-label', tx('sound_put_the_video_back_from_full'));
  b.onclick = (e) => { e.stopPropagation(); run(() => fullTab(t, false)); };
  return b;
});
hook('refreshed', checkFullTabs);
// a video put back from the page itself (Esc, our button in its corner) shows here within a few
// seconds; only while some tab is full, and only those tabs are looked at
setInterval(() => { if (fullTabs.size && !document.hidden) checkFullTabs(); }, 3000);
function soundToggle(play) {
  const media = () => {
    const out = [...document.querySelectorAll('video, audio')];
    if (out.length) return out;
    const c = window.__tgpHosts, n = document.getElementsByTagName('*').length;
    const hosts = c && c.n === n ? c.h : (window.__tgpHosts = { n, h: [...document.querySelectorAll('*')].filter((e) => e.shadowRoot) }).h;
    const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
    for (const h of hosts) if (h.shadowRoot) walk(h.shadowRoot);
    return out;
  };
  const all = media();
  const els = all.filter((m) => m.readyState > 0);
  if (play) {
    // nothing played yet: the lesson's video (big, not a loop), not a decoration next to it
    const ready = (m) => { if (m.tagName !== 'VIDEO' || m.loop) return false; const r = m.getBoundingClientRect(); return r.width >= 200 && r.height >= 110; };
    const last = window.__tgpPaused && window.__tgpPaused.isConnected ? window.__tgpPaused
      : els.find((m) => m.currentTime > 0) || all.find(ready) || els[0];
    if (!last) return false;
    let pressed = false;
    const big = () => {
      // it would not start by itself: the player's own big play button is pressed (once)
      if (pressed) return;
      pressed = true;
      let box = last.parentElement;
      for (let i = 0; box && i < 4 && !box.querySelector('button, [role=button]'); i++) box = box.parentElement;
      const b = box && box.querySelector('.vjs-big-play-button, .plyr__control--overlaid, [class*="big-play" i], [class*="play-button" i], [class*="playbutton" i], button[aria-label^="Play" i], button[title^="Play" i]');
      if (b && last.paused) b.click();
    };
    const p = last.play();
    if (p && p.catch) p.catch(() => big());
    if (!last.currentSrc && !last.querySelector('source')) big();
    return true;
  }
  let any = false;
  for (const m of els) if (!m.paused) { window.__tgpPaused = m; m.pause(); any = true; }
  return any;
}

// ---- finding the tabs with sound ----

async function pollSound() {
  if (!ui.audio || document.hidden || sound.polling) return;
  sound.polling = true;
  try { await lookForSound(); } finally { sound.polling = false; }
}
async function lookForSound() {
  const started = Date.now();
  const tabs = await chrome.tabs.query({});
  const found = {};
  const web = tabs.filter((t) => !t.discarded && /^(https?|file):/.test(t.url || ''));
  for (let i = 0; i < web.length; i += 8) {
    await Promise.all(web.slice(i, i + 8).map(async (t) => {
      try {
        const res = await visitPage({ tabId: t.id, allFrames: true }, soundProbe, [], 2500, 'MAIN');
        const hits = res.filter((r) => r && r.result).map((r) => ({ ...r.result, frame: r.frameId }));
        if (hits.length) {
          const best = hits.filter((h) => h.info).sort((a, b) => (b.playing - a.playing) || ((b.info.d || 0) - (a.info.d || 0)))[0];
          found[t.id] = { media: hits.some((h) => !h.quiet), playing: hits.some((h) => h.playing),
            video: hits.some((h) => h.video), full: hits.some((h) => h.full),
            info: best ? { ...best.info, at: best.info.now || Date.now() } : null, caps: best ? best.caps : null, frame: best ? best.frame : 0 };
        }
      } catch (e) { /* a page Chrome keeps to itself */ }
    }));
  }
  for (const t of tabs) {
    if (found[t.id]) continue;
    // sound without an audio or video element (a game, some players), or a tab set up here
    if (t.audible) found[t.id] = { media: false, playing: true };
    else if (isChanged(soundOf(t.id))) found[t.id] = { media: false, playing: false };
  }
  // a tab played or paused here while the look went on keeps what is known now, not what the
  // look saw before
  for (const [id, at] of sound.touched) {
    if (at < started) { sound.touched.delete(id); continue; }
    if (sound.found[id]) found[id] = sound.found[id];
  }
  // the list is drawn again only when what it shows changes; the time and the progress move by
  // themselves in place (soundTick)
  const shape = (all) => JSON.stringify(Object.entries(all).map(([id, x]) => [id, x.media, x.playing, x.video, x.full,
    x.caps, x.info ? [x.info.live, x.info.d > 0, x.info.rate] : null]));
  const was = shape(sound.found);
  sound.found = found;
  const first = !sound.ready;
  sound.ready = true;
  if (first || shape(found) !== was) redrawSoon();
  else soundTick();
}

function startSoundPoll() {
  stopSoundPoll();
  if (!ui.audio || document.hidden) return;
  pollSound();
  sound.timer = setInterval(pollSound, SOUND_POLL_MS);
}
function stopSoundPoll() { clearInterval(sound.timer); sound.timer = null; }

// ---- the view ----

function setSoundView(on) {
  // one feature view at a time: the others close
  if (on) callHooks('viewOpening', 'sound');
  ui.audio = on;
  noteView(on ? 'sound' : 'tabs');
  document.body.classList.toggle('audioview', on);
  $('soundBtn').setAttribute('aria-pressed', String(on));
  $('soundBtn').title = on ? tx('sound_back_to_all_tabs') : tx('sound_sound_tabs_that_play_or_hold');
  // search here always looks at page text too, among these tabs only
  if (on) { sound.deepBefore = ui.deep; ui.deep = true; sound.ready = false; sound.found = {}; callSound('opened'); }
  else { ui.deep = sound.deepBefore; sound.notice = null; }
  scheduleScan();
  if (on) { startSoundPoll(); startSoundTicker(); } else { stopSoundPoll(); stopSoundTicker(); }
  paintSoundBar();
  render();
}

function soundTabsShown() {
  let list = Object.keys(sound.found).map(Number).map((id) => data.tabById[id]).filter(Boolean);
  if (ui.query) list = list.filter((t) => matchesTab(t));
  // a tab keeps its place whatever it does (play, pause); a new one goes to the bottom
  const winPos = new Map(data.windows.map((w, i) => [w.id, i]));
  const all = Object.keys(sound.found).map(Number);
  const order = (sound.order || []).filter((id) => sound.found[id]);
  const fresh = all.filter((id) => !order.includes(id) && data.tabById[id]).map((id) => data.tabById[id])
    .sort((a, b) => ((winPos.get(a.windowId) ?? 99) - (winPos.get(b.windowId) ?? 99)) || (a.index - b.index));
  sound.order = order.concat(fresh.map((t) => t.id));
  const at = new Map(sound.order.map((id, i) => [id, i]));
  return list.sort((a, b) => at.get(a.id) - at.get(b.id));
}

function renderSoundView() {
  if (!sound.ready) return [el('div', 'empty', tx('sound_looking_for_tabs_with_sound'))];
  const list = soundTabsShown();
  if (!list.length) return [el('div', 'empty soundempty', ui.query ? tx('sound_no_tabs_with_sound_match_the') : tx('sound_no_tabs_with_active_sound'))];
  return list.map(renderSoundTab);
}

const hinted = (node, key) => { node.dataset.hint = HINTS[key]; return node; };

function renderSoundTab(t) {
  const st = soundOf(t.id);
  const f = sound.found[t.id] || {};
  const open = sound.open.has(t.id);
  const changed = isChanged(st);
  const box = el('div', 'sndbox' + (open ? ' open' : '') + (f.playing ? ' playing' : ''));
  box.dataset.fold = 'snd:' + t.id;
  const row = el('div', 'row sndrow');
  row.title = (tabTitle(t) || '') + '\n' + (t.url || '');

  const fold = hinted(el('button', 'chev sndfold' + (open ? ' open' : '') + (changed ? ' note changed' : '')), 'fold');
  fold.innerHTML = changed ? ICON_NOTE : ICON_CHEV;
  fold.setAttribute('aria-expanded', String(open));
  fold.setAttribute('aria-label', tx('sound_sound_settings'));
  fold.onclick = (e) => {
    e.stopPropagation();
    const flip = (on) => { on ? sound.open.add(t.id) : sound.open.delete(t.id); render(); };
    if (sound.notice && sound.notice.tab === t.id) setNotice(null);
    flip(!open);
    soundUndo(open ? tx('sound_undo_open') : tx('sound_undo_fold'), open ? tx('sound_undo_fold') : tx('sound_undo_open'),
      async () => flip(open), async () => flip(!open));
  };

  const img = el('img');
  img.src = favicon(t.url);
  img.alt = '';
  const text = el('span', 'text');
  const w = data.windows.find((x) => x.id === t.windowId);
  const g = t.groupId !== -1 ? Object.values(data.items).find((x) => x.live && x.live.id === t.groupId) : null;
  text.append(highlighted('tname', tabTitle(t)), el('span', 'path', [w ? windowName(w) : '', g ? (g.title || 'group') : ''].filter(Boolean).join(' · ')));
  row.append(fold, img, text, ...soundNodes('rowMarks', t, st));
  // silenced in Chrome (by anything): said here, and one click gives the sound back
  if (t.mutedInfo && t.mutedInfo.muted) {
    const mu = el('button', 'sndmuted');
    mu.type = 'button';
    mu.innerHTML = ICON_MUTED;
    mu.title = tx('sound_muted_in_chrome_unmute');
    mu.setAttribute('aria-label', mu.title);
    mu.onclick = (e) => { e.stopPropagation(); run(async () => { await chrome.tabs.update(t.id, { muted: false }); await refresh(); }); };
    row.append(mu);
  }
  // the time (shown on hover), then four corners: the video fills its tab (grey, shown while the
  // pointer is on the row; black while on), then a round play/pause like a player's
  if (f.info) {
    const time = el('span', 'sndtime');
    time.dataset.tid = String(t.id);
    time.textContent = timeText(t.id);
    row.append(time);
  }
  if (f.video) {
    const full = hinted(el('button', 'sndfull' + (f.full ? ' on' : '')), 'full');
    full.type = 'button';
    full.innerHTML = ICON_FULL;
    full.setAttribute('aria-pressed', String(!!f.full));
    full.setAttribute('aria-label', tx('sound_full_tab'));
    full.title = f.full ? tx('sound_back_to_the_normal_player') : tx('sound_full_tab_the_video_fills_its_2');
    full.onclick = (e) => { e.stopPropagation(); run(() => fullTab(t, !f.full)); };
    if (f.full) {
      // video on top, the page below it; again for the whole tab
      const on = !!splitTabs.get(t.id);
      const half = el('button', 'sndsplit');
      half.type = 'button';
      half.innerHTML = ICON_SPLIT;
      half.setAttribute('aria-pressed', String(on));
      half.setAttribute('aria-label', tx('sound_full_split'));
      half.title = tx('sound_full_split_tip');
      half.onclick = (e) => { e.stopPropagation(); run(() => splitTab(t)); };
      row.append(half);
    }
    row.append(full);
  } else row.append(el('span', 'sndfull none'));
  if (f.media) {
    const play = hinted(el('button', 'sndplay' + (f.playing ? ' playing' : '')), 'play');
    play.type = 'button';
    play.innerHTML = f.playing ? ICON_PAUSE : ICON_PLAY;
    play.setAttribute('aria-label', f.playing ? tx('sound_pause') : tx('sound_play'));
    play.title = f.playing ? tx('sound_pause') : tx('sound_play');
    play.onclick = (e) => {
      e.stopPropagation();
      const was = !!f.playing;
      run(() => playPause(t, !was));
      soundUndo(was ? tx('sound_play') : tx('sound_pause'), was ? tx('sound_pause') : tx('sound_play'),
        () => playPause(t, was), () => playPause(t, !was));
    };
    row.append(play);
  } else row.append(el('span', 'sndplay none'));
  row.append(...soundNodes('rowButtons', t, st));
  const close = hinted(iconBtn('close', tx('sound_close_tab'), () => chrome.tabs.remove(t.id)), 'close');
  close.classList.add('sndx');
  row.append(close);
  row.onclick = () => run(async () => {
    await chrome.tabs.update(t.id, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
  });
  if (f.info && !f.info.live && f.info.d > 0) row.append(progressBar(t, 'sndprog'));
  box.append(row, ...soundNodes('underRow', t, st));
  if (open) box.append(soundControls(t, st));
  else box.append(...soundNodes('folded', t, st));
  return box;
}

// ---- where a player is: time and progress, moving on by themselves between looks ----

const fmtClock = (sec) => {
  sec = Math.max(0, Math.floor(sec || 0));
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
};
function playerNow(id) {
  const f = sound.found[id];
  const i = f && f.info;
  if (!i) return null;
  const moving = f.playing && !i.live;
  const t = Math.min(i.d || Infinity, i.t + (moving ? (Date.now() - i.at) / 1000 * (i.rate || 1) : 0));
  return { t, d: i.d, live: i.live };
}
function timeText(id) {
  const p = playerNow(id);
  if (!p) return '';
  if (p.live) return tx('sound_live');
  return p.d > 0 ? fmtClock(p.t) + ' · −' + fmtClock(p.d - p.t) : fmtClock(p.t);
}

// a progress bar: thin, thicker under the pointer; a click or a drag along it moves the player
function progressBar(t, cls) {
  const bar = el('span', cls + ' progbar');
  bar.dataset.tid = String(t.id);
  const fill = el('span', 'progfill');
  bar.append(fill);
  const p = playerNow(t.id);
  if (p && p.d) fill.style.width = (p.t / p.d * 100).toFixed(2) + '%';
  bar.title = tx('sound_click_or_drag_to_move_along');
  const at = (e) => {
    const r = bar.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
  };
  bar.addEventListener('click', (e) => e.stopPropagation());
  bar.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    e.preventDefault();
    const f = sound.found[t.id];
    if (!f || !f.info || !f.info.d) return;
    bar.setPointerCapture(e.pointerId);
    bar.classList.add('dragging');
    const move = (ev) => { fill.style.width = (at(ev) * 100).toFixed(2) + '%'; };
    const up = (ev) => {
      bar.removeEventListener('pointermove', move);
      bar.removeEventListener('pointerup', up);
      bar.classList.remove('dragging');
      seekTo(t, at(ev) * f.info.d);
    };
    move(e);
    bar.addEventListener('pointermove', move);
    bar.addEventListener('pointerup', up);
  });
  return bar;
}

// moves every shown time and bar on, in place (no redraw), a few times a second
function soundTick() {
  for (const n of document.querySelectorAll('.sndtime[data-tid], .sndclock[data-tid]')) {
    const id = Number(n.dataset.tid);
    n.textContent = n.classList.contains('sndclock') ? clockPart(id) : timeText(id);
  }
  for (const b of document.querySelectorAll('.progbar:not(.dragging)')) {
    const p = playerNow(Number(b.dataset.tid));
    if (p && p.d) b.firstChild.style.width = (p.t / p.d * 100).toFixed(2) + '%';
  }
}
// the clock between back 10 and forward 10: played of all
function clockPart(id) {
  const p = playerNow(id);
  if (!p) return '';
  if (p.live) return tx('sound_live');
  return p.d > 0 ? fmtClock(p.t) + ' / ' + fmtClock(p.d) : fmtClock(p.t);
}
let soundTicker = 0;
function startSoundTicker() {
  clearInterval(soundTicker);
  soundTicker = setInterval(() => { if (ui.audio && !document.hidden) soundTick(); }, 500);
}
function stopSoundTicker() { clearInterval(soundTicker); soundTicker = 0; }

// a command to the player of a tab, in the frame that plays; what it did is shown at once
async function playerDo(t, cmd, arg) {
  const f = sound.found[t.id];
  if (!f) return;
  // (a missing argument is left out: Chrome refuses undefined in the arguments it passes on)
  const [r] = await visitPage({ tabId: t.id, frameIds: [f.frame || 0] }, pageMedia, arg === undefined ? [cmd] : [cmd, arg], 2500, 'MAIN');
  if (r && r.result === false) note(tx('sound_this_player_doesnt_let_the_panel'));
  setTimeout(pollSound, 400);
}
function seekTo(t, sec) {
  const f = sound.found[t.id];
  if (f && f.info) { f.info.t = sec; f.info.at = Date.now(); soundTick(); }
  run(() => playerDo(t, 'seekTo', sec));
}
function seekBy(t, delta) {
  const p = playerNow(t.id);
  const f = sound.found[t.id];
  if (p && f && f.info) { f.info.t = Math.max(0, Math.min(p.d || Infinity, p.t + delta)); f.info.at = Date.now(); soundTick(); }
  run(() => playerDo(t, 'seek', delta));
}

async function playPause(t, play) {
  await visitPage({ tabId: t.id, allFrames: true }, soundToggle, [play], 2500, 'MAIN');
  sound.touched.set(t.id, Date.now());
  sound.found[t.id] = { ...(sound.found[t.id] || { media: true }), playing: play };
  render();
  setTimeout(pollSound, 600);
}

// one setting row: label, control, value; a double-click anywhere on it puts the default back
function soundRow(label, hintKey, control, value, reset) {
  const r = hinted(el('div', 'opt sndopt'), hintKey);
  const l = el('label', 'sndlabel', label);
  if (control.id) l.htmlFor = control.id;
  r.append(l, control);
  if (value) r.append(value);
  if (reset) r.addEventListener('dblclick', (e) => { e.preventDefault(); reset(); });
  return r;
}

// a checkbox and its label, centred on each other
function soundCheck(text, checked, icon) {
  const l = el('label', 'sndcheck');
  const c = el('input');
  c.type = 'checkbox';
  c.checked = checked;
  l.append(c);
  if (icon) { const i = el('span', 'sndicon'); i.innerHTML = icon; l.append(i); }
  l.append(el('span', null, text));
  return { label: l, box: c };
}

// a thin track filled up to the knob
function range(min, max, step, value) {
  const i = el('input');
  i.type = 'range';
  i.min = String(min); i.max = String(max); i.step = String(step);
  i.value = String(value);
  i.className = 'grow sndrange';
  const fill = () => i.style.setProperty('--p', ((Number(i.value) - min) / (max - min) * 100) + '%');
  fill();
  i.addEventListener('input', fill);
  return i;
}

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2, 2.5, 3];

// ---- the rows a sound tab can show: the player (buttons, time, speed) and Volume; in its open
// settings (and, with Playing Tabs Plus, under its name while folded) ----

function playerRow(t) {
  const f = sound.found[t.id] || {};
  const caps = f.caps || {};
  const player = !!(f.media && f.info);
  const btns = hinted(el('div', 'opt sndbtns'), 'controls');
  const mk = (icon, label, ok, what, fn) => {
    const b = el('button', 'sndctrl');
    b.type = 'button';
    b.innerHTML = icon;
    b.setAttribute('aria-label', label);
    b.disabled = !ok;
    b.title = ok ? label : tx('sound_cant_control', what);
    b.onclick = (e) => { e.stopPropagation(); fn(); };
    return b;
  };
  // played of all, always in sight, between back 10 and forward 10
  const clock = hinted(el('span', 'sndclock' + (player && f.info.live ? ' live' : ''), player ? clockPart(t.id) : ''), player && f.info.live ? 'live' : 'position');
  clock.dataset.tid = String(t.id);
  btns.append(
    mk(ICON_PREV, tx('sound_previous'), player && caps.prev, tx('sound_what_previous_and_next'), () => run(() => playerDo(t, 'prev'))),
    mk(ICON_BACK10, tx('sound_back_10_seconds'), player && caps.seek, tx('sound_what_where_it_plays'), () => seekBy(t, -10)),
    clock,
    mk(ICON_FWD10, tx('sound_forward_10_seconds'), player && caps.seek, tx('sound_what_where_it_plays'), () => seekBy(t, 10)),
    mk(ICON_NEXT, tx('sound_next'), player && caps.next, tx('sound_what_next'), () => run(() => playerDo(t, 'next'))));
  const speed = el('select', 'sndspeed');
  const now = player ? Math.round((f.info.rate || 1) * 100) / 100 : 1;
  for (const r of [...new Set([...SPEEDS, now])].sort((a, b) => a - b)) {
    const o = el('option', null, r + '×');
    o.value = String(r);
    speed.append(o);
  }
  speed.value = String(now);
  speed.disabled = !player;
  speed.title = player ? tx('sound_playback_speed') : tx('sound_cant_control', tx('sound_what_the_speed'));
  speed.setAttribute('aria-label', tx('sound_playback_speed'));
  speed.dataset.hint = HINTS.speed;
  speed.onclick = (e) => e.stopPropagation();
  speed.onchange = () => {
    const from = now, to = Number(speed.value);
    const set = (r) => { if (sound.found[t.id] && sound.found[t.id].info) sound.found[t.id].info.rate = r; return playerDo(t, 'rate', r); };
    run(() => set(to));
    soundUndo(tx('sound_undo_speed', from), tx('sound_undo_speed', to), () => set(from).then(render), () => set(to).then(render));
  };
  // what another module puts between the player's buttons and the speed (Show video)
  btns.append(...soundNodes('playerExtra', t), el('span', 'spacer'), speed);
  return btns;
}

// the volume: of the player itself (its own slider moves too); with audio routing, of the panel's
// sound once the tab goes through the panel
function volumeRow(t, st) {
  const f = sound.found[t.id] || {};
  const bypassed = st.bypass || sound.state.bypassAll;
  const vol = range(0, 100, 1, st.volume);
  const volVal = el('span', 'num', st.volume + '%');
  const volOk = !bypassed || f.media;
  vol.disabled = !volOk;
  vol.oninput = () => { volVal.textContent = vol.value + '%'; tweak(t.id, { volume: Number(vol.value) }); };
  // one step for one drag of the slider, from where it was to where it was let go
  let from = st.volume;
  const volStep = (a, b) => {
    if (a === b) return;
    soundUndo(tx('sound_undo_volume', a), tx('sound_undo_volume', b), async () => tweak(t.id, { volume: a }, true), async () => tweak(t.id, { volume: b }, true));
  };
  vol.onchange = () => { const to = Number(vol.value); volStep(from, to); from = to; };
  return soundRow(tx('sound_volume'), volOk ? 'volume' : 'volumeNone', vol, volVal, () => { volStep(from, 100); from = 100; tweak(t.id, { volume: 100 }, true); });
}

function soundControls(t, st) {
  const box = el('div', 'inner sndctl');
  // the player's buttons with its time between them, the speed and the volume (where it is shows
  // on the thin line under the tab's name, no second bar here); then what the other modules add
  box.append(playerRow(t), volumeRow(t, st), ...soundNodes('controls', t, st));
  return box;
}

// a change made here is shown at once; the background keeps it and passes it on
function setSound(id, patch) {
  sound.state.tabs[id] = { ...soundOf(id), ...patch };
}
const tweakTimers = new Map();
function tweak(id, patch, redraw) {
  setSound(id, patch);
  clearTimeout(tweakTimers.get(id));
  // only the settings travel; whether the tab is captured is the background's business
  const { bypass, routed, ...keep } = soundOf(id);
  tweakTimers.set(id, setTimeout(() => send({ type: 'audioSet', tabId: id, patch: keep }).catch((e) => note(e.message)), 40));
  if (redraw) render();
  paintSoundBtn();
}

// ---- the buttons on the view's own row: play/pause for everything here; the other modules add
// theirs to the same row ----

// one play/pause for everything: pauses whatever plays and remembers those tabs; pressed again
// it plays exactly those again; with nothing remembered and one tab with a player, that one
async function playPauseAll() {
  const playing = Object.entries(sound.found).filter(([, f]) => f.playing && f.media).map(([id]) => Number(id));
  const pause = (id) => visitPage({ tabId: id, allFrames: true }, soundToggle, [false], 2500, 'MAIN').catch(() => {});
  const play = (id) => visitPage({ tabId: id, allFrames: true }, soundToggle, [true], 2500, 'MAIN').catch(() => {});
  if (playing.length) {
    await Promise.all(playing.map(pause));
    await chrome.storage.session.set({ pausedAll: playing });
    for (const id of playing) { sound.found[id].playing = false; sound.touched.set(id, Date.now()); }
  } else {
    const { pausedAll = [] } = await chrome.storage.session.get('pausedAll');
    let ids = pausedAll.filter((id) => sound.found[id] && sound.found[id].media);
    if (!ids.length) {
      const withPlayer = Object.entries(sound.found).filter(([, f]) => f.media).map(([id]) => Number(id));
      if (withPlayer.length === 1) ids = withPlayer;
      else { note(withPlayer.length ? tx('sound_nothing_was_paused_here_press_play') : tx('sound_no_tab_has_a_player_to')); return; }
    }
    await Promise.all(ids.map(play));
    await chrome.storage.session.set({ pausedAll: [] });
    for (const id of ids) { sound.found[id].playing = true; sound.touched.set(id, Date.now()); }
  }
  render();
  setTimeout(pollSound, 600);
}
$('sndPlayAll').onclick = () => {
  const label = $('sndPlayAll').title;
  run(playPauseAll);
  // pressed again, the same button undoes it: it plays exactly the tabs it paused, or pauses them
  soundUndo(label, label, playPauseAll, playPauseAll);
};

// ---- the bar at the bottom: a message about the open tab, and what the control under the pointer does ----

function setNotice(n) { sound.notice = n; paintSoundBar(); }

function paintSoundBar() {
  const bar = $('soundBar');
  const n = sound.notice;
  const text = n ? n.text : (callSound('barText').find(Boolean) || '');
  $('soundNote').textContent = text;
  $('soundGo').hidden = !(n && n.go);
  $('soundNote').parentElement.hidden = !text;
  bar.hidden = !ui.audio || (!text && !$('soundHint').textContent);
}
$('soundGo').onclick = () => {
  const n = sound.notice;
  const t = n && data.tabById[n.tab];
  if (t) run(async () => { await chrome.tabs.update(t.id, { active: true }); await chrome.windows.update(t.windowId, { focused: true }); });
};
$('soundNoteClose').onclick = () => setNotice(null);

$('list').addEventListener('mouseover', (e) => {
  if (!ui.audio || settings.soundHints === false) return;
  const h = e.target.closest && e.target.closest('[data-hint]');
  const text = h ? h.dataset.hint : '';
  if ($('soundHint').textContent !== text) { $('soundHint').textContent = text; paintSoundBar(); }
});
$('list').addEventListener('mouseleave', () => { $('soundHint').textContent = ''; paintSoundBar(); });
// a button on the view's own row explains itself in the bar while the pointer is on it
function soundTopHint(id, key) {
  $(id).addEventListener('mouseenter', () => {
    if (!ui.audio || settings.soundHints === false) return;
    $('soundHint').textContent = HINTS[key];
    paintSoundBar();
  });
  $(id).addEventListener('mouseleave', () => { $('soundHint').textContent = ''; paintSoundBar(); });
}
soundTopHint('sndPlayAll', 'playAll');

// ---- the ♪ button: pulses while any tab's sound differs from the default ----

function paintSoundBtn() {
  const live = (id) => !data || data.tabById[id];
  const changed = callSound('changed').some(Boolean) ||
    Object.entries(sound.state.tabs).some(([id, s]) => live(id) && isChanged({ ...SOUND_DEFAULTS, ...s }));
  $('soundBtn').classList.toggle('changed', changed);
  callSound('paint');
  const anyPlaying = Object.values(sound.found).some((f) => f.playing && f.media);
  const btn = $('sndPlayAll');
  btn.innerHTML = anyPlaying ? ICON_PAUSE : ICON_PLAY;
  btn.title = anyPlaying ? tx('sound_pause_everything_that_plays') : tx('sound_play_again_what_was_paused_here');
  btn.setAttribute('aria-label', btn.title);
}

function soundStateChanged(next) {
  const fresh = { ...EMPTY_SOUND(), ...(next || {}) };
  fresh.tabs = fresh.tabs || {};
  fresh.solo = fresh.solo || [];
  const same = sameSound(fresh.tabs, sound.state.tabs) && fresh.bypassAll === sound.state.bypassAll &&
    JSON.stringify([...fresh.solo].sort()) === JSON.stringify([...sound.state.solo].sort());
  sound.state = fresh;
  callSound('state', fresh);
  paintSoundBtn();
  if (!same && ui.audio) redrawSoon();
}

$('soundBtn').onclick = () => setSoundView(!ui.audio);

chrome.storage.session.get('audio').then(({ audio }) => soundStateChanged(audio));

// the sound view's colour: coral (Playing Tabs Plus lets Settings change it)
hook('style', (root) => {
  const sc = DEFAULT_SETTINGS.soundColor;
  root.setProperty('--sound', sc);
  root.setProperty('--sound-bg', fade(sc, 0.14));
});

// ---- the sound view in the panel's hooks ----
hook('view', () => (ui.audio ? renderSoundView() : null));
hook('viewOpening', (who) => {
  if (who === 'sound' || !ui.audio) return;
  ui.audio = false;
  document.body.classList.remove('audioview');
  $('soundBtn').setAttribute('aria-pressed', 'false');
  ui.deep = sound.deepBefore;
  stopSoundPoll();
  stopSoundTicker();
});
// the frame round a playing tab: white on a dark panel, the view's colour on a light one
function paintSoundFrame() {
  const m = /(\d+)\D+(\d+)\D+(\d+)/.exec(getComputedStyle(document.body).backgroundColor || '');
  const [bg] = [(getComputedStyle(document.documentElement).getPropertyValue('--bg') || '').trim()];
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(bg);
  const rgb = hex ? hex.slice(1).map((x) => parseInt(x, 16)) : (m ? m.slice(1).map(Number) : [255, 255, 255]);
  document.body.classList.toggle('sndframewhite', (rgb[0] * 299 + rgb[1] * 587 + rgb[2] * 114) / 1000 < 140);
}
hook('rendered', () => { paintSoundBtn(); paintSoundBar(); if (ui.audio) paintSoundFrame(); });
// the panel opens on the sound view (Settings › Home view › Music)
hook('openView', (v) => { if (v === 'sound' && !ui.audio) setSoundView(true); });
hook('footView', () => (ui.audio
  ? [tx('sound_tabs_with_sound', Object.keys(sound.found).length), ...callSound('foot')].filter(Boolean).join(' · ')
  : null));
// unfolding or folding every tab here is one step back
function soundOpenAll(on) {
  const before = new Set(sound.open);
  if (on) for (const id of Object.keys(sound.found)) sound.open.add(Number(id)); else sound.open.clear();
  const after = new Set(sound.open);
  render();
  const put = (set) => async () => { sound.open = new Set(set); render(); };
  soundUndo(on ? tx('panel_collapse_all') : tx('panel_expand_all'), on ? tx('panel_expand_all') : tx('panel_collapse_all'), put(before), put(after));
}
hook('expandAll', () => { if (!ui.audio) return false; soundOpenAll(true); return true; });
hook('collapseAll', () => { if (!ui.audio) return false; soundOpenAll(false); return true; });
hook('visible', startSoundPoll);
hook('hidden', stopSoundPoll);
hook('sessionChanged', (changes) => { if (changes.audio) soundStateChanged(changes.audio.newValue); });
