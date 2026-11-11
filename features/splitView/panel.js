// Split view: two tabs Chrome shows side by side are one row here, split in half: two icons and two
// names. The pointer on a half slides the divider towards the other one, which keeps its icon and a
// couple of letters; that half shows its name and its buttons. With no pointer on the row there are
// no buttons at all: only 💤 and, on a half that weighs too much, its blinking memory.
//
//   drag a half          the pair goes together (between windows, groups, spots)
//   ✋ first of a half's buttons: drag it to pull that one tab out (anywhere, also right above or
//                         below its own pair): the pair comes apart (a click on it, too)
//   ⇄ in the middle       the two halves change places
//   a tab onto a half     it takes that half's place; the tab that was there goes right under the pair
//   a tab held on a tab   the outline draws itself, the row splits, the right half lights up: drop,
//                         and the two are a split view
//
// What Chrome lets an extension do: reading the pairs since Chrome 140 (Tab.splitViewId); making a
// pair and taking it apart since Chrome 155 (tabs.createSplit, tabs.unsplit). Swapping the halves is
// a move of the two tabs, which works with the pairs Chrome has. Where Chrome is older, the parts it
// cannot do are simply not offered. Which half is on top or on the left (Chrome's "stacked" look) an
// extension cannot change or see.

const split = {
  // the tab pulled out by its ✋ (it travels alone; pulled, while it is carried), and the pairs
  // carried in the drag now
  single: null, pulled: null, carried: [],
  // what this Chrome lets an extension do with pairs (asked each time: cheap, and always current)
  get canCreate() { return typeof chrome.tabs.createSplit === 'function'; },
  get canUnsplit() { return typeof chrome.tabs.unsplit === 'function'; }
};
const NO_SPLIT = -1;
const splitIdOf = (t) => (t && typeof t.splitViewId === 'number' ? t.splitViewId : NO_SPLIT);
const inSplit = (t) => splitIdOf(t) !== NO_SPLIT;
const splitPaired = (a, b) => inSplit(a) && splitIdOf(a) === splitIdOf(b) && a.windowId === b.windowId && a.id !== b.id;

// the other half of a tab's pair, from what the list was drawn with
function splitMate(t) {
  if (!inSplit(t) || !data) return null;
  return Object.values(data.tabById).find((x) => x.id !== t.id && splitPaired(t, x)) || null;
}

// the pair in Chrome's order: left (first) and right
const splitOrdered = (a, b) => (a.index < b.index ? [a, b] : [b, a]);

// ---- drawing: one row, two halves ----

function splitRow(a, b, ctx) {
  const [l, r] = splitOrdered(a, b);
  const row = el('div', 'splitrow');
  row.dataset.split = String(splitIdOf(l));
  const halves = [l, r].map((t, i) => {
    const half = renderTab(t, { ...ctx, ownDrop: true });
    half.classList.add('half', i ? 'righthalf' : 'lefthalf');
    half.dataset.side = i ? 'r' : 'l';
    splitGrip(half, t);
    splitDrop(half, row, t, i ? l : r, i === 0);
    return half;
  });
  // the middle: a safe place between the halves; ⇄ there swaps them
  const mid = el('span', 'splitmid');
  const swap = el('button', 'splitswap');
  swap.type = 'button';
  swap.innerHTML = ICONS.splitSwap;
  swap.title = 'Swap the two halves';
  swap.setAttribute('aria-label', swap.title);
  swap.onclick = (e) => { e.stopPropagation(); run(() => splitSwap(l, r)); };
  mid.append(swap);
  mid.addEventListener('click', (e) => e.stopPropagation());
  // tabs carried over the middle go above or below the pair, like over the halves' edges
  dropTarget(mid, {
    accepts: (kind) => (kind === 'tabs' && drag && drag.ids && !(drag.ids.includes(l.id) && drag.ids.includes(r.id)) ? 'split' : null),
    line: (zone) => [row, zone],
    onTabs: (ids, zone) => splitBeside(ids, zone, l, r)
  });
  row.append(halves[0], mid, halves[1]);
  // which half the pointer is on: it keeps that side until it reaches the other half (the middle
  // keeps it too), so the divider never runs away from the pointer
  for (const h of halves) h.addEventListener('pointerenter', () => { row.dataset.on = h.dataset.side; });
  row.addEventListener('pointerleave', () => { delete row.dataset.on; });
  return row;
}

