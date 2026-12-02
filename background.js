chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});

let chain = Promise.resolve();
function serial(fn) {
  const p = chain.then(fn);
  chain = p.catch((e) => console.error(e));
  return p;
}

// previous sessions and recognising windows Chrome reopens; the features load at the very end
importScripts('core/i18n.js', 'core/bg/sessions.js');

// what the features add: message handlers (HANDLERS, below) and these hooks
const BG = { wake: [], tabRemoved: [], keep: [], tabInfo: [], tabsOpened: [], restoring: [], winRefs: [] };
// winRefs: windows (wuids) a feature still holds while they are neither open nor closed records
// (snapshots), so they keep their number
// restoring: a closed window ('w', wuid), group ('g', uid) or session ('s', sid) is about to be
// opened again from its record; each gets (kind, key, a copy of the record) first (snapshots)
// keep: what a feature keeps when a closed list is cleared or trimmed (favourites); each gives,
// once read, a test (kind 't': a closed tab, 'w': a closed window's record) → true to keep it
// tabInfo: once per snapshot, given the open tabs, each gives a function (tab) → { tuid } or null:
// a tab's own id that a feature keeps (favourites), written with the tab into the records of its
// group and its window and into a closed tab's record, so it lives on while the tab is closed
// tabsOpened: tabs opened again from records, [{ id, rec }] (the new tab's id, the record it came
// from), so a feature can give the new tab its record's own id back
async function keeper() {
  if (!BG.keep.length) return () => false;
  const tests = await Promise.all(BG.keep.map((f) => f().catch(() => () => false)));
  return (kind, r) => tests.some((f) => f(kind, r));
}
// the tab's own id (tabInfo), the same for every snapshot of this run
async function tabInfo(tabs) {
  if (!BG.tabInfo.length) return () => null;
  const fns = await Promise.all(BG.tabInfo.map((f) => f(tabs).catch(() => () => null)));
  return (t) => { for (const f of fns) { const x = f(t); if (x) return x; } return null; };
}
const withInfo = (info, t, rec) => { const x = info(t); return x ? { ...rec, ...x } : rec; };
async function restoring(kind, key, rec, msg) {
  if (!rec || (msg && msg.noSnap) || !BG.restoring.length) return;
  const copy = JSON.parse(JSON.stringify(rec));
  for (const fn of BG.restoring) await Promise.resolve(fn(kind, key, copy)).catch(() => {});
}
async function tabsOpened(pairs) {
  if (!pairs.length || !pairs.some((p) => p.rec && p.rec.tuid)) return;
  for (const fn of BG.tabsOpened) await Promise.resolve(fn(pairs)).catch(() => {});
}
// the first max of a list, and whatever further on is kept
const capKeep = (list, max, keep) => list.filter((r, i) => i < max || keep(r));

// ---- snapshot of open groups --------------------------------------------

// A snapshot runs after every change in Chrome, and most of them change nothing that is stored (a
// tab finished loading, another tab was picked). So it writes only what is different: a record
// whose name, colour and tabs are the same keeps its "last seen" time until that is a minute old.
// Without this every snapshot rewrote all groups and all windows, and each write woke the panel.
const SEEN_FRESH_MS = 60000;
const sameTabs = (a, b) => !!a && !!b && a.length === b.length && a.every((t, i) => t.title === b[i].title && t.url === b[i].url &&
  !!t.pinned === !!b[i].pinned && (t.tuid || '') === (b[i].tuid || '') && (t.group ? !!b[i].group && t.group.title === b[i].group.title && t.group.color === b[i].group.color : !b[i].group));
const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);

