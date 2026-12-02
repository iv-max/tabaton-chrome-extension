// Backup thinning rules, the backup fingerprint, closed lists as tabs, colours on one line at
// a large text size, Settings text size, a window Chrome reopens being recognised, and the last
// session coming back after Chrome restarts.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { launch, ok, shot, finish } from './lib.mjs';

// ---- the thinning rules, on their own ----
const here = path.dirname(fileURLToPath(import.meta.url));
const plan = {};
vm.runInNewContext(fs.readFileSync(path.join(here, '..', 'features', 'backup', 'plan.js'), 'utf8') +
  '\nObject.assign(out, { pickEven, backupsToDrop, localDay, fingerprint });', { out: plan, Date, Math, Number, String, Map, Set });
const day = (y, m, d, h, min = 0) => new Date(y, m - 1, d, h, min).getTime();
ok('pickEven: 3 of 10 are first, middle, last', JSON.stringify(plan.pickEven([...Array(10).keys()], 3)) === '[0,5,9]');
ok('pickEven: 1 of many is the last', JSON.stringify(plan.pickEven([1, 2, 3, 4], 1)) === '[4]');
const now = day(2026, 11, 2, 18);
const files = [];
let id = 1;
for (let m = 0; m < 12 * 60; m += 5) files.push({ id: id++, at: day(2026, 11, 2, 6) + m * 60000 });   // today, every 5 minutes
for (let h = 8; h < 20; h++) files.push({ id: id++, at: day(2026, 11, 1, h) });                         // yesterday, hourly
for (let h = 8; h < 12; h++) files.push({ id: id++, at: day(2026, 10, 1, h) });                         // a month ago
const drop = new Set(plan.backupsToDrop(files, { today: 100, perDay: 1, days: 30 }, now));
const kept = files.filter((f) => !drop.has(f.id));
const keptToday = kept.filter((f) => plan.localDay(f.at) === '2026-11-02');
const keptYesterday = kept.filter((f) => plan.localDay(f.at) === '2026-11-01');
ok('today: 144 files thinned evenly to 100, the newest kept', keptToday.length === 100 && keptToday.some((f) => f.at === files[143].at), String(keptToday.length));
ok('yesterday: only its last file stays', keptYesterday.length === 1 && keptYesterday[0].at === day(2026, 11, 1, 19), JSON.stringify(keptYesterday));
ok('older than 30 days: gone', !kept.some((f) => plan.localDay(f.at) === '2026-10-01'));
const three = new Set(plan.backupsToDrop(files.slice(144, 156), { today: 100, perDay: 3, days: 30 }, now));
ok('3 per earlier day: first, middle, last of that day', files.slice(144, 156).filter((f) => !three.has(f.id)).map((f) => new Date(f.at).getHours()).join() === '8,14,19');
ok('fingerprint: same text same print, other text other print', plan.fingerprint('a') === plan.fingerprint('a') && plan.fingerprint('a') !== plan.fingerprint('b'));

// ---- in Chrome ----
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'tgwm-restart-'));
let run = await launch({ pages: ['alpha', 'beta'], height: 900, profile });
let { panel, base } = run;
const ids = await panel.evaluate(async (base) => {
  const tabs = await chrome.tabs.query({});
  const g = await chrome.tabs.group({ tabIds: [tabs.find((t) => (t.url || '').endsWith('beta.html')).id] });
  await chrome.tabGroups.update(g, { title: 'Work', color: 'blue' });
  const w2 = await chrome.windows.create({ url: base + 'gamma.html' });
  await chrome.tabs.create({ windowId: w2.id, url: base + 'delta.html' });
  return { w2: w2.id };
}, base);
await panel.bringToFront();
await panel.waitForTimeout(3000);

// a window Chrome reopens is recognised: forget which record each open window had, as after a
// restart, and look again
const before = await panel.evaluate(async (w2) => (await chrome.storage.session.get('idToWuid')).idToWuid[w2], ids.w2);
await panel.evaluate(async () => {
  await chrome.storage.session.remove('idToWuid');
  await chrome.runtime.sendMessage({ type: 'snapshot' });
});
await panel.waitForTimeout(1500);
const after = await panel.evaluate(async (w2) => ({ wuid: (await chrome.storage.session.get('idToWuid')).idToWuid[w2],
  closed: data.closedWindows.length }), ids.w2);
