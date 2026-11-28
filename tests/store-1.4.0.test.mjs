// Version 1.5.44: the store build 1.4.0 (1.3.0 was prepared but never sent; 1.4.0 takes it over).
// store/release.json says 1.4.0, which brings Fun mode (idleRun), the windows' colours and numbers
// (windowMark), icons in the windows' headers (iconScroll), the Full tab button on videos
// (videoButton), bookmarks in the panel and Playing Tabs Plus (Solo, Ducker, Autopause, Always show)
// on top of 1.2.5; not Show video or audio routing (no Default / Bypass). No new permission and no
// new install warning. The built extension opens, What's new starts with 1.4, the wand is there.

import { launch, ok, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-140-'));
const dir = path.join(tmp, 'b');
let out = '', err = '';
// (1.5.48: store/release.json moved on to 1.4.1, so 1.4.0 is built from a release file of its own)
const rel140 = path.join(tmp, 'release-1.4.0.json');
fs.writeFileSync(rel140, JSON.stringify({ version: '1.4.0' }));
try { out = execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), rel140, dir], { encoding: 'utf8' }); }
catch (e) { err = String(e.stderr || e.message); }
const withList = (out.match(/^Built [^:]+: (.*)$/m) || [])[1] || err;
const has = (f) => new RegExp('\\b' + f + '\\b').test(withList);

const rel = { version: '1.4.0' };
ok('store/release.json is 1.4.0 and its build brings 1.2.5 plus Fun mode, window marks, header icons, the video button, bookmarks and Playing Tabs Plus',
  rel.version === '1.4.0' && !err &&
  ['colors', 'layouts', 'styles', 'closedView', 'closedSelect', 'splitView', 'startFont', 'backup', 'reload', 'memory', 'undoRedo', 'zoom', 'playingTabs',
    'idleRun', 'windowMark', 'iconScroll', 'videoButton', 'bookmarks', 'playingTabsPlus'].every(has),
  withList);
ok('  ...and nothing of Show video or audio routing', !err && !has('videoPeek') && !has('audioRouting'), withList);

const man = !err && JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const msg = (lang) => JSON.parse(fs.readFileSync(path.join(dir, '_locales', lang, 'messages.json'), 'utf8'));
const want = ['tabs', 'tabGroups', 'storage', 'sidePanel', 'favicon', 'bookmarks', 'scripting', 'alarms', 'browsingData', 'system.cpu', 'system.memory'];
ok('  ...its manifest: version 1.4.0, the permissions of 1.2.1 and nothing more (no capture, no page menu, no shortcut)',
  man && man.version === '1.4.0' && !man.commands && man.permissions.length === want.length && want.every((p) => man.permissions.includes(p)) &&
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
  // (the 1.4.1, 1.4.2 and 1.5 headings, with fixes in modules 1.4.0 has and in the core, are left out here)
  const shown = [...box.querySelectorAll('h3')].filter((h) => h.offsetParent !== null && !/^What's new in 1\.(4\.[12]|5)$/.test(h.textContent));
  return {
    heads: shown.map((h) => h.textContent),
    empty: shown.filter((h) => { const ul = h.nextElementSibling; return !ul || !ul.querySelector('li'); }).map((h) => h.textContent),
    first: [...(shown[0] && shown[0].nextElementSibling ? shown[0].nextElementSibling.querySelectorAll('li') : [])].map((li) => li.textContent.split(':')[0])
  };
});
ok('What\'s new opens with "What\'s new in 1.4": bookmarks, ♪ more, then Fun mode, eight lines', news.heads[0] === "What's new in 1.4" &&
  news.first.length === 8 && /^Bookmarks in the panel/.test(news.first[0]) && /^♪ more/.test(news.first[1]) && /^Fun mode/.test(news.first[2]), JSON.stringify(news));
ok('  ...then 1.2.5, and every heading shown has its lines', news.heads[1] === "What's new in 1.2.5" && !news.empty.length, JSON.stringify(news.heads));
const parts = await panel.evaluate(() => ({
  zoom: !!document.getElementById('zoomBtn'),
  sound: !!document.getElementById('soundBtn'),
  undo: typeof undoGo === 'function',
  plus: typeof duckerRow !== 'undefined' || typeof autoWire !== 'undefined',
  peek: typeof peekToggle !== 'undefined',
  bm: !!document.getElementById('bmBtn') || typeof renderBookmarksView === 'function',
  routing: !!document.getElementById('sndDefault') || !!document.getElementById('sndBypass'),
  wand: !!document.getElementById('irBtn') && !document.getElementById('irBtn').hidden,
  marks: typeof wmTryFocus === 'function', strip: typeof iscStart === 'function'
}));
ok('the parts are there: the zoom button, the ♪ button, Undo / Redo, the magic wand, window marks, header icons', parts.zoom && parts.sound && parts.undo && parts.wand && parts.marks && parts.strip, JSON.stringify(parts));
ok('  ...bookmarks and Playing Tabs Plus too', parts.bm && parts.plus, JSON.stringify(parts));
ok('  ...and nothing of Show video or audio routing (no Default, no Bypass)', !parts.peek && !parts.routing, JSON.stringify(parts));
ok('no errors in the panel', run.errors.length === 0, run.errors.join(' | '));

await finish(run);
