// Export: a session (open windows and all of Recently closed), one window, one group. Import opens
// what a file holds: one window at once; several windows after a question (as they were, all in
// one window, or only into Recently closed). An open menu keeps clicks off the list under it.
import fs from 'node:fs';
import { launch, ok, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta'], height: 900 });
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
  await mk([by('delta')], 'Study', 'orange');
  const w2 = await chrome.windows.create({ url: base + 'zeta.html' });
  const t = await chrome.tabs.create({ windowId: w2.id, url: base + 'eta.html' });
  await mk([t.id], 'Side', 'green', w2.id);
  const me = await chrome.windows.getCurrent();
  return { w1: me.id, w2: w2.id };
}, base);
await panel.bringToFront();
await panel.waitForTimeout(2500);
// Study nested in Work
await panel.evaluate(async () => {
  const uid = (t) => Object.values(data.items).find((x) => x.title === t).uid;
  data.parents[uid('Study')] = uid('Work');
  await saveParents();
});
await panel.waitForTimeout(800);

const grab = async (open) => {
  const [dl] = await Promise.all([panel.waitForEvent('download'), open()]);
  return { name: dl.suggestedFilename(), json: JSON.parse(fs.readFileSync(await dl.path(), 'utf8')) };
};
const menuItem = (text) => panel.locator('#menu > button', { hasText: text }).click();
const titles = (groups) => Object.values(groups).map((g) => g.title).sort().join(',');

// the session
let f = await grab(async () => { await panel.click('#moreBtn'); await menuItem('Export session to file'); });
const sessionFile = f;
const w1 = f.json.windows.find((w) => w.tabs.some((t) => t.url.endsWith('beta.html')));
ok('session: both open windows, every group, the nesting', /^tabaton-session-/.test(f.name) && f.json.kind === 'everything' && f.json.windows.length === 2 &&
  Array.isArray(f.json.closedTabs) && Array.isArray(f.json.sessions) &&
  titles(f.json.groups) === 'Side,Study,Work' && Object.keys(f.json.parents).length === 1, f.name + ' ' + titles(f.json.groups));
ok('  ...each window lists its tabs with their groups', w1 && w1.tabs.find((t) => t.url.endsWith('beta.html')).group.title === 'Work' &&
  w1.tabs.find((t) => t.url.endsWith('alpha.html')).group === null, JSON.stringify(w1 && w1.tabs.map((t) => t.group && t.group.title)));

// one window, from its menu
f = await grab(async () => {
  await panel.locator(`.winbox[data-win="${ids.w2}"] > .whead`).click({ button: 'right' });
  await menuItem('Export window to file');
});
const winFile = f;
ok('one window: its tabs and only its groups', f.json.kind === 'window' && f.json.windows.length === 1 &&
  f.json.windows[0].tabs.length === 2 && titles(f.json.groups) === 'Side', f.name + ' ' + titles(f.json.groups));

// one group, from its menu, with the group nested in it
f = await grab(async () => {
  await panel.locator('.ghead', { hasText: 'Work' }).first().click({ button: 'right' });
  await menuItem('Export group to file');
});
const work = Object.values(f.json.groups).find((g) => g.title === 'Work');
ok('one group: it and its nested group, with the nesting', f.json.kind === 'group' && titles(f.json.groups) === 'Study,Work' &&
  Object.values(f.json.parents)[0] === work.uid && work.tabs.length === 2, f.name + ' ' + titles(f.json.groups));

// an open menu: a click on the list only closes it
const before = await panel.evaluate((id) => document.querySelector(`.winbox[data-win="${id}"] > .whead`).getAttribute('aria-expanded'), ids.w2);
await panel.click('#moreBtn');
const box = await panel.locator(`.winbox[data-win="${ids.w2}"] > .whead`).boundingBox();
await panel.mouse.click(box.x + 60, box.y + box.height / 2);
await panel.waitForTimeout(400);
const after = await panel.evaluate((id) => ({
  exp: document.querySelector(`.winbox[data-win="${id}"] > .whead`).getAttribute('aria-expanded'),
  menu: !document.getElementById('menu').hidden
}), ids.w2);
ok('with a menu open, a click on a window only closes the menu', !after.menu && after.exp === before, JSON.stringify({ before, after }));

