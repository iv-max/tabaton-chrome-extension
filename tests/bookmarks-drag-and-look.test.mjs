// Version 1.35: bookmarks dragged to another place or into a folder (also several picked at once),
// a folded folder that opens under a held drag, the trash can on a row with Undo, the Tabaton T
// in place of B and ♪, the faint pink buttons of the sound view, the player's time between the
// 10-second buttons, Settings › Bookmarks (background and opacity) and the version at the bottom.

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'long'], height: 860 });
const { panel, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);

// bar: A B C D E, folder F [X], folder G []
const ids = await panel.evaluate(async (base) => {
  const [root] = await chrome.bookmarks.getTree();
  const bar = root.children[0], other = root.children[1];
  const mk = (title, file, parentId = bar.id) => chrome.bookmarks.create({ parentId, title, url: base + file + '.html' });
  const out = { bar: bar.id, other: other.id };
  for (const [k, f] of [['A', 'alpha'], ['B', 'beta'], ['C', 'gamma'], ['D', 'delta'], ['E', 'epsilon']]) out[k] = (await mk('Mark ' + k, f)).id;
  out.F = (await chrome.bookmarks.create({ parentId: bar.id, title: 'Folder F' })).id;
  out.X = (await mk('Mark X', 'zeta', out.F)).id;
  out.G = (await chrome.bookmarks.create({ parentId: bar.id, title: 'Folder G' })).id;
  return out;
}, base);
const titles = (parentId) => panel.evaluate(async (id) => (await chrome.bookmarks.getChildren(id)).map((n) => n.title), parentId);
const parentOf = (id) => panel.evaluate(async (id) => (await chrome.bookmarks.get(id))[0].parentId, id);

await panel.bringToFront();
await wait(1500);
const bWidth = await panel.evaluate(() => Math.round(document.getElementById('bmBtn').getBoundingClientRect().width));
await panel.click('#bmBtn');
await wait(800);

// ---- the T in place of B ----
const t = await panel.evaluate(() => {
  const b = document.getElementById('bmBtn');
  return { w: Math.round(b.getBoundingClientRect().width), logo: getComputedStyle(b.querySelector('.tlogo')).display,
    letter: getComputedStyle(b.querySelector('.blabel')).display, bg: getComputedStyle(b).backgroundColor, label: b.getAttribute('aria-label'),
    zoom: Math.round(document.getElementById('zoomIn').getBoundingClientRect().width) };
});
ok('in the bookmarks view B turns into the Tabaton T, grey, no wider than before', t.logo === 'block' && t.letter === 'none' &&
  Math.abs(t.w - bWidth) <= 1 && t.bg === 'rgb(128, 134, 139)' && t.label === 'Back to all tabs', JSON.stringify({ ...t, bWidth }));

// ---- dragging bookmarks ----
const row = (k) => panel.locator(`.bmrow[data-bid="${ids[k]}"]`);
const frow = (k) => panel.locator(`.bmfolder[data-bfid="${ids[k]}"] > .bmfrow`);
// press on one row, travel to a spot of another (y: 0 top … 1 bottom), hold a moment, let go
async function dragTo(src, dst, y, holdMs = 300) {
  const a = await src.boundingBox();
  await panel.mouse.move(a.x + 30, a.y + a.height / 2);
  await panel.mouse.down();
  await panel.mouse.move(a.x + 40, a.y + a.height / 2 + 6, { steps: 4 });
  await wait(100);
  let b = await dst.boundingBox();
  await panel.mouse.move(b.x + 50, b.y + b.height * y, { steps: 10 });
  for (let t = 0; t < holdMs; t += 150) {
    b = await dst.boundingBox();
    await panel.mouse.move(b.x + 50 + (t / 150 % 2), b.y + b.height * y);
    await wait(150);
  }
  const seen = await panel.evaluate(() => ({ line: !document.querySelector('.dropline').hidden, into: !!document.querySelector('.z-into') }));
  await panel.mouse.up();
  await wait(900);
  return seen;
}

