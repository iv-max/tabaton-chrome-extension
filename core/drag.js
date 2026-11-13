// drag and drop: what can land where, the drop line, and the moves themselves

function clearZone(node) { node.classList.remove('z-into', 'z-merge'); mergeLabel.hidden = true; }

// Chrome refuses tab edits while a drag is still finishing, so retry briefly
async function tabOp(fn, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try { return await fn(); }
    catch (e) {
      last = e;
      const msg = (e && e.message) || '';
      if (/no tab with id|no group with id|invalid tab/i.test(msg)) throw e;
      await new Promise((r) => setTimeout(r, 120 * (i + 1)));
    }
  }
  throw last;
}

// what is being dragged right now: { ids } for tabs, { uid } for a group
let drag = null;
let renderWaiting = false;

function startDrag(e, d) {
  drag = d;
  e.dataTransfer.effectAllowed = 'move';
  // a tab, group or window is carried as a card of its own (Chrome's picture of it is left out)
  if (d.ids || d.uid || d.win) liftCard(e, d);
  // the list may be redrawn under the drag (a folded header opening): the row the drag started
  // from is then gone from the page, so it tells us itself when the drag ends
  e.target.addEventListener('dragend', endDrag, { once: true });
  // windows and groups get the soft green hint, tabs keep the blue one
  document.body.classList.toggle('dragsoft', !!(d.uid || d.win));
}

function endDrag(e) {
  stopSpring();
  // let go where nothing changes (on itself, its own spot, outside the list, Esc): the card goes
  // back to its row and fades out there, instead of fading where the pointer was
  if (e && e.type === 'dragend' && card.src && e.dataTransfer && e.dataTransfer.dropEffect === 'none') settleCard(e);
  dropCard();
  if (!drag) return;
  drag = null;
  document.body.classList.remove('dragsoft');
  hideLine();
  for (const n of document.querySelectorAll('.z-into, .z-merge')) clearZone(n);
  for (const n of document.querySelectorAll('.held')) n.classList.remove('held');
  zoneOwner = null;
  mergeLabel.hidden = true;
  if (renderWaiting) { renderWaiting = false; render(); callHooks('refreshed'); }
}
document.addEventListener('dragend', endDrag, true);
document.addEventListener('drop', () => setTimeout(endDrag, 0), true);

// ---- the carried card: what is dragged lifts off the list, as on the Tabaton website: a little
// narrower, lighter, tilted, with a shadow under it, a little below the pointer so the place it
// would land shows; only its icon and name (and how many tabs, for several). The card is drawn
// once, out of sight, and handed to Chrome as the picture it carries: Chrome moves it with the
// pointer itself, as smoothly as its own picture, whatever the panel is busy with. ----

const card = { src: null, node: null, offX: 0, offY: 0, key: null };
// where the pointer was during the drag (Chrome does not always say where it was let go)
let dragAt = null;
document.addEventListener('dragover', (e) => { if (drag) dragAt = [e.clientX, e.clientY]; }, true);

function liftCard(e, d) {
  const src = e.currentTarget;
  if (!src || !src.getBoundingClientRect) return;
  dropCard();
  const r = src.getBoundingClientRect();
  const cs = getComputedStyle(src);
  const node = el('div', 'carried-card' + (d.uid ? ' group' : d.win ? ' window' : ''));
  const icon = src.querySelector(':scope > img, :scope > .dot');
  if (icon && !d.win) node.append(icon.cloneNode(true));
  const name = src.querySelector('.tname, .name');
  node.append(el('span', 'cname', name ? name.textContent : ''));
  if (d.ids && d.ids.length > 1) node.append(el('span', 'ccount', '+' + (d.ids.length - 1)));
  const bg = cs.backgroundColor;
  const solid = bg && bg !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(bg);
  node.style.setProperty('--card-bg', solid ? bg : 'var(--bg)');
  node.style.color = cs.color;
  const inset = Math.round(r.width * 0.05);
  const w = Math.round(r.width - inset * 2);
  node.style.width = w + 'px';
  node.style.height = Math.round(r.height) + 'px';
  // the picture: the card with room around it for its tilt and shadow; the pointer sits just
  // above it, where it was grabbed along the row
  const pic = el('div', 'dragpic');
  pic.append(node);
  document.body.append(pic);
  const pad = 30;
  const x = pad + Math.min(Math.max(e.clientX - r.left - inset, 8), w - 8);
  e.dataTransfer.setDragImage(pic, x, 2);
  setTimeout(() => pic.remove(), 0);
  card.src = src;
  card.node = node;
  // where the card sits against the pointer: Chrome draws the picture with the pointer at (x, 2)
  card.offX = x - pad;
  card.offY = 14 - 2;
  card.key = d.ids ? '.tab[data-tid="' + d.ids[0] + '"]' : d.uid ? '.gbox[data-uid="' + d.uid + '"] > .ghead' : '.winbox[data-win="' + d.win + '"] > .whead';
  dragAt = [e.clientX, e.clientY];
  src.classList.add('carried');
}

