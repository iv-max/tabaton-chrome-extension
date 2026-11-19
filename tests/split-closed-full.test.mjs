// Version 1.44: split view as one row (a half pointed at grows, the other keeps its icon and a
// couple of letters; no buttons with nobody on the row; the pair dragged together; ✋ pulls one tab
// out; ⇄ swaps; a tab dropped on a half takes its place; a tab held over a tab makes a pair), several
// closed tabs picked at once (open in a new group, delete from the list with Undo), play / pause and
// the speed on a full tab's video, the outline of a held drag half a second sooner and eased, and
// Settings › Home view's Use last view never cut.
//
// The test browser is older than Chrome 155 and draws no split views of its own, so the panel is
// given Chrome's split view API by hand: the pairs live in a small table, a pair holds only while its
// two tabs sit side by side in the same window and group (as in Chrome), and createSplit / unsplit
// work on that table and refuse what Chrome refuses.

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'course'], height: 900 });
const { panel, ctx } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await wait(2000);

// ---- the outline of a held drag: half a second sooner, eased ----
await panel.evaluate(async () => {
  const w = await chrome.windows.create({ url: 'about:blank', focused: false });
  window.__w2 = w.id;
});
await wait(1500);
await panel.bringToFront();
const folded = panel.locator(`.winbox[data-win="${await panel.evaluate(() => window.__w2)}"] > .whead`);
const fb = await folded.boundingBox();
const tb = await panel.locator('.tab[data-tid]', { hasText: 'Page theta' }).first().boundingBox();
await panel.mouse.move(tb.x + 40, tb.y + tb.height / 2);
await panel.mouse.down();
await panel.mouse.move(tb.x + 50, tb.y + tb.height / 2 - 8, { steps: 4 });
await panel.mouse.move(fb.x + 60, fb.y + fb.height / 2, { steps: 12 });
// a hand is never quite still: two tiny moves, so the test browser (which sends dragover only when
// the mouse moves, unlike Chrome itself) is sure to tell the header it is held over
await panel.mouse.move(fb.x + 61, fb.y + fb.height / 2);
await panel.mouse.move(fb.x + 60, fb.y + fb.height / 2);
await wait(300);
const look = await panel.evaluate(() => { const s = document.querySelector('.springing > .springring'); return s ? getComputedStyle(s).animationTimingFunction + ' ' + getComputedStyle(s).animationDuration : null; });
await wait(800);
const at11 = await panel.evaluate((id) => document.querySelector(`.winbox[data-win="${id}"]`).classList.contains('open'), await panel.evaluate(() => window.__w2));
await wait(700);
const at18 = await panel.evaluate((id) => document.querySelector(`.winbox[data-win="${id}"]`).classList.contains('open'), await panel.evaluate(() => window.__w2));
// let go back on the tab itself: nothing moves
await panel.mouse.move(tb.x + 40, tb.y + tb.height / 2, { steps: 8 });
await panel.mouse.up();
await wait(800);
ok('a drag held over a folded window: the outline draws in 1.5 s with a soft start and stop, then it opens',
  /cubic-bezier\(0\.45, 0, 0\.55, 1\) 1\.5s/.test(look || '') && !at11 && at18, JSON.stringify({ look, at11, at18 }));
await panel.evaluate((id) => chrome.windows.remove(id), await panel.evaluate(() => window.__w2));


