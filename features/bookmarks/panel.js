// The bookmarks view (B): Chrome's own bookmarks, nothing kept here. Its top folders (Bookmarks
// bar, Other bookmarks…) look like windows, folders inside fold like groups, and bookmarks sit
// on their own faint warm background (Settings › Bookmarks) so they never pass for open tabs.
// A click opens one; search looks through titles and addresses. Bookmarks and folders can be
// dragged to another place or into a folder, a bookmark or a folder under the pointer shows a
// trash can, and Cmd or Ctrl and click (Shift for a range) picks several to move, open or delete.
// Moving, deleting and a new folder are steps ↶ ↷ can take back and do again (the view's own history).

const bm = { tree: null, open: new Set(), loaded: false, timer: 0, sel: new Set(), last: null, order: [], mode: 'bookmarks' };

const ICON_FOLDER = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.8 4.2c0-.7.5-1.2 1.2-1.2h3l1.4 1.5h5.6c.7 0 1.2.5 1.2 1.2v6.1c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z" ' +
  'fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';

async function loadBookmarks() {
  try {
    const [root] = await chrome.bookmarks.getTree();
    bm.tree = root;
    if (!bm.loaded) for (const top of root.children || []) bm.open.add(top.id);
    bm.loaded = true;
    // picked bookmarks that are gone (deleted here or anywhere) are no longer picked
    const alive = new Set();
    const walk = (n) => { for (const c of n.children || []) { if (c.url) alive.add(c.id); else walk(c); } };
    walk(root);
    for (const id of [...bm.sel]) if (!alive.has(id)) bm.sel.delete(id);
  } catch (e) { bm.tree = null; }
}

function setBookmarksView(on) {
  // one feature view at a time: the others close
  if (on) callHooks('viewOpening', 'bookmarks');
  ui.bookmarks = on;
  noteView(on ? 'bookmarks' : 'tabs');
  document.body.classList.toggle('bmview', on);
  $('bmBtn').setAttribute('aria-pressed', String(on));
  $('bmBtn').title = on ? tx('bookmarks_back_to_all_tabs') : tx('bookmarks_bookmarks_chromes_own_to_open_from');
  $('bmBtn').setAttribute('aria-label', on ? tx('bookmarks_back_to_all_tabs') : tx('bookmarks_bookmarks'));
  syncSearchRow();
  if (on) loadBookmarks().then(render); else render();
}

const bmCount = (n) => (n.children || []).reduce((sum, c) => sum + (c.url ? 1 : bmCount(c)), 0);
// Chrome's own top folders, and bookmarks an administrator put there, stay where they are
const bmFixed = (n) => !n || !n.parentId || n.parentId === '0' || !!n.unmodifiable;

function renderBookmarksView() {
  bm.order = [];
  if (!bm.tree) return [el('div', 'empty', bm.loaded ? tx('bookmarks_no_bookmarks') : tx('bookmarks_reading_your_bookmarks'))];
  if (ui.query) return renderBookmarkHits();
  // an empty Bookmarks bar or Other bookmarks still shows, to drop into; an empty Mobile one does not
  const keep = (t) => (t.children || []).length || (t.folderType ? ['bookmarks-bar', 'other'].includes(t.folderType) : ['1', '2'].includes(t.id));
  const tops = (bm.tree.children || []).filter(keep);
  if (!tops.length) return [el('div', 'empty', tx('bookmarks_no_bookmarks'))];
  return tops.map((top) => {
    const open = bm.open.has(top.id);
    const box = el('div', 'wbox bmbox' + (open ? ' open' : ''));
    box.dataset.fold = 'bm:' + top.id;
    box.dataset.bfid = top.id;
    const head = el('div', 'row whead');
    head.tabIndex = 0;
    head.setAttribute('aria-expanded', String(open));
    headLayout(head, open, el('span', 'name', top.title || tx('bookmarks_bookmarks')), [el('span', 'rowcount', String(bmCount(top)))]);
    const toggle = () => { open ? bm.open.delete(top.id) : bm.open.add(top.id); render(); };
    head.onclick = toggle;
    head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
    head.oncontextmenu = (e) => openMenu(e, [
      [tx('bookmarks_new_folder_here'), () => newBookmarkFolder(top)],
      [tx('bookmarks_open_all_here', bmCount(top)), () => openBookmarks(bmLinks(top), false)]
    ]);
    // a top folder takes what is dropped on it at its end; folded, it opens after a moment
    bmDropTarget(head, {
      zones: () => (top.unmodifiable ? null : 'into'),
      folder: top,
      onDrop: (ids) => moveBookmarks(ids, top.id),
      unfold: () => !bm.open.has(top.id),
      unfoldNow: () => { bm.open.add(top.id); render(); }
    });
    box.append(head);
    if (open) {
      const inner = el('div', 'inner');
      inner.append(...(top.children || []).map(bmNode));
      if (!(top.children || []).length) inner.append(el('div', 'empty small', tx('bookmarks_empty')));
      box.append(inner);
    }
    return box;
  });
}

