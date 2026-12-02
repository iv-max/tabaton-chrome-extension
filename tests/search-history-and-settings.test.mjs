// The panel's own list of recent searches (a click beside it only closes it), the go-to dot on
// folded windows and groups, and the Settings window's sections and rows

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma'], height: 800 });
const { panel, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);

await panel.evaluate(async (base) => {
  const me = await chrome.windows.getCurrent();
  const tabs = await chrome.tabs.query({ windowId: me.id });
  const ids = tabs.filter((t) => /beta|gamma/.test(t.url)).map((t) => t.id);
  const g = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId: me.id } });
  await chrome.tabGroups.update(g, { title: 'Work', color: 'blue' });
  await chrome.windows.create({ url: base + 'delta.html' });
}, base);
await panel.bringToFront();
await wait(2500);

// ---- recent searches ----
ok('the browser keeps no search history of its own here', await panel.evaluate(() => document.getElementById('search').autocomplete === 'off'));
await panel.fill('#search', 'alpha');
await wait(2000);
await panel.fill('#search', 'delta');
await wait(2000);
await panel.fill('#search', 'd');
await wait(2000);
let kept = await panel.evaluate(async () => (await chrome.storage.local.get('searches')).searches);
ok('searches are remembered, newest first, one letter is not', JSON.stringify(kept) === '["delta","alpha"]', JSON.stringify(kept));
await panel.fill('#search', '');
await wait(300);

await panel.click('#search');
await wait(300);
let menu = await panel.evaluate(() => {
  const m = document.getElementById('menu');
  return { shown: !m.hidden, head: (m.querySelector('.mhead') || {}).textContent, items: [...m.querySelectorAll('button .ml')].map((b) => b.textContent),
    focus: document.activeElement.id };
});
ok('a click on the empty field lists recent searches', menu.shown && menu.head === 'Recent searches' &&
  JSON.stringify(menu.items) === '["delta","alpha","Clear search history"]', JSON.stringify(menu));
ok('  ...and the cursor stays in the field', menu.focus === 'search', menu.focus);
await shot(panel, 'recent-searches');

// a click beside the list closes it and does nothing else: the tab under it is not opened
const before = await panel.evaluate(async () => {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return t.id;
});
// a tab row below the list (at a bigger text size the list covers the first rows), left half, away
// from the buttons that appear on hover
const tabRow = await panel.evaluate(() => {
  const bottom = document.getElementById('menu').getBoundingClientRect().bottom;
  const row = [...document.querySelectorAll('.tab')].map((t) => t.getBoundingClientRect()).find((r) => r.top > bottom + 4);
  return row && { x: row.x, y: row.y, width: row.width, height: row.height };
});
await panel.mouse.click(tabRow.x + Math.min(60, tabRow.width / 3), tabRow.y + tabRow.height / 2);
await wait(500);
const after = await panel.evaluate(async () => {
  const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  return { id: t.id, menu: !document.getElementById('menu').hidden };
});
ok('a click beside the list only closes it', !after.menu && after.id === before, JSON.stringify({ before, after }));

await panel.click('#search');
await wait(300);
await panel.locator('#menu button', { hasText: 'alpha' }).click();
await wait(500);
const picked = await panel.evaluate(() => ({ v: document.getElementById('search').value, q: ui.query,
  rows: [...document.querySelectorAll('#list .tab')].length }));
ok('picking a search puts it in the field and searches', picked.v === 'alpha' && picked.q === 'alpha', JSON.stringify(picked));
await panel.fill('#search', '');
await wait(300);
await panel.click('#search');
await wait(300);
await panel.locator('#menu button', { hasText: 'Clear search history' }).click();
await wait(400);
kept = await panel.evaluate(async () => (await chrome.storage.local.get('searches')).searches);
await panel.click('#search');
await wait(300);
const none = await panel.evaluate(() => document.getElementById('menu').hidden);
ok('Clear search history empties it, and the empty list does not open', Array.isArray(kept) && kept.length === 0 && none, JSON.stringify(kept));
await panel.keyboard.press('Escape');

// ---- the go-to dot on folded windows and groups ----
await panel.click('#collapseBtn');
await wait(600);
const head = panel.locator('.winbox > .whead').first();
await head.hover({ position: { x: (await head.boundingBox()).width * 0.9, y: 8 } });   // (1.5.21: the buttons live in the header's right part)
await wait(200);
const dot = await panel.evaluate(() => {
  const box = document.querySelector('.winbox');
  const d = box.querySelector(':scope > .whead .dotbtn');
  return { open: box.classList.contains('open'), dot: !!d && getComputedStyle(d).display !== 'none' && d.getBoundingClientRect().width > 0 };
});
ok('a folded window still has its go-to dot', !dot.open && dot.dot, JSON.stringify(dot));
await panel.click('#expandBtn');
await wait(600);
await wait(800);
await panel.locator('.ghead', { hasText: 'Work' }).first().locator('.chev').click();
await wait(600);
const ghead = panel.locator('.ghead', { hasText: 'Work' }).first();
await ghead.hover();
await wait(200);
const gdot = await panel.evaluate(() => {
  const h = [...document.querySelectorAll('.ghead')].find((x) => x.textContent.includes('Work'));
  const box = h.parentElement;
  const d = h.querySelector('.dotbtn');
  return { open: box.classList.contains('open'), dot: !!d && d.getBoundingClientRect().width > 0 };
});
ok('a folded group still has its go-to dot', !gdot.open && gdot.dot, JSON.stringify(gdot));