await panel.evaluate(() => {
  const fake = window.__split = { map: new Map(), next: 100, calls: [] };
  const T = chrome.tabs;
  const real = { query: T.query.bind(T), get: T.get.bind(T), move: T.move.bind(T), group: T.group.bind(T), ungroup: T.ungroup.bind(T) };
  const tag = (t) => ({ ...t, splitViewId: fake.map.has(t.id) ? fake.map.get(t.id) : -1 });
  const check = async () => {
    const by = new Map((await real.query({})).map((t) => [t.id, t]));
    const pairs = new Map();
    for (const [id, s] of fake.map) { if (!pairs.has(s)) pairs.set(s, []); pairs.get(s).push(id); }
    for (const pair of pairs.values()) {
      const [a, b] = pair.map((id) => by.get(id));
      if (!a || !b || a.windowId !== b.windowId || a.groupId !== b.groupId || Math.abs(a.index - b.index) !== 1) for (const id of pair) fake.map.delete(id);
    }
  };
  const wrap = (name) => { T[name] = async (...a) => { const r = await real[name](...a); await check(); return r; }; };
  T.query = async (q) => (await real.query(q)).map(tag);
  T.get = async (id) => tag(await real.get(id));
  ['move', 'group', 'ungroup'].forEach(wrap);
  T.createSplit = async ([x, y]) => {
    fake.calls.push(['create', x, y]);
    const a = await real.get(x), b = await real.get(y);
    if (Math.abs(a.index - b.index) !== 1 || a.windowId !== b.windowId || a.groupId !== b.groupId || a.pinned !== b.pinned ||
      fake.map.has(x) || fake.map.has(y)) throw new Error('These tabs cannot be split');
    const s = fake.next++;
    fake.map.set(x, s); fake.map.set(y, s);
    return s;
  };
  T.unsplit = async (s) => { fake.calls.push(['unsplit', s]); for (const [id, v] of [...fake.map]) if (v === s) fake.map.delete(id); };
  window.__pair = async (a, b) => {
    const tabs = await real.query({});
    const id = (n) => tabs.find((t) => t.url.endsWith('/' + n + '.html')).id;
    await T.createSplit([id(a), id(b)]);
    refresh(true);
  };
});
const order = () => panel.evaluate(async () => {
  const w = await chrome.windows.getCurrent();
  return (await chrome.tabs.query({ windowId: w.id })).sort((a, b) => a.index - b.index)
    .map((t) => t.url.split('/').pop().replace('.html', '') + (t.splitViewId !== -1 ? '#' + t.splitViewId : ''));
});
const pairs = () => panel.evaluate(() => [...window.__split.map.values()].length / 2);

await panel.evaluate(() => window.__pair('alpha', 'beta'));
await wait(900);
const row = panel.locator('.splitrow').first();
const first = await panel.evaluate(() => {
  const r = document.querySelector('.splitrow');
  if (!r) return null;
  const halves = [...r.querySelectorAll(':scope > .half')];
  return { halves: halves.map((h) => h.querySelector('.tname').textContent), ids: halves.map((h) => h.dataset.tid),
    widths: halves.map((h) => Math.round(h.getBoundingClientRect().width)), mid: !!r.querySelector(':scope > .splitmid'),
    rows: document.querySelectorAll('.tab[data-tid]').length };
});
ok('split view: the pair is one row, two halves with their icons and names, the middle between them', first &&
  JSON.stringify(first.halves) === '["Page alpha","Page beta"]' && first.mid && Math.abs(first.widths[0] - first.widths[1]) <= 2, JSON.stringify(first));

// nobody on the row: no buttons, no zoom, no memory
await panel.mouse.move(5, 5);
await wait(400);
const rest = await panel.evaluate(() => [...document.querySelectorAll('.splitrow > .half')].map((h) =>
  [...h.children].filter((c) => getComputedStyle(c).display !== 'none').map((c) => c.className || c.tagName.toLowerCase())));
ok('  ...with nobody on it, no buttons at all', rest.every((h) => !h.some((c) => /tabacts|zoomrow|perfval|tabfull/.test(c))), JSON.stringify(rest));
await shot(panel, 'split-row-rest', { clip: { x: 0, y: 0, width: 360, height: 260 } });

// the pointer on the left half: the right one keeps its icon and a couple of letters
const lb = await row.locator('.lefthalf').boundingBox();
await panel.mouse.move(lb.x + 30, lb.y + lb.height / 2);
await wait(500);
const onLeft = await panel.evaluate(() => {
  const r = document.querySelector('.splitrow');
  const [l, rr] = [r.querySelector('.lefthalf'), r.querySelector('.righthalf')];
  const em = parseFloat(getComputedStyle(r).fontSize);
  const acts = l.querySelector('.tabacts');
  return { on: r.dataset.on, left: Math.round(l.getBoundingClientRect().width), right: Math.round(rr.getBoundingClientRect().width / em * 10) / 10,
    buttons: acts && getComputedStyle(acts).display !== 'none', grip: acts ? [...acts.children].map((b) => b.className.replace('act ico ', '')).slice(0, 2) : [],
    stubIcon: getComputedStyle(rr.querySelector('img')).display !== 'none' };
});
ok('the pointer on a half: the divider slides over, the other half keeps its icon and a couple of letters',
  onLeft.on === 'l' && onLeft.right < 5 && onLeft.left > 200 && onLeft.stubIcon, JSON.stringify(onLeft));