function bmNode(n) {
  return n.url ? bmRow(n) : bmFolder(n);
}

function bmFolder(n) {
  const open = bm.open.has(n.id);
  const box = el('div', 'bmfolder' + (open ? ' open' : ''));
  box.dataset.fold = 'bm:' + n.id;
  box.dataset.bfid = n.id;
  const row = el('div', 'row bmfrow');
  row.tabIndex = 0;
  row.setAttribute('aria-expanded', String(open));
  const icon = el('span', 'bmficon');
  icon.innerHTML = ICON_FOLDER;
  row.append(chevron(open), icon, highlighted('name', n.title || tx('bookmarks_no_name_paren')), el('span', 'rowcount', String(bmCount(n))));
  if (!bmFixed(n)) row.append(bmActs(tx('bookmarks_delete_folder'), () => deleteBookmarks([n.id])));
  const toggle = () => { open ? bm.open.delete(n.id) : bm.open.add(n.id); render(); };
  row.onclick = toggle;
  row.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  row.oncontextmenu = (e) => openMenu(e, [
    [tx('bookmarks_open_all_here', bmCount(n)), () => openBookmarks(bmLinks(n), false)],
    [tx('bookmarks_open_all_in_a_new_window'), () => openBookmarks(bmLinks(n), true)],
    null,
    [tx('bookmarks_new_folder_inside'), () => newBookmarkFolder(n)],
    ...(bmFixed(n) ? [] : [[tx('bookmarks_delete_folder'), () => deleteBookmarks([n.id]), null, 'trash']])
  ]);
  if (!bmFixed(n)) bmDrag(row, n, true);
  // on its top edge: in front of it; in the middle: inside it, at the end; on the bottom edge of a
  // folded folder: after it (an open one shows its first bookmark there, so it means inside)
  bmDropTarget(row, {
    zones: () => (n.unmodifiable ? null : open ? 'top-into' : 'edges'),
    folder: n,
    parent: n.parentId,
    block: box,
    onDrop: (ids, zone) => (zone === 'into' ? moveBookmarks(ids, n.id)
      : moveBookmarks(ids, n.parentId, zone === 'before' ? n.index : n.index + 1)),
    unfold: () => !bm.open.has(n.id),
    unfoldNow: () => { bm.open.add(n.id); render(); }
  });
  box.append(row);
  if (open) {
    const inner = el('div', 'inner');
    inner.append(...(n.children || []).map(bmNode));
    if (!(n.children || []).length) inner.append(el('div', 'empty small', tx('bookmarks_empty_folder')));
    box.append(inner);
  }
  return box;
}

const bmLinks = (n) => (n.children || []).flatMap((c) => (c.url ? [c.url] : bmLinks(c)));

// path: the folder it is in, given only in search results (where rows are not moved about)
function bmRow(n, path) {
  const row = el('div', 'tab bmrow' + (bm.sel.has(n.id) ? ' selected' : ''));
  row.dataset.bid = n.id;
  row.title = (n.title || '') + '\n' + n.url;
  bm.order.push(n.id);
  const img = el('img');
  img.src = favicon(n.url);
  img.alt = '';
  img.loading = 'lazy';
  row.append(img, highlighted('tname', n.title || n.url));
  if (path) row.append(el('span', 'bmpath', path));
  const found = path !== undefined;
  if (!n.unmodifiable) row.append(bmActs(tx('bookmarks_delete_bookmark'), () => deleteBookmarks([n.id])));
  row.onclick = (e) => bmClick(e, n);
  row.onauxclick = (e) => { if (e.button === 1) run(() => openBookmark(n.url, true)); };
  row.oncontextmenu = (e) => openMenu(e, bmMenu(n));
  if (!found && !n.unmodifiable) {
    bmDrag(row, n, false);
    bmDropTarget(row, {
      zones: () => 'split',
      parent: n.parentId,
      onDrop: (ids, zone) => moveBookmarks(ids, n.parentId, zone === 'before' ? n.index : n.index + 1)
    });
  }
  return row;
}

