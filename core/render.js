// drawing the list: windows, groups, tabs, closed sections

// a slider held with the mouse must not be rebuilt under the pointer, or the drag is lost:
// while one is held, a redraw waits until it is let go
const hold = { on: false, waiting: false };
document.addEventListener('pointerdown', (e) => {
  if (e.target.matches && e.target.matches('#list input[type=range]')) hold.on = true;
}, true);
function letGo() {
  if (!hold.on) return;
  hold.on = false;
  if (hold.waiting) { hold.waiting = false; render(); }
}
document.addEventListener('pointerup', letGo, true);
document.addEventListener('pointercancel', letGo, true);
window.addEventListener('blur', letGo);

// tabs that have just opened slide in. The list is rebuilt on every change, and a new tab brings
// several changes within its first moments (loading, its name, its icon), so the moment a tab was
// first drawn is kept: a row rebuilt in the middle of its entrance carries on from where it was.
const ENTER_MS = 220;
const enter = { known: null, at: new Map() };
function markEntering(list) {
  const now = performance.now();
  const ids = new Set(rendered);
  const fresh = enter.known ? rendered.filter((id) => !enter.known.has(id)) : [];
  // many at once (a window restored, a search cleared, the first draw) come in as they are
  if (fresh.length <= 6 && !ui.query && !reducedMotion.matches) for (const id of fresh) enter.at.set(id, now);
  enter.known = ids;
  for (const [id, at] of enter.at) {
    if (now - at >= ENTER_MS || !ids.has(id)) { enter.at.delete(id); continue; }
    const row = list.querySelector(`.tab[data-tid="${id}"]`);
    if (!row) continue;
    row.style.setProperty('--enter-at', -Math.round(now - at) + 'ms');
    row.classList.add('enter');
    row.addEventListener('animationend', () => row.classList.remove('enter'), { once: true });
  }
}

function render() {
  if (!data) return;
  if (hold.on) { hold.waiting = true; return; }
  rendered = [];
  renderedWin.clear();
  renderedActive.clear();
  const list = $('list');
  const nodes = [];

  // a feature's own view, while one is open (bookmarks, sound)
  const view = callHooks('view').find(Boolean);
  if (view) {
    nodes.push(...view);
  } else if (ui.query) {
    nodes.push(...renderFound());
  } else {
    if (ui.show !== 'closed') {
      for (const w of data.windows) {
        if (ui.show === 'current' && !w.current) continue;
        nodes.push(renderWindow(w));
      }
    }
    if (ui.show !== 'current') {
      if (ui.show !== 'closed') nodes.push(el('hr', 'secsep'));
      nodes.push(...renderClosedArea());
    }
  }

  const folds = foldPlan(list, nodes);
  list.replaceChildren(...nodes);
  foldPlay(folds);
  if (!nodes.length) list.append(el('div', 'empty', tx('panel_nothing_found')));
  if (!view) markEntering(list); else enter.known = null;

  paintFoot();
  callHooks('rendered');

  // the bar for what is picked: tabs, or what a feature's view has picked (bookmarks)
  const own = callHooks('selection').find(Boolean);
  const picked = own ? own.size : sel.size;
  $('bar').hidden = picked === 0;
  $('barText').textContent = own ? own.label : txp('panel_picked_tabs', picked);
  $('barGroup').textContent = own ? own.openLabel : tx('panel_add_to_new_group');
  $('barWindow').hidden = !!own;
  $('barCloseText').textContent = own ? own.delLabel : tx('panel_close');
  $('barClose').classList.toggle('danger', !!(own && own.danger));
}

// a plain heading between search results
function sectionHead(text) {
  return el('div', 'sechead', text);
}

// window and section headers: chevron, then the name; counters, preview and buttons follow it
// and drop to their own line when the name does not leave room
function headLayout(head, open, nameEl, tail, noArrow) {
  const main = el('span', 'wmain');
  const rest = el('span', 'wtail');
  rest.append(...tail);
  main.append(nameEl, rest);
  const chev = chevron(open);
  // nothing to fold: the arrow's place stays, so the name lines up with the others
  if (noArrow) chev.classList.add('none');
  head.append(chev, main);
}

// ---- an open window: its header, then (when open) its tabs and groups in Chrome's order ----

