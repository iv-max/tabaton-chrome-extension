// Version 1.46: a group carried into an open group can be put anywhere among that group's own tabs
// (the line shows the spot, from the same window and from another one, also when moving inside),
// and keeps that spot (tabs moved by a drop do not push it around; the spot is in exported files);
// Recently closed picks several windows, groups or sessions at once (Cmd / Ctrl, Shift, Esc) to
// restore or delete together, with Undo; a fresh install starts the text one pixel smaller than
// Chrome's tab titles; a fresh install starts with the text pulse and Recently closed as tabs.

import fs from 'node:fs';
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'], height: 1000 });
const { panel, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);

// ---- fresh install: the starting settings ----
await panel.waitForSelector('.closedhead');
const fresh = await panel.evaluate(async () => ({
  // (showTips: false is the tests' own, tests/lib.mjs: the tips on hover stay out of the clicks' way)
  saved: (({ showTips, ...rest }) => Object.keys(rest).length ? rest : null)((await chrome.storage.local.get('settings')).settings || {}),
  pulse: document.body.classList.contains('pulsetext'), tabbed: !!document.querySelector('.closedtabs')
}));
ok('fresh install: the open tab\'s text pulses, Recently closed shows as tabs (nothing saved but Compact, these are the defaults)',
  (fresh.saved === null || JSON.stringify(fresh.saved) === '{"layout":"compact"}') && fresh.pulse && fresh.tabbed, JSON.stringify(fresh));   // (1.5.23: only Compact is saved)

const ids = await panel.evaluate(async (base) => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const mk = async (tabIds, title, color, windowId) => {
    const g = await chrome.tabs.group(windowId ? { tabIds, createProperties: { windowId } } : { tabIds });
    await chrome.tabGroups.update(g, { title, color });
    return g;
  };
  await mk([by('beta'), by('gamma'), by('delta')], 'Work', 'blue');
  await mk([by('epsilon')], 'Study', 'orange');
  await mk([by('zeta')], 'Read', 'green');
  const w2 = await chrome.windows.create({ url: base + 'eta.html', focused: false });
  const t = await chrome.tabs.create({ windowId: w2.id, url: base + 'theta.html' });
  await mk([t.id], 'Far', 'red', w2.id);
  return { w2: w2.id };
}, base);
await panel.bringToFront();
await wait(2500);
await panel.click('#expandBtn');
await wait(1200);

// what an open group's list shows, in order: its tabs (by page name) and its nested groups ([Name])
const inside = (title) => panel.evaluate((t) => {
  const box = [...document.querySelectorAll('.gbox')].find((b) => b.querySelector(':scope > .ghead .name').textContent.startsWith(t));
  if (!box) return 'none';
  const inner = box.querySelector(':scope > .inner');
  return [...inner.children].map((n) => n.classList.contains('gbox') ? '[' + n.querySelector(':scope > .ghead .name').textContent + ']'
    : n.dataset.tid ? n.querySelector('.tname').textContent.replace('Page ', '') : '').filter(Boolean).join(' ');
}, title);
async function dragTo(src, dst, frac, { hold = 150 } = {}) {
  const a = await src.boundingBox(), b = await dst.boundingBox();
  const sx = a.x + 40, sy = a.y + a.height / 2;
  await panel.mouse.move(sx, sy);
  await panel.mouse.down();
  await panel.mouse.move(sx + 10, sy - 8, { steps: 4 });
  await panel.mouse.move(b.x + 60, b.y + b.height * frac, { steps: 15 });
  await panel.mouse.move(b.x + 64, b.y + b.height * frac, { steps: 2 });
  await wait(hold);
  await panel.mouse.move(b.x + 65, b.y + b.height * frac);
  await panel.mouse.move(b.x + 66, b.y + b.height * frac);
  await wait(60);
  const line = await panel.evaluate(() => {
    const l = document.querySelector('.dropline');
    return { y: l.hidden ? null : l.getBoundingClientRect().top + 1.5, lit: document.querySelectorAll('.z-into').length };
  });
  await panel.mouse.up();
  await wait(1600);
  return line;
}
const head = (t) => panel.locator('.ghead', { hasText: t }).first();
const tabRow = (t) => panel.locator('.tab[data-tid]', { hasText: t }).first();
const gap = (a, b) => panel.evaluate(([a, b]) => {
  const row = (t) => [...document.querySelectorAll('.tab[data-tid]')].find((r) => r.textContent.includes(t)).getBoundingClientRect();
  return (row(a).bottom + row(b).top) / 2;
}, [a, b]);

