// The closed lists: windows, groups, tabs and sessions, under one "Recently closed" heading.
// Either four separate blocks, or one block with four tabs (Settings: Closed lists).

// what each list shows, its menu, and how many it holds, in the order they appear
// a list's own menu: clearing that list (greyed out while it is empty), and below it clearing
// all four at once
const CLOSED_KINDS = [
  { key: 'windows', name: tx('closed_windows'), many: (n) => txp('closed_n_closed_windows', n), count: () => data.closedWindows.length,
    list: () => data.closedWindows.map((rec) => renderClosedWindow(rec)),
    found: () => data.closedWindows.map((rec) => [rec, savedFound(rec.tabs, rec.name)]).filter(([, f]) => f.length)
      .map(([rec, f]) => renderClosedWindow(rec, f)),
    own: (n) => [[tx('closed_clear_closed_windows_list'), clearClosedWindows, null, 'trash', !n]] },
  { key: 'groups', name: tx('closed_groups'), many: (n) => txp('closed_n_closed_groups', n), count: () => closedTop().length,
    list: () => closedTop().map((u) => renderGroup(data.items[u], {})),
    found: () => data.closed.filter(matchesGroup).map((it) => renderGroup(it, { flat: true })),
    own: (n) => [
      [tx('closed_clear_closed_groups_list'), () => purgeClosed(0), null, 'trash', !n],
      [tx('closed_remove_closed_groups_older_than_30'), () => purgeClosed(30), null, null, !n]
    ] },
  { key: 'tabs', name: tx('closed_tabs'), many: (n) => txp('closed_n_closed_tabs', n), count: () => data.closedTabs.length,
    list: () => data.closedTabs.map((rec) => renderClosedTab(rec)),
    found: () => data.closedTabs.filter(savedHit).map((rec) => renderClosedTab(rec)),
    own: (n) => [[tx('closed_clear_closed_tabs_list'), clearClosedTabs, null, 'trash', !n]] }
];
// (a feature adds its own list here with withMenu: previous sessions come with the backup)
// name: the list's heading · many(n): "3 closed windows", as a sentence says it (each language
// keeps its own capitals: no name is lower-cased in the code)
// A list marked apart (snapshots) is not one of the closed lists: Clear all closed lists leaves
// it. Under that line a feature may add its own (closedMenuTail: Clear all snapshots).
// A feature may add rows of its own under a list, after its own (closedTail: snapshots of closed
// windows under Windows, under a thin heading of their own; closedExtra: how many there are, so a
// list with none of its own still opens; closedFoundTail: the same for a search). The list's count
// stays its own.
function withMenu(k) {
  k.menu = () => {
    const total = CLOSED_KINDS.filter((x) => !x.apart).reduce((sum, x) => sum + x.count(), 0);
    const own = k.own(k.count());
    return [...own, ...(own.length ? [null] : []), [tx('closed_clear_all_closed_lists'), clearAllClosed, null, 'trash', !total],
      ...callHooks('closedMenuTail', k.key).flat()];
  };
  const list = k.list;
  k.list = () => [...list(), ...callHooks('closedTail', k.key).flat()];
  const found = k.found;
  if (found) k.found = () => [...found(), ...callHooks('closedFoundTail', k.key).flat()];
  k.extra = () => callHooks('closedExtra', k.key).reduce((sum, n) => sum + (n || 0), 0);
  return k;
}
CLOSED_KINDS.forEach(withMenu);

// everything under Recently closed, after one question
async function clearAllClosed() {
  const parts = CLOSED_KINDS.filter((k) => !k.apart).map((k) => [k.count(), k]).filter(([n]) => n);
  if (!parts.length) { note(tx('closed_the_closed_lists_are_empty')); return; }
  if (!(await ask(tx('closed_clear_all_ask', parts.map(([n, k]) => k.many(n)).join(', ')), { ok: tx('closed_clear'), danger: true }))) return;
  if (data.closedWindows.length) await send({ type: 'deleteWindowRec', all: true });
  // (what has its star on stays: favourites)
  const gone = data.closed.filter((it) => !favKeep('g', it.uid));
  if (gone.length) {
    for (const it of gone) unlinkGroup(it.uid);
    await saveParents();
    await send({ type: 'deleteGroups', uids: gone.map((it) => it.uid) });
  }
  if (data.closedTabs.length) await send({ type: 'deleteClosedTabs', all: true });
  for (const k of CLOSED_KINDS) if (k.clearAll && !k.apart && k.count()) await k.clearAll();
  note(tx('closed_the_closed_lists_are_cleared'));
}

