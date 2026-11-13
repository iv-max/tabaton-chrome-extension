// what the buttons and menu items do; bookmarks, export and import

async function duplicateWindow(w) {
  const tabs = (await chrome.tabs.query({ windowId: w.id })).sort((a, b) => a.index - b.index);
  if (!tabs.length) return;
  const win = await chrome.windows.create({ url: tabs[0].url });
  const made = [{ old: tabs[0], id: win.tabs[0].id }];
  for (const t of tabs.slice(1)) {
    try {
      const nt = await chrome.tabs.create({ windowId: win.id, url: t.url, active: false, pinned: t.pinned });
      made.push({ old: t, id: nt.id });
    } catch (e) { /* some URLs cannot be reopened */ }
  }
  const groups = {};
  for (const m of made) if (m.old.groupId !== -1) (groups[m.old.groupId] ||= []).push(m.id);
  for (const [gid, ids] of Object.entries(groups)) {
    const g = await chrome.tabGroups.get(Number(gid));
    const ng = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: win.id } });
    await chrome.tabGroups.update(ng, { title: g.title, color: g.color, collapsed: g.collapsed });
  }
}

async function focusGroup(it) {
  const g = it.live;
  if (g.collapsed) await chrome.tabGroups.update(g.id, { collapsed: false });
  const tab = it.tabs.find((t) => t.active) || it.tabs[0];
  if (tab) await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(g.windowId, { focused: true });
}

async function sleepTabs(ids) {
  let done = 0;
  for (const id of ids) {
    try { await chrome.tabs.discard(id); done++; }
    catch (e) { /* the active tab cannot be unloaded */ }
  }
  if (!done) note('Nothing to unload here: Chrome keeps the active tab in memory.');
  else if (ids.length > 1) note('Unloaded from memory: ' + done);
}


async function newTabInGroup(it) {
  const g = it.live;
  const last = it.tabs[it.tabs.length - 1];
  const props = { windowId: g.windowId };
  if (last) props.index = last.index + 1;
  const t = await chrome.tabs.create(props);
  await chrome.tabs.group({ groupId: g.id, tabIds: [t.id] });
}

async function groupTabs(ids) {
  const first = await chrome.tabs.get(ids[0]);
  const foreign = [];
  for (const id of ids.slice(1)) {
    const t = await chrome.tabs.get(id);
    if (t.windowId !== first.windowId) foreign.push(id);
  }
  if (foreign.length) await chrome.tabs.move(foreign, { windowId: first.windowId, index: -1 });
  const gid = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: first.windowId } });
  const name = await askText('Name for the new group', '', { ok: 'Name it', cancel: 'No name' });
  if (name) await chrome.tabGroups.update(gid, { title: name.trim() });
  sel.clear();
}

async function setGroupsCollapsed(w, collapsed) {
  // all of them at once: Chrome folds twenty groups as fast as one
  const jobs = [];
  for (const e of w.seq) {
    if (e.type !== 'group') continue;
    const it = data.items[e.uid];
    if (!it || !it.live) continue;
    collapsed ? ui.expanded.delete(e.uid) : ui.expanded.add(e.uid);
    if (it.live.collapsed !== collapsed) jobs.push(chrome.tabGroups.update(it.live.id, { collapsed }).catch(() => {}));
  }
  await Promise.all(jobs);
}

async function sleepWindow(w) {
  const tabs = await chrome.tabs.query({ windowId: w.id });
  await sleepTabs(tabs.map((t) => t.id));
}

async function closeWindow(w) {
  if (w.tabCount > 1 && !(await ask(`Close ${windowName(w)} with ${w.tabCount} tabs?\n\nYou can bring it back from Closed windows.`, { ok: 'Close window', danger: true }))) return;
  // make sure the saved copy is up to date before the window goes
  await send({ type: 'snapshot' });
  await chrome.windows.remove(w.id);
}

async function saveWinOrder(ids) {
  await chrome.storage.session.set({ winOrder: ids });
}

async function reorderWindow(id, targetId, zone) {
  const ids = data.windows.map((w) => w.id).filter((x) => x !== id);
  const i = ids.indexOf(targetId);
  if (i < 0) return;
  ids.splice(zone === 'before' ? i : i + 1, 0, id);
  await saveWinOrder(ids);
}

