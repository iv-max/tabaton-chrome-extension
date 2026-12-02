// The backup's part in the panel: previous sessions under Recently closed (the windows that were
// open when Chrome last closed, to bring back in one go). The backup itself runs in the
// background (bg.js) and is set up in Settings › Automatic backup.

// ---- sessions: the windows that were open when Chrome last closed ----

function renderSession(s, found) {
  const key = 'ss:' + s.sid;
  const open = ui.expanded.has(key) || !!found;
  const box = el('div', 'wbox closedwin sessbox' + (open ? ' open' : ''));
  box.dataset.fold = key;
  const head = el('div', 'row whead closed');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  const when = new Date(s.endedAt);
  const tabsN = s.windows.reduce((n, w) => n + w.tabs.length, 0);
  const already = s.windows.filter((w) => w.wuid && data.openWuids.has(w.wuid)).length;
  head.title = tx('backup_session_title', when.toLocaleString()) + (already ? '\n' + txp('backup_session_open_again', already) : '');
  const name = el('span', 'name', when.toLocaleDateString() + ' ' + when.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
  const count = el('span', 'rowcount', tabsN + 't/' + s.windows.length + 'w' + (already ? ', ' + tx('backup_n_open', already) : ''));
  const actions = el('span', 'actions');
  const restoreAll = () => send({ type: 'restoreSession', sid: s.sid });
  // ↺ asks how: every window as its own window, or all of them as groups in one new window
  const askRestore = async () => {
    const how = await ask(tx('backup_how_to_restore_this_session'), { ok: tx('backup_restore_all_windows'), alt: tx('backup_one_window_with_groups') });
    if (how === true) await restoreAll();
    else if (how === 'alt') await openPartsAsGroups(s.windows, null, s.sid);
  };
  const forget = () => send({ type: 'deleteSessions', sids: [s.sid] });
  actions.append(
    iconBtn('restore', already ? tx('backup_restore_the_windows_that_are_not') : tx('backup_restore_this_session'), askRestore),
    iconBtn('close', tx('backup_remove_from_this_list'), forget)
  );
  headLayout(head, open, name, [count, el('span', 'spacer'), actions]);
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = toggle;
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, [
    [tx('backup_restore_all_windows'), restoreAll, null, 'restore'],
    [tx('backup_one_window_with_groups'), () => openPartsAsGroups(s.windows, null, s.sid)],
    null,
    [tx('backup_remove_from_this_list'), forget, null, 'trash']
  ]);
  // picked with Cmd / Ctrl + click, when picking closed things is part of this build
  callHooks('closedHead', head, 'sessions', s.sid);
  box.append(head);
  if (open) {
    const inner = el('div', 'inner');
    s.windows.forEach((w, i) => { if (!found || found.has(i)) inner.append(renderSessionWindow(s, w, i, found && found.get(i))); });
    box.append(inner);
  }
  return box;
}

// a window of a session: it folds open like any window (its groups, which fold open too, and its
// tabs); the ↺ on its row brings it back as a window. One already open again is grey, without ↺.
function renderSessionWindow(s, w, i, shown) {
  const key = 'ssw:' + s.sid + ':' + (w.wuid || i);
  const open = ui.expanded.has(key) || !!shown;
  const isOpen = !!(w.wuid && data.openWuids.has(w.wuid));
  const label = sessionWindowName(w, i);
  const box = el('div', 'wbox closedwin sesswbox' + (open ? ' open' : '') + (isOpen ? ' again' : ''));
  box.dataset.fold = key;
  const head = el('div', 'row whead closed sesshead');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  head.title = isOpen ? tx('backup_this_window_is_open_again') : label;
  const name = el('span', 'name', label + ' · ' + txp('backup_n_tabs', w.tabs.length) + (isOpen ? tx('backup_open') : ''));
  const actions = el('span', 'actions');
  // ↺ asks how: as a new window, or as a group in this window; × takes it out of the session
  if (!isOpen) actions.append(iconBtn('restore', tx('backup_restore_this_window'), () => askRestoreWindow(
    () => send({ type: 'restoreSession', sid: s.sid, wuid: w.wuid }), () => openPartsAsGroups([w], data.currentWindowId, s.sid))));
  actions.append(iconBtn('close', tx('backup_remove_from_this_session'), () => send({ type: 'deleteSessionWindow', sid: s.sid, index: i })));
  headLayout(head, open, name, [el('span', 'spacer'), open ? '' : previewBox(w.tabs.map((t) => (t.group ? { group: t.group } : { url: t.url, title: t.title }))), actions]);
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = (e) => { e.stopPropagation(); toggle(); };
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, [
    ...(isOpen ? [] : [[tx('closed_open_as_new_window'), () => send({ type: 'restoreSession', sid: s.sid, wuid: w.wuid }), null, 'restore'],
      [tx('closed_open_as_a_group'), () => openPartsAsGroups([w], data.currentWindowId, s.sid)], null]),
    [tx('backup_remove_from_this_session'), () => send({ type: 'deleteSessionWindow', sid: s.sid, index: i }), null, 'trash']
  ]);
  box.append(head);
  if (open) box.append(recordTabs(shown || w.tabs, key));
  return box;
}

const sessionWindowName = (w, i) => w.name || tx('backup_window_n', i + 1);

// (sid: the session they come from, which gets its snapshot first)
function openPartsAsGroups(wins, windowId, sid) {
  return openRecordsAsGroups(wins.map((w, i) => ({ title: sessionWindowName(w, i), tabs: w.tabs })), windowId,
    sid ? { kind: 's', key: sid } : undefined);
}

async function clearSessions() {
  if (!data.sessions.length) { note(tx('backup_no_sessions_in_the_list')); return; }
  if (!(await ask(txp('backup_remove_all_sessions_from_the_list', data.sessions.length), { ok: tx('backup_remove'), danger: true }))) return;
  await send({ type: 'deleteSessions', all: true });
}

CLOSED_KINDS.push(withMenu({ key: 'sessions', name: tx('backup_sessions'), many: (n) => txp('backup_n_sessions', n), count: () => data.sessions.length,
  list: () => data.sessions.map((s) => renderSession(s)),
  // search: the windows of a session that hold what was found, with just those tabs
  found: () => data.sessions.map((s) => {
    const f = new Map();
    s.windows.forEach((w, i) => { const t = savedFound(w.tabs, w.name); if (t.length) f.set(i, t); });
    return f.size ? renderSession(s, f) : null;
  }).filter(Boolean),
  own: (n) => [[tx('backup_clear_sessions_list'), clearSessions, null, 'trash', !n]],
  clearAll: () => send({ type: 'deleteSessions', all: true }) }));
