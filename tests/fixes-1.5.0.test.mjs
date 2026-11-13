// Version 1.5.0: the new header (search that wraps, Content and the Everywhere tag with its own
// list, Content off for Closed only, the glued button pairs); Undo / Redo of moves, closes,
// restores and list removals, with the note to the right of the arrows; a window dropped on
// another one asks Merge / Move as new group / Cancel; windows of a session fold open, with their
// groups, and open as groups.

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta'], height: 900 });
const { panel, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await wait(1500);

// ---- the header ----
const head = () => panel.evaluate(() => ({
  scope: getComputedStyle($('scopeBtn')).display, label: $('scopeBtn').textContent,
  content: $('contentBtn').disabled, icon: getComputedStyle(document.querySelector('.sicon')).display,
  pairs: [...document.querySelectorAll('.toolbar .pair')].map((p) => p.children.length),
  undo: $('undoBtn').disabled, lines: Math.round($('search').getBoundingClientRect().height / parseFloat(getComputedStyle($('search')).lineHeight))
}));
let h = await head();
ok('idle: Search and Content only (no Everywhere), three glued pairs, Undo greyed', h.scope === 'none' && h.pairs.join() === '2,2,2' && h.undo, JSON.stringify(h));
await panel.click('#search');
await wait(150);
h = await head();
ok('search clicked: the Everywhere tag shows under Content', h.scope !== 'none' && h.label === 'Everywhere', JSON.stringify(h));
await panel.keyboard.type('a really long search that goes on and on so that it has to wrap onto another line');
await wait(200);
h = await head();
ok('  ...typing hides the magnifier, a long search wraps onto more lines', h.icon === 'none' && h.lines >= 2, JSON.stringify(h));
await panel.fill('#search', '');
await panel.click('#scopeBtn');
await wait(200);
const items = await panel.evaluate(() => [...document.querySelectorAll('#menu button')].map((b) => b.textContent));
ok('the tag opens its own list: Everywhere, This window, Closed only', items.join('|') === 'Everywhere|This window|Closed only', JSON.stringify(items));
await panel.locator('#menu button', { hasText: 'Closed only' }).click();
await panel.click('#list', { position: { x: 5, y: 300 } }).catch(() => {});
await wait(300);
h = await head();
ok('Closed only: the tag stays though the search is left, Content is off (closed tabs keep no page text)',
  h.scope !== 'none' && h.label === 'Closed only' && h.content, JSON.stringify(h));
await panel.click('#scopeBtn');
await panel.locator('#menu button', { hasText: 'Everywhere' }).click();
await wait(300);
await shot(panel, 'header-1.5.0');

// ---- Undo / Redo ----
const order = () => panel.evaluate(async () => (await chrome.tabs.query({ currentWindow: true })).map((t) => (t.url.match(/(\w+)\.html/) || [])[1] || 'x').join(' '));
const flash = () => panel.evaluate(() => { const f = $('undoFlash'); return f ? { text: f.textContent, show: f.classList.contains('show'),
  right: f.getBoundingClientRect().left >= $('undoPair').getBoundingClientRect().right } : null; });
async function dragTo(src, dst, frac) {
  const a = await src.boundingBox(), b = await dst.boundingBox();
  await panel.mouse.move(a.x + 40, a.y + a.height / 2);
  await panel.mouse.down();
  await panel.mouse.move(a.x + 50, a.y + a.height / 2 - 8, { steps: 4 });
  await panel.mouse.move(b.x + 60, b.y + b.height * frac, { steps: 15 });
  await panel.mouse.move(b.x + 64, b.y + b.height * frac, { steps: 2 });
  await wait(120);
  await panel.mouse.move(b.x + 66, b.y + b.height * frac);
  await panel.mouse.up();
  await wait(1500);
}
const row = (n) => panel.locator('.tab[data-tid]', { hasText: 'Page ' + n }).first();
const start = await order();
await dragTo(row('alpha'), row('gamma'), 0.8);
const moved = await order();
ok('a tab dragged under another: moved, and Undo is ready', moved !== start && !(await head()).undo, JSON.stringify({ start, moved }));
const tip = await panel.evaluate(() => $('undoBtn').title);
await panel.click('#undoBtn');
await wait(700);
let f = await flash();
ok('↶ puts it back, with a note right of the arrows ("Move tab back")', (await order()) === start && f && f.show && f.right && /Move tab back/.test(f.text) && /Undo: Move tab back/.test(tip),
  JSON.stringify({ now: await order(), f, tip }));
await panel.click('#redoBtn');
await wait(700);
f = await flash();
ok('↷ moves it again ("Move tab again")', (await order()) === moved && /Move tab again/.test(f.text), JSON.stringify({ now: await order(), f }));

// a closed tab opens again at its place
const tabs0 = await order();
await row('beta').hover();
await row('beta').locator('button[title="Close tab"]').click();
await wait(900);
ok('a tab closed with ×: gone', !(await order()).includes('beta'), await order());
await panel.click('#undoBtn');
await wait(1200);
f = await flash();
const closedLeft = await panel.evaluate(() => data.closedTabs.filter((r) => /beta/.test(r.url)).length);
ok('  ...↶ reopens it at its place ("Reopen tab"), and it leaves Recently closed', (await order()) === tabs0 && /Reopen tab/.test(f.text) && closedLeft === 0,
  JSON.stringify({ now: await order(), tabs0, f, closedLeft }));
await panel.click('#redoBtn');
await wait(900);
ok('  ...↷ closes it again', !(await order()).includes('beta'), await order());

// a removed record comes back to Recently closed
const recs = () => panel.evaluate(() => data.closedTabs.length);
const before = await recs();
const crow = panel.locator('.closedtab').first();
await panel.evaluate(() => { const t = [...document.querySelectorAll('.cttab')].find((b) => b.textContent.startsWith('Tabs')); if (t) t.click(); });
await wait(300);
await crow.hover();
await crow.locator('button[title="Remove from this list"]').click();
await wait(800);
const afterRm = await recs();
await panel.click('#undoBtn');
await wait(900);
f = await flash();
ok('a record taken off Recently closed: ↶ puts it back ("Restore to Recently closed")', afterRm === before - 1 && (await recs()) === before && /Recently closed/.test(f.text),
  JSON.stringify({ before, afterRm, now: await recs(), f }));

// ---- a window onto a window: Merge / Move as new group / Cancel ----
const w2 = await panel.evaluate(async (base) => {
  const w = await chrome.windows.create({ url: [base + 'epsilon.html', base + 'zeta.html'], focused: false });
  return w.id;
}, base);
await wait(1500);
await panel.click('#expandBtn');
await wait(500);
await panel.evaluate(() => { window.__askByHand = true; });
const wheads = panel.locator('.wbox:not(.closedwin) > .whead');
await dragTo(wheads.nth(1), wheads.nth(0), 0.5);
await wait(300);
const box = await panel.evaluate(() => ({ text: $('askTitle').textContent, ok: $('askOk').textContent, alt: $('askAlt').textContent, altShown: !$('askAlt').hidden }));
ok('a window dropped on another: "Move all 2 tabs from … into …?" with Merge and Move as new group (no "at this spot")',
  /^Move all 2 tabs from .+ into .+\?$/.test(box.text) && box.ok === 'Merge' && box.altShown && box.alt === 'Move as new group', JSON.stringify(box));
await panel.click('#askAlt');
await wait(2500);
const grouped = await panel.evaluate(async (w2) => {
  const wins = await chrome.windows.getAll();
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const ep = tabs.filter((t) => /epsilon|zeta/.test(t.url));
  const g = ep[0] && ep[0].groupId !== -1 ? await chrome.tabGroups.get(ep[0].groupId) : null;
  return { gone: !wins.some((w) => w.id === w2), same: ep.length === 2 && ep[0].groupId === ep[1].groupId && ep[0].groupId !== -1, title: g && g.title };
}, w2);
ok('  ...Move as new group: its tabs come over as one new group named after the window', grouped.gone && grouped.same && /^Win \d+/.test(grouped.title), JSON.stringify(grouped));
await panel.evaluate(() => { window.__askByHand = false; });
await panel.click('#undoBtn');
await wait(2000);
const back = await panel.evaluate(async () => (await chrome.windows.getAll()).length);
ok('  ...↶ puts the window back ("Move window back")', back === 2 && /Move window back/.test((await flash()).text), JSON.stringify({ back, f: await flash() }));

// ---- sessions: windows fold open, with their groups; menus ----
await panel.evaluate(async (base) => {
  const win = (u, g) => ({ wuid: crypto.randomUUID(), tabs: [{ url: base + u + '.html?a', title: u }, { url: base + u + '.html?b', title: u + ' 2', group: g }, { url: base + u + '.html?c', title: u + ' 3', group: g }] });
  await chrome.runtime.sendMessage({ type: 'importSessions', sessions: [{ sid: 'S1', endedAt: Date.now() - 1e6,
    windows: [win('alpha', { title: 'Work', color: 'blue' }), win('beta', { title: 'Trip', color: 'red' })] }] });
}, base);
await wait(800);
await panel.evaluate(() => { const t = [...document.querySelectorAll('.cttab')].find((b) => b.textContent.startsWith('Sessions')); if (t) t.click(); });
await wait(300);
await panel.locator('.sessbox > .whead').first().click();
await wait(300);
const sw = panel.locator('.sesswbox').first();
ok('a session shows its windows as rows that fold, each with ↺', (await panel.locator('.sesswbox').count()) === 2 &&
  (await sw.locator('button[title="Restore this window"]').count()) === 1, String(await panel.locator('.sesswbox').count()));
const winsBefore = await panel.evaluate(async () => (await chrome.windows.getAll()).length);
await sw.locator('> .whead').click();
await wait(300);
const inside = await sw.evaluate((b) => ({ groups: b.querySelectorAll('.recgroup').length, tabs: b.querySelectorAll(':scope > .inner > .tab').length }));
await sw.locator('.recgroup > .ghead').click();
await wait(300);
const gtabs = await sw.evaluate((b) => b.querySelectorAll('.recgroup .tab').length);
ok('  ...a click folds a window open (not restores it): its group and its tab; the group folds open too',
  inside.groups === 1 && inside.tabs === 1 && gtabs === 2 && (await panel.evaluate(async () => (await chrome.windows.getAll()).length)) === winsBefore,
  JSON.stringify({ inside, gtabs }));
await sw.locator('> .whead').click({ button: 'right' });
await wait(200);
const wmenu = await panel.evaluate(() => [...document.querySelectorAll('#menu button')].map((b) => b.textContent));
ok('right click on a session window: Open window as a group, Open window as new window, Remove from this session',
  ['Open window as a group', 'Open window as new window', 'Remove from this session'].every((x) => wmenu.includes(x)), JSON.stringify(wmenu));
await panel.locator('#menu button', { hasText: 'Open window as a group' }).click();
await wait(2500);
const asGroup = await panel.evaluate(async () => {
  const tabs = await chrome.tabs.query({ currentWindow: true });
  const a = tabs.filter((t) => /alpha\.html\?/.test(t.url));
  const gs = await chrome.tabGroups.query({ windowId: tabs[0].windowId });
  const outer = gs.find((g) => g.title === 'Window 1'), work = gs.find((g) => g.title === 'Work');
  const uidOf = (g) => g && Object.values(data.items).find((x) => x.live && x.live.id === g.id);
  const o = uidOf(outer), w = uidOf(work);
  return { n: a.length, outer: !!outer, nested: !!(o && w && data.parents[w.uid] === o.uid) };
});
ok('  ...Open window as a group: its loose tab in a group named after the window, its own group nested inside',
  asGroup.n === 3 && asGroup.outer && asGroup.nested, JSON.stringify(asGroup));
await panel.locator('.sessbox > .whead').first().click({ button: 'right' });
await wait(200);
const smenu = await panel.evaluate(() => [...document.querySelectorAll('#menu button')].map((b) => b.textContent));
ok('right click on a session: Restore this session, Restore as single window with groups', smenu.includes('Restore this session') && smenu.includes('Restore as single window with groups'), JSON.stringify(smenu));
await panel.locator('#menu button', { hasText: 'Restore as single window with groups' }).click();
await wait(3000);
const one = await panel.evaluate(async () => {
  const wins = await chrome.windows.getAll({ populate: true });
  const w = wins.find((x) => x.tabs.some((t) => /beta\.html\?a/.test(t.url)));
  const gs = w ? await chrome.tabGroups.query({ windowId: w.id }) : [];
  return { tabs: w ? w.tabs.length : 0, groups: gs.map((g) => g.title).sort() };
});
ok('  ...Restore as single window with groups: one new window, each window of the session its own group',
  one.tabs === 6 && ['Trip', 'Window 1', 'Window 2', 'Work'].every((g) => one.groups.includes(g)), JSON.stringify(one));
await panel.bringToFront();
await shot(panel, 'sessions-1.5.0');
await finish(run);
