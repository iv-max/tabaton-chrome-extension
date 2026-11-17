// Every word on the screen is a key in _locales/en/messages.json (see core/i18n.js). This check
// fails the build when the code and that file part ways:
//   - a tx('key') / txp('key', n) in the code, a data-i18n*="key" in a page or a __MSG_key__ in the
//     manifest that en/messages.json does not have (txp needs key_one and key_other);
//   - a tx( / txp( whose key is not written out (it could not be checked);
//   - a key in en/messages.json that nothing uses any more (an orphan);
//   - a message whose $NAME$ marks and placeholders do not match.
// Other languages may lack keys (English shows instead); they may not have keys English lacks.
//
//   node tools/check-i18n.mjs        → exits 1 and lists the problems, or prints what it checked

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['node_modules', 'tests', 'dist', 'tools', '.git', '.github', 'store', '_locales']);
const files = [];
(function walk(dir) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(e.name)) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p); else if (/\.(js|html)$/.test(e.name)) files.push(p);
  }
})(ROOT);

const en = JSON.parse(fs.readFileSync(path.join(ROOT, '_locales/en/messages.json'), 'utf8'));
const problems = [];
const used = new Set();
const need = (key, where) => {
  if (!en[key]) problems.push(`${where}: "${key}" is not in _locales/en/messages.json`);
  used.add(key);
};
const rel = (p) => path.relative(ROOT, p);

for (const f of files) {
  const text = fs.readFileSync(f, 'utf8');
  const line = (i) => text.slice(0, i).split('\n').length;
  if (f.endsWith('.js') && !f.endsWith(path.join('core', 'i18n.js'))) {
    for (const m of text.matchAll(/\b(txp?)\(\s*(['"])([^'"]*)\2/g)) {
      const where = `${rel(f)}:${line(m.index)}`;
      if (m[1] === 'txp') { need(m[3] + '_one', where); need(m[3] + '_other', where); }
      else need(m[3], where);
    }
    for (const m of text.matchAll(/\b(txp?)\(\s*(?!['"])/g)) {
      if (/function\s+$|const\s+$/.test(text.slice(Math.max(0, m.index - 10), m.index))) continue;
      problems.push(`${rel(f)}:${line(m.index)}: ${m[1]}( without a written-out key`);
    }
  }
  for (const m of text.matchAll(/data-i18n(?:-html|-title|-aria|-placeholder|-tip)?="([^"]+)"/g)) need(m[1], `${rel(f)}:${line(m.index)}`);
}
const manifest = fs.readFileSync(path.join(ROOT, 'manifest.json'), 'utf8');
for (const m of manifest.matchAll(/__MSG_(\w+)__/g)) need(m[1], 'manifest.json');

// a plural key's other forms (_few, _many in other languages) belong to the same use
for (const key of Object.keys(en)) {
  const base = key.replace(/_(zero|one|two|few|many|other)$/, '');
  if (base !== key && (used.has(base + '_one') || used.has(base + '_other'))) used.add(key);
}
for (const key of Object.keys(en)) if (!used.has(key)) problems.push(`_locales/en/messages.json: "${key}" is used nowhere (an orphan)`);
for (const [key, m] of Object.entries(en)) {
  const marks = new Set([...m.message.matchAll(/\$([A-Za-z0-9_@]+)\$/g)].map((x) => x[1].toLowerCase()));
  for (const name of marks) if (!(m.placeholders && m.placeholders[name])) problems.push(`"${key}": $${name.toUpperCase()}$ has no placeholder`);
}
// the other languages: only keys English has
const locales = path.join(ROOT, '_locales');
for (const lang of fs.readdirSync(locales)) {
  if (lang === 'en') continue;
  const file = path.join(locales, lang, 'messages.json');
  if (!fs.existsSync(file)) continue;
  for (const key of Object.keys(JSON.parse(fs.readFileSync(file, 'utf8')))) {
    if (!en[key] && !/_(zero|two|few|many)$/.test(key)) problems.push(`_locales/${lang}: "${key}" is not in English`);
  }
}

if (problems.length) {
  console.error(`i18n: ${problems.length} problem${problems.length > 1 ? 's' : ''}\n` + problems.map((p) => '  ' + p).join('\n'));
  process.exit(1);
}
console.log(`i18n: ${Object.keys(en).length} keys in English, all used, every use has its key (${files.length} files)`);
