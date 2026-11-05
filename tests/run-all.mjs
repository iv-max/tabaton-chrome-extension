// Runs every *.test.mjs here, one after another, and adds up the results.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const files = fs.readdirSync(here).filter((f) => f.endsWith('.test.mjs')).sort();
let passed = 0, failed = 0;
for (const f of files) {
  console.log('\n== ' + f);
  const r = spawnSync(process.execPath, [path.join(here, f)], { encoding: 'utf8' });
  process.stdout.write(r.stdout);
  if (r.stderr) process.stderr.write(r.stderr);
  passed += (r.stdout.match(/^PASS /gm) || []).length;
  failed += (r.stdout.match(/^FAIL /gm) || []).length;
  if (r.status !== 0 && !/^FAIL /m.test(r.stdout)) { failed++; console.log('FAIL ' + f + ' stopped early'); }
}
console.log(`\nAll files: ${passed} passed, ${failed} failed`);
process.exitCode = failed ? 1 : 0;
