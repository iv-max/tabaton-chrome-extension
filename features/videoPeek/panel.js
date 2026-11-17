// Show video (a trial): the picture of a playing tab, small, right in the sound view, so you see
// what it shows (someone talking, a match) without going to it, even when its window is behind
// the others or folded away.
//
// The button sits in an open tab's player row, between the player's buttons and the speed.
// Pressed, the video shows right under the tab's name, the width of the panel, with the progress
// line under it and the other controls below; pressed again, the tab looks as before.
//
// Only where the video can be had by its number or its address: YouTube, Vimeo and Twitch through
// their own embedded players, a plain video file (an .mp4 or .webm at an address) played here
// directly. Everything else (video in pieces with no address, Netflix and others with copy
// protection) leaves the button grey. No sound here (it stays in the tab), and nothing is taken
// from the tab itself: this is a second, small player of the same video, kept in step with the
// tab (where it is, playing or paused, the speed). It costs nothing while no video is shown: a
// player is made when its video is shown and removed when it is closed or the view is left.
//
// A page can only draw a player that stays put: the list is drawn anew all the time, and a player
// moved in the page would load again. So the players live in a layer of their own over the list
// (peekLayer), each one laid over its place under its tab's name.
//
// It plugs into Playing Tabs through soundHook (playerExtra, underRow) and hook(); without it the
// sound view is as it was. YouTube shows embedded videos only to a page that says where it is
// (the Referer); a page of an extension says nothing, so while a YouTube video shows, one rule
// (declarativeNetRequest, asked for the first time it is needed, with no install warning) gives
// those requests the address of Tabaton's site.

const PEEK_RULE = 4711;
const PEEK_REFERER = 'https://tabaton.violetcup.com/';
const PEEK_PERMS = { permissions: ['declarativeNetRequestWithHostAccess'] };
const ICON_PEEK = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="3.2" width="12.4" height="8.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/>' +
  '<path d="M6.6 5.6v3.8l3.2-1.9z" fill="currentColor"/><path d="M5 14h6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';

// on: tabId -> the video's source · frames: tabId -> its player · files: tabId -> { url, src } (a
// plain file's address, looked for once per page)
const peek = { on: new Map(), frames: new Map(), files: new Map(), timer: 0 };

Object.assign(HINTS, { peek: tx('videopeek_show_video_the_tabs_video') });

// ---- where a tab's video can come from ----

function peekSourceOf(t) {
  let u;
  try { u = new URL(t.url || ''); } catch (e) { return null; }
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    const id = u.searchParams.get('v') || (u.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]{6,})/) || [])[1];
    return id && /^[\w-]{6,}$/.test(id) ? { kind: 'youtube', id } : null;
  }
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    return /^[\w-]{6,}$/.test(id) ? { kind: 'youtube', id } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const id = (u.pathname.match(/^\/(?:video\/)?(\d{5,})(?:\/|$)/) || [])[1];
    return id ? { kind: 'vimeo', id } : null;
  }
  if (host === 'twitch.tv') {
    const video = (u.pathname.match(/^\/videos\/(\d+)/) || [])[1];
    if (video) return { kind: 'twitch', video };
    const channel = (u.pathname.match(/^\/([A-Za-z0-9_]{3,25})\/?$/) || [])[1];
    const pages = ['directory', 'videos', 'settings', 'search', 'downloads', 'jobs', 'p', 'subscriptions', 'inventory', 'wallet', 'drops', 'friends', 'messages'];
    return channel && !pages.includes(channel.toLowerCase()) ? { kind: 'twitch', channel } : null;
  }
  const f = peek.files.get(t.id);
  return f && f.url === t.url && f.src ? { kind: 'file', src: f.src } : null;
}

