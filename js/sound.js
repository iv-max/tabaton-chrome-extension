// The sound view (♪): only tabs that play sound or hold paused audio or video.
//
// Each tab shows play/pause, S (solo) and × at all times. Its fold button opens Bypass, Volume,
// Balance, Device (a double-click resets each) and Ducker. A tab whose sound was changed from the default
// gets a pulsing note instead of the arrow, and the ♪ button pulses in the normal view, so
// changed tabs are easy to find. Where the sound goes is kept by the background (bg/audio.js);
// this file draws it and asks for the permissions only when a tab is taken off Bypass.

const SOUND_DEFAULTS = { volume: 100, balance: 0, device: '', bypass: true, ducker: false, dim: 3 };
const SOUND_POLL_MS = 2500;

const ICON_NOTE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 12.3V3.7l7-1.5v8.5" fill="none" stroke="currentColor" ' +
  'stroke-width="1.5" stroke-linejoin="round"/><ellipse cx="4.4" cy="12.4" rx="2" ry="1.6" fill="currentColor"/>' +
  '<ellipse cx="11.4" cy="10.8" rx="2" ry="1.6" fill="currentColor"/></svg>';
// a rubber duck seen from the side: body, head, beak, eye
const DUCK_SHAPES = '<path d="M1.6 8.1c1 .6 2.1.7 3.3.6 1.1-.1 2.2-.6 3.6-.6 1.5 0 2.6.4 3.6.1.8-.3 1.3-.8 1.6-1.5' +
  '.7.9 1 1.9 1 2.9 0 2.4-2.5 4-6.3 4C4 13.6 1.6 12 1.6 9.4z" fill="currentColor"/>' +
  '<circle cx="10.3" cy="5" r="2.6" fill="currentColor"/><path d="M12.5 4.2 15.3 5l-2.8 1z" fill="currentColor"/>' +
  '<circle cx="10.9" cy="4.3" r=".55" fill="var(--bg)"/>';
const ICON_DUCK = `<svg viewBox="0 0 16 16" aria-hidden="true">${DUCK_SHAPES}</svg>`;
const ICON_FULL = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.5 6V2.5H6M10 2.5h3.5V6M13.5 10v3.5H10M6 13.5H2.5V10" ' +
  'fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const ICON_PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5 3.2v9.6L12.8 8z" fill="currentColor"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4.5 3h2.6v10H4.5zM8.9 3h2.6v10H8.9z" fill="currentColor"/></svg>';
const ICON_CHEV = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.4 2.6 7.8 6 4.4 9.4" fill="none" stroke="currentColor" ' +
  'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';

const HINTS = {
  fold: 'Sound settings of this tab. A pulsing note means something here differs from the default.',
  play: 'Play or pause the audio or video on this page.',
  full: 'Full tab: the video fills its own tab, edge to edge, with its player\'s buttons. Press again, or Esc in the tab, to go back. A reload of the page also puts it back.',
  solo: 'Solo: only the tabs with S on keep playing, every other tab is paused. Take the last S off and they play again.',
  close: 'Close this tab.',
  bypass: 'Bypass: the sound goes straight to your system, untouched and with no delay. Untick it to set volume, balance and device here.',
  volume: 'Volume of this tab only, on top of the page\'s own volume. Double-click: back to 100%.',
  balance: 'Moves this tab\'s sound between the left and the right speaker. Double-click: back to the centre.',
  device: 'Which speakers or headphones play this tab. Double-click: back to the system device.',
  ducker: 'Ducker: while this tab plays, every other tab gets quieter. Several duckers dim the others but not each other.',
  dim: 'How quiet the other tabs get while a ducker plays: 9 barely quieter, 0 silent.',
  defaults: 'Every tab back to normal: full volume, centre, system device, Bypass, no duckers, no solo.',
  bypassAll: 'Bypass all: every tab straight to the system. Press again and the tabs that went through the panel do so again.',
  duckOff: 'Remove every ducker.',
  soloOff: 'Take every S off: the tabs Solo paused play again.'
};

const EMPTY_SOUND = () => ({ tabs: {}, bypassAll: false, routedBefore: [], solo: [], held: {} });
const sound = { found: {}, ready: false, state: EMPTY_SOUND(), perms: false, polling: false, touched: new Map(),
  devices: [], named: false, open: new Set(), timer: null, notice: null, deepBefore: false };

