chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

let chain = Promise.resolve();
function serial(fn) {
  const p = chain.then(fn);
  chain = p.catch((e) => console.error(e));
  return p;
}

// the rest of the background lives in bg/: sessions, the automatic backup, sound and auto-reload
importScripts('bg/sessions.js', 'bg/backup-plan.js', 'bg/backup.js', 'bg/audio.js', 'bg/reload.js');

// ---- snapshot of open groups --------------------------------------------

async function snapshot() {
  const [live, tabs] = await Promise.all([chrome.tabGroups.query({}), chrome.tabs.query({})]);
  const { groups = {} } = await chrome.storage.local.get('groups');
  const { idToUid = {} } = await chrome.storage.session.get('idToUid');

  const liveIds = new Set(live.map((g) => String(g.id)));
  for (const id of Object.keys(idToUid)) if (!liveIds.has(id)) delete idToUid[id];
  const taken = new Set(Object.values(idToUid));
  const now = Date.now();

  for (const g of live) {
    let uid = idToUid[g.id];
    if (!uid || !groups[uid]) {
      const match = Object.values(groups).find(
        (s) => !taken.has(s.uid) && s.title === (g.title || '') && s.color === g.color
      );
      uid = match ? match.uid : crypto.randomUUID();
      idToUid[g.id] = uid;
      taken.add(uid);
    }
    const list = tabs
      .filter((t) => t.groupId === g.id)
      .sort((a, b) => a.index - b.index)
      .map((t) => ({ title: t.title || t.url || t.pendingUrl || '', url: t.url || t.pendingUrl || '' }))
      .filter((t) => t.url);
    const prev = groups[uid] || {};
    groups[uid] = { uid, title: g.title || '', color: g.color, tabs: list.length ? list : (prev.tabs || []), lastSeen: now };
  }
  await chrome.storage.session.set({ idToUid });
  await chrome.storage.local.set({ groups });
  await snapshotWindows(tabs, live);
}

// ---- closed tabs ----------------------------------------------------------
//
// Chrome only says which tab id closed, so every snapshot keeps a short note of what each open
// tab is. A tab closed on its own lands in the Closed tabs list; tabs closed with their window
// are under Closed windows, and tabs of a group that closed as a whole under Closed groups.

const MAX_CLOSED_TABS = 60;

async function noteTabs(tabs, liveGroups) {
  const byId = {};
  for (const g of liveGroups) byId[g.id] = g;
  const self = chrome.runtime.getURL('');
  const tabCache = {};
  for (const t of tabs) {
    const url = t.url || t.pendingUrl || '';
    if (!url || url.startsWith(self)) continue;
    const g = t.groupId !== -1 ? byId[t.groupId] : null;
    tabCache[t.id] = { title: t.title || url, url, groupId: t.groupId,
      group: g ? { title: g.title || '', color: g.color } : null };
  }
  await chrome.storage.session.set({ tabCache });
}

// groups that just closed as a whole, by id: their tabs are not "closed tabs"
const groupsGone = new Map();
const goneLately = (gid) => gid !== -1 && Date.now() - (groupsGone.get(gid) || 0) < 5000;

async function tabClosed(rec) {
  if (!rec || !/^(https?|file|ftp):/.test(rec.url) || goneLately(rec.groupId)) return;
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  closedTabs.unshift({ cid: crypto.randomUUID(), title: rec.title, url: rec.url, group: rec.group,
    groupId: rec.groupId, closedAt: Date.now() });
  await chrome.storage.local.set({ closedTabs: closedTabs.slice(0, MAX_CLOSED_TABS) });
}

// a whole group just closed: its tabs belong to Closed groups, not to Closed tabs
async function groupClosed(group) {
  groupsGone.set(group.id, Date.now());
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  const now = Date.now();
  const keep = closedTabs.filter((r) => !(r.groupId === group.id && now - r.closedAt < 5000));
  if (keep.length !== closedTabs.length) await chrome.storage.local.set({ closedTabs: keep });
}