function renderWindow(w) {
  const key = 'w:' + w.id;
  const open = ui.expanded.has(key);
  const box = el('div', 'wbox winbox' + (open ? ' open' : ''));
  box.dataset.win = String(w.id);
  if (w.wuid) box.dataset.wuid = w.wuid;
  box.dataset.fold = key;
  const head = el('div', 'row whead' + (w.current ? ' current' : ''));
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  if (w.label) head.title = w.label;

  const preview = open ? '' : previewBox(w.seq.map((e) => (e.type === 'tab'
    ? { url: e.tab.url, title: tabTitle(e.tab) }
    : { group: data.items[e.uid] || { title: '', color: 'grey' } })));
  headLayout(head, open, squashed(el('span', 'name', windowName(w))), [
    countSpan('w', w.id, [w.groupCount, w.tabCount]),
    w.audible ? soundIcon(tx('panel_something_is_playing_in_this_window')) : '',
    el('span', 'spacer'), preview, windowActions(w, open)]);

  const toggle = () => { open ? ui.expanded.delete(key) : ui.expanded.add(key); render(); };
  head.onclick = toggle;
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, windowMenu(w));
  windowHeadDrag(head, box, w);
  callHooks('winHead', w, head, box);
  box.append(head);
  if (open) box.append(windowBody(w));
  return box;
}

function windowActions(w, open) {
  const actions = el('span', 'actions');
  // the dot goes to the window whether it is folded here or not
  actions.append(textBtn('act dotbtn', '●', tx('panel_go_to_this_window'), () => run(() => chrome.windows.update(w.id, { focused: true }))));
  if (open) {
    actions.append(
      iconBtn('collapse', tx('panel_collapse_every_group_here'), () => setGroupsCollapsed(w, true)),
      iconBtn('expand', tx('panel_expand_every_group_here'), () => setGroupsCollapsed(w, false))
    );
  }
  actions.append(
    favBtn('w', w.wuid) || '',
    iconBtn('sleep', tx('panel_sleep_this_window_unload_its_tabs'), () => sleepWindow(w)),
    textBtn('act', '+', tx('panel_new_tab_in_this_window'), () => run(() => chrome.tabs.create({ windowId: w.id }))),
    textBtn('more', '⋯', tx('panel_window_menu'), (e) => openMenu(e, windowMenu(w))),
    iconBtn('close', tx('panel_close_window'), () => closeWindow(w))
  );
  return actions;
}

// a window header can be dragged to reorder or merge windows,
// and takes tabs and groups, which land at the bottom of the window
function windowHeadDrag(head, box, w) {
  head.draggable = true;
  head.addEventListener('dragstart', (e) => {
    e.dataTransfer.setData('text/win-id', String(w.id));
    startDrag(e, { win: w.id });
  });
  dropTarget(head, {
    accepts: (kind) => {
      if (kind === 'win') return drag.win === w.id ? null : 'nest';
      if (kind === 'group') {
        const g = data.items[drag.uid];
        if (!g || !g.live) return null;
      }
      return 'into';
    },
    skip: (zone) => drag.win && zone !== 'into' &&
      isWinBox(blockSibling(box, zone === 'before' ? -1 : 1), drag.win),
    line: (zone) => (zone === 'into' ? null : [box, zone]),
    label: () => (drag && drag.win ? tx('panel_merge_into', windowName(w)) : null),
    // folded: held here, it opens after a moment (not for the window being dragged itself)
    unfold: () => !box.classList.contains('open') && drag.win !== w.id,
    unfoldNow: () => { ui.expanded.add('w:' + w.id); render(); },
    onTabs: (ids) => moveTabsOutOfGroups(ids, w.id),
    onGroup: (uid) => sendGroupToWindow(uid, w.id),
    onWin: (id, zone) => (zone === 'into' ? mergeWindow(id, w) : reorderWindow(id, w.id, zone))
  });
}

// two neighbouring tabs a feature draws as one row (a split view), or null
function tabPair(a, b, ctx) {
  return b ? callHooks('tabPair', a, b, ctx).find(Boolean) || null : null;
}

function windowBody(w) {
  const inner = el('div', 'inner');
  for (let i = 0; i < w.seq.length; i++) {
    const e = w.seq[i];
    if (e.type === 'tab') {
      const next = w.seq[i + 1];
      const pair = tabPair(e.tab, next && next.type === 'tab' ? next.tab : null, { live: true });
      if (pair) { inner.append(pair); i++; } else inner.append(renderTab(e.tab, { live: true }));
    } else if (!nestedUnder(e.uid, w.id)) {
      const it = data.items[e.uid];
      const gEl = renderGroup(it, { winId: w.id });
      inner.append(gEl, afterGroupStrip(it, gEl));
    }
  }
  if (!w.seq.length) inner.append(el('div', 'empty', tx('panel_this_window_is_empty')));
  return inner;
}

