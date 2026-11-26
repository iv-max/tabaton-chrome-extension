// Version 1.37: the open tab on its own background (Settings › Active tab: background, frame, pulse),
// the picked closed list a lighter shade of its header, the tabs' memory as an amount, buttons whose
// text is never selected, "Save everything to bookmarks" into the Tabaton folder, the store summary
// in the manifest; the sound view's always-shown rows, the play/pause next to Bypass, the full tab's
// corners in the tab list, the device list read again when names are allowed, its settings that stop
// growing; and the zoom of each tab.

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'long', 'video'], height: 860 });
const { panel, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await panel.bringToFront();
await wait(2000);
const rowOf = (text) => `[...document.querySelectorAll('.tab')].find((r) => r.textContent.includes('${text}'))`;

// ---- the open tab ----
const act = await panel.evaluate(() => {
  const r = document.querySelector('.tab.active');
  const b = r && getComputedStyle(r, '::before');
  return r && { bg: b.backgroundColor, inset: b.left, bold: getComputedStyle(r.querySelector('.tname')).fontWeight, sel: getComputedStyle(r.querySelector('button, .tname')).userSelect };
});
ok('the open tab: bold, on a light grey background inset from the row\'s ends', act && act.bg !== 'rgba(0, 0, 0, 0)' && act.inset === '3px' && Number(act.bold) >= 600, JSON.stringify(act));
const btnSel = await panel.evaluate(() => ['zoomIn', 'expandBtn', 'moreBtn'].map((id) => getComputedStyle(document.getElementById(id)).userSelect));
ok('  ...buttons never get their text selected', btnSel.every((v) => v === 'none'), JSON.stringify(btnSel));

const sp = await run.settingsPage();
await sp.evaluate(() => { const c = document.getElementById('setActiveBg'); c.value = '#ffcc00'; c.dispatchEvent(new Event('input', { bubbles: true })); });
await sp.evaluate(() => { const r = document.getElementById('setActiveAlpha'); r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); });
await sp.check('#setActiveFrame');
await sp.check('#setPulseBg');
await wait(600);
const styled = await panel.evaluate(() => {
  const r = document.querySelector('.tab.active');
  const b = getComputedStyle(r, '::before'), f = getComputedStyle(r, '::after');
  return { bg: b.backgroundColor, frame: f.borderTopWidth, pulse: b.animationName };
});
ok('Settings › Active tab: your colour at its opacity, a frame, a pulse', styled.bg === 'rgba(255, 204, 0, 0.5)' && parseFloat(styled.frame) >= 1 && styled.pulse === 'activepulse', JSON.stringify(styled));
await sp.click('#setActiveBgReset');
await sp.click('#setActiveFrameReset');
await sp.uncheck('#setPulseBg');
await wait(400);
const back = await panel.evaluate(() => { const r = document.querySelector('.tab.active'); return { frame: getComputedStyle(r, '::after').borderTopWidth, pulse: getComputedStyle(r, '::before').animationName }; });
ok('  ...Default takes them back', back.frame === '0px' && back.pulse === 'none', JSON.stringify(back));
// Sound menu: the rows always shown
const soundMenu = await sp.evaluate(() => ['setShowPlayer', 'setShowVolume', 'setShowDucker'].map((id) => document.getElementById(id).checked));
ok('Settings › Sound menu: always show the player\'s buttons and Volume (on), Ducker (off)', JSON.stringify(soundMenu) === '[true,true,false]', JSON.stringify(soundMenu));
// a device list read again when the names are allowed in the small window
await panel.evaluate(() => { window.__devReads = 0; const real = loadDevices; loadDevices = async () => { window.__devReads++; return real(); }; });
await sp.evaluate(() => chrome.runtime.sendMessage({ type: 'devicesAllowed' }).catch(() => {}));
await wait(400);
ok('the device list is read again as soon as the names are allowed', await panel.evaluate(() => window.__devReads) >= 1);
await sp.close();

// ---- the closed lists as tabs: the picked one a lighter shade of the header ----
await panel.evaluate(async () => { const [b] = await chrome.tabs.query({ url: '*://*/beta.html' }); await chrome.tabs.remove(b.id);
  await chrome.storage.local.set({ settings: { ...settings, closedView: 'tabs' } }); });
