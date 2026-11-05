// Sound: where each tab's sound goes, and the ducker.
//
// By default every tab is on Bypass: its sound goes straight to the system, untouched and
// without delay. A tab taken off Bypass is captured (Chrome's tabCapture) and played by the
// hidden engine page (offscreen.html) with its own volume, balance and output device.
// Capturing needs extra permissions, asked for only then, and Chrome allows it only for a tab
// on which the extension was called (its icon, its shortcut or its item in the page menu).
//
// The ducker needs no capture: while a ducker tab plays, every other tab with sound gets
// quieter, down to "Dim others to" (0 silent … 9 untouched). Captured tabs are dimmed in the
// engine, the rest by turning down their audio and video elements.

const AUDIO_DEFAULTS = { volume: 100, balance: 0, device: '', bypass: true, ducker: false, dim: 3 };

async function audioState() {
  const { audio } = await chrome.storage.session.get('audio');
  const a = audio || {};
  return { tabs: a.tabs || {}, bypassAll: !!a.bypassAll, routedBefore: a.routedBefore || [],
    solo: a.solo || [], held: a.held || {} };
}
const saveAudio = (a) => chrome.storage.session.set({ audio: a });
const tabAudio = (a, id) => ({ ...AUDIO_DEFAULTS, ...(a.tabs[id] || {}) });
const hasCapture = () => chrome.permissions.contains({ permissions: ['tabCapture', 'offscreen'] });

async function ensureEngine() {
  const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open.length) return;
  await chrome.offscreen.createDocument({ url: 'features/sound/offscreen.html', reasons: ['USER_MEDIA'],
    justification: 'Plays the sound of tabs you send through the panel on the output device you picked.' });
}
async function closeEngineIfIdle(a) {
  if (Object.values(a.tabs).some((s) => s.routed)) return;
  if (!chrome.offscreen) return;
  const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open.length) await chrome.offscreen.closeDocument().catch(() => {});
}
async function engine(msg) {
  const r = await chrome.runtime.sendMessage({ ...msg, to: 'engine' });
  if (!r || !r.ok) throw new Error((r && r.error) || 'The sound engine did not answer.');
  return r;
}

// a stream id for this tab was just granted: start sending it through the engine
async function audioStart({ tabId, streamId, patch }) {
  const a = await audioState();
  const s = { ...tabAudio(a, tabId), ...(patch || {}), bypass: false };
  await ensureEngine();
  try {
    await engine({ cmd: 'start', tabId, streamId, settings: s, duck: duckApplied.get(tabId) || 1 });
  } catch (e) {
    throw new Error('Chrome did not hand over the sound of this tab: ' + e.message);
  }
  a.tabs[tabId] = { ...s, routed: true };
  await saveAudio(a);
  // the panel's engine sets the volume now: the player itself goes back to full
  if (s.volume !== 100) await playerVolume(tabId, 100);
  await updateDucking();
}

async function audioSet({ tabId, patch }) {
  const a = await audioState();
  const s = { ...tabAudio(a, tabId), ...(patch || {}) };
  a.tabs[tabId] = s;
  await saveAudio(a);
  if (s.routed) await engine({ cmd: 'update', tabId, settings: s }).catch(() => {});
  // on Bypass the volume is the player's own
  else if ('volume' in (patch || {})) await playerVolume(tabId, s.volume);
  if ('ducker' in (patch || {}) || 'dim' in (patch || {})) await updateDucking();
}

// back to Bypass: the capture ends and Chrome plays the tab itself again; settings are kept
async function audioStop({ tabId }) {
  const a = await audioState();
  const s = tabAudio(a, tabId);
  if (s.routed) await engine({ cmd: 'stop', tabId }).catch(() => {});
  a.tabs[tabId] = { ...s, routed: false, bypass: true };
  await saveAudio(a);
  await closeEngineIfIdle(a);
  if (s.volume !== 100) await playerVolume(tabId, s.volume);
}

// Bypass all: every tab straight to the system; switched off again, the tabs that went
// through the panel before do so again (the panel hands over fresh stream ids for them)
async function audioBypassAll({ on, restart }) {
  const a = await audioState();
  if (on) {
    a.routedBefore = Object.entries(a.tabs).filter(([, s]) => s.routed).map(([id]) => Number(id));
    for (const id of a.routedBefore) {
      await engine({ cmd: 'stop', tabId: id }).catch(() => {});
      a.tabs[id] = { ...tabAudio(a, id), routed: false, bypass: true };
      if (a.tabs[id].volume !== 100) await playerVolume(id, a.tabs[id].volume);
    }
    a.bypassAll = true;
    await saveAudio(a);
    await closeEngineIfIdle(a);
    return { stopped: a.routedBefore.length };
  }
  a.bypassAll = false;
  a.routedBefore = [];
  await saveAudio(a);
  let failed = 0;
  for (const r of restart || []) {
    try { await audioStart(r); } catch (e) { failed++; }
  }
  return { failed };
}

