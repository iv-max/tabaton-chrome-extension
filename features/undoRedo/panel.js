// Undo / Redo: ↶ takes back the last thing done, ↷ does it again. Each view has a history of its
// own: the tabs (tabs, groups and windows), the sound view (volume, speed, Solo, play / pause,
// opening and folding a tab) and the bookmarks (moving, deleting, a new folder); those two views
// hand their steps over through the core's undoStep(). Settings keep theirs in their own window.
// Up to 20 steps each (Settings › History: 10 to 50), kept only while the panel is open. In the tabs view, what a step was is read from what
// changed: the panel notes where every tab was before a click or a drop (core's undoable) and
// compares after. Tabs that moved go back where they were; tabs that closed open again from
// Recently closed (a window or a group as a whole); tabs that opened (a restore) close again; and
// records taken off the Recently closed lists come back. Styles and settings are not steps (they
// have their own arrows in Settings). After a step a short note shows to the right of the arrows,
// over the other buttons, and fades.

const UNDO_MAX = 20;
const undoMax = () => { const n = Number(settings.undoMax); return n >= 10 && n <= 50 ? n : UNDO_MAX; };
const UNDO_ICONS = {
  undo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M5.6 3.4 2.6 6.4l3 3M3 6.4h7a3.4 3.4 0 0 1 0 6.8H7.6" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  redo: '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10.4 3.4l3 3-3 3M13 6.4H6a3.4 3.4 0 0 0 0 6.8h2.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const undoStacks = { tabs: { undo: [], redo: [] }, sound: { undo: [], redo: [] }, bookmarks: { undo: [], redo: [] } };
// the view open now: its arrows and its history
const undoView = () => (ui.audio ? 'sound' : ui.bookmarks ? 'bookmarks' : 'tabs');
function undoKeep(view, step) {
  const h = undoStacks[view] || undoStacks.tabs;
  h.undo.push(step);
  while (h.undo.length > undoMax()) h.undo.shift();
  h.redo.length = 0;
  undoShow();
}
hook('undoStep', undoKeep);

// where everything is now: every tab (its window, place, group, address), the groups' looks, the
// windows' and groups' records, and the Recently closed lists with the nesting
async function undoLook() {
  const [tabs, groups, st, ss] = await Promise.all([
    chrome.tabs.query({}), chrome.tabGroups.query({}),
    chrome.storage.local.get(['closedTabs', 'windows', 'groups', 'sessions', 'parents', 'nestAt']),
    chrome.storage.session.get(['idToWuid', 'idToUid'])
  ]);
  const t = new Map(tabs.map((x) => [x.id, { id: x.id, windowId: x.windowId, index: x.index, groupId: x.groupId,
    pinned: x.pinned, url: x.url || x.pendingUrl || '' }]));
  const g = new Map(groups.map((x) => [x.id, { title: x.title || '', color: x.color, collapsed: x.collapsed, windowId: x.windowId }]));
  return { t, g, st, wuid: ss.idToWuid || {}, uid: ss.idToUid || {} };
}

// Tabs closed or opened in Chrome itself (the tab's own ×, Cmd / Ctrl + W, a new tab, a window
// closed) are steps too, while the panel is open. Only the closing and opening are noted, not the
// moving, and not what the panel itself did (that is noted by its own click, below). The picture
// of where everything is is taken again only when the set of tabs has changed.
let undoBase = null, undoIds = '', undoBusy = 0;
const undoIdsOf = (look) => [...look.t.keys()].sort((x, y) => x - y).join(',');
async function undoQuiet(fn) {
  undoBusy++;
  try { return await fn(); } finally {
    try { undoBase = await undoLook(); undoIds = undoIdsOf(undoBase); } catch (e) { undoBase = null; }
    undoBusy--;
  }
}
hook('refreshed', async () => {
  if (undoBusy || !data) return;
  const ids = Object.keys(data.tabById).join(',');
  if (undoBase && ids === undoIds) return;
  const prev = undoBase;
  const now = await undoLook();
  if (undoBusy) return;
  undoBase = now;
  undoIds = undoIdsOf(now);
  if (!prev) return;
  const { gone, came } = undoDiff(prev, now);
  const step = came.length ? restoreStep(now, came) : gone.length ? closeStep(prev, now, gone) : null;
  if (step) undoKeep('tabs', step);
});
// the panel was out of sight: what changed meanwhile is not one step
hook('hidden', () => { undoBase = null; undoIds = ''; });

hook('undoWatch', async (fn) => {
  undoBusy++;
  try {
    const a = await undoLook();
    let out;
    try { out = await fn(); } finally {
      const b = await undoLook();
      undoBase = b;
      undoIds = undoIdsOf(b);
      const step = undoStepOf(a, b);
      if (step) undoKeep('tabs', step);
    }
    return out;
  } finally { undoBusy--; }
});


// the tabs that went and the tabs that came between two looks
function undoDiff(a, b) {
  let gone = [...a.t.values()].filter((x) => !b.t.has(x.id));
  let came = [...b.t.values()].filter((x) => !a.t.has(x.id));
  // a tab put to sleep or woken comes back with a new id at the same address: not a close
  const left = new Map();
  for (const x of came) left.set(x.url, (left.get(x.url) || 0) + 1);
  const goneUrls = new Map();
  for (const x of gone) goneUrls.set(x.url, (goneUrls.get(x.url) || 0) + 1);
  gone = gone.filter((x) => { const n = left.get(x.url); if (n) { left.set(x.url, n - 1); return false; } return true; });
  came = came.filter((x) => { const n = goneUrls.get(x.url); if (n) { goneUrls.set(x.url, n - 1); return false; } return true; });
  return { gone, came };
}

// what one click or drop did, as a step that can be taken back
function undoStepOf(a, b) {
  const { gone, came } = undoDiff(a, b);

  if (came.length) return restoreStep(b, came);
  if (gone.length) return closeStep(a, b, gone);
  const moved = [...a.t.values()].filter((x) => {
    const y = b.t.get(x.id);
    return y && (y.windowId !== x.windowId || y.index !== x.index || y.groupId !== x.groupId);
  });
  if (moved.length) return moveStep(a, b, moved);
  return listStep(a, b);
}

// ---- tabs that moved: back where they were (and again) ----

function moveStep(a, b, moved) {
  // the tabs that were really moved, not the ones that only slid along because others moved past
  // them: those that changed window or group, and within a window the fewest whose order changed
  // (all but the longest run that kept its order)
  const own = moved.filter((x) => { const y = b.t.get(x.id); return y.windowId !== x.windowId || y.groupId !== x.groupId; });
  const stay = new Set(own.map((x) => x.id));
  for (const w of new Set([...b.t.values()].map((y) => y.windowId))) {
    const seq = [...b.t.values()].filter((y) => y.windowId === w && a.t.has(y.id) && !stay.has(y.id) &&
      a.t.get(y.id).windowId === w).sort((p, q) => p.index - q.index).map((y) => ({ id: y.id, i: a.t.get(y.id).index }));
    const keep = longestRun(seq);
    for (const e of seq) if (!keep.has(e.id) && moved.some((x) => x.id === e.id)) own.push(a.t.get(e.id));
  }
  const ids = moved.map((x) => x.id);
  const n = own.length || moved.length;
  const winGone = [...new Set(moved.map((x) => x.windowId))].some((w) => ![...b.t.values()].some((y) => y.windowId === w));
  const gids = new Set((own.length ? own : moved).map((x) => x.groupId));
  const wholeGroup = gids.size === 1 && !gids.has(-1) &&
    [...a.t.values()].filter((x) => x.groupId === [...gids][0]).length === n;
  const [undoLabel, redoLabel] = winGone ? [txp('undo_move_window_back', n), tx('undo_move_window_again')]
    : wholeGroup ? [tx('undo_move_group_back'), tx('undo_move_group_again')]
    : [txp('undo_move_tabs_back', n), txp('undo_move_tabs_again', n)];
  const before = placeOf(a, ids), after = placeOf(b, ids);
  const nestA = nestOf(a), nestB = nestOf(b);
  const ids2 = { win: new Map(), group: new Map() };
  return {
    undoLabel, redoLabel,
    undo: async () => { await placeTabs(before, ids2); await setNest(nestA); },
    redo: async () => { await placeTabs(after, ids2); await setNest(nestB); }
  };
}

// the ids in the longest run of entries whose old places still go up (they kept their order)
function longestRun(seq) {
  const tails = [], prev = new Array(seq.length);
  seq.forEach((e, k) => {
    let lo = 0, hi = tails.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (seq[tails[mid]].i < e.i) lo = mid + 1; else hi = mid; }
    prev[k] = lo ? tails[lo - 1] : -1;
    tails[lo] = k;
  });
  const keep = new Set();
  for (let k = tails.length ? tails[tails.length - 1] : -1; k >= 0; k = prev[k]) keep.add(seq[k].id);
  return keep;
}