async function restoreClosedTab({ cid, windowId }) {
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  const rec = closedTabs.find((r) => r.cid === cid);
  if (!rec) throw new Error('That tab is no longer in the list.');
  const props = { url: rec.url, active: true };
  if (windowId) props.windowId = windowId;
  await chrome.tabs.create(props);
  await chrome.storage.local.set({ closedTabs: closedTabs.filter((r) => r.cid !== cid) });
}

async function deleteClosedTabs({ cids, all }) {
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  const drop = new Set(cids || []);
  await chrome.storage.local.set({ closedTabs: all ? [] : closedTabs.filter((r) => !drop.has(r.cid)) });
}

const MAX_CLOSED_WINDOWS = 40;

// remembers what every open window holds, so a closed one can be brought back
async function snapshotWindows(tabs, liveGroups) {
  const wins = await chrome.windows.getAll({ windowTypes: ['normal'] });
  const { windows: store = {} } = await chrome.storage.local.get('windows');
  const { idToWuid = {} } = await chrome.storage.session.get('idToWuid');
  const byId = {};
  for (const g of liveGroups) byId[g.id] = g;

  const openIds = new Set(wins.map((w) => String(w.id)));
  for (const id of Object.keys(idToWuid)) if (!openIds.has(id)) delete idToWuid[id];
  const taken = new Set(Object.values(idToWuid));
  const lastRun = await firstLook();
  const fresh = !!lastRun || await freshStart();

  for (const w of wins) {
    const own = tabs
      .filter((t) => t.windowId === w.id)
      .sort((a, b) => a.index - b.index)
      .map((t) => {
        const g = t.groupId !== -1 ? byId[t.groupId] : null;
        return {
          title: t.title || t.url || '', url: t.url || t.pendingUrl || '', pinned: !!t.pinned,
          group: g ? { title: g.title || '', color: g.color } : null
        };
      })
      .filter((t) => t.url);
    // a window seen for the first time may be one Chrome just reopened: take over its old record
    let wuid = idToWuid[w.id];
    if (!wuid) {
      wuid = matchRecord(store, taken, own.map((t) => t.url), fresh) || crypto.randomUUID();
      idToWuid[w.id] = wuid;
      taken.add(wuid);
    }
    if (!own.length) continue;
    store[wuid] = { wuid, tabs: own, lastSeen: Date.now() };
  }

  const keep = {};
  for (const rec of Object.values(store).sort((a, b) => b.lastSeen - a.lastSeen).slice(0, MAX_CLOSED_WINDOWS)) {
    keep[rec.wuid] = rec;
  }
  if (lastRun) await endSession(lastRun, store, taken);
  await chrome.storage.session.set({ idToWuid });
  await chrome.storage.local.set({ windows: keep });
  // which windows are open: when Chrome starts again, these become the last session
  const openNow = wins.map((w) => idToWuid[w.id]).filter((u) => keep[u]);
  if (openNow.length) await chrome.storage.local.set({ lastOpen: { at: Date.now(), wuids: openNow } });
  const own = new Set(wins.map((w) => w.id));
  await noteTabs(tabs.filter((t) => own.has(t.windowId)), liveGroups);
}

async function restoreWindow({ wuid }) {
  const { windows = {} } = await chrome.storage.local.get('windows');
  const rec = windows[wuid];
  if (!rec || !rec.tabs.length) throw new Error('That window is no longer in the list.');
  const id = await openWindowFromTabs(rec.tabs);
  delete windows[wuid];
  await chrome.storage.local.set({ windows });
  return id;
}