// run inside the page, in every frame: the address of its main video, when it is a plain file
// (a video made of pieces has a blob: address, or none, and cannot be played anywhere else)
function pagePeekSrc() {
  const vids = [];
  const walk = (r) => { for (const v of r.querySelectorAll('video')) vids.push(v); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  const v = vids.filter((x) => x.readyState > 0)
    .sort((a, b) => ((b.paused ? 0 : 1) - (a.paused ? 0 : 1)) || (b.videoWidth * b.videoHeight - a.videoWidth * a.videoHeight))[0];
  const src = v && (v.currentSrc || v.src);
  return src && /^https?:/i.test(src) ? src : null;
}

async function peekProbe(t) {
  peek.files.set(t.id, { url: t.url, src: null });
  let src = null;
  try {
    const res = await visitPage({ tabId: t.id, allFrames: true }, pagePeekSrc, [], 2500, 'MAIN');
    src = (res.find((r) => r && r.result) || {}).result || null;
  } catch (e) { /* a page Chrome keeps to itself */ }
  peek.files.set(t.id, { url: t.url, src });
  if (src && ui.audio) render();
}

// ---- the button, and the place under the name ----

soundHook('playerExtra', (t) => {
  const f = sound.found[t.id] || {};
  const src = peekSourceOf(t);
  const known = peek.files.get(t.id);
  if (!src && f.video && !(known && known.url === t.url)) peekProbe(t);
  const on = peek.on.has(t.id);
  const b = el('button', 'sndctrl sndpeek' + (on ? ' on' : ''));
  b.type = 'button';
  b.innerHTML = ICON_PEEK;
  b.disabled = !src && !on;
  b.setAttribute('aria-pressed', String(on));
  b.setAttribute('aria-label', tx('videopeek_show_video'));
  b.title = on ? tx('videopeek_hide_the_video') : src ? tx('videopeek_show_video') : tx('videopeek_this_sites_video_cannot_be_shown');
  b.dataset.hint = HINTS.peek;
  b.onclick = (e) => { e.stopPropagation(); run(() => peekToggle(t, !on)); };
  return b;
});

soundHook('underRow', (t) => {
  if (!peek.on.has(t.id)) return null;
  const spot = el('div', 'sndvideo');
  spot.dataset.peek = String(t.id);
  const fr = peek.frames.get(t.id);
  if (fr && fr.error) spot.append(el('span', 'sndvideomsg', tx('videopeek_the_site_does_not_let')));
  const f = sound.found[t.id] || {};
  const nodes = [spot];
  // where it is: right under the picture, as in a player (the thin line under the name gives way)
  if (f.info && !f.info.live && f.info.d > 0) nodes.push(progressBar(t, 'sndvidprog'));
  return nodes;
});

async function peekToggle(t, on) {
  if (!on) { peekClose(t.id); render(); return; }
  const src = peekSourceOf(t);
  if (!src) { note(tx('videopeek_this_sites_video_cannot_be_shown')); return; }
  // (asked right inside the click: Chrome wants it there; it shows no question for this one)
  if (src.kind === 'youtube' && !(await peekReferer(true))) { note(tx('videopeek_without_that_permission')); return; }
  peek.on.set(t.id, src);
  render();
}

// ---- the players ----

let peekLayerEl = null;
function peekLayer() {
  if (!peekLayerEl) {
    peekLayerEl = el('div');
    peekLayerEl.id = 'peekLayer';
    document.body.append(peekLayerEl);
  }
  return peekLayerEl;
}

const peekStart = (id) => { const p = playerNow(id); return p && !p.live ? Math.max(0, p.t) : 0; };
const twitchTime = (sec) => { sec = Math.floor(sec); return Math.floor(sec / 3600) + 'h' + Math.floor((sec % 3600) / 60) + 'm' + (sec % 60) + 's'; };

function peekMake(id, src) {
  const start = peekStart(id);
  const fr = { src, kind: src.kind, el: null, cur: { t: start, at: Date.now() }, playing: null, rate: 1, seekAt: 0, loadAt: Date.now(), error: false };
  if (src.kind === 'file') {
    const v = document.createElement('video');
    v.muted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.src = src.src;
    v.addEventListener('loadedmetadata', () => { try { v.currentTime = peekStart(id); } catch (e) { /* not seekable yet */ } }, { once: true });
    v.addEventListener('error', () => { fr.error = true; render(); });
    fr.el = v;
  } else {
    const f = document.createElement('iframe');
    f.allow = 'autoplay; encrypted-media';
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.src = peekUrl(src, start);
    f.addEventListener('load', () => peekHello(fr));
    fr.el = f;
  }
  fr.el.className = 'peekframe';
  fr.el.setAttribute('aria-hidden', 'true');
  fr.el.tabIndex = -1;
  peekLayer().append(fr.el);
  peek.frames.set(id, fr);
  return fr;
}

function peekUrl(src, start) {
  const s = Math.floor(start);
  if (src.kind === 'youtube') {
    return 'https://www.youtube.com/embed/' + encodeURIComponent(src.id) + '?autoplay=1&mute=1&controls=0&disablekb=1&fs=0&iv_load_policy=3' +
      '&modestbranding=1&playsinline=1&rel=0&enablejsapi=1&start=' + s + '&widget_referrer=' + encodeURIComponent(PEEK_REFERER);
  }
  if (src.kind === 'vimeo') {
    return 'https://player.vimeo.com/video/' + encodeURIComponent(src.id) + '?autoplay=1&muted=1&controls=0&title=0&byline=0&portrait=0&dnt=1#t=' + s + 's';
  }
  // Twitch shows its player only inside the page it is told about: an extension's page is known
  // by its id
  const what = src.video ? 'video=v' + encodeURIComponent(src.video) + '&time=' + twitchTime(s) : 'channel=' + encodeURIComponent(src.channel);
  return 'https://player.twitch.tv/?' + what + '&parent=' + encodeURIComponent(chrome.runtime.id) + '&muted=true&autoplay=true&controls=false';
}

// a word to an embedded player, in its own language
function peekSay(fr, what, arg) {
  const w = fr.el && fr.el.contentWindow;
  if (!w) return;
  if (fr.kind === 'youtube') {
    const f = { play: 'playVideo', pause: 'pauseVideo', seek: 'seekTo', rate: 'setPlaybackRate', mute: 'mute' }[what];
    const args = what === 'seek' ? [arg, true] : arg == null ? [] : [arg];
    w.postMessage(JSON.stringify({ event: 'command', func: f, args }), 'https://www.youtube.com');
  } else if (fr.kind === 'vimeo') {
    const m = { play: { method: 'play' }, pause: { method: 'pause' }, seek: { method: 'setCurrentTime', value: arg },
      rate: { method: 'setPlaybackRate', value: arg }, mute: { method: 'setVolume', value: 0 } }[what];
    if (m) w.postMessage(JSON.stringify(m), 'https://player.vimeo.com');
  }
}

// once loaded: muted for sure, and asked to tell where it is (so it can be kept in step)
function peekHello(fr) {
  fr.loadAt = Date.now();
  if (fr.kind === 'youtube') {
    let n = 0;
    const hi = () => {
      if (fr.heard || n++ > 10 || !fr.el.isConnected) return;
      try { fr.el.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube.com'); } catch (e) { /* gone */ }
      setTimeout(hi, 500);
    };
    hi();
  } else if (fr.kind === 'vimeo') {
    try { fr.el.contentWindow.postMessage(JSON.stringify({ method: 'addEventListener', value: 'timeupdate' }), 'https://player.vimeo.com'); } catch (e) { /* gone */ }
  }
  peekSay(fr, 'mute');
}

// what the embedded players tell: where they are, and whether the site refused the video
addEventListener('message', (e) => {
  if (!peek.frames.size || !/^https:\/\/(www\.youtube\.com|player\.vimeo\.com)$/.test(e.origin)) return;
  const fr = [...peek.frames.values()].find((x) => x.el && x.el.contentWindow === e.source);
  if (!fr) return;
  let m = e.data;
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch (err) { return; } }
  if (!m || typeof m !== 'object') return;
  fr.heard = true;
  if (fr.kind === 'youtube') {
    const info = m.info || {};
    if (m.event === 'onError') { fr.error = true; render(); }
    if (typeof info.currentTime === 'number') fr.cur = { t: info.currentTime, at: Date.now() };
    if (info.playerState === 1) fr.ownPlaying = true;
    if (info.playerState === 2 || info.playerState === 0) fr.ownPlaying = false;
  } else if (fr.kind === 'vimeo') {
    if (m.event === 'timeupdate' && m.data && typeof m.data.seconds === 'number') { fr.cur = { t: m.data.seconds, at: Date.now() }; fr.ownPlaying = true; }
    if (m.event === 'error') { fr.error = true; render(); }
  }
});

function peekClose(id) {
  const fr = peek.frames.get(id);
  if (fr && fr.el) { if (fr.kind === 'file') { fr.el.pause(); fr.el.removeAttribute('src'); fr.el.load(); } fr.el.remove(); }
  peek.frames.delete(id);
  peek.on.delete(id);
  if (![...peek.on.values()].some((s) => s.kind === 'youtube')) peekReferer(false);
  if (!peek.on.size) { clearInterval(peek.timer); peek.timer = 0; }
}

// the rule that names Tabaton's site to YouTube, only while a YouTube video is shown
async function peekReferer(on) {
  if (!on) {
    if (chrome.declarativeNetRequest) await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [PEEK_RULE] }).catch(() => {});
    return true;
  }
  try {
    const granted = await chrome.permissions.request(PEEK_PERMS);
    if (!granted || !chrome.declarativeNetRequest) return false;
    // only the panel's own requests: the side panel is no tab (-1); opened as a tab, that tab.
    // (No initiatorDomains: Chrome does not match an extension's own page by them.)
    const me = await new Promise((done) => { try { chrome.tabs.getCurrent((t) => done(t && t.id)); } catch (e) { done(null); } });
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [PEEK_RULE], addRules: [{ id: PEEK_RULE, priority: 1,
      action: { type: 'modifyHeaders', requestHeaders: [{ header: 'referer', operation: 'set', value: PEEK_REFERER }] },
      condition: { requestDomains: ['youtube.com', 'youtube-nocookie.com'], tabIds: me ? [-1, me] : [-1], resourceTypes: ['sub_frame'] } }] });
    return true;
  } catch (e) { return false; }
}