// the trash can that shows on a row under the pointer (in the place of the count on a folder)
function bmActs(title, fn) {
  const acts = el('span', 'tabacts');
  acts.append(iconBtn('trash', title, fn));
  return acts;
}

// a click opens the bookmark; Cmd or Ctrl picks it, Shift picks a range, as with tabs
function bmClick(e, n) {
  if (e.ctrlKey || e.metaKey) {
    bm.sel.has(n.id) ? bm.sel.delete(n.id) : bm.sel.add(n.id);
    bm.last = n.id;
    render();
    return;
  }
  if (e.shiftKey) {
    const a = bm.order.indexOf(bm.last);
    const b = bm.order.indexOf(n.id);
    if (a >= 0 && b >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) bm.sel.add(bm.order[i]);
    else bm.sel.add(n.id);
    bm.last = n.id;
    render();
    return;
  }
  if (bm.sel.size) { bm.sel.clear(); render(); }
  run(() => openBookmark(n.url, false));
}

// the picked bookmarks, in the order they are shown
const bmPicked = () => bm.order.filter((id) => bm.sel.has(id));

function bmMenu(n) {
  const many = bm.sel.has(n.id) && bm.sel.size > 1;
  if (many) {
    const ids = bmPicked();
    const urls = ids.map((id) => bmFind(id)).filter(Boolean).map((b) => b.url);
    return [
      [tx('bookmarks_open_here', ids.length), () => openBookmarks(urls, false)],
      [tx('bookmarks_open_in_a_new_window', ids.length), () => openBookmarks(urls, true)],
      null,
      [txp('bookmarks_delete_bookmarks', ids.length), () => deleteBookmarks(ids), null, 'trash']
    ];
  }
  return [
    [tx('bookmarks_open'), () => openBookmark(n.url, false)],
    [tx('bookmarks_open_in_the_background'), () => openBookmark(n.url, true)],
    [tx('bookmarks_open_in_a_new_window_2'), () => chrome.windows.create({ url: n.url })],
    null,
    [tx('bookmarks_copy_link'), () => navigator.clipboard.writeText(n.url)],
    ...(n.unmodifiable ? [] : [[tx('bookmarks_delete_bookmark'), () => deleteBookmarks([n.id]), null, 'trash']])
  ];
}

function bmFind(id, node = bm.tree) {
  if (!node) return null;
  if (node.id === id) return node;
  for (const c of node.children || []) { const f = bmFind(id, c); if (f) return f; }
  return null;
}
// is `id` the folder `anc` itself, or somewhere inside it?
function bmInside(id, anc) {
  for (let n = bmFind(id); n; n = n.parentId ? bmFind(n.parentId) : null) if (n.id === anc) return true;
  return false;
}

// ---- moving: a bookmark (or the picked ones) or a folder, dragged like a tab or a group ----

function bmDrag(row, n, isFolder) {
  row.draggable = true;
  row.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    const ids = !isFolder && bm.sel.has(n.id) && bm.sel.size > 1 ? bmPicked() : [n.id];
    e.dataTransfer.setData('text/bm-ids', JSON.stringify(ids));
    // dropped outside the panel (the tab strip, the address bar) they open there, as from Chrome's bar
    if (!isFolder) {
      const urls = ids.map((id) => bmFind(id)).filter(Boolean).map((b) => b.url);
      e.dataTransfer.setData('text/uri-list', urls.join('\r\n'));
      e.dataTransfer.setData('text/plain', urls.join('\n'));
    }
    startDrag(e, { bm: ids });
    // a folder travels with the soft green hint, like a group; bookmarks with the blue one, like tabs
    document.body.classList.toggle('dragsoft', isFolder);
  });
}

