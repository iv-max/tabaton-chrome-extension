// Version 1.34: the line at the very bottom (counts, memory, the speedometer), B and the bookmarks
// view, holding a drag over a folded window to open it, the "Merge into" label above the header,
// the player in the sound view (time, progress, ±10 s, speed, next, volume on Bypass), the one
// play/pause for everything, and the bigger buttons on a tab.

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'long'], height: 860 });
const { panel, ctx, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);
const page = ctx.pages().find((p) => p.url().endsWith('/long.html'));
const ids = await panel.evaluate(async (base) => {
  const me = await chrome.windows.getCurrent();
  const [beta] = await chrome.tabs.query({ url: '*://*/beta.html' });
  const g = await chrome.tabs.group({ tabIds: [beta.id], createProperties: { windowId: me.id } });
  await chrome.tabGroups.update(g, { title: 'Work', color: 'blue' });
  const w2 = await chrome.windows.create({ url: base + 'gamma.html' });
  return { w1: me.id, w2: w2.id };
}, base);
await panel.bringToFront();
await wait(2500);

// ---- the bottom line ----
await wait(1200);
const foot = await panel.evaluate(() => {
  const f = document.getElementById('foot');
  const r = f.getBoundingClientRect();
  const bar = [...document.querySelectorAll('.toolbar > button')].map((b) => b.id);
  return { atBottom: Math.round(r.bottom) === innerHeight, text: document.getElementById('stats').textContent,
    speedo: !!f.querySelector('#perfBtn'), bar };
});
ok('the counts sit at the very bottom: windows, groups, tabs, then the memory', foot.atBottom &&
  /^Windows 2 · Groups 1 · Tabs \d+ · RAM [\d.]+ of [\d.]+G/.test(foot.text) && !/open|closed/.test(foot.text), foot.text);
ok('  ...the speedometer is at its end; B takes its old place up top', foot.speedo &&
  foot.bar.indexOf('bmBtn') > foot.bar.indexOf('zoomIn') && foot.bar.indexOf('bmBtn') < foot.bar.indexOf('soundBtn') && !foot.bar.includes('perfBtn'), JSON.stringify(foot.bar));
await panel.click('#perfBtn');
await wait(6000);
const load = await panel.evaluate(() => document.getElementById('stats').textContent);
ok('  ...pressed, it adds the load', /CPU \d+% · tabs CPU/.test(load), load);
await panel.click('#perfBtn');

// ---- B: Chrome's bookmarks ----
await panel.evaluate(async (base) => {
  const bar = (await chrome.bookmarks.getTree())[0].children[0];
  const f = await chrome.bookmarks.create({ parentId: bar.id, title: 'Study' });
  await chrome.bookmarks.create({ parentId: f.id, title: 'Delta page', url: base + 'delta.html' });
  await chrome.bookmarks.create({ parentId: f.id, title: 'Epsilon page', url: base + 'epsilon.html' });
  await chrome.bookmarks.create({ parentId: bar.id, title: 'Zeta page', url: base + 'zeta.html' });
}, base);
await panel.click('#bmBtn');
await wait(800);
let bmv = await panel.evaluate(() => ({ on: document.body.classList.contains('bmview'), pressed: document.getElementById('bmBtn').getAttribute('aria-pressed'),
  rows: [...document.querySelectorAll('.bmrow .tname')].map((n) => n.textContent), folders: [...document.querySelectorAll('.bmfrow .name')].map((n) => n.textContent),
  bg: document.querySelector('.bmrow') && getComputedStyle(document.querySelector('.bmrow')).backgroundColor, foot: document.getElementById('stats').textContent }));
ok('B shows Chrome\'s bookmarks: folders fold, bookmarks on a faint warm background', bmv.on && bmv.pressed === 'true' &&
  bmv.folders.includes('Study') && bmv.rows.includes('Zeta page') && bmv.bg === 'rgb(241, 238, 234)' && /^Bookmarks 3$/.test(bmv.foot), JSON.stringify(bmv));
await panel.locator('.bmfrow', { hasText: 'Study' }).click();
await wait(400);
bmv = await panel.evaluate(() => [...document.querySelectorAll('.bmrow .tname')].map((n) => n.textContent));
ok('  ...a folder opens', bmv.includes('Delta page') && bmv.includes('Epsilon page'), JSON.stringify(bmv));
await panel.fill('#search', 'epsilon');
await wait(400);
bmv = await panel.evaluate(() => ({ rows: [...document.querySelectorAll('.bmrow .tname')].map((n) => n.textContent),
  path: (document.querySelector('.bmrow .bmpath') || {}).textContent }));
ok('  ...search looks through them, with the folder each is in', JSON.stringify(bmv.rows) === '["Epsilon page"]' && /Study/.test(bmv.path || ''), JSON.stringify(bmv));
await panel.fill('#search', '');
await wait(300);
const tabsBefore = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/zeta.html' })).length);
await panel.locator('.bmrow', { hasText: 'Zeta page' }).click();
await wait(1200);
const tabsAfter = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/zeta.html' })).length);
ok('  ...a click opens a bookmark', tabsAfter === tabsBefore + 1, `${tabsBefore} -> ${tabsAfter}`);
await panel.bringToFront();
await shot(panel, 'bookmarks-view');
await panel.click('#bmBtn');
await wait(400);
ok('  ...B again goes back to the tabs', await panel.evaluate(() => !document.body.classList.contains('bmview') && !!document.querySelector('.winbox')));

