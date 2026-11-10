// Recently closed › Tabs: several closed tabs picked at once, the way open tabs are. Cmd / Ctrl +
// click picks one (or lets it go), Shift + click picks the run from the last one picked; a plain
// click still opens the tab. The bar at the bottom then opens them together in a new group, or
// takes them off the list (red, with Undo). Picking open tabs, or opening another view, lets the
// closed ones go, so only one kind is ever picked.

const closedPick = { cids: new Set(), last: null };

function closedPickClick(e, rec) {
  if (!(e.ctrlKey || e.metaKey || e.shiftKey)) {
    // a plain click opens the tab, as before, and the picked ones are let go
    closedPick.cids.clear();
    return false;
  }
  sel.clear();
  const order = data.closedTabs.map((r) => r.cid);
  if (e.shiftKey && closedPick.last && order.includes(closedPick.last)) {
    const a = order.indexOf(closedPick.last), b = order.indexOf(rec.cid);
    for (let i = Math.min(a, b); i <= Math.max(a, b); i++) closedPick.cids.add(order[i]);
  } else if (closedPick.cids.has(rec.cid)) closedPick.cids.delete(rec.cid);
  else closedPick.cids.add(rec.cid);
  closedPick.last = rec.cid;
  render();
  return true;
}

// the picked ones still in the list, in the list's order
function pickedClosed() {
  return data.closedTabs.filter((r) => closedPick.cids.has(r.cid));
}

// open them all in the current window, side by side, as one new group
async function openPickedClosed() {
  const recs = pickedClosed();
  if (!recs.length) { note('No closed tabs picked.'); return; }
  const windowId = data.currentWindowId;
  const ids = [];
  for (const r of recs) {
    const t = await chrome.tabs.create({ url: r.url, windowId, active: ids.length === 0 });
    ids.push(t.id);
  }
  closedPick.cids.clear();
  await send({ type: 'deleteClosedTabs', cids: recs.map((r) => r.cid) });
  await groupTabs(ids);
}

// off the list (nothing in Chrome changes); Undo puts them back
async function dropPickedClosed() {
  const recs = pickedClosed();
  if (!recs.length) { note('No closed tabs picked.'); return; }
  closedPick.cids.clear();
  await send({ type: 'deleteClosedTabs', cids: recs.map((r) => r.cid) });
  noteUndo(recs.length === 1 ? 'Removed 1 closed tab from the list.' : `Removed ${recs.length} closed tabs from the list.`,
    () => send({ type: 'importClosedTabs', tabs: recs }));
}

hook('closedTabClick', closedPickClick);
hook('closedTabRow', (row, rec) => { if (closedPick.cids.has(rec.cid)) row.classList.add('selected'); });
// picking open tabs, or another view opening, lets the closed ones go
hook('tabsPicked', () => { closedPick.cids.clear(); });
hook('viewOpening', () => { closedPick.cids.clear(); });
hook('selection', () => {
  // the list moved on (a tab reopened elsewhere, the list cleared): only what is still there counts
  if (closedPick.cids.size && data) {
    const there = new Set(data.closedTabs.map((r) => r.cid));
    for (const c of [...closedPick.cids]) if (!there.has(c)) closedPick.cids.delete(c);
  }
  return closedPick.cids.size ? {
    size: closedPick.cids.size, noun: ['closed tab', 'closed tabs'],
    openLabel: 'Open in new group', delLabel: 'Delete from list', danger: true,
    open: openPickedClosed, del: dropPickedClosed, clear: () => closedPick.cids.clear()
  } : null;
});