await wait(1800);
const strip = await panel.evaluate(() => {
  const on = document.querySelector('.cttab.on'), head = document.querySelector('.ctstrip');
  const sum = (c) => { const n = (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number); return n.reduce((a, b) => a + b, 0) * (c.startsWith('color(') ? 255 : 1); };
  return on && { on: getComputedStyle(on).backgroundColor, head: getComputedStyle(head).backgroundColor, lighter: sum(getComputedStyle(on).backgroundColor) > sum(getComputedStyle(head).backgroundColor) };
});
ok('Recently closed as tabs: the picked list is a lighter shade of the header', strip && strip.lighter, JSON.stringify(strip));
await panel.evaluate(() => chrome.storage.local.set({ settings: { ...settings, closedView: 'separate', showMem: true } }));
await wait(500);

// ---- the bottom line: the tabs' memory as an amount ----
await wait(4000);
const foot = await panel.evaluate(() => document.getElementById('stats').textContent);
ok('the bottom line shows how much memory the tabs take, not a share', /tabs [\d.]+G/.test(foot) && !/tabs \d+%/.test(foot), foot);

// ---- ⋯ Save everything to bookmarks, into Tabaton (an old "Tab groups backup" folder is renamed) ----
const saved = await panel.evaluate(async () => {
  const [root] = await chrome.bookmarks.getTree();
  const other = root.children.find((n) => n.folderType === 'other') || root.children[1];
  const old = await chrome.bookmarks.create({ parentId: other.id, title: 'Tab groups backup' });
  const [a] = await chrome.tabs.query({ url: '*://*/alpha.html' });
  const g = await chrome.tabs.group({ tabIds: [a.id] });
  await chrome.tabGroups.update(g, { title: 'Keep' });
  await new Promise((r) => setTimeout(r, 1200));
  window.confirm = () => true;
  await saveAllToBookmarks();
  const [same] = await chrome.bookmarks.get(old.id);
  const kids = await chrome.bookmarks.getChildren(old.id);
  return { title: same.title, kids: kids.map((k) => k.title) };
});
await panel.click('#moreBtn');
await wait(200);
const more = await panel.evaluate(() => [...document.querySelectorAll('#menu > button')].map((b) => b.textContent.trim()));
await panel.keyboard.press('Escape');
await panel.mouse.click(5, 400);
ok('⋯ "Save everything to bookmarks" saves into the Tabaton folder (the old folder renamed)', saved.title === 'Tabaton' && saved.kids.includes('Keep') &&
  more.includes('Save everything to bookmarks'), JSON.stringify({ saved, more }));
const desc = await panel.evaluate(() => chrome.runtime.getManifest().description);
ok('the manifest carries the store summary (1.46: it starts with what Tabaton is built for)', desc.startsWith('Tabaton is built to conduct hundreds of tabs, dozens of groups and many windows') && desc.length <= 132, desc);

// ---- the sound view ----
await panel.click('#soundBtn');
await wait(3500);
const order = await panel.evaluate(() => [...document.querySelector('.sndtools').children].map((b) => b.id));
ok('the play/pause for everything sits right of Bypass, before the crossed duck', JSON.stringify(order) === '["sndDefault","sndBypass","sndAutoAll","sndPlayAll","sndDuckOff","sndSoloOff"]', JSON.stringify(order));
const quick = await panel.evaluate(() => {
  const b = [...document.querySelectorAll('.sndbox')].find((x) => x.querySelector('.sndrow[title$="long.html"]'));
  const q = b && b.querySelector('.sndquick');
  return { open: b && b.classList.contains('open'), player: !!(q && q.querySelector('.sndbtns')), volume: !!(q && q.querySelector('.sndopt')), ducker: !!(q && q.querySelector('.sndducker')) };
});
ok('a folded sound tab shows its player\'s buttons and Volume under its line, without opening', !quick.open && quick.player && quick.volume && !quick.ducker, JSON.stringify(quick));
await panel.evaluate(() => chrome.storage.local.set({ settings: { ...settings, soundShowDucker: true } }));
await wait(600);
ok('  ...and Ducker too when chosen', await panel.evaluate(() => !!document.querySelector('.sndquick .sndducker')));
// at the biggest text the open settings stay inside the panel
await panel.evaluate(() => setZoom(ZOOM_MAX));
await panel.evaluate(() => { for (const id of Object.keys(sound.found)) sound.open.add(Number(id)); render(); });
await wait(500);
const fits = await panel.evaluate(() => [...document.querySelectorAll('.sndctl .sndducker, .sndctl .sndbtns')].every((r) => r.getBoundingClientRect().right <= innerWidth + 0.5));
ok('at the biggest text, "Dim others to" and the player row stay inside the panel', fits);
await shot(panel, 'sound-big-text');
await panel.evaluate(() => { setZoom(ZOOM_DEFAULT); sound.open.clear(); render(); });