// ---- a whole window dragged onto another window or into a group ----
//
// On a header everything merges: into a window, or into a group (the window's own groups
// dissolve into it). At a spot between rows the tabs and groups land right there; inside a
// group the loose tabs join it at that spot and the window's groups follow it, nested in it.
// Pinned tabs stay pinned and join the other window's pinned row.

const gname = (it) => '"' + (it.title || 'no name') + '"';

async function wuidOf(winId) {
  const { idToWuid = {} } = await chrome.storage.session.get('idToWuid');
  return idToWuid[winId] || null;
}

// the emptied window closes by itself; it must not show up in Closed windows,
// its tabs are already in the other window
async function forgetWindowRec(wuid) {
  if (!wuid) return;
  await new Promise((r) => setTimeout(r, 1200));
  await send({ type: 'deleteWindowRec', wuid });
}

// what a window holds, in Chrome's order: its pinned tabs apart, then loose tabs and groups
function windowParts(src) {
  const pinned = [], parts = [];
  for (const e of src.seq) {
    if (e.type === 'tab') {
      if (e.tab.pinned) pinned.push(e.tab.id); else parts.push({ tab: e.tab.id });
    } else {
      const it = data.items[e.uid];
      if (it && it.live) parts.push({ group: it });
    }
  }
  return { pinned, parts };
}

async function movePinned(ids, winId) {
  if (ids.length) await tabOp(() => chrome.tabs.move(ids, { windowId: winId, index: -1 }));
}

function showResult(winId, group) {
  ui.expanded.add('w:' + winId);
  if (group) {
    ui.expanded.add(group.uid);
    chrome.tabGroups.update(group.live.id, { collapsed: false }).catch(() => {});
  }
}

// a group the extension has not stored yet: store it, then look it up again
async function storedGroup(it) {
  if (!isTmp(it.uid) || !it.live) return it;
  await send({ type: 'snapshot' });
  data = await load();
  const again = Object.values(data.items).find((x) => x.live && x.live.id === it.live.id) || it;
  if (isTmp(again.uid)) throw new Error('That group is brand new, try again in a second.');
  return again;
}

// every group and tab of one window moves to the end of another, in their order
async function mergeWindow(srcId, dst) {
  const src = data.windows.find((w) => w.id === srcId);
  if (!src || src.id === dst.id) return;
  if (!(await ask(`Move all ${src.tabCount} tabs from ${windowName(src)} into ${windowName(dst)}?`, { ok: 'Move' }))) return;
  const wuid = await wuidOf(src.id);
  for (const e of src.seq) {
    if (e.type === 'tab') {
      await tabOp(() => chrome.tabs.move(e.tab.id, { windowId: dst.id, index: -1 }));
    } else {
      const it = data.items[e.uid];
      if (it && it.live) await tabOp(() => chrome.tabGroups.move(it.live.id, { windowId: dst.id, index: -1 }));
    }
  }
  showResult(dst.id);
  await forgetWindowRec(wuid);
  note(`Moved ${src.tabCount} tabs into ${windowName(dst)}.`);
}

// dropped on the middle of a group header: every tab joins that group
async function mergeWindowIntoGroup(srcId, target) {
  const src = data.windows.find((w) => w.id === srcId);
  if (!src || !target.live || src.id === target.live.windowId) return;
  const { pinned, parts } = windowParts(src);
  const dissolve = parts.filter((p) => p.group).map((p) => p.group);
  const extra = dissolve.length ? `\n\nIts ${dissolve.length} group${dissolve.length > 1 ? 's merge' : ' merges'} into this one.` : '';
  if (!(await ask(`Move all ${src.tabCount} tabs from ${windowName(src)} into the group ${gname(target)}?${extra}`, { ok: 'Move' }))) return;
  const wuid = await wuidOf(src.id);
  await movePinned(pinned, target.live.windowId);
  const ids = parts.flatMap((p) => (p.tab ? [p.tab] : p.group.tabs.map((t) => t.id)));
  if (ids.length) await dropTabs(ids, target);
  // the merged groups are gone on purpose: they must not show up under Closed groups
  for (const g of dissolve) unlinkGroup(g.uid);
  await saveParents();
  for (const g of dissolve) {
    await send({ type: 'forgetGroupRecord', uid: isTmp(g.uid) ? null : g.uid, groupId: g.live.id });
  }
  showResult(target.live.windowId, target);
  await forgetWindowRec(wuid);
  note(`Moved ${src.tabCount} tabs into ${gname(target)}.`);
}

