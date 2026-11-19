// Version 1.36: the store build. The same code, built with only the core (store 1.0.0), runs on
// its own: the tree, search, drag, the closed lists and files work, and nothing of a feature that
// is left out is there (no B, no ♪, no speedometer, no Settings, no auto-reload, no memory).
// Built with every feature it behaves like the repository. The build refuses a new install
// warning and a permission nothing uses.
// Version 1.38: without a list in release.json the build takes every feature whose store version
// has come; a feature that requires another (Playing Tabs Plus and audio routing need Playing
// Tabs) is refused without it; a permission the build does not know stops it.

import { launch, ok, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-store-'));
const features = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'features'))
  .filter((d) => fs.existsSync(path.join(ROOT, 'features', d, 'feature.json'))).map((d) => [d, true]));
// on: a list of features, or null for "whatever the version brings"; root: another copy of the code
const build = (name, on, env = {}, root = ROOT) => {
  const rel = path.join(tmp, name + '.json');
  fs.writeFileSync(rel, JSON.stringify(on ? { version: name, features: Object.fromEntries(Object.keys(features).map((k) => [k, on.includes(k)])) } : { version: name }));
  try {
    return { out: execFileSync(process.execPath, [path.join(root, 'tools/build-store.mjs'), rel, path.join(tmp, name)], { encoding: 'utf8', env: { ...process.env, ...env } }), dir: path.join(tmp, name) };
  } catch (e) { return { error: String(e.stderr || e.message) }; }
};
const builtWith = (b) => ((b.out || '').match(/^Built [^:]+: (.*)$/m) || [])[1] || b.error;

// ---- 1.0.0: the core alone ----
const core = build('1.0.0', []);
ok('the store build of 1.0.0 (the core alone) passes its own checks', !core.error, core.error || core.out.split('\n')[0]);
const man = JSON.parse(fs.readFileSync(path.join(core.dir, 'manifest.json'), 'utf8'));
ok('  ...its manifest asks only for what the core uses', JSON.stringify(man.permissions) === JSON.stringify(['tabs', 'tabGroups', 'storage', 'sidePanel', 'favicon', 'bookmarks', 'scripting']) &&
  !man.optional_permissions && !man.content_scripts && !man.commands && man.version === '1.0.0', JSON.stringify(man.permissions));
ok('  ...no feature folder is in it', !fs.existsSync(path.join(core.dir, 'features')));

