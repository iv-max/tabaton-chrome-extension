// Show video (a trial): a playing tab's video plays right here, in the sound view, under the tab's
// name, so it can be watched (a video podcast, music) without going to the tab, even when its
// window is behind the others or folded away.
//
// The button sits in an open tab's player row, between the player's buttons and the speed.
// Pressed: the same video starts here from where the tab was (its own place, its speed), with its
// sound, and the tab itself pauses. Only the player is shown, small (so the site sends a small
// picture), and nothing of the player's own buttons, panels or pictures: the pointer never reaches
// it. A click on the video plays or pauses it; while it is paused a dark veil with ▶ lies over it.
// The tab's controls here (play / pause, ±10 s, the progress line, the speed) work on this video
// while it shows. Pressed again (or the view left, or the panel closed): the video here goes, and
// the tab plays on from where it got to (its player is moved there; a page that does not let that
// is opened again at that time, where its address can say one).
//
// Only where the video can be had by its number or its address: YouTube, Vimeo and Twitch through
// their own embedded players, a plain video file (an .mp4 or .webm at an address) played here
// directly. Everything else (video in pieces with no address, Netflix and others with copy
// protection) leaves the button grey. It costs nothing while no video is shown: a player is made
// when its video is shown and removed when it is closed.
//
// A page can only draw a player that stays put: the list is drawn anew all the time, and a player
// moved in the page would load again. So the players live in a layer of their own over the list
// (peekLayer, inside the list's scrolling box), each one laid over its place under its tab's name;
// the layer lets the pointer through, so a click lands on that place in the list.
//
// It plugs into Playing Tabs through soundHook (playerExtra, underRow, found, steer) and hook();
// without it the sound view is as it was. YouTube shows embedded videos only to a page that says
// where it is (the Referer); a page of an extension says nothing, so while a YouTube video shows,
// one rule (declarativeNetRequest, asked for the first time it is needed, with no install warning)
// gives those requests the address of Tabaton's site. While a video shows, the panel keeps the
// background told where it is (a port), so a panel that is closed hands the tab its place too
// (videoPeek/bg.js).

const PEEK_RULE = 4711;
const PEEK_REFERER = 'https://tabaton.violetcup.com/';
const PEEK_PERMS = { permissions: ['declarativeNetRequestWithHostAccess'] };
const ICON_PEEK = '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1.8" y="3.2" width="12.4" height="8.6" rx="1.4" fill="none" stroke="currentColor" stroke-width="1.3"/>' +
  '<path d="M6.6 5.6v3.8l3.2-1.9z" fill="currentColor"/><path d="M5 14h6" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>';
const ICON_PEEK_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.8 8z" fill="currentColor"/></svg>';

// on: tabId -> { src, start, rate, play, live } · frames: tabId -> its player · files: tabId ->
// { url, src } (a plain file's address, looked for once per page)
const peek = { on: new Map(), frames: new Map(), files: new Map(), port: null, told: 0 };

Object.assign(HINTS, { peek: tx('videopeek_hint') });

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
const peekSame = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);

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
  spot.title = tx('videopeek_click_play_pause');
  // a click on the video: play or pause it (the player itself never gets the pointer)
  spot.onclick = (e) => { e.stopPropagation(); const fr = peek.frames.get(t.id); if (fr && !fr.error) peekCmd(t.id, fr.playing ? 'pause' : 'play'); };
  const fr = peek.frames.get(t.id);
  if (fr && fr.error) spot.append(el('span', 'sndvideomsg', tx('videopeek_the_site_does_not_let')));
  const f = sound.found[t.id] || {};
  const nodes = [spot];
  // where it is: right under the picture, as in a player (the thin line under the name gives way)
  if (f.info && !f.info.live && f.info.d > 0) nodes.push(progressBar(t, 'sndvidprog'));
  return nodes;
});

