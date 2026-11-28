// 1.5.4: search finds closed tabs, groups and windows; the × and Esc empty the search; Chrome's own
// closing and opening of tabs can be taken back; every window has a colour and a number (and the
// one in focus stands out); a bigger sound view; Full tab: the video at the width of the tab with
// the page below, on a page with YouTube's rules too; the button on a video; players that make
// their video only after the first press.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'ready', 'yt-tt'], height: 860 });
const { panel, ctx } = run;
const wait = (ms) => panel.waitForTimeout(ms);
const pg = (n) => ctx.pages().find((p) => p.url().includes('/' + n + '.html'));
const idOf = (n) => panel.evaluate(async (n) => (await chrome.tabs.query({})).find((t) => t.url.includes('/' + n + '.html')).id, n);
await panel.bringToFront();
await wait(1800);
const sw = ctx.serviceWorkers()[0];

// ---- #2: the × and Esc empty the search ----
await panel.fill('#search', 'abc');
await wait(200);
const vis = (sel) => panel.evaluate((s) => { const e = document.querySelector(s); return !!e && getComputedStyle(e).display !== 'none'; }, sel);
ok('the × is there while something is typed', await vis('#clearSearch'));
await panel.click('#clearSearch');
await wait(200);
ok('  ...pressing it empties the search and the × goes', (await panel.inputValue('#search')) === '' && !(await vis('#clearSearch')));
await panel.fill('#search', 'abc');
await panel.press('#search', 'Escape');
await wait(200);
ok('  ...Esc does the same', (await panel.inputValue('#search')) === '');
ok('  ...with the choice (Everywhere) kept', (await panel.textContent('#scopeBtn')).trim().length > 0 && (await panel.evaluate(() => ui.show)) === 'all');

// ---- #3: closing and opening tabs in Chrome itself can be taken back ----
const undoOn = () => panel.evaluate(() => !document.getElementById('undoBtn').disabled);
const count = (u) => panel.evaluate(async (u) => (await chrome.tabs.query({})).filter((t) => t.url.includes(u)).length, u);
await wait(800);
const gid = await idOf('gamma');
await panel.evaluate((id) => chrome.tabs.remove(id), gid);   // not through the panel: as the tab's own ×
await wait(1500);
ok('a tab closed in Chrome: its ↶ is on', await undoOn() && (await count('gamma.html')) === 0);
await panel.click('#undoBtn');
await wait(1500);
ok('  ...↶ opens it again', (await count('gamma.html')) === 1);
await panel.click('#redoBtn');
await wait(1500);
ok('  ...↷ closes it again', (await count('gamma.html')) === 0);
await panel.click('#undoBtn');
await wait(1200);
await panel.evaluate((u) => chrome.tabs.create({ url: u, active: false }), run.base + 'alpha.html?new');
await wait(1500);
await panel.click('#undoBtn');
await wait(1500);
ok('a tab opened in Chrome: ↶ closes it', (await count('alpha.html?new')) === 0);

// ---- #1: search finds closed tabs, groups and windows ----
const bid = await idOf('beta');
await panel.evaluate((id) => chrome.tabs.remove(id), bid);
await wait(1500);
await panel.fill('#search', 'beta');
await wait(500);
const found = () => panel.evaluate(() => ({
  head: !!document.querySelector('#list .closedhead'),
  closed: [...document.querySelectorAll('#list .tab.closedtab')].map((r) => r.textContent),
  open: [...document.querySelectorAll('#list .tab:not(.closedtab)')].map((r) => r.textContent) }));
