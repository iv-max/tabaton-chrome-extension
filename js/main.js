// toolbar, keyboard, keeping the list in sync with Chrome, start-up

$('search').oninput = (e) => { ui.query = e.target.value.trim(); scheduleScan(); render(); keepSearchSoon(); };

// ---- recent searches: the panel's own list instead of the browser's, so a click beside it
// only closes it (like every other menu here) and never acts on the list underneath ----
const MAX_SEARCHES = 8;
let searchTimer = 0;
function keepSearchSoon() {
  closeMenu();
  clearTimeout(searchTimer);
  const q = ui.query;
  if (q.length < 2) return;
  searchTimer = setTimeout(async () => {
    const { searches = [] } = await chrome.storage.local.get('searches');
    await chrome.storage.local.set({ searches: [q, ...searches.filter((x) => x !== q)].slice(0, MAX_SEARCHES) });
  }, 1500);
}
async function showRecentSearches(e) {
  if ($('search').value) return;
  const { searches = [] } = await chrome.storage.local.get('searches');
  if (!searches.length) return;
  const r = $('search').getBoundingClientRect();
  const items = searches.map((q) => [q, async () => {
    $('search').value = q;
    ui.query = q;
    scheduleScan();
    render();
  }]);
  items.push(null, ['Clear search history', () => chrome.storage.local.set({ searches: [] }), null, 'trash']);
  openMenu({ clientX: r.left, clientY: r.bottom + 2, preventDefault() {}, stopPropagation() { e.stopPropagation(); } },
    items, el('div', 'mhead', 'Recent searches'));
}
$('search').addEventListener('click', showRecentSearches);
$('search').addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !$('search').value) showRecentSearches(e); });
$('contentBtn').onclick = () => {
  ui.deep = !ui.deep;
  if (!ui.deep) { deep.query = ''; deep.ids = new Set(); }
  scheduleScan();
  render();
};
$('show').onchange = (e) => { ui.show = e.target.value; render(); };
$('expandBtn').onclick = () => run(async () => {
  if (ui.bookmarks) { if (bm.tree) for (const id of [...(bm.tree.children || []).map((t) => t.id), ...bmAllFolders(bm.tree)]) bm.open.add(id); render(); return; }
  if (ui.audio) { for (const id of Object.keys(sound.found)) sound.open.add(Number(id)); render(); return; }
  Object.keys(data.items).forEach((u) => ui.expanded.add(u));
  data.windows.forEach((w) => ui.expanded.add('w:' + w.id));
  render();
  for (const it of Object.values(data.items)) {
    if (it.live && it.live.collapsed) await chrome.tabGroups.update(it.live.id, { collapsed: false });
  }
});
$('collapseBtn').onclick = () => run(async () => {
  if (ui.bookmarks) { bm.open.clear(); render(); return; }
  if (ui.audio) { sound.open.clear(); render(); return; }
  ui.expanded.clear();
  render();
  for (const it of Object.values(data.items)) {
    if (it.live && !it.live.collapsed) await chrome.tabGroups.update(it.live.id, { collapsed: true });
  }
});
$('zoomIn').onclick = () => setZoom(ui.zoom + 1);
$('zoomOut').onclick = () => setZoom(ui.zoom - 1);
$('barGroup').onclick = () => run(async () => {
  if (ui.bookmarks) { await openBookmarks(bmPicked().map((id) => bmFind(id)).filter(Boolean).map((n) => n.url), false); return; }
  if (!sel.size) { note('No tabs selected.'); return; }
  await groupTabs([...sel]);
});
$('barClose').onclick = () => run(async () => {
  if (ui.bookmarks) { await deleteBookmarks(bmPicked().length ? bmPicked() : [...bm.sel]); return; }
  const ids = [...sel];
  if (!ids.length) { note('No tabs selected.'); return; }
  if (!confirm('Delete ' + ids.length + ' selected tabs?')) return;
  sel.clear();
  await chrome.tabs.remove(ids);
});
$('barClear').onclick = () => { (ui.bookmarks ? bm.sel : sel).clear(); render(); };

let rt = null;
let needSnapshot = false;
function refresh(withSnapshot) {
  needSnapshot = needSnapshot || withSnapshot;
  clearTimeout(rt);
  rt = setTimeout(async () => {
    const snap = needSnapshot;
    needSnapshot = false;
    if (snap) { try { await send({ type: 'snapshot' }); } catch (e) { /* not critical */ } }
    data = await load();
    if (!ui.started) {
      ui.started = true;
      ui.expanded.add('w:' + data.currentWindowId);
    }
    if (document.hidden) { dirty = true; return; }
    // never rebuild the list under a drag: the dragged row would vanish and the drop get lost
    if (drag) { renderWaiting = true; return; }
    render();
    paintPerf();
  }, 200);
}

let dirty = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { stopPerf(); stopSoundPoll(); return; }
  startPerf();
  startSoundPoll();
  if (dirty) { dirty = false; refresh(true); }
});

for (const ev of [chrome.tabs.onCreated, chrome.tabs.onRemoved, chrome.tabs.onUpdated, chrome.tabs.onMoved,
  chrome.tabs.onAttached, chrome.tabs.onDetached, chrome.tabs.onActivated, chrome.tabGroups.onCreated,
  chrome.tabGroups.onUpdated, chrome.tabGroups.onRemoved, chrome.tabGroups.onMoved,
  chrome.windows.onCreated, chrome.windows.onRemoved]) {
  ev.addListener(() => refresh(true));
}
// a change from the Settings window shows at once: colours are CSS variables, the rest is
// one redraw a moment later; anything else stored reloads the list as before
let redrawTimer = 0;
function redrawSoon() {
  clearTimeout(redrawTimer);
  redrawTimer = setTimeout(() => {
    if (!data) return;
    if (drag) { renderWaiting = true; return; }
    render();
    paintPerf();
  }, 30);
}
chrome.storage.onChanged.addListener((changes, area) => {
  const own = area === 'local' ? ['settings', 'styleSlots', 'backups', 'backupState', 'searches', 'panelBox', 'settingsW', 'installedAt', 'autoReloadLast'] : ['audio', 'tabCache', 'startedAt'];
  if (area === 'session' && changes.audio) soundStateChanged(changes.audio.newValue);
  if (changes.settings && area === 'local') {
    const was = measuring();
    settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
    applyWindowStyle();
    if (measuring() !== was) startPerf();
    redrawSoon();
  }
  if (Object.keys(changes).some((k) => !own.includes(k))) refresh(false);
});
// light or dark mode changed: a Chrome style and the group washes follow it
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyWindowStyle(); redrawSoon(); });
chrome.windows.onFocusChanged.addListener(() => refresh(false));
applyZoom();
refresh(true);
chrome.storage.local.get(['perf', 'settings']).then(({ perf: on, settings: saved }) => {
  settings = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  applyWindowStyle();
  setPerf(!!on, false);
});