// ---- a playing tab: the speaker sits left of its icon, the name does not move ----
const spk = await panel.evaluate(() => {
  const t = Object.values(data.tabById).find((x) => /alpha/.test(x.url));
  const row = () => [...document.querySelectorAll('.tab')].find((r) => r.textContent.includes('Page alpha'));
  const before = row().querySelector('.tname').getBoundingClientRect().left;
  t.audible = true;
  render();
  const r = row(), sp = r.querySelector('.tabsound'), img = r.querySelector('img');
  const res = { before, after: r.querySelector('.tname').getBoundingClientRect().left, sp: !!sp,
    leftOfIcon: !!sp && sp.getBoundingClientRect().right <= img.getBoundingClientRect().left + 1,
    anim: sp && getComputedStyle(sp).animationName, oldMark: !!r.querySelector('.state.sound') };
  t.audible = false;
  render();
  return res;
});
ok('a playing tab: the pulsing speaker sits left of its icon and the name stays put', spk.sp && spk.leftOfIcon && spk.anim === 'speaker' &&
  Math.abs(spk.before - spk.after) < 0.5 && !spk.oldMark, JSON.stringify(spk));

// ---- Settings: sections, rows, hints ----
const sp = await run.settingsPage();
const lay = await sp.evaluate(() => {
  // (1.5.66: a heading may carry an "i" and a drawn button after its words)
  const hName = (h) => (h.dataset.i18n ? h : h.querySelector('[data-i18n]') || h).textContent;
  const parts = [...document.querySelectorAll('h2.part')].map(hName);
  const styles = [...document.querySelectorAll('h2.part')].find((h) => hName(h) === 'Styles');
  const after = (id) => !!(styles.compareDocumentPosition(document.getElementById(id)) & Node.DOCUMENT_POSITION_FOLLOWING);
  const sameLine = (a, b) => Math.abs(document.getElementById(a).getBoundingClientRect().top - document.getElementById(b).getBoundingClientRect().top) < 8;
  const every = document.getElementById('setBackupEvery').closest('.opt');
  const rows = [...document.querySelectorAll('.opt')].filter((r) => r.offsetParent);
  const tall = rows.filter((r) => r.getBoundingClientRect().height > 40).map((r) => r.textContent.trim().slice(0, 30));
  const sm = [...document.querySelectorAll('h2.part')].find((h) => hName(h) === 'Sound menu');
  const next = [...document.querySelectorAll('h2.part')].find((h) => sm.compareDocumentPosition(h) & Node.DOCUMENT_POSITION_FOLLOWING);
  const inSound = (id) => { const n = document.getElementById(id); return !!(sm.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING) && !(next && next.compareDocumentPosition(n) & Node.DOCUMENT_POSITION_FOLLOWING); };
  return { parts, font: after('setFontUp') && !inSound('setFontUp'), soundMenu: inSound('setSoundHints') && inSound('setShowTime') && inSound('setSoundColor') &&
      document.getElementById('setSoundHints').parentElement.textContent.trim() === 'Show hints on hover',
    frame: document.getElementById('setFrameLink').closest('.opt') === document.getElementById('setFrame').closest('.opt') && sameLine('setFrameLink', 'setFrame'),
    btn: document.getElementById('setBtnLink').closest('.opt') === document.getElementById('setBtnBg').closest('.opt'),
    linkText: document.getElementById('setBtnLink').parentElement.textContent.trim(),
    every: every.title, everyText: every.textContent.replace(/\s+/g, ' ').trim(), tall };
});
ok('Settings: Sound menu, Automatic backup, Snapshots, Bookmarks, Styles (Active tab style inside since 1.5.56), Language, Fun at the bottom, each under a line (1.5.13, 1.5.29, 1.5.61)', JSON.stringify(lay.parts) === '["Sound menu","Automatic backup","Snapshots (Recently restored)","Bookmarks","Styles","Language","Fun"]', JSON.stringify(lay.parts));
ok('  ...the text controls under Styles; hints, Show time always and the music button colour in Sound menu', lay.font && lay.soundMenu, JSON.stringify(lay));
ok('  ..."Same as header" sits on the Frame colour and Buttons background rows', lay.frame && lay.btn && lay.linkText === 'Same as header', JSON.stringify(lay));
ok('  ..."only if something changed" is a hint on the minutes', lay.every === 'A backup is saved only if something changed' && lay.everyText === 'Every minutes', lay.everyText);
ok('  ...no row breaks onto two lines', lay.tall.length === 0, JSON.stringify(lay.tall));
await shot(sp, 'settings-sections', { fullPage: true });
await sp.close();