let f = await found();
ok('Everywhere: the closed tab is found under Recently closed', f.head && f.closed.some((x) => /beta/.test(x)), JSON.stringify(f));
await panel.evaluate(() => setShow('current'));
await wait(300);
f = await found();
ok('This window: no closed ones', !f.head && !f.closed.length, JSON.stringify(f));
await panel.evaluate(() => setShow('closed'));
await wait(300);
f = await found();
ok('Closed only: just the closed one, no open tabs', f.closed.some((x) => /beta/.test(x)) && !f.open.length, JSON.stringify(f));
await panel.evaluate(() => { setShow('all'); });
// a group and a window, closed
await panel.fill('#search', '');
const ids = await panel.evaluate(async () => {
  const w = await chrome.windows.create({ url: location.origin.replace(/.*/, '') || undefined });
  return w.id;
}).catch(() => null);
const base = run.base;
const gwin = await panel.evaluate(async (base) => {
  const w = await chrome.windows.create({ url: base + 'delta.html' });
  const t2 = await chrome.tabs.create({ windowId: w.id, url: base + 'epsilon.html' });
  const g = await chrome.tabs.group({ tabIds: [t2.id], createProperties: { windowId: w.id } });
  await chrome.tabGroups.update(g, { title: 'Zebra group' });
  return w.id;
}, base);
await wait(2500);
await panel.evaluate((id) => chrome.windows.remove(id), gwin);
await wait(2500);
await panel.fill('#search', 'zebra');
await wait(500);
const fg = await panel.evaluate(() => ({ groups: [...document.querySelectorAll('#list .ghead')].map((r) => r.textContent), head: !!document.querySelector('#list .closedhead') }));
ok('a closed group is found by its name', fg.head && fg.groups.some((x) => /Zebra/.test(x)), JSON.stringify(fg));
await panel.fill('#search', 'delta');
await wait(500);
const fw = await panel.evaluate(() => ({ wins: [...document.querySelectorAll('#list .closedwin')].map((r) => r.textContent.slice(0, 80)), tabs: [...document.querySelectorAll('#list .closedwin .tab')].map((r) => r.textContent) }));
ok('a closed window is found by the name of a tab in it, open, with the found tab', fw.wins.length >= 1 && fw.tabs.some((x) => /delta/.test(x)), JSON.stringify(fw));
await shot(panel, '154-search-closed');
await panel.fill('#search', '');
await wait(300);

// ---- #4: window colour and number, the window in focus ----
const w2 = await panel.evaluate(async (base) => (await chrome.windows.create({ url: base + 'zeta.html' })).id, base);
const w3 = await panel.evaluate(async (base) => (await chrome.windows.create({ url: base + 'eta.html' })).id, base);
await wait(2500);
await panel.bringToFront();
await wait(500);
const marks = await panel.evaluate(() => [...document.querySelectorAll('.winbox.wm')].map((b) => ({
  num: b.querySelector('.wmdot') && b.querySelector('.wmdot').textContent, color: b.style.getPropertyValue('--wc'), focus: b.classList.contains('focus') })));
