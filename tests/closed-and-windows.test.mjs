// Closed tabs, empty closed sections, and whole windows dropped into groups, into a spot
// inside a group, between tabs, and onto another window's header.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta', 'epsilon'], height: 1000 });
const { panel, base } = run;
const ids = await panel.evaluate(async (base) => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const mk = async (tabIds, title, color, windowId) => {
    const g = await chrome.tabs.group(windowId ? { tabIds, createProperties: { windowId } } : { tabIds });
    await chrome.tabGroups.update(g, { title, color });
    return g;
  };
  await mk([by('beta'), by('gamma')], 'Work', 'blue');
  // window 2: a loose tab and a group
  const w2 = await chrome.windows.create({ url: base + 'zeta.html' });
  const t2 = await chrome.tabs.create({ windowId: w2.id, url: base + 'eta.html' });
  const t3 = await chrome.tabs.create({ windowId: w2.id, url: base + 'theta.html' });
  await mk([t2.id, t3.id], 'Side', 'green', w2.id);
  // window 3: a loose tab and a group
  const w3 = await chrome.windows.create({ url: base + 'board.html' });
  const t4 = await chrome.tabs.create({ windowId: w3.id, url: base + 'sheet.html' });
  await mk([t4.id], 'Docs', 'orange', w3.id);
  // window 4: one loose tab
  const w4 = await chrome.windows.create({ url: base + 'alpha.html?w4' });
  // window 5: one loose tab
  const w5 = await chrome.windows.create({ url: base + 'gamma.html?w5' });
  const me = await chrome.windows.getCurrent();
  return { w1: me.id, w2: w2.id, w3: w3.id, w4: w4.id, w5: w5.id };
}, base);
// the closed lists one under another (a fresh install shows them as tabs since 1.46)
await panel.evaluate(() => chrome.storage.local.set({ settings: { ...settings, closedView: 'separate' } }));
await panel.bringToFront();
await panel.waitForTimeout(3000);
const wait = (ms) => panel.waitForTimeout(ms);
const section = (name) => panel.evaluate((name) => {
  const head = [...document.querySelectorAll('.sechd')].find((h) => h.querySelector('.name').textContent.startsWith(name + ' ('));
  const box = head && head.parentElement;
  return box && { title: head.querySelector('.name').textContent, arrowHidden: head.querySelector('.chev').classList.contains('none'),
    rows: box.querySelectorAll(':scope > .inner > .tab').length, hasInner: !!box.querySelector(':scope > .inner') };
}, name);

// empty sections: just the header with (0)
let s = await section('Tabs');
ok('empty section: header only, no arrow, no list', s && s.title === 'Tabs (0)' && s.arrowHidden && !s.hasInner, JSON.stringify(s));
ok('a "Recently closed" heading sits over the closed lists, whose names no longer say "Closed"', await panel.evaluate(() => {
  const h = document.querySelector('.closedhead');
  const names = [...document.querySelectorAll('.sechd .name')].map((n) => n.textContent);
  return h && h.textContent === 'Recently closed' && names.length === 4 && names.every((n) => !/Closed/.test(n)) &&
    !!(h.compareDocumentPosition(document.querySelector('.sechd')) & Node.DOCUMENT_POSITION_FOLLOWING);
}));
ok('no "Nothing here yet." anywhere', await panel.evaluate(() => !document.body.textContent.includes('Nothing here yet')));

// a tab closed on its own lands in Closed tabs
await panel.evaluate(async () => {
  const [t] = await chrome.tabs.query({ url: '*://*/epsilon.html' });
  await chrome.tabs.remove(t.id);
});
await wait(2500);
s = await section('Tabs');
ok('a closed tab shows up under Closed tabs', s && s.title === 'Tabs (1)' && s.rows === 1 && !s.arrowHidden, JSON.stringify(s));
await panel.locator('.closedtab', { hasText: 'Page epsilon' }).click();
await wait(2500);
const back = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/epsilon.html' })).length);
s = await section('Tabs');
ok('a click opens it again and takes it off the list', back === 1 && s.title === 'Tabs (0)', back + ' ' + JSON.stringify(s));

