// Version 1.45: a group carried into an open group shows where it lands (after the groups nested
// there; the list around never stays lit) and can be moved among the groups nested there; a tab
// pulled out of a split view by ✋ lands right above or below its own pair (also when the pair is
// last in its window, and on the row beside the pair), ✋ first and larger, a wider middle; the
// outline of a held drag shows on the open tab too; let go where nothing changes, the card glides
// back onto its row; Active tab › Text pulses as a wave along the letters; the store build 1.2.0.
//
// Chrome's split view API is given to the panel by hand, as in split-closed-full.test.mjs.

import { launch, ok, shot, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta'], height: 1000 });
const { panel, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await panel.evaluate(async (base) => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const mk = async (ids, title, color) => { const g = await chrome.tabs.group({ tabIds: ids }); await chrome.tabGroups.update(g, { title, color }); };
  await mk([by('beta'), by('gamma')], 'Work', 'blue');
  await mk([by('delta')], 'Study', 'orange');
  await mk([by('epsilon')], 'Read', 'green');
  await mk([by('zeta')], 'Play', 'red');
  // a second window for split view: a loose tab, then the pair, last in the window
  window.__w2 = (await chrome.windows.create({ url: [base + 'eta.html', base + 'theta.html', base + 'alpha.html?2'], focused: false })).id;
}, base);
await wait(2500);
const uidOf = (title) => panel.evaluate((t) => { const b = [...document.querySelectorAll('.gbox')].find((x) => x.querySelector(':scope > .ghead .name').textContent.startsWith(t)); return b && b.dataset.uid; }, title);
const [work, study, read] = [await uidOf('Work'), await uidOf('Study'), await uidOf('Read')];
await panel.evaluate(([w, s, r]) => chrome.storage.local.set({ parents: { [s]: w, [r]: w } }), [work, study, read]);
await wait(800);
await panel.click('#expandBtn');
await wait(1200);

const tree = () => panel.evaluate(() => [...document.querySelectorAll('.winbox:first-child .gbox')].map((b) => {
  let d = 0;
  for (let p = b.parentElement; p; p = p.parentElement) if (p.classList && p.classList.contains('gbox')) d++;
  return '-'.repeat(d) + b.querySelector(':scope > .ghead .name').textContent;
}).join(' '));
async function dragTo(src, dst, frac, { hold = 150, from, release = true } = {}) {
  const a = await src.boundingBox(), b = await dst.boundingBox();
  const sx = from ? from.x : a.x + 40, sy = from ? from.y : a.y + a.height / 2;
  await panel.mouse.move(sx, sy);
  await panel.mouse.down();
  await panel.mouse.move(sx + 10, sy - 8, { steps: 4 });
  await panel.mouse.move(b.x + 60, b.y + b.height * frac, { steps: 15 });
  await panel.mouse.move(b.x + 64, b.y + b.height * frac, { steps: 2 });
  await wait(hold);
  // Chrome tells the page about a drag held still every few hundred milliseconds; the test browser
  // only when the mouse moves (and a move onto a new element first says only enter and leave)
  await panel.mouse.move(b.x + 65, b.y + b.height * frac);
  await panel.mouse.move(b.x + 66, b.y + b.height * frac);
  await wait(60);
  const hint = await panel.evaluate(() => {
    const l = document.querySelector('.dropline');
    return { line: l.hidden ? null : Math.round(l.getBoundingClientRect().top), lit: [...document.querySelectorAll('.z-into')].map((n) => n.className),
      ring: (() => { const r = document.querySelector('.springring'); return r ? { on: r.parentElement.className, w: getComputedStyle(r).borderTopWidth, z: getComputedStyle(r).zIndex } : null; })() };
  });
  if (release) { await panel.mouse.up(); await wait(1600); }
  return hint;
}
const head = (t) => panel.locator('.ghead', { hasText: t }).first();
const tabRow = (t) => panel.locator('.tab[data-tid]', { hasText: t }).first();

// ---- a group into a group ----
ok('start: Study and Read nested in Work', (await tree()) === 'Work -Study -Read Play', await tree());
let h = await dragTo(head('Play'), head('Study'), 0.1, { release: false });
await panel.mouse.up(); await wait(1200);
ok('a group over the top edge of a nested group: the line, and the list around is not lit', h.line != null && !h.lit.some((c) => /inner/.test(c)), JSON.stringify(h));
await panel.click('#expandBtn'); await wait(600);
// (since 1.46 the line is at the very spot over the parent's tabs: here right under beta)
const betaBottom = await panel.evaluate(() => Math.round([...document.querySelectorAll('.tab[data-tid]')].find((r) => r.textContent.includes('Page beta')).getBoundingClientRect().bottom));
h = await dragTo(head('Play'), tabRow('Page beta'), 0.75);
ok('a group over the open group\'s own tabs: a line right where it lands (not the whole list lit)',
  h.line != null && Math.abs(h.line - betaBottom) <= 4 && !h.lit.length, JSON.stringify({ h, betaBottom }));
ok('  ...dropped, it is inside, after the groups nested above', (await tree()) === 'Work -Study -Read -Play', await tree());
await dragTo(head('Play'), head('Study'), 0.1);
ok('a nested group moves to the top edge of another nested group: before it, still inside', (await tree()) === 'Work -Play -Study -Read', await tree());
h = await dragTo(head('Study'), tabRow('Page gamma'), 0.75);
ok('a nested group carried under its parent\'s last tab goes last', (await tree()) === 'Work -Play -Read -Study', JSON.stringify({ t: await tree(), h }));
h = await dragTo(head('Study'), tabRow('Page gamma'), 0.8);
ok('  ...already there: no line, nothing moves', h.line == null && (await tree()) === 'Work -Play -Read -Study', JSON.stringify({ t: await tree(), h }));
await dragTo(head('Read'), head('Study'), 0.9);
ok('  ...and the bottom edge of a nested group puts it after that one', (await tree()) === 'Work -Play -Study -Read', await tree());
const kept = await panel.evaluate(async ([w]) => Object.values((await chrome.storage.local.get('parents')).parents).filter((p) => p === w).length, [work]);
ok('  ...all three stay nested in Work', kept === 3, String(kept));
await shot(panel, 'nested-groups');

// ---- let go where nothing changes: the card goes back to its row ----
async function dropOnSelf(loc) {
  const a = await loc.boundingBox();
  await panel.mouse.move(a.x + 40, a.y + a.height / 2);
  await panel.mouse.down();
  await panel.mouse.move(a.x + 60, a.y + a.height / 2 + 30, { steps: 6 });
  await panel.mouse.move(a.x + 120, a.y + a.height / 2 + 4, { steps: 6 });
  await panel.mouse.up();
  await wait(40);
  const g = await panel.evaluate((tid) => {
    const ghost = document.querySelector('.cardback');
    if (!ghost) return null;
    const row = document.querySelector('.tab[data-tid="' + tid + '"]');
    const kf = ghost.getAnimations()[0].effect.getKeyframes();
    const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(kf[kf.length - 1].transform);
    const r = row.getBoundingClientRect();
    return { endX: parseFloat(ghost.style.left) + Number(m[1]), endY: parseFloat(ghost.style.top) + Number(m[2]), rowTop: r.top,
      rowMid: r.left + r.width / 2, w: ghost.getBoundingClientRect().width, opacity: kf[kf.length - 1].opacity, dur: ghost.getAnimations()[0].effect.getTiming().duration };
  }, await loc.getAttribute('data-tid'));
  await wait(700);
  const gone = await panel.evaluate(() => !document.querySelector('.cardback'));
  return { g, gone };
}
const self = await dropOnSelf(tabRow('Page alpha'));
ok('a tab let go on itself: the card glides back onto its own row and fades there, in about a quarter of a second',
  self.g && Math.abs(self.g.endY - self.g.rowTop) < 2 && Math.abs(self.g.endX + self.g.w / 2 - self.g.rowMid) < 12 && Number(self.g.opacity) === 0 && self.g.dur <= 300 && self.gone,
  JSON.stringify(self));
await dragTo(tabRow('Page alpha'), tabRow('Page delta'), 0.8, { release: false });
await panel.mouse.up();
await wait(40);
ok('  ...a real move has no card gliding back', await panel.evaluate(() => !document.querySelector('.cardback')));
await wait(1500);

// ---- split view: ✋ above and below its own pair ----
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
    if (Math.abs(a.index - b.index) !== 1 || a.windowId !== b.windowId || a.groupId !== b.groupId || fake.map.has(x) || fake.map.has(y)) throw new Error('These tabs cannot be split');
    const s = fake.next++;
    fake.map.set(x, s); fake.map.set(y, s);
    return s;
  };
  T.unsplit = async (s) => { fake.calls.push(['unsplit', s]); for (const [id, v] of [...fake.map]) if (v === s) fake.map.delete(id); };
  window.__pairIn2 = async (a, b) => {
    const tabs = await real.query({ windowId: window.__w2 });
    const id = (n) => tabs.find((t) => t.url.endsWith('/' + n)).id;
    await T.createSplit([id(a), id(b)]);
    refresh(true);
  };
});
const order2 = () => panel.evaluate(async () => (await chrome.tabs.query({ windowId: window.__w2 })).sort((a, b) => a.index - b.index)
  .map((t) => t.url.split('/').pop().replace('.html', '') + (t.splitViewId !== -1 ? '#' : '')).join(' '));