const hue = (hex) => { const n = parseInt(hex.trim().slice(1), 16); const [r, g, b] = [n >> 16 & 255, n >> 8 & 255, n & 255].map((x) => x / 255);
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn; if (!d) return 0; let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
ok('every window has a number in a circle', marks.length >= 3 && marks.every((m) => m.num && /^\d+$/.test(m.num)), JSON.stringify(marks));
ok('  ...each in its own colour, none of them red', new Set(marks.map((m) => m.color.trim())).size === marks.length && marks.every((m) => { const h = hue(m.color); return !(h < 22 || h > 340); }), JSON.stringify(marks.map((m) => m.color)));
ok('  ...one window drawn in focus (the others faded)', marks.filter((m) => m.focus).length === 1);
const badges = await sw.evaluate(async () => { const tabs = await chrome.tabs.query({ active: true }); return Promise.all(tabs.map((t) => chrome.action.getBadgeText({ tabId: t.id }))); });
ok('the toolbar icon shows the window\'s number (Chrome\'s badge, 1.5.10)', badges.length >= 3 && badges.every((b) => /^\d+$/.test(b)), JSON.stringify(badges));
// a click in another window opens it in the panel
await panel.evaluate((id) => ui.expanded.delete('w:' + id), w2);
// (a window that was just made had the focus, and the event for it was heard; a headless browser
// gives no event for a later switch, so the switch is handed over as the event would)
await panel.evaluate((id) => { wmWant = id; wmTryFocus(); }, w2);
await wait(600);
const foc = await panel.evaluate((id) => { const b = document.querySelector(`.winbox[data-win="${id}"]`); return { open: !!b && b.classList.contains('open'), focus: !!b && b.classList.contains('focus') }; }, w2);
ok('a click in another window: it opens in the list and is the one in focus', foc.open && foc.focus, JSON.stringify(foc));
await shot(panel, '154-windows');
for (const w of [w2, w3]) await panel.evaluate((id) => chrome.windows.remove(id), w).catch(() => {});
await wait(1500);
await panel.bringToFront();

// ---- #5: the sound view, a little bigger ----
await panel.click('#soundBtn');
await wait(4000);
const sv = await panel.evaluate(() => {
  const c = document.querySelector('.sndctrl');
  const v = document.querySelector('.sndvol');
  const open = document.querySelector('.sndbox .sndfold');
  return { ctrl: c ? Math.round(c.getBoundingClientRect().width / parseFloat(getComputedStyle(c).fontSize) * 100) / 100 : null, vol: !!v, open: !!open };
});
ok('the sound view: buttons 2.1 of their own em across', sv.ctrl === null || sv.ctrl >= 2.05, JSON.stringify(sv));
await panel.click('#soundBtn');
await wait(500);

// ---- #6, #8, #10: Full tab by width, the page below; on a page with YouTube's rules ----
const rid = await idOf('ready');
const page = pg('ready');
await page.bringToFront();
const R = () => page.evaluate(() => { const r = document.getElementById('player').getBoundingClientRect(); return { top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), W: innerWidth, H: innerHeight, r: window.__tgpRatio || 9 / 16, bar: !!document.querySelector('tabaton-split') }; });
await panel.evaluate((id) => { fullSplit.on = true; return fullTab(data.tabById[id], true); }, rid);   // (1.5.56: video on top only when last used)
await wait(1000);
let r1 = await R();
const splitH = (o) => Math.round(o.H * Math.max(15, Math.min(90, Math.ceil(o.W * o.r / o.H * 100))) / 100);
ok('Full tab: the video at the width of the tab, as tall as the video there (1.5.49), the page below', r1.top === 0 && r1.w === r1.W && Math.abs(r1.h - splitH(r1)) <= 2 && r1.bar, JSON.stringify(r1));
await page.keyboard.press('Escape');
await wait(500);
await page.setViewportSize({ width: 800, height: 400 });
await wait(300);
await panel.evaluate((id) => { fullSplit.on = true; return fullTab(data.tabById[id], true); }, rid);   // (1.5.56: video on top only when last used)
await wait(1000);
r1 = await R();
ok('  ...a tab too short for that: the video takes the whole tab, no strip below', r1.h === r1.H && !r1.bar, JSON.stringify(r1));
await page.keyboard.press('Escape');
await wait(400);
await page.setViewportSize({ width: 360, height: 860 });

const ytp = pg('yt-tt');
const yid = await idOf('yt-tt');
await ytp.bringToFront();
await ytp.evaluate(() => scrollTo(0, 150));
const y0 = await ytp.evaluate(() => scrollY);
const bef = await ytp.evaluate(() => ({ app: document.querySelector('ytd-app').getAttribute('style'), v: document.getElementById('v').getAttribute('style') }));
const VR = () => ytp.evaluate(() => { const r = document.getElementById('v').getBoundingClientRect(); return { top: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height), W: innerWidth, H: innerHeight, sy: scrollY,
  bar: !!document.querySelector('tabaton-exit'), line: !!document.querySelector('tabaton-split') }; });