// where a bookmark drag can land: a line before or after a row, or a frame around a folder that
// takes it in; held over a folded folder, it opens after a moment, as windows and groups do
function bmDropTarget(node, cfg) {
  let zone = null;
  let framed = null;
  const clear = () => { if (framed) clearZone(framed); framed = null; hideLine(); };
  const accepts = () => {
    if (!drag || !drag.bm) return false;
    // a folder never goes into itself or into a folder inside it, nor next to something inside it
    if (cfg.folder && drag.bm.some((id) => bmInside(cfg.folder.id, id))) return false;
    if (cfg.parent && drag.bm.some((id) => bmInside(cfg.parent, id))) return false;
    // a row does not take itself
    if (node.dataset.bid && drag.bm.includes(node.dataset.bid)) return false;
    if (cfg.block && drag.bm.includes(cfg.block.dataset.bfid)) return false;
    return true;
  };
  node.addEventListener('dragover', (e) => {
    if (!e.dataTransfer.types.includes('text/bm-ids')) return;
    zone = null;
    const mode = accepts() ? cfg.zones() : null;
    if (mode) {
      const r = node.getBoundingClientRect();
      const y = (e.clientY - r.top) / r.height;
      if (mode === 'into') zone = 'into';
      else if (mode === 'split') zone = y < 0.5 ? 'before' : 'after';
      else if (mode === 'edges') zone = y < 0.3 ? 'before' : y > 0.7 ? 'after' : 'into';
      else if (mode === 'top-into') zone = y < 0.3 ? 'before' : 'into';
    }
    clear();
    if (accepts() && cfg.unfold && cfg.unfold()) startSpring(node, cfg.unfoldNow);
    if (!zone) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (zone === 'into') { framed = node; node.classList.add('z-into'); }
    else showLine(cfg.block || node, zone);
  });
  node.addEventListener('dragleave', (e) => {
    if (node.contains(e.relatedTarget)) return;
    clear();
    if (spring.node === node && !(e.relatedTarget && e.relatedTarget.closest && springKey(e.relatedTarget) === spring.key)) stopSpring();
  });
  node.addEventListener('drop', (e) => {
    clear();
    stopSpring();
    if (!zone) return;
    e.preventDefault();
    e.stopPropagation();
    const z = zone;
    let ids = [];
    try { ids = JSON.parse(e.dataTransfer.getData('text/bm-ids') || '[]'); } catch (err) { return; }
    if (ids.length) setTimeout(() => run(() => cfg.onDrop(ids, z)), 30);
  });
}

// a change here that ↶ can take back (with Undo / Redo in the build): the bookmarks' own history
const bmUndo = (undoLabel, redoLabel, undo, redo) => undoStep('bookmarks', { undoLabel, redoLabel, undo, redo });
// a bookmark changed elsewhere since: that step cannot be taken back any more
const bmCant = () => new Error(tx('bookmarks_cant_undo_the_bookmarks_have_changed'));

// where these bookmarks are now: their folders and places
async function bmPlaces(ids) {
  const out = [];
  for (const id of ids) { try { const [n] = await chrome.bookmarks.get(id); out.push({ id, parentId: n.parentId, index: n.index }); } catch (e) { /* gone */ } }
  return out;
}
// puts bookmarks back at places read before: the lowest places first, so each lands where it was
async function bmPut(places) {
  for (const p of [...places].sort((a, b) => a.index - b.index)) {
    try {
      const [cur] = await chrome.bookmarks.get(p.id);
      // further down in the same folder, Chrome counts the place as if the bookmark were still there
      const index = cur.parentId === p.parentId && p.index > cur.index ? p.index + 1 : p.index;
      await chrome.bookmarks.move(p.id, { parentId: p.parentId, index });
    } catch (e) { throw bmCant(); }
  }
  await loadBookmarks();
  render();
}

// moves bookmarks or folders to a folder, at a place in it (Chrome's own count, before the move)
// or at its end; several keep their order, each right after the one before it. A move by hand is
// one step back (undo: false when the step itself moves them)
async function moveBookmarks(ids, parentId, index, undo = true) {
  const before = undo ? await bmPlaces(ids) : null;
  let prev = null;
  for (const id of ids) {
    if (bmInside(parentId, id)) continue;
    if (prev) {
      const [p] = await chrome.bookmarks.get(prev);
      await chrome.bookmarks.move(id, { parentId: p.parentId, index: p.index + 1 });
    } else {
      await chrome.bookmarks.move(id, index == null ? { parentId } : { parentId, index });
    }
    prev = id;
  }
  if (!bm.open.has(parentId)) bm.open.add(parentId);
  await loadBookmarks();
  if (before && before.length) {
    const after = await bmPlaces(ids);
    const n = before.length;
    bmUndo(txp('bookmarks_undo_move_back', n), txp('bookmarks_undo_move_again', n), () => bmPut(before), () => bmPut(after));
  }
}