let seen = await dragTo(row('C'), row('A'), 0.2);
ok('a bookmark dragged onto the top half of another lands in front of it (a line shows where)', seen.line &&
  JSON.stringify(await titles(ids.bar)) === JSON.stringify(['Mark C', 'Mark A', 'Mark B', 'Mark D', 'Mark E', 'Folder F', 'Folder G']), JSON.stringify(seen));
await dragTo(row('E'), row('B'), 0.8);
ok('  ...onto the bottom half, right after it', JSON.stringify(await titles(ids.bar)) ===
  JSON.stringify(['Mark C', 'Mark A', 'Mark B', 'Mark E', 'Mark D', 'Folder F', 'Folder G']));
seen = await dragTo(row('A'), frow('F'), 0.5);
ok('  ...onto the middle of a folder, into it (the folder gets a frame)', seen.into &&
  JSON.stringify(await titles(ids.F)) === JSON.stringify(['Mark X', 'Mark A']), JSON.stringify(seen));
ok('  ...and the folder opens to show it', await panel.evaluate((id) => document.querySelector(`.bmfolder[data-bfid="${id}"]`).classList.contains('open'), ids.F));

// held over a folded folder, it opens
await panel.evaluate((id) => { bm.open.delete(id); render(); }, ids.G);
await wait(300);
const src = row('E');
let a = await src.boundingBox();
await panel.mouse.move(a.x + 30, a.y + a.height / 2);
await panel.mouse.down();
await panel.mouse.move(a.x + 40, a.y + a.height / 2 + 6, { steps: 4 });
let b = await frow('G').boundingBox();
await panel.mouse.move(b.x + 50, b.y + b.height / 2, { steps: 10 });
const holdOn = async (ms) => { for (let t = 0; t < ms; t += 150) { b = await frow('G').boundingBox(); await panel.mouse.move(b.x + 50 + (t / 150 % 2), b.y + b.height / 2); await wait(150); } };
await holdOn(900);
const midway = await panel.evaluate((id) => ({ drawing: document.querySelector(`.bmfolder[data-bfid="${id}"] > .bmfrow`).classList.contains('springing'),
  open: document.querySelector(`.bmfolder[data-bfid="${id}"]`).classList.contains('open') }), ids.G);
await holdOn(1700);
const opened = await panel.evaluate((id) => document.querySelector(`.bmfolder[data-bfid="${id}"]`).classList.contains('open'), ids.G);
await panel.mouse.up();
await wait(900);
ok('a drag held over a folded folder: an outline draws around it, then it opens', midway.drawing && !midway.open && opened, JSON.stringify({ midway, opened }));
ok('  ...and what is dropped there goes inside', JSON.stringify(await titles(ids.G)) === JSON.stringify(['Mark E']));

// several at once: Cmd or Ctrl picks them, they travel together, in their order
await row('B').click({ modifiers: ['Control'] });
await row('D').click({ modifiers: ['Control'] });
await wait(300);
const picked = await panel.evaluate(() => ({ rows: document.querySelectorAll('.bmrow.selected').length, bar: !document.getElementById('bar').hidden,
  text: document.getElementById('barText').textContent, open: document.getElementById('barGroup').textContent, del: document.getElementById('barClose').textContent }));
ok('Cmd or Ctrl and click picks several bookmarks; the bar says how many', picked.rows === 2 && picked.bar && picked.text === '2 bookmarks' &&
  picked.open === 'Open' && picked.del === 'Delete', JSON.stringify(picked));
await dragTo(row('D'), panel.locator(`.bmbox[data-bfid="${ids.other}"] > .whead`), 0.5);
ok('  ...dragged onto a top folder (Other bookmarks), they all go to its end, in order', JSON.stringify(await titles(ids.other)) === JSON.stringify(['Mark B', 'Mark D']) &&
  JSON.stringify(await titles(ids.bar)) === JSON.stringify(['Mark C', 'Folder F', 'Folder G']));
await panel.click('#barClear');
await wait(300);
ok('  ...Clear selection lets them go', await panel.evaluate(() => document.querySelectorAll('.bmrow.selected').length === 0 && document.getElementById('bar').hidden));