ok('  ...and this half shows its buttons, ✋ first, before the moon', onLeft.buttons && onLeft.grip[0] === 'splitgrip', JSON.stringify(onLeft.grip));
await shot(panel, 'split-row-left', { clip: { x: 0, y: 0, width: 360, height: 260 } });
const rb = await row.locator('.righthalf').boundingBox();
await panel.mouse.move(rb.x + rb.width - 20, rb.y + rb.height / 2, { steps: 4 });
await wait(500);
const onRight = await panel.evaluate(() => {
  const r = document.querySelector('.splitrow');
  const em = parseFloat(getComputedStyle(r).fontSize);
  return { on: r.dataset.on, left: Math.round(r.querySelector('.lefthalf').getBoundingClientRect().width / em * 10) / 10,
    ease: getComputedStyle(r.querySelector('.lefthalf')).transitionTimingFunction };
});
ok('  ...the other way round too, with a soft start and stop', onRight.on === 'r' && onRight.left < 5 && /cubic-bezier\(0\.45, 0, 0\.55, 1\)/.test(onRight.ease), JSON.stringify(onRight));

// ⇄ in the middle
const mid = await row.locator('.splitmid').boundingBox();
await panel.mouse.move(mid.x + mid.width / 2, mid.y + mid.height / 2, { steps: 3 });
await wait(400);
const swapShown = await panel.evaluate(() => getComputedStyle(document.querySelector('.splitswap')).display !== 'none');
await panel.locator('.splitswap').click();
await wait(1200);
let o = await order();
ok('⇄ in the middle swaps the halves, and they stay a pair', swapShown && o[0].startsWith('beta#') && o[1].startsWith('alpha#'), JSON.stringify(o));