// a full tab: its corners at the end of its row in the tab list, black; a press puts the video back
await panel.evaluate(async () => { const [v] = await chrome.tabs.query({ url: '*://*/video.html' }); await fullTab(data.tabById[v.id], true); });
await panel.click('#soundBtn');
await wait(1500);
const corner = await panel.evaluate(() => {
  const r = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('video') || x.title.includes('video.html'));
  const b = r && r.querySelector('.tabfull');
  return b && { last: r.lastElementChild === b, color: getComputedStyle(b).color };
});
ok('a full tab shows its four corners at the end of its row in the tab list', corner && corner.last, JSON.stringify(corner));
await panel.locator('.tab .tabfull').click();
await wait(1500);
const after = await panel.evaluate(async () => {
  const [v] = await chrome.tabs.query({ url: '*://*/video.html' });
  const [r] = await chrome.scripting.executeScript({ target: { tabId: v.id }, world: 'MAIN', func: () => !!window.__tgpFull });
  return { full: r.result, mark: !!document.querySelector('.tab .tabfull') };
});
ok('  ...a press puts the video back and the corners go', !after.full && !after.mark, JSON.stringify(after));

// ---- the zoom of each tab ----
await panel.click('#zoomBtn');
await wait(800);
const z1 = await panel.evaluate(() => [...document.querySelectorAll('.zoomrow .zoomval')].map((v) => v.textContent));
ok('the magnifier shows each tab\'s zoom', z1.length >= 3 && z1.every((t) => /^\d+%$/.test(t)), JSON.stringify(z1));
const ids = await panel.evaluate(async (base) => {
  const [a] = await chrome.tabs.query({ url: '*://*/alpha.html' });
  const b = await chrome.tabs.create({ url: base + 'alpha.html?twin', active: false });
  return { a: a.id, b: b.id };
}, base);
await wait(1500);
await panel.evaluate((id) => { const r = document.querySelector(`.tab[data-tid="${id}"] .zoomrow`); r.querySelectorAll('button')[2].click(); }, ids.a);
await wait(800);
const z2 = await panel.evaluate(async (ids) => ({ a: await chrome.tabs.getZoom(ids.a), b: await chrome.tabs.getZoom(ids.b),
  shown: document.querySelector(`.tab[data-tid="${ids.a}"] .zoomval`).textContent }), ids);
ok('  ...+ zooms that tab only, not the other tab of the same site', z2.a === 1.05 && z2.b === 1 && z2.shown === '105%', JSON.stringify(z2));
await panel.evaluate(async (ids) => { await chrome.tabs.update(ids.a, { url: location.origin.replace(/.*/, '') || 'about:blank' }); }, ids).catch(() => {});
await panel.evaluate(async ({ id, base }) => { await chrome.tabs.update(id, { url: base + 'gamma.html' }); }, { id: ids.a, base });
await wait(2000);
ok('  ...and the tab keeps its zoom when it goes to another page', await panel.evaluate((id) => chrome.tabs.getZoom(id), ids.a) === 1.05);
await panel.click('#zoomBtn');
await wait(400);
// on a slow machine the list is drawn again a little later: wait for it, up to 8 s
for (let i = 0; i < 32 && await panel.evaluate(() => document.querySelectorAll('.zoomrow').length) !== 1; i++) await wait(250);
// (what stays on, with each row's tab and the zoom Chrome says it has, to tell a slow redraw from a real zoom)
const hidden = await panel.evaluate(async (id) => ({ rows: document.querySelectorAll('.zoomrow').length, own: !!document.querySelector(`.tab[data-tid="${id}"] .zoomrow`), blue: document.getElementById('zoomBtn').classList.contains('zoomleft'),
  left: await Promise.all([...document.querySelectorAll('.zoomrow')].map(async (r) => { const t = r.closest('.tab'); const tid = t && Number(t.dataset.tid);
    return [t && t.dataset.url, tid && await chrome.tabs.getZoom(tid).catch(() => null)]; })) }), ids.a);
ok('  ...the magnifier again hides the numbers but the zoomed tab\'s, which shows its zoom and keeps it; the magnifier stays blue (1.5.22)', hidden.rows === 1 && hidden.own && hidden.blue && await panel.evaluate((id) => chrome.tabs.getZoom(id), ids.a) === 1.05, JSON.stringify(hidden));
await shot(panel, 'zoom-and-active');

await finish(run);
