// Recently closed: several closed things picked at once, the way open tabs are — tabs, windows,
// groups or sessions, one kind at a time. Cmd / Ctrl + click picks one (or lets it go), Shift +
// click picks the run from the last one picked; a plain click still opens a tab, or folds a
// window, group or session. The bar at the bottom then opens or restores them together, or takes
// them off the list (red, with Undo). Picking open tabs, another kind, or opening another view
// lets the picked ones go, so only one kind is ever picked.

const closedPick = { kind: null, keys: new Set(), last: null };

// what each kind is, in the list: its records, their keys, and what the bar does with them
const PICK_KINDS = {
  tabs: {
    picked: (n) => txp('closedselect_picked_tabs', n), removed: (n) => txp('closedselect_removed_from_list_tabs', n), openLabel: tx('closedselect_open_in_new_group'),
    recs: () => data.closedTabs, key: (r) => r.cid, held: (r) => ['t', r.url],
    open: openPickedClosed,
    del: async (recs) => {
      await send({ type: 'deleteClosedTabs', cids: recs.map((r) => r.cid) });
      return () => send({ type: 'importClosedTabs', tabs: recs });
    }
  },
  windows: {
    picked: (n) => txp('closedselect_picked_windows', n), removed: (n) => txp('closedselect_removed_from_list_windows', n), openLabel: tx('closedselect_restore'),
    recs: () => data.closedWindows, key: (r) => r.wuid, held: (r) => ['w', r.wuid],
    open: async (recs) => { for (const r of recs) await send({ type: 'restoreWindow', wuid: r.wuid }); },
    del: async (recs) => {
      for (const r of recs) await send({ type: 'deleteWindowRec', wuid: r.wuid });
      return () => send({ type: 'importWindows', windows: recs });
    }
  },
  groups: {
    picked: (n) => txp('closedselect_picked_groups', n), removed: (n) => txp('closedselect_removed_from_list_groups', n), openLabel: tx('closedselect_open_in_this_window'),
    recs: () => data.closed, key: (it) => it.uid, held: (it) => ['g', it.uid],
    open: async (recs) => {
      for (const it of recs) await send({ type: 'restore', uid: it.uid, windowId: data.currentWindowId });
    },
    // the nesting they had goes with them, and comes back with Undo
    del: async (recs) => {
      const uids = new Set(recs.map((it) => it.uid));
      const parents = {}, nestAt = {};
      for (const [c, p] of Object.entries(data.parents)) {
        if (uids.has(c) || uids.has(p)) { parents[c] = p; if (data.nestAt[c]) nestAt[c] = data.nestAt[c]; }
      }
      for (const it of recs) unlinkGroup(it.uid);
      await saveParents();
      await send({ type: 'deleteGroups', uids: [...uids] });
      return async () => {
        await send({ type: 'importGroups', groups: Object.fromEntries(recs.map((it) => [it.uid, it])) });
        const local = await chrome.storage.local.get(['parents', 'nestAt']);
        await chrome.storage.local.set({ parents: { ...(local.parents || {}), ...parents }, nestAt: { ...(local.nestAt || {}), ...nestAt } });
      };
    }
  },
  sessions: {
    picked: (n) => txp('closedselect_picked_sessions', n), removed: (n) => txp('closedselect_removed_from_list_sessions', n), openLabel: tx('closedselect_restore'),
    recs: () => data.sessions, key: (s) => s.sid,
    open: async (recs) => { for (const s of recs) await send({ type: 'restoreSession', sid: s.sid }); },
    del: async (recs) => {
      await send({ type: 'deleteSessions', sids: recs.map((s) => s.sid) });
      return () => send({ type: 'importSessions', sessions: recs });
    }
  }
};

function closedPickClear() {
  closedPick.kind = null;
  closedPick.keys.clear();
  closedPick.last = null;
}