// the pair dragged by a half travels together
async function dragTo(src, dst, frac, { hold = 150, from } = {}) {
  const a = await src.boundingBox(), b = await dst.boundingBox();
  const sx = from ? from.x : a.x + 40, sy = from ? from.y : a.y + a.height / 2;
  await panel.mouse.move(sx, sy);
  await panel.mouse.down();
  await panel.mouse.move(sx + 10, sy - 8, { steps: 4 });
  await panel.mouse.move(b.x + 60, b.y + b.height * frac, { steps: 15 });
  await panel.mouse.move(b.x + 64, b.y + b.height * frac, { steps: 2 });
  await wait(hold);
  // Chrome tells a page about a drag held still every few hundred milliseconds; the test browser
  // only when the mouse moves, so it moves a hair
  await panel.mouse.move(b.x + 65, b.y + b.height * frac);
  await wait(60);
  const hint = await panel.evaluate(() => ({ line: !document.querySelector('.dropline').hidden, into: [...document.querySelectorAll('.z-into')].map((n) => n.className),
    held: document.querySelectorAll('.tab.held').length, spring: document.querySelectorAll('.springing').length }));
  await panel.mouse.up();
  await wait(1500);
  return hint;
}
const tabRow = (name) => panel.locator('.tab[data-tid]', { hasText: name }).first();
await dragTo(panel.locator('.splitrow .lefthalf').first(), tabRow('Page delta'), 0.8);
o = await order();
ok('a half dragged takes the other half along, and they land as a pair', o.indexOf('gamma') === 0 && o[1] === 'delta' && /^beta#/.test(o[2]) && /^alpha#/.test(o[3]), JSON.stringify(o));

// ✋ pulls one tab out
await wait(400);
const half = panel.locator('.splitrow .righthalf').first();
const hb = await half.boundingBox();
await panel.mouse.move(hb.x + 30, hb.y + hb.height / 2);
await wait(500);
const grip = await panel.locator('.splitrow .righthalf .splitgrip').boundingBox();
await dragTo(half, tabRow('Page epsilon'), 0.8, { from: { x: grip.x + grip.width / 2, y: grip.y + grip.height / 2 } });
o = await order();
ok('✋ pulls one tab out: it goes alone, and the pair comes apart', !o.some((x) => x.includes('#')) &&
  o.indexOf('alpha') === o.indexOf('epsilon') + 1 && o.indexOf('beta') === o.indexOf('delta') + 1, JSON.stringify(o));
ok('  ...the list shows two plain tabs again', await panel.evaluate(() => document.querySelectorAll('.splitrow').length === 0));

// a tab dropped on a half takes its place; the one that was there goes right under the pair
await panel.evaluate(() => window.__pair('delta', 'beta'));
await wait(1000);
const calls0 = await panel.evaluate(() => window.__split.calls.length);
const hint = await dragTo(tabRow('Page zeta'), panel.locator('.splitrow .righthalf').first(), 0.5, { hold: 300 });
o = await order();
const calls = await panel.evaluate((n) => window.__split.calls.slice(n).map((c) => c[0]), calls0);
ok('a tab carried over the middle of a half lights only that half', hint.into.some((c) => /half/.test(c)) && !hint.line, JSON.stringify(hint));
ok('  ...dropped there, it takes that half\'s place and the old tab goes right under the pair',
  /^delta#/.test(o[o.indexOf(o.find((x) => x.startsWith('delta')))]) && o[o.findIndex((x) => x.startsWith('delta')) + 1].startsWith('zeta#') &&
  o[o.findIndex((x) => x.startsWith('delta')) + 2] === 'beta' && JSON.stringify(calls) === '["unsplit","create"]', JSON.stringify({ o, calls }));
// above and below the row: beside the pair, not into it
await dragTo(tabRow('Page eta'), panel.locator('.splitrow .lefthalf').first(), 0.1);
o = await order();
const di = o.findIndex((x) => x.startsWith('delta'));
ok('  ...carried to the top edge of a half, a tab lands above the pair', o[di - 1] === 'eta' && o[di].includes('#') && o[di + 1].includes('#'), JSON.stringify(o));

// a tab held over a tab: the outline, the row splits, the drop makes a pair
const held = await dragTo(tabRow('Page theta'), tabRow('Page gamma'), 0.5, { hold: 2000 });
o = await order();
const gi = o.findIndex((x) => x.startsWith('gamma'));
ok('a tab held over another one: the outline draws itself, then the row splits with its right half lit', held.held === 1 && held.into.length === 1, JSON.stringify(held));
ok('  ...dropped, the two are a pair, the carried tab on the right', o[gi].startsWith('gamma#') && o[gi + 1].startsWith('theta#') &&
  o[gi].split('#')[1] === o[gi + 1].split('#')[1], JSON.stringify(o));
// held but moved on, the drop is an ordinary one
const brief = await dragTo(tabRow('Page eta'), tabRow('Page epsilon'), 0.5, { hold: 300 });
ok('  ...a short stop over a tab is an ordinary drop, no pair', brief.held === 0 && (await pairs()) === 2, JSON.stringify(brief));

// the menu of a half
await panel.locator('.splitrow .lefthalf').first().click({ button: 'right' });
await wait(300);
const menu = await panel.evaluate(() => [...document.querySelectorAll('#menu .ml')].map((b) => b.textContent.trim()));
ok('a half\'s menu: Swap the two halves, Part the split view', menu.includes('Swap the two halves') && menu.includes('Part the split view'), JSON.stringify(menu));
await panel.keyboard.press('Escape');

// an older Chrome: no pairs made or taken apart, only shown (and swapped)
await panel.evaluate(() => { window.__mk = [chrome.tabs.createSplit, chrome.tabs.unsplit]; delete chrome.tabs.createSplit; delete chrome.tabs.unsplit; });
const old = await dragTo(tabRow('Page eta'), tabRow('Page epsilon'), 0.5, { hold: 2000 });
const oldInto = await (async () => {
  const b = await panel.locator('.splitrow .righthalf').first().boundingBox();
  await panel.mouse.move(b.x + 40, b.y + b.height / 2);
  return null;
})();
ok('without Chrome 155 a held tab never offers a pair', old.held === 0 && (await pairs()) === 2, JSON.stringify({ old, oldInto }));
await panel.evaluate(() => { [chrome.tabs.createSplit, chrome.tabs.unsplit] = window.__mk; });
await shot(panel, 'split-rows');

// ---- Recently closed: several closed tabs picked at once ----
await panel.evaluate(async () => {
  for (const n of ['zeta', 'eta', 'theta', 'epsilon']) {
    const [t] = await chrome.tabs.query({ url: '*://*/' + n + '.html' });
    if (t) await chrome.tabs.remove(t.id);
    await new Promise((r) => setTimeout(r, 300));
  }
});
await wait(2000);
// Recently closed shows as tabs on a fresh install (1.46): the Tabs list
if (await panel.locator('.cttab', { hasText: 'Tabs' }).count()) await panel.locator('.cttab', { hasText: 'Tabs' }).click();
await wait(300);
const closedRow = (name) => panel.locator('.closedtab', { hasText: name }).first();
const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
await closedRow('Page eta').click({ modifiers: [mod] });
await closedRow('Page epsilon').click({ modifiers: [mod] });
await wait(300);
let bar = await panel.evaluate(() => ({ shown: !document.getElementById('bar').hidden, text: document.getElementById('barText').textContent,
  open: document.getElementById('barGroup').textContent, del: document.getElementById('barClose').textContent,
  red: document.getElementById('barClose').classList.contains('danger'), bg: getComputedStyle(document.getElementById('barClose')).backgroundColor,
  picked: [...document.querySelectorAll('.closedtab.selected .tname')].map((n) => n.textContent) }));
ok('Recently closed: Cmd / Ctrl + click picks closed tabs instead of opening them', bar.shown && bar.picked.length === 2 && bar.text === '2 closed tabs', JSON.stringify(bar));
ok('  ...the bar offers Open in new group, Delete from list (red) and Clear selection', bar.open === 'Open in new group' && bar.del === 'Delete from list' && bar.red && /rgb\(217, 48, 37\)/.test(bar.bg), JSON.stringify(bar));
const stillClosed = await panel.evaluate(() => data.closedTabs.length);
await closedRow('Page zeta').click({ modifiers: ['Shift'] });
await wait(300);
const run3 = await panel.evaluate(() => document.querySelectorAll('.closedtab.selected').length);
ok('  ...Shift + click picks the run from the last one picked', run3 >= 2 && stillClosed === 4, JSON.stringify({ run3, stillClosed }));
await panel.keyboard.press('Escape');
await wait(300);
ok('  ...Esc lets them go', await panel.evaluate(() => document.getElementById('bar').hidden && !document.querySelector('.closedtab.selected')));

await closedRow('Page eta').click({ modifiers: [mod] });
await closedRow('Page theta').click({ modifiers: [mod] });
await panel.click('#barClose');
await wait(800);
const afterDel = await panel.evaluate(() => ({ left: data.closedTabs.map((r) => r.title), toast: document.getElementById('toast').textContent }));
ok('Delete from list takes the picked ones off the list, with Undo', afterDel.left.length === 2 && !afterDel.left.includes('Page eta') && /Removed 2 closed tabs/.test(afterDel.toast), JSON.stringify(afterDel));
await panel.click('#toast .toastbtn');
await wait(1000);
ok('  ...Undo puts them back', await panel.evaluate(() => data.closedTabs.length === 4));

await closedRow('Page zeta').click({ modifiers: [mod] });
await closedRow('Page epsilon').click({ modifiers: [mod] });
const groupsBefore = await panel.evaluate(async () => (await chrome.tabGroups.query({})).length);
await panel.click('#barGroup');
await wait(1800);
const opened = await panel.evaluate(async () => {
  const gs = await chrome.tabGroups.query({});
  const newest = gs[gs.length - 1];
  const tabs = newest ? await chrome.tabs.query({ groupId: newest.id }) : [];
  return { groups: gs.length, inGroup: tabs.map((t) => t.url.split('/').pop()).sort(), left: data.closedTabs.length };
});
ok('Open in new group opens the picked tabs together in a new group and takes them off the list',
  opened.groups === groupsBefore + 1 && JSON.stringify(opened.inGroup) === '["epsilon.html","zeta.html"]' && opened.left === 2, JSON.stringify(opened));
await closedRow('Page eta').click({ modifiers: [mod] });
await closedRow('Page eta').click();
await wait(1200);
ok('a plain click still opens the closed tab, and lets the picked ones go', await panel.evaluate(() =>
  data.closedTabs.length === 1 && document.getElementById('bar').hidden));

// ---- Full tab: play / pause and the speed on the video ----
const page = ctx.pages().find((p) => p.url().endsWith('/course.html'));
await page.setViewportSize({ width: 900, height: 640 });
// a tab never shown starts its video only when first shown
await page.bringToFront();
await page.waitForTimeout(1500);
const player = () => page.frames().find((f) => f.url().endsWith('/course-player.html'));
// our buttons live in a closed little world of their own; the test opens it to look inside
await player().evaluate(() => {
  const real = Element.prototype.attachShadow;
  Element.prototype.attachShadow = function (o) { return real.call(this, { ...o, mode: 'open' }); };
});
await panel.bringToFront();
await panel.evaluate(async () => {
  const [t] = await chrome.tabs.query({ url: '*://*/course.html' });
  await fullTab(data.tabById[t.id] || t, true);
});
await wait(1200);
await page.bringToFront();
// Chrome pauses a muted video while its tab is out of sight and plays it again once it is back
await page.waitForTimeout(1500);
await page.mouse.move(300, 300);
await page.mouse.move(320, 310);
await wait(300);
const bits = await player().evaluate(() => {
  const host = document.querySelector('tabaton-exit');
  const root = host && host.shadowRoot;
  if (!root) return null;
  const parts = [...root.querySelectorAll('.bar > *')].map((b) => ({ k: b.className || b.tagName.toLowerCase(), x: Math.round(b.getBoundingClientRect().left),
    right: Math.round(innerWidth - b.getBoundingClientRect().right), top: Math.round(b.getBoundingClientRect().top) }));
  return { parts, shown: getComputedStyle(root.querySelector('.bar')).opacity, speed: root.querySelector('select').value };
});
ok('Full tab: top right on the video, play / pause, the speed and video on top (1.5.3) next to the button that puts it back',
  bits && JSON.stringify(bits.parts.map((p) => p.k)) === '["pp","select","half","out"]' && bits.parts[3].right === 12 && bits.parts.every((p) => p.top === 12) && bits.shown === '1',
  JSON.stringify(bits));
const pp = await player().evaluate(() => { const b = document.querySelector('tabaton-exit').shadowRoot.querySelector('.pp').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
// the player sits in frames, but it fills the whole tab, so its corner is the tab's corner
// (a tab never shown yet may not have started its video: the button turns whatever it finds)
const was = await player().evaluate(() => document.getElementById('v').paused);
await page.mouse.click(pp.x, pp.y);
await wait(400);
const flip1 = await player().evaluate(() => document.getElementById('v').paused);
await page.mouse.click(pp.x, pp.y);
await wait(400);
const flip2 = await player().evaluate(() => document.getElementById('v').paused);
ok('  ...play / pause pauses the video and plays it again', flip1 !== was && flip2 === was, JSON.stringify({ was, flip1, flip2 }));
// (a screenshot of the page swallows the next click in the test browser, so it comes after)
await page.mouse.move(330, 320);
await shot(page, 'full-tab-buttons', { clip: { x: 560, y: 0, width: 340, height: 70 } });
await player().evaluate(() => {
  const sp = document.querySelector('tabaton-exit').shadowRoot.querySelector('select');
  sp.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true }));
  sp.value = '1.5';
  sp.dispatchEvent(new Event('change', { bubbles: true }));
});
await wait(1800);
const held15 = await player().evaluate(() => document.getElementById('v').playbackRate);
ok('  ...the speed picked there holds, even on a player that puts its own speed back', held15 === 1.5, String(held15));
await page.keyboard.press('Escape');
await wait(700);
ok('  ...and Esc still puts the whole tab back', await player().evaluate(() => !window.__tgpFull && !document.querySelector('tabaton-exit')));