// tabs closed with their window, or with their whole group, stay out of Closed tabs
await panel.evaluate(async (base) => {
  const w = await chrome.windows.create({ url: base + 'delta.html?gone' });
  await new Promise((r) => setTimeout(r, 1500));
  await chrome.windows.remove(w.id);
}, base);
await wait(2000);
await panel.evaluate(async () => {
  const [t] = await chrome.tabs.query({ url: '*://*/delta.html' });
  const g = await chrome.tabs.group({ tabIds: [t.id] });
  await chrome.tabGroups.update(g, { title: 'Temp', color: 'red' });
});
await wait(2000);
await panel.evaluate(async () => {
  const [t] = await chrome.tabs.query({ url: '*://*/delta.html' });
  await chrome.tabs.remove(t.id);
});
await wait(2500);
s = await section('Tabs');
ok('tabs closed with their window or their group are not listed', s.title === 'Tabs (0)', JSON.stringify(s));

// ---- whole windows ----
async function dragTo(src, dst, frac) {
  const a = await src.boundingBox(), b = await dst.boundingBox();
  await panel.mouse.move(a.x + 40, a.y + a.height / 2);
  await panel.mouse.down();
  await panel.mouse.move(a.x + 50, a.y + a.height / 2 - 8, { steps: 4 });
  await panel.mouse.move(b.x + 60, b.y + b.height * frac, { steps: 15 });
  await panel.mouse.move(b.x + 62, b.y + b.height * frac, { steps: 2 });
  await wait(250);
  const hint = await panel.evaluate(() => {
    const l = document.querySelector('.mergelabel');
    return { label: l && !l.hidden ? l.textContent : null, faded: document.querySelectorAll('.z-merge').length,
      line: !document.querySelector('.dropline').hidden };
  });
  await panel.mouse.up();
  await wait(3500);
  return hint;
}
const winHead = (id) => panel.locator(`.winbox[data-win="${id}"] > .whead`);
const groupHead = (name) => panel.locator('.ghead', { hasText: name }).first();
const order = () => panel.evaluate(async () => {
  const w = await chrome.windows.getCurrent();
  const tabs = (await chrome.tabs.query({ windowId: w.id })).sort((a, b) => a.index - b.index);
  const titles = {};
  for (const g of await chrome.tabGroups.query({ windowId: w.id })) titles[g.id] = g.title;
  return tabs.map((t) => (t.url.split('/').pop()) + (t.groupId !== -1 ? '@' + titles[t.groupId] : ''));
});
const alive = (id) => panel.evaluate(async (id) => (await chrome.windows.getAll()).some((w) => w.id === id), id);

// window 2 onto the middle of Work's header: everything merges into Work
let h = await dragTo(winHead(ids.w2), groupHead('Work'), 0.5);
ok('over a group header: it fades and says "Merge into group"', h.label === 'Merge into group "Work"' && h.faded === 1, JSON.stringify(h));
let o = await order();
const closedNames = await panel.evaluate(() => data.closed.map((it) => it.title));
ok('window merged into the group: all its tabs are in Work', ['zeta.html@Work', 'eta.html@Work', 'theta.html@Work'].every((x) => o.includes(x)) &&
  !o.some((x) => x.endsWith('@Side')), JSON.stringify(o));
ok('  ...its window closed and its group is not listed as closed', !(await alive(ids.w2)) && !closedNames.includes('Side'), JSON.stringify(closedNames));