// a thin always-present landing strip right under a group
// a thin always-present landing strip right under a group: "put it right below this group"
function afterGroupStrip(it, gEl) {
  const strip = el('div', 'dropstrip');
  dropTarget(strip, {
    accepts: (kind) => {
      if (!it.live || !drag) return null;
      if (kind === 'win') return drag.win && drag.win !== it.live.windowId ? 'into' : null;
      const next = blockSibling(strip, 1);
      if (kind === 'tabs') return isOnlyDragged(next) ? null : 'into';
      if (kind !== 'group' || !drag.uid || drag.uid === it.uid || isDescendant(it.uid, drag.uid)) return null;
      const dragged = data.items[drag.uid];
      if (!dragged || !dragged.live) return null;
      // already right below this group, and not nested: nothing would change
      if (isGroupBox(next, drag.uid) && !data.parents[drag.uid]) return null;
      return 'into';
    },
    line: () => [gEl, 'after'],
    onTabs: (ids) => moveTabsBesideGroup(ids, it, 'after'),
    onGroup: (uid) => dropGroup(uid, it, 'after'),
    onWin: (id) => insertWindowAt(id, { group: it }, 'after')
  });
  return strip;
}

// ---- a group: its header, then (when open) its subgroups and tabs ----

function renderGroup(it, opts) {
  const flat = !!opts.flat;
  const open = ui.expanded.has(it.uid) || !!ui.query;
  const color = groupColor(it.color);
  const box = el('div', 'gbox' + (open ? ' open' : '') + (it.live ? '' : ' closedbox'));
  box.dataset.uid = it.uid;
  box.dataset.fold = it.uid;
  box.style.setProperty('--gc', it.live ? color : fade(color, 0.45));
  box.append(groupHead(it, box, { flat, open, color, winId: opts.winId }));
  if (open) box.append(groupBody(it, { flat, color, winId: opts.winId }));
  return box;
}

function groupHead(it, box, { flat, open, color, winId }) {
  const closed = !it.live;
  const head = el('div', 'row ghead' + (closed ? ' closed' : (needsDarkText(color) ? ' dark' : '')));
  head.tabIndex = 0;
  head.setAttribute('aria-expanded', String(open));
  if (closed) head.style.boxShadow = 'inset 0 0 0 2px ' + fade(color, 0.45);
  else head.style.background = color;

  const dot = el('span', 'dot');
  dot.style.color = color;
  head.append(chevron(open), dot, groupText(it, flat));
  if (it.live && it.tabs.some((t) => t.audible)) head.append(soundIcon(tx('panel_something_is_playing_in_this_group')));
  if (it.live && it.live.shared) {
    const badge = el('span', 'badge', 'shared');
    badge.title = tx('panel_shared_group_everyone_it_is_shared');
    head.append(badge);
  }
  head.append(groupCounter(it, flat, winId), groupActions(it, open));
  head.title = closed
    ? (it.title ? it.title + '\n' : '') + tx('panel_last_seen_open', new Date(it.lastSeen).toLocaleString()) + '\n\n' + CHROME_HINT
    : it.title || '';

  const toggle = () => {
    open ? ui.expanded.delete(it.uid) : ui.expanded.add(it.uid);
    render();
    if (it.live) chrome.tabGroups.update(it.live.id, { collapsed: open }).catch(() => {});
  };
  head.onclick = toggle;
  head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  head.oncontextmenu = (e) => openMenu(e, groupMenu(it), it.live ? menuEditor(it) : null);
  groupHeadDrag(head, box, it, flat);
  // a feature may pick closed groups (Cmd / Ctrl + click) instead of folding them
  if (closed) callHooks('closedHead', head, 'groups', it.uid);
  return head;
}

// the name, and in search results where the group lives
function groupText(it, flat) {
  const text = el('span', 'text');
  text.append(highlighted('name', it.title || tx('panel_no_name_paren')));
  if (flat) {
    const where = it.live
      ? windowName(data.windows.find((w) => w.id === it.live.windowId) || { num: '?' })
      : tx('panel_found_closed');
    const p = pathOf(it.uid);
    text.append(el('span', 'path', p ? tx('panel_found_inside', where, p) : where));
  }
  return text;
}