const W2 = await panel.evaluate(() => window.__w2);
const inW2 = (sel) => panel.locator(`.winbox[data-win="${W2}"] ${sel}`).first();
await panel.evaluate((id) => { ui.expanded.add('w:' + id); }, W2);
await panel.evaluate(() => window.__pairIn2('theta.html', 'alpha.html?2'));
await wait(1000);
ok('second window: a loose tab, then the pair, last in the window', (await order2()) === 'eta theta# alpha?2#', await order2());

const pairRow = () => inW2('.splitrow');
const grabGrip = async (side) => {
  const half = pairRow().locator(side === 'l' ? '.lefthalf' : '.righthalf');
  const hb = await half.boundingBox();
  await panel.mouse.move(hb.x + 30, hb.y + hb.height / 2);
  await wait(450);
  const g = await half.locator('.splitgrip').boundingBox();
  return { half, at: { x: g.x + g.width / 2, y: g.y + g.height / 2 } };
};
// ✋ first, a size larger; the middle wider
let rh = await grabGrip('r');
const look = await panel.evaluate(() => {
  const half = document.querySelector('.splitrow .righthalf');
  const acts = [...half.querySelector('.tabacts').children];
  const em = parseFloat(getComputedStyle(half).fontSize);
  const svgW = (b) => b.querySelector('svg').getBoundingClientRect().width;
  return { first: acts[0].classList.contains('splitgrip'), grip: svgW(acts[0]) / em, moon: svgW(acts[1]) / em,
    mid: document.querySelector('.splitmid').getBoundingClientRect().width / em, rowH: half.getBoundingClientRect().height };
});
ok('✋ is the first of a half\'s buttons, a size larger than the moon', look.first && look.grip > look.moon * 1.15, JSON.stringify(look));
ok('the middle of the pair (⇄) is wider', look.mid >= 1.2, JSON.stringify(look));
await shot(panel, 'split-grip-first', { clip: { x: 0, y: (await pairRow().boundingBox()).y - 30, width: 360, height: 90 } });