// a new window with these tabs, pinned ones pinned, and groups rebuilt from neighbouring
// tabs that shared one
async function openWindowFromTabs(list) {
  const win = await chrome.windows.create({ url: list[0].url });
  const made = [{ rec: list[0], id: win.tabs[0].id }];
  if (list[0].pinned) await chrome.tabs.update(win.tabs[0].id, { pinned: true }).catch(() => {});
  for (const t of list.slice(1)) {
    try {
      const nt = await chrome.tabs.create({ windowId: win.id, url: t.url, active: false, pinned: t.pinned });
      made.push({ rec: t, id: nt.id });
    } catch (e) { /* some URLs cannot be reopened */ }
  }

  // rebuild groups from neighbouring tabs that shared one
  let run = null;
  const runs = [];
  for (const m of made) {
    const g = m.rec.group;
    const key = g ? g.title + '|' + g.color + '|' + (g.uid || '') : null;
    if (key && run && run.key === key) run.ids.push(m.id);
    else if (key) { run = { key, title: g.title, color: g.color, uid: g.uid, ids: [m.id] }; runs.push(run); }
    else run = null;
  }
  // a group that comes with its own record (an import) is tied to it right away, so its name
  // and its place in the nesting are the record's, whatever other groups look like it
  const { idToUid = {} } = await chrome.storage.session.get('idToUid');
  let tied = false;
  for (const r of runs) {
    const gid = await chrome.tabs.group({ tabIds: r.ids, createProperties: { windowId: win.id } });
    await chrome.tabGroups.update(gid, { title: r.title, color: r.color });
    if (r.uid) { idToUid[gid] = r.uid; tied = true; }
  }
  if (tied) await chrome.storage.session.set({ idToUid });
  return win.id;
}

// windows from an imported file, opened: each list of tabs becomes a window of its own
async function openTabLists({ lists }) {
  let opened = 0;
  for (const list of lists || []) {
    const tabs = (list || []).filter((t) => t && t.url).map((t) => ({ url: String(t.url), pinned: !!t.pinned,
      group: t.group && t.group.color ? { title: String(t.group.title || ''), color: String(t.group.color),
        ...(typeof t.group.uid === 'string' ? { uid: t.group.uid } : {}) } : null }));
    if (!tabs.length) continue;
    await openWindowFromTabs(tabs);
    opened++;
  }
  return opened;
}

async function deleteWindowRec({ wuid, all }) {
  const { windows = {} } = await chrome.storage.local.get('windows');
  if (all) {
    const { idToWuid = {} } = await chrome.storage.session.get('idToWuid');
    const open = new Set(Object.values(idToWuid));
    for (const key of Object.keys(windows)) if (!open.has(key)) delete windows[key];
  } else {
    delete windows[wuid];
  }
  await chrome.storage.local.set({ windows });
}

// ---- stored group operations ---------------------------------------------

async function deleteGroups({ uids }) {
  const { groups = {} } = await chrome.storage.local.get('groups');
  for (const uid of uids || []) delete groups[uid];
  await chrome.storage.local.set({ groups });
}

async function restore({ uid, windowId }) {
  const { groups = {} } = await chrome.storage.local.get('groups');
  const s = groups[uid];
  if (!s) throw new Error('Group not found.');
  const ids = [];
  for (const t of s.tabs) {
    try { ids.push((await chrome.tabs.create({ url: t.url, active: false, windowId })).id); }
    catch (e) { /* some internal URLs cannot be opened */ }
  }
  if (!ids.length) throw new Error('None of the tabs in this group could be opened.');
  const gid = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId } });
  const { idToUid = {} } = await chrome.storage.session.get('idToUid');
  idToUid[gid] = uid;
  await chrome.storage.session.set({ idToUid });
  await chrome.tabGroups.update(gid, { title: s.title, color: s.color, collapsed: true });
}

// closes every tab of a group, waits for Chrome to drop it, then forgets the record
async function deleteLiveGroup({ uid, groupId, keepTabs }) {
  const tabs = await chrome.tabs.query({ groupId });
  if (tabs.length) {
    const ids = tabs.map((t) => t.id);
    if (keepTabs) await chrome.tabs.ungroup(ids); else await chrome.tabs.remove(ids);
  }
  await forgetGroupRecord({ uid, groupId });
}