function groupCounter(it, flat, winId) {
  const subs = flat ? 0 : (it.live ? childGroupsOf(it.uid, winId).length : closedChildren(it.uid).length);
  const sub = subs ? ', ' + subs + ' sub' : '';
  return it.live
    ? countSpan('g', it.live.id, [null, it.tabs.length], sub)
    : el('span', 'rowcount', counterBase([null, it.tabs.length]) + sub);
}

function groupActions(it, open) {
  const actions = el('span', 'actions');
  const star = isTmp(it.uid) ? null : favBtn('g', it.uid);
  if (it.live) {
    if (star) actions.append(star);
    actions.append(iconBtn('sleep', tx('panel_sleep_this_group_unload_its_tabs'), () => sleepTabs(it.tabs.map((x) => x.id))));
    actions.append(textBtn('act dotbtn', '●', tx('panel_go_to_this_group_in_chrome'), () => run(() => focusGroup(it))));
    actions.append(textBtn('act', '+', tx('panel_new_tab_in_this_group'), () => run(() => newTabInGroup(it))));
  }
  actions.append(textBtn('more', '⋯', tx('panel_group_menu'), (e) => openMenu(e, groupMenu(it), it.live ? menuEditor(it) : null)));
  if (!it.live) actions.append(closedX('g', it.uid, tx('panel_remove_from_this_list'), () => forgetClosedGroup(it)));
  // a closed group: ↺ opens a copy, here or in a new window (Chrome keeps the original saved)
  if (!it.live) actions.prepend(iconBtn('restore', tx('panel_open_a_copy_of_this_group_2'), () => askOpenGroupCopy(it)));
  if (!it.live && star) actions.prepend(star);
  return actions;
}

// a group header can be dragged, and takes tabs (into it or beside it) and other groups
function groupHeadDrag(head, box, it, flat) {
  if (!flat && !isTmp(it.uid)) {
    head.draggable = true;
    head.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/group-uid', it.uid);
      startDrag(e, { uid: it.uid });
    });
  }
  dropTarget(head, {
    accepts: (kind) => {
      if (kind === 'tabs') return it.live ? 'edges' : null;
      // a whole window: the middle merges into this group, the edges put it beside the group
      if (kind === 'win') return !flat && it.live && drag && drag.win && drag.win !== it.live.windowId ? 'edges' : null;
      if (kind !== 'group' || flat || !drag || !drag.uid) return null;
      if (drag.uid === it.uid || isDescendant(it.uid, drag.uid)) return null;
      // an open group can only go into an open group, a closed one into a closed one:
      // an open group cannot be drawn inside a closed one, so the move would look lost
      const dragged = data.items[drag.uid];
      if (!dragged || !!dragged.live !== !!it.live) return null;
      return it.live ? 'nest' : 'into';
    },
    skip: (zone) => {
      if (drag && drag.uid) {
        if (zone === 'into') return data.parents[drag.uid] === it.uid;
        // dropping right next to where the group already is changes nothing
        return isGroupBox(blockSibling(box, zone === 'before' ? -1 : 1), drag.uid);
      }
      if (drag && drag.ids) {
        if (zone === 'into') return !!it.live && drag.ids.every((id) => tabGroupOf(id) === it.live.id);
        return isOnlyDragged(blockSibling(box, zone === 'before' ? -1 : 1));
      }
      return false;
    },
    line: (zone) => (zone === 'into' ? null : [box, zone]),
    label: () => (drag && drag.win ? tx('panel_merge_into_group', gname(it)) : null),
    // folded: held here, it opens after a moment (not the group being dragged itself)
    unfold: () => !!it.live && !box.classList.contains('open') && drag.uid !== it.uid,
    unfoldNow: () => {
      ui.expanded.add(it.uid);
      render();
      chrome.tabGroups.update(it.live.id, { collapsed: false }).catch(() => {});
    },
    onTabs: (ids, zone) => (zone === 'into' ? dropTabs(ids, it) : moveTabsBesideGroup(ids, it, zone)),
    onGroup: (uid, zone) => (zone === 'into' && it.live ? nestTop(uid, it) : dropGroup(uid, it, zone)),
    onWin: (id, zone) => (zone === 'into' ? mergeWindowIntoGroup(id, it) : insertWindowAt(id, { group: it }, zone))
  });
}