// Settings: the B button can be left out
const sp = await run.settingsPage();
await sp.uncheck('#setBmButton');
await wait(500);
ok('Settings › Add Bookmarks button: off hides B', await panel.evaluate(() => document.getElementById('bmBtn').hidden));
await sp.check('#setBmButton');
await wait(500);
ok('  ...on shows it again', await panel.evaluate(() => !document.getElementById('bmBtn').hidden));
await sp.close();

// ---- the buttons on a tab: about 10% bigger, the row no taller ----
await panel.locator('.tab', { hasText: 'Page alpha' }).first().hover();
await wait(200);
const icon = await panel.evaluate(() => {
  const row = [...document.querySelectorAll('.tab')].find((r) => r.textContent.includes('Page alpha'));
  const svg = row.querySelector('.tabacts .act.ico svg');
  return { ratio: Math.round(svg.getBoundingClientRect().width / parseFloat(getComputedStyle(svg).fontSize) * 100) / 100 };
});
ok('the buttons on a tab are about 10% bigger', icon.ratio >= 1.15 && icon.ratio <= 1.17, JSON.stringify(icon));

// ---- dragging: held over a folded window it opens; "Merge into" above the header ----
// window 1 open, window 2 folded
await panel.evaluate((w1) => { ui.expanded = new Set(['w:' + w1]); render(); }, ids.w1);
await wait(600);
const src = panel.locator(`.winbox[data-win="${ids.w1}"] .tab`, { hasText: 'Page alpha' }).first();
const dst = panel.locator(`.winbox[data-win="${ids.w2}"] > .whead`);
let a = await src.boundingBox(), b = await dst.boundingBox();
await panel.mouse.move(a.x + 40, a.y + a.height / 2);
await panel.mouse.down();
await panel.mouse.move(a.x + 50, a.y + a.height / 2 - 8, { steps: 4 });
// (once a drag starts, landing strips open between the rows: measure the target again)
await wait(200);
b = await dst.boundingBox();
await panel.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 12 });
// held there (the pointer trembles a little, as a hand does)
const hold = async (ms) => { for (let t = 0; t < ms; t += 150) { b = await dst.boundingBox(); await panel.mouse.move(b.x + 60 + (t / 150 % 2), b.y + b.height / 2); await wait(150); } };
await hold(900);
const mid = await panel.evaluate((id) => ({ drawing: document.querySelector(`.winbox[data-win="${id}"] > .whead`).classList.contains('springing'),
  open: document.querySelector(`.winbox[data-win="${id}"]`).classList.contains('open') }), ids.w2);
await hold(1800);
const later = await panel.evaluate((id) => document.querySelector(`.winbox[data-win="${id}"]`).classList.contains('open'), ids.w2);
ok('a drag held over a folded window: an outline draws around it, then it opens', mid.drawing && !mid.open && later, JSON.stringify({ mid, later }));
await panel.mouse.move(5, 5, { steps: 6 });
await panel.mouse.up();
await wait(1500);

await panel.click('#collapseBtn');
await wait(600);
a = await panel.locator(`.winbox[data-win="${ids.w2}"] > .whead`).boundingBox();
b = await panel.locator(`.winbox[data-win="${ids.w1}"] > .whead`).boundingBox();
await panel.mouse.move(a.x + 40, a.y + a.height / 2);
await panel.mouse.down();
await panel.mouse.move(a.x + 50, a.y + a.height / 2 + 8, { steps: 4 });
await panel.mouse.move(b.x + 60, b.y + b.height * 0.5, { steps: 12 });
await panel.mouse.move(b.x + 62, b.y + b.height * 0.5, { steps: 2 });
await wait(300);
const lab = await panel.evaluate((id) => {
  const l = document.querySelector('.mergelabel');
  const h = document.querySelector(`.winbox[data-win="${id}"] > .whead`).getBoundingClientRect();
  const r = l.getBoundingClientRect();
  return { text: l.hidden ? null : l.textContent, above: r.bottom <= h.top + 1 || r.top >= h.bottom - 1 };
}, ids.w1);
ok('"Merge into …" shows above (or below) the header, not on it under the dragged window', /^Merge into/.test(lab.text || '') && lab.above, JSON.stringify(lab));
await panel.mouse.move(5, 845, { steps: 8 });
await panel.mouse.up();
await wait(1500);
ok('  ...let go elsewhere, nothing merges', await panel.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['normal'] })).length) === 2);