async function peekToggle(t, on) {
  if (!on) { await peekStop(t.id, true); render(); return; }
  const src = peekSourceOf(t);
  if (!src) { note(tx('videopeek_this_sites_video_cannot_be_shown')); return; }
  // (asked right inside the click: Chrome wants it there; it shows no question for this one)
  if (src.kind === 'youtube' && !(await peekReferer(true))) { note(tx('videopeek_without_that_permission')); return; }
  const f = sound.found[t.id] || {};
  const p = playerNow(t.id);
  const live = !!(p && p.live) || (src.kind === 'twitch' && !src.video);
  const play = !!f.playing;
  // the tab pauses: from now on the video plays here
  if (play) await visitPage({ tabId: t.id, allFrames: true }, soundToggle, [false], 2500, 'MAIN').catch(() => {});
  peek.on.set(t.id, { src, start: p && !live ? Math.max(0, p.t) : 0, rate: (f.info && f.info.rate) || 1, play, live });
  sound.touched.set(t.id, Date.now());
  render();
}

// ---- the players ----

let peekLayerEl = null;
function peekLayer() {
  if (!peekLayerEl) {
    peekLayerEl = el('div');
    peekLayerEl.id = 'peekLayer';
    // inside the list's scrolling box, so it scrolls with the list
    $('list').parentElement.append(peekLayerEl);
  }
  return peekLayerEl;
}

const twitchTime = (sec) => { sec = Math.floor(sec); return Math.floor(sec / 3600) + 'h' + Math.floor((sec % 3600) / 60) + 'm' + (sec % 60) + 's'; };

// where the video here is now
function peekTime(fr) {
  if (fr.kind === 'file' && fr.el.readyState > 0) return fr.el.currentTime;
  return fr.cur.t + (fr.playing ? (Date.now() - fr.cur.at) / 1000 * fr.rate : 0);
}
const peekAnchor = (fr, t) => { fr.cur = { t: t == null ? peekTime(fr) : t, at: Date.now() }; };

function peekMake(id, on) {
  const { src } = on;
  const fr = { src, kind: src.kind, live: on.live, box: el('div', 'peekbox'), el: null, veil: el('div', 'peekveil'),
    cur: { t: on.start, at: Date.now() }, playing: on.play, rate: on.rate, error: false, heard: false };
  fr.veil.innerHTML = ICON_PEEK_PLAY;
  if (src.kind === 'file') {
    const v = document.createElement('video');
    v.playsInline = true;
    v.preload = 'auto';
    v.src = src.src;
    v.addEventListener('loadedmetadata', () => {
      try { v.currentTime = on.start; } catch (e) { /* not seekable yet */ }
      v.playbackRate = fr.rate;
      if (fr.playing) v.play().catch(() => { fr.playing = false; peekPaint(fr); });
    }, { once: true });
    v.addEventListener('play', () => { fr.playing = true; peekPaint(fr); });
    v.addEventListener('pause', () => { fr.playing = false; peekPaint(fr); });
    v.addEventListener('error', () => peekFailed(id));
    fr.el = v;
  } else {
    const f = document.createElement('iframe');
    f.allow = 'autoplay; encrypted-media';
    f.setAttribute('referrerpolicy', 'strict-origin-when-cross-origin');
    f.src = peekUrl(fr, on.start);
    f.addEventListener('load', () => peekHello(fr));
    fr.el = f;
  }
  fr.el.className = 'peekframe';
  fr.el.setAttribute('aria-hidden', 'true');
  fr.el.tabIndex = -1;
  fr.box.append(fr.el, fr.veil);
  peekLayer().append(fr.box);
  peek.frames.set(id, fr);
  peekPaint(fr);
  return fr;
}