// where these tabs are in one look, in order, with their groups' looks
function placeOf(look, ids) {
  const list = ids.map((id) => look.t.get(id)).filter(Boolean)
    .sort((x, y) => (x.windowId - y.windowId) || (x.index - y.index));
  return { list, groups: look.g };
}
const nestOf = (look) => ({ parents: look.st.parents || {}, nestAt: look.st.nestAt || {} });
const setNest = (n) => chrome.storage.local.set({ parents: n.parents, nestAt: n.nestAt });

// puts tabs where a look had them: their windows (a window gone is opened again around them), their
// places, their groups (a group gone is made again with its name and colour). Window and group ids
// made anew are remembered, so the next undo / redo of the same step finds them.
async function placeTabs(place, made) {
  const now = new Map((await chrome.tabs.query({})).map((x) => [x.id, x]));
  if (place.list.some((x) => !now.has(x.id))) throw new Error(tx('undo_cant_undo_the_tabs_have_changed'));
  const wins = new Set((await chrome.windows.getAll()).map((w) => w.id));
  const winOf = (id) => made.win.get(id) || id;
  for (const x of place.list) {
    let w = winOf(x.windowId);
    if (!wins.has(w)) {
      const nw = await chrome.windows.create({ tabId: x.id });
      made.win.set(x.windowId, nw.id);
      wins.add(nw.id);
      continue;
    }
    await tabOp(() => chrome.tabs.move(x.id, { windowId: w, index: x.index }));
    if (x.pinned !== now.get(x.id).pinned) await chrome.tabs.update(x.id, { pinned: x.pinned }).catch(() => {});
  }
  // the groups, as they were
  const live = new Map((await chrome.tabGroups.query({})).map((g) => [g.id, g]));
  const byGroup = new Map();
  for (const x of place.list) (byGroup.get(x.groupId) || byGroup.set(x.groupId, []).get(x.groupId)).push(x.id);
  for (const [gid, tabIds] of byGroup) {
    if (gid === -1) {
      const inGroups = tabIds.filter((id) => (now.get(id) || {}).groupId !== -1);
      if (inGroups.length) await tabOp(() => chrome.tabs.ungroup(inGroups)).catch(() => {});
      continue;
    }
    const want = made.group.get(gid) || gid;
    const g = live.get(want);
    const windowId = winOf(place.list.find((x) => x.groupId === gid).windowId);
    if (g && g.windowId === windowId) {
      await tabOp(() => chrome.tabs.group({ groupId: want, tabIds }));
    } else {
      const look = place.groups.get(gid) || {};
      const ng = await tabOp(() => chrome.tabs.group({ tabIds, createProperties: { windowId } }));
      await chrome.tabGroups.update(ng, { title: look.title || '', color: look.color || 'grey' }).catch(() => {});
      made.group.set(gid, ng);
    }
  }
}

