// Builds every store release of the roadmap in order, the way GitHub Actions will pick them: each
// release is the core plus every feature whose "store" version (features/<id>/feature.json) has
// come by then. With --each-off it also builds "everything but one feature" for every feature
// (a feature that requires the one left out goes with it: without Playing Tabs there is no
// Playing Tabs Plus). Stops at the first build that fails its checks.
//
//   node tools/build-roadmap.mjs [--each-off] [out folder]
//
// Prints one line per build: its name and its folder (the tests load each of them).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const eachOff = args.includes('--each-off');
const OUT = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'dist', 'roadmap'));

const features = Object.fromEntries(fs.readdirSync(path.join(ROOT, 'features'))
  .filter((d) => fs.existsSync(path.join(ROOT, 'features', d, 'feature.json')))
  .map((d) => [d, JSON.parse(fs.readFileSync(path.join(ROOT, 'features', d, 'feature.json'), 'utf8'))]));
const ver = (v) => v.split('.').map(Number);
const cmp = (a, b) => { const x = ver(a), y = ver(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
const versions = [...new Set(['1.0.0', ...Object.values(features).map((f) => f.store)])].sort(cmp);

const builds = [];
for (const v of versions) builds.push({ name: v, on: Object.keys(features).filter((id) => cmp(features[id].store, v) <= 0) });
// a feature left out takes along every feature that requires it, and those that require them
const without = (id) => {
  const out = new Set([id]);
  for (let grew = true; grew;) {
    grew = false;
    for (const [x, f] of Object.entries(features)) if (!out.has(x) && (f.requires || []).some((r) => out.has(r))) { out.add(x); grew = true; }
  }
  return out;
};
if (eachOff) for (const id of Object.keys(features)) { const gone = without(id); builds.push({ name: 'all-but-' + id, on: Object.keys(features).filter((x) => !gone.has(x)) }); }

fs.mkdirSync(OUT, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-roadmap-'));
for (const b of builds) {
  const rel = path.join(tmp, b.name + '.json');
  const version = /^\d+\.\d+\.\d+$/.test(b.name) ? b.name : '9.9.9';
  fs.writeFileSync(rel, JSON.stringify({ version, features: Object.fromEntries(Object.keys(features).map((id) => [id, b.on.includes(id)])) }));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), rel, path.join(OUT, b.name)], { stdio: 'pipe' });
  } catch (e) {
    console.error(`BUILD FAILED: ${b.name} (${b.on.join(', ') || 'core alone'})\n${String(e.stderr || e.message)}`);
    process.exit(1);
  }
  console.log(`${b.name}\t${path.join(OUT, b.name)}\t${b.on.join(',')}`);
}
fs.rmSync(tmp, { recursive: true, force: true });
