// the ⋯ menu, the Settings window and the colours it sets

$('moreBtn').onclick = (e) => openMenu(e, [
  ['Settings', openSettingsWindow, null, 'gear'],
  null,
  ['Back up everything to bookmarks', backupAll],
  ['Export session to file', exportAll],
  ['Import from file', async () => $('importFile').click()],
  null,
  ['Show tips', async () => openSheet('tips', 'tipsClose'), null, 'help']
]);

// Settings open in a small window glued to the left edge of this panel, as tall as the panel,
// so every change can be watched here as it happens; the window keeps itself in place
// (settings-page.js) and closes when you click back in Chrome
function notePanelBox() { return chrome.storage.local.set({ panelBox: { w: window.innerWidth, h: window.innerHeight } }); }
let boxTimer = 0;
addEventListener('resize', () => { clearTimeout(boxTimer); boxTimer = setTimeout(notePanelBox, 300); });

async function openSettingsWindow() {
  const url = chrome.runtime.getURL('settings.html');
  const open = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find((c) => (c.documentUrl || '').startsWith(url));
  if (open && open.windowId >= 0) {
    await chrome.windows.update(open.windowId, { focused: true });
    return;
  }
  const cur = await chrome.windows.getCurrent();
  await notePanelBox();
  const { settingsW } = await chrome.storage.local.get('settingsW');
  // as wide as the panel, unless you made it wider (up to one and a half of it)
  const pw = window.innerWidth;
  const width = Math.min(Math.round(pw * 1.5), Math.max(pw, settingsW || pw));
  const height = Math.min(window.innerHeight, cur.height || window.innerHeight);
  // the side panel sits at the right edge of the browser window and runs to its bottom; Settings
  // stand 5 px left of it; a window too near the screen's edge for that gets Settings at the edge
  const sx = screen.availLeft || 0, sy = screen.availTop || 0;
  const left = Math.max(sx, (cur.left || 0) + (cur.width || 1200) - pw - 5 - width);
  const top = Math.max(sy, (cur.top || 0) + (cur.height || 800) - height);
  const opts = { url: url + '?host=' + cur.id, type: 'popup', width, height, left, top, focused: true };
  try { await chrome.windows.create(opts); }
  catch (e) { await chrome.windows.create({ url: opts.url, type: 'popup', width, height, focused: true }); }
}

// colours live in CSS variables, so changing them needs no redraw; the layout is a class
function applyWindowStyle() {
  const c = colorsNow();
  const root = document.documentElement.style;
  const set = (k, v) => (v ? root.setProperty(k, v) : root.removeProperty(k));
  const ink = (hex) => (needsDarkText(hex) ? '#202124' : '#ffffff');
  set('--head-bg', c.headBg);
  set('--head-fg', c.headBg ? ink(c.headBg) : '');
  set('--head-accent', c.headBg ? (needsDarkText(c.headBg) ? '#1a73e8' : '#d2e3fc') : '');
  set('--win-frame', c.frameLink ? 'var(--head-bg, var(--hover))' : c.frame);
  const btn = c.btnLink ? c.headBg : c.btnBg;
  set('--btn-bg', c.btnLink ? 'var(--head-bg, var(--hover))' : c.btnBg);
  set('--btn-fg', btn ? ink(btn) : '');
  root.setProperty('--win-bg', c.bgAlpha ? fade(c.bg, c.bgAlpha / 100) : 'transparent');
  root.setProperty('--panel-tint', c.panelAlpha ? fade(c.panelBg, c.panelAlpha / 100) : 'transparent');
  const sc = /^#[0-9a-f]{6}$/i.test(settings.soundColor || '') ? settings.soundColor : DEFAULT_SETTINGS.soundColor;
  root.setProperty('--sound', sc);
  // bookmarks: their own colour (or the theme's faint warm grey) at the opacity chosen
  const bmA = Number.isFinite(Number(settings.bmAlpha)) ? Math.min(100, Math.max(0, Number(settings.bmAlpha))) : 100;
  root.setProperty('--bm-bg', /^#[0-9a-f]{6}$/i.test(settings.bmBg || '') ? fade(settings.bmBg, bmA / 100)
    : bmA === 100 ? 'var(--bm-base)' : `color-mix(in srgb, var(--bm-base) ${bmA}%, transparent)`);
  root.setProperty('--sound-bg', fade(sc, 0.14));
  root.setProperty('--lh', String(Math.round(lineSpacing(settings) * 1000) / 1000));
  const lw = letterWidthOf(settings), lhs = letterHeightOf(settings);
  root.setProperty('--lw', String(lw / 100));
  root.setProperty('--lhs', String(lhs / 100));
  document.body.classList.toggle('squash', lw !== 100 || lhs !== 100);
  document.body.classList.toggle('timealways', !!settings.showTime);
  // the B button (bookmarks) can be left out; gone while its view is open, the view closes too
  const bmb = document.getElementById('bmBtn');
  if (bmb) {
    bmb.hidden = settings.bmButton === false;
    if (bmb.hidden && ui.bookmarks && typeof setBookmarksView === 'function') setTimeout(() => setBookmarksView(false));
  }
  document.body.classList.toggle('lay-compact', settings.layout === 'compact');
  document.body.classList.toggle('lay-edge', settings.layout === 'edge');
}

function openSheet(id, focusId) {
  closeMenu();
  $(id).hidden = false;
  $(focusId).focus();
}
function closeSheets() { $('tips').hidden = true; }

$('tips').addEventListener('click', (e) => { if (e.target === $('tips')) closeSheets(); });
$('tipsClose').onclick = closeSheets;
