// toolbar, keyboard, keeping the list in sync with Chrome, start-up

$('search').oninput = (e) => {
  // one line of words: a pasted line break becomes a space (the field itself wraps long text)
  if (/[\r\n]/.test(e.target.value)) e.target.value = e.target.value.replace(/[\r\n]+/g, ' ');
  ui.query = e.target.value.trim(); scheduleScan(); render(); keepSearchSoon(); syncSearchRow();
};
// Enter has nothing to send: the list follows each letter already
// Esc, and the × beside Content, empty the search (Everywhere / This window / Content stay as they are)
function clearSearch() {
  const box = $('search');
  box.value = '';
  box.oninput({ target: box });
  box.focus();
}
$('search').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') e.preventDefault();
  if (e.key === 'Escape' && hasSearchText()) { e.preventDefault(); clearSearch(); }
});
const hasSearchText = () => !!$('search').value;
$('clearSearch').onclick = clearSearch;

// Everywhere / This window / Closed only: a tag under Content, shown while searching or while it is
// not Everywhere; a click opens its own short list (the browser's would look foreign)
const SHOW_LABELS = { all: tx('panel_everywhere'), current: tx('panel_this_window'), closed: tx('panel_closed_only') };
// a feature's view may have its own choice under the search (the bookmarks: what to look through):
// scope() → { label, changed (not its first choice), items (menu items) } while it is open
const ownScope = () => callHooks('scope').find(Boolean) || null;
function syncSearchRow() {
  const row = $('searchRow');
  const own = ownScope();
  row.classList.toggle('open', !!$('search').value || (own ? own.changed : ui.show !== 'all') || row.classList.contains('hold'));
  $('scopeBtn').textContent = own ? own.label : SHOW_LABELS[ui.show] || SHOW_LABELS.all;
  $('scopeBtn').classList.toggle('own', !!own);
  // closed tabs keep no page text: Content searches open pages only
  const closedOnly = ui.show === 'closed';
  $('contentBtn').disabled = closedOnly;
  $('contentBtn').title = closedOnly ? tx('panel_closed_tabs_keep_no_page_text')
    : tx('panel_also_search_the_text_inside_open');
}
function setShow(v) {
  ui.show = v;
  $('show').value = v;
  if (v === 'closed' && ui.deep) { ui.deep = false; deep.query = ''; deep.ids = new Set(); scheduleScan(); }
  syncSearchRow();
  render();
}
// in the search: one line taller, with the Everywhere tag. Leaving it, the row waits a moment
// before it shrinks back, so the click that left it lands where it was aimed (not on what slid up)
let searchLeave = 0;
$('searchRow').addEventListener('focusin', () => { clearTimeout(searchLeave); $('searchRow').classList.add('focused'); });
$('searchRow').addEventListener('focusout', () => {
  clearTimeout(searchLeave);
  searchLeave = setTimeout(() => { if (!$('searchRow').contains(document.activeElement)) $('searchRow').classList.remove('focused'); }, 400);
});
$('scopeBtn').onclick = (e) => {
  const row = $('searchRow');
  const r = $('scopeBtn').getBoundingClientRect();
  // the tag stays while its list is up (the list takes the focus away from the search row)
  row.classList.add('hold');
  syncSearchRow();
  const own = ownScope();
  const items = own ? own.items : Object.entries(SHOW_LABELS).map(([v, label]) => [label, () => setShow(v), null, v === ui.show ? 'check' : 'none']);
  openMenu({ clientX: r.left, clientY: r.bottom + 2, preventDefault() {}, stopPropagation() { e.stopPropagation(); } }, items);
  const wait = setInterval(() => {
    if (!menuEl(0).hidden) return;
    clearInterval(wait);
    row.classList.remove('hold');
    syncSearchRow();
  }, 150);
};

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
  items.push(null, [tx('panel_clear_search_history'), () => chrome.storage.local.set({ searches: [] }), null, 'trash']);
  openMenu({ clientX: r.left, clientY: r.bottom + 2, preventDefault() {}, stopPropagation() { e.stopPropagation(); } },
    items, el('div', 'mhead', tx('panel_recent_searches')));
}
$('search').addEventListener('click', showRecentSearches);
$('search').addEventListener('keydown', (e) => { if (e.key === 'ArrowDown' && !$('search').value) showRecentSearches(e); });
$('contentBtn').onclick = () => {
  ui.deep = !ui.deep;
  if (!ui.deep) { deep.query = ''; deep.ids = new Set(); }
  scheduleScan();
  render();
};
$('show').onchange = (e) => setShow(e.target.value);
$('expandBtn').onclick = () => run(async () => {
  if (callHooks('expandAll').some(Boolean)) return;
  Object.keys(data.items).forEach((u) => ui.expanded.add(u));
  data.windows.forEach((w) => ui.expanded.add('w:' + w.id));
  render();
  // all at once: Chrome unfolds twenty groups as fast as one
  await Promise.all(Object.values(data.items).filter((it) => it.live && it.live.collapsed)
    .map((it) => chrome.tabGroups.update(it.live.id, { collapsed: false }).catch(() => {})));
});
$('collapseBtn').onclick = () => run(async () => {
  if (callHooks('collapseAll').some(Boolean)) return;
  ui.expanded.clear();
  render();
  await Promise.all(Object.values(data.items).filter((it) => it.live && !it.live.collapsed)
    .map((it) => chrome.tabGroups.update(it.live.id, { collapsed: true }).catch(() => {})));
});
$('zoomIn').onclick = () => setZoom(ui.zoom + 1);
$('zoomOut').onclick = () => setZoom(ui.zoom - 1);
$('barGroup').onclick = () => run(() => undoable(async () => {
  const own = callHooks('selection').find(Boolean);
  if (own) { await own.open(); return; }
  if (!sel.size) { note(tx('panel_no_tabs_selected')); return; }
  await groupTabs([...sel]);
}));
// Close in the bar: a cross before the word
document.querySelector('#bar .barx').innerHTML = ICONS.close;
$('barWindow').onclick = () => run(() => undoable(async () => {
  if (!sel.size) { note(tx('panel_no_tabs_selected')); return; }
  await moveTabsToWindow([...sel], null);
  sel.clear();
}));
$('barClose').onclick = () => run(() => undoable(async () => {
  const own = callHooks('selection').find(Boolean);
  if (own) { await own.del(); return; }
  const ids = [...sel];
  if (!ids.length) { note(tx('panel_no_tabs_selected')); return; }
  if (!(await ask(txp('panel_close_selected_tabs', ids.length), { ok: tx('panel_close_tabs'), danger: true }))) return;
  sel.clear();
  await chrome.tabs.remove(ids);
}));
$('barClear').onclick = () => {
  const own = callHooks('selection').find(Boolean);
  (own ? own : { clear: () => sel.clear() }).clear();
  render();
};