// ---- deleting, with a way back for a few seconds ----

async function deleteBookmarks(ids) {
  const trees = [];
  for (const id of ids) {
    try { const [n] = await chrome.bookmarks.getSubTree(id); if (n) trees.push(n); } catch (e) { /* gone already */ }
  }
  if (!trees.length) return;
  // a folder with bookmarks in it asks first
  const inFolders = trees.filter((n) => !n.url).reduce((s, n) => s + bmCount(n), 0);
  if (inFolders) {
    const f = trees.find((n) => !n.url);
    const what = trees.length === 1 ? txp('bookmarks_what_folder', inFolders, f.title || tx('bookmarks_no_name'))
      : txp('bookmarks_what_items', inFolders, trees.length);
    if (!(await ask(tx('bookmarks_delete_they_are_removed_from_chromes', what), { ok: tx('bookmarks_delete'), danger: true }))) return;
  }
  await removeBookmarkTrees(trees);
  const one = trees.length === 1 ? trees[0] : null;
  const text = one ? (one.url ? tx('bookmarks_bookmark_deleted') : tx('bookmarks_folder_deleted')) : txp('bookmarks_n_deleted', trees.length);
  // one step, taken back by the Undo next to the message or by ↶ (whichever comes first)
  let gone = trees, back = null;
  const step = {
    undo: async () => { if (back) return; back = await restoreBookmarks(gone); },
    redo: async () => {
      if (!back) return;
      const now = [];
      for (const id of back) { try { const [n] = await chrome.bookmarks.getSubTree(id); if (n) now.push(n); } catch (e) { /* gone */ } }
      if (!now.length) throw bmCant();
      gone = now;
      back = null;
      await removeBookmarkTrees(now);
    }
  };
  const n = trees.length;
  bmUndo(txp('bookmarks_undo_bring_back', n), txp('bookmarks_undo_delete_again', n), step.undo, step.redo);
  noteUndo(text, step.undo);
}

async function removeBookmarkTrees(trees) {
  for (const n of trees) {
    if (n.url) await chrome.bookmarks.remove(n.id); else await chrome.bookmarks.removeTree(n.id);
    bm.sel.delete(n.id);
  }
  await loadBookmarks();
  render();
}

// puts deleted bookmarks and folders back where they were, folders with all they held; gives back
// the new ids of the ones put back (Chrome gives them new ones)
async function restoreBookmarks(trees) {
  const made = [];
  const put = async (n, parentId, index, top) => {
    let one;
    try { one = await chrome.bookmarks.create({ parentId, index, title: n.title, url: n.url }); }
    catch (e) { one = await chrome.bookmarks.create({ parentId, title: n.title, url: n.url }); }
    if (top) made.push(one.id);
    for (const c of n.children || []) await put(c, one.id);
  };
  const sorted = [...trees].sort((a, b) => (a.parentId === b.parentId ? a.index - b.index : 0));
  for (const n of sorted) await put(n, n.parentId, n.index, true);
  await loadBookmarks();
  render();
  return made;
}

async function newBookmarkFolder(parent) {
  const name = await askText(tx('bookmarks_name_of_the_new_folder'), tx('bookmarks_new_folder'), { ok: tx('bookmarks_create') });
  if (name == null) return;
  const title = name.trim() || tx('bookmarks_new_folder');
  let made = await chrome.bookmarks.create({ parentId: parent.id, title });
  bm.open.add(parent.id);
  await loadBookmarks();
  // back: the folder goes while it is still empty; again: it is made once more
  bmUndo(tx('bookmarks_undo_remove_new_folder'), tx('bookmarks_undo_make_folder_again'), async () => {
    try { await chrome.bookmarks.remove(made.id); } catch (e) { throw bmCant(); }
    await loadBookmarks();
    render();
  }, async () => {
    made = await chrome.bookmarks.create({ parentId: parent.id, title });
    await loadBookmarks();
    render();
  });
}