// Cmd / Ctrl + click: one more (or one less); Shift + click: the run from the last one picked, in
// the order the list shows them
function closedPickClick(e, kind, key) {
  sel.clear();
  if (closedPick.kind !== kind) { closedPickClear(); closedPick.kind = kind; }
  const order = [...document.querySelectorAll('[data-pick-kind="' + kind + '"]')].map((n) => n.dataset.pick);
  if (e.shiftKey && closedPick.last && order.includes(closedPick.last) && order.includes(key)) {
    const a = order.indexOf(closedPick.last), b = order.indexOf(key);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) closedPick.keys.add(order[i]);
  } else if (closedPick.keys.has(key)) closedPick.keys.delete(key);
  else closedPick.keys.add(key);
  closedPick.last = key;
  if (!closedPick.keys.size) closedPickClear();
  render();
}

// a row or header that can be picked: it says what it is, and shows when it is picked
function closedPickable(node, kind, key) {
  node.dataset.pickKind = kind;
  node.dataset.pick = key;
  if (closedPick.kind === kind && closedPick.keys.has(key)) node.classList.add('selected', 'picked');
}

// the picked ones still in the list, in the list's order
function pickedClosed() {
  const k = PICK_KINDS[closedPick.kind];
  return k ? k.recs().filter((r) => closedPick.keys.has(k.key(r))) : [];
}

// closed tabs: all in the current window, side by side, as one new group
async function openPickedClosed(recs) {
  const windowId = data.currentWindowId;
  const ids = [];
  for (const r of recs) {
    const t = await chrome.tabs.create({ url: r.url, windowId, active: ids.length === 0 });
    ids.push(t.id);
  }
  await send({ type: 'deleteClosedTabs', cids: recs.map((r) => r.cid) });
  await groupTabs(ids);
}

async function openPicked() {
  const k = PICK_KINDS[closedPick.kind];
  const recs = pickedClosed();
  if (!k || !recs.length) { note(tx('closedselect_nothing_picked')); return; }
  closedPickClear();
  await k.open(recs);
}

// off the list (nothing in Chrome changes); Undo puts them back. What a feature holds there (its
// star is on: favourites) stays; with nothing else picked, the feature says why
async function dropPickedClosed() {
  const k = PICK_KINDS[closedPick.kind];
  const picked = pickedClosed();
  if (!k || !picked.length) { note(tx('closedselect_nothing_picked')); return; }
  const recs = k.held ? picked.filter((r) => !favHeld(...k.held(r), true)) : picked;
  if (!recs.length) { favHeld(...k.held(picked[0])); return; }
  closedPickClear();
  const undo = await k.del(recs);
  noteUndo(k.removed(recs.length), undo);
}

hook('closedTabClick', (e, rec) => {
  if (!(e.ctrlKey || e.metaKey || e.shiftKey)) {
    // a plain click opens the tab, as before, and the picked ones are let go
    closedPickClear();
    return false;
  }
  closedPickClick(e, 'tabs', rec.cid);
  return true;
});
hook('closedTabRow', (row, rec) => closedPickable(row, 'tabs', rec.cid));
// a window's, group's or session's header: Cmd / Ctrl / Shift + click picks it (a plain click
// still folds it, and its buttons still do what they do)
hook('closedHead', (head, kind, key) => {
  closedPickable(head, kind, key);
  head.addEventListener('click', (e) => {
    if (!(e.ctrlKey || e.metaKey || e.shiftKey) || e.target.closest('button')) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    closedPickClick(e, kind, key);
  }, true);
});
// picking open tabs, or another view opening, lets the closed ones go
hook('tabsPicked', closedPickClear);
hook('viewOpening', closedPickClear);
hook('selection', () => {
  // the list moved on (one restored elsewhere, the list cleared): only what is still there counts
  if (closedPick.keys.size && data) {
    const k = PICK_KINDS[closedPick.kind];
    const there = new Set(k ? k.recs().map(k.key) : []);
    for (const c of [...closedPick.keys]) if (!there.has(c)) closedPick.keys.delete(c);
    if (!closedPick.keys.size) closedPickClear();
  }
  const k = PICK_KINDS[closedPick.kind];
  return k && closedPick.keys.size ? {
    size: closedPick.keys.size, label: k.picked(closedPick.keys.size),
    openLabel: k.openLabel, delLabel: tx('closedselect_delete_from_list'), danger: true,
    open: openPicked, del: dropPickedClosed, clear: closedPickClear
  } : null;
});