// ---- Settings › Home view: Use last view, never cut ----
const sp = await run.settingsPage();
const cut = [];
for (const [w, size] of [[360, 14], [300, 16], [260, 18]]) {
  await sp.setViewportSize({ width: w, height: 800 });
  await sp.evaluate((px) => { document.documentElement.style.fontSize = px + 'px'; }, size);
  await wait(200);
  cut.push(await sp.evaluate(() => {
    // (1.5.18: when it does not fit on the row, it goes up beside the Home view heading)
    const row = document.querySelector('.homerow'), lab = document.querySelector('.remember');
    const box = (lab.closest('.homehead') || row).getBoundingClientRect(), l = lab.getBoundingClientRect();
    return { text: lab.textContent.trim(), inside: l.right <= box.right + 1, fits: lab.scrollWidth <= lab.clientWidth + 1 && row.scrollWidth <= row.clientWidth + 1,
      line: row.contains(lab) ? Math.round(l.top - row.querySelector('label').getBoundingClientRect().top) : 0 };
  }));
}
ok('Settings › Home view: Use last view, whole at every width (on a line of its own when there is no room)',
  cut.every((c) => c.text === 'Use last view' && c.inside && c.fits) && cut[0].line === 0, JSON.stringify(cut));
await shot(sp, 'settings-home-view-narrow');
await sp.close();

await finish(run);