// the embedded player's address: with sound, small, without its own controls, from that time
function peekUrl(fr, start) {
  const s = Math.floor(start || 0);
  const go = fr.playing ? 1 : 0;
  const src = fr.src;
  if (src.kind === 'youtube') {
    return 'https://www.youtube.com/embed/' + encodeURIComponent(src.id) + '?autoplay=' + go + '&controls=0&disablekb=1&fs=0&iv_load_policy=3' +
      '&modestbranding=1&playsinline=1&rel=0&enablejsapi=1&vq=small&start=' + s + '&widget_referrer=' + encodeURIComponent(PEEK_REFERER);
  }
  if (src.kind === 'vimeo') {
    return 'https://player.vimeo.com/video/' + encodeURIComponent(src.id) + '?autoplay=' + go + '&controls=0&title=0&byline=0&portrait=0&dnt=1&quality=240p#t=' + s + 's';
  }
  // Twitch shows its player only inside the page it is told about: an extension's page is known
  // by its id
  const what = src.video ? 'video=v' + encodeURIComponent(src.video) + '&time=' + twitchTime(s) : 'channel=' + encodeURIComponent(src.channel);
  return 'https://player.twitch.tv/?' + what + '&parent=' + encodeURIComponent(chrome.runtime.id) + '&muted=false&autoplay=' + (go ? 'true' : 'false') + '&controls=false';
}

// a word to an embedded player, in its own language
function peekSay(fr, what, arg) {
  const w = fr.el && fr.el.contentWindow;
  if (!w) return;
  if (fr.kind === 'youtube') {
    const f = { play: 'playVideo', pause: 'pauseVideo', seek: 'seekTo', rate: 'setPlaybackRate', unmute: 'unMute', quality: 'setPlaybackQuality' }[what];
    const args = what === 'seek' ? [arg, true] : arg == null ? [] : [arg];
    w.postMessage(JSON.stringify({ event: 'command', func: f, args }), 'https://www.youtube.com');
  } else if (fr.kind === 'vimeo') {
    const m = { play: { method: 'play' }, pause: { method: 'pause' }, seek: { method: 'setCurrentTime', value: arg },
      rate: { method: 'setPlaybackRate', value: arg }, unmute: { method: 'setVolume', value: 1 } }[what];
    if (m) w.postMessage(JSON.stringify(m), 'https://player.vimeo.com');
  }
}