// Search: what the text found. Open tabs and groups first (Everywhere, This window), then a
// "Recently closed" part with what was found among the closed ones (Everywhere, Closed only).
// A closed window or session shows only the tabs that were found, its buttons act on all of it.
function savedHit(t) {
  const q = ui.query.toLowerCase();
  return (t.title || '').toLowerCase().includes(q) || (t.url || '').toLowerCase().includes(q);
}
function savedFound(tabs, name) {
  return (name || '').toLowerCase().includes(ui.query.toLowerCase()) ? tabs : tabs.filter(savedHit);
}
function renderFound() {
  const nodes = [];
  if (ui.show !== 'closed') {
    const here = ui.show === 'current';
    const groups = Object.values(data.items).filter((it) => it.live && (!here || it.live.windowId === data.currentWindowId) && matchesGroup(it));
    if (groups.length) nodes.push(sectionHead(tx('panel_groups')));
    for (const it of groups) nodes.push(renderGroup(it, { flat: true }));
    const loose = [];
    for (const w of data.windows) {
      if (here && !w.current) continue;
      for (const e of w.seq) if (e.type === 'tab' && matchesTab(e.tab)) loose.push(e.tab);
    }
    if (loose.length) {
      nodes.push(sectionHead(tx('panel_tabs_outside_groups')));
      for (const t of loose) nodes.push(renderTab(t, { live: true }));
    }
  }
  if (ui.show !== 'current') {
    const parts = [];
    for (const k of CLOSED_KINDS) {
      const found = k.found ? k.found() : [];
      if (found.length) parts.push(sectionHead(k.name), ...found);
    }
    if (parts.length) nodes.push(el('div', 'closedhead', tx('closed_recently_closed')), ...parts);
  }
  return nodes;
}

function renderClosedArea() {
  const heading = el('div', 'closedhead', tx('closed_recently_closed'));
  // Tab view (Settings › Closed lists), when that feature is part of this build
  const tabbed = callHooks('closedArea').find(Boolean);
  if (tabbed) {
    return [heading, tabbed];
  }
  return [heading, ...CLOSED_KINDS.map((k) => renderSection(k.key, k.name, k.count(), k.list, k.menu(), k.tip, k.extra()))];
}

// a framed block that looks like a window: a grey header that folds, the list inside;
// an empty one is just its header with (0): nothing to fold, nothing to clear
function renderSection(key, name, count, children, menu, tip, extra) {
  const title = name + ' (' + count + ')';
  if (!count && !extra) {
    const box = el('div', 'wbox secbox empty0');
    const head = el('div', 'row whead sechd');
    if (tip) head.title = tip;
    headLayout(head, false, el('span', 'name', title), [], true);
    box.append(head);
    return box;
  }
  const open = !ui.collapsedSecs.has(key);
  const box = el('div', 'wbox secbox' + (open ? ' open' : ''));
  box.dataset.fold = 'sec:' + key;
  const head = el('div', 'row whead sechd');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  if (tip) head.title = tip;
  const actions = el('span', 'actions');
  if (menu) {
    actions.append(textBtn('more', '⋯', title + ' menu', (e) => openMenu(e, menu)));
    head.oncontextmenu = (e) => openMenu(e, menu);
  }
  headLayout(head, open, el('span', 'name', title), [el('span', 'spacer'), actions]);
  const toggle = () => { open ? ui.collapsedSecs.add(key) : ui.collapsedSecs.delete(key); render(); };
  head.onclick = toggle;
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  box.append(head);
  if (open) {
    const inner = el('div', 'inner');
    inner.append(...children());
    box.append(inner);
  }
  return box;
}