// ---- tabs that closed: open again (and close again) ----

function closeStep(a, b, gone) {
  const n = gone.length;
  const wins = new Set(gone.map((x) => x.windowId));
  const wholeWin = wins.size === 1 && ![...b.t.values()].some((y) => y.windowId === [...wins][0]);
  const gids = new Set(gone.map((x) => x.groupId));
  const wholeGroup = !wholeWin && gids.size === 1 && !gids.has(-1) &&
    [...a.t.values()].filter((x) => x.groupId === [...gids][0]).length === n;
  const [undoLabel, redoLabel] = wholeWin ? [txp('undo_reopen_window', n), tx('undo_close_window_again')]
    : wholeGroup ? [txp('undo_restore_group', n), tx('undo_close_group_again')]
    : [txp('undo_reopen_tabs', n), txp('undo_close_tabs_again', n)];
  let memo = memoOf(a, gone);
  let ids = [];
  return {
    undoLabel, redoLabel,
    undo: async () => { ids = await reopen(memo); },
    redo: async () => { memo = await closeAgain(ids); }
  };
}

// tabs that opened (something restored from Recently closed): close again, and open again
function restoreStep(b, came) {
  const n = came.length;
  const wins = new Set(came.map((x) => x.windowId));
  const newWin = wins.size === 1 && [...b.t.values()].filter((y) => y.windowId === [...wins][0]).length === n;
  const [undoLabel, redoLabel] = newWin ? [txp('undo_close_window_again_n', n), tx('undo_restore_window')]
    : [txp('undo_close_tabs_again_n', n), txp('undo_restore_tabs', n)];
  let ids = came.map((x) => x.id);
  let memo = null;
  return {
    undoLabel, redoLabel,
    undo: async () => { memo = await closeAgain(ids); },
    redo: async () => { ids = await reopen(memo); }
  };
}

