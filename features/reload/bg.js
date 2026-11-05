// Auto-reload: a tab reloads itself every so often, set from its right-click menu. The interval
// can wander a little either way around the time set. The timers live here in the background,
// so they keep going with the panel closed; they end with the tab, or when Chrome closes.
//
// Kept in session storage as autoReload: { tabId: { every (s), spread (%, 0 = exact), next (ms),
// run: { dir, n } } }. A short timer does the reload on time; an alarm at the same moment wakes
// the background up should Chrome have put it to sleep meanwhile.

const RELOAD_ALARM = 'reload:';
const reloadTimers = new Map();
let reloadChain = Promise.resolve();
const reloadSerial = (fn) => { const p = reloadChain.then(fn); reloadChain = p.catch(() => {}); return p; };

const reloadState = async () => (await chrome.storage.session.get('autoReload')).autoReload || {};
const saveReloads = (all) => chrome.storage.session.set({ autoReload: all });

// the next wait: around the time set, by up to the share chosen, never on the same side of it
// more than twice in a row, and never very short
function nextReloadDelay(rec) {
  const base = rec.every * 1000;
  if (!rec.spread) { rec.run = null; return base; }
  let dir = Math.random() < 0.5 ? -1 : 1;
  if (rec.run && rec.run.n >= 2 && rec.run.dir === dir) dir = -dir;
  const d = Math.max(1000, base * 0.25, base * (1 + dir * Math.random() * (rec.spread / 100)));
  rec.run = rec.run && rec.run.dir === dir ? { dir, n: rec.run.n + 1 } : { dir, n: 1 };
  return Math.round(d);
}

function armReload(tabId, at) {
  clearTimeout(reloadTimers.get(tabId));
  reloadTimers.set(tabId, setTimeout(() => reloadDue(tabId), Math.max(0, at - Date.now())));
  chrome.alarms.create(RELOAD_ALARM + tabId, { when: Math.max(at, Date.now() + 1000) });
}

function disarmReload(tabId) {
  clearTimeout(reloadTimers.get(tabId));
  reloadTimers.delete(tabId);
  chrome.alarms.clear(RELOAD_ALARM + tabId).catch(() => {});
}

function reloadDue(tabId) {
  return reloadSerial(async () => {
    const all = await reloadState();
    const rec = all[tabId];
    if (!rec) { disarmReload(tabId); return; }
    // woken a little early (an alarm rounds its time): wait for the real moment
    if (rec.next - Date.now() > 800) { armReload(tabId, rec.next); return; }
    try { await chrome.tabs.reload(tabId); }
    catch (e) { delete all[tabId]; await saveReloads(all); disarmReload(tabId); return; }
    rec.next = Date.now() + nextReloadDelay(rec);
    await saveReloads(all);
    armReload(tabId, rec.next);
  });
}

async function autoReloadStart({ tabId, every, spread }) {
  every = Math.round(Number(every));
  if (!Number.isFinite(every) || every < 1 || every > 25 * 3600 + 59 * 60 + 59) throw new Error('Set a time from 1 second to 25 hours.');
  spread = spread ? Math.min(100, Math.max(10, Math.round(Number(spread) / 10) * 10)) : 0;
  await chrome.tabs.get(tabId);
  return reloadSerial(async () => {
    const all = await reloadState();
    const rec = { every, spread, run: null };
    rec.next = Date.now() + nextReloadDelay(rec);
    all[tabId] = rec;
    await saveReloads(all);
    armReload(tabId, rec.next);
    return rec;
  });
}

async function autoReloadStop({ tabId }) {
  return reloadSerial(async () => {
    const all = await reloadState();
    disarmReload(tabId);
    if (!all[tabId]) return;
    delete all[tabId];
    await saveReloads(all);
  });
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name.startsWith(RELOAD_ALARM)) reloadDue(Number(a.name.slice(RELOAD_ALARM.length)));
});
chrome.tabs.onRemoved.addListener((tabId) => autoReloadStop({ tabId }).catch(() => {}));

// the background was asleep, or has just started: put the timers back; anything overdue goes now
reloadSerial(async () => {
  const all = await reloadState();
  for (const [id, rec] of Object.entries(all)) armReload(Number(id), rec.next);
});

// ---- hard reload: the site's data cleared first ----
// wipes cookies and storage for this site only, then reloads past the cache
async function clearSiteAndReload({ tabId }) {
  const tab = await chrome.tabs.get(tabId);
  const url = tab.url || tab.pendingUrl || '';
  if (!/^https?:/.test(url)) throw new Error('This page has no site data to clear.');
  const origin = new URL(url).origin;
  await chrome.browsingData.remove({ origins: [origin] }, {
    cacheStorage: true, cookies: true, fileSystems: true, indexedDB: true,
    localStorage: true, serviceWorkers: true, webSQL: true
  });
  await chrome.tabs.reload(tabId, { bypassCache: true });
  return origin;
}

Object.assign(HANDLERS, { autoReloadStart, autoReloadStop, clearSiteAndReload });