// import: close window 2, forget it, then bring it back from its file
await panel.evaluate(async (id) => chrome.windows.remove(id), ids.w2);
await panel.waitForTimeout(2500);
await panel.evaluate(async () => {
  await chrome.runtime.sendMessage({ type: 'deleteWindowRec', all: true });
  const side = Object.values(data.items).find((x) => x.title === 'Side');
  await chrome.runtime.sendMessage({ type: 'deleteGroups', uids: [side.uid] });
});
await panel.waitForTimeout(1500);
const gone = await panel.evaluate(() => ({ w: data.closedWindows.length, side: data.closed.some((x) => x.title === 'Side') }));
const tmp = (await import('node:os')).tmpdir() + '/window-import-test.json';
fs.writeFileSync(tmp, JSON.stringify(winFile.json));
const winsBefore = await panel.evaluate(async () => (await chrome.windows.getAll()).length);
await panel.setInputFiles('#importFile', tmp);
await panel.waitForTimeout(3500);
const opened = await panel.evaluate(async () => {
  const wins = await chrome.windows.getAll({ populate: true });
  const w = wins.find((x) => x.tabs.some((t) => (t.url || '').endsWith('zeta.html')));
  if (!w) return null;
  const gs = await chrome.tabGroups.query({ windowId: w.id });
  return { all: wins.length, tabs: w.tabs.length, groups: gs.map((g) => g.title), toast: document.getElementById('toast').textContent,
    menu: !document.getElementById('menu').hidden };
});
ok('import of one window: it opens right away in a new window, with its group, no question', gone.w === 0 && !gone.side &&
  opened && opened.all === winsBefore + 1 && opened.tabs === 2 && opened.groups.join() === 'Side' && !opened.menu, JSON.stringify({ gone, opened }));

// a session file with two windows: a question first, then all in one window
fs.writeFileSync(tmp, JSON.stringify(sessionFile.json));
await panel.setInputFiles('#importFile', tmp);
await panel.waitForTimeout(800);
const ask = await panel.evaluate(() => ({ shown: !document.getElementById('menu').hidden,
  buttons: [...document.querySelectorAll('#menu .importbtn')].map((b) => b.textContent) }));
ok('a file with several windows asks how to bring them in', ask.shown && JSON.stringify(ask.buttons) ===
  '["Open them as they were","Open in one window","Only add to Recently closed"]', JSON.stringify(ask));
const allWins = await panel.evaluate(async () => (await chrome.windows.getAll()).map((w) => w.id));
await panel.locator('#menu .importbtn', { hasText: 'Open in one window' }).click();
await panel.waitForTimeout(5000);
const one = await panel.evaluate(async (old) => {
  const wins = (await chrome.windows.getAll({ populate: true })).filter((w) => !old.includes(w.id));
  if (wins.length !== 1) return { count: wins.length };
  const gs = await chrome.tabGroups.query({ windowId: wins[0].id });
  const items = Object.values(data.items).filter((x) => x.live && x.live.windowId === wins[0].id);
  const byTitle = (t) => items.find((x) => x.title === t);
  const nested = (child, parent) => !!(byTitle(child) && byTitle(parent) && data.parents[byTitle(child).uid] === byTitle(parent).uid);
  return { count: 1, groups: gs.map((g) => g.title), tabs: wins[0].tabs.length,
    workInWin1: nested('Work', 'Win 1'), sideInWin2: nested('Side', 'Win 2') };
}, allWins);
ok('  ..."Open in one window": each window becomes a group, its groups nested in it', one.count === 1 &&
  one.groups.includes('Win 1') && one.groups.includes('Work') && one.groups.includes('Side') && one.workInWin1 && one.sideInWin2,
  JSON.stringify(one));
fs.rmSync(tmp, { force: true });
await finish(run);