async function snapshot() {
  const [live, tabs] = await Promise.all([chrome.tabGroups.query({}), chrome.tabs.query({})]);
  const info = await tabInfo(tabs);
  const { groups = {} } = await chrome.storage.local.get('groups');
  const { idToUid = {} } = await chrome.storage.session.get('idToUid');
  const idsBefore = JSON.stringify(idToUid);
  let dirty = false;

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
      .map((t) => withInfo(info, t, { title: t.title || t.url || t.pendingUrl || '', url: t.url || t.pendingUrl || '' }))
      .filter((t) => t.url);
    const prev = groups[uid];
    const next = { uid, title: g.title || '', color: g.color, tabs: list.length ? list : ((prev && prev.tabs) || []), lastSeen: now };
    if (prev && prev.title === next.title && prev.color === next.color && sameTabs(prev.tabs, next.tabs) &&
        now - prev.lastSeen < SEEN_FRESH_MS) continue;
    groups[uid] = next;
    dirty = true;
  }
  if (JSON.stringify(idToUid) !== idsBefore) await chrome.storage.session.set({ idToUid });
  if (dirty) await chrome.storage.local.set({ groups });
  await snapshotWindows(tabs, live, info);
}

// ---- closed tabs ----------------------------------------------------------
//
// Chrome only says which tab id closed, so every snapshot keeps a short note of what each open
// tab is. A tab closed on its own lands in the Closed tabs list; tabs closed with their window
// are under Closed windows, and tabs of a group that closed as a whole under Closed groups.

const MAX_CLOSED_TABS = 60;

async function noteTabs(tabs, liveGroups, info) {
  const byId = {};
  for (const g of liveGroups) byId[g.id] = g;
  const self = chrome.runtime.getURL('');
  const tabCache = {};
  for (const t of tabs) {
    const url = t.url || t.pendingUrl || '';
    if (!url || url.startsWith(self)) continue;
    const g = t.groupId !== -1 ? byId[t.groupId] : null;
    tabCache[t.id] = withInfo(info, t, { title: t.title || url, url, groupId: t.groupId,
      group: g ? { title: g.title || '', color: g.color } : null });
  }
  // the same note as last time is not written again (the worker's own memory; after it has slept
  // the first note is simply written once more)
  const json = JSON.stringify(tabCache);
  if (json === lastTabCache) return;
  lastTabCache = json;
  await chrome.storage.session.set({ tabCache });
}
let lastTabCache = '';

// groups that just closed as a whole, by id: their tabs are not "closed tabs"
const groupsGone = new Map();
const goneLately = (gid) => gid !== -1 && Date.now() - (groupsGone.get(gid) || 0) < 5000;

async function tabClosed(rec) {
  if (!rec || !/^(https?|file|ftp):/.test(rec.url) || goneLately(rec.groupId)) return;
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  closedTabs.unshift({ cid: crypto.randomUUID(), title: rec.title, url: rec.url, group: rec.group,
    groupId: rec.groupId, closedAt: Date.now(), ...(rec.tuid ? { tuid: rec.tuid } : {}) });
  const keep = closedTabs.length > MAX_CLOSED_TABS ? await keeper() : () => false;
  await chrome.storage.local.set({ closedTabs: capKeep(closedTabs, MAX_CLOSED_TABS, (r) => keep('t', r)) });
}

// a whole group just closed: its tabs belong to Closed groups, not to Closed tabs
async function groupClosed(group) {
  groupsGone.set(group.id, Date.now());
  const now = Date.now();
  // its record says when it was last open: now (snapshots refresh that time only once a minute)
  const { idToUid = {} } = await chrome.storage.session.get('idToUid');
  const uid = idToUid[group.id];
  if (uid) {
    const { groups = {} } = await chrome.storage.local.get('groups');
    if (groups[uid]) { groups[uid].lastSeen = now; await chrome.storage.local.set({ groups }); }
  }
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  const keep = closedTabs.filter((r) => !(r.groupId === group.id && now - r.closedAt < 5000));
  if (keep.length !== closedTabs.length) await chrome.storage.local.set({ closedTabs: keep });
}

// a window just closed: its record says when it was last open
async function windowClosed(winId) {
  const { idToWuid = {} } = await chrome.storage.session.get('idToWuid');
  const wuid = idToWuid[winId];
  if (!wuid) return;
  const { windows = {} } = await chrome.storage.local.get('windows');
  if (windows[wuid]) { windows[wuid].lastSeen = Date.now(); await chrome.storage.local.set({ windows }); }
}

