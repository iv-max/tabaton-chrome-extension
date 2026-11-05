// Export: everything, one window, one group; import brings windows back as restorable closed
// windows and groups as closed groups. An open menu keeps clicks off the list under it.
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

// everything
let f = await grab(async () => { await panel.click('#moreBtn'); await menuItem('Export everything to file'); });
const w1 = f.json.windows.find((w) => w.tabs.some((t) => t.url.endsWith('beta.html')));
ok('everything: both open windows, every group, the nesting', f.json.kind === 'everything' && f.json.windows.length === 2 &&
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
await panel.setInputFiles('#importFile', tmp);
await panel.waitForTimeout(2000);
const back = await panel.evaluate(() => ({
  windows: data.closedWindows.map((r) => ({ name: r.name, n: r.tabs.length })),
  side: data.closed.some((x) => x.title === 'Side'),
  toast: document.getElementById('toast').textContent
}));
ok('import: the window comes back under Closed windows, named, with its tabs', gone.w === 0 && !gone.side &&
  back.windows.length === 1 && /^Win 2/.test(back.windows[0].name) && back.windows[0].n === 2, JSON.stringify({ gone, back }));
ok('  ...and its group under Closed groups', back.side, back.toast);
await panel.locator('.closedwin .whead').first().hover();
await panel.locator('.closedwin .whead button[aria-label="Restore this window"]').first().click();
await panel.waitForTimeout(3000);
const restored = await panel.evaluate(async () => {
  const wins = await chrome.windows.getAll({ populate: true });
  const w = wins.find((x) => x.tabs.some((t) => (t.url || '').endsWith('zeta.html')));
  if (!w) return null;
  const gs = await chrome.tabGroups.query({ windowId: w.id });
  return { tabs: w.tabs.length, groups: gs.map((g) => g.title) };
});
ok('  ...and restores like any closed window', restored && restored.tabs === 2 && restored.groups.join() === 'Side', JSON.stringify(restored));
fs.rmSync(tmp, { force: true });
await finish(run);