// the right half's tab, pulled by ✋, onto the lower half of its own pair (the pair is last)
h = await dragTo(rh.half, pairRow(), 0.8, { from: rh.at });
let o = await order2();
ok('✋: the right tab let go on the lower half of its own pair (last in the window): a line under the pair, and it stays below, out of the pair',
  h.line != null && o === 'eta theta alpha?2' && (await panel.evaluate(() => document.querySelectorAll('.splitrow').length)) === 0, JSON.stringify({ h, o }));
await panel.evaluate(() => window.__pairIn2('theta.html', 'alpha.html?2'));
await wait(1000);
rh = await grabGrip('r');
h = await dragTo(rh.half, pairRow(), 0.2, { from: rh.at });
o = await order2();
ok('✋: the right tab on the upper half of its own pair: above it, out of the pair', h.line != null && o === 'eta alpha?2 theta', JSON.stringify({ h, o }));
await panel.evaluate(() => window.__pairIn2('alpha.html?2', 'theta.html'));
await wait(1000);
const lh = await grabGrip('l');
h = await dragTo(lh.half, pairRow(), 0.85, { from: lh.at });
o = await order2();
ok('✋: the left tab on the lower half: below the pair', o === 'eta theta alpha?2', JSON.stringify({ h, o }));
await panel.evaluate(() => window.__pairIn2('theta.html', 'alpha.html?2'));
await wait(1000);
rh = await grabGrip('r');
h = await dragTo(rh.half, inW2('.tab[data-tid]'), 0.85, { from: rh.at });
o = await order2();
ok('✋: the right tab on the row just above the pair (below that row): out of the pair, between them', o === 'eta alpha?2 theta', JSON.stringify({ h, o }));
const calls = await panel.evaluate(() => window.__split.calls.filter((c) => c[0] === 'unsplit').length);
ok('  ...each time the pair was parted before the move', calls === 4, String(calls));