// every player laid over its place under its tab's name (a tab out of sight, by the search: hidden)
function peekPlace() {
  for (const [id, fr] of peek.frames) {
    const spot = document.querySelector(`#list .sndvideo[data-peek="${id}"]`);
    if (!spot || !fr.el) { if (fr.el) fr.el.style.visibility = 'hidden'; continue; }
    const r = spot.getBoundingClientRect();
    Object.assign(fr.el.style, { visibility: fr.error ? 'hidden' : 'visible', left: (r.left + scrollX) + 'px', top: (r.top + scrollY) + 'px',
      width: r.width + 'px', height: r.height + 'px' });
  }
}

// kept in step with its tab: the same place (within a couple of seconds), playing or paused, the speed
function peekSync() {
  if (!ui.audio || document.hidden) return;
  const now = Date.now();
  for (const [id, fr] of peek.frames) {
    const f = sound.found[id];
    if (!f || fr.error) continue;
    const want = playerNow(id);
    const playing = !!f.playing;
    const rate = (f.info && f.info.rate) || 1;
    if (fr.kind === 'file') {
      const v = fr.el;
      if (want && !want.live && v.readyState > 0 && Math.abs(v.currentTime - want.t) > 0.5 && now - (fr.seekAt || 0) > 3000) {
        fr.seekAt = now;
        try { v.currentTime = want.t + (playing ? 0.1 * rate : 0); } catch (e) { /* not yet */ }
      }
      if (v.playbackRate !== rate) v.playbackRate = rate;
      if (playing && v.paused) v.play().catch(() => {});
      if (!playing && !v.paused) v.pause();
      continue;
    }
    // a player still loading is left to start where it was told
    if (now - fr.loadAt < 3000) continue;
    if (fr.playing !== playing) { peekSay(fr, playing ? 'play' : 'pause'); fr.playing = playing; }
    if (fr.rate !== rate) { peekSay(fr, 'rate', rate); fr.rate = rate; }
    if (!want || want.live) continue;
    const moving = fr.heard ? fr.ownPlaying : playing;
    const own = fr.cur.t + (moving ? (now - fr.cur.at) / 1000 * rate : 0);
    const off = own - want.t;
    // a player that tells where it is (YouTube, Vimeo) is kept within half a second; one that
    // does not, or that keeps missing, only within a few
    const fine = fr.kind !== 'twitch' && fr.heard;
    const tol = !fine ? 2.5 : fr.tries >= 3 ? 1.2 : 0.4;
    if (Math.abs(off) < tol) { if (now - fr.seekAt > 5000) fr.tries = 0; continue; }
    if (now - fr.seekAt < (fine ? 4000 : 6000)) continue;
    // a jump takes the player a moment: how far the last one landed from its aim is added to
    // the aim of the next
    if (fine && playing && fr.seekAt && now - fr.seekAt < 12000 && Math.abs(off) < 3) fr.lead = Math.max(0, Math.min(2, (fr.lead == null ? 0.3 : fr.lead) - off));
    fr.tries = (fr.tries || 0) + 1;
    fr.seekAt = now;
    const to = want.t + (fine && playing ? (fr.lead == null ? 0.3 : fr.lead) * rate : 0);
    fr.cur = { t: to, at: now };
    if (fr.kind === 'twitch') {
      // Twitch's player takes no word from here: a video gone far off starts again at its place
      if (fr.src.video && Math.abs(own - want.t) > 15) { fr.el.src = peekUrl(fr.src, want.t); fr.loadAt = now; }
    } else peekSay(fr, 'seek', to);
  }
}

// after every redraw of the list: players made, laid over their places, and the ones not needed
// any more gone (the view left, the tab closed or no longer playing anything)
hook('rendered', () => {
  if (!ui.audio) { for (const id of [...peek.on.keys()]) peekClose(id); return; }
  for (const id of [...peek.on.keys()]) if (sound.ready && !sound.found[id]) peekClose(id);
  for (const [id, src] of peek.on) if (!peek.frames.has(id)) peekMake(id, src);
  peekPlace();
  // a tab folding open or shut moves the places for a moment
  const until = Date.now() + 450;
  const follow = () => { peekPlace(); if (Date.now() < until && peek.frames.size) requestAnimationFrame(follow); };
  if (peek.frames.size) requestAnimationFrame(follow);
  if (peek.frames.size && !peek.timer) peek.timer = setInterval(peekSync, 1000);
});
addEventListener('resize', () => { if (peek.frames.size) peekPlace(); });
new ResizeObserver(() => { if (peek.frames.size) peekPlace(); }).observe($('list'));