// ---- the player in the sound view ----
await panel.click('#soundBtn');
await wait(3500);
const row = panel.locator('.sndbox', { has: panel.locator('.sndrow[title$="long.html"]') });
await row.locator('.sndrow').hover();
await wait(700);
let pl = await row.evaluate((b) => ({ bar: !!b.querySelector('.sndprog'), time: (b.querySelector('.sndtime') || {}).textContent,
  shown: getComputedStyle(b.querySelector('.sndtime')).display }));
ok('a playing tab: a thin progress line, and the time played and left on hover', pl.bar && /^0:\d\d · −0:\d\d$/.test(pl.time) && pl.shown !== 'none', JSON.stringify(pl));
await row.locator('.sndfold').click();
await wait(600);
const ctl = await row.evaluate((b) => ({
  pos: !b.querySelector('.sndpos, .sndbig'),
  line: [...b.querySelector('.sndbtns').children].map((x) => x.getAttribute('aria-label') || x.className.split(' ')[0]),
  clock: (b.querySelector('.sndbtns .sndclock') || {}).textContent,
  btns: [...b.querySelectorAll('.sndbtns .sndctrl')].map((x) => [x.getAttribute('aria-label'), x.disabled, x.title]),
  speed: b.querySelector('.sndspeed').disabled,
  order: [...b.querySelectorAll('.sndctl > *')].map((x) => x.className.split(' ').filter((c) => c !== 'opt')[0])
}));
const btn = (label) => ctl.btns.find((x) => x[0] === label);
ok('open: previous, back 10, the time played of the whole, forward 10, next and speed, above Bypass; no second progress bar', ctl.pos &&
  ctl.line.slice(0, 5).join('|') === 'Previous|Back 10 seconds|sndclock|Forward 10 seconds|Next' && /^0:\d\d \/ 0:30$/.test(ctl.clock || '') &&
  ctl.btns.filter((x) => x[0] !== 'Show video').length === 4 &&
  !btn('Back 10 seconds')[1] && !btn('Forward 10 seconds')[1] && !ctl.speed &&
  ctl.order.indexOf('sndbtns') < ctl.order.indexOf('sndbypass') && ctl.order.indexOf('sndroute') > ctl.order.indexOf('sndbypass'), JSON.stringify(ctl));
ok('  ...next works through the page\'s own media key; previous, which the page lacks, is greyed out with a note', !btn('Next')[1] &&
  btn('Previous')[1] && /doesn't let the panel control/.test(btn('Previous')[2]), JSON.stringify(ctl.btns));
await page.evaluate(() => { const a = document.getElementById('a'); a.pause(); a.currentTime = 5; });
await wait(300);
await row.locator('.sndctrl[aria-label="Forward 10 seconds"]').click();
await wait(500);
const pos1 = await page.evaluate(() => document.getElementById('a').currentTime);
await row.locator('.sndctrl[aria-label="Back 10 seconds"]').click();
await wait(500);
const pos1b = await page.evaluate(() => document.getElementById('a').currentTime);
await page.evaluate(() => document.getElementById('a').play());
ok('  ...forward and back 10 seconds move the player', Math.abs(pos1 - 15) < 0.6 && Math.abs(pos1b - 5) < 0.6, `5 -> ${pos1} -> ${pos1b}`);
await row.locator('.sndspeed').selectOption('1.5');
await wait(500);
ok('  ...speed 1.5×', await page.evaluate(() => document.getElementById('a').playbackRate) === 1.5);
await row.locator('.sndrow').hover();
await wait(200);
const line = await row.locator('.sndprog').boundingBox();
await panel.mouse.click(line.x + line.width * 0.25, line.y + line.height / 2);
await wait(600);
const pos2 = await page.evaluate(() => document.getElementById('a').currentTime);
ok('  ...a click on the thin line under the name moves there', pos2 > 6 && pos2 < 9.5, String(pos2));
await row.locator('.sndctrl[aria-label="Next"]').click();
await wait(800);
ok('  ...Next presses the page\'s own "next"', await page.evaluate(() => window.__next) === 1);
await row.evaluate((b) => { const v = b.querySelector('.sndopt input[type=range]'); v.value = '40'; v.dispatchEvent(new Event('input', { bubbles: true })); });
await wait(1200);
const vol = await page.evaluate(() => document.getElementById('a').volume);
ok('Volume on Bypass sets the player\'s own volume', Math.abs(vol - 0.4) < 0.01, String(vol));
await shot(panel, 'player-controls');

// one play/pause for everything
await panel.click('#sndPlayAll');
await wait(800);
const paused = await page.evaluate(() => document.getElementById('a').paused);
await panel.click('#sndPlayAll');
await wait(800);
const again = await page.evaluate(() => !document.getElementById('a').paused);
ok('the play/pause up top pauses everything, and plays the same tabs again', paused && again, JSON.stringify({ paused, again }));

// Show time always
const sp2 = await run.settingsPage();
await sp2.check('#setShowTime');
await wait(500);
await panel.mouse.move(5, 5);
await wait(300);
const always = await row.evaluate((b) => getComputedStyle(b.querySelector('.sndtime')).display);
ok('Settings › Sound menu › Show time always: the time without hovering', always !== 'none', always);
await sp2.close();

await finish(run);