// waits for Chrome to drop an emptied group, then forgets the panel's record of it, so a group
// that was merged away or deleted on purpose never turns up under Closed groups
async function forgetGroupRecord({ uid, groupId }) {
  for (let i = 0; i < 20; i++) {
    const live = await chrome.tabGroups.query({});
    if (!live.some((g) => g.id === groupId)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  const { idToUid = {} } = await chrome.storage.session.get('idToUid');
  const key = uid || idToUid[groupId];
  delete idToUid[groupId];
  await chrome.storage.session.set({ idToUid });
  if (!key) return;
  const { groups = {} } = await chrome.storage.local.get('groups');
  delete groups[key];
  await chrome.storage.local.set({ groups });
}

async function importGroups({ groups: incoming }) {
  const { groups = {} } = await chrome.storage.local.get('groups');
  let added = 0;
  for (const g of Object.values(incoming || {})) {
    if (!g || !g.uid || groups[g.uid] || !Array.isArray(g.tabs)) continue;
    groups[g.uid] = {
      uid: g.uid, title: String(g.title || ''), color: g.color || 'grey',
      tabs: g.tabs.filter((t) => t && t.url).map((t) => ({ title: String(t.title || t.url), url: String(t.url) })),
      lastSeen: g.lastSeen || Date.now()
    };
    added++;
  }
  await chrome.storage.local.set({ groups });
  return added;
}

// windows from a file go to Closed windows, ready to restore; one already known is skipped
async function importWindows({ windows: incoming }) {
  const { windows = {} } = await chrome.storage.local.get('windows');
  let added = 0;
  for (const r of incoming || []) {
    if (!r || !Array.isArray(r.tabs) || (r.wuid && windows[r.wuid])) continue;
    const tabs = r.tabs.filter((t) => t && t.url).map((t) => ({
      title: String(t.title || t.url), url: String(t.url), pinned: !!t.pinned,
      group: t.group && t.group.color ? { title: String(t.group.title || ''), color: String(t.group.color) } : null
    }));
    if (!tabs.length) continue;
    const wuid = typeof r.wuid === 'string' && r.wuid ? r.wuid : crypto.randomUUID();
    windows[wuid] = { wuid, tabs, lastSeen: Number(r.lastSeen) || Date.now(), ...(r.name ? { name: String(r.name) } : {}) };
    added++;
  }
  await chrome.storage.local.set({ windows });
  return added;
}

async function importClosedTabs({ tabs: incoming }) {
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  const known = new Set(closedTabs.map((r) => r.cid));
  let added = 0;
  for (const r of incoming || []) {
    if (!r || !r.url || !r.cid || known.has(r.cid)) continue;
    closedTabs.push({ cid: String(r.cid), title: String(r.title || r.url), url: String(r.url),
      group: r.group && r.group.color ? { title: String(r.group.title || ''), color: String(r.group.color) } : null,
      groupId: -1, closedAt: Number(r.closedAt) || Date.now() });
    known.add(r.cid);
    added++;
  }
  closedTabs.sort((a, b) => b.closedAt - a.closedAt);
  await chrome.storage.local.set({ closedTabs: closedTabs.slice(0, MAX_CLOSED_TABS) });
  return added;
}

// ---- tab renaming ---------------------------------------------------------

function applyTitleInPage(title) {
  try {
    document.title = title;
    const node = document.querySelector('title');
    if (!node || window.__tgpObserver) return;
    window.__tgpObserver = new MutationObserver(() => {
      if (document.title !== title) document.title = title;
    });
    window.__tgpObserver.observe(node, { childList: true, characterData: true, subtree: true });
  } catch (e) { /* the page may block access */ }
}

async function applyRename(tabId, title) {
  let timer;
  await Promise.race([
    chrome.scripting.executeScript({ target: { tabId }, func: applyTitleInPage, args: [title], injectImmediately: true }),
    new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('The page did not answer')), 2500); })
  ]).finally(() => clearTimeout(timer));
}