// ---- every feature on: like the repository ----
const full = build('9.9.9', Object.keys(features));
ok('the store build with every feature passes its checks', !full.error, full.error || '');
const fman = JSON.parse(fs.readFileSync(path.join(full.dir, 'manifest.json'), 'utf8'));
const dev = JSON.parse(fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8'));
const sameSet = (a, b) => JSON.stringify([...(a || [])].sort()) === JSON.stringify([...(b || [])].sort());
ok('  ...and asks for exactly the permissions of the repository version', sameSet(fman.permissions, dev.permissions) &&
  sameSet(fman.optional_permissions, dev.optional_permissions) && sameSet(fman.host_permissions, dev.host_permissions) && !!fman.commands && !!fman.content_scripts,
  JSON.stringify({ store: fman.permissions, dev: dev.permissions }));

// ---- the checks themselves ----
const warn = path.join(tmp, 'warnings.json');
fs.writeFileSync(warn, JSON.stringify({ warnings: ['Read your browsing history'] }));
const bad = build('1.0.1', [], { TABATON_WARNINGS: warn });
ok('a build that would add install warnings is refused', !!bad.error && /new install warnings/.test(bad.error), (bad.error || '').split('\n')[0]);

// ---- the release number picks the features ----
const at130 = build('1.3.0', null);
ok('a release.json with no list takes every feature whose store version has come (1.3.0: zoom, not bookmarks)',
  !at130.error && /\bzoom\b/.test(builtWith(at130)) && /\breload\b/.test(builtWith(at130)) && !/bookmarks/.test(builtWith(at130)), builtWith(at130));
const at161 = build('1.6.1', null);
ok('  ...1.6.1 brings Playing Tabs and Plus, not audio routing', !at161.error && /\bplayingTabs\b/.test(builtWith(at161)) &&
  /\bplayingTabsPlus\b/.test(builtWith(at161)) && !/audioRouting/.test(builtWith(at161)), builtWith(at161));
const m161 = !at161.error && JSON.parse(fs.readFileSync(path.join(at161.dir, 'manifest.json'), 'utf8'));
ok('  ...and no capture permissions, no shortcut, no page menu until audio routing (1.7.0)', m161 && !m161.commands &&
  !(m161.permissions || []).includes('contextMenus') && !(m161.optional_permissions || []).includes('tabCapture'), JSON.stringify(m161 && [m161.permissions, m161.optional_permissions]));
const orphan = build('9.9.8', Object.keys(features).filter((id) => id !== 'playingTabs'));
ok('a feature without one it requires is refused (audio routing without Playing Tabs)', !!orphan.error && /requires|which it requires/.test(orphan.error), (orphan.error || '').split('\n')[0]);
// a copy of the code where a feature asks for a permission the build has never seen
const copy = path.join(tmp, 'code');
for (const rel of ['tools', 'core', 'features', 'icons', 'store', '_locales', 'background.js', 'panel.html', 'manifest.json']) fs.cpSync(path.join(ROOT, rel), path.join(copy, rel), { recursive: true });
const zj = path.join(copy, 'features/zoom/feature.json');
const zf = JSON.parse(fs.readFileSync(zj, 'utf8'));
fs.writeFileSync(zj, JSON.stringify({ ...zf, permissions: ['pageCapture'], uses: { pageCapture: 'chrome.pageCapture' } }));
fs.appendFileSync(path.join(copy, 'features/zoom/bg.js'), '\nchrome.pageCapture;\n');
const unknown = build('9.9.7', Object.keys(features), {}, copy);
ok('a permission the build does not know stops it', !!unknown.error && /unknown to the build/.test(unknown.error), (unknown.error || '').split('\n')[0]);

// ---- every release of the roadmap, and every "all but one feature": each builds, loads and
// draws its panel (and its Settings, where it has them) without one error ----
const roadmap = path.join(tmp, 'roadmap');
let list = '';
try { list = execFileSync(process.execPath, [path.join(ROOT, 'tools/build-roadmap.mjs'), '--each-off', roadmap], { encoding: 'utf8' }); }
catch (e) { list = ''; ok('every roadmap release builds', false, String(e.stderr || e.message).split('\n').slice(0, 3).join(' ')); }
const builds = list.trim().split('\n').filter(Boolean).map((l) => l.split('\t'));
ok('every roadmap release builds, and every set with one feature left out', builds.length >= 10, builds.map((b) => b[0]).join(', '));
const broken = [];
for (const [name, dir, on] of builds) {
  const r = await launch({ pages: ['alpha', 'beta'], ext: dir });
  await r.panel.waitForTimeout(1300);
  const drawn = await r.panel.evaluate(() => document.querySelectorAll('.winbox').length);
  if ((on || '').split(',').includes('colors')) {
    const sp = await r.settingsPage();
    await sp.waitForTimeout(300);
    await sp.close();
  }
  if (!drawn || r.errors.length) broken.push(name + ': ' + (drawn ? r.errors.join(' | ') : 'nothing drawn'));
  await r.close();
}
ok('  ...each of them loads, draws its panel and Settings without an error', builds.length && !broken.length, broken.join(' ;; ').slice(0, 600));

const run = await launch({ pages: ['alpha', 'beta', 'gamma'], ext: core.dir });
const { panel } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await panel.evaluate(async () => {
  const [beta] = await chrome.tabs.query({ url: '*://*/beta.html' });
  const g = await chrome.tabs.group({ tabIds: [beta.id] });
  await chrome.tabGroups.update(g, { title: 'Work', color: 'blue' });
});
await panel.bringToFront();
await wait(2000);
const look = await panel.evaluate(() => ({
  windows: document.querySelectorAll('.winbox').length, group: !!document.querySelector('.ghead'),
  tabs: [...document.querySelectorAll('.tab .tname')].map((n) => n.textContent),
  buttons: [...document.querySelectorAll('header .toolbar button')].map((b) => b.id),
  extra: ['bmBtn', 'soundBtn', 'perfBtn', 'soundBar'].filter((id) => document.getElementById(id)),
  foot: document.getElementById('stats').textContent,
}));
ok('the 1.0.0 panel shows windows, groups and tabs', look.windows === 1 && look.group && look.tabs.includes('Page alpha'), JSON.stringify(look));
ok('  ...with no B, no ♪, no speedometer', look.extra.length === 0 && JSON.stringify(look.buttons) === '["expandBtn","collapseBtn","zoomOut","zoomIn","moreBtn"]', JSON.stringify(look));
ok('  ...the bottom line counts windows, groups and tabs, without memory', /^Windows 1 · Groups 1 · Tabs \d+$/.test(look.foot), look.foot);
await panel.click('#moreBtn');
await wait(200);
const more = await panel.evaluate(() => [...document.querySelectorAll('#menu > button')].map((b) => b.textContent.trim()));
await panel.keyboard.press('Escape');
await panel.mouse.click(5, 300);
await wait(200);
ok('  ...⋯ has no Settings yet (they come with the colours)', !more.some((t) => /Settings/.test(t)) && more.some((t) => /Export session/.test(t)), JSON.stringify(more));
await panel.locator('.tab', { hasText: 'Page alpha' }).click({ button: 'right' });
await wait(200);
const menu = await panel.evaluate(() => [...document.querySelectorAll('#menu > button')].map((b) => b.textContent.trim()));
await panel.keyboard.press('Escape');
await panel.mouse.click(5, 300);
ok('  ...a tab\'s menu reloads, but has no auto-reload or other reload kinds yet', menu.some((t) => /^Reload tab/.test(t)) &&
  !menu.some((t) => /Auto-reload|ignore cache|Hard reload/.test(t)), JSON.stringify(menu));
await panel.locator('.tab', { hasText: 'Page alpha' }).hover();
await wait(200);
const hover = await panel.evaluate(() => { const r = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('Page alpha'));
  return { mem: !!r.querySelector('.perfval'), acts: r.querySelectorAll('.tabacts .act').length }; });
ok('  ...a tab shows its buttons, and no memory', !hover.mem && hover.acts === 4, JSON.stringify(hover));
await panel.fill('#search', 'gamma');
await wait(500);
const found = await panel.evaluate(() => [...document.querySelectorAll('.tab .tname')].map((n) => n.textContent));
await panel.fill('#search', '');
ok('  ...search works', JSON.stringify(found) === '["Page gamma"]', JSON.stringify(found));
// close a tab: it shows under Recently closed, which has windows, groups and tabs (sessions come later)
await panel.evaluate(async () => { const [g] = await chrome.tabs.query({ url: '*://*/gamma.html' }); await chrome.tabs.remove(g.id); });
await wait(2000);
const closed = await panel.evaluate(() => ({ heads: [...document.querySelectorAll('.secbox > .whead')].map((h) => h.textContent.replace(/\s+/g, ' ').trim()),
  head: !!document.querySelector('.closedhead') }));
ok('  ...Recently closed lists windows, groups and tabs, without sessions', closed.head && closed.heads.some((h) => /^Tabs/.test(h)) &&
  !closed.heads.some((h) => /Sessions/.test(h)), JSON.stringify(closed));
await finish(run);
fs.rmSync(tmp, { recursive: true, force: true });