// once loaded: asked to tell where it is and whether it plays; the speed and the sound as asked
function peekHello(fr) {
  if (fr.kind === 'youtube') {
    let n = 0;
    const hi = () => {
      if (fr.heard || n++ > 10 || !fr.el.isConnected) return;
      try { fr.el.contentWindow.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube.com'); } catch (e) { /* gone */ }
      setTimeout(hi, 500);
    };
    hi();
    peekSay(fr, 'quality', 'small');
  } else if (fr.kind === 'vimeo') {
    for (const ev of ['timeupdate', 'play', 'pause', 'ended']) {
      try { fr.el.contentWindow.postMessage(JSON.stringify({ method: 'addEventListener', value: ev }), 'https://player.vimeo.com'); } catch (e) { /* gone */ }
    }
  }
  if (fr.kind === 'twitch') return;
  peekSay(fr, 'unmute');
  if (fr.rate !== 1) peekSay(fr, 'rate', fr.rate);
}

// what the embedded players tell: where they are, whether they play, whether the site refused
addEventListener('message', (e) => {
  if (!peek.frames.size || !/^https:\/\/(www\.youtube\.com|player\.vimeo\.com)$/.test(e.origin)) return;
  const id = [...peek.frames.keys()].find((k) => { const x = peek.frames.get(k); return x.el && x.el.contentWindow === e.source; });
  const fr = id != null && peek.frames.get(id);
  if (!fr) return;
  let m = e.data;
  if (typeof m === 'string') { try { m = JSON.parse(m); } catch (err) { return; } }
  if (!m || typeof m !== 'object') return;
  fr.heard = true;
  const was = fr.playing;
  if (fr.kind === 'youtube') {
    const info = m.info || {};
    if (m.event === 'onError') { peekFailed(id); return; }
    if (typeof info.currentTime === 'number') fr.cur = { t: info.currentTime, at: Date.now() };
    if (typeof info.playbackRate === 'number') fr.rate = info.playbackRate;
    if (info.playerState === 1) fr.playing = true;
    // paused, at its end, or waiting to be started (the site would not start it by itself)
    if (info.playerState === 2 || info.playerState === 0 || info.playerState === 5) fr.playing = false;
  } else if (fr.kind === 'vimeo') {
    if (m.event === 'timeupdate' && m.data && typeof m.data.seconds === 'number') fr.cur = { t: m.data.seconds, at: Date.now() };
    if (m.event === 'play') fr.playing = true;
    if (m.event === 'pause' || m.event === 'ended') fr.playing = false;
    if (m.event === 'error') { peekFailed(id); return; }
  }
  if (fr.playing !== was) { peekPaint(fr); peekShow(id); }
});

// the site would not have its video here: the tab takes it back at once
function peekFailed(id) {
  const fr = peek.frames.get(id);
  if (!fr || fr.error) return;
  fr.error = true;
  note(tx('videopeek_the_site_does_not_let'));
  run(() => peekStop(id, true));
}

// a command to the video here (a click on it, or the tab's controls in the sound view)
function peekCmd(id, cmd, arg) {
  const fr = peek.frames.get(id);
  if (!fr) return;
  if (cmd === 'play' || cmd === 'pause') {
    peekAnchor(fr);
    fr.playing = cmd === 'play';
    if (fr.kind === 'file') { if (fr.playing) fr.el.play().catch(() => {}); else fr.el.pause(); }
    // Twitch's player takes no word from here: paused, it goes; played, it comes back at its place
    else if (fr.kind === 'twitch') fr.el.src = fr.playing ? peekUrl(fr, fr.cur.t) : 'about:blank';
    else peekSay(fr, cmd);
  } else if (cmd === 'seekTo' || cmd === 'seek') {
    if (fr.live) return;
    const to = Math.max(0, cmd === 'seek' ? peekTime(fr) + arg : arg);
    peekAnchor(fr, to);
    if (fr.kind === 'file') { try { fr.el.currentTime = to; } catch (e) { /* not yet */ } }
    else if (fr.kind === 'twitch') { if (fr.playing) fr.el.src = peekUrl(fr, to); }
    else peekSay(fr, 'seek', to);
  } else if (cmd === 'rate') {
    peekAnchor(fr);
    fr.rate = arg;
    if (fr.kind === 'file') fr.el.playbackRate = arg;
    else peekSay(fr, 'rate', arg);
  }
  peekPaint(fr);
  peekShow(id);
}

// what the sound view shows for the tab follows the video here at once
function peekShow(id) {
  const fr = peek.frames.get(id);
  const f = sound.found[id];
  if (!fr || !f) return;
  f.playing = fr.playing;
  if (f.info) f.info = { ...f.info, t: peekTime(fr), at: Date.now(), rate: fr.rate, paused: !fr.playing };
  sound.touched.set(id, Date.now());
  peekTell();
  redrawSoon();
}

// the veil over a paused video, so nothing of the player's own pause picture shows
const peekPaint = (fr) => { fr.veil.hidden = fr.playing || fr.error; };

function peekClose(id) {
  const fr = peek.frames.get(id);
  if (fr && fr.el) { if (fr.kind === 'file') { fr.el.pause(); fr.el.removeAttribute('src'); fr.el.load(); } else fr.el.src = 'about:blank'; fr.box.remove(); }
  peek.frames.delete(id);
  peek.on.delete(id);
  if (![...peek.on.values()].some((s) => s.src.kind === 'youtube')) peekReferer(false);
  peekTell();
}

// the video here goes; with back, the tab plays on from where it got to (or waits there, paused)
async function peekStop(id, back) {
  const fr = peek.frames.get(id);
  const on = peek.on.get(id);
  if (!on) return;
  const at = fr ? peekTime(fr) : on.start;
  const play = fr ? fr.playing && !fr.error : on.play;
  const live = fr ? fr.live : on.live;
  peekClose(id);
  if (!back || !data || !data.tabById[id]) return;
  const f = sound.found[id];
  if (f) {
    f.playing = play;
    if (f.info && !live) f.info = { ...f.info, t: at, at: Date.now() };
    sound.touched.set(id, Date.now());
  }
  await send({ type: 'peekBack', tabId: id, t: live ? null : at, play });
  setTimeout(pollSound, 800);
}

// the background is kept told where every video here is, so a panel closed meanwhile still hands
// each tab its place (videoPeek/bg.js); the line is there only while a video shows
function peekTell() {
  const hand = [...peek.frames].filter(([, fr]) => !fr.error)
    .map(([id, fr]) => ({ tabId: id, t: fr.live ? null : peekTime(fr), at: Date.now(), playing: !!fr.playing, rate: fr.rate }));
  if (!hand.length) {
    if (peek.port) { try { peek.port.postMessage({ hand: [] }); peek.port.disconnect(); } catch (e) { /* gone */ } peek.port = null; }
    return;
  }
  if (!peek.port) {
    try {
      peek.port = chrome.runtime.connect({ name: 'peek' });
      peek.port.onDisconnect.addListener(() => { peek.port = null; });
    } catch (e) { return; }
  }
  peek.told = Date.now();
  try { peek.port.postMessage({ hand }); } catch (e) { peek.port = null; }
}
// every couple of seconds while a video shows (it also keeps the background awake)
setInterval(() => { if (peek.frames.size) peekTell(); }, 2000);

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
  const box = $('list').parentElement;
  const b = box.getBoundingClientRect();
  for (const [id, fr] of peek.frames) {
    const spot = document.querySelector(`#list .sndvideo[data-peek="${id}"]`);
    if (!spot) { fr.box.style.visibility = 'hidden'; continue; }
    const r = spot.getBoundingClientRect();
    Object.assign(fr.box.style, { visibility: fr.error ? 'hidden' : 'visible', left: (r.left - b.left + box.scrollLeft) + 'px',
      top: (r.top - b.top + box.scrollTop) + 'px', width: r.width + 'px', height: r.height + 'px' });
  }
}

