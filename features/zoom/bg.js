// Per-tab zoom, the background's part: a tab zoomed from the panel keeps its own zoom, even when
// other tabs show the same site (Chrome otherwise zooms a whole site at once). Chrome forgets a
// tab's own zoom when the tab goes to another page, so it is put back each time a page loads.
// Kept in session storage as zoomTabs: { tabId: factor }.

const zoomState = async () => (await chrome.storage.session.get('zoomTabs')).zoomTabs || {};
const zoomApplying = new Set();

async function applyZoom(tabId, factor) {
  zoomApplying.add(tabId);
  try {
    await chrome.tabs.setZoomSettings(tabId, { mode: 'automatic', scope: 'per-tab' });
    await chrome.tabs.setZoom(tabId, factor);
  } finally { setTimeout(() => zoomApplying.delete(tabId), 300); }
}

// from the panel: this tab, to this factor (0 = back to Chrome's default for the site)
async function zoomSet({ tabId, factor }) {
  const all = await zoomState();
  if (!factor) {
    delete all[tabId];
    await chrome.storage.session.set({ zoomTabs: all });
    zoomApplying.add(tabId);
    try { await chrome.tabs.setZoom(tabId, 0); await chrome.tabs.setZoomSettings(tabId, { mode: 'automatic', scope: 'per-origin' }); }
    finally { setTimeout(() => zoomApplying.delete(tabId), 300); }
    return 0;
  }
  factor = Math.min(5, Math.max(0.25, Math.round(factor * 100) / 100));
  // kept only once Chrome took it: a page Chrome keeps from extensions (the Web Store, its own
  // pages) refuses, and then nothing is left to be put back on it at every load
  try { await applyZoom(tabId, factor); }
  catch (e) {
    if (all[tabId]) { delete all[tabId]; await chrome.storage.session.set({ zoomTabs: all }); }
    throw e;
  }
  all[tabId] = factor;
  await chrome.storage.session.set({ zoomTabs: all });
  return factor;
}

// from the panel (the magnifier held down): every tab back to its normal zoom, those zoomed from
// the panel and those zoomed for their whole site (with the keys or Chrome's menu) alike
async function zoomResetAll() {
  const own = await zoomState();
  await chrome.storage.session.set({ zoomTabs: {} });
  const tabs = await chrome.tabs.query({});
  await Promise.all(tabs.filter((t) => !t.discarded).map(async (t) => {
    const [z, s] = await Promise.all([chrome.tabs.getZoom(t.id).catch(() => null), chrome.tabs.getZoomSettings(t.id).catch(() => null)]);
    if (z == null) return;
    const normal = (s && s.defaultZoomFactor) || 1;
    if (!own[t.id] && Math.abs(z - normal) < 0.001) return;
    zoomApplying.add(t.id);
    try {
      if (own[t.id] || (s && s.scope === 'per-tab')) await chrome.tabs.setZoomSettings(t.id, { mode: 'automatic', scope: 'per-origin' });
      await chrome.tabs.setZoom(t.id, 0);
    } catch (e) { /* a page Chrome keeps to itself */ }
    finally { setTimeout(() => zoomApplying.delete(t.id), 300); }
  }));
  return true;
}

// a page loaded in a zoomed tab: its zoom comes back
chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.status !== 'complete') return;
  const all = await zoomState();
  if (!all[tabId]) return;
  const now = await chrome.tabs.getZoom(tabId).catch(() => null);
  // refused (the tab went to a page Chrome keeps from extensions): it is let go
  if (now != null && Math.abs(now - all[tabId]) > 0.001) {
    applyZoom(tabId, all[tabId]).catch(async () => {
      const left = await zoomState();
      delete left[tabId];
      await chrome.storage.session.set({ zoomTabs: left });
    });
  }
});
// zoomed by hand (Cmd/Ctrl and + or −) in a tab of its own: that is its zoom from now on
chrome.tabs.onZoomChange.addListener(async ({ tabId, newZoomFactor, zoomSettings }) => {
  if (zoomApplying.has(tabId) || !zoomSettings || zoomSettings.scope !== 'per-tab') return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  if (!tab || tab.status !== 'complete') return;
  const all = await zoomState();
  if (!all[tabId]) return;
  all[tabId] = newZoomFactor;
  await chrome.storage.session.set({ zoomTabs: all });
});
chrome.tabs.onRemoved.addListener(async (tabId) => {
  const all = await zoomState();
  if (all[tabId]) { delete all[tabId]; await chrome.storage.session.set({ zoomTabs: all }); }
});

Object.assign(HANDLERS, { zoomSet, zoomResetAll });
