// Playing Tabs Plus, the background part: the ducker, solo and Autopause. None needs a tab's sound
// to be captured: all work on the pages' own audio and video.
//
// Ducker: while a ducker tab plays, every other tab with sound gets quieter, down to "Dim others
// to" (1 much quieter … 9 barely). Tabs that go through the panel (audio routing) are dimmed in its
// engine, the rest by turning down their audio and video elements.
//
// Solo: S on a tab adds it to the solo set (several can be on, like checkboxes). While the set is
// not empty every other tab that plays is paused, or muted when its sound has no audio or video
// element to pause. Taking the last S off plays and unmutes exactly the tabs solo stopped.
//
// Bypass all (a.bypassAll, the soundGlobal module's button) leaves both out while it is on: no tab
// is dimmed, the tabs Solo stopped play again, and the S stay where they are, to act again once
// Bypass is off. AutoPause is not touched by it.
//
// It plugs into Playing Tabs (playingTabs/bg.js) through SOUND_BG.

const webTab = (t) => !t.discarded && /^(https?|file):/.test(t.url || '');

// ---- the ducker ----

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

const duckApplied = new Map();   // tabId -> share of volume it is dimmed to now
let duckTimer = null, duckRound = 0, mediaTabs = new Set(), watchWaiting = false;

async function updateDucking() {
  const a = await audioState();
  // Bypass all: nothing dims, nothing is held by Solo, no watch runs
  if (a.bypassAll) {
    clearInterval(duckTimer);
    duckTimer = null;
    await applyDuck(new Map(), a);
    return;
  }
  const duckers = Object.entries(a.tabs).filter(([, s]) => s.ducker).map(([id, s]) => ({ id: Number(id), dim: Math.max(1, Math.min(9, s.dim ?? 3)) }));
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
  const share = sounding.length ? Math.min(...sounding.map((d) => d.dim)) / 10 : 1;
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
    let done = false;
    // @feature audioRouting
    // a tab that goes through the panel is dimmed in the engine
    if (a.tabs[id] && a.tabs[id].routed) { await engine({ cmd: 'duck', tabId: id, factor: f }).catch(() => {}); done = true; }
    // @end
    if (!done) await inPage(id, pageDuck, [f]);
    if (f >= 1) duckApplied.delete(id); else duckApplied.set(id, f);
  }
}

async function audioDuckReset() {
  const a = await audioState();
  for (const id of Object.keys(a.tabs)) a.tabs[id] = { ...a.tabs[id], ducker: false };
  await saveAudio(a);
  await updateDucking();
}