// Default: every tab back to how Chrome plays it — full volume, centre, system device, Bypass,
// no duckers, Bypass all off
async function audioDefaults() {
  const a = await audioState();
  for (const [id, s] of Object.entries(a.tabs)) {
    if (s.routed) await engine({ cmd: 'stop', tabId: Number(id) }).catch(() => {});
    else if (s.volume != null && s.volume !== 100) await playerVolume(Number(id), 100);
  }
  for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
  const fresh = { tabs: {}, bypassAll: false, routedBefore: [], solo: [], held: {} };
  await saveAudio(fresh);
  await closeEngineIfIdle(fresh);
  await updateDucking();
}

async function audioDuckReset() {
  const a = await audioState();
  for (const id of Object.keys(a.tabs)) a.tabs[id] = { ...a.tabs[id], ducker: false };
  await saveAudio(a);
  await updateDucking();
}

async function audioEnded({ tabId }) {
  const a = await audioState();
  if (!a.tabs[tabId]) return;
  a.tabs[tabId] = { ...a.tabs[tabId], routed: false, bypass: true };
  await saveAudio(a);
}

async function audioTabGone(tabId) {
  const a = await audioState();
  if (a.solo.includes(tabId) || a.held[tabId]) {
    a.solo = a.solo.filter((x) => x !== tabId);
    delete a.held[tabId];
    if (!a.solo.length) for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
    await saveAudio(a);
  }
  if (!a.tabs[tabId]) return;
  const was = a.tabs[tabId];
  delete a.tabs[tabId];
  duckApplied.delete(tabId);
  await saveAudio(a);
  if (was.routed) await engine({ cmd: 'stop', tabId }).catch(() => {});
  await closeEngineIfIdle(a);
  if (was.ducker) await updateDucking();
}

// ---- the ducker ----

// run inside the page's own world: the player's own volume, so its own slider moves too.
// YouTube is told through its player's commands (it then keeps the volume itself); any other
// player through its audio and video, and a video that starts later (the next one) gets the
// same volume when it starts
function pagePlayerVolume(v) {
  const yt = /(^|\.)youtube\.com$/.test(location.hostname) && document.getElementById('movie_player');
  if (yt && typeof yt.setVolume === 'function') {
    yt.setVolume(v);
    if (v > 0 && yt.isMuted && yt.isMuted()) yt.unMute();
    return true;
  }
  const out = [];
  const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  for (const m of out) m.volume = Math.max(0, Math.min(1, v / 100));
  window.__tgpVol = v;
  if (!window.__tgpVolHook) {
    window.__tgpVolHook = true;
    document.addEventListener('play', (e) => {
      const m = e.target;
      if (window.__tgpVol != null && window.__tgpVol !== 100 && m && 'volume' in m) m.volume = window.__tgpVol / 100;
    }, true);
  }
  return out.length > 0;
}
const playerVolume = (tabId, v) => inPage(tabId, pagePlayerVolume, [v], 'MAIN');

// run inside a page: are its audio or video elements playing? (a player's shadow DOM included)
function pageMediaPlaying() {
  const media = () => {
    const out = [...document.querySelectorAll('video, audio')];
    if (out.length) return out;
    const c = window.__tgpHosts, n = document.getElementsByTagName('*').length;
    const hosts = c && c.n === n ? c.h : (window.__tgpHosts = { n, h: [...document.querySelectorAll('*')].filter((e) => e.shadowRoot) }).h;
    const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
    for (const h of hosts) if (h.shadowRoot) walk(h.shadowRoot);
    return out;
  };
  return media().some((m) => !m.paused && !m.ended && m.readyState > 2);
}
function pageHasMedia() {
  const media = () => {
    const out = [...document.querySelectorAll('video, audio')];
    if (out.length) return out;
    const c = window.__tgpHosts, n = document.getElementsByTagName('*').length;
    const hosts = c && c.n === n ? c.h : (window.__tgpHosts = { n, h: [...document.querySelectorAll('*')].filter((e) => e.shadowRoot) }).h;
    const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
    for (const h of hosts) if (h.shadowRoot) walk(h.shadowRoot);
    return out;
  };
  return media().some((m) => m.readyState > 0 && (m.currentTime > 0 || !m.paused));
}
// run inside a page: scale its audio and video down to a share of their own volume, or back
function pageDuck(f) {
  const media = () => {
    const out = [...document.querySelectorAll('video, audio')];
    if (out.length) return out;
    const c = window.__tgpHosts, n = document.getElementsByTagName('*').length;
    const hosts = c && c.n === n ? c.h : (window.__tgpHosts = { n, h: [...document.querySelectorAll('*')].filter((e) => e.shadowRoot) }).h;
    const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
    for (const h of hosts) if (h.shadowRoot) walk(h.shadowRoot);
    return out;
  };
  const kept = (window.__tgpDuck ||= new WeakMap());
  for (const m of media()) {
    if (!kept.has(m)) kept.set(m, m.volume);
    m.volume = Math.max(0, Math.min(1, kept.get(m) * f));
    if (f >= 1) kept.delete(m);
  }
}