function groupBody(it, { flat, color, winId }) {
  const inner = el('div', 'inner');
  // the groups nested here, each at its own spot among the tabs (in Chrome's order where several
  // share one)
  const kids = flat ? [] : (it.live ? childGroupsOf(it.uid, winId) : closedChildren(it.uid))
    .map((c) => ({ c, s: nestSlot(c, it.tabs) })).sort((a, b) => a.s - b.s);
  let k = 0;
  const kidsUpTo = (i) => { for (; k < kids.length && kids[k].s <= i; k++) inner.append(renderGroup(data.items[kids[k].c], { winId })); };
  for (let i = 0; i < it.tabs.length; i++) {
    kidsUpTo(i);
    const ctx = { live: !!it.live, group: it };
    const pair = it.live ? tabPair(it.tabs[i], it.tabs[i + 1], ctx) : null;
    if (pair) { inner.append(pair); i++; } else inner.append(renderTab(it.tabs[i], ctx));
  }
  kidsUpTo(Infinity);
  if (!it.tabs.length) inner.append(el('div', 'empty', tx('panel_no_tabs')));
  const wash = groupWash(color, !!it.live);
  if (wash) inner.style.background = wash;
  let spot = [null, null];
  // a group carried over the open list goes inside at the spot the line shows: the tabs and the
  // nested groups' headers take it above or below themselves; in the room around them (its top
  // and bottom edge, the gaps beside nested groups) it goes to the nearest gap
  dropTarget(inner, {
    accepts: (kind) => {
      if (kind !== 'group' || !it.live || !drag || !drag.uid) return null;
      if (drag.uid === it.uid || isDescendant(it.uid, drag.uid)) return null;
      const dragged = data.items[drag.uid];
      return dragged && dragged.live ? 'split' : null;
    },
    // right beside where it already is: nothing would change (the spot is kept as it was shown:
    // by the time the drop is carried out, the list may have been drawn again)
    skip: () => {
      spot = roomSpot(inner);
      const [node, zone] = spot;
      return !node || isGroupBox(node, drag.uid) || isGroupBox(blockSibling(node, zone === 'before' ? -1 : 1), drag.uid);
    },
    line: () => spot,
    onGroup: (uid) => (spot[0] ? nestNear(uid, it, spot[0], spot[1]) : nestTop(uid, it))
  });
  return inner;
}

// the gap of an open group's list nearest to the pointer: [row or nested group, 'before' | 'after']
function roomSpot(inner) {
  const rows = [...inner.children].filter((n) => !n.classList.contains('dropstrip') && !n.classList.contains('empty'));
  if (!rows.length) return [null, null];
  const y = dragAt ? dragAt[1] : 0;
  for (const n of rows) {
    const r = n.getBoundingClientRect();
    if (y < r.top + r.height / 2) return [n, 'before'];
  }
  return [rows[rows.length - 1], 'after'];
}

// Settings › Active tab › Add pulsation › Text: the open tab's name, letter by letter, so a wave
// can run along it like a magnifier (only that one row, only while this pulse is on; a name with
// a search hit in it keeps the whole-name pulse). The first 60 letters are enough: the rest fades.
const WAVE_LETTERS = 60;
function waveLetters(name) {
  if (!name) return;
  const box = name.querySelector(':scope > .ti') || name;
  if (box.children.length || !box.textContent) return;
  const chars = [...box.textContent];
  box.textContent = '';
  chars.slice(0, WAVE_LETTERS).forEach((c, i) => {
    const s = el('span', 'wl', c);
    s.style.setProperty('--i', String(i));
    box.append(s);
  });
  if (chars.length > WAVE_LETTERS) box.append(chars.slice(WAVE_LETTERS).join(''));
  name.classList.add('wave');
}

// what lies under a group's tabs comes from Settings (colours), when they are part of this build
function groupWash(color, live) {
  return callHooks('groupWash', color, live).filter(Boolean).join(', ');
}

// ---- a tab row ----

function renderTab(t, ctx) {
  const row = tabRowBase(t, ctx);
  if (!ctx.live) return lockTab(row, t);

  if (t.active) {
    row.classList.add('active');
    if (document.body.classList.contains('pulsetext')) waveLetters(row.querySelector('.tname'));
  }
  if (sel.has(t.id)) row.classList.add('selected');
  rendered.push(t.id);
  renderedWin.set(t.id, t.windowId);
  if (t.active) renderedActive.set(t.windowId, t.id);

  // the buttons and the memory share one slot before the status marks:
  // on hover the number hides and the buttons take its place, so 💤 / ✎ never move
  const firstMark = row.querySelector('.state, .renamed');
  for (const part of [...callHooks('tabMarks', t), tabButtons(t), ...callHooks('tabTail', t)]) {
    if (!part) continue;
    if (firstMark) row.insertBefore(part, firstMark); else row.append(part);
  }
  // at the end of the row, after the marks: what a feature keeps in sight (a full tab)
  for (const n of callHooks('tabEnd', t)) if (n) row.append(n);
  // and the very right edge, last of all: it never moves when the buttons take the memory's
  // place on hover (the zoom of the tab)
  for (const n of callHooks('tabRight', t)) if (n) row.append(n);
  tabDrag(row, t, ctx);
  const go = async () => {
    await chrome.tabs.update(t.id, { active: true });
    await chrome.windows.update(t.windowId, { focused: true });
  };
  row.onclick = (e) => tabClick(e, t, go);
  row.oncontextmenu = (e) => openMenu(e, tabMenu(t, ctx, go));
  return row;
}

