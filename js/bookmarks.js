// The bookmarks view (B): Chrome's own bookmarks, nothing kept here. Its top folders (Bookmarks
// bar, Other bookmarks…) look like windows, folders inside fold like groups, and bookmarks sit
// on their own faint warm background (Settings › Bookmarks background) so they never pass for
// open tabs. A click opens one; search looks through titles and addresses.

const bm = { tree: null, open: new Set(), loaded: false, timer: 0 };

const ICON_FOLDER = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M1.8 4.2c0-.7.5-1.2 1.2-1.2h3l1.4 1.5h5.6c.7 0 1.2.5 1.2 1.2v6.1c0 .7-.5 1.2-1.2 1.2H3c-.7 0-1.2-.5-1.2-1.2z" ' +
  'fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>';

async function loadBookmarks() {
  try {
    const [root] = await chrome.bookmarks.getTree();
    bm.tree = root;
    if (!bm.loaded) for (const top of root.children || []) bm.open.add(top.id);
    bm.loaded = true;
  } catch (e) { bm.tree = null; }
}

function setBookmarksView(on) {
  if (on && ui.audio) setSoundView(false);
  ui.bookmarks = on;
  document.body.classList.toggle('bmview', on);
  $('bmBtn').setAttribute('aria-pressed', String(on));
  $('bmBtn').title = on ? 'Back to all tabs' : "Bookmarks: Chrome's own, to open from here";
  if (on) loadBookmarks().then(render); else render();
}

const bmCount = (n) => (n.children || []).reduce((sum, c) => sum + (c.url ? 1 : bmCount(c)), 0);

function renderBookmarksView() {
  if (!bm.tree) return [el('div', 'empty', bm.loaded ? 'No bookmarks.' : 'Reading your bookmarks…')];
  if (ui.query) return renderBookmarkHits();
  const tops = (bm.tree.children || []).filter((t) => (t.children || []).length);
  if (!tops.length) return [el('div', 'empty', 'No bookmarks.')];
  return tops.map((top) => {
    const open = bm.open.has(top.id);
    const box = el('div', 'wbox bmbox' + (open ? ' open' : ''));
    box.dataset.fold = 'bm:' + top.id;
    const head = el('div', 'row whead');
    head.tabIndex = 0;
    head.setAttribute('aria-expanded', String(open));
    headLayout(head, open, el('span', 'name', top.title || 'Bookmarks'), [el('span', 'rowcount', String(bmCount(top)))]);
    const toggle = () => { open ? bm.open.delete(top.id) : bm.open.add(top.id); render(); };
    head.onclick = toggle;
    head.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
    box.append(head);
    if (open) {
      const inner = el('div', 'inner');
      inner.append(...(top.children || []).map(bmNode));
      box.append(inner);
    }
    return box;
  });
}

function bmNode(n) {
  return n.url ? bmRow(n) : bmFolder(n);
}

function bmFolder(n) {
  const open = bm.open.has(n.id);
  const box = el('div', 'bmfolder' + (open ? ' open' : ''));
  box.dataset.fold = 'bm:' + n.id;
  const row = el('div', 'row bmfrow');
  row.tabIndex = 0;
  row.setAttribute('aria-expanded', String(open));
  const icon = el('span', 'bmficon');
  icon.innerHTML = ICON_FOLDER;
  row.append(chevron(open), icon, highlighted('name', n.title || '(no name)'), el('span', 'rowcount', String(bmCount(n))));
  const toggle = () => { open ? bm.open.delete(n.id) : bm.open.add(n.id); render(); };
  row.onclick = toggle;
  row.onkeydown = (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } };
  row.oncontextmenu = (e) => openMenu(e, [
    ['Open all ' + bmCount(n) + ' here', () => openBookmarks(bmLinks(n), false)],
    ['Open all in a new window', () => openBookmarks(bmLinks(n), true)]
  ]);
  box.append(row);
  if (open) {
    const inner = el('div', 'inner');
    inner.append(...(n.children || []).map(bmNode));
    if (!(n.children || []).length) inner.append(el('div', 'empty small', 'Empty folder'));
    box.append(inner);
  }
  return box;
}