ok('a reopened window takes over its old record: no twin under Closed windows', after.wuid === before && after.closed === 0, JSON.stringify({ before, after }));

// the backup only writes when something changed
const p1 = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'backupPreview' }));
await panel.waitForTimeout(1200);
const p2 = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'backupPreview' }));
await panel.evaluate(async (base) => { await chrome.tabs.create({ url: base + 'epsilon.html', active: false }); }, base);
await panel.waitForTimeout(2500);
const p3 = await panel.evaluate(() => chrome.runtime.sendMessage({ type: 'backupPreview' }));
ok('backup fingerprint stays while nothing changes, moves when a tab opens', p1.result.print === p2.result.print && p2.result.print !== p3.result.print,
  [p1.result.print, p2.result.print, p3.result.print].join(' '));

// Settings: closed lists as tabs, backup fields, text size
const sp = await run.settingsPage();
await sp.click('[data-closed=tabs]');
await panel.waitForTimeout(500);
let strip = await panel.evaluate(() => {
  const s = document.querySelector('.ctstrip');
  const on = s && s.querySelector('.cttab.on');
  return s && { tabs: [...s.querySelectorAll('.cttab')].map((b) => b.textContent), on: on.textContent,
    onBg: getComputedStyle(on).backgroundColor, offBg: getComputedStyle(s.querySelector('.cttab:not(.on)')).backgroundColor,
    weights: [...s.querySelectorAll('.cttab')].map((b) => getComputedStyle(b).fontWeight) };
});
ok('Tab view: one block, four tabs, no "Closed" in their names', strip && strip.tabs.length === 4 && /^Windows/.test(strip.on) &&
  strip.tabs.every((t) => !/Closed/.test(t)), JSON.stringify(strip));
ok('  ...the picked tab is grey, not bold', strip.onBg !== strip.offBg && new Set(strip.weights).size === 1 && Number(strip.weights[0]) < 600, JSON.stringify(strip));
await panel.locator('.cttab', { hasText: 'Sessions' }).click();
await panel.waitForTimeout(300);
ok('  ...clicking a tab picks it', /^Sessions/.test(await panel.evaluate(() => document.querySelector('.cttab.on').textContent)));
const look2 = await panel.evaluate(() => {
  const s = document.querySelector('.ctstrip');
  return { strip: getComputedStyle(s).backgroundColor, head: getComputedStyle(document.querySelector('.winbox > .whead')).backgroundColor,
    more: !!s.querySelector('.ctmore'), cls: s.className, counts: [...s.querySelectorAll('.ctcount')].map((c) => getComputedStyle(c).display) };
});
ok('  ...the strip is a header like a window\'s, ⋯ always there, the counts shown', look2.strip === look2.head && look2.more &&
  look2.counts.every((d) => d !== 'none'), JSON.stringify(look2));
const pickTab = async (name) => { await panel.locator('.cttab', { hasText: name }).click(); await panel.waitForTimeout(250); };
const sizes = [];
for (const name of ['Windows', 'Groups', 'Tabs', 'Sessions']) {
  await pickTab(name);
  sizes.push(await panel.evaluate(() => [document.querySelector('.ctstrip').className, !!document.querySelector('.ctmore'),
    getComputedStyle(document.querySelector('.cttab')).fontSize]));
}
ok('  ...picking another list never changes the size of the tabs', sizes.every((x) => JSON.stringify(x) === JSON.stringify(sizes[0])), JSON.stringify(sizes));
const menuOf = async (name) => {
  await pickTab(name);
  const b = await panel.locator('.ctmore').boundingBox();
  await panel.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await panel.waitForTimeout(250);
  const items = await panel.evaluate(() => [...document.querySelectorAll('#menu > button')].map((x) => [x.textContent.trim(), x.disabled]));
  await panel.keyboard.press('Escape');
  return items;
};
const mTabs = await menuOf('Tabs');
const mWins = await menuOf('Windows');
const counts = await panel.evaluate(() => ({ tabs: data.closedTabs.length, wins: data.closedWindows.length,
  all: data.closedTabs.length + data.closedWindows.length + data.closed.length + data.sessions.length }));