// ---- a group anywhere among an open group's tabs ----
ok('start: Work holds beta, gamma, delta', (await inside('Work')) === 'beta gamma delta', await inside('Work'));
let where = await gap('Page gamma', 'Page delta');
let h = await dragTo(head('Study'), tabRow('Page gamma'), 0.8);
ok('a group over the lower half of a tab inside an open group: the line right under that tab, nothing lit',
  h.y != null && Math.abs(h.y - where) <= 3 && !h.lit, JSON.stringify({ h, where }));
ok('  ...dropped, it is nested right there, between gamma and delta', (await inside('Work')) === 'beta gamma [Study] delta', await inside('Work'));
h = await dragTo(head('Read'), tabRow('Page beta'), 0.2);
ok('the upper half of the first tab puts a group at the very top', (await inside('Work')) === '[Read] beta gamma [Study] delta', await inside('Work'));
await dragTo(head('Study'), tabRow('Page beta'), 0.8);
ok('a nested group moves inside its parent: from under gamma to under beta', (await inside('Work')) === '[Read] beta [Study] gamma delta', await inside('Work'));
h = await dragTo(head('Study'), tabRow('Page gamma'), 0.2);
ok('  ...right beside where it already is: no line, nothing moves', h.y == null && (await inside('Work')) === '[Read] beta [Study] gamma delta', JSON.stringify({ h, t: await inside('Work') }));
await dragTo(head('Read'), head('Study'), 0.9);
ok('the bottom edge of a nested group puts another one right after it, at the same spot', (await inside('Work')) === 'beta [Study] [Read] gamma delta', await inside('Work'));
await dragTo(head('Read'), tabRow('Page delta'), 0.8);
ok('  ...and under the last tab, at the very bottom', (await inside('Work')) === 'beta [Study] gamma delta [Read]', await inside('Work'));

// tabs moved by a drop keep the nested groups where they are
await dragTo(tabRow('Page alpha'), tabRow('Page beta'), 0.8);
ok('a tab dropped right under a tab that has a nested group under it: the tab goes above the group, as the line showed',
  (await inside('Work')) === 'beta alpha [Study] gamma delta [Read]', await inside('Work'));
await dragTo(tabRow('Page alpha'), tabRow('Page gamma'), 0.8);
ok('  ...and that tab, moved on, does not take the group along', (await inside('Work')) === 'beta [Study] gamma alpha delta [Read]', await inside('Work'));

// from another window
const farWin = await panel.evaluate(() => Object.values(data.items).find((x) => x.title === 'Far').live.windowId);
await dragTo(head('Far'), tabRow('Page gamma'), 0.8);
const farNow = await panel.evaluate(() => {
  const it = Object.values(data.items).find((x) => x.title === 'Far');
  const work = Object.values(data.items).find((x) => x.title === 'Work');
  return { same: it.live.windowId === work.live.windowId, nested: data.parents[it.uid] === work.uid };
});
ok('a group from another window, dropped between two tabs of an open group: it comes over and is nested right there',
  farNow.same && farNow.nested && farWin === ids.w2 && (await inside('Work')) === 'beta [Study] gamma [Far] alpha delta [Read]', JSON.stringify({ farNow, t: await inside('Work') }));
await shot(panel, 'nested-anywhere');

// kept: in storage, after the panel opens again, and by address once the tab ids are new (a restart)
const stored = await panel.evaluate(async () => {
  const { nestAt = {} } = await chrome.storage.local.get('nestAt');
  const uid = (t) => Object.values(data.items).find((x) => x.title === t).uid;
  return { study: nestAt[uid('Study')], far: nestAt[uid('Far')], read: nestAt[uid('Read')], work: uid('Work') };
});
ok('the spots are stored: each nested group under its tab (id and address), with its parent',
  stored.study && stored.study.p === stored.work && /beta\.html$/.test(stored.study.url) && stored.study.n === 1 &&
  /gamma\.html$/.test(stored.far.url) && /delta\.html$/.test(stored.read.url), JSON.stringify(stored));
await panel.reload();
await wait(1500);
await panel.click('#expandBtn');
await wait(800);
ok('  ...the panel opened again shows them in the same places', (await inside('Work')) === 'beta [Study] gamma [Far] alpha delta [Read]', await inside('Work'));
await panel.evaluate(async () => {
  const { nestAt } = await chrome.storage.local.get('nestAt');
  for (const a of Object.values(nestAt)) if (a.id) a.id = a.id + 100000;
  await chrome.storage.local.set({ nestAt });
});
await wait(800);
ok('  ...and with tab ids that no longer exist (after a restart), by the tabs\' addresses', (await inside('Work')) === 'beta [Study] gamma [Far] alpha delta [Read]', await inside('Work'));