const bmLinks = (n) => (n.children || []).flatMap((c) => (c.url ? [c.url] : bmLinks(c)));

function bmRow(n, path) {
  const row = el('div', 'tab bmrow');
  row.title = (n.title || '') + '\n' + n.url;
  const img = el('img');
  img.src = favicon(n.url);
  img.alt = '';
  img.loading = 'lazy';
  row.append(img, highlighted('tname', n.title || n.url));
  if (path) row.append(el('span', 'bmpath', path));
  row.onclick = (e) => run(() => openBookmark(n.url, e.ctrlKey || e.metaKey));
  row.onauxclick = (e) => { if (e.button === 1) run(() => openBookmark(n.url, true)); };
  row.oncontextmenu = (e) => openMenu(e, [
    ['Open', () => openBookmark(n.url, false)],
    ['Open in the background', () => openBookmark(n.url, true)],
    ['Open in a new window', () => chrome.windows.create({ url: n.url })],
    null,
    ['Copy link', () => navigator.clipboard.writeText(n.url)],
    ['Delete bookmark', async () => {
      if (!confirm(`Delete the bookmark "${n.title || n.url}"?\n\nIt is removed from Chrome's bookmarks.`)) return;
      await chrome.bookmarks.remove(n.id);
    }, null, 'trash']
  ]);
  return row;
}

// a bookmark opens in a new tab of the window this panel belongs to
async function openBookmark(url, background) {
  const win = await chrome.windows.getCurrent();
  await chrome.tabs.create({ url, windowId: win.id, active: !background });
}
async function openBookmarks(urls, newWindow) {
  if (!urls.length) return;
  if (urls.length > 15 && !confirm(`Open ${urls.length} bookmarks?`)) return;
  if (newWindow) {
    const w = await chrome.windows.create({ url: urls[0] });
    for (const u of urls.slice(1)) await chrome.tabs.create({ windowId: w.id, url: u, active: false });
    return;
  }
  const win = await chrome.windows.getCurrent();
  for (const u of urls) await chrome.tabs.create({ windowId: win.id, url: u, active: false });
}

// searching: every bookmark whose title or address matches, with the folder it is in
function renderBookmarkHits() {
  const q = ui.query.toLowerCase();
  const hits = [];
  const walk = (n, path) => {
    for (const c of n.children || []) {
      if (c.url) {
        if ((c.title || '').toLowerCase().includes(q) || c.url.toLowerCase().includes(q)) hits.push([c, path.join(' › ')]);
      } else walk(c, [...path, c.title || '']);
    }
  };
  walk(bm.tree, []);
  if (!hits.length) return [el('div', 'empty', 'No bookmarks match the search.')];
  const box = el('div', 'wbox bmbox open');
  box.append(el('div', 'row whead', 'Bookmarks found: ' + hits.length));
  const inner = el('div', 'inner');
  inner.append(...hits.slice(0, 300).map(([n, p]) => bmRow(n, p)));
  box.append(inner);
  return [box];
}

function bmAllFolders(n, out = []) {
  for (const c of n.children || []) if (!c.url) { out.push(c.id); bmAllFolders(c, out); }
  return out;
}

$('bmBtn').onclick = () => setBookmarksView(!ui.bookmarks);

// Chrome's bookmarks changed (here or anywhere): read them again while the view is open
function bookmarksChanged() {
  if (!ui.bookmarks) return;
  clearTimeout(bm.timer);
  bm.timer = setTimeout(() => loadBookmarks().then(render), 150);
}
for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
  if (chrome.bookmarks[ev]) chrome.bookmarks[ev].addListener(bookmarksChanged);
}
