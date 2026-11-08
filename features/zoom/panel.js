// Per-tab zoom in the panel: the magnifier up top shows every tab's own zoom with − and +; pressed
// again it hides them, and the zooms stay. Changing it changes only that tab, even when other
// tabs show the same site. The zooms are read only while they are shown.

const ZOOM_STEP = 0.05, ZOOM_LOW = 0.25, ZOOM_HIGH = 3;
const zoomUi = { on: false, levels: new Map() };   // tabId -> factor, read while shown

function setZoomMode(on) {
  zoomUi.on = on;
  document.body.classList.toggle('zoommode', on);
  $('zoomBtn').setAttribute('aria-pressed', String(on));
  $('zoomBtn').title = on ? 'Hide the zoom of each tab (each keeps its zoom)' : 'Zoom of each tab: change one tab, not the whole site';
  if (on) readZooms().then(render); else render();
}

// every tab's zoom, read in one go when the zooms are shown
async function readZooms() {
  if (!data) return;
  const ids = Object.values(data.tabById).filter((t) => t && !t.discarded).map((t) => t.id);
  await Promise.all(ids.map((id) => chrome.tabs.getZoom(id).then((z) => zoomUi.levels.set(id, z)).catch(() => {})));
}

const zoomText = (z) => Math.round(z * 100) + '%';

// one tab's zoom: − 100% +; a click on the number puts the site's own zoom back
function zoomRow(t) {
  if (!zoomUi.on || t.discarded) return null;
  const z = zoomUi.levels.get(t.id);
  const box = el('span', 'zoomrow');
  const set = (factor) => run(async () => {
    const got = await send({ type: 'zoomSet', tabId: t.id, factor });
    zoomUi.levels.set(t.id, got || await chrome.tabs.getZoom(t.id).catch(() => 1));
    paintZooms();
  });
  const step = (d) => {
    const now = zoomUi.levels.get(t.id) || 1;
    set(Math.min(ZOOM_HIGH, Math.max(ZOOM_LOW, Math.round((now + d) / ZOOM_STEP) * ZOOM_STEP)));
  };
  const minus = textBtn('zoomstep', '−', 'Zoom out this tab', () => step(-ZOOM_STEP));
  const val = textBtn('zoomval', z ? zoomText(z) : '…', 'Zoom of this tab; click: back to normal', () => set(0));
  val.dataset.tid = String(t.id);
  const plus = textBtn('zoomstep', '+', 'Zoom in this tab', () => step(ZOOM_STEP));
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

$('zoomBtn').onclick = () => setZoomMode(!zoomUi.on);
// the magnifier can be left out (Settings › Zoom › Add Zoom button): gone, its zooms hide too
hook('style', () => {
  const zb = $('zoomBtn');
  zb.hidden = settings.zoomButton === false;
  if (zb.hidden && zoomUi.on) setTimeout(() => setZoomMode(false));
});
// always the rightmost thing on a tab's row: the memory and, on hover, the buttons sit left of it
hook('tabRight', zoomRow);
// zoomed anywhere (the panel, the keys, Chrome's menu): the number follows, in place
chrome.tabs.onZoomChange.addListener(({ tabId, newZoomFactor }) => {
  if (!zoomUi.on) return;
  zoomUi.levels.set(tabId, newZoomFactor);
  paintZooms();
});
hook('refreshed', () => { if (zoomUi.on) readZooms().then(paintZooms); });