const soundOf = (id) => ({ ...SOUND_DEFAULTS, ...(sound.state.tabs[id] || {}) });
const isChanged = (s) => s.volume !== 100 || s.balance !== 0 || !!s.device || s.bypass === false || !!s.routed || !!s.ducker;
const sameSound = (a, b) => {
  const keys = new Set([...Object.keys(a || {}), ...Object.keys(b || {})]);
  for (const k of keys) if (JSON.stringify((a || {})[k]) !== JSON.stringify((b || {})[k])) return false;
  return true;
};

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
  const els = media().filter((m) => m.readyState > 0 && (m.currentTime > 0 || !m.paused));
  return els.length ? { playing: els.some((m) => !m.paused && !m.ended), video: els.some((m) => m.tagName === 'VIDEO'),
    full: !!window.__tgpFull } : (window.__tgpFull ? { playing: false, video: true, full: true, quiet: true } : null);
}

// ---- Full tab: a video player stretched edge to edge inside its own tab ----
// (these run inside the page; nothing is kept: a reload, Esc or the button again puts it back)

// the best video of a frame: a playing one first, then the biggest
function pageVideoInfo() {
  const vids = [];
  const walk = (r) => { for (const v of r.querySelectorAll('video')) vids.push(v); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  const shown = vids.filter((v) => area(v) > 0);
  if (!shown.length) return null;
  return { playing: shown.some((v) => !v.paused && !v.ended), area: Math.max(...shown.map(area)), url: location.href };
}

function pageFullTab(on) {
  const kept = window.__tgpFullEls || [];
  const restore = () => {
    for (let i = kept.length - 1; i >= 0; i--) {
      const { el, style } = kept[i];
      if (style == null) el.removeAttribute('style'); else el.setAttribute('style', style);
    }
    window.__tgpFullEls = [];
    if (window.__tgpFullKey) { removeEventListener('keydown', window.__tgpFullKey, true); window.__tgpFullKey = null; }
    window.__tgpFull = false;
    dispatchEvent(new Event('resize'));
  };
  if (!on) { if (kept.length || window.__tgpFull) restore(); return false; }
  if (window.__tgpFull) return true;
  const vids = [];
  const walk = (r) => { for (const v of r.querySelectorAll('video')) vids.push(v); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  const area = (v) => { const r = v.getBoundingClientRect(); return r.width * r.height; };
  const v = vids.filter((x) => area(x) > 0).sort((a, b) => ((b.paused ? 0 : 1) - (a.paused ? 0 : 1)) || (area(b) - area(a)))[0];
  if (!v) return false;
  const set = (el, props) => {
    kept.push({ el, style: el.getAttribute('style') });
    for (const [k, val] of Object.entries(props)) el.style.setProperty(k, val, 'important');
  };
  const up = (n) => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;
  // the player: the highest box around the video that is still about its size, so the player's
  // own buttons, drawn over the video, come along
  const r = v.getBoundingClientRect();
  let box = v;
  for (let p = up(v); p && p !== document.body && p !== document.documentElement; p = up(p)) {
    const q = p.getBoundingClientRect();
    if (q.width > r.width * 1.15 + 24 || q.height > r.height * 1.35 + 48) break;
    box = p;
  }
  set(box, { position: 'fixed', inset: '0', top: '0', left: '0', width: '100vw', height: '100vh', 'max-width': 'none',
    'max-height': 'none', margin: '0', 'z-index': '2147483647', background: '#000', transform: 'none' });
  for (let n = v; n && n !== box; n = up(n)) set(n, { width: '100%', height: '100%', 'max-width': 'none', 'max-height': 'none' });
  set(v, { 'object-fit': 'contain' });
  // boxes around it that would trap a fixed box or draw over it
  for (let n = up(box); n && n !== document.documentElement; n = up(n)) {
    const cs = getComputedStyle(n);
    if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || (cs.contain && cs.contain !== 'none')) {
      set(n, { transform: 'none', filter: 'none', perspective: 'none', contain: 'none' });
    }
    if (cs.position !== 'static' && cs.zIndex !== 'auto') set(n, { 'z-index': '2147483647' });
  }
  window.__tgpFullEls = kept;
  window.__tgpFull = true;
  window.__tgpFullKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); restore(); } };
  addEventListener('keydown', window.__tgpFullKey, true);
  dispatchEvent(new Event('resize'));
  return true;
}

