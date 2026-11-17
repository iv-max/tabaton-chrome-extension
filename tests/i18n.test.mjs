// Translations' base (1.5.0): every word on the screen is a key in _locales/en/messages.json, and
// that file holds no key nothing uses (tools/check-i18n.mjs); the panel shows the English words.

import { execFileSync } from 'node:child_process';
import { launch, ok, finish } from './lib.mjs';

let out = '';
try { out = execFileSync(process.execPath, [new URL('../tools/check-i18n.mjs', import.meta.url).pathname], { encoding: 'utf8', stdio: 'pipe' }); ok('every key the code and the pages use is in English, and every English key is used', true); }
catch (e) { ok('every key the code and the pages use is in English, and every English key is used', false, String(e.stderr || e.message)); }

const run = await launch({ pages: ['alpha'] });
const { panel } = run;
await panel.waitForTimeout(1200);
const look = await panel.evaluate(() => ({
  ph: $('search').placeholder, content: $('contentLabel').textContent, expand: $('expandBtn').title,
  keys: [...document.querySelectorAll('[data-i18n]')].filter((n) => /^[a-z]+_[a-z0-9_]+$/.test(n.textContent)).length,
  name: chrome.runtime.getManifest().name, plural: [txp('panel_picked_tabs', 1), txp('panel_picked_tabs', 5)], missing: tx('panel_no_such_key')
}));
ok('the pages show words, not keys; the name comes from the messages', look.ph === 'Search' && look.content === 'Content' && look.expand === 'Expand all' &&
  look.keys === 0 && look.name === 'Tabaton — Tab Groups & Window Manager', JSON.stringify(look));
ok('a count picks its form (1 tab, 5 tabs); a key nobody wrote shows as itself', look.plural.join('|') === '1 tab|5 tabs' && look.missing === 'panel_no_such_key', JSON.stringify(look));
await finish(run);
console.log(out.trim());
