// Version 1.46: the store build 1.2.1. store/release.json says 1.2.1, which brings automatic
// backup with sessions, the reload kinds and memory on top of 1.2.0, and nothing of zoom,
// bookmarks or sound. The new permissions give no new install warning; the downloads
// permission is asked for only when the backup is switched on. The built extension opens,
// What's new starts with 1.2.1 and every heading it shows has its lines.
// (1.5.3: store/release.json moved on to 1.2.5, so 1.2.1 is built from a release file of its own;
// the core's own lines of 1.2.5 come along, so its section may stand above 1.2.1)

import { launch, ok, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-121-'));
const dir = path.join(tmp, 'b');
let out = '', err = '';
const rel121 = path.join(tmp, 'release-1.2.1.json');
fs.writeFileSync(rel121, JSON.stringify({ version: '1.2.1' }));
try { out = execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), rel121, dir], { encoding: 'utf8' }); }
catch (e) { err = String(e.stderr || e.message); }
const withList = (out.match(/^Built [^:]+: (.*)$/m) || [])[1] || err;

ok('the store build 1.2.1 brings 1.2.0 plus backup, reload and memory',
  !err &&
  ['colors', 'layouts', 'styles', 'closedView', 'closedSelect', 'splitView', 'backup', 'reload', 'memory'].every((f) => new RegExp('\\b' + f + '\\b').test(withList)),
  withList);
ok('  ...and nothing of zoom, bookmarks, Playing Tabs or audio routing', !err && !/zoom|bookmarks|playingTabs|audioRouting/.test(withList), withList);

const man = !err && JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
// (1.5.0: the name and the summary come from _locales/en/messages.json)
if (man) {
  const words = JSON.parse(fs.readFileSync(path.join(dir, '_locales/en/messages.json'), 'utf8'));
  for (const k of ['name', 'description']) man[k] = String(man[k]).replace(/^__MSG_(\w+)__$/, (x, key) => words[key].message);
}
const want = ['tabs', 'tabGroups', 'storage', 'sidePanel', 'favicon', 'bookmarks', 'scripting', 'alarms', 'browsingData', 'system.cpu', 'system.memory'];
ok('  ...its manifest: version 1.2.1, the permissions of 1.0 plus alarms, browsingData, system.cpu and system.memory',
  man && man.version === '1.2.1' && man.permissions.length === want.length && want.every((p) => man.permissions.includes(p)),
  JSON.stringify(man && [man.version, man.permissions]));
ok('  ...downloads only as an optional permission, for the backup', man &&
  JSON.stringify([...(man.optional_permissions || [])].sort()) === JSON.stringify(['downloads', 'downloads.ui']), JSON.stringify(man && man.optional_permissions));
ok('  ...the summary starts with what Tabaton is built for, within 132 characters', man &&
  /^Tabaton is built to conduct hundreds of tabs, dozens of groups and many windows/.test(man.description) && man.description.length <= 132, man && man.description);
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
    // the section of 1.2.1 (the core's lines of 1.2.5 may stand above it)
    first: (() => { const h = shown.find((x) => x.textContent === "What's new in 1.2.1"); return h ? [...h.nextElementSibling.querySelectorAll('li')].map((li) => li.textContent.split(':')[0]) : []; })()
  };
});
const at121 = news.heads.indexOf("What's new in 1.2.1");
ok('What\'s new has "What\'s new in 1.2.1": backup, sessions, reloads, memory', at121 >= 0 &&
  JSON.stringify(news.first) === JSON.stringify(['Automatic backup', 'Sessions', "More reloads in a tab's menu", 'Memory']), JSON.stringify(news));
ok('  ...then 1.2, and every heading shown has its lines (no Full tab)', news.heads[at121 + 1] === "What's new in 1.2" &&
  !news.empty.length && !news.heads.includes('Full tab'), JSON.stringify(news.heads));
const parts = await panel.evaluate(() => ({
  speedometer: !!document.getElementById('perfBtn'),
  autoReload: typeof openAutoReload === 'function',
  sessions: typeof renderSession === 'function',
  tips: [...document.querySelectorAll('#tips h3')].map((h) => h.textContent),
  zoom: !!document.getElementById('zoomBtn'),
  sound: !!document.getElementById('soundBar')
}));
// (since 1.5.47 the tips keep only what the buttons do not tell: backup has none)
ok('the parts of the three modules are there: speedometer, auto-reload, sessions; tips for memory',
  parts.speedometer && parts.autoReload && parts.sessions && parts.tips.includes('Memory and CPU'), JSON.stringify(parts));
ok('  ...and no zoom or sound bar', !parts.zoom && !parts.sound, JSON.stringify(parts));

await finish(run);