// a bookmark opens in a new tab of the window this panel belongs to
async function openBookmark(url, background) {
  const win = await chrome.windows.getCurrent();
  await chrome.tabs.create({ url, windowId: win.id, active: !background });
}
async function openBookmarks(urls, newWindow) {
  if (!urls.length) return;
  if (urls.length > 15 && !(await ask(txp('bookmarks_open_bookmarks', urls.length), { ok: tx('bookmarks_open') }))) return;
  if (newWindow) {
    const w = await chrome.windows.create({ url: urls[0] });
    for (const u of urls.slice(1)) await chrome.tabs.create({ windowId: w.id, url: u, active: false });
    return;
  }
  const win = await chrome.windows.getCurrent();
  for (const u of urls) await chrome.tabs.create({ windowId: win.id, url: u, active: false });
}

// searching, two ways (the tag under the search): Search bookmarks — every bookmark whose title or
// address matches, with the folder it is in; Bookmarks and tabs — titles only, of the bookmarks,
// the open tabs and the closed ones (no page text)
function renderBookmarkHits() {
  const q = ui.query.toLowerCase();
  const all = bm.mode === 'all';
  const has = (s) => (s || '').toLowerCase().includes(q);
  const hits = [];
  const walk = (n, path) => {
    for (const c of n.children || []) {
      if (c.url) {
        if (has(c.title) || (!all && has(c.url))) hits.push([c, path.join(' › ')]);
      } else walk(c, [...path, c.title || '']);
    }
  };
  walk(bm.tree, []);
  if (!all) {
    if (!hits.length) return [el('div', 'empty', tx('bookmarks_no_bookmarks_match_the_search'))];
    return [bmHitSection(tx('bookmarks_found', hits.length), hits.slice(0, 300).map(([n, p]) => bmRow(n, p)))];
  }
  const open = Object.values(data.tabById).filter((t) => has(tabTitle(t)));
  const winName = (id) => { const w = data.windows.find((x) => x.id === id); return w ? windowName(w) : ''; };
  const closed = [
    ...data.closedTabs.filter((r) => has(r.title)).map((r) => ({ title: r.title, url: r.url, open: () => reopenClosedTab(r) })),
    ...data.closedWindows.flatMap((w) => w.tabs.filter((t) => has(t.title)).map((t) => ({ title: t.title, url: t.url, path: w.name || '' }))),
    ...data.closed.flatMap((g) => (g.tabs || []).filter((t) => has(t.title)).map((t) => ({ title: t.title, url: t.url, path: g.title || '' })))
  ];
  if (!hits.length && !open.length && !closed.length) return [el('div', 'empty', tx('bookmarks_nothing_matches_bookmarks_or_tabs'))];
  const out = [];
  if (hits.length) out.push(bmHitSection(tx('bookmarks_found', hits.length), hits.slice(0, 300).map(([n, p]) => bmRow(n, p))));
  if (open.length) out.push(bmHitSection(tx('bookmarks_open_tabs_found', open.length), open.slice(0, 300).map((t) =>
    bmTabHit(t.url, tabTitle(t), winName(t.windowId), async () => {
      await chrome.tabs.update(t.id, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
    }))));
  if (closed.length) out.push(bmHitSection(tx('bookmarks_closed_tabs_found', closed.length), closed.slice(0, 300).map((c) =>
    bmTabHit(c.url, c.title || c.url, c.path || '', c.open || (() => chrome.tabs.create({ url: c.url }))))));
  return out;
}

function bmHitSection(title, rows) {
  const box = el('div', 'wbox bmbox open bmhitsec');
  box.append(el('div', 'row whead', title));
  const inner = el('div', 'inner');
  inner.append(...rows);
  box.append(inner);
  return box;
}

// an open or closed tab among the results: a click goes to it, or opens it again
function bmTabHit(url, title, path, go) {
  const row = el('div', 'tab');
  row.title = title + '\n' + url;
  const img = el('img');
  img.src = favicon(url);
  img.alt = '';
  img.loading = 'lazy';
  row.append(img, highlighted('tname', title));
  if (path) row.append(el('span', 'bmpath', path));
  row.onclick = () => run(go);
  return row;
}

// what to look through: the tag under the search, while this view is open
function setBmMode(mode) {
  bm.mode = mode;
  syncSearchRow();
  render();
}
hook('scope', () => (ui.bookmarks ? {
  label: bm.mode === 'all' ? tx('bookmarks_bookmarks_and_tabs') : tx('bookmarks_search_bookmarks'),
  changed: bm.mode !== 'bookmarks',
  items: [
    [tx('bookmarks_search_bookmarks'), () => setBmMode('bookmarks'), null, bm.mode === 'bookmarks' ? 'check' : 'none'],
    [tx('bookmarks_bookmarks_and_tabs'), () => setBmMode('all'), null, bm.mode === 'all' ? 'check' : 'none']
  ]
} : null));

function bmAllFolders(n, out = []) {
  for (const c of n.children || []) if (!c.url) { out.push(c.id); bmAllFolders(c, out); }
  return out;
}

$('bmBtn').onclick = () => setBookmarksView(!ui.bookmarks);

// Delete takes away the picked bookmarks
document.addEventListener('keydown', (e) => {
  if (!ui.bookmarks || !bm.sel.size || (e.key !== 'Delete' && e.key !== 'Backspace')) return;
  if (e.target.closest && e.target.closest('input, textarea, select, [contenteditable]')) return;
  e.preventDefault();
  run(() => deleteBookmarks(bmPicked().length ? bmPicked() : [...bm.sel]));
});

// Chrome's bookmarks changed (here or anywhere): read them again while the view is open
function bookmarksChanged() {
  if (!ui.bookmarks) return;
  clearTimeout(bm.timer);
  bm.timer = setTimeout(() => loadBookmarks().then(() => {
    if (drag) { renderWaiting = true; return; }
    render();
  }), 150);
}
for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
  if (chrome.bookmarks[ev]) chrome.bookmarks[ev].addListener(bookmarksChanged);
}

