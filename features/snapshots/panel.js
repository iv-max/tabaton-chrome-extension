// Snapshots (Recently restored), the panel's part: one more list under Recently closed. A window,
// group or session opened again from Recently closed leaves a snapshot here, as it was before (the
// background takes it, bg.js). Several snapshots of the same one sit together under its name,
// each with the time it was taken. Clear all closed lists leaves them (the list is apart); each
// closed list's menu has Clear all snapshots. With Settings › Enable snapshots off the list is not
// shown and no snapshot is taken.

let snpList = [];
chrome.storage.local.get('snapshots').then((r) => { snpList = r.snapshots || []; snpSync(); if (data) render(); }).catch(() => {});
// (the core reloads and redraws on the change by itself)
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.snapshots) snpList = c.snapshots.newValue || []; });

const SNP_KIND_WORD = { w: () => tx('snap_window'), g: () => tx('snap_group'), s: () => tx('snap_session') };
const SNP_KIND_TIP = { w: () => tx('snap_tip_w'), g: () => tx('snap_tip_g'), s: () => tx('snap_tip_s') };
const snpRec = (x) => x.rec || {};
// all its tabs (a session: those of all its windows)
const snpTabs = (x) => (x.kind === 's' ? (snpRec(x).windows || []).flatMap((w) => w.tabs || []) : snpRec(x).tabs || []);
const snpWhen = (ms) => { const d = new Date(ms); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
// what it is a snapshot of: the window's or group's name; a session by when it ended
function snpName(x) {
  const r = snpRec(x);
  if (x.kind === 'w') return r.name || '';
  if (x.kind === 'g') return r.title || tx('panel_no_name_paren');
  return r.endedAt ? snpWhen(r.endedAt) : '';
}
const snpTip = (x) => (SNP_KIND_TIP[x.kind] || SNP_KIND_TIP.w)() + '\n' + tx('snap_taken', new Date(x.at).toLocaleString());
// "Window · Work", "Group · Mail", "Session · 28.11 22:10"
const snpLabel = (x) => [(SNP_KIND_WORD[x.kind] || SNP_KIND_WORD.w)(), snpName(x)].filter(Boolean).join(' · ');

async function snpAskOpen(x) {
  let how = null;
  if (x.kind === 'w') {
    const a = await ask(tx('closed_how_to_open_this_window'), { ok: tx('closed_open_as_new_window'), alt: tx('closed_open_as_a_group') });
    how = a === true ? 'window' : a === 'alt' ? 'group' : null;
  } else if (x.kind === 'g') {
    const a = await ask(tx('snap_how_group'), { ok: tx('snap_open_here'), alt: tx('snap_open_in_new_window') });
    how = a === true ? 'here' : a === 'alt' ? 'window' : null;
  } else {
    const a = await ask(tx('snap_how_session'), { ok: tx('snap_all_windows'), alt: tx('snap_one_window') });
    how = a === true ? 'all' : a === 'alt' ? 'one' : null;
  }
  if (how) await snpOpen(x, how);
}
const snpOpen = (x, how) => send({ type: 'snapOpen', id: x.id, how, windowId: data.currentWindowId });
const snpDrop = (x) => send({ type: 'snapDelete', ids: [x.id] });

function snpMenu(x) {
  const items = x.kind === 'w' ? [[tx('closed_open_as_new_window'), () => snpOpen(x, 'window'), null, 'restore'], [tx('closed_open_as_a_group'), () => snpOpen(x, 'group')]]
    : x.kind === 'g' ? [[tx('snap_open_here'), () => snpOpen(x, 'here'), null, 'restore'], [tx('snap_open_in_new_window'), () => snpOpen(x, 'window')]]
    : [[tx('snap_all_windows'), () => snpOpen(x, 'all'), null, 'restore'], [tx('snap_one_window'), () => snpOpen(x, 'one')]];
  return [...items, null, [tx('snap_remove_this_snapshot'), () => snpDrop(x), null, 'trash']];
}

// one snapshot: folds open like a closed window; short (under its name): only the time
function snpRow(x, short, shown) {
  const key = 'snp:' + x.id;
  const open = ui.expanded.has(key) || !!shown;
  const box = el('div', 'wbox closedwin snpbox' + (open ? ' open' : ''));
  box.dataset.fold = key;
  const head = el('div', 'row whead closed');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  head.title = snpTip(x);
  const tabs = snpTabs(x);
  const name = el('span', 'name', short ? snpWhen(x.at) : snpLabel(x) + ' · ' + snpWhen(x.at));
  if (x.kind === 'g' && !short) {
    const dot = el('span', 'dot');
    dot.style.color = groupColor(snpRec(x).color);
    name.prepend(dot);
  }
  const wins = x.kind === 's' ? (snpRec(x).windows || []).length : 0;
  const count = el('span', 'rowcount', tabs.length + 't' + (wins ? '/' + wins + 'w' : ''));
  const actions = el('span', 'actions');
  actions.append(iconBtn('restore', tx('snap_open_this_snapshot'), () => snpAskOpen(x)),
    iconBtn('close', tx('snap_remove_this_snapshot'), () => snpDrop(x)));
  const pv = x.kind === 'g' ? tabs : tabs.map((t) => (t.group ? { group: t.group } : { url: t.url, title: t.title }));
  headLayout(head, open, name, [count, el('span', 'spacer'), open ? '' : previewBox(pv), actions]);
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = (e) => { e.stopPropagation(); toggle(); };
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, snpMenu(x));
  box.append(head);
  if (open) {
    if (shown) {
      const inner = el('div', 'inner');
      for (const t of shown) inner.append(renderSavedTab(t, true));
      box.append(inner);
    } else if (x.kind === 's') {
      const inner = el('div', 'inner');
      (snpRec(x).windows || []).forEach((w, i) => {
        inner.append(sectionHead(w.name || tx('snap_window_n', i + 1)), recordTabs(w.tabs || [], key + ':' + i));
      });
      box.append(inner);
    } else box.append(recordTabs(x.kind === 'g' ? tabs : snpRec(x).tabs || [], key));
  }
  return box;
}

