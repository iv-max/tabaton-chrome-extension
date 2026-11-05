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
    own: (n) => [['Clear closed tabs list', clearClosedTabs, null, 'trash', !n]] },
  { key: 'sessions', name: 'Sessions', count: () => data.sessions.length,
    list: () => data.sessions.map((s) => renderSession(s)),
    own: (n) => [['Clear sessions list', clearSessions, null, 'trash', !n]] }
];
for (const k of CLOSED_KINDS) {
  k.menu = () => {
    const total = CLOSED_KINDS.reduce((sum, x) => sum + x.count(), 0);
    return [...k.own(k.count()), null, ['Clear all closed lists', clearAllClosed, null, 'trash', !total]];
  };
}

// everything under Recently closed, after one question
async function clearAllClosed() {
  const parts = CLOSED_KINDS.map((k) => [k.count(), k.name.toLowerCase()]).filter(([n]) => n);
  if (!parts.length) { note('The closed lists are empty.'); return; }
  if (!confirm('Clear all closed lists?\n\n' + parts.map(([n, w]) => n + ' ' + w).join(', ') +
    ' will be removed from these lists. Nothing is deleted in Chrome.')) return;
  if (data.closedWindows.length) await send({ type: 'deleteWindowRec', all: true });
  if (data.closed.length) {
    for (const it of data.closed) unlinkGroup(it.uid);
    await saveParents();
    await send({ type: 'deleteGroups', uids: data.closed.map((it) => it.uid) });
  }
  if (data.closedTabs.length) await send({ type: 'deleteClosedTabs', all: true });
  if (data.sessions.length) await send({ type: 'deleteSessions', all: true });
  note('The closed lists are cleared.');
}

function renderClosedArea() {
  const heading = el('div', 'closedhead', 'Recently closed');
  if (settings.closedView === 'tabs') return [heading, renderClosedTabs()];
  return [heading, ...CLOSED_KINDS.map((k) => renderSection(k.key, k.name, k.count(), k.list, k.menu()))];
}

// one block, four tabs: "Windows (3)  Groups (5)  Tabs (12)  Sessions (2)"; the picked one
// gets a grey background, not bold letters, so its width never changes
function renderClosedTabs() {
  const cur = CLOSED_KINDS.find((k) => k.key === ui.closedTab) || CLOSED_KINDS[0];
  const box = el('div', 'wbox secbox closedtabs open');
  const strip = el('div', 'row whead ctstrip');
  for (const k of CLOSED_KINDS) {
    const n = k.count();
    const b = el('button', 'cttab' + (k === cur ? ' on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(k === cur));
    // the full name shows on hover when the strip had to shorten it
    b.title = 'Closed ' + k.name.toLowerCase() + ' (' + n + ')';
    b.append(el('span', 'ctname', k.name), el('span', 'ctcount', '\u00a0(' + n + ')'));
    b.onclick = (e) => { e.stopPropagation(); ui.closedTab = k.key; render(); };
    strip.append(b);
  }
  // ⋯ is always there, so the tabs never change size when another one is picked
  strip.append(textBtn('more ctmore', '⋯', 'Closed lists menu', (e) => openMenu(e, cur.menu())));
  strip.oncontextmenu = (e) => openMenu(e, cur.menu());
  box.append(strip);
  if (cur.count()) {
    const inner = el('div', 'inner');
    inner.append(...cur.list());
    box.append(inner);
  }
  return box;
}

// when the tabs do not fit: first they move closer together, then the text gets smaller in small
// steps, so names and numbers both stay and no big gap is left; only past the smallest size do
// the numbers go, then the names fade at their ends
const SQUEEZE = ['p1', 'p2', 'z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'sq2', 'sq3'];
function squeezeStrip(strip) {
  strip.classList.remove(...SQUEEZE);
  for (const step of SQUEEZE) {
    if (strip.scrollWidth <= strip.clientWidth + 1) return;
    strip.classList.add(step);
  }
}
new ResizeObserver(() => { for (const s of document.querySelectorAll('.ctstrip')) squeezeStrip(s); }).observe($('list'));

// ---- sessions: the windows that were open when Chrome last closed ----

function renderSession(s) {
  const key = 'ss:' + s.sid;
  const open = ui.expanded.has(key);
  const box = el('div', 'wbox closedwin sessbox' + (open ? ' open' : ''));
  box.dataset.fold = key;
  const head = el('div', 'row whead closed');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  const when = new Date(s.endedAt);
  const tabsN = s.windows.reduce((n, w) => n + w.tabs.length, 0);
  const already = s.windows.filter((w) => w.wuid && data.openWuids.has(w.wuid)).length;
  head.title = 'Chrome closed ' + when.toLocaleString() + (already ? '\n' + already + ' of its windows are open again' : '');
  const name = el('span', 'name', when.toLocaleDateString() + ' ' + when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  const count = el('span', 'rowcount', tabsN + 't/' + s.windows.length + 'w' + (already ? ', ' + already + ' open' : ''));
  const actions = el('span', 'actions');
  const restoreAll = () => send({ type: 'restoreSession', sid: s.sid });
  const forget = () => send({ type: 'deleteSessions', sids: [s.sid] });
  actions.append(
    iconBtn('restore', already ? 'Restore the windows that are not open' : 'Restore every window of this session', restoreAll),
    iconBtn('close', 'Remove from this list', forget)
  );
  headLayout(head, open, name, [count, el('span', 'spacer'), actions]);
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = toggle;
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, [
    ['Restore this session', restoreAll, null, 'restore'],
    null,
    ['Remove from this list', forget, null, 'trash']
  ]);
  box.append(head);
  if (open) {
    const inner = el('div', 'inner');
    s.windows.forEach((w, i) => {
      const isOpen = w.wuid && data.openWuids.has(w.wuid);
      const row = el('div', 'tab sesswin' + (isOpen ? ' locked' : ''));
      row.title = isOpen ? 'This window is open again' : 'Restore this window';
      row.append(el('span', 'tname', (w.name || 'Window ' + (i + 1)) + ' · ' + w.tabs.length + ' tabs' + (isOpen ? ' · open' : '')),
        previewBox(w.tabs.map((t) => (t.group ? { group: t.group } : { url: t.url, title: t.title }))));
      if (!isOpen) row.onclick = (e) => { e.stopPropagation(); run(() => send({ type: 'restoreSession', sid: s.sid, wuid: w.wuid })); };
      inner.append(row);
    });
    box.append(inner);
  }
  return box;
}

async function clearSessions() {
  if (!data.sessions.length) { note('No sessions in the list.'); return; }
  if (!confirm(`Remove all ${data.sessions.length} sessions from the list?`)) return;
  await send({ type: 'deleteSessions', all: true });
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
  row.addEventListener('click', (e) => { e.stopPropagation(); run(() => reopenClosedTab(rec)); });
  row.oncontextmenu = (e) => openMenu(e, [
    ['Open again', () => reopenClosedTab(rec), null, 'restore'],
    ['Copy link', () => navigator.clipboard.writeText(rec.url)],
    null,
    ['Remove from this list', () => send({ type: 'deleteClosedTabs', cids: [rec.cid] }), null, 'trash']
  ]);
  return row;
}

