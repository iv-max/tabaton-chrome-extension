// The closed lists: windows, groups, tabs and sessions, under one "Recently closed" heading.
// Either four separate blocks, or one block with four tabs (Settings: Closed lists).

// what each list shows, its menu, and how many it holds, in the order they appear
// a list's own menu: clearing that list (greyed out while it is empty), and below it clearing
// all four at once
const CLOSED_KINDS = [
  { key: 'windows', name: 'Windows', count: () => data.closedWindows.length,
    list: () => data.closedWindows.map((rec) => renderClosedWindow(rec)),
    own: (n) => [['Clear closed windows list', clearClosedWindows, null, 'trash', !n]] },
  { key: 'groups', name: 'Groups', count: () => closedTop().length,
    list: () => closedTop().map((u) => renderGroup(data.items[u], {})),
    own: (n) => [
      ['Clear closed groups list', () => purgeClosed(0), null, 'trash', !n],
      ['Remove closed groups older than 30 days', () => purgeClosed(30), null, null, !n]
    ] },
  { key: 'tabs', name: 'Tabs', count: () => data.closedTabs.length,
    list: () => data.closedTabs.map((rec) => renderClosedTab(rec)),
    own: (n) => [['Clear closed tabs list', clearClosedTabs, null, 'trash', !n]] }
];
// (a feature adds its own list here with withMenu: previous sessions come with the backup)
function withMenu(k) {
  k.menu = () => {
    const total = CLOSED_KINDS.reduce((sum, x) => sum + x.count(), 0);
    return [...k.own(k.count()), null, ['Clear all closed lists', clearAllClosed, null, 'trash', !total]];
  };
  return k;
}
CLOSED_KINDS.forEach(withMenu);

// everything under Recently closed, after one question
async function clearAllClosed() {
  const parts = CLOSED_KINDS.map((k) => [k.count(), k.name.toLowerCase()]).filter(([n]) => n);
  if (!parts.length) { note('The closed lists are empty.'); return; }
  if (!(await ask('Clear all closed lists?\n\n' + parts.map(([n, w]) => n + ' ' + w).join(', ') +
    ' will be removed from these lists. Nothing is deleted in Chrome.', { ok: 'Clear', danger: true }))) return;
  if (data.closedWindows.length) await send({ type: 'deleteWindowRec', all: true });
  if (data.closed.length) {
    for (const it of data.closed) unlinkGroup(it.uid);
    await saveParents();
    await send({ type: 'deleteGroups', uids: data.closed.map((it) => it.uid) });
  }
  if (data.closedTabs.length) await send({ type: 'deleteClosedTabs', all: true });
  for (const k of CLOSED_KINDS) if (k.clearAll && k.count()) await k.clearAll();
  note('The closed lists are cleared.');
}

function renderClosedArea() {
  const heading = el('div', 'closedhead', 'Recently closed');
  // Tab view (Settings › Closed lists), when that feature is part of this build
  const tabbed = callHooks('closedArea').find(Boolean);
  if (tabbed) return [heading, tabbed];
  return [heading, ...CLOSED_KINDS.map((k) => renderSection(k.key, k.name, k.count(), k.list, k.menu()))];
}

// a framed block that looks like a window: a grey header that folds, the list inside;
// an empty one is just its header with (0): nothing to fold, nothing to clear
function renderSection(key, name, count, children, menu) {
  const title = name + ' (' + count + ')';
  if (!count) {
    const box = el('div', 'wbox secbox empty0');
    const head = el('div', 'row whead sechd');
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

function renderClosedWindow(rec) {
  const key = 'cw:' + rec.wuid;
  const open = ui.expanded.has(key);
  const box = el('div', 'wbox closedwin' + (open ? ' open' : ''));
  box.dataset.fold = key;
  const head = el('div', 'row whead closed');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  head.title = 'Last seen open ' + new Date(rec.lastSeen).toLocaleString();

  const groups = new Set(rec.tabs.filter((t) => t.group).map((t) => t.group.title + '|' + t.group.color));
  const date = new Date(rec.lastSeen).toLocaleDateString();
  const name = el('span', 'name', rec.name ? rec.name + ' · ' + date : date);
  const count = el('span', 'rowcount', counterBase([groups.size, rec.tabs.length]));

  const actions = el('span', 'actions');
  actions.append(
    iconBtn('restore', 'Restore this window', () => send({ type: 'restoreWindow', wuid: rec.wuid })),
    iconBtn('close', 'Remove from this list', () => send({ type: 'deleteWindowRec', wuid: rec.wuid }))
  );

  headLayout(head, open, name, [count, el('span', 'spacer'), open ? '' : previewBox(rec.tabs), actions]);

  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = toggle;
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, [
    ['Restore this window', () => send({ type: 'restoreWindow', wuid: rec.wuid })],
    null,
    ['Remove from this list', () => send({ type: 'deleteWindowRec', wuid: rec.wuid }), null, 'trash']
  ]);
  // a feature may pick closed windows (Cmd / Ctrl + click) instead of folding them
  callHooks('closedHead', head, 'windows', rec.wuid);
  box.append(head);

  if (open) {
    const inner = el('div', 'inner');
    for (const t of rec.tabs) inner.append(renderSavedTab(t));
    box.append(inner);
  }
  return box;
}

// one tab of a closed window: a click just opens it, nothing to keep in sync
function renderSavedTab(t) {
  const row = el('div', 'tab');
  row.title = (t.title || t.url) + '\n' + (t.url || '');
  const img = el('img');
  img.src = favicon(t.url);
  img.alt = '';
  img.loading = 'lazy';
  if (t.pinned) {
    const pin = el('span', 'pin', '📌');
    pin.title = 'Was pinned';
    row.append(pin);
  }
  row.append(img, highlighted('tname', t.title || t.url));
  if (t.group) row.append(groupChip(t.group.title, t.group.color, 'Was in group ' + (t.group.title || '(no name)')));
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    run(() => chrome.tabs.create({ url: t.url }));
  });
  return row;
}

// a tab closed on its own, not with its window: a click opens it again and takes it off the list
function renderClosedTab(rec) {
  const row = el('div', 'tab closedtab');
  row.title = (rec.title || rec.url) + '\n' + rec.url + '\nClosed ' + new Date(rec.closedAt).toLocaleString();
  const img = el('img');
  img.src = favicon(rec.url);
  img.alt = '';
  img.loading = 'lazy';
  row.append(img, highlighted('tname', rec.title || rec.url));
  if (rec.group) row.append(groupChip(rec.group.title, rec.group.color, 'Was in group ' + (rec.group.title || '(no name)')));
  const acts = el('span', 'tabacts');
  acts.append(
    iconBtn('restore', 'Open again', () => reopenClosedTab(rec)),
    iconBtn('close', 'Remove from this list', () => send({ type: 'deleteClosedTabs', cids: [rec.cid] }))
  );
  row.append(acts);
  row.dataset.cid = rec.cid;
  // a feature may pick closed tabs (Cmd / Ctrl + click) instead of opening them
  callHooks('closedTabRow', row, rec);
  row.addEventListener('click', (e) => {
    e.stopPropagation();
    if (callHooks('closedTabClick', e, rec).some(Boolean)) return;
    run(() => reopenClosedTab(rec));
  });
  row.oncontextmenu = (e) => openMenu(e, [
    ['Open again', () => reopenClosedTab(rec), null, 'restore'],
    ['Copy link', () => navigator.clipboard.writeText(rec.url)],
    null,
    ['Remove from this list', () => send({ type: 'deleteClosedTabs', cids: [rec.cid] }), null, 'trash']
  ]);
  return row;
}