// in the page itself, the frame that holds the player is stretched over the tab
function pageFullFrame(url) {
  const frames = [...document.querySelectorAll('iframe')];
  const area = (f) => { const r = f.getBoundingClientRect(); return r.width * r.height; };
  const f = frames.find((x) => x.src === url) || frames.find((x) => x.src && url.startsWith(x.src.split('#')[0])) ||
    frames.filter((x) => area(x) > 0).sort((a, b) => area(b) - area(a))[0];
  if (!f) return false;
  const kept = window.__tgpFullEls || [];
  const set = (el, props) => {
    kept.push({ el, style: el.getAttribute('style') });
    for (const [k, val] of Object.entries(props)) el.style.setProperty(k, val, 'important');
  };
  set(f, { position: 'fixed', inset: '0', top: '0', left: '0', width: '100vw', height: '100vh', 'max-width': 'none',
    'max-height': 'none', margin: '0', 'z-index': '2147483647', background: '#000', transform: 'none', border: '0' });
  for (let n = f.parentElement; n && n !== document.documentElement; n = n.parentElement) {
    const cs = getComputedStyle(n);
    if (cs.transform !== 'none' || cs.filter !== 'none' || cs.perspective !== 'none' || (cs.contain && cs.contain !== 'none')) {
      set(n, { transform: 'none', filter: 'none', perspective: 'none', contain: 'none' });
    }
    if (cs.position !== 'static' && cs.zIndex !== 'auto') set(n, { 'z-index': '2147483647' });
  }
  window.__tgpFullEls = kept;
  window.__tgpFull = true;
  if (!window.__tgpFullKey) {
    window.__tgpFullKey = (e) => {
      if (e.key !== 'Escape') return;
      for (let i = kept.length - 1; i >= 0; i--) {
        const { el, style } = kept[i];
        if (style == null) el.removeAttribute('style'); else el.setAttribute('style', style);
      }
      window.__tgpFullEls = [];
      removeEventListener('keydown', window.__tgpFullKey, true);
      window.__tgpFullKey = null;
      window.__tgpFull = false;
    };
    addEventListener('keydown', window.__tgpFullKey, true);
  }
  return true;
}

async function fullTab(t, on) {
  if (!on) await visitPage({ tabId: t.id, allFrames: true }, pageFullTab, [false]);
  else {
    const res = await visitPage({ tabId: t.id, allFrames: true }, pageVideoInfo);
    const best = res.filter((r) => r && r.result)
      .sort((a, b) => (b.result.playing - a.result.playing) || (b.result.area - a.result.area))[0];
    if (!best) { note('No video to stretch on this page.'); return; }
    await visitPage({ tabId: t.id, frameIds: [best.frameId] }, pageFullTab, [true]);
    if (best.frameId !== 0) await visitPage({ tabId: t.id, frameIds: [0] }, pageFullFrame, [best.result.url]);
  }
  sound.touched.set(t.id, Date.now());
  sound.found[t.id] = { ...(sound.found[t.id] || { media: true, playing: false }), video: true, full: on };
  render();
}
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
  const els = media().filter((m) => m.readyState > 0);
  if (play) {
    const last = window.__tgpPaused && window.__tgpPaused.isConnected ? window.__tgpPaused
      : els.find((m) => m.currentTime > 0) || els[0];
    if (last) last.play().catch(() => {});
    return !!last;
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
        const res = await visitPage({ tabId: t.id, allFrames: true }, soundProbe);
        const hits = res.map((r) => r && r.result).filter(Boolean);
        if (hits.length) found[t.id] = { media: hits.some((h) => !h.quiet), playing: hits.some((h) => h.playing),
          video: hits.some((h) => h.video), full: hits.some((h) => h.full) };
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
  const was = JSON.stringify(sound.found);
  sound.found = found;
  const first = !sound.ready;
  sound.ready = true;
  if (first || JSON.stringify(found) !== was) redrawSoon();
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
  ui.audio = on;
  document.body.classList.toggle('audioview', on);
  $('soundBtn').setAttribute('aria-pressed', String(on));
  $('soundBtn').title = on ? 'Back to all tabs' : 'Sound: tabs that play, or hold paused audio or video';
  // search here always looks at page text too, among these tabs only
  if (on) { sound.deepBefore = ui.deep; ui.deep = true; sound.ready = false; sound.found = {}; loadDevices(); }
  else { ui.deep = sound.deepBefore; sound.notice = null; }
  scheduleScan();
  if (on) startSoundPoll(); else stopSoundPoll();
  paintSoundBar();
  render();
}

