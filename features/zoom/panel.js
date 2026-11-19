// Per-tab zoom in the panel: the magnifier up top shows every tab's own zoom with − and +; pressed
// again it hides them, and the zooms stay. Changing it changes only that tab, even when other
// tabs show the same site. A tab whose zoom is not the normal one keeps its − 100% + on its row
// even with the magnifier off, and the magnifier's icon stays blue while any tab is so. Held down
// (as long as a held drag takes to open a header), the magnifier puts every tab back to normal.
// The zooms are read once, then followed by Chrome's zoom events; a new tab is read as it comes.
// A page Chrome keeps from extensions (its own pages, the Web Store) shows its zoom, but only as a
// number with a tip: it is zoomed with the keys on the page itself.

const ZOOM_STEP = 0.05, ZOOM_LOW = 0.25, ZOOM_HIGH = 3;
const zoomUi = { on: false, levels: new Map(), def: 0, held: false, timer: 0 };   // tabId -> factor

const zoomOff = () => settings.zoomButton === false;
const zoomNormal = () => zoomUi.def || 1;
const zoomChanged = (id) => {
  const z = zoomUi.levels.get(id);
  return z != null && Math.abs(z - zoomNormal()) > 0.001;
};
// pages Chrome keeps from extensions (its own pages, the Web Store, other extensions' pages): their
// zoom can be read but not changed from here, only with the keys or Chrome's menu on the page
const ZOOM_OWN = chrome.runtime.getURL('');
function zoomLocked(t) {
  const u = (t && (t.url || t.pendingUrl)) || '';
  if (/^(chrome|chrome-untrusted|chrome-search|devtools|edge|about|view-source):/i.test(u)) return true;
  if (/^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore)/i.test(u)) return true;
  return u.startsWith('chrome-extension://') && !u.startsWith(ZOOM_OWN);
}
// zoomed, and a zoom this panel can put back: shown with the magnifier off, and makes it blue
const zoomShows = (id) => zoomChanged(id) && !!data && !!data.tabById[id] && !zoomLocked(data.tabById[id]);

function setZoomMode(on) {
  zoomUi.on = on;
  document.body.classList.toggle('zoommode', on);
  $('zoomBtn').setAttribute('aria-pressed', String(on));
  zoomMark();
  if (on) readZooms().then(render); else render();
}

// the magnifier off, but some tab still zoomed: its icon stays blue
function zoomMark() {
  let left = false;
  if (!zoomUi.on && data) for (const id of zoomUi.levels.keys()) if (zoomShows(id)) { left = true; break; }
  $('zoomBtn').classList.toggle('zoomleft', left);
}

// the tabs' zooms, all of them or only those not read yet; true when one not read before is zoomed
async function readZooms(onlyNew) {
  if (!data || zoomOff()) return false;
  const ids = Object.values(data.tabById)
    .filter((t) => t && !t.discarded && !(onlyNew && zoomUi.levels.has(t.id))).map((t) => t.id);
  if (!ids.length) return false;
  if (!zoomUi.def) {
    const s = await chrome.tabs.getZoomSettings(ids[0]).catch(() => null);
    zoomUi.def = (s && s.defaultZoomFactor) || 1;
  }
  await Promise.all(ids.map((id) => chrome.tabs.getZoom(id).then((z) => zoomUi.levels.set(id, z)).catch(() => {})));
  return ids.some(zoomShows);
}

const zoomText = (z) => Math.round(z * 100) + '%';

