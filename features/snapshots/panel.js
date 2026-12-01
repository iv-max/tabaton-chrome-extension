// Snapshots (Recently restored), the panel's part: under Windows, Groups and Sessions of Recently
// closed (1.5.62; before, a list of its own). A window,
// group or session opened again from Recently closed leaves a snapshot here, as it was before (the
// background takes it, bg.js). Several snapshots of the same one sit together under its name,
// each with the time it was taken. Clear all closed lists leaves them; each closed list's menu has
// Clear snapshots in this list and Clear all snapshots. With Settings › Enable snapshots off no
// snapshot is taken and, once none are kept, none are shown.

let snpList = [];
chrome.storage.local.get('snapshots').then((r) => { snpList = r.snapshots || []; if (data) render(); }).catch(() => {});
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
  if (x.kind === 'w') return closedWinLabel(x.key, r.name);
  if (x.kind === 'g') return r.title || tx('panel_no_name_paren');
  return r.endedAt ? snpWhen(r.endedAt) : '';
}
const snpTip = (x) => (SNP_KIND_TIP[x.kind] || SNP_KIND_TIP.w)() + '\n' + tx('snap_taken', new Date(x.at).toLocaleString());
// it stands under its own list (Windows, Groups, Sessions): "Win 4", "Mail", "28.11 22:10"; the
// kind's word only for one with no name
const snpLabel = (x) => snpName(x) || (SNP_KIND_WORD[x.kind] || SNP_KIND_WORD.w)();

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
  const name = el('span', 'name');
  if (short) name.append(snpWhen(x.at));
  else name.append(el('span', 'wn', snpLabel(x)), ' · ' + snpWhen(x.at));
  // a group's snapshot looks like a closed group (1.5.63): a ring in its colour before the name,
  // a frame in its colour around it
  const gc = x.kind === 'g' ? groupColor(snpRec(x).color) : null;
  if (gc) {
    box.classList.add('snpgroup');
    box.style.borderColor = fade(gc, 0.45);
    head.style.boxShadow = 'inset 0 0 0 2px ' + fade(gc, 0.45);
  }
  const wins = x.kind === 's' ? (snpRec(x).windows || []).length : 0;
  const count = el('span', 'rowcount', tabs.length + 't' + (wins ? '/' + wins + 'w' : ''));
  const actions = el('span', 'actions');
  actions.append(iconBtn('restore', tx('snap_open_this_snapshot'), () => snpAskOpen(x)),
    iconBtn('close', tx('snap_remove_this_snapshot'), () => snpDrop(x)));
  // a group's snapshot has no site icons, as a closed group in Recently closed has none (#130)
  const pv = x.kind === 'g' || open ? '' : previewBox(tabs.map((t) => (t.group ? { group: t.group } : { url: t.url, title: t.title })));
  // the count at the end, as other rows have it, before the buttons
  headLayout(head, open, name, [el('span', 'spacer'), pv, count, actions]);
  if (gc && !short) {
    const dot = el('span', 'dot');
    dot.style.color = gc;
    head.querySelector('.wmain').prepend(dot);
  }
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = (e) => { e.stopPropagation(); toggle(); };
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, snpMenu(x));
  // a window's snapshot: its number and colour, as the window has them (windowMark)
  if (x.kind === 'w' && !short) callHooks('closedWinHead', x.key, head, box);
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
  const name = el('span', 'name');
  name.append(el('span', 'wn', snpLabel(x)));
  headLayout(head, open, name, [el('span', 'rowcount', txp('snap_n_snapshots', list.length))]);
  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = (e) => { e.stopPropagation(); toggle(); };
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  if (x.kind === 'w') callHooks('closedWinHead', x.key, head, box);
  box.append(head);
  if (open) {
    const inner = el('div', 'inner');
    for (const s of list) inner.append(snpRow(s, true));
    box.append(inner);
  }
  return box;
}

// the snapshots of one kind ('w' / 'g' / 's'), several of the same one together
function snpRender(kind) {
  const items = new Map();
  for (const x of snpList) {
    if (x.kind !== kind) continue;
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
async function snpClearKind(kind) {
  const ids = snpList.filter((x) => x.kind === kind).map((x) => x.id);
  if (!ids.length) { note(tx('snap_none')); return; }
  if (!(await ask(txp('snap_clear_all_ask', ids.length), { ok: tx('closed_clear'), danger: true }))) return;
  await send({ type: 'snapDelete', ids });
  note(tx('snap_cleared'));
}

// 1.5.62: no list of their own. Under Windows, Groups and Sessions of Recently closed, after the
// closed ones, a thin "Snapshots" heading and the snapshots of that kind (the list's count stays
// its own). Shown while snapshots are on, or while some are kept, to be cleared.
const SNP_OF = { windows: 'w', groups: 'g', sessions: 's' };
const snpShown = () => settings.snapOn !== false || snpList.length > 0;
const snpOf = (key) => (SNP_OF[key] && snpShown() ? snpList.filter((x) => x.kind === SNP_OF[key]) : []);
function snpHead() {
  const h = el('div', 'sechead snphead', tx('snap_snapshots'));
  h.title = tx('snap_section_tip');
  return h;
}
hook('closedExtra', (key) => snpOf(key).length);
hook('closedTail', (key) => (snpOf(key).length ? [snpHead(), ...snpRender(SNP_OF[key])] : []));
hook('closedFoundTail', (key) => {
  const found = snpOf(key).map((x) => [x, savedFound(snpTabs(x), snpName(x))]).filter(([, f]) => f.length).map(([x, f]) => snpRow(x, false, f));
  return found.length ? [snpHead(), ...found] : [];
});
hook('closedMenuTail', (key) => {
  if (!snpShown()) return [];
  const kind = SNP_OF[key];
  const mine = kind ? snpList.filter((x) => x.kind === kind).length : 0;
  return [null, ...(kind ? [[tx('snap_clear_these'), () => snpClearKind(kind), null, 'trash', !mine]] : []),
    [tx('snap_clear_all_snapshots'), snpClearAll, null, 'trash', !snpList.length]];
});