// the bookmarks' own background (Settings › Bookmarks), and the B button, which can be left out:
// gone while its view is open, the view closes too
hook('style', (root) => {
  const bmA = Number.isFinite(Number(settings.bmAlpha)) ? Math.min(100, Math.max(0, Number(settings.bmAlpha))) : 100;
  root.setProperty('--bm-bg', /^#[0-9a-f]{6}$/i.test(settings.bmBg || '') ? fade(settings.bmBg, bmA / 100)
    : bmA === 100 ? 'var(--bm-base)' : `color-mix(in srgb, var(--bm-base) ${bmA}%, transparent)`);
  const bmb = $('bmBtn');
  bmb.hidden = settings.bmButton === false;
  if (bmb.hidden && ui.bookmarks) setTimeout(() => setBookmarksView(false));
});

// ---- the bookmarks view in the panel's hooks ----
hook('view', () => (ui.bookmarks ? renderBookmarksView() : null));
// the panel opens on the bookmarks (Settings › Home view › Bookmarks), unless the B button is off
hook('openView', (v) => { if (v === 'bookmarks' && !ui.bookmarks && settings.bmButton !== false) setBookmarksView(true); });
hook('viewOpening', (who) => {
  if (who === 'bookmarks' || !ui.bookmarks) return;
  ui.bookmarks = false;
  document.body.classList.remove('bmview');
  $('bmBtn').setAttribute('aria-pressed', 'false');
  syncSearchRow();
});
hook('footView', () => (ui.bookmarks ? (bm.tree ? tx('bookmarks_foot', bmCount(bm.tree)) : '') || ' ' : null));
hook('selection', () => (ui.bookmarks ? {
  size: bm.sel.size, label: txp('bookmarks_picked', bm.sel.size), openLabel: tx('bookmarks_open'), delLabel: tx('bookmarks_delete'),
  open: () => openBookmarks(bmPicked().map((id) => bmFind(id)).filter(Boolean).map((n) => n.url), false),
  del: () => deleteBookmarks(bmPicked().length ? bmPicked() : [...bm.sel]),
  clear: () => bm.sel.clear()
} : null));
hook('expandAll', () => {
  if (!ui.bookmarks) return false;
  if (bm.tree) for (const id of [...(bm.tree.children || []).map((t) => t.id), ...bmAllFolders(bm.tree)]) bm.open.add(id);
  render();
  return true;
});
hook('collapseAll', () => { if (!ui.bookmarks) return false; bm.open.clear(); render(); return true; });