// (1.5.61: the snapshot items come after "Clear all closed lists")
const allItem = (m) => m.find((x) => x[0] === 'Clear all closed lists') || [];
ok('  ...⋯: clear the picked list (greyed out while empty), then clear all closed lists', mTabs[0][0] === 'Clear closed tabs list' &&
  mTabs[0][1] === (counts.tabs === 0) && mWins[0][0] === 'Clear closed windows list' && mWins[0][1] === (counts.wins === 0) &&
  mTabs[1] && mTabs[1][0] === 'Clear all closed lists' && allItem(mTabs)[1] === (counts.all === 0), JSON.stringify({ mTabs, mWins, counts }));
await sp.evaluate(() => { const n = document.getElementById('setBackupEvery'); n.value = '0'; n.dispatchEvent(new Event('change')); });
await sp.waitForTimeout(300);
const bk = await sp.evaluate(() => ({ every: document.getElementById('setBackupEvery').value, toast: document.getElementById('toast').textContent,
  status: document.getElementById('setBackupStatus').textContent, on: document.getElementById('setBackup').checked }));
// (1.5.67: the default interval is 10 minutes)
ok('backup: an interval of 0 minutes is refused', bk.every === '10' && /from 1 to 3000/.test(bk.toast), JSON.stringify(bk));
ok('backup: off by default, folder inside Downloads shown', !bk.on && /^Off · Downloads\/Tabaton/.test(bk.status), bk.status);

// a big text size in a narrow panel: Settings follow it, the closed tabs shorten, the colours
// stay on one line
await panel.setViewportSize({ width: 250, height: 900 });
for (let i = 0; i < 9; i++) await panel.click('#zoomIn');
await panel.waitForTimeout(600);
// (wide enough for its rows: a narrower window shows them smaller rather than broken)
await sp.setViewportSize({ width: 720, height: 900 });
await sp.waitForTimeout(300);
const size = await sp.evaluate(() => getComputedStyle(document.documentElement).fontSize);
ok('Settings text follows the panel size', size === '22px', size);
strip = await panel.evaluate(() => {
  const s = document.querySelector('.ctstrip');
  return { cls: s.className, fits: s.scrollWidth <= s.clientWidth + 1, title: s.querySelector('.cttab').title };
});
ok('Tab view at a big size: it shortens itself to fit, full names on hover', /sq\d/.test(strip.cls) && strip.fits && /^\d+ closed windows?$/.test(strip.title), JSON.stringify(strip));
await panel.locator('.ghead', { hasText: 'Work' }).first().click({ button: 'right' });
await panel.waitForTimeout(400);
const tops = await panel.evaluate(() => new Set([...document.querySelectorAll('#menu .sw')].map((b) => Math.round(b.getBoundingClientRect().top))).size);
ok('group colours stay on one line at a big size', tops === 1, String(tops));
await shot(panel, 'big-size-menu');
await panel.keyboard.press('Escape');
for (let i = 0; i < 9; i++) await panel.click('#zoomOut');
await panel.setViewportSize({ width: 360, height: 900 });
await sp.close();
await panel.waitForTimeout(1500);
const errorsBefore = [...run.errors];
await run.close();

// ---- Chrome starts again: the last run's windows are one session ----
run = await launch({ pages: [], height: 900, profile });
({ panel } = run);
await panel.waitForTimeout(3500);
const sess = await panel.evaluate(() => data.sessions.map((s) => ({ windows: s.windows.length, tabs: s.windows.reduce((n, w) => n + w.tabs.length, 0) })));
ok('after a restart the windows of the last run are one session', sess.length === 1 && sess[0].windows >= 2, JSON.stringify(sess));
const winsBefore = await panel.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['normal'] })).length);
await panel.evaluate((sid) => chrome.runtime.sendMessage({ type: 'restoreSession', sid }), await panel.evaluate(() => data.sessions[0].sid));
await panel.waitForTimeout(4000);
const restored = await panel.evaluate(async () => ({
  wins: (await chrome.windows.getAll({ windowTypes: ['normal'], populate: true })).map((w) => w.tabs.map((t) => (t.url || '').split('/').pop()).join(',')),
  sessions: data.sessions.length
}));
ok('restoring the session opens its windows again and clears it', restored.wins.length >= winsBefore + 2 && restored.sessions === 0 &&
  restored.wins.some((w) => /gamma\.html,delta\.html/.test(w)), JSON.stringify(restored));
run.errors.push(...errorsBefore);
await finish(run);
fs.rmSync(profile, { recursive: true, force: true });