// in the exported file
const [dl] = await Promise.all([panel.waitForEvent('download'), (async () => {
  await panel.click('#moreBtn');
  await panel.locator('#menu > button', { hasText: 'Export session to file' }).click();
})()]);
const file = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
ok('the exported session holds the spots of the nested groups', file.nestAt && Object.keys(file.nestAt).length === 3 &&
  Object.values(file.nestAt).every((a) => a.p === stored.work && a.url), JSON.stringify(file.nestAt));

// ---- Recently closed: several windows, groups, sessions at once ----
await panel.evaluate(async (base) => {
  for (const n of ['one', 'two', 'three']) {
    const w = await chrome.windows.create({ url: [base + 'alpha.html?' + n, base + 'beta.html?' + n], focused: false });
    await new Promise((r) => setTimeout(r, 900));
    await chrome.windows.remove(w.id);
    await new Promise((r) => setTimeout(r, 300));
  }
  for (const [title, color] of [['Old A', 'blue'], ['Old B', 'pink'], ['Old C', 'cyan']]) {
    const t = await chrome.tabs.create({ url: base + 'gamma.html?' + title.replace(' ', ''), active: false });
    const g = await chrome.tabs.group({ tabIds: [t.id] });
    await chrome.tabGroups.update(g, { title, color });
    await new Promise((r) => setTimeout(r, 900));
    await chrome.tabs.remove(t.id);
    await new Promise((r) => setTimeout(r, 300));
  }
  const win = (u) => ({ wuid: crypto.randomUUID(), tabs: [{ url: base + u, title: u }] });
  await chrome.runtime.sendMessage({ type: 'importSessions', sessions: [
    { sid: 's1', endedAt: Date.now() - 3e6, windows: [win('alpha.html?s1')] },
    { sid: 's2', endedAt: Date.now() - 2e6, windows: [win('beta.html?s2')] },
    { sid: 's3', endedAt: Date.now() - 1e6, windows: [win('gamma.html?s3')] }] });
}, base);
await wait(1500);
const closedTab = async (name) => { const t = panel.locator('.cttab', { hasText: name }); if (!(await t.getAttribute('class')).includes(' on')) await t.click(); };
const counts = () => panel.evaluate(() => ({ w: data.closedWindows.length, g: data.closed.length, s: data.sessions.length }));
const before = await counts();
ok('Recently closed holds three windows, three groups and three sessions', before.w === 3 && before.g === 3 && before.s === 3, JSON.stringify(before));
const bar = () => panel.evaluate(() => ({ shown: !$('bar').hidden, text: $('barText').textContent, open: $('barGroup').textContent,
  del: $('barClose').textContent, red: $('barClose').classList.contains('danger'),
  picked: [...document.querySelectorAll('.picked')].length }));
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

await closedTab('Windows');
await wait(300);
const winHeads = panel.locator('.closedtabs .closedwin > .whead');
await winHeads.nth(0).click({ modifiers: [mod] });
await winHeads.nth(2).click({ modifiers: [mod] });
let b = await bar();
ok('Cmd / Ctrl + click picks closed windows by their headers (they do not fold): the bar shows them, Restore and a red Delete from list',
  b.shown && b.text === '2 closed windows' && b.open === 'Restore' && b.del === 'Delete from list' && b.red && b.picked === 2 &&
  (await panel.locator('.closedtabs .closedwin.open').count()) === 0, JSON.stringify(b));
await winHeads.nth(1).click({ modifiers: ['Shift'] });
b = await bar();
ok('  ...Shift + click picks the run from the last one picked', b.text === '3 closed windows' && b.picked === 3, JSON.stringify(b));
await panel.keyboard.press('Escape');
await wait(200);
b = await bar();
ok('  ...Esc lets them go', !b.shown && b.picked === 0, JSON.stringify(b));
await winHeads.nth(0).click({ modifiers: [mod] });
await winHeads.nth(1).click({ modifiers: [mod] });
await panel.click('#barClose');
await wait(800);
ok('Delete from list takes the picked windows off the list', (await counts()).w === 1, JSON.stringify(await counts()));
await panel.locator('#toast .toastbtn', { hasText: 'Undo' }).click();
await wait(800);
ok('  ...Undo puts them back', (await counts()).w === 3, JSON.stringify(await counts()));
await winHeads.nth(0).click({ modifiers: [mod] });
const openWins = await panel.evaluate(async () => (await chrome.windows.getAll()).length);
await panel.click('#barGroup');
await wait(1500);
ok('Restore opens the picked window again', (await panel.evaluate(async () => (await chrome.windows.getAll()).length)) === openWins + 1 && (await counts()).w === 2,
  JSON.stringify(await counts()));