// ---- solo ----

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
    } else if (!a.bypassAll) {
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

// ---- Autopause ----
// A tab that starts playing pauses the other tabs that play; when it stops (paused, at its end or
// closed) exactly those play again, as with the play/pause for everything. For every tab
// (Settings › autoPause, the globe on the view's row) or for one tab (its own Autopause box).
// Tabs that have their own Autopause may play together. While solo is on, solo decides (not while
// Bypass all leaves Solo out).
// a.auto: { [tab that started]: { [tab it stopped]: 'paused' | 'muted' } }, kept with the sound
// state, so a held tab waits for the tab that holds it, and a chain unwinds in order.

const autoResumed = new Map();   // tabId -> until when its start is our own resume, not news

function pageAutoPause() {
  const out = [];
  const walk = (r) => { for (const m of r.querySelectorAll('video, audio')) out.push(m); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  // only what is heard: a muted video playing along is left alone
  const list = out.filter((m) => !m.paused && !m.ended && !m.muted && m.volume > 0);
  for (const m of list) m.pause();
  window.__tgpAuto = (window.__tgpAuto || []).concat(list);
  return list.length;
}
function pageAutoResume() {
  for (const m of window.__tgpAuto || []) if (m.isConnected) m.play().catch(() => {});
  window.__tgpAuto = [];
}

async function autoAllOn() {
  const { settings } = await chrome.storage.local.get('settings');
  return !!(settings && settings.autoPause);
}
const autoHolder = (a, id) => Object.keys(a.auto || {}).find((k) => a.auto[k][id]);

async function autoStarted(tabId) {
  const a = await audioState();
  if ((a.solo.length && !a.bypassAll) || (autoResumed.get(tabId) || 0) > Date.now()) return;
  a.auto = a.auto || {};
  // a tab played again by hand while another one held it is no longer held by it
  const was = autoHolder(a, tabId);
  if (was) {
    if (a.auto[was][tabId] === 'muted') await chrome.tabs.update(tabId, { muted: false }).catch(() => {});
    delete a.auto[was][tabId];
    if (!Object.keys(a.auto[was]).length) delete a.auto[was];
  }
  const mine = !!(a.tabs[tabId] && a.tabs[tabId].autopause);
  if (!mine && !(await autoAllOn())) { if (was) await saveAudio(a); return; }
  const list = a.auto[tabId] || {};
  const others = (await chrome.tabs.query({})).filter((t) => t.id !== tabId && webTab(t) && !a.held[t.id] &&
    !autoHolder(a, t.id) && !(mine && a.tabs[t.id] && a.tabs[t.id].autopause));
  const playing = await Promise.all(others.map(async (t) => t.audible || (await inPage(t.id, pageMediaPlaying)).some(Boolean)));
  for (const [i, t] of others.entries()) {
    if (!playing[i]) continue;
    // only the player is paused; a tab that cannot be paused is left alone (never muted)
    if ((await inPage(t.id, pageAutoPause)).some((n) => n > 0)) list[t.id] = 'paused';
  }
  if (Object.keys(list).length) a.auto[tabId] = list;
  await saveAudio(a);
}

// lets go of what a tab held: those tabs play again (their own start is then not news)
async function autoRelease(list) {
  for (const [id, how] of Object.entries(list || {})) {
    autoResumed.set(Number(id), Date.now() + 5000);
    if (how === 'paused') await inPage(Number(id), pageAutoResume);
    if (how === 'muted') await chrome.tabs.update(Number(id), { muted: false }).catch(() => {});
  }
}

async function autoStopped(tabId) {
  const a = await audioState();
  const list = a.auto && a.auto[tabId];
  if (!list) return;
  // held itself by a tab that started after it: it waits, and so do the tabs it holds
  if (autoHolder(a, tabId)) return;
  // only a quiet moment: its player still plays
  if ((await inPage(tabId, pageMediaPlaying)).some(Boolean)) return;
  delete a.auto[tabId];
  await saveAudio(a);
  await autoRelease(list);
}

// the globe held down: every tab's own AutoPause tick goes (the globe stays as it is)
async function audioAutoReset() {
  const a = await audioState();
  for (const id of Object.keys(a.tabs)) if (a.tabs[id].autopause) a.tabs[id] = { ...a.tabs[id], autopause: false };
  await saveAudio(a);
  await autoWire();
}

// every hold let go at once (Default on the view's row, below)
async function autoReleaseAll(a) {
  const all = a.auto || {};
  a.auto = {};
  for (const list of Object.values(all)) await autoRelease(list);
  await unmuteOurs();
}
// no tab stays silenced by Tabaton: every Chrome mute this extension set is taken off
async function unmuteOurs() {
  for (const t of await chrome.tabs.query({ muted: true })) {
    const m = t.mutedInfo || {};
    if (m.reason === 'extension' && m.extensionId === chrome.runtime.id) await chrome.tabs.update(t.id, { muted: false }).catch(() => {});
  }
}

// what starts it: the page's own media starting or stopping (its ear, autopause-watch.js), and
// Chrome's "playing sound" sign for sound without audio or video elements (a game)
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if (!('audible' in info)) return;
  serial(() => (info.audible ? autoStarted(tabId) : autoStopped(tabId))).catch(() => {});
});
chrome.runtime.onMessage.addListener((msg, sender) => {
  if (!msg || msg.type !== 'autoMedia' || !sender.tab) return false;
  const id = sender.tab.id;
  // a page that stopped is looked at a moment later: the next video of a list starts right away
  if (msg.playing) serial(() => autoStarted(id)).catch(() => {});
  else setTimeout(() => serial(() => autoStopped(id)).catch(() => {}), 800);
  return false;
});