async function restoreClosedTab({ cid, windowId }) {
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  const rec = closedTabs.find((r) => r.cid === cid);
  if (!rec) throw new Error(tx('panel_that_tab_is_no_longer_in'));
  const props = { url: rec.url, active: true };
  if (windowId) props.windowId = windowId;
  const nt = await chrome.tabs.create(props);
  await chrome.storage.local.set({ closedTabs: closedTabs.filter((r) => r.cid !== cid) });
  await tabsOpened([{ id: nt.id, rec }]);
}

async function deleteClosedTabs({ cids, all }) {
  const { closedTabs = [] } = await chrome.storage.local.get('closedTabs');
  const drop = new Set(cids || []);
  const keep = all ? await keeper() : null;
  await chrome.storage.local.set({ closedTabs: all ? closedTabs.filter((r) => keep('t', r)) : closedTabs.filter((r) => !drop.has(r.cid)) });
}

const MAX_CLOSED_WINDOWS = 40;

// remembers what every open window holds, so a closed one can be brought back
async function snapshotWindows(tabs, liveGroups, info) {
  const wins = await chrome.windows.getAll({ windowTypes: ['normal'] });
  const { windows: store = {}, lastOpen: openBefore } = await chrome.storage.local.get(['windows', 'lastOpen']);
  const { idToWuid = {} } = await chrome.storage.session.get('idToWuid');
  const idsBefore = JSON.stringify(idToWuid);
  const countBefore = Object.keys(store).length;
  let dirty = false;
  const byId = {};
  for (const g of liveGroups) byId[g.id] = g;

  const openIds = new Set(wins.map((w) => String(w.id)));
  for (const id of Object.keys(idToWuid)) if (!openIds.has(id)) delete idToWuid[id];
  const taken = new Set(Object.values(idToWuid));
  const lastRun = await firstLook();
  const fresh = !!lastRun || await freshStart();
  const now = Date.now();

  for (const w of wins) {
    const own = tabs
      .filter((t) => t.windowId === w.id)
      .sort((a, b) => a.index - b.index)
      .map((t) => {
        const g = t.groupId !== -1 ? byId[t.groupId] : null;
        return withInfo(info, t, {
          title: t.title || t.url || '', url: t.url || t.pendingUrl || '', pinned: !!t.pinned,
          group: g ? { title: g.title || '', color: g.color } : null
        });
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
    const prev = store[wuid];
    if (prev && !prev.name && sameTabs(prev.tabs, own) && now - prev.lastSeen < SEEN_FRESH_MS) continue;
    store[wuid] = { wuid, tabs: own, lastSeen: now };
    dirty = true;
  }

  const keep = {};
  // (read only when the list is over its length: snapshots are frequent)
  const kept = Object.keys(store).length > MAX_CLOSED_WINDOWS ? await keeper() : () => false;
  for (const rec of capKeep(Object.values(store).sort((a, b) => b.lastSeen - a.lastSeen), MAX_CLOSED_WINDOWS, (r) => kept('w', r))) {
    keep[rec.wuid] = rec;
  }
  if (lastRun) await endSession(lastRun, store, taken);
  if (JSON.stringify(idToWuid) !== idsBefore) await chrome.storage.session.set({ idToWuid });
  if (dirty || Object.keys(keep).length !== countBefore) await chrome.storage.local.set({ windows: keep });
  await numberWindows(wins, idToWuid, keep);
  // which windows are open: when Chrome starts again, these become the last session
  const openNow = wins.map((w) => idToWuid[w.id]).filter((u) => keep[u]);
  if (openNow.length && !(openBefore && sameJson(openBefore.wuids, openNow) && now - openBefore.at < SEEN_FRESH_MS)) {
    await chrome.storage.local.set({ lastOpen: { at: now, wuids: openNow } });
  }
  const own = new Set(wins.map((w) => w.id));
  await noteTabs(tabs.filter((t) => own.has(t.windowId)), liveGroups, info);
}

// 1.5.62: each window keeps its number ("Win 4") for as long as it is anywhere: open, in Recently
// closed, in a snapshot (BG.winRefs). A new window takes the smallest number that is free; a
// number is free again only once its window is gone from all of them. winNums: { wuid: n }
async function numberWindows(wins, idToWuid, records) {
  const { winNums = {} } = await chrome.storage.local.get('winNums');
  const before = JSON.stringify(winNums);
  const open = wins.slice().sort((a, b) => a.id - b.id).map((w) => idToWuid[w.id]).filter(Boolean);
  const alive = new Set(open);
  const closed = Object.values(records).filter((r) => !alive.has(r.wuid)).sort((a, b) => b.lastSeen - a.lastSeen).map((r) => r.wuid);
  for (const k of closed) alive.add(k);
  for (const f of BG.winRefs) for (const k of f()) alive.add(k);
  for (const k of Object.keys(winNums)) if (!alive.has(k)) delete winNums[k];
  const used = new Set(Object.values(winNums));
  for (const k of alive) {
    if (winNums[k]) continue;
    let n = 1;
    while (used.has(n)) n++;
    winNums[k] = n;
    used.add(n);
  }
  if (JSON.stringify(winNums) !== before) await chrome.storage.local.set({ winNums });
}

async function restoreWindow(msg) {
  const { wuid } = msg;
  const { windows = {} } = await chrome.storage.local.get('windows');
  const rec = windows[wuid];
  if (!rec || !rec.tabs.length) throw new Error(tx('panel_that_window_is_no_longer_in'));
  await restoring('w', wuid, rec, msg);
  const id = await openWindowFromTabs(rec.tabs);
  await tieWindow(id, wuid, rec.name);
  delete windows[wuid];
  await chrome.storage.local.set({ windows });
  return id;
}

// a window opened again from its record stays the same window: its own id (wuid) and its name, so
// closed again it is the same record, and its snapshots and star follow it
async function tieWindow(winId, wuid, name) {
  if (winId == null || !wuid) return;
  const { idToWuid = {}, winNames = {} } = await chrome.storage.session.get(['idToWuid', 'winNames']);
  if (Object.values(idToWuid).includes(wuid)) return;
  idToWuid[winId] = wuid;
  const put = { idToWuid };
  if (name) { winNames[winId] = String(name); put.winNames = winNames; }
  await chrome.storage.session.set(put);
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
  await tabsOpened(made.map((m) => ({ id: m.id, rec: m.rec })));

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
    const keep = await keeper();
    for (const key of Object.keys(windows)) if (!open.has(key) && !keep('w', windows[key])) delete windows[key];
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

// a closed group opened again (a copy, where Chrome still keeps the group itself): in a window, or
// in a new window of its own
async function restore(msg) {
  let { uid, windowId, newWindow } = msg;
  const { groups = {} } = await chrome.storage.local.get('groups');
  const s = groups[uid];
  if (!s) throw new Error(tx('panel_group_not_found'));
  // a closed group (not a copy of one open now)
  const { idToUid: live = {} } = await chrome.storage.session.get('idToUid');
  if (!Object.values(live).includes(uid)) await restoring('g', uid, s, msg);
  const ids = [], made = [];
  let first = 0;
  if (newWindow && s.tabs.length) {
    const win = await chrome.windows.create({ url: s.tabs[0].url });
    windowId = win.id;
    ids.push(win.tabs[0].id);
    made.push({ id: win.tabs[0].id, rec: s.tabs[0] });
    first = 1;
  }
  for (const t of s.tabs.slice(first)) {
    try { const id = (await chrome.tabs.create({ url: t.url, active: false, windowId })).id; ids.push(id); made.push({ id, rec: t }); }
    catch (e) { /* some internal URLs cannot be opened */ }
  }
  await tabsOpened(made);
  if (!ids.length) throw new Error(tx('panel_none_of_the_tabs_in_this'));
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
    // (a group keeps its record's uid, so a window put back by Undo reopens its groups nested as before)
    const tabs = r.tabs.filter((t) => t && t.url).map((t) => ({
      title: String(t.title || t.url), url: String(t.url), pinned: !!t.pinned,
      group: t.group && t.group.color ? { title: String(t.group.title || ''), color: String(t.group.color),
        ...(typeof t.group.uid === 'string' && t.group.uid ? { uid: t.group.uid } : {}) } : null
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
  const keep = await keeper();
  await chrome.storage.local.set({ closedTabs: capKeep(closedTabs, MAX_CLOSED_TABS, (r) => keep('t', r)) });
  return added;
}

// ---- tab renaming ---------------------------------------------------------

function applyTitleInPage(title) {
  try {
    // a name given before is no longer watched for: without this the old watcher would put the
    // first name back as soon as a second one is set
    if (window.__tgpObserver) { window.__tgpObserver.disconnect(); window.__tgpObserver = null; }
    document.title = title;
    const node = document.querySelector('title');
    if (!node) return;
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
    new Promise((_, fail) => { timer = setTimeout(() => fail(new Error(tx('panel_the_page_did_not_answer'))), 2500); })
  ]).finally(() => clearTimeout(timer));
}

async function renameTab({ tabId, title }) {
  const { renames = {} } = await chrome.storage.session.get('renames');
  if (title) renames[tabId] = title; else delete renames[tabId];
  await chrome.storage.session.set({ renames });
  if (title) {
    try { await applyRename(tabId, title); }
    catch (e) { throw new Error(tx('panel_saved_in_the_panel_but_chrome')); }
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
  for (const fn of BG.tabRemoved) serial(() => fn(tabId)).catch(() => {});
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

const HANDLERS = { snapshot, restore, deleteGroups, deleteLiveGroup, forgetGroupRecord, importGroups, importWindows,
  importClosedTabs, renameTab, restoreWindow, deleteWindowRec, restoreClosedTab, deleteClosedTabs,
  restoreSession, deleteSessions, importSessions, openTabLists, deleteSessionWindow, openAsGroups };
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  const fn = HANDLERS[msg && msg.type];
  if (!fn) return false;
  // the panel asks for a snapshot after every change it sees; the one this worker planned for the
  // same change is then not needed
  if (msg.type === 'snapshot') clearTimeout(timer);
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

// Chrome started, or the extension was installed or updated: the features set themselves up
const wakeUp = () => { for (const fn of BG.wake) fn(); };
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
chrome.tabs.onCreated.addListener(schedule);
chrome.tabs.onMoved.addListener(schedule);
chrome.tabs.onAttached.addListener(schedule);
chrome.tabGroups.onCreated.addListener(schedule);
chrome.tabGroups.onUpdated.addListener(schedule);
chrome.tabGroups.onMoved.addListener(schedule);
chrome.windows.onRemoved.addListener((winId) => { serial(() => windowClosed(winId)).catch(() => {}); });
chrome.tabGroups.onRemoved.addListener((group) => {
  groupsGone.set(group.id, Date.now());
  serial(() => groupClosed(group));
  schedule();
});

// ---- the features: each one adds its own handlers to HANDLERS and its own hooks to BG ----
// (one line: a store build takes out the files of the features it leaves out)
importScripts('features/backup/plan.js', 'features/backup/bg.js', 'features/playingTabs/page.js', 'features/playingTabs/bg.js', 'features/playingTabsPlus/bg.js', 'features/soundGlobal/bg.js', 'features/audioRouting/bg.js', 'features/reload/bg.js', 'features/zoom/bg.js', 'features/layouts/bg.js', 'features/startFont/bg.js', 'features/windowMark/bg.js', 'features/videoButton/bg.js', 'features/videoPeek/bg.js', 'features/favorites/bg.js', 'features/snapshots/bg.js');
