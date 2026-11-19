// Version 1.5.41: the store build 1.3.0. store/release.json says 1.3.0, which brings Fun mode
// (idleRun), the windows' colours and numbers (windowMark), icons in the windows' headers
// (iconScroll) and the Full tab button on videos (videoButton) on top of 1.2.5; not Playing Tabs
// Plus, Show video, bookmarks in the panel or audio routing. No new permission and no new install
// warning. The built extension opens, What's new starts with 1.3, and the magic wand is there.

import { launch, ok, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-130-'));
const dir = path.join(tmp, 'b');
let out = '', err = '';
try { out = execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), path.join(ROOT, 'store/release.json'), dir], { encoding: 'utf8' }); }
catch (e) { err = String(e.stderr || e.message); }
const withList = (out.match(/^Built [^:]+: (.*)$/m) || [])[1] || err;
const has = (f) => new RegExp('\\b' + f + '\\b').test(withList);

const rel = JSON.parse(fs.readFileSync(path.join(ROOT, 'store/release.json'), 'utf8'));
ok('store/release.json is 1.3.0 and its build brings 1.2.5 plus Fun mode, window marks, header icons and the video button',
  rel.version === '1.3.0' && !err &&
  ['colors', 'layouts', 'styles', 'closedView', 'closedSelect', 'splitView', 'startFont', 'backup', 'reload', 'memory', 'undoRedo', 'zoom', 'playingTabs',
    'idleRun', 'windowMark', 'iconScroll', 'videoButton'].every(has),
  withList);
ok('  ...and nothing of Playing Tabs Plus, Show video, bookmarks in the panel or audio routing',
  !err && !has('playingTabsPlus') && !has('videoPeek') && !has('bookmarks') && !has('audioRouting'), withList);

const man = !err && JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const msg = (lang) => JSON.parse(fs.readFileSync(path.join(dir, '_locales', lang, 'messages.json'), 'utf8'));
const want = ['tabs', 'tabGroups', 'storage', 'sidePanel', 'favicon', 'bookmarks', 'scripting', 'alarms', 'browsingData', 'system.cpu', 'system.memory'];
ok('  ...its manifest: version 1.3.0, the permissions of 1.2.1 and nothing more',
  man && man.version === '1.3.0' && man.permissions.length === want.length && want.every((p) => man.permissions.includes(p)) &&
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
  const shown = [...box.querySelectorAll('h3')].filter((h) => h.offsetParent !== null);
  return {
    heads: shown.map((h) => h.textContent),
    empty: shown.filter((h) => { const ul = h.nextElementSibling; return !ul || !ul.querySelector('li'); }).map((h) => h.textContent),
    first: [...(shown[0] && shown[0].nextElementSibling ? shown[0].nextElementSibling.querySelectorAll('li') : [])].map((li) => li.textContent.split(':')[0])
  };
});
ok('What\'s new opens with "What\'s new in 1.3": Fun mode first, six lines', news.heads[0] === "What's new in 1.3" && news.first.length === 6 && /^Fun mode/.test(news.first[0]), JSON.stringify(news));
ok('  ...then 1.2.5, and every heading shown has its lines', news.heads[1] === "What's new in 1.2.5" && !news.empty.length, JSON.stringify(news.heads));
const parts = await panel.evaluate(() => ({
  zoom: !!document.getElementById('zoomBtn'),
  sound: !!document.getElementById('soundBtn'),
  undo: typeof undoGo === 'function',
  plus: typeof duckerRow !== 'undefined' || typeof autoWire !== 'undefined',
  peek: typeof peekToggle !== 'undefined',
  wand: !!document.getElementById('irBtn') && !document.getElementById('irBtn').hidden,
  marks: typeof wmTryFocus === 'function', strip: typeof iscStart === 'function'
}));
ok('the parts are there: the zoom button, the ♪ button, Undo / Redo, the magic wand, window marks, header icons', parts.zoom && parts.sound && parts.undo && parts.wand && parts.marks && parts.strip, JSON.stringify(parts));
ok('  ...and nothing of Playing Tabs Plus or Show video', !parts.plus && !parts.peek, JSON.stringify(parts));
ok('no errors in the panel', run.errors.length === 0, run.errors.join(' | '));

await finish(run);
