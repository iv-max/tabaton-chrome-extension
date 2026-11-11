// Version 1.43 (the Fable review): a tab renamed twice keeps the second name; a snapshot that
// changes nothing writes nothing; the panel asks its questions in its own box; a new tab slides
// in; ⋯ has What's new, Report a bug and Rate; Settings › Styles has four styles on one line,
// Dark without the system, and back / forward arrows instead of "Switch to …?"; the store build
// carries no feature's settings and no build notes.
import { launch, ok, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta'], height: 900 });
const { panel, ctx } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await wait(2500);
const tabId = (name) => panel.evaluate(async (n) => (await chrome.tabs.query({})).find((t) => (t.url || '').endsWith(n + '.html')).id, name);

// ---- a tab renamed twice keeps the second name ----
const beta = await tabId('beta');
const betaPage = ctx.pages().find((p) => p.url().endsWith('beta.html'));
await panel.evaluate((id) => send({ type: 'renameTab', tabId: id, title: 'First name' }), beta);
await wait(400);
const first = await betaPage.title();
await panel.evaluate((id) => send({ type: 'renameTab', tabId: id, title: 'Second name' }), beta);
await wait(600);
const second = await betaPage.title();
ok('a tab renamed twice shows the second name on its page', first === 'First name' && second === 'Second name', first + ' -> ' + second);
// the page changing its own title is still put right
await betaPage.evaluate(() => { document.title = 'The page says'; });
await wait(300);
ok('  ...and the page cannot take the name back', (await betaPage.title()) === 'Second name', await betaPage.title());

// ---- a snapshot that changes nothing writes nothing ----
await wait(1500);
const quiet = await panel.evaluate(async () => {
  const seen = [];
  const on = (changes, area) => { for (const k of Object.keys(changes)) seen.push(area + ':' + k); };
  chrome.storage.onChanged.addListener(on);
  const before = await chrome.storage.local.get(['groups', 'windows', 'lastOpen']);
  for (let i = 0; i < 3; i++) await send({ type: 'snapshot' });
  await new Promise((r) => setTimeout(r, 300));
  const after = await chrome.storage.local.get(['groups', 'windows', 'lastOpen']);
  chrome.storage.onChanged.removeListener(on);
  return { seen, same: JSON.stringify(before) === JSON.stringify(after) };
});
ok('three snapshots with nothing changed write nothing', quiet.same && quiet.seen.length === 0, JSON.stringify(quiet.seen));
// a real change is still written
const gid = await panel.evaluate(async (id) => {
  const g = await chrome.tabs.group({ tabIds: [id] });
  await chrome.tabGroups.update(g, { title: 'Work', color: 'blue' });
  return g;
}, beta);
await wait(1800);
const stored = await panel.evaluate(async () => Object.values((await chrome.storage.local.get('groups')).groups || {}).map((g) => g.title));
ok('  ...and a new group is stored as before', stored.includes('Work'), JSON.stringify(stored));
// one change in Chrome draws the list once, not three times
const draws = await panel.evaluate(async () => {
  let n = 0;
  const list = document.getElementById('list');
  const mo = new MutationObserver((ms) => { if (ms.some((m) => m.target === list)) n++; });
  mo.observe(list, { childList: true });
  const t = (await chrome.tabs.query({})).find((x) => (x.url || '').endsWith('gamma.html'));
  await chrome.tabs.update(t.id, { active: true });
  await new Promise((r) => setTimeout(r, 2000));
  mo.disconnect();
  return n;
});
ok('picking another tab redraws the list once', draws === 1, draws + ' redraws');

// ---- the panel's own questions ----
const usesBrowserBoxes = await panel.evaluate(async () => {
  const srcs = [...document.querySelectorAll('script[src]')].map((s) => s.src);
  const hits = [];
  for (const u of srcs) {
    const text = await (await fetch(u)).text();
    if (/(^|[^.\w])(confirm|prompt|alert)\(/m.test(text.replace(/\/\/.*$/gm, ''))) hits.push(u.split('/').slice(-2).join('/'));
  }
  return hits;
});
ok('no script of the panel calls confirm(), prompt() or alert()', usesBrowserBoxes.length === 0, JSON.stringify(usesBrowserBoxes));
await panel.evaluate(() => { window.__askByHand = true; });
const winCount = () => panel.evaluate(async () => (await chrome.windows.getAll({ windowTypes: ['normal'] })).length);
const winsBefore = await winCount();
await panel.evaluate(() => { closeWindow(data.windows[0]); });
await wait(300);
const box = await panel.evaluate(() => {
  const a = document.getElementById('ask');
  return { up: !!a && !a.hidden, title: a && a.querySelector('.asktitle').textContent, more: a && a.querySelector('.askmore').textContent,
    yes: a && a.querySelector('#askOk').textContent, focus: document.activeElement && document.activeElement.id, input: a && !a.querySelector('#askInput').hidden };
});
ok('closing a window with several tabs asks in the panel\'s own box', box.up && /^Close .* with \d+ tabs\?$/.test(box.title) && /Closed windows/.test(box.more) &&
  box.yes === 'Close window' && box.focus === 'askOk' && !box.input, JSON.stringify(box));
await panel.keyboard.press('Escape');
await wait(300);
ok('  ...Esc answers no: the window stays, the box is gone', (await winCount()) === winsBefore && await panel.evaluate(() => document.getElementById('ask').hidden));
// a question with a text field: the tab's name
const named = await panel.evaluate(async () => {
  const p = askText('New tab name', 'Old name', { ok: 'Rename' });
  const a = document.getElementById('ask');
  const input = a.querySelector('#askInput');
  const state = { shown: !input.hidden, value: input.value, focus: document.activeElement === input };
  input.value = 'Typed name';
  input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
  return { ...state, answer: await p, cancelled: await (async () => { const q = askText('Again', 'x'); document.getElementById('askNo').click(); return q; })() };
});
ok('a question with a text field gives the text on Enter and null on Cancel', named.shown && named.value === 'Old name' && named.focus &&
  named.answer === 'Typed name' && named.cancelled === null, JSON.stringify(named));
await panel.evaluate(() => { window.__askByHand = false; });

// ---- a tab that has just opened slides in ----
const fresh = await ctx.newPage();
await fresh.goto(run.base + 'epsilon.html');
await panel.bringToFront();
const entered = await panel.evaluate(async () => {
  for (let i = 0; i < 40; i++) {
    const row = [...document.querySelectorAll('.tab.enter')][0];
    if (row) return { name: row.querySelector('.tname').textContent, anim: getComputedStyle(row).animationName };
    await new Promise((r) => setTimeout(r, 25));
  }
  return null;
});
ok('a tab that has just opened slides into the list', !!entered && entered.anim === 'tabenter', JSON.stringify(entered));
await wait(900);
ok('  ...and a moment later it is a row like any other', await panel.evaluate(() => !document.querySelector('.tab.enter')));

// ---- ⋯: What's new, Report a bug, Rate ----
await panel.click('#moreBtn');
const more = await panel.evaluate(() => [...document.querySelectorAll('#menu button .ml')].map((b) => b.textContent));
ok('⋯ has What\'s new, Report a bug and Rate Tabaton', ["What's new", 'Report a bug', 'Rate Tabaton'].every((x) => more.includes(x)), JSON.stringify(more));
await panel.evaluate(() => [...document.querySelectorAll('#menu button')].find((b) => b.textContent.includes("What's new")).click());
await wait(200);
ok('  ...What\'s new opens its sheet, and Esc closes it', await panel.evaluate(() => !document.getElementById('news').hidden));
await panel.keyboard.press('Escape');
await wait(100);
ok('  ...closed again', await panel.evaluate(() => document.getElementById('news').hidden));

// ---- Settings › Styles: four styles on one line, Dark, and the arrows ----
const sp = await run.settingsPage();
let asked = 0;
sp.on('dialog', () => { asked++; });
const rowAt = async (w) => {
  await sp.setViewportSize({ width: w, height: 900 });
  await sp.waitForTimeout(150);
  return sp.evaluate(() => ['preDefault', 'preChrome', 'preDark', 'preSeed'].map((id) => {
    const b = document.getElementById(id);
    const r = b.getBoundingClientRect();
    return { text: b.textContent, top: Math.round(r.top), fits: b.scrollWidth <= b.clientWidth + 1 };
  }));
};
for (const w of [300, 360, 420, 540]) {
  const row = await rowAt(w);
  ok(`the four styles sit on one line at ${w}px, every name whole`, new Set(row.map((b) => b.top)).size === 1 && row.every((b) => b.fits) &&
    row.map((b) => b.text).join('|') === 'Default|Follow Chrome|Dark|Color', JSON.stringify(row));
}
await sp.setViewportSize({ width: 360, height: 900 });
const pressed = () => sp.evaluate(() => ['preDefault', 'preChrome', 'preDark', 'preSeed'].filter((id) => document.getElementById(id).classList.contains('on')));
const look = () => panel.evaluate(() => ({ dark: document.documentElement.classList.contains('dark'),
  bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(), tint: getComputedStyle(document.documentElement).getPropertyValue('--panel-tint').trim() }));
ok('a new install is on Default, with nothing to step back to', JSON.stringify(await pressed()) === '["preDefault"]' &&
  await sp.evaluate(() => document.getElementById('histBack').disabled && document.getElementById('histFwd').disabled), JSON.stringify(await pressed()));
const light = await look();
await sp.click('#preDark');
await wait(400);
const dark = await look();
ok('Dark turns the panel dark although the system is light, without asking', asked === 0 && !light.dark && dark.dark && dark.bg === '#202124' &&
  JSON.stringify(await pressed()) === '["preDark"]' && await sp.evaluate(() => document.documentElement.classList.contains('dark')), JSON.stringify({ light, dark, asked }));
await sp.click('#preChrome');
await wait(300);
const follow = await look();
ok('Follow Chrome goes back to the system\'s light, in Chrome\'s soft look', !follow.dark && follow.bg === '#ffffff' && /, 1\)$/.test(follow.tint) &&
  JSON.stringify(await pressed()) === '["preChrome"]', JSON.stringify(follow));
await sp.click('#preSeed');
await wait(300);
ok('Color is picked together with its colour box', JSON.stringify(await pressed()) === '["preSeed"]' && await sp.evaluate(() => document.getElementById('seedWrap').classList.contains('on')));
// back, back, back: Follow Chrome, Dark, Default; forward again
await sp.click('#histBack');
await wait(200);
const b1 = await pressed();
await sp.click('#histBack');
await wait(300);
const b2 = await pressed();
const b2look = await look();
await sp.click('#histBack');
await wait(200);
const b3 = await pressed();
const atStart = await sp.evaluate(() => document.getElementById('histBack').disabled);
await sp.click('#histFwd');
await wait(300);
const f1 = await pressed();
ok('the back arrow steps through the changes, the forward arrow returns', b1[0] === 'preChrome' && b2[0] === 'preDark' && b2look.dark && b3[0] === 'preDefault' && atStart && f1[0] === 'preDark',
  JSON.stringify({ b1, b2, b3, atStart, f1 }));
// a new change after stepping back drops the steps ahead
await sp.click('#preChrome');
await wait(200);
ok('  ...a new change after stepping back leaves nothing ahead', await sp.evaluate(() => document.getElementById('histFwd').disabled && !document.getElementById('histBack').disabled));
// a colour dragged about is one step
await sp.evaluate(async () => {
  const c = document.getElementById('setHead');
  for (const v of ['#111111', '#222222', '#333333', '#004d40']) { c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 60)); }
});
await wait(300);
await sp.click('#histBack');
await wait(300);
ok('a colour dragged through many values is one step back', JSON.stringify(await pressed()) === '["preChrome"]', JSON.stringify(await pressed()));
// the steps outlive the Settings window
await sp.close();
const sp2 = await run.settingsPage();
ok('the steps are still there when Settings open again', await sp2.evaluate(() => !document.getElementById('histFwd').disabled));
// more than 20 changes: the oldest go
await sp2.evaluate(async () => {
  for (let i = 0; i < 26; i++) { document.getElementById(i % 2 ? 'preDark' : 'preChrome').click(); await new Promise((r) => setTimeout(r, 60)); }
});
const kept = await sp2.evaluate(async () => (await chrome.storage.session.get('styleHistory')).styleHistory.list.length);
ok('the last 20 changes are kept (and where they started)', kept === 21, String(kept));
await sp2.click('#preDefault');
await wait(300);
await sp2.close();

