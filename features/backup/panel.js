// The backup's part in the panel: previous sessions under Recently closed (the windows that were
// open when Chrome last closed, to bring back in one go). The backup itself runs in the
// background (bg.js) and is set up in Settings › Automatic backup.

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
  // picked with Cmd / Ctrl + click, when picking closed things is part of this build
  callHooks('closedHead', head, 'sessions', s.sid);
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
  if (!(await ask(`Remove all ${data.sessions.length} sessions from the list?`, { ok: 'Remove', danger: true }))) return;
  await send({ type: 'deleteSessions', all: true });
}

CLOSED_KINDS.push(withMenu({ key: 'sessions', name: 'Sessions', count: () => data.sessions.length,
  list: () => data.sessions.map((s) => renderSession(s)),
  own: (n) => [['Clear sessions list', clearSessions, null, 'trash', !n]],
  clearAll: () => send({ type: 'deleteSessions', all: true }) }));