// the ear goes into pages only while Autopause is on (for every tab, or for one), and comes out
// when it is off everywhere
const AUTO_WATCH = { id: 'tabaton-autopause', js: ['features/playingTabsPlus/autopause-watch.js'], matches: ['<all_urls>'], allFrames: true, runAt: 'document_idle' };
async function autoWire() {
  const a = await audioState();
  const want = (await autoAllOn()) || Object.values(a.tabs).some((s) => s.autopause);
  const now = (await chrome.scripting.getRegisteredContentScripts({ ids: [AUTO_WATCH.id] }).catch(() => [])).length > 0;
  if (!a.solo.length) await unmuteOurs();   // nothing of ours stays silenced (older versions muted)
  if (want === now) return;
  if (want) await chrome.scripting.registerContentScripts([AUTO_WATCH]).catch(() => {});
  else await chrome.scripting.unregisterContentScripts({ ids: [AUTO_WATCH.id] }).catch(() => {});
  // the pages open now: the ear goes in (or is told to be quiet)
  for (const t of (await chrome.tabs.query({})).filter(webTab)) {
    const target = { tabId: t.id, allFrames: true };
    if (want) chrome.scripting.executeScript({ target, files: AUTO_WATCH.js }).catch(() => {});
    else chrome.scripting.executeScript({ target, func: () => { window.__tabatonAutoOff = true; } }).catch(() => {});
  }
}
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.settings && !!(ch.settings.newValue || {}).autoPause !== !!(ch.settings.oldValue || {}).autoPause) serial(autoWire).catch(() => {});
});
BG.wake.push(() => serial(autoWire).catch(() => {}));

// ---- in Playing Tabs' sockets ----

// a ducker switched on or off, or its dim changed
SOUND_BG.changed.push(async (tabId, s, patch) => {
  if ('ducker' in patch || 'dim' in patch) await updateDucking();
  if ('autopause' in patch) await autoWire();
});
// a closed tab leaves the solo set (the last S gone: the paused tabs play again) and the dimmed
// ones; a ducker that closed lets the others back up once the state is saved
SOUND_BG.gone.push(async (tabId, was, a) => {
  // a closed tab that held others lets them play; one that was held leaves its holder's list
  let freed = null;
  if (a.auto) {
    freed = a.auto[tabId] || null;
    delete a.auto[tabId];
    for (const k of Object.keys(a.auto)) { delete a.auto[k][tabId]; if (!Object.keys(a.auto[k]).length) delete a.auto[k]; }
  }
  if (a.solo.includes(tabId) || a.held[tabId]) {
    a.solo = a.solo.filter((x) => x !== tabId);
    delete a.held[tabId];
    if (!a.solo.length) for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
  }
  duckApplied.delete(tabId);
  if (freed) return async () => { await autoRelease(freed); if (was && was.ducker) await updateDucking(); };
  return was && was.ducker ? updateDucking : null;
});
chrome.tabs.onUpdated.addListener((tabId, info) => {
  if ('audible' in info && duckTimer) serial(updateDucking).catch(() => {});
});

// Default (soundGlobal): the tabs Solo or AutoPause stopped play again, and AutoPause for every tab
// goes off too (the duckers, the S and each tab's own AutoPause go with the fresh state)
SOUND_BG.reset.push(async (a) => {
  for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
  await autoReleaseAll(a);
  const { settings } = await chrome.storage.local.get('settings');
  if (settings && settings.autoPause) await chrome.storage.local.set({ settings: { ...settings, autoPause: false } });
  return async () => { await updateDucking(); await autoWire(); };
});
// Bypass all on: the tabs Solo stopped play again (the S stay); on or off, the ducking follows
SOUND_BG.bypass.push(async (on, a) => {
  if (on) for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
  return () => updateDucking();
});

Object.assign(HANDLERS, { audioDuckReset, audioSolo, audioSoloOff, audioAutoReset });
// the worker may have slept: a ducker that is on keeps working
serial(updateDucking).catch(() => {});