// several snapshots of the same window, group or session: one block under its name, its
// snapshots inside, newest first
function snpItem(list) {
  const x = list[0];
  if (list.length === 1) return snpRow(x, false);
  const key = 'snpi:' + x.kind + ':' + x.key;
  const open = ui.expanded.has(key);
  const box = el('div', 'wbox closedwin snpitem' + (open ? ' open' : ''));
  box.dataset.fold = key;
  const head = el('div', 'row whead closed');
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  head.title = (SNP_KIND_TIP[x.kind] || SNP_KIND_TIP.w)();
  const name = el('span', 'name', snpLabel(x));
  headLayout(head, open, name, [el('span', 'rowcount', txp('snap_n_snapshots', list.length))]);
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = (e) => { e.stopPropagation(); toggle(); };
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  box.append(head);
  if (open) {
    const inner = el('div', 'inner');
    for (const s of list) inner.append(snpRow(s, true));
    box.append(inner);
  }
  return box;
}

function snpRender() {
  const items = new Map();
  for (const x of snpList) {
    const k = x.kind + ':' + x.key;
    if (!items.has(k)) items.set(k, []);
    items.get(k).push(x);
  }
  return [...items.values()].map(snpItem);
}

async function snpClearAll() {
  if (!snpList.length) { note(tx('snap_none')); return; }
  if (!(await ask(txp('snap_clear_all_ask', snpList.length), { ok: tx('closed_clear'), danger: true }))) return;
  await send({ type: 'snapDelete', all: true });
  note(tx('snap_cleared'));
}

const SNP_KIND = withMenu({ key: 'snapshots', apart: true, name: tx('snap_snapshots'), tip: tx('snap_section_tip'),
  many: (n) => txp('snap_n_snapshots', n), count: () => snpList.length,
  list: snpRender,
  found: () => snpList.map((x) => [x, savedFound(snpTabs(x), snpName(x))]).filter(([, f]) => f.length).map(([x, f]) => snpRow(x, false, f)),
  own: () => [] });

// shown while snapshots are on (or some are kept, to be cleared)
function snpSync() {
  const i = CLOSED_KINDS.indexOf(SNP_KIND);
  const want = settings.snapOn !== false || snpList.length > 0;
  if (want && i < 0) CLOSED_KINDS.push(SNP_KIND);
  else if (!want && i >= 0) CLOSED_KINDS.splice(i, 1);
}
hook('start', snpSync);
hook('settingsChanged', snpSync);
hook('refreshed', snpSync);
hook('closedMenuTail', () => (CLOSED_KINDS.includes(SNP_KIND) ? [[tx('snap_clear_all_snapshots'), snpClearAll, null, 'trash', !snpList.length]] : []));