// ---- the outline on the open tab ----
await panel.evaluate((id) => chrome.tabs.query({ windowId: id }).then((ts) => chrome.tabs.update(ts.sort((a, b) => a.index - b.index)[0].id, { active: true })), W2);
await wait(900);
const activeRow = inW2('.tab.active');
const activeName = await activeRow.locator('.tname').textContent();
h = await dragTo(inW2('.tab[data-tid]:not(.active)'), activeRow, 0.5, { hold: 600, release: false });
await panel.keyboard.press('Escape');
await panel.mouse.up();
await wait(800);
ok('a tab held over the open tab: the outline draws itself around it too (its own layer, 2 px, over the open tab\'s frame)',
  !!h.ring && /\bactive\b/.test(h.ring.on) && h.ring.w === '2px' && Number(h.ring.z) > 0, JSON.stringify({ h, activeName }));

// ---- Active tab › Add pulsation › Text: a wave along the letters ----
await panel.evaluate(() => chrome.storage.local.set({ settings: { ...settings, activePulseText: true } }));
await wait(900);
const wave = await panel.evaluate(() => {
  const name = document.querySelector('.winbox:first-child .tab.active .tname');
  const ls = [...name.querySelectorAll('.wl')];
  return { text: name.textContent, letters: ls.length, whole: getComputedStyle(name).animationName,
    anim: ls[2] && getComputedStyle(ls[2]).animationName, delays: ls.slice(0, 4).map((l) => getComputedStyle(l).animationDelay),
    others: document.querySelectorAll('.tab:not(.active) .wl').length };
});
ok('Active tab › Text: the open tab\'s name, letter by letter, a wave running along it (each letter a moment after the one before)',
  wave.letters === Math.min([...wave.text].length, 60) && wave.anim === 'letterwave' && wave.whole === 'none' &&
  JSON.stringify(wave.delays) === '["0s","0.014s","0.028s","0.042s"]' && wave.others === 0, JSON.stringify(wave));
await panel.evaluate(() => chrome.storage.local.set({ settings: { ...settings, activePulseText: false } }));
await wait(900);
ok('  ...off again: the name is plain text', await panel.evaluate(() => document.querySelectorAll('.wl').length === 0));

// ---- the store build 1.2.0 ----
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-120-'));
let built = '', err = '';
// (1.46: store/release.json moved on to 1.2.1, so 1.2.0 is built from a release file of its own)
const rel120 = path.join(tmp, 'release-1.2.0.json');
fs.writeFileSync(rel120, JSON.stringify({ version: '1.2.0' }));
try { built = execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), rel120, path.join(tmp, 'b')], { encoding: 'utf8' }); }
catch (e) { err = String(e.stderr || e.message); }
const withList = (built.match(/^Built [^:]+: (.*)$/m) || [])[1] || err;
ok('the store build 1.2.0 brings colors, layouts, styles, both closed-list modules and split view, nothing later',
  !err && ['colors', 'layouts', 'styles', 'closedView', 'closedSelect', 'splitView'].every((f) => new RegExp('\\b' + f + '\\b').test(withList)) &&
  !/backup|reload|zoom|bookmarks|playingTabs|memory/.test(withList), withList);
const m120 = !err && JSON.parse(fs.readFileSync(path.join(tmp, 'b', 'manifest.json'), 'utf8'));
ok('  ...with the permissions of 1.0 and nothing more', m120 && JSON.stringify(m120.permissions) === JSON.stringify(['tabs', 'tabGroups', 'storage', 'sidePanel', 'favicon', 'bookmarks', 'scripting']) &&
  !m120.optional_permissions, JSON.stringify(m120 && m120.permissions));
const news = !err && fs.readFileSync(path.join(tmp, 'b', 'panel.html'), 'utf8');
// (1.5.0: the words come from _locales: put them back in place of their keys to read the page)
const words = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/en/messages.json'), 'utf8'));
const newsPart = news ? news.slice(news.indexOf('id="news"'))
  .replace(/<(\w+)([^>]*?) data-i18n(?:-html)?="([^"]+)"([^>]*)><\/\1>/g, (m, tag, a, key, b) => `<${tag}${a}${b}>${(words[key] || {}).message || key}</${tag}>`) : '';
ok('  ...What\'s new has the section "What\'s new in 1.2" with its lines; the 1.2.1 section is left out, and nothing of Full tab',
  news && /<h3>What's new in 1.2<\/h3>/.test(newsPart) && !/What's new in 1\.2\.1/.test(newsPart) && !/Full tab/.test(newsPart), '');

await finish(run);