// ---- the system in dark mode: Default turns dark by itself ----
await run.close();
const night = await launch({ pages: ['alpha', 'beta'], height: 700, colorScheme: 'dark' });
await night.panel.waitForTimeout(2000);
const nl = await night.panel.evaluate(() => ({ bg: getComputedStyle(document.documentElement).getPropertyValue('--bg').trim(),
  tint: getComputedStyle(document.documentElement).getPropertyValue('--panel-tint').trim(), head: getComputedStyle(document.documentElement).getPropertyValue('--head-bg').trim() }));
ok('with the system dark, Default is dark in Chrome\'s dark look', nl.bg === '#202124' && /^rgba\(\d+, \d+, \d+, 1\)$/.test(nl.tint) && /^#[0-9a-f]{6}$/.test(nl.head), JSON.stringify(nl));
const nsp = await night.settingsPage();
ok('  ...and Settings still call it Default', await nsp.evaluate(() => document.getElementById('preDefault').classList.contains('on')));
await nsp.evaluate(() => { const c = document.getElementById('setHead'); c.value = '#004d40'; c.dispatchEvent(new Event('input', { bubbles: true })); });
await night.panel.waitForTimeout(400);
const own = await night.panel.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
ok('  ...touching a colour there makes the dark look your own, keeping the rest', own.chromeMode === 'off' && own.headBg === '#004d40' && own.panelAlpha === 100, JSON.stringify({ m: own.chromeMode, h: own.headBg, a: own.panelAlpha }));
await nsp.close();
ok('no errors in the dark panel', night.errors.length === 0, JSON.stringify(night.errors));
await night.close();

// ---- the store build: nothing of the features in the core, no build notes in the package ----
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-fable-'));
const rel = path.join(tmp, 'rel.json');
fs.writeFileSync(rel, JSON.stringify({ version: '1.0.2' }));
execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), rel, path.join(tmp, 'out')], { encoding: 'utf8' });
const all = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else all.push(path.relative(path.join(tmp, 'out'), p)); } })(path.join(tmp, 'out'));
ok('the store package holds no feature.json and no SVG drawings', !all.some((f) => /feature\.json$|\.svg$/.test(f)), all.filter((f) => /json$|svg$/.test(f)).join(', '));
const coreJs = fs.readFileSync(path.join(tmp, 'out/core/core.js'), 'utf8') + fs.readFileSync(path.join(tmp, 'out/core/pieces.js'), 'utf8');
const left = ['soundColor', 'backupOn', 'memAlert', 'bmButton', 'letterWidth', 'chromeMode', 'closedView', 'zoomButton', 'autoreload:', 'gear:', "perf: '<svg"].filter((k) => coreJs.includes(k));
ok('the core of the store build carries no feature\'s settings or icons', left.length === 0, left.join(', '));
const store = await launch({ pages: ['alpha', 'beta'], height: 700, ext: path.join(tmp, 'out') });
await store.panel.waitForTimeout(2000);
const st = await store.panel.evaluate(async () => {
  const p = ask('A question?', { ok: 'Yes' });
  return { answer: await p, tabs: document.querySelectorAll('.tab').length, menu: typeof reportBug === 'function' };
});
ok('the store build asks its questions in its own box too, and draws its tabs', st.answer === true && st.tabs >= 2 && st.menu, JSON.stringify(st));
await finish(store);