// ✋ first of the half's buttons, before the moon, a size larger than they are: dragged, it pulls this
// one tab out of the pair; pressed, it parts the pair
function splitGrip(half, t) {
  const acts = half.querySelector('.tabacts');
  if (!acts) return;
  const grip = el('button', 'act ico splitgrip');
  grip.type = 'button';
  grip.innerHTML = ICONS.splitGrip;
  grip.title = split.canUnsplit ? 'Drag to pull this tab out of the pair, or press to part the two' : 'Drag to pull this tab out of the pair';
  grip.setAttribute('aria-label', grip.title);
  grip.addEventListener('pointerdown', () => { split.single = t.id; });
  grip.onclick = (e) => {
    e.stopPropagation();
    split.single = null;
    if (split.canUnsplit) run(() => chrome.tabs.unsplit(splitIdOf(t)));
    else note('Drag ✋ to pull the tab out of the pair.');
  };
  acts.prepend(grip);
}
addEventListener('pointerup', () => { split.single = null; }, true);

// a half takes drops of its own: above or below the row puts things above or below the pair; a
// single tab in the middle of a half takes that half's place (Chrome 155+). One of the pair's own
// tabs pulled out by ✋: the upper half of the row puts it above the pair, the lower half below.
function splitDrop(half, row, t, other, isLeft) {
  const [l, r] = isLeft ? [t, other] : [other, t];
  const edge = (zone) => (zone === 'before' ? l : r);
  const ownPulled = () => !!(drag && drag.ids && drag.ids.length === 1 && split.pulled === drag.ids[0] && (drag.ids[0] === t.id || drag.ids[0] === other.id));
  dropTarget(half, {
    accepts: (kind) => {
      if (kind === 'tabs' && ownPulled()) return 'split';
      if (!drag) return null;
      if (kind === 'win') return drag.win && drag.win !== t.windowId && !t.pinned ? 'split' : null;
      if (kind === 'group') {
        const g = drag.uid ? data.items[drag.uid] : null;
        return g && g.live && t.groupId === -1 && !t.pinned ? 'split' : null;
      }
      if (kind !== 'tabs' || !drag.ids || drag.ids.includes(t.id) || drag.ids.includes(other.id)) return null;
      return split.canCreate && split.canUnsplit && drag.ids.length === 1 ? 'edges' : 'split';
    },
    line: (zone) => (zone === 'into' ? null : [row, zone]),
    onTabs: (ids, zone) => (zone === 'into' ? splitReplace(ids[0], t, other, isLeft) : splitBeside(ids, zone, l, r)),
    onGroup: (uid, zone) => moveGroupNear(uid, edge(zone), zone),
    onWin: (id, zone) => (t.groupId !== -1 ? insertWindowInGroup(id, edge(zone), zone) : insertWindowAt(id, { tab: edge(zone) }, zone))
  });
}

// ---- what the panel does with pairs ----

// tabs dropped above or below the pair (l, r); one of its own tabs, pulled out by ✋ (freed from the
// pair already, in tabsDropping), goes right beside the other half
function splitBeside(ids, zone, l, r) {
  if (ids.length === 1 && (ids[0] === l.id || ids[0] === r.id)) return moveTabsNear(ids, ids[0] === l.id ? r : l, zone);
  return moveTabsNear(ids, zone === 'before' ? l : r, zone);
}

// the halves change places: both tabs moved together, in the other order, stay a pair
async function splitSwap(a, b) {
  const [l, r] = splitOrdered(await chrome.tabs.get(a.id), await chrome.tabs.get(b.id));
  await chrome.tabs.move([r.id, l.id], { index: l.index });
  await splitKeep([[r.id, l.id]]);
}

// a tab dropped on a half takes its place; the tab that was there goes right under the pair
async function splitReplace(id, half, other, isLeft) {
  const was = await chrome.tabs.get(half.id);
  if (inSplit(was)) await chrome.tabs.unsplit(splitIdOf(was));
  const moving = await chrome.tabs.get(id);
  if (inSplit(moving)) await chrome.tabs.unsplit(splitIdOf(moving));
  if (isLeft) {
    // [half][other] → [new][other][half]
    await moveTabsNear([id], other, 'before');
    await moveTabsNear([half.id], other, 'after');
    await chrome.tabs.createSplit([id, other.id]);
  } else {
    // [other][half] → [other][new][half]
    await moveTabsNear([id], other, 'after');
    await chrome.tabs.createSplit([other.id, id]);
  }
}