// what is needed to open these tabs again: where they were, and the records their window or group
// will be kept under in Recently closed
function memoOf(look, tabs) {
  const list = [...tabs].sort((x, y) => (x.windowId - y.windowId) || (x.index - y.index));
  const winLeft = (w) => [...look.t.values()].some((y) => y.windowId === w && !tabs.some((x) => x.id === y.id));
  const groupLeft = (g) => [...look.t.values()].some((y) => y.groupId === g && !tabs.some((x) => x.id === y.id));
  return {
    list,
    wins: Object.fromEntries([...new Set(list.map((x) => x.windowId))].map((w) => [w, !winLeft(w) ? look.wuid[w] : null])),
    groups: Object.fromEntries([...new Set(list.map((x) => x.groupId))].filter((g) => g !== -1)
      .map((g) => [g, groupLeft(g) ? null : look.uid[g]])),
    looks: look.g
  };
}

async function closeAgain(ids) {
  const look = await undoLook();
  const tabs = ids.map((id) => look.t.get(id)).filter(Boolean);
  if (!tabs.length) throw new Error(tx('undo_cant_undo_the_tabs_have_changed'));
  const memo = memoOf(look, tabs);
  await chrome.tabs.remove(tabs.map((x) => x.id));
  return memo;
}

// opens closed tabs again, from their records where Recently closed has them (a whole window, a
// whole group, one tab), else by address; returns the new tabs' ids
async function reopen(memo) {
  if (!memo) return [];
  const before = new Set((await chrome.tabs.query({})).map((x) => x.id));
  const wins = new Set((await chrome.windows.getAll()).map((w) => w.id));
  const st = await chrome.storage.local.get(['windows', 'groups', 'closedTabs']);
  const done = new Set();
  // whole windows: their record brings back the groups and their nesting too
  for (const [w, wuid] of Object.entries(memo.wins)) {
    if (wuid && st.windows && st.windows[wuid]) {
      await send({ type: 'restoreWindow', wuid, noSnap: true });
      for (const x of memo.list) if (String(x.windowId) === w) done.add(x.id);
    }
  }
  // whole groups, in a window that is still there
  for (const [g, uid] of Object.entries(memo.groups)) {
    const tabs = memo.list.filter((x) => String(x.groupId) === g && !done.has(x.id));
    if (!tabs.length || !uid || !st.groups || !st.groups[uid] || !wins.has(tabs[0].windowId)) continue;
    await send({ type: 'restore', uid, windowId: tabs[0].windowId, noSnap: true });
    for (const x of tabs) done.add(x.id);
  }
  // the rest one by one, at their places
  const taken = new Set();
  const newWin = new Map();
  for (const x of memo.list) {
    if (done.has(x.id)) continue;
    let w = wins.has(x.windowId) ? x.windowId : newWin.get(x.windowId);
    const rec = (st.closedTabs || []).find((r) => r.url === x.url && !taken.has(r.cid));
    let tab;
    if (!w) {
      const nw = await chrome.windows.create({ url: x.url });
      newWin.set(x.windowId, nw.id);
      tab = nw.tabs[0];
    } else {
      tab = await chrome.tabs.create({ windowId: w, url: x.url, index: x.index, active: false, pinned: x.pinned });
    }
    if (rec) { taken.add(rec.cid); await send({ type: 'deleteClosedTabs', cids: [rec.cid] }); }
    x.newId = tab.id;
  }
  // tabs that were in a group still open join it again
  const live = new Map((await chrome.tabGroups.query({})).map((g) => [g.id, g]));
  const regroup = new Map();
  for (const x of memo.list) if (x.newId && x.groupId !== -1) (regroup.get(x.groupId) || regroup.set(x.groupId, []).get(x.groupId)).push(x.newId);
  for (const [g, ids] of regroup) {
    if (live.has(g)) await tabOp(() => chrome.tabs.group({ groupId: g, tabIds: ids })).catch(() => {});
    else {
      const look = memo.looks.get(g) || {};
      const ng = await tabOp(() => chrome.tabs.group({ tabIds: ids })).catch(() => null);
      if (ng) await chrome.tabGroups.update(ng, { title: look.title || '', color: look.color || 'grey' }).catch(() => {});
    }
  }
  for (const x of memo.list) delete x.newId;
  return (await chrome.tabs.query({})).map((x) => x.id).filter((id) => !before.has(id));
}

// ---- records taken off the Recently closed lists: back on them (and off again) ----

