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

// the open tab of each window stays awake (the one being looked at); only a window put away in
// the dock / taskbar can be put to sleep whole (1.5.19)
async function sleepTabs(ids) {
  let done = 0;
  const away = new Map();
  for (const id of ids) {
    const t = data.tabById[id];
    if (t && t.active) {
      if (!away.has(t.windowId)) away.set(t.windowId, await chrome.windows.get(t.windowId).then((w) => w.state === 'minimized').catch(() => false));
      if (!away.get(t.windowId)) continue;
    }
    try { await chrome.tabs.discard(id); done++; }
    catch (e) { /* Chrome would not unload it */ }
  }
  if (!done) note(tx('panel_nothing_to_unload_here_chrome_keeps'));
  else if (ids.length > 1) note(tx('panel_unloaded_count', done));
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
  const name = await askText(tx('panel_name_for_the_new_group'), '', { ok: tx('panel_name_it'), cancel: tx('panel_no_name') });
  if (name) await chrome.tabGroups.update(gid, { title: name.trim() });
  sel.clear();
}

// tabs to another window, or to a new one (windowId null), in their order: a group whose tabs all
// go moves as the group it is; tabs taken out of a group make a group of the same name and colour
async function moveTabsToWindow(ids, windowId) {
  const tabs = [];
  for (const id of ids) { try { tabs.push(await chrome.tabs.get(id)); } catch (e) { /* gone */ } }
  if (!tabs.length) return;
  tabs.sort((a, b) => (a.windowId - b.windowId) || (a.index - b.index));
  let target = windowId, blank = null;
  if (target == null) {
    // a new window opens with a tab of its own, closed once the tabs are in
    const win = await chrome.windows.create({ focused: true });
    target = win.id;
    blank = win.tabs && win.tabs[0] ? win.tabs[0].id : null;
  }
  const units = [];
  for (const t of tabs) {
    const last = units[units.length - 1];
    if (t.groupId !== -1 && last && last.gid === t.groupId) last.tabs.push(t);
    else units.push({ gid: t.groupId, tabs: [t] });
  }
  for (const u of units) {
    const ids = u.tabs.map((t) => t.id);
    if (u.gid === -1) {
      const move = u.tabs.filter((t) => t.windowId !== target).map((t) => t.id);
      if (move.length) await chrome.tabs.move(move, { windowId: target, index: -1 });
      continue;
    }
    let g = null;
    try { g = await chrome.tabGroups.get(u.gid); } catch (e) { /* gone */ }
    if (g && g.windowId === target) continue;
    const whole = g && (await chrome.tabs.query({ groupId: u.gid })).length === ids.length;
    if (whole) { await chrome.tabGroups.move(u.gid, { windowId: target, index: -1 }); continue; }
    await chrome.tabs.move(ids, { windowId: target, index: -1 });
    const ng = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: target } });
    if (g) await chrome.tabGroups.update(ng, { title: g.title, color: g.color });
  }
  if (blank != null) await chrome.tabs.remove(blank).catch(() => {});
  await chrome.windows.update(target, { focused: true }).catch(() => {});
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
  if (w.tabCount > 1 && !(await ask(txp('panel_close_with_tabs_you_can_bring', w.tabCount, windowName(w)), { ok: tx('panel_close_window'), danger: true }))) return;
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

const gname = (it) => tx('panel_quoted_name', it.title || tx('panel_no_name'));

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
  if (isTmp(again.uid)) throw new Error(tx('panel_that_group_is_brand_new_try'));
  return again;
}