let rt = null;
let needSnapshot = false;
// until when the snapshot's own writes are not news, and which stored things those are
let snapQuiet = 0;
const SNAP_KEYS = ['groups', 'windows', 'lastOpen', 'idToUid', 'idToWuid'];
function refresh(withSnapshot) {
  needSnapshot = needSnapshot || withSnapshot;
  clearTimeout(rt);
  rt = setTimeout(async () => {
    const snap = needSnapshot;
    needSnapshot = false;
    // what the snapshot itself stores is read right below, so its own writes need no second
    // reload of the list (they used to cause one, a moment later, after every change in Chrome)
    if (snap) {
      snapQuiet = Infinity;
      try { await send({ type: 'snapshot' }); } catch (e) { /* not critical */ }
      snapQuiet = Date.now() + 150;
    }
    data = await load();
    if (!ui.started) {
      ui.started = true;
      ui.expanded.add('w:' + data.currentWindowId);
    }
    if (document.hidden) { dirty = true; return; }
    // never rebuild the list under a drag: the dragged row would vanish and the drop get lost
    if (drag) { renderWaiting = true; return; }
    render();
    callHooks('refreshed');
  }, 200);
}

let dirty = false;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { callHooks('hidden'); return; }
  callHooks('visible');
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
    callHooks('refreshed');
  }, 30);
}
chrome.storage.onChanged.addListener((changes, area) => {
  const own = area === 'local' ? ['settings', 'styleSlots', 'backups', 'backupState', 'searches', 'panelBox', 'settingsW', 'installedAt', 'autoReloadLast', 'lastView'] : ['audio', 'tabCache', 'startedAt', 'styleHistory'];
  if (area === 'session') callHooks('sessionChanged', changes);
  if (changes.settings && area === 'local') {
    const old = settings;
    settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
    if (syncLanguage()) return;
    applyWindowStyle();
    callHooks('settingsChanged', old);
    redrawSoon();
  }
  const quiet = Date.now() < snapQuiet;
  if (Object.keys(changes).some((k) => !own.includes(k) && !(quiet && SNAP_KEYS.includes(k)))) refresh(false);
});
// light or dark mode changed: a Chrome style and the group washes follow it
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { applyWindowStyle(); redrawSoon(); });
chrome.windows.onFocusChanged.addListener(() => refresh(false));
applyZoom();
refresh(true);
// the language picked in Settings (empty: Chrome's own). Its words are read once, as the page
// starts (core/i18n.js, from localStorage), so another language means starting the panel again
function syncLanguage() {
  const want = TABATON_LANGS[settings.lang] ? settings.lang : '';
  if (want === i18n.asked) return false;
  try { want ? localStorage.setItem('tabatonLang', want) : localStorage.removeItem('tabatonLang'); } catch (e) { return false; }
  location.reload();
  return true;
}
chrome.storage.local.get('settings').then(({ settings: saved }) => {
  settings = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  if (syncLanguage()) return;
  applyWindowStyle();
  callHooks('start');
  syncSearchRow();
  openHomeView();
});

// ---- the view the panel opens on (Settings › Home view): Tabs, Music or Bookmarks, each from its
// feature (openView); with Use last view, the view it was left in, in any window, for an
// hour after it was left. The features tell the core which view is open (noteView). ----
const LAST_VIEW_MS = 60 * 60 * 1000;
let viewNow = 'tabs';
function noteView(name) {
  viewNow = name;
  chrome.storage.local.set({ lastView: { view: name, at: Date.now() } }).catch(() => {});
}
// the hour counts from when the panel was left
hook('hidden', () => noteView(viewNow));
addEventListener('pagehide', () => noteView(viewNow));
async function openHomeView() {
  let want = settings.homeView || 'tabs';
  if (settings.rememberView) {
    const { lastView } = await chrome.storage.local.get('lastView');
    if (lastView && Date.now() - lastView.at < LAST_VIEW_MS) want = lastView.view;
  }
  if (want !== 'tabs') callHooks('openView', want);
}