function renderClosedWindow(rec, shown) {
  const key = 'cw:' + rec.wuid;
  const open = ui.expanded.has(key) || !!shown;
  const box = el('div', 'wbox closedwin' + (open ? ' open' : ''));
  box.dataset.fold = key;
  box.dataset.wuid = rec.wuid;
  const head = el('div', 'row whead closed');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  head.title = tx('closed_last_seen_open', new Date(rec.lastSeen).toLocaleString());

  const groups = new Set(rec.tabs.filter((t) => t.group).map((t) => t.group.title + '|' + t.group.color));
  const date = new Date(rec.lastSeen).toLocaleDateString();
  // 1.5.62: "Win 4 · 01.12.2026": the number it had while open, and keeps (its own name, if it has one)
  const label = closedWinLabel(rec.wuid, rec.name);
  const name = el('span', 'name');
  if (label) name.append(el('span', 'wn', label), ' · ' + date); else name.append(date);
  const count = el('span', 'rowcount', counterBase([groups.size, rec.tabs.length]));

  const actions = el('span', 'actions');
  // the window icon opens it as a new window at once; ↺ asks: a new window, or a group here
  actions.append(
    favBtn('w', rec.wuid) || '',
    iconBtn('restore', tx('closed_restore_this_window'), () => askRestoreWindow(() => send({ type: 'restoreWindow', wuid: rec.wuid }),
      () => openClosedWindowAsGroup(rec))),
    closedX('w', rec.wuid, tx('closed_remove_from_this_list'), () => send({ type: 'deleteWindowRec', wuid: rec.wuid }))
  );

  headLayout(head, open, name, [count, el('span', 'spacer'), open ? '' : previewBox(rec.tabs), actions]);

  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = toggle;
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, [
    [tx('closed_open_as_new_window'), () => send({ type: 'restoreWindow', wuid: rec.wuid }), null, 'restore'],
    [tx('closed_open_as_a_group'), () => openClosedWindowAsGroup(rec)],
    null,
    [tx('closed_remove_from_this_list'), () => favHeld('w', rec.wuid) || send({ type: 'deleteWindowRec', wuid: rec.wuid }), null, 'trash']
  ]);
  // a feature may pick closed windows (Cmd / Ctrl + click) instead of folding them
  callHooks('closedHead', head, 'windows', rec.wuid);
  // its number and colour, as the open window had them (windowMark)
  callHooks('closedWinHead', rec.wuid, head, box);
  box.append(head);

  if (open) {
    const inner = el('div', 'inner');
    // its groups show as groups, as the window had them (a search shows only the tabs it found)
    box.append(shown ? inner : recordTabs(rec.tabs, key));
    if (shown) for (const t of shown) inner.append(renderSavedTab(t));
  }
  return box;
}

// A window brought back from a record (a closed window, a window of a session): ↺ asks how first,
// as a new window or as a group in this window
async function askRestoreWindow(asWindow, asGroup) {
  const how = await ask(tx('closed_how_to_open_this_window'), { ok: tx('closed_open_as_new_window'), alt: tx('closed_open_as_a_group') });
  if (how === true) await asWindow();
  else if (how === 'alt') await asGroup();
}
// a closed window as a group here; it leaves the Closed windows list, as when restored
async function openClosedWindowAsGroup(rec) {
  await send({ type: 'openAsGroups', windowId: data.currentWindowId, parts: [{ title: rec.name || '', tabs: rec.tabs }], snap: { kind: 'w', key: rec.wuid } });
  await send({ type: 'deleteWindowRec', wuid: rec.wuid });
}

// Records of windows (a closed window, the windows of a session) opened as groups: each one's
// loose tabs become a group named after it, its own groups nested inside that one. In the given
// window, or (none) together in one new window. parts: [{ title, tabs }]
function openRecordsAsGroups(parts, windowId, snap) {
  return run(() => send({ type: 'openAsGroups', windowId: windowId || null, parts, snap }));
}

// the tabs of a window record, as the window had them: a run of tabs that shared a group shows as
// that group (folding open, in its colour, closed-style), the others as tabs
function recordTabs(tabs, keyBase) {
  const inner = el('div', 'inner');
  let i = 0;
  while (i < tabs.length) {
    const g = tabs[i].group;
    if (!g) { inner.append(renderSavedTab(tabs[i], true)); i++; continue; }
    let j = i;
    while (j < tabs.length && tabs[j].group && tabs[j].group.title === g.title && tabs[j].group.color === g.color) j++;
    inner.append(recordGroup(g, tabs.slice(i, j), keyBase + ':' + i));
    i = j;
  }
  return inner;
}