// the Settings window: glued just left of the panel (5 px apart), from the panel's top, as tall as
// its settings at most the panel's height, between one and one and a half panels wide, following
// the browser window, never maximized, its text always the panel's size
const host = await panel.evaluate(async () => {
  const w = await chrome.windows.getCurrent();
  await chrome.windows.update(w.id, { left: 0, width: 1100 });
  return (await chrome.windows.get(w.id)).id;
});
await wait(500);
await panel.evaluate(() => openSettingsWindow());
await wait(1500);
const popInfo = () => panel.evaluate(async (host) => {
  const [w] = await chrome.windows.getAll({ windowTypes: ['popup'], populate: true });
  const h = await chrome.windows.get(host);
  const st = await chrome.storage.local.get(['panelBox', 'settingsW']);
  return w && { id: w.id, left: w.left, top: w.top, width: w.width, height: w.height, state: w.state, url: w.tabs[0].url,
    hostLeft: h.left, hostTop: h.top, hostWidth: h.width, hostHeight: h.height, ...st };
}, host);
let pop = await popInfo();
ok('Settings open in a small window that knows the panel it belongs to', pop && /settings\.html\?host=\d+$/.test(pop.url) &&
  pop.panelBox && pop.panelBox.w === 360 && pop.panelBox.h === 800, JSON.stringify(pop));
const glued = (p) => p.left === p.hostLeft + p.hostWidth - 360 - 5 - p.width && p.top === p.hostTop + p.hostHeight - 800 && p.height <= 800;
ok('  ...at first as wide as the panel, and that width is not taken for a choice of yours', pop.width === 360 && glued(pop) && !pop.settingsW, JSON.stringify(pop));
await panel.evaluate((id) => chrome.windows.update(id, { width: 300 }), pop.id);
await wait(1500);
pop = await popInfo();
ok('  ...never narrower than the panel, glued 5 px left of it', pop.width === 360 && pop.settingsW === 360 && glued(pop), JSON.stringify(pop));
await panel.evaluate((id) => chrome.windows.update(id, { left: 0, width: 700 }), pop.id);
await wait(1500);
pop = await popInfo();
ok('  ...never wider than one and a half panels', pop.width === 540 && pop.settingsW === 540 && glued(pop), JSON.stringify(pop));
await panel.evaluate((id) => chrome.windows.update(id, { width: 420 }), pop.id);
await wait(1500);
pop = await popInfo();
ok('  ...a width in between is kept', pop.width === 420 && pop.settingsW === 420 && glued(pop), JSON.stringify(pop));
await panel.evaluate((id) => chrome.windows.update(id, { left: 40, top: 40 }), pop.id);
await wait(1500);
pop = await popInfo();
ok('  ...moved away, it goes back to the panel', glued(pop), JSON.stringify(pop));
await panel.evaluate((host) => chrome.windows.update(host, { left: 20, width: 1000 }), host);
await wait(1500);
pop = await popInfo();
ok('  ...the browser window moves or resizes: Settings follow it', pop.hostLeft === 20 && glued(pop), JSON.stringify(pop));
await panel.evaluate((id) => chrome.windows.update(id, { state: 'maximized' }), pop.id);
await wait(1500);
pop = await popInfo();
ok('  ...maximized, it comes back to its place', pop.state === 'normal' && glued(pop), JSON.stringify(pop));
const popPage = run.ctx.pages().find((p) => p.url().includes('/settings.html?host='));
// as tall as its settings: with room to spare it would end right under the last row
const tall = await popPage.evaluate(() => {
  glue.ph = 5000;
  const want = wantedHeight();
  const content = document.querySelector('main').getBoundingClientRect().height;
  return { want, content, frame: outerHeight - innerHeight };
});
ok('  ...as tall as its settings, no empty space under them (at most the panel\'s height)', tall.want === Math.ceil(tall.content) + tall.frame && pop.height === 800,
  JSON.stringify({ tall, h: pop.height }));
await popPage.setViewportSize({ width: 220, height: 800 });
await wait(500);
const size = await popPage.evaluate(() => getComputedStyle(document.documentElement).fontSize);
ok('  ...its text stays the panel\'s size', size === '14px', size);
await panel.evaluate((id) => chrome.windows.remove(id), pop.id);
await wait(500);

await finish(run);