await panel.evaluate((id) => { fullSplit.on = true; return fullTab(data.tabById[id], true); }, yid);
await wait(1200);
let v1 = await VR();
ok('a page with YouTube\'s rules: the buttons of Tabaton are on the video', v1.bar, JSON.stringify(v1));
ok('  ...the video is at the very top, as wide as the tab', v1.top === 0 && v1.w === v1.W && v1.line, JSON.stringify(v1));
const lines = [];
for (let i = 0; i < 5; i++) {
  await ytp.evaluate(() => postMessage({ tabaton: 'full-split' }, '*'));   // what the button on the video sends
  await wait(500);
  const a = await VR();
  await ytp.evaluate(() => postMessage({ tabaton: 'full-split' }, '*'));
  await wait(500);
  const b = await VR();
  lines.push([a.line, a.top, b.line, b.top, b.h]);
}
ok('  ...5 times to the whole tab and back: the video is at the top every time', lines.every(([l1, t1, l2, t2]) => t1 === 0 && t2 === 0), JSON.stringify(lines));
await ytp.keyboard.press('Escape');
await wait(600);
const aft = await ytp.evaluate(() => ({ app: document.querySelector('ytd-app').getAttribute('style'), v: document.getElementById('v').getAttribute('style'), sy: scrollY, body: document.body.getAttribute('style'), html: document.documentElement.getAttribute('style') }));
ok('  ...Esc: the page is back where it was (same scroll, same styles)', aft.sy === y0 && !aft.body && !aft.html && aft.app === bef.app, JSON.stringify([y0, bef, aft]));

// ---- #9: the button on a video, there while the pointer is on it ----
await page.reload();
await wait(1800);
await page.bringToFront();
const box = await page.evaluate(() => { const r = document.getElementById('v').getBoundingClientRect(); return { x: r.left + 100, y: r.top + 100 }; });
await page.mouse.move(2, 2);
await page.mouse.move(box.x, box.y, { steps: 4 });
await wait(500);
const btn = await page.evaluate(() => { const h = document.querySelector('tabaton-fullbtn'); if (!h) return null; const r = h.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
ok('the pointer on a big video: the button appears', !!btn, JSON.stringify(btn));
if (btn) {
  await page.mouse.click(btn.x, btn.y);
  await wait(1500);
  const full = await page.evaluate(() => ({ exit: !!document.querySelector('tabaton-exit'), gone: !document.querySelector('tabaton-fullbtn') }));
  ok('  ...pressing it fills the tab with that video', full.exit && full.gone, JSON.stringify(full));
  await page.keyboard.press('Escape');
  await wait(500);
}
await sw.evaluate(async () => { const { settings = {} } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, fullButton: false } }); });
await wait(1200);
const reg = await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['tabaton-video-button'] })).length);
ok('the setting off: the script is taken off the pages', reg === 0, String(reg));
await sw.evaluate(async () => { const { settings = {} } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, fullButton: true } }); });
await wait(1000);
const reg2 = await sw.evaluate(async () => (await chrome.scripting.getRegisteredContentScripts({ ids: ['tabaton-video-button'] })).length);
ok('  ...and on again: it is put back', reg2 === 1, String(reg2));

// ---- #7: a player that makes its video only after the first press ----
const html = (await import('node:fs')).readFileSync(new URL('./site/soon.html', import.meta.url), 'utf8');
await ctx.route('https://player.vimeo.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: html.replace("'clip.webm'", `'${run.base}clip.webm'`) }));
const emb = await ctx.newPage();
await emb.goto('https://player.vimeo.com/video/1');
const loose = await ctx.newPage();
await loose.goto(run.base + 'soon.html');
await panel.bringToFront();
await panel.click('#soundBtn');
await wait(4500);
const urls = await panel.evaluate(() => [...document.querySelectorAll('.sndbox .sndrow')].map((r) => (r.title.split('\n')[1] || '')));
ok('a known video service\'s player with no video yet is in the sound view', urls.some((u) => /player\.vimeo\.com/.test(u)), JSON.stringify(urls));
ok('  ...a page of another site with the same button is not', !urls.some((u) => /soon\.html/.test(u)));
await panel.locator('.sndbox', { has: panel.locator('.sndrow[title*="vimeo"]') }).locator('.sndplay').click();
await wait(1500);
ok('  ...and play here presses its big button (once)', (await emb.evaluate(() => window.started)) === 1, String(await emb.evaluate(() => window.started)));
await shot(panel, '154-sound');

await finish(run);