// dropped between two tabs of a group: the loose tabs join it right there,
// the window's groups go right after it and are nested inside it
async function insertWindowInGroup(srcId, tab, zone) {
  // store every group first, so the nesting can be written for all of them
  await send({ type: 'snapshot' });
  data = await load();
  const src = data.windows.find((w) => w.id === srcId);
  const target = Object.values(data.items).find((x) => x.live && x.live.id === tab.groupId);
  if (!src || !target || src.id === tab.windowId) return;
  const { pinned, parts } = windowParts(src);
  const groups = parts.filter((p) => p.group).map((p) => p.group);
  const extra = groups.length ? `\n\nIts ${groups.length} group${groups.length > 1 ? 's go' : ' goes'} right after this one, nested inside it.` : '';
  if (!(await ask(`Move all ${src.tabCount} tabs from ${windowName(src)} into the group ${gname(target)}, at this spot?${extra}`, { ok: 'Move' }))) return;
  const wuid = await wuidOf(src.id);
  const winId = tab.windowId;
  await movePinned(pinned, winId);
  const loose = parts.filter((p) => p.tab).map((p) => p.tab);
  if (loose.length) await moveTabsNear(loose, tab, zone);
  const placed = [target.live.id];
  for (const g of groups) {
    let last = -1;
    for (const gid of placed) {
      for (const t of await chrome.tabs.query({ groupId: gid })) last = Math.max(last, t.index);
    }
    await tabOp(() => chrome.tabGroups.move(g.live.id, { windowId: winId, index: last + 1 }));
    placed.push(g.live.id);
    if (!isTmp(g.uid) && !isTmp(target.uid)) data.parents[g.uid] = target.uid;
  }
  await saveParents();
  showResult(winId, target);
  await forgetWindowRec(wuid);
  note(`Moved ${src.tabCount} tabs into ${gname(target)}.`);
}

// dropped between rows outside any group, or on the edge of a group: tabs and groups
// land at that spot in their order, groups staying groups
async function insertWindowAt(srcId, anchor, zone) {
  const winId = anchor.tab ? anchor.tab.windowId : anchor.group.live.windowId;
  const src = data.windows.find((w) => w.id === srcId);
  const dst = data.windows.find((w) => w.id === winId);
  if (!src || !dst || src.id === winId) return;
  if (!(await ask(`Move all ${src.tabCount} tabs from ${windowName(src)} into ${windowName(dst)}, at this spot?`, { ok: 'Move' }))) return;
  const wuid = await wuidOf(src.id);
  const { pinned, parts } = windowParts(src);
  await movePinned(pinned, winId);
  let index;
  if (anchor.tab) {
    const t = await chrome.tabs.get(anchor.tab.id);
    index = zone === 'before' ? t.index : t.index + 1;
  } else {
    const gt = (await chrome.tabs.query({ groupId: anchor.group.live.id })).sort((a, b) => a.index - b.index);
    if (!gt.length) throw new Error('That group is gone.');
    index = zone === 'before' ? gt[0].index : gt[gt.length - 1].index + 1;
  }
  for (const p of parts) {
    if (p.tab) {
      await tabOp(() => chrome.tabs.move(p.tab, { windowId: winId, index }));
      index = (await chrome.tabs.get(p.tab)).index + 1;
    } else {
      await tabOp(() => chrome.tabGroups.move(p.group.live.id, { windowId: winId, index }));
      const gt = await chrome.tabs.query({ groupId: p.group.live.id });
      index = Math.max(...gt.map((t) => t.index)) + 1;
    }
  }
  showResult(winId);
  await forgetWindowRec(wuid);
  note(`Moved ${src.tabCount} tabs into ${windowName(dst)}.`);
}