function soundTabsShown() {
  let list = Object.keys(sound.found).map(Number).map((id) => data.tabById[id]).filter(Boolean);
  if (ui.query) list = list.filter((t) => matchesTab(t));
  const winPos = new Map(data.windows.map((w, i) => [w.id, i]));
  return list.sort((a, b) => (sound.found[b.id].playing - sound.found[a.id].playing) ||
    ((winPos.get(a.windowId) ?? 99) - (winPos.get(b.windowId) ?? 99)) || (a.index - b.index));
}

function renderSoundView() {
  if (!sound.ready) return [el('div', 'empty', 'Looking for tabs with sound…')];
  const list = soundTabsShown();
  if (!list.length) return [el('div', 'empty soundempty', ui.query ? 'No tabs with sound match the search.' : 'No tabs with active sound')];
  return list.map(renderSoundTab);
}

const hinted = (node, key) => { node.dataset.hint = HINTS[key]; return node; };

function renderSoundTab(t) {
  const st = soundOf(t.id);
  const f = sound.found[t.id] || {};
  const open = sound.open.has(t.id);
  const changed = isChanged(st);
  const box = el('div', 'sndbox' + (open ? ' open' : ''));
  box.dataset.fold = 'snd:' + t.id;
  const row = el('div', 'row sndrow');
  row.title = (tabTitle(t) || '') + '\n' + (t.url || '');

  const fold = hinted(el('button', 'chev sndfold' + (open ? ' open' : '') + (changed ? ' note changed' : '')), 'fold');
  fold.innerHTML = changed ? ICON_NOTE : ICON_CHEV;
  fold.setAttribute('aria-expanded', String(open));
  fold.setAttribute('aria-label', 'Sound settings');
  fold.onclick = (e) => {
    e.stopPropagation();
    open ? sound.open.delete(t.id) : sound.open.add(t.id);
    render();
  };

  const img = el('img');
  img.src = favicon(t.url);
  img.alt = '';
  const text = el('span', 'text');
  const w = data.windows.find((x) => x.id === t.windowId);
  const g = t.groupId !== -1 ? Object.values(data.items).find((x) => x.live && x.live.id === t.groupId) : null;
  text.append(highlighted('tname', tabTitle(t)), el('span', 'path', [w ? windowName(w) : '', g ? (g.title || 'group') : ''].filter(Boolean).join(' · ')));
  row.append(fold, img, text);
  if (st.ducker) {
    const d = el('span', 'sndduck');
    d.innerHTML = ICON_DUCK;
    d.title = 'Ducker: other tabs get quieter while this one plays';
    row.append(d);
  }
  // four corners: the video fills its tab (grey, shown while the pointer is on the row; black
  // while on), then a round play/pause like a player's, then S for solo
  if (f.video) {
    const full = hinted(el('button', 'sndfull' + (f.full ? ' on' : '')), 'full');
    full.type = 'button';
    full.innerHTML = ICON_FULL;
    full.setAttribute('aria-pressed', String(!!f.full));
    full.setAttribute('aria-label', 'Full tab');
    full.title = f.full ? 'Back to the normal player' : 'Full tab: the video fills its tab';
    full.onclick = (e) => { e.stopPropagation(); run(() => fullTab(t, !f.full)); };
    row.append(full);
  } else row.append(el('span', 'sndfull none'));
  if (f.media) {
    const play = hinted(el('button', 'sndplay' + (f.playing ? ' playing' : '')), 'play');
    play.type = 'button';
    play.innerHTML = f.playing ? ICON_PAUSE : ICON_PLAY;
    play.setAttribute('aria-label', f.playing ? 'Pause' : 'Play');
    play.title = f.playing ? 'Pause' : 'Play';
    play.onclick = (e) => { e.stopPropagation(); run(() => playPause(t, !f.playing)); };
    row.append(play);
  } else row.append(el('span', 'sndplay none'));
  const inSolo = sound.state.solo.includes(t.id);
  const solo = hinted(el('button', 'sndsolo' + (inSolo ? ' on' : ''), 'S'), 'solo');
  solo.type = 'button';
  solo.setAttribute('aria-pressed', String(inSolo));
  solo.setAttribute('aria-label', 'Solo');
  solo.title = inSolo ? 'Solo is on: take it off' : 'Solo: pause every other tab';
  solo.onclick = (e) => {
    e.stopPropagation();
    sound.state.solo = inSolo ? sound.state.solo.filter((x) => x !== t.id) : [...sound.state.solo, t.id];
    render();
    run(() => send({ type: 'audioSolo', tabId: t.id, on: !inSolo }));
  };
  row.append(solo);
  const close = hinted(iconBtn('close', 'Close tab', () => chrome.tabs.remove(t.id)), 'close');
  close.classList.add('sndx');
  row.append(close);
  row.onclick = () => run(async () => {
    await chrome.tabs.update(t.id, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
  });
  box.append(row);
  if (open) box.append(soundControls(t, st));
  return box;
}

async function playPause(t, play) {
  await visitPage({ tabId: t.id, allFrames: true }, soundToggle, [play]);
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

const balanceText = (b) => (b === 0 ? 'Centre' : (b < 0 ? 'L ' : 'R ') + Math.abs(b));

function soundControls(t, st) {
  const box = el('div', 'inner sndctl');
  const all = sound.state.bypassAll;
  const bypassed = st.bypass || all;

  // Bypass, ticked by default: straight to the system; the note beside it says when to use it
  const bpRow = hinted(el('div', 'opt sndbypass'), 'bypass');
  const { label: bpLabel, box: bp } = soundCheck(all ? 'Bypass (all)' : 'Bypass', bypassed);
  bp.disabled = all;
  bpRow.append(bpLabel, el('span', 'sndaside', bypassed ? 'Untick to set volume, balance and device'
    : 'If the delay is noticeable, use Bypass'));
  bp.onchange = () => {
    if (bp.checked) { setSound(t.id, { bypass: true, routed: false }); send({ type: 'audioStop', tabId: t.id }).catch((e) => note(e.message)); }
    else { bp.checked = true; routeTab(t, {}); }
  };
  box.append(bpRow);
  // Chrome wants the extension called on that tab first: say exactly what to do, right here
  if (sound.notice && sound.notice.tab === t.id && sound.notice.callout) {
    const call = el('div', 'sndcall');
    call.append(el('strong', null, 'Now press Alt+Shift+S'), el('span', null,
      ' on this tab (it is open now). Or right-click the page → "Send this tab\'s sound through the panel". ' +
      'If the keys do nothing, set them at chrome://extensions/shortcuts.'));
    box.append(call);
  }

  // what needs the tab to go through the panel: faded and asleep while on Bypass
  const routed = el('div', 'sndroute' + (bypassed ? ' asleep' : ''));
  const vol = range(0, 100, 1, st.volume);
  const volVal = el('span', 'num', st.volume + '%');
  vol.oninput = () => { volVal.textContent = vol.value + '%'; tweak(t.id, { volume: Number(vol.value) }); };
  routed.append(soundRow('Volume', 'volume', vol, volVal, () => tweak(t.id, { volume: 100 }, true)));
  const bal = range(-100, 100, 5, st.balance);
  const balVal = el('span', 'num', balanceText(st.balance));
  bal.oninput = () => { balVal.textContent = balanceText(Number(bal.value)); tweak(t.id, { balance: Number(bal.value) }); };
  routed.append(soundRow('Balance', 'balance', bal, balVal, () => tweak(t.id, { balance: 0 }, true)));
  const dev = el('select', 'grow');
  fillDevices(dev, st.device);
  dev.onchange = () => {
    if (dev.value === '__names') { dev.value = st.device || ''; openDeviceAccess(); return; }
    tweak(t.id, { device: dev.value }, true);
  };
  routed.append(soundRow('Device', 'device', dev, null, () => tweak(t.id, { device: '' }, true)));
  if (bypassed) {
    // asleep: hovering still explains each control, but a press on any of them is the same as
    // unticking Bypass (with Bypass all on, it does nothing)
    for (const c of routed.querySelectorAll('input, select, button')) c.tabIndex = -1;
    const wake = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'mousedown' && !all) routeTab(t, {});
    };
    for (const type of ['mousedown', 'click', 'keydown']) routed.addEventListener(type, wake, true);
  }
  box.append(routed);

  // the ducker works on Bypass too: it needs no capture; all on one line
  const dRow = hinted(el('div', 'opt sndducker'), 'ducker');
  const { label: dl, box: dc } = soundCheck('Ducker', st.ducker, ICON_DUCK);
  dc.onchange = () => tweak(t.id, { ducker: dc.checked }, true);
  const dim = range(0, 9, 1, st.dim);
  const dimVal = el('span', 'num dimval', String(st.dim));
  dim.disabled = !st.ducker;
  dim.oninput = () => { dimVal.textContent = dim.value; tweak(t.id, { dim: Number(dim.value) }); };
  const dimLabel = hinted(el('span', 'snddimlabel', 'Dim others to'), 'dim');
  dim.dataset.hint = HINTS.dim;
  dRow.append(dl, dimLabel, dim, dimVal);
  box.append(dRow);
  return box;
}