// a tab held over another one and dropped: the two become a pair, the dropped one on the right
async function splitMake(id, target) {
  const moving = await chrome.tabs.get(id);
  if (inSplit(moving)) await chrome.tabs.unsplit(splitIdOf(moving));
  await moveTabsNear([id], target, 'after');
  await chrome.tabs.createSplit([target.id, id]);
}

// a tab pulled out by ✋ leaves its pair before it moves: Chrome keeps a tab that is set right beside
// its other half in the pair (it only swaps them). From Chrome 155 the pair is parted; before that
// the tab first goes to the far end of the window, which parts it, and then to its spot.
async function splitFree(id) {
  const t = await chrome.tabs.get(id).catch(() => null);
  if (!t || !inSplit(t)) return;
  if (split.canUnsplit) { await chrome.tabs.unsplit(splitIdOf(t)); return; }
  const all = await chrome.tabs.query({ windowId: t.windowId });
  const last = Math.max(...all.map((x) => x.index));
  await chrome.tabs.move(id, { index: t.index === last ? 0 : -1 });
}

// pairs that a move took apart are put back together where they still sit side by side
async function splitKeep(pairs) {
  if (!split.canCreate) return;
  for (const [x, y] of pairs) {
    try {
      const a = await chrome.tabs.get(x), b = await chrome.tabs.get(y);
      if (splitPaired(a, b)) continue;
      if (inSplit(a) || inSplit(b)) continue;
      if (a.windowId !== b.windowId || a.groupId !== b.groupId || a.pinned !== b.pinned || Math.abs(a.index - b.index) !== 1) continue;
      await chrome.tabs.createSplit(a.index < b.index ? [a.id, b.id] : [b.id, a.id]);
    } catch (e) { /* the tab went away meanwhile */ }
  }
}

// ---- the sockets of the core ----

hook('tabPair', (a, b, ctx) => (ctx.live && splitPaired(a, b) ? splitRow(a, b, ctx) : null));

// a half dragged takes its mate along, unless it was pulled out by ✋
hook('dragIds', (ids) => {
  split.carried = [];
  split.pulled = null;
  if (split.single != null && ids.length === 1 && ids[0] === split.single) { split.pulled = split.single; split.single = null; return null; }
  split.single = null;
  const out = [];
  for (const id of ids) {
    const t = data.tabById[id];
    const mate = t && splitMate(t);
    if (!mate) { if (!out.includes(id)) out.push(id); continue; }
    const [l, r] = splitOrdered(t, mate);
    for (const x of [l.id, r.id]) if (!out.includes(x)) out.push(x);
    if (!split.carried.some((p) => p[0] === l.id)) split.carried.push([l.id, r.id]);
  }
  return split.carried.length ? out : null;
});
hook('tabsDropping', (ids) => (split.pulled != null && ids.includes(split.pulled) ? splitFree(split.pulled) : null));
hook('tabsDropped', () => {
  const pairs = split.carried;
  split.carried = [];
  split.pulled = null;
  return pairs.length ? splitKeep(pairs) : null;
});

// a single tab held over a tab that is not in a pair (Chrome 155+, both on the same kind of row)
hook('tabHold', (t) => {
  if (!split.canCreate || !drag || !drag.ids || drag.ids.length !== 1 || drag.ids[0] === t.id || inSplit(t)) return false;
  const moving = data.tabById[drag.ids[0]];
  return !!moving && moving.pinned === t.pinned;
});
hook('tabsInto', (ids, t) => (ids.length === 1 ? splitMake(ids[0], t) : null));

// the menu of a half: swap, part
hook('tabMenu', (t, ids) => {
  const mate = ids.length === 1 ? splitMate(t) : null;
  if (!mate) return [];
  const [l, r] = splitOrdered(t, mate);
  const items = [['Swap the two halves', () => splitSwap(l, r)]];
  if (split.canUnsplit) items.push(['Part the split view', () => chrome.tabs.unsplit(splitIdOf(t))]);
  return items;
});
