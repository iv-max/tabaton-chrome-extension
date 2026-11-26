// Favourites (★). A star left of the moon on a tab, a group or a window, open or closed (and on a
// closed tab or window, first of its buttons). What has its star on is kept: its window closing,
// clearing the closed lists or the lists growing long never takes it away (only its own × does, on
// purpose). A star stays in sight after the name while the pointer is elsewhere. The ★ next to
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

// after every redraw: a star after the name of what is starred, and the filter
function favMark(box, name) {
  box.classList.add('isfav');
  if (name && !(name.nextElementSibling && name.nextElementSibling.classList.contains('favmark'))) {
    const m = el('span', 'favmark', '★');
    m.setAttribute('aria-hidden', 'true');
    name.after(m);
  }
}
hook('rendered', () => {
  const list = document.getElementById('list');
  if (!list || !data) return;
  document.body.classList.toggle('favonly', FAV.only);
  favOnlyBtn.classList.toggle('on', FAV.only);
  for (const row of list.querySelectorAll('.tab[data-url]')) if (FAV.t[row.dataset.url]) favMark(row, row.querySelector('.tname'));
  for (const box of list.querySelectorAll('.wbox[data-wuid]')) if (FAV.w[box.dataset.wuid]) favMark(box, box.querySelector(':scope > .whead .name'));
  for (const box of list.querySelectorAll('.gbox[data-uid]')) if (FAV.g[box.dataset.uid]) favMark(box, box.querySelector(':scope > .ghead .name'));
  if (!FAV.only) return;
  // what holds a starred one stays (by the data, so a folded window or group counts too)
  for (const box of list.querySelectorAll('.winbox[data-win]')) if (favInWindow(box.dataset.win)) box.classList.add('hasfav');
  for (const box of list.querySelectorAll('.gbox[data-uid]')) if (favInGroup(box.dataset.uid)) box.classList.add('hasfav');
  for (const box of list.querySelectorAll('.wbox.closedwin[data-wuid]')) if (favInClosedWindow(box.dataset.wuid)) box.classList.add('hasfav');
  for (const f of list.querySelectorAll('.isfav')) {
    for (let p = f.parentElement && f.parentElement.closest('.gbox, .wbox'); p; p = p.parentElement && p.parentElement.closest('.gbox, .wbox')) p.classList.add('hasfav');
  }
});