// a change made here is shown at once; the background keeps it and tells the engine
function setSound(id, patch) {
  sound.state.tabs[id] = { ...soundOf(id), ...patch };
}
const tweakTimers = new Map();
function tweak(id, patch, redraw) {
  setSound(id, patch);
  clearTimeout(tweakTimers.get(id));
  // only the settings travel; whether the tab is captured is the background's business
  const now = soundOf(id);
  const keep = { volume: now.volume, balance: now.balance, device: now.device, ducker: now.ducker, dim: now.dim };
  tweakTimers.set(id, setTimeout(() => send({ type: 'audioSet', tabId: id, patch: keep }).catch((e) => note(e.message)), 40));
  if (redraw) render();
  paintSoundBtn();
}

// ---- taking a tab off Bypass ----

function routeTab(t, patch) {
  if (!sound.perms) {
    chrome.permissions.request({ permissions: ['tabCapture', 'offscreen'] }).then((ok) => {
      sound.perms = ok;
      if (!ok) {
        sound.open.delete(t.id);
        setNotice(null);
        render();
        note('Without these permissions the tab keeps playing straight through your system.');
        return;
      }
      capture(t, patch);
    }, (e) => note(e.message || String(e)));
    return;
  }
  capture(t, patch);
}

function capture(t, patch) {
  // Chrome hands over a tab's sound only after the extension was called on that tab: open the
  // tab for the person and say, under the tab's row, which keys to press
  const fail = () => {
    sound.open.add(t.id);
    setNotice({ tab: t.id, go: true, callout: true,
      text: 'Now press Alt+Shift+S on that tab — it is open now. Chrome asks for this once per tab.' });
    render();
    run(async () => {
      await chrome.tabs.update(t.id, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
    });
  };
  try {
    chrome.tabCapture.getMediaStreamId({ targetTabId: t.id }, (streamId) => {
      if (chrome.runtime.lastError || !streamId) { fail(); return; }
      setNotice(null);
      run(() => send({ type: 'audioStart', tabId: t.id, streamId, patch }));
    });
  } catch (e) { fail(); }
}

// ---- the three buttons that replace the window filter in this view ----

$('sndDefault').onclick = () => run(async () => {
  if (!confirm('Put every tab back to normal?\n\nFull volume, centre, system device, Bypass, no duckers, no solo.')) return;
  sound.state = EMPTY_SOUND();
  await send({ type: 'audioDefaults' });
});
$('sndBypass').onclick = () => {
  if (!sound.state.bypassAll) { run(() => send({ type: 'audioBypassAll', on: true })); return; }
  // back from Bypass all: the tabs that went through the panel need fresh stream ids, asked for
  // right here inside the click
  const ids = sound.state.routedBefore || [];
  const asks = ids.map((tabId) => new Promise((done) => {
    try {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
        done(chrome.runtime.lastError || !streamId ? null : { tabId, streamId, patch: {} });
      });
    } catch (e) { done(null); }
  }));
  run(async () => {
    const restart = (await Promise.all(asks)).filter(Boolean);
    const r = await send({ type: 'audioBypassAll', on: false, restart });
    const missed = ids.length - restart.length + ((r && r.failed) || 0);
    if (missed) note(`${missed} tab${missed > 1 ? 's' : ''} stayed on Bypass: Chrome wants the extension called on them again (Alt+Shift+S).`);
  });
};
$('sndDuckOff').onclick = () => run(() => send({ type: 'audioDuckReset' }));
$('sndSoloOff').onclick = () => { sound.state.solo = []; render(); run(() => send({ type: 'audioSoloOff' })); };

