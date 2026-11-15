// Builds the Chrome Web Store version from the same code: only the core and the features of this
// release go in; everything else is left out, not hidden.
//
//   node tools/build-store.mjs [release.json] [out folder]
//
// Which features: store/release.json holds the release's number. Without a "features" list in it,
// every feature whose "store" version (features/<id>/feature.json) has come by that number is in,
// so the order of the releases is written once, in the features themselves. A "features" list
// ({ "id": true | false }) still picks them by hand (GitHub Actions builds such sets).
//
// What it does:
//   1. copies the core and the folders of the features that are in;
//   2. cuts the blocks marked for features left out (JS "// @feature id" … "// @end", HTML
//      "<!-- @feature id -->" … "<!-- @end -->", CSS "/* @feature id */" … "/* @end */") and the
//      lines that load their files;
//   3. writes manifest.json: the store's version number and only the permissions of what is in;
//   4. checks, and stops at the first problem:
//      - a feature that is in has the features it requires ("requires" in its feature.json);
//      - every permission is known: it is in the table of install warnings below, or in the list
//        of permissions Chrome shows no warning for (a new one has to be looked up and added);
//      - every permission is used by the code that is in (the store refuses "future" ones);
//      - no install warning is new against store/warnings.json (a new one would switch the
//        extension off for everyone until they accept it);
//      - nothing of a feature left out remains (its files, marks or names);
//      - every script still parses;
//   5. leaves out what only the build needs (feature.json files, the icons' SVG drawings);
//   6. zips it: dist/tabaton-store-<version>.zip.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const releasePath = path.resolve(process.argv[2] || path.join(ROOT, 'store/release.json'));
const release = JSON.parse(fs.readFileSync(releasePath, 'utf8'));
const OUT = path.resolve(process.argv[3] || path.join(ROOT, 'dist', 'store-' + release.version));

// the install warnings Chrome shows for each permission (developer.chrome.com, permissions list)
const WARNINGS = {
  tabs: 'Read your browsing history',
  favicon: 'Read the icons of the websites you visit',
  tabGroups: 'View and manage your tab groups',
  bookmarks: 'Read and change your bookmarks',
  downloads: 'Manage your downloads',
  history: 'Read and change your browsing history on all signed-in devices',
  topSites: 'Read a list of your most frequently visited websites',
  notifications: 'Display notifications',
  clipboardWrite: 'Modify data you copy and paste',
  clipboardRead: 'Read data you copy and paste',
  'identity.email': 'Know your email address',
  webNavigation: 'Read your browsing history',
  tabCapture: 'Read and change all your data on all websites',
  'downloads.ui': 'Manage your downloads',
  '<all_urls>': 'Read and change all your data on all websites'
};
// the permissions Chrome asks for without any install warning (same list); a permission in
// neither list stops the build, so a new one is never taken for safe without a look
const NO_WARNING = ['activeTab', 'alarms', 'browsingData', 'contextMenus', 'declarativeNetRequestWithHostAccess', 'offscreen',
  'scripting', 'sidePanel', 'storage', 'system.cpu', 'system.memory'];

const fail = (msg) => { console.error('BUILD FAILED: ' + msg); process.exit(1); };
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));

// ---- what goes in ----
const all = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'features'))
  .filter((d) => fs.existsSync(path.join(ROOT, 'features', d, 'feature.json')))
  .map((d) => [d, readJson(path.join(ROOT, 'features', d, 'feature.json'))]));
const ver = (v) => String(v).split('.').map(Number);
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0); return 0; };
if (!/^\d+\.\d+\.\d+$/.test(release.version || '')) fail(`release.json: "${release.version}" is no x.y.z version`);
for (const id of Object.keys(release.features || {})) if (!all[id]) fail(`release.json names "${id}", which is no feature`);
for (const [id, f] of Object.entries(all)) if (!/^\d+\.\d+\.\d+$/.test(f.store || '')) fail(`features/${id}/feature.json: "store" is no x.y.z version`);
const on = release.features
  ? Object.keys(all).filter((id) => release.features[id])
  : Object.keys(all).filter((id) => cmp(all[id].store, release.version) <= 0);