function dropCard() {
  if (card.src) card.src.classList.remove('carried');
  card.src = null;
  card.node = null;
}

// the card, let go where nothing changes, glides back onto its row (straightening as it goes) and
// fades out there: a quarter of a second, with a soft start and stop
function settleCard(e) {
  if (!card.node || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const row = card.src.isConnected ? card.src : document.querySelector(card.key);
  if (!row) return;
  const has = e.clientX || e.clientY;
  const [px, py] = has && e.clientX >= 0 && e.clientY >= 0 && e.clientX <= innerWidth && e.clientY <= innerHeight ? [e.clientX, e.clientY] : (dragAt || [0, 0]);
  const r = row.getBoundingClientRect();
  const w = parseFloat(card.node.style.width) || r.width;
  const from = { x: px - card.offX, y: py + card.offY };
  const to = { x: r.left + (r.width - w) / 2, y: r.top };
  const ghost = card.node.cloneNode(true);
  ghost.classList.add('cardback');
  ghost.style.left = from.x + 'px';
  ghost.style.top = from.y + 'px';
  document.body.append(ghost);
  const tilt = getComputedStyle(ghost).getPropertyValue('--card-tilt').trim() || '-1.5deg';
  const anim = ghost.animate([
    { transform: `translate(0, 0) rotate(${tilt})`, opacity: 1 },
    { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) rotate(0deg)`, opacity: 0.85, offset: 0.7 },
    { transform: `translate(${to.x - from.x}px, ${to.y - from.y}px) rotate(0deg)`, opacity: 0 }
  ], { duration: 260, easing: 'cubic-bezier(.45, 0, .55, 1)', fill: 'forwards' });
  anim.onfinish = () => ghost.remove();
  setTimeout(() => ghost.remove(), 600);
}

const dropLine = el('div', 'dropline');
dropLine.hidden = true;
document.body.append(dropLine);

// a window dropped on a header merges into it: the header fades and a label above it says so
// (above, not on it: on it the dragged window would cover the words)
const mergeLabel = el('div', 'mergelabel');
mergeLabel.hidden = true;
document.body.append(mergeLabel);
function showMerge(node, text) {
  const r = node.getBoundingClientRect();
  mergeLabel.textContent = text;
  mergeLabel.style.left = Math.round(r.left + r.width / 2) + 'px';
  mergeLabel.hidden = false;
  const h = mergeLabel.offsetHeight;
  // no room above (the header is at the top of the list): just below it instead
  const above = r.top - h - 6 > 0;
  mergeLabel.style.top = Math.round(above ? r.top - h / 2 - 6 : r.bottom + h / 2 + 6) + 'px';
}

// held over a folded window or group while dragging: an outline draws itself around the header
// (a second and a half, starting slowly, quickest in the middle, slowing down at the end), then it
// opens, so the drop can go to a spot inside it
const SPRING_MS = 1500;
const spring = { node: null, key: null, timer: 0, at: 0 };
// what is held over: a tab row is itself (moving to the next tab starts over), a header is its box
// (drawn again under the pointer, the same header carries on)
const springKey = (node) => {
  const row = node.closest('.tab[data-tid]');
  if (row) return 'tab:' + row.dataset.tid;
  const box = node.closest('[data-fold]');
  return box ? box.dataset.fold : null;
};
// the outline is an element of its own laid over the row (not one of the row's own layers), so a
// row that draws something there itself (the open tab: its background and frame) still shows it
function springRing(node, delay) {
  node.classList.add('springing');
  const ring = document.createElement('i');
  ring.className = 'springring';
  ring.setAttribute('aria-hidden', 'true');
  ring.style.setProperty('--spring-ms', SPRING_MS + 'ms');
  ring.style.setProperty('--spring-delay', delay + 'ms');
  node.append(ring);
}
function springOff(node) {
  if (!node) return;
  node.classList.remove('springing');
  for (const r of node.querySelectorAll(':scope > .springring')) r.remove();
}
function startSpring(node, open) {
  if (spring.node === node) return;
  const key = springKey(node);
  // the list was drawn again under the pointer: the same header, a new element; the outline
  // carries on where it was
  if (key && key === spring.key) {
    springOff(spring.node);
    spring.node = node;
    springRing(node, -(Date.now() - spring.at));
    return;
  }
  stopSpring();
  spring.node = node;
  spring.key = key;
  spring.at = Date.now();
  springRing(node, 0);
  spring.timer = setTimeout(() => { stopSpring(); open(); }, SPRING_MS);
}
function stopSpring() {
  clearTimeout(spring.timer);
  springOff(spring.node);
  spring.node = null;
  spring.key = null;
}

// neighbouring row or box, ignoring the invisible landing strips
function blockSibling(node, dir) {
  let s = dir < 0 ? node.previousElementSibling : node.nextElementSibling;
  while (s && s.classList.contains('dropstrip')) s = dir < 0 ? s.previousElementSibling : s.nextElementSibling;
  return s;
}
function isOnlyDragged(node) {
  return !!(node && drag && drag.ids && drag.ids.length === 1 && node.dataset && node.dataset.tid === String(drag.ids[0]));
}
function isWinBox(node, id) {
  return !!(node && node.dataset && node.dataset.win === String(id));
}
function isGroupBox(node, uid) {
  return !!(node && node.dataset && node.dataset.uid === uid);
}
function tabGroupOf(id) {
  const t = data.tabById[id];
  return t ? t.groupId : null;
}

// one dashed line, drawn in the middle of the gap between two rows
function showLine(block, zone) {
  const r = block.getBoundingClientRect();
  const sib = blockSibling(block, zone === 'before' ? -1 : 1);
  let y;
  if (zone === 'before') y = sib ? (sib.getBoundingClientRect().bottom + r.top) / 2 : r.top - 2;
  else y = sib ? (r.bottom + sib.getBoundingClientRect().top) / 2 : r.bottom + 2;
  dropLine.style.top = Math.round(y - 1.5) + 'px';
  dropLine.style.left = Math.round(r.left) + 'px';
  dropLine.style.width = Math.round(r.width) + 'px';
  dropLine.hidden = false;
}
function hideLine() { dropLine.hidden = true; }

// the drop target showing its line or frame now: only one shows at a time, so a list around a
// row (an open group's tab list, say) never stays lit while a row inside it shows its own line
let zoneOwner = null;

function dropTarget(node, cfg) {
  let zone = null;
  let framed = null;
  const clear = () => { if (framed) clearZone(framed); framed = null; hideLine(); };
  // a folded header that can open while something is held over it (or a tab that can pair up);
  // y: where the pointer is, from the top (0) to the bottom (1)
  const springy = (y) => drag && cfg.unfold && cfg.unfold(y);
  node.addEventListener('dragover', (e) => {
    const types = e.dataTransfer.types;
    const kind = types.includes('text/tab-ids') ? 'tabs'
      : types.includes('text/group-uid') ? 'group'
      : types.includes('text/win-id') ? 'win' : null;
    zone = null;
    const r = node.getBoundingClientRect();
    const y = (e.clientY - r.top) / r.height;
    if (kind && drag) {
      const mode = cfg.accepts(kind);
      if (mode === 'into') zone = 'into';
      else if (mode === 'split') zone = y < 0.5 ? 'before' : 'after';
      else if (mode === 'edges') zone = y < 0.3 ? 'before' : y > 0.7 ? 'after' : 'into';
      else if (mode === 'nest') zone = y < 0.25 ? 'before' : y > 0.75 ? 'after' : 'into';
      if (zone && cfg.skip && cfg.skip(zone)) zone = null;
    }
    clear();
    if (springy(y)) startSpring(node, cfg.unfoldNow);
    // moved off the part that holds (a tab's middle): the outline stops
    else if (spring.node === node) stopSpring();
    if (!zone) return;
    e.preventDefault();
    e.stopPropagation();
    e.dataTransfer.dropEffect = 'move';
    if (zoneOwner && zoneOwner !== clear) zoneOwner();
    zoneOwner = clear;
    const line = cfg.line ? cfg.line(zone) : (zone === 'into' ? null : [node, zone]);
    if (line) showLine(line[0], line[1]);
    else {
      framed = node;
      const text = cfg.label ? cfg.label(zone) : null;
      if (text) { node.classList.add('z-merge'); showMerge(node, text); }
      else node.classList.add('z-into');
    }
  });
  node.addEventListener('dragleave', (e) => {
    if (node.contains(e.relatedTarget)) return;
    // the line is shared: leaving, a target takes away only what it shows itself
    if (zoneOwner === clear) { clear(); zoneOwner = null; } else { if (framed) clearZone(framed); framed = null; }
    if (cfg.leave) cfg.leave();
    // left for good (not just drawn again): the outline stops
    if (spring.node === node && !(e.relatedTarget && e.relatedTarget.closest && springKey(e.relatedTarget) === spring.key)) stopSpring();
  });
  node.addEventListener('drop', (e) => {
    clear();
    stopSpring();
    // not ours: let it reach the area around (a tab row inside an open group, say)
    if (!zone) return;
    e.preventDefault();
    e.stopPropagation();
    const z = zone;
    const rawTabs = e.dataTransfer.getData('text/tab-ids');
    const uid = e.dataTransfer.getData('text/group-uid');
    const win = Number(e.dataTransfer.getData('text/win-id'));
    if (rawTabs && cfg.onTabs) {
      let ids = [];
      try { ids = JSON.parse(rawTabs); } catch (err) { return; }
      // once they landed, a feature may put back what the move undid (a split view)
      // before they move, a feature may free them first (a tab pulled out of a split view: Chrome
      // keeps a tab set right beside its other half in the pair)
      if (ids.length) {
        setTimeout(() => run(async () => {
          try {
            await Promise.all(callHooks('tabsDropping', ids));
            await tabOp(() => cfg.onTabs(ids, z));
          } finally { await Promise.all(callHooks('tabsDropped', ids)); }
        }), 60);
      }
    } else if (uid && cfg.onGroup) {
      setTimeout(() => run(() => tabOp(() => cfg.onGroup(uid, z))), 60);
    } else if (win && cfg.onWin) {
      // a merge asks first, so it is not retried behind the person's back
      setTimeout(() => run(() => cfg.onWin(win, z)), 60);
    }
  });
}

async function dropTabs(ids, target) {
  const g = target.live;
  const start = [];
  for (const id of ids) start.push(await chrome.tabs.get(id));
  if (start.every((t) => t.groupId === g.id)) return;

  // a tab that still belongs to another group travels badly between windows
  const leaving = start.filter((t) => t.groupId !== -1 && t.groupId !== g.id).map((t) => t.id);
  if (leaving.length) await tabOp(() => chrome.tabs.ungroup(leaving));

  const foreign = [];
  for (const id of ids) {
    const t = await chrome.tabs.get(id);
    if (t.windowId !== g.windowId) foreign.push(id);
  }
  if (foreign.length) await tabOp(() => chrome.tabs.move(foreign, { windowId: g.windowId, index: -1 }));
  await tabOp(() => chrome.tabs.group({ groupId: g.id, tabIds: ids }));
}

// dropped on the top or bottom edge of a group: land next to it, outside the group
async function moveTabsBesideGroup(ids, group, zone) {
  const winId = group.live.windowId;
  const start = [];
  for (const id of ids) start.push(await chrome.tabs.get(id));
  if (start.some((t) => t.pinned)) {
    throw new Error('Pinned tabs live in their own row and cannot be placed here.');
  }
  // leaving the group first, otherwise Chrome drags the tab back next to it
  const grouped = start.filter((t) => t.groupId !== -1).map((t) => t.id);
  if (grouped.length) await chrome.tabs.ungroup(grouped);

  // park them at the end of the target window first, so the index needs no shift correction
  await tabOp(() => chrome.tabs.move(ids, { windowId: winId, index: -1 }));

  const gTabs = (await chrome.tabs.query({ groupId: group.live.id })).sort((a, b) => a.index - b.index);
  if (!gTabs.length) return;
  const index = zone === 'before' ? gTabs[0].index : gTabs[gTabs.length - 1].index + 1;
  const parked = await chrome.tabs.get(ids[0]);
  if (zone === 'after' && parked.index === index) return; // already right under the group
  await tabOp(() => chrome.tabs.move(ids, { windowId: winId, index }));
}

// dropped on a window header: move there and take out of any group
async function moveTabsOutOfGroups(ids, winId) {
  const start = [];
  for (const id of ids) start.push(await chrome.tabs.get(id));
  if (start.some((t) => t.pinned)) {
    throw new Error('Pinned tabs live in their own row and cannot be placed here.');
  }
  const grouped = start.filter((t) => t.groupId !== -1).map((t) => t.id);
  if (grouped.length) await tabOp(() => chrome.tabs.ungroup(grouped));
  // always land at the bottom of that window
  await tabOp(() => chrome.tabs.move(ids, { windowId: winId, index: -1 }));
}

async function moveTabsNear(ids, target, zone) {
  if (ids.includes(target.id)) return;
  await keepNestSpots(ids, target, zone);
  const tgt = await chrome.tabs.get(target.id);
  const moving = [];
  for (const id of ids) moving.push(await chrome.tabs.get(id));
  if (moving.some((t) => t.pinned) !== tgt.pinned) {
    throw new Error('Pinned tabs live in their own row, they cannot be mixed with the rest.');
  }

  const foreign = moving.filter((t) => t.windowId !== tgt.windowId).map((t) => t.id);
  if (foreign.length) await tabOp(() => chrome.tabs.move(foreign, { windowId: tgt.windowId, index: -1 }));

  if (tgt.groupId !== -1) {
    // join the group first: Chrome refuses an index that would split a group
    await tabOp(() => chrome.tabs.group({ groupId: tgt.groupId, tabIds: ids }));
  } else {
    const grouped = [];
    for (const id of ids) { const t = await chrome.tabs.get(id); if (t.groupId !== -1) grouped.push(id); }
    if (grouped.length) await tabOp(() => chrome.tabs.ungroup(grouped));
    await tabOp(() => chrome.tabs.move(ids, { windowId: tgt.windowId, index: -1 }));
  }

  // the moved tabs usually sit after the target now; those Chrome put before it (a tab that sat
  // right above the group joins it at its start) leave their places empty first
  const fresh = await chrome.tabs.get(target.id);
  let index = zone === 'before' ? fresh.index : fresh.index + 1;
  for (const id of ids) if ((await chrome.tabs.get(id)).index < fresh.index) index--;
  await tabOp(() => chrome.tabs.move(ids, { windowId: tgt.windowId, index }));
}

// dropped on a window header: leave the parent group and land in that window
// a group dropped on a window header, or sent there from its menu:
// it leaves its parent group and lands at the bottom of that window
async function sendGroupToWindow(uid, winId) {
  const it = data.items[uid];
  if (!it || !it.live) throw new Error('Only open groups can be moved between windows.');
  if (data.parents[uid]) {
    delete data.parents[uid];
    await saveParents();
  }
  await chrome.tabGroups.move(it.live.id, { windowId: winId, index: -1 });
}

// a group dropped above or below a loose tab, in its own window or another: it goes right there
// as a whole and leaves the group it was nested in; moving to another window, the groups nested
// in it come along, right after it
async function moveGroupNear(uid, target, zone) {
  const it = data.items[uid];
  if (!it || !it.live) throw new Error('Only open groups can be placed between tabs.');
  const tgt = await chrome.tabs.get(target.id);
  if (tgt.pinned) throw new Error('Pinned tabs live in their own row; a group cannot go there.');
  if (tgt.groupId !== -1) return;
  const ofGroup = async (id) => (await chrome.tabs.query({ groupId: id })).sort((a, b) => a.index - b.index);
  const own = await ofGroup(it.live.id);
  if (!own.length) return;
  const same = own[0].windowId === tgt.windowId;
  let index = zone === 'before' ? tgt.index : tgt.index + 1;
  if (same && own[0].index < tgt.index) index -= own.length;
  await tabOp(() => chrome.tabGroups.move(it.live.id, same ? { index } : { windowId: tgt.windowId, index }));
  if (data.parents[uid]) {
    delete data.parents[uid];
    await saveParents();
  }
  if (same) return;
  let last = it.live.id;
  for (const k of Object.keys(data.parents).filter((k) => isDescendant(k, uid))) {
    const c = data.items[k];
    if (!c || !c.live || c.live.windowId === tgt.windowId) continue;
    const prev = await ofGroup(last);
    if (!prev.length) continue;
    await tabOp(() => chrome.tabGroups.move(c.live.id, { windowId: tgt.windowId, index: prev[prev.length - 1].index + 1 }));
    last = c.live.id;
  }
}

// a group dropped on an open group's header (its middle): inside it, at the top of its list,
// after the groups already nested there
const nestTop = (uid, parent) => nestAtSlot(uid, parent, 0, 'last');

// a group put inside an open group, right above or below one of the rows drawn there: a tab (or a
// split view pair), or a group nested there already
function nestNear(uid, parent, node, zone) {
  if (node.classList.contains('gbox')) {
    const kid = data.items[node.dataset.uid];
    return kid ? dropGroup(uid, kid, zone) : null;
  }
  const ids = [...(node.dataset.tid ? [node] : node.querySelectorAll('[data-tid]'))].map((n) => Number(n.dataset.tid));
  const t = data.tabById[zone === 'before' ? ids[0] : ids[ids.length - 1]];
  return t ? nestBesideTab(uid, t, zone) : null;
}

// a group dropped above or below a tab of an open group: inside that group, right there. Above a
// tab it goes after the nested groups drawn above that tab, below a tab before the ones under it,
// so it lands exactly where the line was.
function nestBesideTab(uid, t, zone) {
  const parent = groupOfTab(t);
  if (!parent) return null;
  const i = parent.tabs.findIndex((x) => x.id === t.id);
  if (i < 0) return null;
  return zone === 'before' ? nestAtSlot(uid, parent, i, 'last') : nestAtSlot(uid, parent, i + 1, 'first');
}

const groupOfTab = (t) => (t.groupId === -1 ? null
  : Object.values(data.items).find((x) => x.live && x.live.id === t.groupId) || null);

// a group nested in an open group under the first `slot` of its tabs (0: above them all); where
// other nested groups share that spot, it goes first or last among them (in Chrome's order, which
// is how the panel orders them there). From another window it comes over to the parent's window.
async function nestAtSlot(uid, parent, slot, end) {
  const moving = data.items[uid];
  if (!moving || !moving.live || !parent.live || uid === parent.uid || isDescendant(parent.uid, uid)) return;
  const tabs = parent.tabs;
  const anchor = nestAnchor(parent.uid, tabs, slot);
  const kids = childGroupsOf(parent.uid, parent.live.windowId).filter((k) => k !== uid);
  const at = kids.filter((k) => nestSlot(k, tabs) === slot);
  const ref = at.length ? data.items[end === 'first' ? at[0] : at[at.length - 1]] : null;
  if (ref && ref.live) {
    await dropGroup(uid, ref, end === 'first' ? 'before' : 'after');
    note(`"${moving.title || 'no name'}" is now inside "${parent.title || 'no name'}".`);
  } else {
    await dropGroup(uid, parent, 'into');
  }
  // the parent may have just got its record (a brand-new group): its uid is the one now
  const p = data.parents[uid];
  if (!p) return;
  data.nestAt[uid] = { ...anchor, p };
  await saveParents();
  ui.expanded.add(p);
}

// nested groups keep their spots when tabs move by a drop: a group drawn right under the line goes
// under the tabs that land there, and one drawn under a tab that leaves stays where it was (under
// the tab that was above that one)
async function keepNestSpots(ids, target, zone) {
  const moved = new Set(ids);
  let changed = false;
  for (const [c, a] of Object.entries(data.nestAt || {})) {
    const parent = data.items[a.p];
    if (!parent || !parent.live || data.parents[c] !== a.p) continue;
    const tabs = parent.tabs;
    let s = nestSlot(c, tabs);
    if (s && moved.has(tabs[s - 1].id)) {
      while (s > 0 && moved.has(tabs[s - 1].id)) s--;
      data.nestAt[c] = nestAnchor(a.p, tabs, s);
      changed = true;
    }
    if (zone === 'after' && target.groupId === parent.live.id && s > 0 && tabs[s - 1].id === target.id) {
      const last = data.tabById[ids[ids.length - 1]];
      if (last) { data.nestAt[c] = { p: a.p, n: s + ids.length, id: last.id, url: tabUrl(last) }; changed = true; }
    }
  }
  if (changed) await saveParents();
}

async function dropGroup(dragUid, target, zone) {
  const moving = data.items[dragUid];
  if (!moving || dragUid === target.uid || isDescendant(target.uid, dragUid)) return;

  if (zone === 'into') {
    const parent = await storedGroup(target);
    const child = data.items[dragUid];
    if (child && child.live && parent.live && child.live.windowId !== parent.live.windowId) {
      await chrome.tabGroups.move(child.live.id, { windowId: parent.live.windowId, index: -1 });
    }
    if (!!child.live !== !!parent.live) {
      throw new Error('An open group can only go inside an open group, and a closed one inside a closed one.');
    }
    data.parents[dragUid] = parent.uid;
    delete data.nestAt[dragUid];
    await saveParents();
    // open the parent, otherwise the nested group seems to vanish inside it
    ui.expanded.add(parent.uid);
    if (parent.live) await chrome.tabGroups.update(parent.live.id, { collapsed: false }).catch(() => {});
    note(`"${child.title || 'no name'}" is now inside "${parent.title || 'no name'}".`);
    return;
  }

  // reordering means moving the group inside Chrome itself
  const a = moving.live, b = target.live;
  if (!a || !b || !moving.tabs.length || !target.tabs.length) {
    throw new Error('Closed groups keep the order Chrome gives them.');
  }
  const tFirst = target.tabs[0].index;
  const tLast = target.tabs[target.tabs.length - 1].index;
  const props = { index: zone === 'before' ? tFirst : tLast + 1 };
  if (a.windowId !== b.windowId) props.windowId = b.windowId;
  else if (moving.tabs[0].index < tFirst) props.index -= moving.tabs.length;
  await chrome.tabGroups.move(a.id, props);

  // it joins the target's parent (or none), at the target's spot among the parent's tabs
  const tp = data.parents[target.uid];
  if (tp) data.parents[dragUid] = tp; else delete data.parents[dragUid];
  const pt = tp && data.items[tp];
  if (pt) data.nestAt[dragUid] = nestAnchor(tp, pt.tabs, nestSlot(target.uid, pt.tabs));
  else delete data.nestAt[dragUid];
  await saveParents();
}