// window 3 between two tabs inside Work: its loose tab joins Work there, its group nests in Work
const workRow = panel.locator('.gbox:has(> .ghead:has-text("Work")) > .inner > .tab', { hasText: 'Page beta' });
h = await dragTo(winHead(ids.w3), workRow, 0.8);
ok('inside a group: a dashed line shows the spot', h.line && !h.label, JSON.stringify(h));
o = await order();
const nest = await panel.evaluate(() => {
  const uid = (t) => Object.values(data.items).find((x) => x.live && x.title === t).uid;
  return data.parents[uid('Docs')] === uid('Work');
});
const bi = o.indexOf('beta.html@Work');
ok('its loose tab lands right there inside Work', o[bi + 1] === 'board.html@Work', JSON.stringify(o));
const lastWork = o.map((x) => x.endsWith('@Work')).lastIndexOf(true);
ok('its group follows Work and is nested in it', o[lastWork + 1] === 'sheet.html@Docs' && nest, JSON.stringify(o) + ' nested ' + nest);
await shot(panel, 'window-into-group', { fullPage: true });

// window 4 between loose tabs: lands at that spot
const alphaRow = panel.locator(`.winbox[data-win="${ids.w1}"] > .inner > .tab`, { hasText: 'Page alpha' }).first();
h = await dragTo(winHead(ids.w4), alphaRow, 0.8);
o = await order();
ok('between tabs: the window\'s tab lands right after the row', o[o.indexOf('alpha.html') + 1] === 'alpha.html?w4', JSON.stringify(o));
ok('  ...and its window is gone', !(await alive(ids.w4)));

// window 5 onto a window header: merges into that window
h = await dragTo(winHead(ids.w5), winHead(ids.w1), 0.5);
ok('over a window header: "Merge into Win 1"', h.label === 'Merge into Win 1' && h.faded === 1, JSON.stringify(h));
o = await order();
ok('  ...and it merges at the end of that window', o[o.length - 1] === 'gamma.html?w5' && !(await alive(ids.w5)), JSON.stringify(o));
// the one closed on purpose above is there; none of the merged ones
const cw = await panel.evaluate(() => data.closedWindows.map((r) => r.tabs.map((t) => t.url.split('/').pop()).join(' ')));
ok('merged windows never show up as closed windows', cw.length === 1 && cw[0] === 'delta.html?gone', JSON.stringify(cw));

// a closed list's ⋯: clear just that list, or all of them after one question
await panel.evaluate(async () => {
  const [t] = await chrome.tabs.query({ url: '*://*/beta.html' });
  await chrome.tabs.remove(t.id);
});
await wait(2500);
const before = await panel.evaluate(() => ({ wins: data.closedWindows.length, tabs: data.closedTabs.length }));
const winHeadSec = panel.locator('.sechd', { hasText: 'Windows (' });
await winHeadSec.hover();
const more = await winHeadSec.locator('.more').boundingBox();
await panel.mouse.click(more.x + more.width / 2, more.y + more.height / 2);
await wait(300);
const items = await panel.evaluate(() => [...document.querySelectorAll('#menu > button')].map((b) => [b.textContent.trim(), b.disabled]));
ok('a closed list\'s ⋯ also offers "Clear all closed lists"', items[0][0] === 'Clear closed windows list' && !items[0][1] &&
  // (snapshots add their own two lines below it since 1.5.61)
  items.some(([t, off]) => t === 'Clear all closed lists' && !off), JSON.stringify(items));
const all = await panel.locator('#menu > button', { hasText: 'Clear all closed lists' }).boundingBox();
await panel.mouse.click(all.x + all.width / 2, all.y + all.height / 2);
await wait(2000);
const after = await panel.evaluate(() => ({ wins: data.closedWindows.length, tabs: data.closedTabs.length, groups: data.closed.length,
  sessions: data.sessions.length, names: [...document.querySelectorAll('.sechd .name')].map((n) => n.textContent) }));
ok('  ...after the question every closed list is empty', before.wins === 1 && before.tabs >= 1 && after.wins === 0 && after.tabs === 0 &&
  after.groups === 0 && after.sessions === 0, JSON.stringify({ before, after }));
await finish(run);