async function renameTab({ tabId, title }) {
  const { renames = {} } = await chrome.storage.session.get('renames');
  if (title) renames[tabId] = title; else delete renames[tabId];
  await chrome.storage.session.set({ renames });
  if (title) {
    try { await applyRename(tabId, title); }
    catch (e) { throw new Error('Saved in the panel, but Chrome does not allow changing the title on that page.'); }
  } else {
    try { await chrome.tabs.reload(tabId); } catch (e) { /* not critical */ }
  }
}

chrome.tabs.onUpdated.addListener(async (tabId, info) => {
  if (info.title || info.url || 'groupId' in info) schedule();
  if (info.status !== 'complete') return;
  const { renames = {} } = await chrome.storage.session.get('renames');
  if (renames[tabId]) applyRename(tabId, renames[tabId]).catch(() => {});
});

chrome.tabs.onRemoved.addListener(async (tabId, info) => {
  serial(() => audioTabGone(tabId)).catch(() => {});
  if (!info.isWindowClosing) {
    // the note is read right away, before the next snapshot forgets this tab, and the work
    // queued at once, so it runs before the "group closed" that may follow
    const cache = chrome.storage.session.get('tabCache');
    serial(async () => tabClosed((await cache).tabCache?.[tabId]));
  }
  schedule();
  const { renames = {} } = await chrome.storage.session.get('renames');
  if (renames[tabId]) { delete renames[tabId]; await chrome.storage.session.set({ renames }); }
});

// ---- site data --------------------------------------------------------------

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

const HANDLERS = { snapshot, restore, deleteGroups, deleteLiveGroup, forgetGroupRecord, importGroups, importWindows,
  importClosedTabs, renameTab, clearSiteAndReload, restoreWindow, deleteWindowRec, restoreClosedTab, deleteClosedTabs,
  restoreSession, deleteSessions, importSessions,
  backupNow, backupStatus, backupShow, backupPreview,
  audioStart, audioSet, audioStop, audioBypassAll, audioDuckReset, audioDefaults, audioEnded, audioSolo, audioSoloOff,
  autoReloadStart, autoReloadStop, openTabLists };
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  const fn = HANDLERS[msg && msg.type];
  if (!fn) return false;
  serial(() => fn(msg)).then(
    (result) => send({ ok: true, result }),
    (e) => send({ error: e.message || String(e) })
  );
  return true;
});

let timer = null;
function schedule() {
  clearTimeout(timer);
  timer = setTimeout(() => serial(snapshot), 800);
}

const wakeUp = () => {
  scheduleBackup().catch(() => {});
  serial(setupSoundMenu).catch(() => {});
};
chrome.runtime.onInstalled.addListener(() => {
  schedule();
  wakeUp();
  // the day this person first had the extension (set once; an update from an older version
  // that did not know it sets it now), so early users can keep Pro if there is ever a paid one
  chrome.storage.local.get('installedAt').then(({ installedAt }) => {
    if (!installedAt) chrome.storage.local.set({ installedAt: Date.now() });
  });
});
chrome.runtime.onStartup.addListener(() => { schedule(); wakeUp(); });
// the worker may have slept: a ducker that is on keeps working
serial(updateDucking).catch(() => {});
chrome.tabs.onCreated.addListener(schedule);
chrome.tabs.onMoved.addListener(schedule);
chrome.tabs.onAttached.addListener(schedule);
chrome.tabGroups.onCreated.addListener(schedule);
chrome.tabGroups.onUpdated.addListener(schedule);
chrome.tabGroups.onMoved.addListener(schedule);
chrome.tabGroups.onRemoved.addListener((group) => {
  groupsGone.set(group.id, Date.now());
  serial(() => groupClosed(group));
  schedule();
});