// every group and tab of one window moves to the end of another, in their order
async function mergeWindow(srcId, dst) {
  const src = data.windows.find((w) => w.id === srcId);
  if (!src || src.id === dst.id) return;
  const how = await askWindowMove(src, dst);
  if (!how) return;
  const wuid = await wuidOf(src.id);
  for (const e of src.seq) {
    if (e.type === 'tab') {
      await tabOp(() => chrome.tabs.move(e.tab.id, { windowId: dst.id, index: -1 }));
    } else {
      const it = data.items[e.uid];
      if (it && it.live) await tabOp(() => chrome.tabGroups.move(it.live.id, { windowId: dst.id, index: -1 }));
    }
  }
  if (how === 'alt') await windowAsGroup(src, dst.id);
  showResult(dst.id);
  await forgetWindowRec(wuid);
  note(txp('panel_moved_tabs_into', src.tabCount, windowName(dst)));
}

// a whole window dropped on another one: Merge (its tabs and groups as they are), Move as new
// group (see windowAsGroup) or Cancel → true | 'alt' | false
const askWindowMove = (src, dst) =>
  ask(txp('panel_move_all_tabs_from_into', src.tabCount, windowName(src), windowName(dst)), { ok: tx('panel_merge'), alt: tx('panel_move_as_new_group') });

// "Move as new group": the window's loose tabs, already moved over, become one group named after
// the window, and its groups go right after that one, nested inside it. A window of groups only
// has nothing to make the new group of: its groups just stay as they came.
async function windowAsGroup(src, winId) {
  const { parts } = windowParts(src);
  const loose = parts.filter((p) => p.tab).map((p) => p.tab);
  const groups = parts.filter((p) => p.group).map((p) => p.group);
  if (!loose.length) return;
  const gid = await tabOp(() => chrome.tabs.group({ tabIds: loose, createProperties: { windowId: winId } }));
  await chrome.tabGroups.update(gid, { title: windowName(src) });
  const lastOf = async (id) => Math.max(...(await chrome.tabs.query({ groupId: id })).map((t) => t.index));
  let last = await lastOf(gid);
  for (const g of groups) {
    await tabOp(() => chrome.tabGroups.move(g.live.id, { windowId: winId, index: last + 1 }));
    last = await lastOf(g.live.id);
  }
  if (!groups.length) return;
  await send({ type: 'snapshot' });
  data = await load();
  const outer = Object.values(data.items).find((x) => x.live && x.live.id === gid);
  if (!outer || isTmp(outer.uid)) return;
  for (const g of groups) if (!isTmp(g.uid)) data.parents[g.uid] = outer.uid;
  await saveParents();
  ui.expanded.add(outer.uid);
}

// dropped on the middle of a group header: every tab joins that group
async function mergeWindowIntoGroup(srcId, target) {
  const src = data.windows.find((w) => w.id === srcId);
  if (!src || !target.live || src.id === target.live.windowId) return;
  const { pinned, parts } = windowParts(src);
  const dissolve = parts.filter((p) => p.group).map((p) => p.group);
  const extra = dissolve.length ? '\n\n' + txp('panel_its_groups_merge', dissolve.length) : '';
  if (!(await ask(txp('panel_move_all_tabs_from_into_the', src.tabCount, windowName(src), gname(target), extra), { ok: tx('panel_move') }))) return;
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
  note(txp('panel_moved_tabs_into_2', src.tabCount, gname(target)));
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
  const extra = groups.length ? '\n\n' + txp('panel_its_groups_go_after', groups.length) : '';
  if (!(await ask(txp('panel_move_all_tabs_from_into_the_2', src.tabCount, windowName(src), gname(target), extra), { ok: tx('panel_move') }))) return;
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
  note(txp('panel_moved_tabs_into_2', src.tabCount, gname(target)));
}