function recordGroup(g, tabs, key) {
  const open = ui.expanded.has(key) || !!ui.query;
  const color = groupColor(g.color);
  const box = el('div', 'gbox closedbox recgroup' + (open ? ' open' : ''));
  box.style.borderColor = fade(color, 0.45);
  const head = el('div', 'row ghead closed');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  head.style.boxShadow = 'inset 0 0 0 2px ' + fade(color, 0.45);
  const dot = el('span', 'dot');
  dot.style.color = color;
  const gn = g.title || tx('panel_no_name_paren');
  const actions = el('span', 'actions');
  actions.append(iconBtn('restore', tx('panel_open_a_copy_here'), () => askOpenRecordGroup(g, tabs)));
  head.append(chevron(open), dot, el('span', 'name', gn), el('span', 'rowcount', tabs.length + 't'), el('span', 'spacer'), actions);
  head.oncontextmenu = (e) => openMenu(e, [
    [tx('panel_open_a_copy_here'), () => openRecordGroup(tabs, data.currentWindowId), null, 'restore'],
    [tx('panel_open_a_copy_in_a_new_window'), () => openRecordGroup(tabs, null)]
  ]);
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = (e) => { e.stopPropagation(); toggle(); };
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  box.append(head);
  if (open) {
    const inner = el('div', 'inner');
    for (const t of tabs) inner.append(renderSavedTab(t, true));
    box.append(inner);
  }
  return box;
}

// a group of a window record (a closed window, a window of a session) opened again: a copy, here
// or in a new window, as ↺ of a closed group says; the record itself stays in its list
async function askOpenRecordGroup(g, tabs) {
  const how = await ask(tx('panel_open_a_copy_of_this_group_ask', g.title || tx('panel_no_name_paren')),
    { ok: tx('panel_open_a_copy_here'), alt: tx('panel_open_a_copy_in_a_new_window') });
  if (how === true) await openRecordGroup(tabs, data.currentWindowId);
  else if (how === 'alt') await openRecordGroup(tabs, null);
}
function openRecordGroup(tabs, windowId) {
  return run(() => send({ type: 'openAsGroups', windowId, parts: [{ title: '', tabs }] }));
}

// one tab of a closed window: a click just opens it, nothing to keep in sync
function renderSavedTab(t, noChip) {
  const row = el('div', 'tab');
  row.title = (t.title || t.url) + '\n' + (t.url || '');
  if (t.url) row.dataset.url = t.url;
  if (t.tuid) row.dataset.tuid = t.tuid;
  const img = el('img');
  img.src = favicon(t.url);
  img.alt = '';
  img.loading = 'lazy';
  if (t.pinned) {
    const pin = el('span', 'pin', '📌');
    pin.title = tx('closed_was_pinned');
    row.append(pin);
  }
  row.append(img, highlighted('tname', t.title || t.url));
  if (t.group && !noChip) row.append(groupChip(t.group.title, t.group.color, tx('closed_was_in_group', t.group.title || tx('panel_no_name_paren'))));
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    run(() => chrome.tabs.create({ url: t.url }));
  });
  return row;
}

// a tab closed on its own, not with its window: a click opens it again and takes it off the list
function renderClosedTab(rec) {
  const row = el('div', 'tab closedtab');
  row.dataset.url = rec.url;
  if (rec.tuid) row.dataset.tuid = rec.tuid;
  row.title = (rec.title || rec.url) + '\n' + rec.url + '\n' + tx('closed_closed_at', new Date(rec.closedAt).toLocaleString());
  const img = el('img');
  img.src = favicon(rec.url);
  img.alt = '';
  img.loading = 'lazy';
  row.append(img, highlighted('tname', rec.title || rec.url));
  if (rec.group) row.append(groupChip(rec.group.title, rec.group.color, tx('closed_was_in_group', rec.group.title || tx('panel_no_name_paren'))));
  const acts = el('span', 'tabacts');
  acts.append(
    favBtn('t', rec) || '',
    iconBtn('restore', tx('closed_open_again'), () => reopenClosedTab(rec)),
    closedX('t', rec, tx('closed_remove_from_this_list'), () => send({ type: 'deleteClosedTabs', cids: [rec.cid] }))
  );
  row.append(acts);
  row.dataset.cid = rec.cid;
  // a feature may pick closed tabs (Cmd / Ctrl + click) instead of opening them
  callHooks('closedTabRow', row, rec);
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    if (callHooks('closedTabClick', e, rec).some(Boolean)) return;
    run(() => undoable(() => reopenClosedTab(rec)));
  });
  row.oncontextmenu = (e) => openMenu(e, [
    [tx('closed_open_again'), () => reopenClosedTab(rec), null, 'restore'],
    [tx('closed_copy_link'), () => navigator.clipboard.writeText(rec.url)],
    null,
    [tx('closed_remove_from_this_list'), () => favHeld('t', rec) || send({ type: 'deleteClosedTabs', cids: [rec.cid] }), null, 'trash']
  ]);
  return row;
}