async function reopenClosedTab(rec) {
  await send({ type: 'restoreClosedTab', cid: rec.cid, windowId: data.currentWindowId });
}

async function clearClosedTabs() {
  if (!data.closedTabs.length) { note('No closed tabs in the list.'); return; }
  if (!(await ask(`Remove all ${data.closedTabs.length} closed tabs from the list?`, { ok: 'Remove', danger: true }))) return;
  await send({ type: 'deleteClosedTabs', all: true });
}

async function clearClosedWindows() {
  if (!data.closedWindows.length) { note('No closed windows in the list.'); return; }
  if (!(await ask(`Remove all ${data.closedWindows.length} closed windows from the list?`, { ok: 'Remove', danger: true }))) return;
  await send({ type: 'deleteWindowRec', all: true });
}

function windowMenu(w) {
  return [
    ['Focus this window', () => chrome.windows.update(w.id, { focused: true })],
    ['New tab here', () => chrome.tabs.create({ windowId: w.id })],
    ['Sleep this window', () => sleepWindow(w)],
    ['Duplicate window', async () => {
      if (!(await ask(`Open a copy of this window with ${w.tabCount} tabs?`, { ok: 'Duplicate' }))) return;
      await duplicateWindow(w);
    }],
    null,
    ['Rename window', async () => {
      const name = await askText('Window name\n\nShown in this panel only; it resets when Chrome restarts.', windowName(w), { ok: 'Rename' });
      if (name === null) return;
      await setWindowName(w.id, name.trim());
    }],
    ['Save every group here to bookmarks', async () => {
      const uids = w.seq.filter((e) => e.type === 'group' && !nestedUnder(e.uid, w.id)).map((e) => e.uid);
      if (!uids.length) { note('No groups in this window.'); return; }
      await saveToBookmarks(uids);
    }],
    ['Export window to file', () => exportWindow(w)],
    null,
    ['Close window', () => closeWindow(w), null, 'close']
  ];
}

async function forgetClosedGroup(it) {
  unlinkGroup(it.uid);
  await saveParents();
  await send({ type: 'deleteGroups', uids: [it.uid] });
}

function groupMenu(it) {
  const g = it.live;
  const items = [];
  if (g) {
    items.push(['Go to group', () => focusGroup(it)]);
    items.push(['New tab in this group', () => newTabInGroup(it)]);
    items.push(['Sleep this group', () => sleepTabs(it.tabs.map((x) => x.id))]);
    const others = data.windows.filter((w) => w.id !== g.windowId);
    if (others.length) {
      items.push(['Move to', null, others.map((w) => [windowName(w), () => sendGroupToWindow(it.uid, w.id)])]);
    }
  } else {
    items.push(['How do I open this group?', async () => note(CHROME_HINT)]);
  }
  items.push(null);
  if (g) {
    const mates = data.windows
      .find((w) => w.id === g.windowId).seq
      .filter((e) => e.type === 'group' && e.uid !== it.uid && !isDescendant(e.uid, it.uid) && !isTmp(e.uid))
      .map((e) => data.items[e.uid]);
    if (mates.length) {
      items.push(['Nest into', null, mates.map((m) =>
        [m.title || '(no name)', () => dropGroup(it.uid, m, 'into')])]);
    }
  }
  if (data.parents[it.uid]) {
    items.push(['Move out of parent group', async () => {
      delete data.parents[it.uid];
      await saveParents();
    }]);
  }
  items.push(['Save to bookmarks', () => saveToBookmarks([it.uid])]);
  items.push(['Export group to file', () => exportGroup(it)]);
  items.push(null);
  if (g) {
    items.push(['Ungroup', async () => {
      unlinkGroup(it.uid);
      await saveParents();
      // the group is gone on purpose, so it should not land in the closed list
      await send({ type: 'deleteLiveGroup', uid: isTmp(it.uid) ? null : it.uid, groupId: g.id, keepTabs: true });
    }]);
    items.push(['Close group', async () => {
      if (!(await ask(`Close "${it.title || 'no name'}" (${it.tabs.length} tabs)?`, { ok: 'Close group', danger: true }))) return;
      await chrome.tabs.remove(it.tabs.map((t) => t.id));
    }]);
    items.push(['Delete group', async () => {
      if (!(await ask(`Close "${it.title || 'no name'}" and drop it from this panel?\n\nIf Chrome has the group saved, delete it there too — the panel cannot do that.`, { ok: 'Delete group', danger: true }))) return;
      unlinkGroup(it.uid);
      await saveParents();
      await send({ type: 'deleteLiveGroup', uid: isTmp(it.uid) ? null : it.uid, groupId: g.id });
    }, null, 'trash']);
  } else {
    items.push(['Remove from this list', () => forgetClosedGroup(it), null, 'trash']);
    items.push(['Open a copy in this window', async () => {
      if (!(await ask('Open a copy of this group?\n\nIf Chrome still has this group saved, a second copy will appear there. Only do this if the group is gone from Chrome.', { ok: 'Open a copy' }))) return;
      await send({ type: 'restore', uid: it.uid, windowId: data.currentWindowId });
    }]);
  }
  return items;
}