// pin, icon, title with any search match, and the status marks
function tabRowBase(t, ctx) {
  const row = el('div', 'tab');
  row.dataset.tip = (tabTitle(t) || '') + '\n' + (t.url || '');
  row.title = row.dataset.tip;
  if (ctx.live) row.dataset.tid = String(t.id);
  else if (t.tuid) row.dataset.tuid = t.tuid;
  if (t.url) row.dataset.url = t.url;
  if (t.pinned) {
    const pin = el('span', 'pin', '📌');
    pin.title = tx('panel_pinned_tab');
    row.append(pin);
  }
  const img = el('img');
  img.src = favicon(t.url);
  img.alt = '';
  img.loading = 'lazy';
  row.append(img, highlighted('tname', tabTitle(t)));
  const hit = tabHit(t);
  // found inside the page, or only in the address: the row itself pulses
  if (hit && (hit.content || !hit.title)) row.classList.add('hitframe');
  if (!ctx.live) return row;

  const mark = (cls, text, title) => { const m = el('span', cls, text); m.title = title; row.append(m); };
  if (t.discarded) {
    row.classList.add('discarded');
    // asleep: 💤 at the right end (the space left of the icon stays for the speaker, so a tab that
    // plays stands out)
    mark('state', '💤', tx('panel_unloaded_from_memory_chrome_will_load'));
  } else if (t.status === 'loading') mark('state', '•••', tx('panel_loading'));
  // playing: a speaker in the space left of the icon (in place of a pin), so the name stays put
  if (t.audible) {
    row.classList.add('playing');
    const sp = el('span', 'tabsound', '🔊');
    sp.title = tx('panel_playing_sound');
    row.prepend(sp);
  }
  if (data.renames[t.id]) row.append(el('span', 'renamed', '✎'));
  return row;
}

const copyLink = (t) => [tx('panel_copy_link'), () => navigator.clipboard.writeText(t.url || '')];

// a tab of a closed group: look, but open it from Chrome (or a copy of the group with ↺); how,
// is told under the pointer and by a click
// the star (favourites, a feature) for a tab ('t': the open tab, or a closed tab's record), a group
// ('g', uid) or a window ('w', wuid): first of the row's buttons, left of the moon; null without it
const favBtn = (kind, key) => (key ? callHooks('favBtn', kind, key).find(Boolean) || null : null);
// a feature keeps this one when a whole list is cleared (favourites)
const favKeep = (kind, key) => callHooks('favKeep', kind, key).some(Boolean);
// a feature holds this closed one in its list (favourites: its star is on): its × and "Remove from
// this list" do nothing but say why (quiet: only ask)
const favHeld = (kind, key, quiet) => callHooks('favHeld', kind, key, !!quiet).some(Boolean);
// the × of a closed tab ('t', its record), group ('g', uid) or window ('w', wuid): greyed while held
function closedX(kind, key, title, fn) {
  const b = iconBtn('close', title, fn);
  const go = b.onclick;
  b.onclick = (e) => { if (favHeld(kind, key)) { e.stopPropagation(); return; } go(e); };
  if (favHeld(kind, key, true)) { b.classList.add('favheld'); b.setAttribute('aria-disabled', 'true'); }
  return b;
}

// a tab of a closed group: a click opens just that tab here, as in a closed window or a session
// (what Chrome does with the group itself is told on the group's own header)
function lockTab(row, t) {
  row.classList.add('locked');
  row.addEventListener('click', (e) => { e.stopPropagation(); if (t.url) run(() => chrome.tabs.create({ url: t.url })); });
  row.oncontextmenu = (e) => openMenu(e, [copyLink(t)]);
  return row;
}

