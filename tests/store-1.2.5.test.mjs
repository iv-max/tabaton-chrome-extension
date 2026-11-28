// Version 1.5.3: the store build 1.2.5. store/release.json says 1.2.5, which brings zoom of each
// tab, Playing Tabs (the ♪ view) and Undo / Redo on top of 1.2.1, with the core of 1.5.3; not
// Playing Tabs Plus, Show video, bookmarks in the panel or audio routing. No new permission and no
// new install warning. The name says what Tabaton is (for the store search) in every language;
// the summary stays. The built extension opens and What's new starts with 1.2.5.

import { launch, ok, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-125-'));
const dir = path.join(tmp, 'b');
// (store/release.json has moved on: this build reads a release file of its own)
const relFile = path.join(tmp, 'release.json');
fs.writeFileSync(relFile, JSON.stringify({ version: '1.2.5' }));
let out = '', err = '';
try { out = execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), relFile, dir], { encoding: 'utf8' }); }
catch (e) { err = String(e.stderr || e.message); }
const withList = (out.match(/^Built [^:]+: (.*)$/m) || [])[1] || err;
const has = (f) => new RegExp('\\b' + f + '\\b').test(withList);

const rel = JSON.parse(fs.readFileSync(relFile, 'utf8'));
ok('the 1.2.5 build brings 1.2.1 plus zoom, Playing Tabs and Undo / Redo',
  rel.version === '1.2.5' && !err &&
  ['colors', 'layouts', 'styles', 'closedView', 'closedSelect', 'splitView', 'startFont', 'backup', 'reload', 'memory', 'undoRedo', 'zoom', 'playingTabs'].every(has),
  withList);
ok('  ...and nothing of Playing Tabs Plus, Show video, bookmarks in the panel or audio routing',
  !err && !has('playingTabsPlus') && !has('videoPeek') && !has('bookmarks') && !has('audioRouting'), withList);

const man = !err && JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const msg = (lang) => JSON.parse(fs.readFileSync(path.join(dir, '_locales', lang, 'messages.json'), 'utf8'));
const want = ['tabs', 'tabGroups', 'storage', 'sidePanel', 'favicon', 'bookmarks', 'scripting', 'alarms', 'browsingData', 'system.cpu', 'system.memory'];
ok('  ...its manifest: version 1.2.5, the permissions of 1.2.1 and nothing more',
  man && man.version === '1.2.5' && man.permissions.length === want.length && want.every((p) => man.permissions.includes(p)) &&
  JSON.stringify([...(man.optional_permissions || [])].sort()) === JSON.stringify(['downloads', 'downloads.ui']),
  JSON.stringify(man && [man.version, man.permissions, man.optional_permissions]));
ok('  ...Playing Tabs\' page hook comes with it', man && (man.content_scripts || []).some((c) => c.js.includes('features/playingTabs/media-hooks.js')),
  JSON.stringify(man && man.content_scripts));
const names = !err && Object.fromEntries(['en', 'ru', 'es', 'de'].map((l) => [l, msg(l).extName.message]));
ok('  ...the name says what Tabaton is, in every language, within 75 characters', names &&
  names.en === 'Tabaton — Tab Groups & Window Manager' && Object.values(names).every((n) => n.startsWith('Tabaton — ') && n.length <= 75) &&
  new Set(Object.values(names)).size === 4, JSON.stringify(names));
ok('  ...the summary stays', !err && /^Tabaton is built to conduct hundreds of tabs, dozens of groups and many windows/.test(msg('en').extDescription.message), '');
const warns = ((out.match(/^Install warnings: (.*)$/m) || [])[1] || '').split(' · ').filter(Boolean);
ok('  ...the same five install warnings as 1.0', warns.length === 5, warns.join(' | '));

// the built extension itself
const run = await launch({ pages: ['alpha', 'beta'], ext: dir });
const { panel } = run;
await panel.waitForTimeout(1200);
const news = await panel.evaluate(async () => {
  openSheet('news', 'newsClose');
  await new Promise((r) => setTimeout(r, 300));
  const box = document.querySelector('#news .sheetbox');
  // (what the core and 1.2.5's modules gained later heads the list as "What's new in 1.4" and
  // "What's new in 1.4.2" (backup, Shift range) and "What's new in 1.5" (the header's buttons): left out here)
  const shown = [...box.querySelectorAll('h3')].filter((h) => h.offsetParent !== null && !/^What's new in 1\.(4(\.2)?|5)$/.test(h.textContent));
  return {
    heads: shown.map((h) => h.textContent),
    empty: shown.filter((h) => { const ul = h.nextElementSibling; return !ul || !ul.querySelector('li'); }).map((h) => h.textContent),
    first: [...(shown[0] && shown[0].nextElementSibling ? shown[0].nextElementSibling.querySelectorAll('li') : [])].map((li) => li.textContent.split(':')[0])
  };
});
ok('What\'s new opens with "What\'s new in 1.2.5": Playing Tabs, zoom, Undo / Redo, then the core\'s four',
  news.heads[0] === "What's new in 1.2.5" && news.first.length === 7 &&
  news.first[0] === '♪ Playing Tabs' && news.first[1] === 'Zoom of each tab' && /^↶ ↷/.test(news.first[2]), JSON.stringify(news));
ok('  ...then 1.2.1, and every heading shown has its lines', news.heads[1] === "What's new in 1.2.1" && !news.empty.length, JSON.stringify(news.heads));
const parts = await panel.evaluate(() => ({
  zoom: !!document.getElementById('zoomBtn'),
  sound: !!document.getElementById('soundBtn'),
  undo: typeof undoGo === 'function',
  plus: typeof duckerRow !== 'undefined' || typeof autoWire !== 'undefined',
  peek: typeof peekToggle !== 'undefined'
}));
ok('the parts are there: the zoom button, the ♪ button, Undo / Redo', parts.zoom && parts.sound && parts.undo, JSON.stringify(parts));
ok('  ...and nothing of Playing Tabs Plus or Show video', !parts.plus && !parts.peek, JSON.stringify(parts));
ok('no errors in the panel', run.errors.length === 0, run.errors.join(' | '));

await finish(run);