// ---- devices ----

async function loadDevices() {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    sound.devices = all.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default');
    sound.named = sound.devices.some((d) => d.label);
  } catch (e) { sound.devices = []; sound.named = false; }
}
navigator.mediaDevices && navigator.mediaDevices.addEventListener('devicechange', () => loadDevices().then(() => ui.audio && render()));

function fillDevices(select, current) {
  const add = (value, label) => { const o = el('option', null, label); o.value = value; select.append(o); };
  add('', 'System default');
  for (const d of sound.devices) if (d.label) add(d.deviceId, d.label);
  if (!sound.named) add('__names', 'Show my devices…');
  select.value = current && [...select.options].some((o) => o.value === current) ? current : '';
}

function openDeviceAccess() {
  chrome.windows.create({ url: chrome.runtime.getURL('audio-access.html'), type: 'popup', width: 440, height: 300, focused: true });
}

// ---- the bar at the bottom: a message about the open tab, and what the control under the pointer does ----

function setNotice(n) { sound.notice = n; paintSoundBar(); }

function paintSoundBar() {
  const bar = $('soundBar');
  const n = sound.notice;
  const openNeedingPerms = !sound.perms && [...sound.open].some((id) => sound.found[id] && soundOf(id).bypass);
  const text = n ? n.text : openNeedingPerms
    ? 'To set volume, balance or device, untick Bypass: Chrome then asks for permission to send this tab\'s sound through the panel.'
    : '';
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
for (const [id, key] of [['sndDefault', 'defaults'], ['sndBypass', 'bypassAll'], ['sndDuckOff', 'duckOff'], ['sndSoloOff', 'soloOff']]) {
  $(id).addEventListener('mouseenter', () => {
    if (!ui.audio || settings.soundHints === false) return;
    $('soundHint').textContent = HINTS[key];
    paintSoundBar();
  });
  $(id).addEventListener('mouseleave', () => { $('soundHint').textContent = ''; paintSoundBar(); });
}

// ---- the ♪ button: pulses while any tab's sound differs from the default ----

function paintSoundBtn() {
  const live = (id) => !data || data.tabById[id];
  const changed = sound.state.bypassAll || sound.state.solo.some(live) ||
    Object.entries(sound.state.tabs).some(([id, s]) => live(id) && isChanged({ ...SOUND_DEFAULTS, ...s }));
  $('soundBtn').classList.toggle('changed', changed);
  $('sndBypass').setAttribute('aria-pressed', String(!!sound.state.bypassAll));
  $('sndSoloOff').disabled = !sound.state.solo.length;
}

function soundStateChanged(next) {
  const fresh = { ...EMPTY_SOUND(), ...(next || {}) };
  fresh.tabs = fresh.tabs || {};
  fresh.solo = fresh.solo || [];
  const same = sameSound(fresh.tabs, sound.state.tabs) && fresh.bypassAll === sound.state.bypassAll &&
    JSON.stringify([...fresh.solo].sort()) === JSON.stringify([...sound.state.solo].sort());
  sound.state = fresh;
  // the tab asked for has gone through the panel: the message about the keys is done
  if (sound.notice && sound.notice.callout && (fresh.tabs[sound.notice.tab] || {}).routed) {
    sound.notice = null;
    paintSoundBar();
    redrawSoon();
  }
  paintSoundBtn();
  if (!same && ui.audio) redrawSoon();
}

$('soundBtn').onclick = () => setSoundView(!ui.audio);

chrome.storage.session.get('audio').then(({ audio }) => soundStateChanged(audio));
const checkSoundPerms = () => chrome.permissions.contains({ permissions: ['tabCapture', 'offscreen'] })
  .then((ok) => { sound.perms = ok; paintSoundBar(); });
checkSoundPerms();
chrome.permissions.onAdded.addListener(checkSoundPerms);
chrome.permissions.onRemoved.addListener(checkSoundPerms);