// dropped between rows outside any group, or on the edge of a group: tabs and groups
// land at that spot in their order, groups staying groups
async function insertWindowAt(srcId, anchor, zone) {
  const winId = anchor.tab ? anchor.tab.windowId : anchor.group.live.windowId;
  const src = data.windows.find((w) => w.id === srcId);
  const dst = data.windows.find((w) => w.id === winId);
  if (!src || !dst || src.id === winId) return;
  const how = await askWindowMove(src, dst);
  if (!how) return;
  const wuid = await wuidOf(src.id);
  const { pinned, parts } = windowParts(src);
  await movePinned(pinned, winId);
  let index;
  if (anchor.tab) {
    const t = await chrome.tabs.get(anchor.tab.id);
    index = zone === 'before' ? t.index : t.index + 1;
  } else {
    const gt = (await chrome.tabs.query({ groupId: anchor.group.live.id })).sort((a, b) => a.index - b.index);
    if (!gt.length) throw new Error(tx('panel_that_group_is_gone'));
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
  if (how === 'alt') await windowAsGroup(src, winId);
  showResult(winId);
  await forgetWindowRec(wuid);
  note(txp('panel_moved_tabs_into', src.tabCount, windowName(dst)));
}

async function reopenClosedTab(rec) {
  await send({ type: 'restoreClosedTab', cid: rec.cid, windowId: data.currentWindowId });
}

async function clearClosedTabs() {
  if (!data.closedTabs.length) { note(tx('panel_no_closed_tabs_in_the_list')); return; }
  if (!(await ask(txp('panel_remove_all_closed_tabs_from_the', data.closedTabs.length), { ok: tx('panel_remove'), danger: true }))) return;
  await send({ type: 'deleteClosedTabs', all: true });
}

async function clearClosedWindows() {
  if (!data.closedWindows.length) { note(tx('panel_no_closed_windows_in_the_list')); return; }
  if (!(await ask(txp('panel_remove_all_closed_windows_from_the', data.closedWindows.length), { ok: tx('panel_remove'), danger: true }))) return;
  await send({ type: 'deleteWindowRec', all: true });
}

function windowMenu(w) {
  return [
    [tx('panel_focus_this_window'), () => chrome.windows.update(w.id, { focused: true })],
    [tx('panel_new_tab_here'), () => chrome.tabs.create({ windowId: w.id })],
    [tx('panel_sleep_this_window'), () => sleepWindow(w)],
    [tx('panel_duplicate_window'), async () => {
      if (!(await ask(txp('panel_open_a_copy_of_this_window', w.tabCount), { ok: tx('panel_duplicate') }))) return;
      await duplicateWindow(w);
    }],
    null,
    [tx('panel_rename_window'), async () => {
      const name = await askText(tx('panel_window_name_shown_in_this_panel'), windowName(w), { ok: tx('panel_rename') });
      if (name === null) return;
      await setWindowName(w.id, name.trim());
    }],
    ...callHooks('winMenu', w).flat(),
    [tx('panel_save_every_group_here_to_bookmarks'), async () => {
      const uids = w.seq.filter((e) => e.type === 'group' && !nestedUnder(e.uid, w.id)).map((e) => e.uid);
      if (!uids.length) { note(tx('panel_no_groups_in_this_window')); return; }
      await saveToBookmarks(uids);
    }],
    [tx('panel_export_window_to_file'), () => exportWindow(w)],
    null,
    [tx('panel_close_window'), () => closeWindow(w), null, 'close']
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
    items.push([tx('panel_go_to_group'), () => focusGroup(it)]);
    items.push([tx('panel_new_tab_in_this_group'), () => newTabInGroup(it)]);
    items.push([tx('panel_sleep_this_group'), () => sleepTabs(it.tabs.map((x) => x.id))]);
    const others = data.windows.filter((w) => w.id !== g.windowId);
    if (others.length) {
      items.push([tx('panel_move_to'), null, others.map((w) => [windowName(w), () => sendGroupToWindow(it.uid, w.id)])]);
    }
  } else {
    items.push([tx('panel_open_a_copy_here'), () => send({ type: 'restore', uid: it.uid, windowId: data.currentWindowId }), null, 'restore']);
    items.push([tx('panel_open_a_copy_in_a_new_window'), () => send({ type: 'restore', uid: it.uid, newWindow: true })]);
  }
  items.push(null);
  if (g) {
    const mates = data.windows
      .find((w) => w.id === g.windowId).seq
      .filter((e) => e.type === 'group' && e.uid !== it.uid && !isDescendant(e.uid, it.uid) && !isTmp(e.uid))
      .map((e) => data.items[e.uid]);
    if (mates.length) {
      items.push([tx('panel_nest_into'), null, mates.map((m) =>
        [m.title || tx('panel_no_name_paren'), () => dropGroup(it.uid, m, 'into')])]);
    }
  }
  if (data.parents[it.uid]) {
    items.push([tx('panel_move_out_of_parent_group'), async () => {
      delete data.parents[it.uid];
      await saveParents();
    }]);
  }
  items.push([tx('panel_save_to_bookmarks'), () => saveToBookmarks([it.uid])]);
  items.push([tx('panel_export_group_to_file'), () => exportGroup(it)]);
  items.push(null);
  if (g) {
    items.push([tx('panel_ungroup'), async () => {
      unlinkGroup(it.uid);
      await saveParents();
      // the group is gone on purpose, so it should not land in the closed list
      await send({ type: 'deleteLiveGroup', uid: isTmp(it.uid) ? null : it.uid, groupId: g.id, keepTabs: true });
    }]);
    items.push([tx('panel_close_group'), async () => {
      // closed by an extension, a group is not kept among Chrome's saved groups (no way to ask for it):
      // the question says so; the group stays here, under Recently closed
      if (!(await ask(txp('panel_close_group_ask', it.tabs.length, gname(it)) + '\n\n' + tx('panel_close_group_not_saved'), { ok: tx('panel_close_group'), danger: true }))) return;
      await chrome.tabs.remove(it.tabs.map((t) => t.id));
    }]);
    items.push([tx('panel_delete_group'), async () => {
      if (!(await ask(tx('panel_delete_group_ask', gname(it)), { ok: tx('panel_delete_group'), danger: true }))) return;
      unlinkGroup(it.uid);
      await saveParents();
      await send({ type: 'deleteLiveGroup', uid: isTmp(it.uid) ? null : it.uid, groupId: g.id });
    }, null, 'trash']);
  } else {
    items.push([tx('panel_remove_from_this_list'), () => favHeld('g', it.uid) || forgetClosedGroup(it), null, 'trash']);
  }
  return items;
}

// a closed group: Chrome keeps the group itself (the bookmarks bar, the tab groups menu) and gives
// an extension no way to open that one, so ↺ opens a copy, here or in a new window, and says so
async function askOpenGroupCopy(it) {
  const how = await ask(tx('panel_open_a_copy_of_this_group_ask', gname(it)), { ok: tx('panel_open_a_copy_here'), alt: tx('panel_open_a_copy_in_a_new_window') });
  if (how === true) await send({ type: 'restore', uid: it.uid, windowId: data.currentWindowId });
  else if (how === 'alt') await send({ type: 'restore', uid: it.uid, newWindow: true });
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
  const folder = await chrome.bookmarks.create({ parentId, title: it.title || tx('panel_no_name_paren') });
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
  note(tx('panel_saved_to_other_bookmarks', BM_ROOT));
}

async function saveAllToBookmarks() {
  if (!(await ask(tx('panel_save_everything_to_bookmarks_the_folder', BM_ROOT), { ok: tx('panel_save') }))) return;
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
  note(tx('panel_everything_saved_to_other_bookmarks', BM_ROOT));
}

async function purgeClosed(olderThanDays) {
  // (a starred one stays: favourites)
  const stale = data.closed.filter((it) => (!olderThanDays || Date.now() - it.lastSeen > olderThanDays * DAY) && !favKeep('g', it.uid));
  if (!stale.length) { note(tx('panel_no_matching_closed_groups')); return; }
  const what = olderThanDays
    ? txp('panel_remove_closed_groups_not_seen_for', stale.length, olderThanDays)
    : txp('panel_remove_all_closed_groups_from_the', stale.length);
  if (!(await ask(what + '\n\n' + tx('panel_nothing_deleted_in_chrome'), { ok: tx('panel_remove'), danger: true }))) return;
  for (const it of stale) unlinkGroup(it.uid);
  await saveParents();
  await send({ type: 'deleteGroups', uids: stale.map((it) => it.uid) });
  note(tx('panel_removed_from_list_count', stale.length));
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
    txp('panel_and_recently_closed_windows_tabs_session', data.closedWindows.length, (st.closedTabs || []).length, (st.sessions || []).length));
}