await panel.bringToFront();
await wait(600);

await closedTab('Groups');
await wait(300);
const groupHeads = panel.locator('.closedtabs .gbox.closedbox > .ghead');
await groupHeads.nth(0).click({ modifiers: [mod] });
await groupHeads.nth(2).click({ modifiers: [mod] });
b = await bar();
ok('closed groups are picked the same way: Open in this window, Delete from list', b.text === '2 closed groups' && b.open === 'Open in this window' && b.picked === 2, JSON.stringify(b));
await panel.click('#barClose');
await wait(800);
ok('  ...deleted together', (await counts()).g === 1, JSON.stringify(await counts()));
await panel.locator('#toast .toastbtn', { hasText: 'Undo' }).click();
await wait(800);
ok('  ...and back with Undo', (await counts()).g === 3, JSON.stringify(await counts()));

await closedTab('Sessions');
await wait(300);
const sessHeads = panel.locator('.closedtabs .sessbox > .whead');
await sessHeads.nth(0).click({ modifiers: [mod] });
await sessHeads.nth(2).click({ modifiers: ['Shift'] });
b = await bar();
ok('sessions too: Shift picks the run, Restore and Delete from list', b.text === '3 sessions' && b.open === 'Restore' && b.picked === 3, JSON.stringify(b));
await panel.click('#barClose');
await wait(800);
ok('  ...deleted together', (await counts()).s === 0, JSON.stringify(await counts()));
await panel.locator('#toast .toastbtn', { hasText: 'Undo' }).click();
await wait(800);
ok('  ...and back with Undo', (await counts()).s === 3, JSON.stringify(await counts()));
await sessHeads.nth(0).click({ modifiers: [mod] });
await closedTab('Windows');
await wait(300);
await winHeads.nth(0).click({ modifiers: [mod] });
b = await bar();
ok('one kind at a time: picking a window lets the picked session go', b.text === '1 closed window' && b.picked === 1, JSON.stringify(b));
await panel.keyboard.press('Escape');
await shot(panel, 'closed-picked');

ok('no errors in the panel', run.errors.length === 0, run.errors.join(' | '));
await run.close();

// ---- the first start of a fresh install: the text one pixel smaller than Chrome's tab titles ----
const first = await launch({ pages: ['alpha'], firstRun: true });
// the measure is done once the mark "measure" is gone (on a slow machine it can take longer than
// a second and a half): wait for it, up to 8 s
await first.panel.waitForTimeout(1500);
for (let i = 0; i < 26; i++) {
  if (!(await first.panel.evaluate(async () => (await chrome.storage.local.get('startFont')).startFont))) break;
  await first.panel.waitForTimeout(250);
}
const sizes = await first.panel.evaluate(async () => {
  const read = (font) => {
    const probe = document.createElement('span');
    probe.style.font = font;
    document.body.append(probe);
    const px = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    return px;
  };
  const st = await chrome.storage.local.get(['zoom', 'startFont']);
  return { menu: read('menu'), box: read('message-box'), root: parseFloat(getComputedStyle(document.documentElement).fontSize), zoom: st.zoom, left: st.startFont || null };
});
// the system's size as the panel reads it (16 is a page's own default: then the usual 14)
const sys = sizes.menu !== 16 ? sizes.menu : sizes.box;
const want = sys >= 9 && sys <= 24 && sys !== 16 ? Math.min(18, Math.max(11, Math.round(sys) - 1)) : 14;
ok('fresh install: the panel\'s text starts one pixel smaller than Chrome\'s own tab titles, and only once',
  sizes.zoom === want && sizes.root === want && sizes.left === null, JSON.stringify({ sizes, want }));
await first.panel.click('#zoomIn');
await first.panel.waitForTimeout(300);
await first.panel.reload();
await first.panel.waitForTimeout(1200);
const after = await first.panel.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
ok('  ...a size changed afterwards stays as it was set', after === want + 1, String(after));
await finish(first);