const off = Object.keys(all).filter((id) => !on.includes(id));
for (const id of on) for (const need of all[id].requires || []) {
  if (!all[need]) fail(`features/${id}/feature.json requires "${need}", which is no feature`);
  if (!on.includes(need)) fail(`"${id}" is in, but "${need}", which it requires, is not`);
}
const modules = [readJson(path.join(ROOT, 'core/feature.json')), ...on.map((id) => all[id])];

// ---- copy ----
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
const copy = (rel) => fs.cpSync(path.join(ROOT, rel), path.join(OUT, rel), { recursive: true });
for (const rel of ['background.js', 'panel.html', 'icons', 'core', '_locales']) copy(rel);
for (const id of on) copy('features/' + id);

// ---- cut what belongs to features left out ----
const offRe = off.join('|');
function cut(text) {
  if (!off.length) return text;
  const blocks = [
    new RegExp(`^[ \\t]*// @feature (?:${offRe})\\b[^\\n]*\\n[\\s\\S]*?^[ \\t]*// @end[^\\n]*\\n`, 'gm'),
    new RegExp(`^[ \\t]*<!-- @feature (?:${offRe}) -->[^\\n]*\\n[\\s\\S]*?^[ \\t]*<!-- @end -->[^\\n]*\\n`, 'gm'),
    new RegExp(`^[ \\t]*/\\* @feature (?:${offRe}) \\*/[^\\n]*\\n[\\s\\S]*?^[ \\t]*/\\* @end \\*/[^\\n]*\\n`, 'gm')
  ];
  for (const re of blocks) text = text.replace(re, '');
  // a heading whose whole list was cut goes too
  text = text.replace(/^[ \t]*<h3[^>]*>[^<]*<\/h3>\s*<ul>\s*<\/ul>[^\n]*\n/gm, '');
  // lines that load a left-out feature's files (script and link tags)
  text = text.replace(new RegExp(`^[^\\n]*["']features/(?:${offRe})/[^\\n]*\\n`, 'gm'), (line) =>
    (/importScripts/.test(line) ? line : ''));
  // and its entries in importScripts(…)
  text = text.replace(/importScripts\(([^)]*)\)/g, (m, args) => {
    const kept = args.split(',').map((a) => a.trim()).filter((a) => a && !new RegExp(`^['"]features/(?:${offRe})/`).test(a));
    return kept.length ? `importScripts(${kept.join(', ')})` : '// (no features in the background here)';
  });
  return text;
}
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else files.push(p);
  }
})(OUT);
for (const f of files) {
  if (!/\.(js|html|css)$/.test(f)) continue;
  fs.writeFileSync(f, cut(fs.readFileSync(f, 'utf8')));
}
// the marks of the features that stay in are left as they are: plain comments

