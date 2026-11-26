// Favourites (★), the background's part. It keeps the one record of stars, favs:
//   { v: 2, t: { tuid: address }, g: { uid: 1 }, w: { wuid: 1 }, open: { tabId: tuid } }
// A tab is starred as itself, not by its address: it gets its own id (tuid), which the core writes
// with the tab into the records of its group and its window and into its closed record, and gives
// back to the tab opened again from any of those (BG.tabInfo, BG.tabsOpened). So two tabs with one
// address have stars of their own. Chrome gives tabs new ids when it starts again: then a starred
// tab is found again by its address (the first open tab with it that is not starred yet).
// What is starred is kept when the closed lists are cleared or trimmed.
// Light: one small record, read only when a snapshot runs or a star is set.

// stars kept by address (1.5.49–1.5.50) go, once, to the first tab with that address: an open one,
// else a closed tab, else a tab in a closed window or group
async function favMigrate(favs, tabs) {
  const old = favs.t || {};
  const next = { v: 2, t: {}, g: favs.g || {}, w: favs.w || {}, open: {} };
  const urls = Object.keys(old);
  if (!urls.length) return next;
  const { closedTabs = [], windows = {}, groups = {} } = await chrome.storage.local.get(['closedTabs', 'windows', 'groups']);
  let ct = false, wd = false, gd = false;
  for (const url of urls) {
    const T = crypto.randomUUID();
    const tab = tabs.find((x) => x.url === url && !next.open[x.id]);
    if (tab) { next.open[tab.id] = T; next.t[T] = url; continue; }
    const rec = closedTabs.find((r) => r.url === url && !r.tuid);
    if (rec) { rec.tuid = T; next.t[T] = url; ct = true; continue; }
    const inRec = (list) => { for (const r of list) { const x = (r.tabs || []).find((y) => y && y.url === url && !y.tuid); if (x) { x.tuid = T; return true; } } return false; };
    if (inRec(Object.values(windows))) { next.t[T] = url; wd = true; continue; }
    if (inRec(Object.values(groups))) { next.t[T] = url; gd = true; }
  }
  const put = {};
  if (ct) put.closedTabs = closedTabs;
  if (wd) put.windows = windows;
  if (gd) put.groups = groups;
  if (Object.keys(put).length) await chrome.storage.local.set(put);
  return next;
}

// the stars, with the open tabs they are on checked against the tabs open now
async function favLoad(tabs) {
  let { favs } = await chrome.storage.local.get('favs');
  favs = favs || {};
  const before = JSON.stringify(favs);
  if (favs.v !== 2) favs = await favMigrate(favs, tabs);
  favs.t = favs.t || {}; favs.g = favs.g || {}; favs.w = favs.w || {}; favs.open = favs.open || {};
  const byId = new Map(tabs.map((x) => [String(x.id), x]));
  // a first look in this run of Chrome (the session store is empty): tab ids may be new ones
  const { favRun } = await chrome.storage.session.get('favRun');
  for (const [id, T] of Object.entries(favs.open)) {
    const tab = byId.get(id);
    const url = tab && (tab.url || tab.pendingUrl);
    if (!tab || !favs.t[T] || (!favRun && url !== favs.t[T])) { delete favs.open[id]; continue; }
    if (url && url !== favs.t[T]) favs.t[T] = url;   // the tab went to another page: its star goes along
  }
  if (!favRun) {
    const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
    const held = new Set([...Object.values(favs.open), ...closedTabs.map((r) => r.tuid).filter(Boolean)]);
    for (const [T, url] of Object.entries(favs.t)) {
      if (held.has(T)) continue;
      const tab = tabs.find((x) => (x.url || x.pendingUrl) === url && !favs.open[x.id]);
      if (tab) favs.open[tab.id] = T;
    }
    await chrome.storage.session.set({ favRun: 1 });
  }
  if (JSON.stringify(favs) !== before) await chrome.storage.local.set({ favs });
  return favs;
}

BG.tabInfo.push(async (tabs) => {
  const favs = await favLoad(tabs);
  return (t) => (favs.open[t.id] ? { tuid: favs.open[t.id] } : null);
});

// a tab opened again from a record takes its star back
BG.tabsOpened.push(async (pairs) => {
  const { favs } = await chrome.storage.local.get('favs');
  if (!favs || favs.v !== 2) return;
  const open = favs.open || {};
  const taken = new Set(Object.values(open));
  let dirty = false;
  for (const { id, rec } of pairs) {
    const T = rec && rec.tuid;
    if (!T || !favs.t[T] || taken.has(T)) continue;
    open[id] = T; taken.add(T); dirty = true;
  }
  if (dirty) await chrome.storage.local.set({ favs: { ...favs, open } });
});

// a star set or taken off: a group ('g', uid), a window ('w', wuid), an open tab (tabId) or a
// closed tab (cid)
HANDLERS.favToggle = async ({ kind, key, tabId, cid }) => {
  const favs = await favLoad(await chrome.tabs.query({}));
  if (kind === 'g' || kind === 'w') {
    if (!key) return;
    if (favs[kind][key]) delete favs[kind][key]; else favs[kind][key] = 1;
  } else if (tabId != null) {
    const T = favs.open[tabId];
    if (T && favs.t[T]) { delete favs.t[T]; delete favs.open[tabId]; }
    else {
      const tab = await chrome.tabs.get(tabId).catch(() => null);
      if (!tab) return;
      const N = crypto.randomUUID();
      favs.open[tabId] = N; favs.t[N] = tab.url || tab.pendingUrl || '';
    }
  } else if (cid) {
    const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
    const rec = closedTabs.find((r) => r.cid === cid);
    if (!rec) return;
    if (rec.tuid && favs.t[rec.tuid]) delete favs.t[rec.tuid];
    else {
      if (!rec.tuid) { rec.tuid = crypto.randomUUID(); await chrome.storage.local.set({ closedTabs }); }
      favs.t[rec.tuid] = rec.url;
    }
  } else return;
  await chrome.storage.local.set({ favs });
  // the records of groups and windows take the tab's own id at once
  schedule();
};

BG.keep.push(async () => {
  const { favs = {} } = await chrome.storage.local.get('favs');
  const t = favs.v === 2 ? favs.t || {} : {}, w = favs.w || {};
  const has = (x) => !!(x && x.tuid && t[x.tuid]);
  return (kind, r) => {
    if (!r) return false;
    if (kind === 't') return has(r);
    if (kind === 'w') return !!w[r.wuid] || (r.tabs || []).some(has);
    return false;
  };
});