// a short visit to every frame of a page: no waiting for a page still loading, and never more
// than a moment, so a stuck page cannot hold up the background; a page that did not answer is
// left alone for half a minute (or until it loads again)
const slowTabs = new Map();
chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.status === 'loading') slowTabs.delete(id); });
async function inPage(tabId, func, args = [], world) {
  if ((slowTabs.get(tabId) || 0) > Date.now()) return [];
  let timer;
  try {
    const res = await Promise.race([
      chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func, args, injectImmediately: true, ...(world ? { world } : {}) }),
      new Promise((_, fail) => { timer = setTimeout(() => { slowTabs.set(tabId, Date.now() + 30000); fail(new Error('no answer')); }, 2000); })
    ]);
    slowTabs.delete(tabId);
    return res.map((r) => r && r.result);
  } catch (e) { return []; } finally { clearTimeout(timer); }
}
const webTab = (t) => !t.discarded && /^(https?|file):/.test(t.url || '');

const duckApplied = new Map();   // tabId -> share of volume it is dimmed to now
let duckTimer = null, duckRound = 0, mediaTabs = new Set(), watchWaiting = false;

async function updateDucking() {
  const a = await audioState();
  const duckers = Object.entries(a.tabs).filter(([, s]) => s.ducker).map(([id, s]) => ({ id: Number(id), dim: s.dim ?? 3 }));
  // one watch every 1.5 s while a ducker or a solo is on
  if (!duckers.length && !a.solo.length) {
    clearInterval(duckTimer);
    duckTimer = null;
  } else if (!duckTimer) {
    // a watch round waits its turn behind the person's own commands, and never piles up
    duckTimer = setInterval(() => {
      if (watchWaiting) return;
      watchWaiting = true;
      serial(updateDucking).catch(() => {}).finally(() => { watchWaiting = false; });
    }, 1500);
  }
  if (a.solo.length) await enforceSolo(a);
  if (!duckers.length) {
    await applyDuck(new Map(), a);
    return;
  }
  const tabs = await chrome.tabs.query({});
  const byId = new Map(tabs.map((t) => [t.id, t]));
  const sounding = [];
  await Promise.all(duckers.map(async (d) => {
    const t = byId.get(d.id);
    if (!t) return;
    if (t.audible || (webTab(t) && (await inPage(t.id, pageMediaPlaying)).some(Boolean))) sounding.push(d);
  }));
  const share = sounding.length ? Math.min(...sounding.map((d) => d.dim)) / 9 : 1;
  // which other tabs hold sound: looked up again every few rounds, audible ones always
  if (share < 1 && duckRound++ % 6 === 0) {
    const found = new Set();
    await Promise.all(tabs.filter(webTab).map(async (t) => { if ((await inPage(t.id, pageHasMedia)).some(Boolean)) found.add(t.id); }));
    mediaTabs = found;
  }
  const isDucker = new Set(duckers.map((d) => d.id));
  const target = new Map();
  if (share < 1) {
    for (const t of tabs) {
      if (isDucker.has(t.id)) continue;
      if (t.audible || mediaTabs.has(t.id) || (a.tabs[t.id] && a.tabs[t.id].routed)) target.set(t.id, share);
    }
  }
  await applyDuck(target, a);
}

async function applyDuck(target, a) {
  for (const id of new Set([...duckApplied.keys(), ...target.keys()])) {
    const f = target.get(id) ?? 1;
    if ((duckApplied.get(id) ?? 1) === f) continue;
    const routed = a.tabs[id] && a.tabs[id].routed;
    if (routed) await engine({ cmd: 'duck', tabId: id, factor: f }).catch(() => {});
    else await inPage(id, pageDuck, [f]);
    if (f >= 1) duckApplied.delete(id); else duckApplied.set(id, f);
  }
}