async function bookmarksRoot() {
  const [tree] = await chrome.bookmarks.getTree();
  const other = tree.children.find((n) => n.folderType === 'other') ||
    tree.children.find((n) => n.id === '2') || tree.children[tree.children.length - 1];
  const kids = await chrome.bookmarks.getChildren(other.id);
  const now = kids.find((n) => !n.url && n.title === BM_ROOT);
  if (now) return now;
  const old = kids.find((n) => !n.url && n.title === BM_ROOT_OLD);
  if (old) return chrome.bookmarks.update(old.id, { title: BM_ROOT });
  return chrome.bookmarks.create({ parentId: other.id, title: BM_ROOT });
}

async function writeFolder(parentId, uid) {
  const it = data.items[uid];
  const folder = await chrome.bookmarks.create({ parentId, title: it.title || '(no name)' });
  const kids = it.live ? childGroupsOf(uid, it.live.windowId) : closedChildren(uid);
  for (const c of kids) await writeFolder(folder.id, c);
  for (const t of it.tabs) {
    if (!t.url) continue;
    try { await chrome.bookmarks.create({ parentId: folder.id, title: tabTitle(t) || t.url, url: t.url }); }
    catch (e) { /* some URLs cannot be bookmarked */ }
  }
}

async function saveToBookmarks(uids) {
  const root = await bookmarksRoot();
  for (const u of uids) await writeFolder(root.id, u);
  note(`Saved to Other bookmarks > ${BM_ROOT}.`);
}

async function saveAllToBookmarks() {
  if (!(await ask(`Save everything to bookmarks?\n\nThe folder "${BM_ROOT}" in Other bookmarks will be replaced.`, { ok: 'Save' }))) return;
  const root = await bookmarksRoot();
  for (const k of await chrome.bookmarks.getChildren(root.id)) {
    if (k.url) await chrome.bookmarks.remove(k.id); else await chrome.bookmarks.removeTree(k.id);
  }
  const done = new Set();
  for (const w of data.windows) {
    for (const e of w.seq) {
      if (e.type !== 'group' || nestedUnder(e.uid, w.id) || done.has(e.uid)) continue;
      await writeFolder(root.id, e.uid);
      done.add(e.uid);
    }
  }
  for (const u of closedTop()) if (!done.has(u)) await writeFolder(root.id, u);
  note(`Everything saved to Other bookmarks > ${BM_ROOT}.`);
}

async function purgeClosed(olderThanDays) {
  const stale = data.closed.filter((it) => !olderThanDays || Date.now() - it.lastSeen > olderThanDays * DAY);
  if (!stale.length) { note('No matching closed groups.'); return; }
  const what = olderThanDays
    ? `Remove ${stale.length} closed groups not seen for over ${olderThanDays} days?`
    : `Remove all ${stale.length} closed groups from the list?`;
  if (!(await ask(what + '\n\nNothing is deleted in Chrome.', { ok: 'Remove', danger: true }))) return;
  for (const it of stale) unlinkGroup(it.uid);
  await saveParents();
  await send({ type: 'deleteGroups', uids: stale.map((it) => it.uid) });
  note('Removed from the list: ' + stale.length);
}

