// Favourites (★). A star left of the moon on a tab, a group or a window, open or closed (and on a
// closed tab or window, first of its buttons). What has its star on is kept: its window closing,
// clearing the closed lists or the lists growing long never takes it away, and in Recently closed
// its × (and "Remove from this list", one by one or for the picked ones) waits for the star to come
// off first. What is starred shows one star at its right end, close to the memory or 💤 of a tab
// and after the counters and the preview of a group or a window; under the pointer that star gives
// way to the star button among the others, lit, so there is only ever one. The ★ next to
// Everywhere, under the search, shows only what is starred (a window or a group that holds a
// starred one stays, with only its starred ones; a starred window or group shows whole).
// Tabs are starred by their address, groups and windows by the record the panel keeps of them, so
// a star lives on when its tab, group or window is closed and opened again from Recently closed.
// Light: one small record in storage; the marks and the filter are one pass over the rows drawn.

const FAV = { t: {}, g: {}, w: {}, only: false };
const favRead = (f) => { f = f || {}; FAV.t = f.t || {}; FAV.g = f.g || {}; FAV.w = f.w || {}; };
chrome.storage.local.get('favs').then(({ favs }) => { favRead(favs); if (typeof data !== 'undefined' && data) render(); }).catch(() => {});
// (a change of favs reloads the list anyway: the core redraws after anything it does not know)
chrome.storage.onChanged.addListener((ch, area) => { if (area === 'local' && ch.favs) favRead(ch.favs.newValue); });
const favIs = (kind, key) => !!(key && FAV[kind] && FAV[kind][key]);

async function favToggle(kind, key) {
  const next = { t: { ...FAV.t }, g: { ...FAV.g }, w: { ...FAV.w } };
  if (next[kind][key]) delete next[kind][key]; else next[kind][key] = 1;
  favRead(next);
  render();
  await chrome.storage.local.set({ favs: next });
}

const FAV_STAR = '<svg viewBox="0 0 16 16"><path d="M8 1.9l1.85 3.8 4.2.6-3.05 2.95.72 4.17L8 11.45l-3.72 1.97.72-4.17L1.95 6.3l4.2-.6z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';

// the star button, for the core to put first among a row's buttons (left of the moon)
hook('favBtn', (kind, key) => {
  const on = favIs(kind, key);
  const b = el('button', 'act ico favbtn' + (on ? ' on' : ''));
  b.type = 'button';
  b.innerHTML = FAV_STAR;
  b.title = on ? tx('favorites_unstar') : tx('favorites_star');
  b.setAttribute('aria-label', b.title);
  b.setAttribute('aria-pressed', String(on));
  b.onclick = (e) => { e.stopPropagation(); run(() => favToggle(kind, key)); };
  return b;
});
// what clearing a whole list leaves in it (the core asks; the background asks favorites/bg.js)
hook('favKeep', (kind, key) => favIs(kind, key));
// a starred closed one stays in its list until its star is off: its × and "Remove" only say so
hook('favHeld', (kind, key, quiet) => {
  if (!favIs(kind, key)) return false;
  if (!quiet) note(tx('favorites_unstar_first'));
  return true;
});

// the ★ by Everywhere: only the starred ones
const favOnlyBtn = el('button', 'favonly');
favOnlyBtn.type = 'button';
favOnlyBtn.innerHTML = FAV_STAR;
favOnlyBtn.title = tx('favorites_only_starred');
favOnlyBtn.setAttribute('aria-label', favOnlyBtn.title);
favOnlyBtn.setAttribute('aria-pressed', 'false');
favOnlyBtn.onclick = (e) => {
  e.stopPropagation();
  FAV.only = !FAV.only;
  favOnlyBtn.setAttribute('aria-pressed', String(FAV.only));
  render();
};
{
  const scope = document.getElementById('scopeBtn');
  if (scope) scope.before(favOnlyBtn);
}

// does a window, a group or a closed window hold something starred (folded ones too: by the data)
const favUrlIn = (tabs) => (tabs || []).some((t) => t && FAV.t[t.url]);
function favInGroup(uid) {
  const it = data.items[uid];
  return !!it && (FAV.g[uid] || favUrlIn(it.tabs));
}
function favInWindow(id) {
  const w = data.windows.find((x) => String(x.id) === id);
  return !!w && w.seq.some((e) => (e.type === 'tab' ? FAV.t[e.tab.url] : favInGroup(e.uid)));
}
function favInClosedWindow(wuid) {
  const rec = data.closedWindows.find((r) => r.wuid === wuid);
  return !!rec && favUrlIn(rec.tabs);
}

// after every redraw: a star at the right end of what is starred, and the filter. A tab: right after
// its name, so just left of its memory / 💤 (where the star button comes on hover); a group: after
// its counter; a window: after its counters and preview (in both, where the buttons come on hover)
function favMark(box, parent, before) {
  box.classList.add('isfav');
  if (!parent || parent.querySelector(':scope > .favmark')) return;
  const m = el('span', 'favmark', '★');
  m.setAttribute('aria-hidden', 'true');
  parent.insertBefore(m, before || null);
}
const favHead = (box, head) => {
  const h = box.querySelector(head);
  return h ? [h, h.querySelector(':scope > .actions')] : [null, null];
};
hook('rendered', () => {
  const list = document.getElementById('list');
  if (!list || !data) return;
  document.body.classList.toggle('favonly', FAV.only);
  favOnlyBtn.classList.toggle('on', FAV.only);
  for (const row of list.querySelectorAll('.tab[data-url]')) {
    if (!FAV.t[row.dataset.url]) continue;
    const name = row.querySelector(':scope > .tname');
    favMark(row, row, name && name.nextSibling);
  }
  for (const box of list.querySelectorAll('.wbox[data-wuid]')) if (FAV.w[box.dataset.wuid]) favMark(box, ...favHead(box, ':scope > .whead .wtail'));
  for (const box of list.querySelectorAll('.gbox[data-uid]')) if (FAV.g[box.dataset.uid]) favMark(box, ...favHead(box, ':scope > .ghead'));
  // the × a star holds back says why
  for (const b of list.querySelectorAll('.favheld')) b.title = b.ariaLabel = tx('favorites_unstar_first');
  if (!FAV.only) return;
  // what holds a starred one stays (by the data, so a folded window or group counts too)
  for (const box of list.querySelectorAll('.winbox[data-win]')) if (favInWindow(box.dataset.win)) box.classList.add('hasfav');
  for (const box of list.querySelectorAll('.gbox[data-uid]')) if (favInGroup(box.dataset.uid)) box.classList.add('hasfav');
  for (const box of list.querySelectorAll('.wbox.closedwin[data-wuid]')) if (favInClosedWindow(box.dataset.wuid)) box.classList.add('hasfav');
  for (const f of list.querySelectorAll('.isfav')) {
    for (let p = f.parentElement && f.parentElement.closest('.gbox, .wbox'); p; p = p.parentElement && p.parentElement.closest('.gbox, .wbox')) p.classList.add('hasfav');
  }
});