// ---- in Playing Tabs' sockets ----

// what the sound view shows for such a tab: the video here, not the paused tab
soundHook('found', (found) => {
  for (const [id, fr] of peek.frames) {
    const f = found[id];
    if (!f || fr.error) continue;
    f.playing = fr.playing;
    if (f.info) f.info = { ...f.info, t: peekTime(fr), at: Date.now(), rate: fr.rate, paused: !fr.playing };
  }
});
// the tab's controls in the sound view work on the video here; previous / next go to the tab
// (the video here hands it its place first)
soundHook('steer', (t, cmd, arg) => {
  if (!peek.frames.has(t.id)) return false;
  if (cmd === 'prev' || cmd === 'next') {
    run(async () => { await peekStop(t.id, true); await playerDo(t, cmd, arg); });
    return true;
  }
  peekCmd(t.id, cmd, arg);
  return true;
});

// after every redraw of the list: players made, laid over their places, and the ones not needed
// any more gone: the view left or the tab no longer playing anything (the tab plays on from here),
// the tab closed or gone to another video (nothing to hand back)
hook('rendered', () => {
  if (!ui.audio) { for (const id of [...peek.on.keys()]) run(() => peekStop(id, true)); return; }
  for (const [id, on] of [...peek.on]) {
    const t = data && data.tabById[id];
    if (!t || !peekSame(peekSourceOf(t), on.src)) peekStop(id, false);
    else if (sound.ready && !sound.found[id]) run(() => peekStop(id, true));
  }
  for (const [id, on] of peek.on) if (!peek.frames.has(id)) { peekMake(id, on); peekTell(); }
  peekPlace();
  // a tab folding open or shut moves the places for a moment
  const until = Date.now() + 450;
  const follow = () => { peekPlace(); if (Date.now() < until && peek.frames.size) requestAnimationFrame(follow); };
  if (peek.frames.size) requestAnimationFrame(follow);
});
addEventListener('resize', () => { if (peek.frames.size) peekPlace(); });
new ResizeObserver(() => { if (peek.frames.size) peekPlace(); }).observe($('list'));