// ---- manifest ----
const dev = readJson(path.join(ROOT, 'manifest.json'));
const union = (key) => [...new Set(modules.flatMap((m) => m[key] || []))];
const manifest = { ...dev, version: release.version };
delete manifest.content_scripts;
delete manifest.commands;
manifest.permissions = union('permissions');
manifest.optional_permissions = union('optional_permissions').filter((p) => !manifest.permissions.includes(p));
manifest.host_permissions = union('host_permissions');
for (const k of ['optional_permissions', 'host_permissions']) if (!manifest[k].length) delete manifest[k];
for (const m of modules) {
  const extra = m.manifest || {};
  if (extra.content_scripts) manifest.content_scripts = [...(manifest.content_scripts || []), ...extra.content_scripts];
  if (extra.commands) manifest.commands = { ...(manifest.commands || {}), ...extra.commands };
}
fs.writeFileSync(path.join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

// ---- checks ----
const code = files.filter((f) => /\.(js|html|css)$/.test(f) && fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n');
const uses = Object.assign({}, ...modules.map((m) => m.uses || {}));
for (const p of [...manifest.permissions, ...(manifest.optional_permissions || []), ...(manifest.host_permissions || [])]) {
  if (!(p in WARNINGS) && !NO_WARNING.includes(p)) {
    fail(`permission "${p}" is unknown to the build: look up its install warning (developer.chrome.com, permissions list) ` +
      'and add it to WARNINGS, or to NO_WARNING if Chrome shows none, in tools/build-store.mjs');
  }
  const needle = uses[p];
  if (needle === undefined && p !== 'activeTab') fail(`permission "${p}" has no "uses" entry in any module`);
  if (p === 'sidePanel') { if (!manifest.side_panel) fail('sidePanel without a side_panel'); continue; }
  if (needle && !code.includes(needle)) fail(`permission "${p}" is asked for, but nothing in this build uses ${needle}`);
}

const warnings = [...new Set([...manifest.permissions, ...(manifest.host_permissions || [])].map((p) => WARNINGS[p]).filter(Boolean))].sort();
for (const id of off) {
  if (fs.existsSync(path.join(OUT, 'features', id))) fail(`the folder of "${id}" is in the build`);
  if (new RegExp(`features/${id}/`).test(code)) fail(`something still loads features/${id}/`);
  if (new RegExp(`@feature ${id}\\b`).test(code)) fail(`a mark of "${id}" is left in the build`);
  for (const s of all[id].symbols || []) {
    const re = new RegExp(`\\b${s}\\b`);
    const where = files.filter((f) => /\.(js|html|css)$/.test(f) && re.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(OUT, f));
    if (where.length) fail(`"${s}" of "${id}" is still in the build: ${where.join(', ')}`);
  }
}
for (const f of files) {
  if (f.endsWith('.js')) {
    try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
    catch (e) { fail(`${path.relative(OUT, f)} does not parse: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
  }
}

const baselinePath = process.env.TABATON_WARNINGS || path.join(ROOT, 'store/warnings.json');
if (fs.existsSync(baselinePath)) {
  const known = readJson(baselinePath).warnings || [];
  const fresh = warnings.filter((w) => !known.includes(w));
  if (fresh.length && !release.allowNewWarnings) {
    fail('new install warnings would switch the extension off for everyone until they accept them:\n  ' + fresh.join('\n  ') +
      '\n(if that is really wanted, set "allowNewWarnings": true in release.json and update store/warnings.json)');
  }
} else {
  fs.writeFileSync(baselinePath, JSON.stringify({ since: release.version, warnings }, null, 2) + '\n');
  console.log('store/warnings.json written: the install warnings of ' + release.version);
}

// ---- what only the build needs stays out of the package: the features' build notes
// (feature.json) and the drawings the PNG icons were made from ----
const strip = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (e.name === 'feature.json' || (path.basename(dir) === 'icons' && e.name.endsWith('.svg'))) strip.push(p);
  }
})(OUT);
for (const p of strip) {
  if (code.includes(path.relative(OUT, p).split(path.sep).join('/'))) fail(`${path.relative(OUT, p)} is used by the build and cannot be left out`);
  fs.rmSync(p);
}

// ---- zip ----
const zip = path.join(path.dirname(OUT), `tabaton-store-${release.version}.zip`);
fs.rmSync(zip, { force: true });
execFileSync('zip', ['-rq', zip, '.'], { cwd: OUT });
console.log(`Built ${release.version}: core${on.length ? ' + ' + on.join(', ') : ''}`);
console.log('Permissions: ' + manifest.permissions.join(', ') + (manifest.optional_permissions ? ' · optional: ' + manifest.optional_permissions.join(', ') : '') +
  (manifest.host_permissions ? ' · sites: ' + manifest.host_permissions.join(', ') : ''));
console.log('Install warnings: ' + warnings.join(' · '));
console.log(path.relative(ROOT, zip));