function tabButtons(t) {
  const acts = el('span', 'tabacts');
  // sleep sits first; when it is not available it stays, faded, so nothing shifts under the cursor
  const sleepBtn = iconBtn('sleep', tx('panel_sleep_unload_from_memory'), () => sleepTabs([t.id]));
  if (t.active || t.discarded) {
    sleepBtn.disabled = true;
    sleepBtn.classList.add('off');
    sleepBtn.title = t.discarded ? tx('panel_already_asleep') : tx('panel_chrome_keeps_the_tab_you_are');
  }
  acts.append(
    favBtn('t', t) || '',
    sleepBtn,
    iconBtn('duplicate', tx('panel_duplicate_tab'), () => chrome.tabs.duplicate(t.id)),
    iconBtn('reload', tx('panel_reload_tab'), () => chrome.tabs.reload(t.id)),
    iconBtn('close', tx('panel_close_tab'), () => chrome.tabs.remove(t.id))
  );
  return acts;
}

// the selected tabs travel together; a tab takes tabs dropped above or below it, and a loose tab
// (in any window) takes a whole group above or below it. ctx.ownDrop: a feature that draws the row
// (half of a split view) takes the drops itself.
function tabDrag(row, t, ctx = {}) {
  row.draggable = true;
  row.addEventListener('dragstart', (e) => {
    e.stopPropagation();
    let ids = sel.has(t.id) && sel.size > 1 ? [...sel] : [t.id];
    // a feature may send other tabs along (the other half of a split view)
    for (const more of callHooks('dragIds', ids)) if (more) ids = more;
    e.dataTransfer.setData('text/tab-ids', JSON.stringify(ids));
    startDrag(e, { ids });
  });
  if (ctx.ownDrop) return;
  // held over the middle of this tab for a moment, one tab may become one with it (a split view,
  // when a feature can make one): the row says so, and the whole row then takes the drop
  const held = () => !!(drag && drag.heldOn === t.id);
  dropTarget(row, {
    accepts: (kind) => {
      // a whole window from elsewhere lands at this spot (pinned tabs keep their own row)
      if (kind === 'win') return drag && drag.win && drag.win !== t.windowId && !t.pinned ? 'split' : null;
      // a group goes between loose tabs, or between the tabs of an open group (nested in it)
      if (kind === 'group') return tabTakesGroup(t) ? 'split' : null;
      if (kind !== 'tabs' || !drag || !drag.ids || drag.ids.includes(t.id)) return null;
      return held() ? 'into' : 'split';
    },
    // the dragged tab, or the dragged group, sitting right above or below: dropping there changes nothing
    skip: (zone) => {
      if (zone === 'into') return false;
      const sib = blockSibling(row, zone === 'before' ? -1 : 1);
      return isOnlyDragged(sib) || !!(drag && drag.uid && isGroupBox(sib, drag.uid) && groupStaysBeside(t));
    },
    unfold: (y) => !!(drag && drag.ids && y > 0.25 && y < 0.75 && !held() && callHooks('tabHold', t).some(Boolean)),
    unfoldNow: () => {
      if (!drag) return;
      drag.heldOn = t.id;
      // at once, without waiting for the pointer to move: the whole row takes it now
      hideLine();
      row.classList.add('held', 'z-into');
    },
    leave: () => { if (held()) drag.heldOn = null; row.classList.remove('held', 'z-into'); },
    onTabs: (ids, zone) => (zone === 'into' ? Promise.all(callHooks('tabsInto', ids, t)) : moveTabsNear(ids, t, zone)),
    onGroup: (uid, zone) => groupToTab(uid, t, zone),
    onWin: (id, zone) => (t.groupId !== -1 ? insertWindowInGroup(id, t, zone) : insertWindowAt(id, { tab: t }, zone))
  });
}

// a group carried over a tab: between loose tabs it goes right there, between the tabs of an open
// group it nests in that group right there (not into itself or a group inside it)
function tabTakesGroup(t) {
  const g = drag && drag.uid ? data.items[drag.uid] : null;
  if (!g || !g.live || t.pinned) return false;
  if (t.groupId === -1) return true;
  if (ui.query) return false;
  const p = groupOfTab(t);
  return !!p && p.uid !== g.uid && !isDescendant(p.uid, g.uid);
}
const groupToTab = (uid, t, zone) => (t.groupId === -1 ? moveGroupNear(uid, t, zone) : nestBesideTab(uid, t, zone));
// the dragged group, drawn right beside this tab, already sits in the same place (the same parent)
function groupStaysBeside(t) {
  const p = groupOfTab(t);
  return (data.parents[drag.uid] || null) === (p ? p.uid : null);
}