// folders move like groups: one into another, never into itself
await dragTo(frow('G'), frow('F'), 0.5);
ok('a folder dragged onto another goes inside it', (await parentOf(ids.G)) === ids.F && JSON.stringify(await titles(ids.F)) === JSON.stringify(['Mark X', 'Mark A', 'Folder G']));
seen = await dragTo(frow('F'), frow('G'), 0.5);
ok('  ...but never into a folder inside itself', (await parentOf(ids.F)) === ids.bar && !seen.into, JSON.stringify(seen));
await shot(panel, 'bookmarks-sorted');

// ---- the trash can, with Undo ----
await row('C').hover();
await wait(200);
const can = await panel.evaluate((id) => getComputedStyle(document.querySelector(`.bmrow[data-bid="${id}"] .tabacts`)).display, ids.C);
ok('a bookmark under the pointer shows a trash can', can !== 'none', can);
await row('C').locator('.act').click();
await wait(800);
const gone = await panel.evaluate(() => ({ toast: document.getElementById('toast').textContent, hidden: document.getElementById('toast').hidden }));
ok('  ...it deletes the bookmark, and the message offers Undo', !(await titles(ids.bar)).includes('Mark C') && !gone.hidden && /Undo/.test(gone.toast), JSON.stringify(gone));
await panel.locator('#toast .toastbtn').click();
await wait(900);
ok('  ...Undo puts it back where it was', (await titles(ids.bar))[0] === 'Mark C', JSON.stringify(await titles(ids.bar)));

await frow('F').hover();
await wait(200);
const fcan = await panel.evaluate((id) => {
  const r = document.querySelector(`.bmfolder[data-bfid="${id}"] > .bmfrow`);
  return { can: getComputedStyle(r.querySelector('.tabacts')).display, count: getComputedStyle(r.querySelector('.rowcount')).display };
}, ids.F);
ok('a folder under the pointer: the trash can takes the place of its count', fcan.can !== 'none' && fcan.count === 'none', JSON.stringify(fcan));
await frow('F').locator('.act').click();
await wait(900);
ok('  ...a folder with bookmarks asks first, then goes with all it holds', !(await titles(ids.bar)).includes('Folder F'));
await panel.locator('#toast .toastbtn').click();
await wait(1200);
const back = await panel.evaluate(async () => {
  const [root] = await chrome.bookmarks.getTree();
  const f = root.children[0].children.find((n) => n.title === 'Folder F');
  const walk = (n) => [n.title, ...(n.children || []).map(walk)];
  return f ? walk(f) : null;
});
ok('  ...Undo brings the folder back, with everything that was inside', JSON.stringify(back) === JSON.stringify(['Folder F', ['Mark X'], ['Mark A'], ['Folder G', ['Mark E']]]), JSON.stringify(back));

// Delete takes the picked ones away
await panel.locator(`.bmrow`, { hasText: 'Mark B' }).click({ modifiers: ['Control'] });
await wait(200);
await panel.keyboard.press('Delete');
await wait(800);
ok('Delete takes away the picked bookmarks', JSON.stringify(await titles(ids.other)) === JSON.stringify(['Mark D']));
await panel.locator('#toast .toastbtn').click();
await wait(800);
ok('  ...and Undo brings them back', JSON.stringify(await titles(ids.other)) === JSON.stringify(['Mark B', 'Mark D']));

// a click still opens a bookmark in a new tab
const before = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/gamma.html' })).length);
await panel.locator('.bmrow', { hasText: 'Mark C' }).click();
await wait(1200);
const after = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/gamma.html' })).length);
ok('a click opens the bookmark in a new tab', after === before + 1, `${before} -> ${after}`);
await panel.bringToFront();
await wait(300);