// ---- solo ----
//
// S on a tab adds it to the solo set (several can be on, like checkboxes). While the set is not
// empty every other tab that plays is paused, or muted when its sound has no audio or video
// element to pause. Taking the last S off plays and unmutes exactly the tabs solo stopped.

function pageSoloPause() {
  const media = () => {
    const out = [...document.querySelectorAll('video, audio')];
    if (out.length) return out;
    const c = window.__tgpHosts, n = document.getElementsByTagName('*').length;
    const hosts = c && c.n === n ? c.h : (window.__tgpHosts = { n, h: [...document.querySelectorAll('*')].filter((e) => e.shadowRoot) }).h;
    const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
    for (const h of hosts) if (h.shadowRoot) walk(h.shadowRoot);
    return out;
  };
  const list = [];
  for (const m of media()) if (!m.paused && !m.ended) { m.pause(); list.push(m); }
  window.__tgpSolo = (window.__tgpSolo || []).concat(list);
  return list.length;
}
function pageSoloResume() {
  for (const m of window.__tgpSolo || []) if (m.isConnected) m.play().catch(() => {});
  window.__tgpSolo = [];
}

async function holdTab(a, t) {
  if (a.held[t.id]) return;
  const paused = (await inPage(t.id, pageSoloPause)).some((n) => n > 0);
  if (paused) a.held[t.id] = 'paused';
  else if (t.audible && !(t.mutedInfo && t.mutedInfo.muted)) {
    await chrome.tabs.update(t.id, { muted: true }).catch(() => {});
    a.held[t.id] = 'muted';
  }
}

async function releaseTab(a, id) {
  const how = a.held[id];
  delete a.held[id];
  if (how === 'paused') await inPage(id, pageSoloResume);
  if (how === 'muted') await chrome.tabs.update(id, { muted: false }).catch(() => {});
}

// every tab outside the solo set that plays now is stopped
async function enforceSolo(a) {
  const keep = new Set(a.solo);
  let changed = false;
  // every page is asked at once; then the playing ones are paused one by one
  const others = (await chrome.tabs.query({})).filter((t) => !keep.has(t.id) && !a.held[t.id] && webTab(t));
  const playing = await Promise.all(others.map(async (t) => t.audible || (await inPage(t.id, pageMediaPlaying)).some(Boolean)));
  for (const [i, t] of others.entries()) {
    if (!playing[i]) continue;
    await holdTab(a, t);
    changed = changed || !!a.held[t.id];
  }
  if (changed) await saveAudio(a);
}

async function audioSolo({ tabId, on }) {
  const a = await audioState();
  if (on) {
    if (!a.solo.includes(tabId)) a.solo.push(tabId);
    if (a.held[tabId]) await releaseTab(a, tabId);
  } else {
    a.solo = a.solo.filter((x) => x !== tabId);
    if (!a.solo.length) {
      for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
    } else {
      const t = await chrome.tabs.get(tabId).catch(() => null);
      if (t) await holdTab(a, t);
    }
  }
  await saveAudio(a);
  await updateDucking();
}

async function audioSoloOff() {
  const a = await audioState();
  a.solo = [];
  for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
  await saveAudio(a);
  await updateDucking();
}

// ---- calling the extension on a tab: its shortcut and its page menu item ----

function captureFromGesture(tabId) {
  if (!chrome.tabCapture) return;
  // Chrome wants this call right inside the click or key press
  chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
    if (chrome.runtime.lastError || !streamId) return;
    serial(() => audioStart({ tabId, streamId })).catch(() => {});
  });
}

async function setupSoundMenu() {
  if (!chrome.contextMenus) return;
  await chrome.contextMenus.removeAll();
  if (await hasCapture()) {
    chrome.contextMenus.create({ id: 'routeSound', title: "Send this tab's sound through the panel",
      contexts: ['page', 'video', 'audio'] });
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'routeSound' && tab) captureFromGesture(tab.id);
});
chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === 'route-sound' && tab) captureFromGesture(tab.id);
});
// one at a time, so the menu item is never created twice
chrome.permissions.onAdded.addListener(() => serial(setupSoundMenu).catch(() => {}));
chrome.permissions.onRemoved.addListener(() => serial(setupSoundMenu).catch(() => {}));
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if ('audible' in info && duckTimer) serial(updateDucking).catch(() => {});
});

Object.assign(HANDLERS, { audioStart, audioSet, audioStop, audioBypassAll, audioDuckReset, audioDefaults, audioEnded, audioSolo, audioSoloOff });
BG.wake.push(() => serial(setupSoundMenu).catch(() => {}));
BG.tabRemoved.push(audioTabGone);
// the worker may have slept: a ducker that is on keeps working
serial(updateDucking).catch(() => {});