async function exportWindow(w) {
  const st = await freshStore();
  const win = data.windows.find((x) => x.id === w.id);
  if (!win) throw new Error(tx('panel_that_window_is_gone'));
  const uids = win.seq.filter((e) => e.type === 'group').map((e) => e.uid);
  download('window-' + fileSafe(windowName(win)) + '-' + today() + '.json', {
    kind: 'window', windows: [windowRecord(win, st.idToWuid[win.id])], ...groupsSubset(st.groups || {}, st.parents, uids, st.nestAt)
  });
  note(txp('panel_exported_tabs_groups', win.tabCount, windowName(win), uids.length));
}

async function exportGroup(it) {
  const st = await freshStore();
  const found = (it.live && Object.values(data.items).find((x) => x.live && x.live.id === it.live.id)) || data.items[it.uid];
  if (!found || isTmp(found.uid)) throw new Error(tx('panel_that_group_is_brand_new_try'));
  const uids = [found.uid, ...Object.keys(data.items).filter((u) => isDescendant(u, found.uid))];
  const subset = groupsSubset(st.groups || {}, st.parents, uids, st.nestAt);
  download('group-' + fileSafe(found.title) + '-' + today() + '.json', { kind: 'group', ...subset });
  const inside = Object.keys(subset.groups).length - 1;
  note(inside ? txp('panel_exported_group_nested', inside, gname(found)) : tx('panel_exported_group', gname(found)));
}