// a click opens the tab; Cmd or Ctrl picks it (or lets it go), Shift picks the run from the last
// tab clicked (or, with none in that window, from the window's open tab) to this one, in the order
// on screen and in this window only; Cmd or Ctrl with Shift adds the run to what is picked already
function tabClick(e, t, go) {
  if (e.ctrlKey || e.metaKey || e.shiftKey) callHooks('tabsPicked');
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey) {
    sel.has(t.id) ? sel.delete(t.id) : sel.add(t.id);
    lastTabClick = t.id;
    render();
    return;
  }
  if (e.shiftKey) {
    const from = renderedWin.get(lastTabClick) === t.windowId ? lastTabClick : renderedActive.get(t.windowId);
    const a = rendered.indexOf(from);
    const b = rendered.indexOf(t.id);
    if (!(e.ctrlKey || e.metaKey)) sel.clear();
    if (a >= 0 && b >= 0) {
      for (let i = Math.min(a, b); i <= Math.max(a, b); i++) if (renderedWin.get(rendered[i]) === t.windowId) sel.add(rendered[i]);
    } else sel.add(t.id);
    if (lastTabClick == null || renderedWin.get(lastTabClick) !== t.windowId) lastTabClick = from != null ? from : t.id;
    render();
    return;
  }
  sel.clear();
  lastTabClick = t.id;
  run(go);
}

// the right-click menu of a tab, or of all selected tabs
function tabMenu(t, ctx, go) {
  const ids = sel.has(t.id) && sel.size > 1 ? [...sel] : [t.id];
  const many = ids.length > 1;
  const items = [];
  if (!many) items.push([tx('panel_go_to_tab'), go]);
  items.push([many ? tx('panel_rename_first_of', ids.length) : tx('panel_rename_tab'), async () => {
    const name = await askText(tx('panel_new_tab_name'), tabTitle(t), { ok: tx('panel_rename') });
    if (name === null) return;
    await send({ type: 'renameTab', tabId: ids[0], title: name.trim() });
  }]);
  if (data.renames[t.id]) items.push([tx('panel_restore_original_name'), () => send({ type: 'renameTab', tabId: t.id, title: '' })]);
  items.push(null);
  if (!many) {
    items.push([tx('panel_duplicate_tab'), () => chrome.tabs.duplicate(t.id), null, 'duplicate']);
    items.push([tx('panel_reload_tab'), () => chrome.tabs.reload(t.id), null, 'reload']);
    for (const more of callHooks('tabMenu', t, ids)) items.push(...more);
    if (!t.discarded && !t.active) items.push([tx('panel_sleep_unload_from_memory'), () => sleepTabs([t.id]), null, 'sleep']);
  } else {
    items.push([txp('panel_reload_tabs', ids.length), async () => { for (const id of ids) await chrome.tabs.reload(id); }, null, 'reload']);
    for (const more of callHooks('tabMenu', t, ids)) items.push(...more);
    items.push([txp('panel_sleep_tabs', ids.length), () => sleepTabs(ids), null, 'sleep']);
  }
  items.push([t.pinned ? tx('panel_unpin') : tx('panel_pin'), async () => {
    for (const id of ids) await chrome.tabs.update(id, { pinned: !t.pinned });
  }, null, 'pin']);
  if (!many) items.push(copyLink(t));
  items.push(null);
  if (ctx.group) items.push([many ? tx('panel_remove_from_groups') : tx('panel_remove_from_group'), () => chrome.tabs.ungroup(ids)]);
  items.push([many ? txp('panel_put_tabs_in_a_new_group', ids.length) : tx('panel_put_in_a_new_group'), () => groupTabs(ids)]);
  // to another window (a window that holds them all already is left out), or to a new one
  const inWin = new Set(ids.map((id) => (data.tabById[id] || {}).windowId));
  const others = data.windows.filter((w) => !(inWin.size === 1 && inWin.has(w.id)));
  items.push([tx('panel_move_to'), null, [
    ...others.map((w) => [windowName(w), () => moveTabsToWindow(ids, w.id)]),
    ...(others.length ? [null] : []),
    [tx('panel_new_window'), () => moveTabsToWindow(ids, null)]]]);
  items.push(null);
  items.push([many ? txp('panel_delete_tabs', ids.length) : tx('panel_delete_tab'), () => chrome.tabs.remove(ids), null, 'trash']);
  return items;
}
