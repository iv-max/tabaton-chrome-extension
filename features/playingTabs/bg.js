// Playing Tabs, the background part: each tab's sound settings, and a tab's volume set through
// its own player.
//
// The settings of every tab with sound are kept in the session (storage "audio"), in one shape
// for all three sound modules: volume (this module), ducker, dim, autopause and solo (Playing Tabs Plus),
// bypass, balance, device and routed (audio routing). A tab is on Bypass by default: its sound
// goes straight to the system, and its volume is the player's own, so the site's own slider
// moves with it.
//
// The other sound modules plug in through SOUND_BG; this file never calls them by name, so each
// of them can be left out of a build:
//   volume(tabId, s) → true when it set the volume itself (a tab that goes through the panel)
//   changed(tabId, s, patch) after a tab's settings changed
//   gone(tabId, was, a) → a closed tab: it clears its own part of the state (a) and may hand back
//     a function to run once the state is saved
//   reset(a) → Default on the view's row: each puts its own part back (a is the state before) and
//     may hand back a function to run once the fresh state is saved
//   bypass(on, a, restart) → Bypass all switched on or off (a.bypassAll is already the new one):
//     each changes its part of a and may hand back a function to run once a is saved (its result,
//     an object, goes back to the panel)

const AUDIO_DEFAULTS = { volume: 100, balance: 0, device: '', bypass: true, ducker: false, dim: 3, autopause: false };
const SOUND_BG = { volume: [], changed: [], gone: [], reset: [], bypass: [] };

async function audioState() {
  const { audio } = await chrome.storage.session.get('audio');
  const a = audio || {};
  // (what another module keeps here, Autopause's own list, stays as it is)
  return { ...a, tabs: a.tabs || {}, bypassAll: !!a.bypassAll, routedBefore: a.routedBefore || [],
    solo: a.solo || [], held: a.held || {} };
}
const saveAudio = (a) => chrome.storage.session.set({ audio: a });
const tabAudio = (a, id) => ({ ...AUDIO_DEFAULTS, ...(a.tabs[id] || {}) });

async function audioSet({ tabId, patch }) {
  const a = await audioState();
  const s = { ...tabAudio(a, tabId), ...(patch || {}) };
  a.tabs[tabId] = s;
  await saveAudio(a);
  let done = false;
  for (const fn of SOUND_BG.volume) done = (await fn(tabId, s)) || done;
  // on Bypass the volume is the player's own
  if (!done && 'volume' in (patch || {})) await playerVolume(tabId, s.volume);
  for (const fn of SOUND_BG.changed) await fn(tabId, s, patch || {});
}

async function audioTabGone(tabId) {
  const a = await audioState();
  const before = JSON.stringify(a);
  const was = a.tabs[tabId];
  delete a.tabs[tabId];
  const after = [];
  for (const fn of SOUND_BG.gone) {
    const next = await fn(tabId, was, a);
    if (next) after.push(next);
  }
  if (JSON.stringify(a) !== before) await saveAudio(a);
  for (const next of after) await next();
}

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
      new Promise((_, fail) => { timer = setTimeout(() => { slowTabs.set(tabId, Date.now() + 30000); fail(new Error(tx('sound_no_answer'))); }, 2000); })
    ]);
    slowTabs.delete(tabId);
    return res.map((r) => r && r.result);
  } catch (e) { return []; } finally { clearTimeout(timer); }
}

Object.assign(HANDLERS, { audioSet });
BG.tabRemoved.push(audioTabGone);