$('importFile').onchange = (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  run(async () => {
    let d;
    try { d = JSON.parse(await file.text()); } catch (err) { throw new Error(tx('panel_that_file_is_not_an_export')); }
    if (!d || d.app !== 'tab-groups-panel') throw new Error(tx('panel_that_file_is_not_an_export'));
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
  form.append(el('div', 'formhead', txp('panel_import_windows', n)),
    el('div', 'formsub', d.kind === 'everything' ? tx('panel_import_from_session') : tx('panel_import_from_file')));
  const btn = (text, title, mode) => {
    const b = el('button', 'importbtn', text);
    b.type = 'button';
    b.title = title;
    b.onclick = () => { closeMenu(); run(() => importOpen(d, mode)); };
    return b;
  };
  form.append(
    btn(tx('panel_open_them_as_they_were'), tx('panel_every_window_opens_as_a_window'), 'asIs'),
    btn(tx('panel_open_in_one_window'), tx('panel_one_new_window_each_window_becomes'), 'oneWindow'),
    btn(tx('panel_only_add_to_recently_closed'), tx('panel_nothing_opens_the_windows_wait_under'), 'closed'));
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
      const name = r.name || tx('panel_window_n', i + 1);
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
  if (opened) parts.push(mode === 'oneWindow' ? txp('panel_windows_opened_as_groups_in_one', openWins.length) : txp('panel_windows_opened', opened));
  if (closed) parts.push(txp('panel_windows_to_recently_closed', closed));
  if (mode !== 'oneWindow' && !opened && groups) parts.push(txp('panel_groups_3', groups));
  if (tabs) parts.push(txp('panel_closed_tabs', tabs));
  if (sessions) parts.push(txp('panel_sessions', sessions));
  note(parts.length ? tx('panel_imported_list', parts.join(', ')) : tx('panel_nothing_new_in_that_file_everything'));
}