// one tab's zoom: − 100% +; a click on the number puts the site's own zoom back.
// With the magnifier off only a tab that is zoomed shows it.
function zoomRow(t) {
  if (zoomOff() || t.discarded || !(zoomUi.on || zoomShows(t.id))) return null;
  const z = zoomUi.levels.get(t.id);
  // a page Chrome keeps to itself: only its number, and a tip on how to zoom it there
  if (zoomLocked(t)) {
    const box = el('span', 'zoomrow locked', z ? zoomText(z) : '…');
    box.title = tx('zoom_chrome_does_not_let_extensions_zoom');
    box.addEventListener('click', (e) => e.stopPropagation());
    return box;
  }
  const box = el('span', 'zoomrow');
  // refused (a page that became one Chrome keeps to itself): the number shows the zoom it really has
  const set = (factor) => run(async () => {
    let got;
    try { got = await send({ type: 'zoomSet', tabId: t.id, factor }); }
    catch (e) {
      zoomFollow(t.id, await chrome.tabs.getZoom(t.id).catch(() => 1));
      throw new Error(tx('zoom_chrome_does_not_let_extensions_zoom'));
    }
    zoomFollow(t.id, got || await chrome.tabs.getZoom(t.id).catch(() => 1));
  });
  const step = (d) => {
    const now = zoomUi.levels.get(t.id) || 1;
    set(Math.min(ZOOM_HIGH, Math.max(ZOOM_LOW, Math.round((now + d) / ZOOM_STEP) * ZOOM_STEP)));
  };
  const minus = textBtn('zoomstep', '−', tx('zoom_zoom_out_this_tab'), () => step(-ZOOM_STEP));
  const val = textBtn('zoomval', z ? zoomText(z) : '…', 'Zoom of this tab; click: back to normal', () => set(0));
  val.dataset.tid = String(t.id);
  const plus = textBtn('zoomstep', '+', tx('zoom_zoom_in_this_tab'), () => step(ZOOM_STEP));
  box.append(minus, val, plus);
  box.addEventListener('click', (e) => e.stopPropagation());
  return box;
}
function paintZooms() {
  for (const v of document.querySelectorAll('.zoomval[data-tid]')) {
    const z = zoomUi.levels.get(Number(v.dataset.tid));
    if (z) v.textContent = zoomText(z);
  }
}

// a tab's zoom changed: the number follows in place; with the magnifier off a tab that became
// zoomed (or normal again) gains (or loses) its row
let zoomRedraw = 0;
function zoomFollow(id, z) {
  const was = zoomShows(id);
  zoomUi.levels.set(id, z);
  if (!zoomUi.on && was !== zoomShows(id)) {
    clearTimeout(zoomRedraw);
    zoomRedraw = setTimeout(render, 60);
  } else paintZooms();
  zoomMark();
}

// every tab back to its normal zoom
async function zoomResetAll() {
  await run(() => send({ type: 'zoomResetAll' }));
  zoomUi.levels.clear();
  await readZooms();
  render();
  zoomMark();
}

// a click shows or hides the zooms; held down, an outline draws itself round the magnifier
// (as round a header held over in a drag) and then every zoom goes back to normal
const zb = $('zoomBtn');
const zoomHoldEnd = () => { clearTimeout(zoomUi.timer); springOff(zb); };
zb.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  zoomUi.held = false;
  zoomHoldEnd();
  springRing(zb, 0);
  zoomUi.timer = setTimeout(() => { zoomHoldEnd(); zoomUi.held = true; zoomResetAll(); }, SPRING_MS);
});
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
  zb.addEventListener(ev, () => {
    zoomHoldEnd();
    // a hold that ended away from the button brings no click: the next click is a click again
    if (zoomUi.held) setTimeout(() => { zoomUi.held = false; }, 0);
  });
}
zb.onclick = () => {
  if (zoomUi.held) { zoomUi.held = false; return; }
  setZoomMode(!zoomUi.on);
};
// the magnifier can be left out (Settings › Zoom › Add Zoom button): gone, its zooms hide too
hook('style', () => {
  zb.hidden = zoomOff();
  if (zb.hidden && zoomUi.on) setTimeout(() => setZoomMode(false));
});
// always the rightmost thing on a tab's row: the memory and, on hover, the buttons sit left of it
hook('tabRight', zoomRow);
// zoomed anywhere (the panel, the keys, Chrome's menu): the number follows, in place
chrome.tabs.onZoomChange.addListener(({ tabId, newZoomFactor }) => {
  if (zoomOff()) return;
  zoomFollow(tabId, newZoomFactor);
});
// closed tabs are forgotten; new ones (or ones woken from sleep) are read once
hook('refreshed', () => {
  if (zoomOff() || !data) return;
  for (const id of zoomUi.levels.keys()) if (!data.tabById[id]) zoomUi.levels.delete(id);
  readZooms(!zoomUi.on).then((fresh) => {
    if (zoomUi.on) paintZooms(); else if (fresh) render();
    zoomMark();
  });
});