// ---- export and import ----
//
// One file format for all three exports: windows as lists of tabs (each tab knowing its group,
// the same shape Closed windows keep), groups with their tabs, and the nesting between them.
// A session: open windows, and all of Recently closed (closed windows, every group, closed tabs,
// sessions). A window: its tabs and groups. A group: it and the groups nested in it.
// Import opens what the file holds: one group, or one window, opens in a new window at once;
// several windows ask first: as they were, all in one window (windows become groups, their
// groups nested in them), or only into Recently closed. What was closed goes to Recently closed.

const EXPORT_VERSION = 6;
const today = () => new Date().toISOString().slice(0, 10);
const fileSafe = (s) => (s || '').replace(/[\\/:*?"<>|]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40) || 'untitled';

function download(name, body) {
  const blob = new Blob([JSON.stringify({ app: 'tab-groups-panel', version: EXPORT_VERSION, exportedAt: Date.now(), ...body }, null, 2)],
    { type: 'application/json' });
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const savedTab = (t, g) => ({ title: tabTitle(t) || t.url, url: t.url || t.pendingUrl || '', pinned: !!t.pinned,
  group: g ? { title: g.title || '', color: g.color } : null });

function windowRecord(w, wuid) {
  const tabs = [];
  for (const e of w.seq) {
    if (e.type === 'tab') tabs.push(savedTab(e.tab, null));
    else {
      const it = data.items[e.uid];
      if (it) for (const t of it.tabs) tabs.push(savedTab(t, it));
    }
  }
  return { wuid: wuid || null, name: windowName(w), open: true, lastSeen: Date.now(), tabs: tabs.filter((t) => t.url) };
}

// stored copies of these groups, and only the nesting between them (with the nested groups'
// spots among their parents' tabs)
function groupsSubset(groups, parents, uids, nestAt) {
  const keep = new Set(uids.filter((u) => groups[u]));
  const out = {}, nest = {}, at = {};
  for (const u of keep) out[u] = groups[u];
  for (const [c, p] of Object.entries(parents || {})) if (keep.has(c) && keep.has(p)) nest[c] = p;
  for (const [c, a] of Object.entries(nestAt || {})) if (nest[c] && a && a.p === nest[c]) at[c] = a;
  return { groups: out, parents: nest, nestAt: at };
}

// the stored copies are brought up to date first, so the file holds what is on screen now
async function freshStore() {
  await send({ type: 'snapshot' });
  data = await load();
  const local = await chrome.storage.local.get(['groups', 'parents', 'nestAt', 'closedTabs', 'sessions']);
  const { idToWuid = {} } = await chrome.storage.session.get('idToWuid');
  return { ...local, idToWuid };
}

async function exportAll() {
  const st = await freshStore();
  const windows = [
    ...data.windows.map((w) => windowRecord(w, st.idToWuid[w.id])),
    ...data.closedWindows.map((r) => ({ ...r, open: false }))
  ];
  download('tabaton-session-' + today() + '.json', {
    kind: 'everything', windows, groups: st.groups || {}, parents: st.parents || {}, nestAt: st.nestAt || {},
    closedTabs: st.closedTabs || [],
    sessions: st.sessions || []
  });
  note(`Session exported: ${data.windows.length} open windows, ${Object.keys(st.groups || {}).length} groups, ` +
    `and Recently closed: ${data.closedWindows.length} windows, ${(st.closedTabs || []).length} tabs, ${(st.sessions || []).length} sessions.`);
}

async function exportWindow(w) {
  const st = await freshStore();
  const win = data.windows.find((x) => x.id === w.id);
  if (!win) throw new Error('That window is gone.');
  const uids = win.seq.filter((e) => e.type === 'group').map((e) => e.uid);
  download('window-' + fileSafe(windowName(win)) + '-' + today() + '.json', {
    kind: 'window', windows: [windowRecord(win, st.idToWuid[win.id])], ...groupsSubset(st.groups || {}, st.parents, uids, st.nestAt)
  });
  note(`Exported ${windowName(win)}: ${win.tabCount} tabs, ${uids.length} groups.`);
}

async function exportGroup(it) {
  const st = await freshStore();
  const found = (it.live && Object.values(data.items).find((x) => x.live && x.live.id === it.live.id)) || data.items[it.uid];
  if (!found || isTmp(found.uid)) throw new Error('That group is brand new, try again in a second.');
  const uids = [found.uid, ...Object.keys(data.items).filter((u) => isDescendant(u, found.uid))];
  const subset = groupsSubset(st.groups || {}, st.parents, uids, st.nestAt);
  download('group-' + fileSafe(found.title) + '-' + today() + '.json', { kind: 'group', ...subset });
  const inside = Object.keys(subset.groups).length - 1;
  note(`Exported ${gname(found)}` + (inside ? ` with ${inside} nested group${inside > 1 ? 's' : ''}.` : '.'));
}

$('importFile').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  run(async () => {
    let d;
    try { d = JSON.parse(await file.text()); } catch (err) { throw new Error('That file is not an export from this extension.'); }
    if (!d || d.app !== 'tab-groups-panel') throw new Error('That file is not an export from this extension.');
    const wins = Array.isArray(d.windows) ? d.windows.filter((r) => r && Array.isArray(r.tabs) && r.tabs.length) : [];
    const openWins = d.kind === 'window' ? wins : wins.filter((r) => r.open !== false);
    if (d.kind === 'group') { await importOpen(d, 'group'); return; }
    if (openWins.length <= 1) { await importOpen(d, 'asIs'); return; }
    askImport(d, openWins.length);
  });
};

// a file with several windows: how to bring them in
function askImport(d, n) {
  const form = el('div', 'formbox importask');
  form.append(el('div', 'formhead', 'Import ' + n + ' windows'),
    el('div', 'formsub', 'From ' + (d.kind === 'everything' ? 'a saved session' : 'a file') + '. What was closed goes to Recently closed.'));
  const btn = (text, title, mode) => {
    const b = el('button', 'importbtn', text);
    b.type = 'button';
    b.title = title;
    b.onclick = () => { closeMenu(); run(() => importOpen(d, mode)); };
    return b;
  };
  form.append(
    btn('Open them as they were', 'Every window opens as a window, with its groups', 'asIs'),
    btn('Open in one window', 'One new window: each window becomes a group, its groups nested in it', 'oneWindow'),
    btn('Only add to Recently closed', 'Nothing opens; the windows wait under Recently closed', 'closed'));
  openForm(form);
}

const IMPORT_COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];

async function importOpen(d, mode) {
  const wins = Array.isArray(d.windows) ? d.windows.filter((r) => r && Array.isArray(r.tabs) && r.tabs.length) : [];
  const isOpen = (r) => d.kind === 'window' || r.open !== false;
  const openWins = mode === 'closed' ? [] : wins.filter(isOpen);
  const closedWins = mode === 'closed' ? wins : wins.filter((r) => !isOpen(r));
  // every group that opens is tied to a record: its own from the file, or a copy when that very
  // group is open right now; the nesting from the file follows the same records
  const fileGroups = d.groups || {};
  const liveNow = new Set(Object.values(data.items).filter((x) => x.live).map((x) => x.uid));
  const uidFor = {}, extraGroups = {}, extraParents = {};
  const useUid = (fu) => {
    if (uidFor[fu]) return uidFor[fu];
    if (!liveNow.has(fu)) return (uidFor[fu] = fu);
    const nu = crypto.randomUUID();
    extraGroups[nu] = { ...fileGroups[fu], uid: nu };
    return (uidFor[fu] = nu);
  };
  const fileUidOf = (g) => {
    const hit = Object.values(fileGroups).find((x) => x && x.title === g.title && x.color === g.color);
    return hit ? hit.uid : null;
  };
  const tagged = (t) => {
    if (!t.group) return { url: t.url, pinned: t.pinned };
    const fu = fileUidOf(t.group);
    return { url: t.url, pinned: t.pinned, group: { title: t.group.title, color: t.group.color, ...(fu ? { uid: useUid(fu) } : {}) } };
  };
  let lists = [];
  if (mode === 'group') {
    // the top group of the file, then the groups nested in it, all in one new window
    const uids = Object.keys(fileGroups);
    const parents = d.parents || {};
    const order = [];
    const visit = (u) => { order.push(u); for (const c of uids.filter((x) => parents[x] === u)) visit(c); };
    for (const u of uids.filter((x) => !parents[x] || !fileGroups[parents[x]])) visit(u);
    const list = [];
    for (const u of order) {
      const g = fileGroups[u];
      const uid = useUid(u);
      for (const t of g.tabs || []) list.push({ url: t.url, group: { title: g.title || '', color: g.color || 'grey', uid } });
    }
    lists = [list];
  } else if (mode === 'oneWindow') {
    // each window becomes a group named after it; its own groups are nested in that group
    const list = [];
    openWins.forEach((r, i) => {
      const name = r.name || 'Window ' + (i + 1);
      const color = IMPORT_COLORS[i % IMPORT_COLORS.length];
      const loose = r.tabs.filter((t) => !t.group);
      let holder = null;
      if (loose.length) {
        holder = crypto.randomUUID();
        extraGroups[holder] = { uid: holder, title: name, color, tabs: loose.map((t) => ({ title: t.title || t.url, url: t.url })), lastSeen: Date.now() };
        for (const t of loose) list.push({ url: t.url, group: { title: name, color, uid: holder } });
      }
      // its groups, in order, each right after the one before
      const seen = [];
      for (const t of r.tabs) if (t.group && !seen.some((x) => x.title === t.group.title && x.color === t.group.color)) seen.push(t.group);
      for (const g of seen) {
        for (const t of r.tabs) if (t.group && t.group.title === g.title && t.group.color === g.color) list.push(tagged(t));
        const fu = fileUidOf(g);
        if (holder && fu) extraParents[useUid(fu)] = holder;
      }
    });
    lists = [list];
  } else lists = openWins.map((r) => r.tabs.map(tagged));
  // the file's nesting, between the records the groups open as
  const fileParents = {};
  for (const [c, p] of Object.entries(d.parents || {})) fileParents[uidFor[c] || c] = uidFor[p] || p;
  // nested from the file, the window's own groups keep their nesting inside the window group
  for (const [c, p] of Object.entries(fileParents)) if (extraParents[c] && fileParents[c] && Object.values(uidFor).includes(p)) delete extraParents[c];

  // and where the nested ones sit among their parents' tabs (by address: tab ids do not travel)
  const fileNestAt = {};
  for (const [c, a] of Object.entries(d.nestAt || {})) {
    if (a && typeof a === 'object' && typeof a.p === 'string' && Number.isFinite(a.n)) {
      fileNestAt[uidFor[c] || c] = { p: uidFor[a.p] || a.p, n: a.n, ...(typeof a.url === 'string' ? { url: a.url } : {}) };
    }
  }

  const groups = await send({ type: 'importGroups', groups: { ...fileGroups, ...extraGroups } });
  const local = await chrome.storage.local.get(['parents', 'nestAt']);
  await chrome.storage.local.set({
    parents: { ...fileParents, ...extraParents, ...(local.parents || {}) },
    nestAt: { ...fileNestAt, ...(local.nestAt || {}) }
  });
  const opened = lists.length ? await send({ type: 'openTabLists', lists }) : 0;
  const closed = closedWins.length ? await send({ type: 'importWindows', windows: closedWins }) : 0;
  const tabs = Array.isArray(d.closedTabs) ? await send({ type: 'importClosedTabs', tabs: d.closedTabs }) : 0;
  const sessions = Array.isArray(d.sessions) ? await send({ type: 'importSessions', sessions: d.sessions }) : 0;
  const parts = [];
  if (opened) parts.push(mode === 'oneWindow' ? `${openWins.length} windows opened as groups in one window` : `${opened} window${opened > 1 ? 's' : ''} opened`);
  if (closed) parts.push(`${closed} windows to Recently closed`);
  if (mode !== 'oneWindow' && !opened && groups) parts.push(`${groups} groups`);
  if (tabs) parts.push(`${tabs} closed tabs`);
  if (sessions) parts.push(`${sessions} sessions`);
  note(parts.length ? 'Imported: ' + parts.join(', ') + '.' : 'Nothing new in that file: everything in it is already here.');
}