// ---- Settings › Bookmarks ----
const sp = await run.settingsPage();
const parts = await sp.evaluate(() => {
  const all = [...document.querySelectorAll('main > *')];
  // (1.5.66: a heading may carry an "i" and a drawn button after its words)
  const hName = (h) => (h.dataset.i18n ? h : h.querySelector('[data-i18n]') || h).textContent;
  const at = all.findIndex((n) => n.matches('h2.part') && hName(n) === 'Bookmarks');
  return { parts: [...document.querySelectorAll('h2.part')].map(hName), after: all.slice(at + 1).map((n) => n.id || n.querySelector('input')?.id || n.className),
    last: all[all.length - 1].id, version: document.getElementById('setVersion').textContent };
});
ok('Settings: a Bookmarks part under the Sound menu (Language after it, 1.5.1), with the B checkbox and Background, opacity, colour', parts.parts.indexOf('Sound menu') < parts.parts.indexOf('Bookmarks') && JSON.stringify(parts.parts.slice(-2)) === '["Language","Fun"]' &&
  parts.after[0] === 'setBmButton' && parts.after[1] === 'setBmAlpha', JSON.stringify(parts));
const version = await panel.evaluate(() => chrome.runtime.getManifest().version);
ok('  ...and at the very bottom, which version this is', parts.last === 'setVersion' && parts.version === 'Tabaton, version ' + version, parts.version);
const bg = () => panel.evaluate(() => getComputedStyle(document.querySelector('.bmrow:not(.selected)')).backgroundColor);
ok('  ...the default: a faint warm grey', (await bg()) === 'rgb(241, 238, 234)', await bg());
await sp.evaluate(() => { const r = document.getElementById('setBmAlpha'); r.value = '50'; r.dispatchEvent(new Event('input', { bubbles: true })); });
await wait(500);
const half = await bg();
ok('  ...opacity 50%: half see-through', /0\.5\)$/.test(half), half);
await sp.evaluate(() => { const c = document.getElementById('setBmBg'); c.value = '#ffffff'; c.dispatchEvent(new Event('input', { bubbles: true })); });
await wait(500);
ok('  ...a colour of your own (white here), at that opacity', (await bg()) === 'rgba(255, 255, 255, 0.5)', await bg());
await sp.click('#setBmReset');
await wait(500);
ok('  ...Default puts the faint warm grey back', (await bg()) === 'rgb(241, 238, 234)' && (await sp.evaluate(() => document.getElementById('setBmAlphaVal').textContent)) === '100%', await bg());
await shot(sp, 'settings-bookmarks', { fullPage: true });
await sp.close();
await panel.bringToFront();

// ---- the sound view: the T, and the faint pink on its buttons and on an open tab ----
await panel.click('#soundBtn');
await wait(3500);
const look = await panel.evaluate(() => {
  const s = document.getElementById('soundBtn');
  const bgOf = (id) => getComputedStyle(document.getElementById(id)).backgroundColor;
  return { w: Math.round(s.getBoundingClientRect().width), zoom: Math.round(document.getElementById('zoomIn').getBoundingClientRect().width),
    logo: getComputedStyle(s.querySelector('.tlogo')).display, note: getComputedStyle(s.querySelector('.notesvg')).display, t: bgOf('soundBtn'),
    btns: ['expandBtn', 'collapseBtn', 'zoomOut', 'zoomIn', 'bmBtn', 'moreBtn', 'sndPlayAll', 'sndDefault'].map(bgOf) };
});
const pink = look.btns[0];
const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
ok('the sound view: ♪ turns into the same T, no wider than A+', look.logo === 'block' && look.note === 'none' && look.w <= look.zoom + 1 && look.t === 'rgb(128, 134, 139)', JSON.stringify(look));
ok('  ...every button up top wears the faint pink, the T stays grey', look.btns.every((c) => c === pink) && rgb(pink)[0] > rgb(pink)[2], JSON.stringify(look.btns));
const sbox = panel.locator('.sndbox', { has: panel.locator('.sndrow[title$="long.html"]') });
await sbox.locator('.sndfold').click();
await wait(700);
// (a tab that plays has it a touch lighter since 1.5.3; the colour is read with it paused)
const head = await sbox.evaluate((b) => { b.classList.remove('playing'); const c = getComputedStyle(b.querySelector(':scope > .sndrow')).backgroundColor; return c; });
ok('  ...an open tab\'s title row: the same faint pink (no longer grey)', head === pink, JSON.stringify({ head, pink }));
await shot(panel, 'sound-pink', { clip: { x: 0, y: 0, width: 360, height: 300 } });

await finish(run);