function listStep(a, b) {
  const sa = a.st, sb = b.st;
  const tabsGone = (sa.closedTabs || []).filter((r) => !(sb.closedTabs || []).some((x) => x.cid === r.cid));
  const winsGone = Object.values(sa.windows || {}).filter((r) => !(sb.windows || {})[r.wuid] && !Object.values(a.wuid).includes(r.wuid));
  const groupsGone = Object.values(sa.groups || {}).filter((r) => !(sb.groups || {})[r.uid] && !Object.values(a.uid).includes(r.uid));
  const sessGone = (sa.sessions || []).filter((s) => !(sb.sessions || []).some((x) => x.sid === s.sid));
  const sessCut = (sa.sessions || []).filter((s) => {
    const now = (sb.sessions || []).find((x) => x.sid === s.sid);
    return now && now.windows.length < s.windows.length;
  });
  const n = tabsGone.length + winsGone.length + groupsGone.length + sessGone.length + sessCut.length;
  if (!n) return null;
  const nestA = nestOf(a), nestB = nestOf(b);
  const put = async () => {
    if (tabsGone.length) await send({ type: 'importClosedTabs', tabs: tabsGone });
    if (winsGone.length) await send({ type: 'importWindows', windows: winsGone });
    if (groupsGone.length) await send({ type: 'importGroups', groups: Object.fromEntries(groupsGone.map((r) => [r.uid, r])) });
    // a session that lost windows: the whole session as it was
    const back = [...sessGone, ...sessCut];
    if (sessCut.length) await send({ type: 'deleteSessions', sids: sessCut.map((s) => s.sid) });
    if (back.length) await send({ type: 'importSessions', sessions: back });
    await setNest(nestA);
  };
  const take = async () => {
    if (tabsGone.length) await send({ type: 'deleteClosedTabs', cids: tabsGone.map((r) => r.cid) });
    for (const r of winsGone) await send({ type: 'deleteWindowRec', wuid: r.wuid });
    if (groupsGone.length) await send({ type: 'deleteGroups', uids: groupsGone.map((r) => r.uid) });
    if (sessGone.length) await send({ type: 'deleteSessions', sids: sessGone.map((s) => s.sid) });
    if (sessCut.length) {
      await send({ type: 'deleteSessions', sids: sessCut.map((s) => s.sid) });
      const now = (sb.sessions || []).filter((s) => sessCut.some((c) => c.sid === s.sid));
      if (now.length) await send({ type: 'importSessions', sessions: now });
    }
    await setNest(nestB);
  };
  return { undoLabel: tx('undo_restore_to_recently_closed', n), redoLabel: tx('undo_remove_again', n), undo: put, redo: take };
}

// ---- the arrows and the note beside them ----

async function undoGo(from, to, which) {
  const step = from.pop();
  if (!step) return;
  undoShow();
  const label = which === 'undo' ? step.undoLabel : step.redoLabel;
  try {
    await undoQuiet(() => step[which]());
    to.push(step);
    undoFlash(which, label);
  } catch (e) {
    // the tabs changed since: this step cannot be taken back any more, the next one may
    undoFlash(which, e.message || String(e));
  }
  undoShow();
}

function undoShow() {
  const u = $('undoBtn'), r = $('redoBtn');
  if (!u || !r) return;
  const h = undoStacks[undoView()];
  const last = h.undo[h.undo.length - 1], next = h.redo[h.redo.length - 1];
  u.disabled = !last;
  r.disabled = !next;
  u.title = last ? tx('undo_undo_label', last.undoLabel) : tx('undo_nothing_to_undo');
  r.title = next ? tx('undo_redo_label', next.redoLabel) : tx('undo_nothing_to_redo');
}

let undoFlashTimer = null;
function undoFlash(which, text) {
  const pair = $('undoPair');
  const bar = pair && pair.parentElement;
  if (!bar) return;
  let f = $('undoFlash');
  if (!f) {
    f = el('div', 'undoflash');
    f.id = 'undoFlash';
    f.setAttribute('role', 'status');
    bar.append(f);
  }
  f.innerHTML = UNDO_ICONS[which];
  f.append(el('span', null, text));
  f.style.left = (pair.offsetLeft + pair.offsetWidth + 6) + 'px';
  f.style.top = pair.offsetTop + 'px';
  f.style.height = pair.offsetHeight + 'px';
  f.classList.remove('show');
  void f.offsetWidth;
  f.classList.add('show');
  clearTimeout(undoFlashTimer);
  undoFlashTimer = setTimeout(() => f.classList.remove('show'), 1800);
}

$('undoBtn').onclick = () => { const h = undoStacks[undoView()]; run(() => undoGo(h.undo, h.redo, 'undo')); };
$('redoBtn').onclick = () => { const h = undoStacks[undoView()]; run(() => undoGo(h.redo, h.undo, 'redo')); };
// another view opened: its own arrows
hook('rendered', undoShow);
undoShow();
