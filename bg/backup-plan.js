// Which backup files to keep: plain functions, no Chrome calls, so they can be tested alone.
//
// Today keeps up to `today` files, earlier days `perDay` files each, for `days` days (today
// counts as the first). When a day has more files than it may keep, the kept ones are spread
// evenly over the day, the day's last file always among them.

function localDay(ms) {
  const d = new Date(ms);
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}

function daysBetween(a, b) {
  const [ya, ma, da] = a.split('-').map(Number), [yb, mb, db] = b.split('-').map(Number);
  return Math.round((Date.UTC(yb, mb - 1, db) - Date.UTC(ya, ma - 1, da)) / 86400000);
}

// k items out of a sorted list, evenly spaced, always ending with the last one
function pickEven(items, k) {
  const n = items.length;
  if (k >= n) return items.slice();
  if (k <= 0) return [];
  if (k === 1) return [items[n - 1]];
  const keep = new Set();
  for (let i = 0; i < k; i++) keep.add(Math.round((i * (n - 1)) / (k - 1)));
  return items.filter((_, i) => keep.has(i));
}

// files: [{ id, at }]; returns the ids to delete
function backupsToDrop(files, rules, now) {
  const today = localDay(now);
  const byDay = new Map();
  for (const f of [...files].sort((a, b) => a.at - b.at)) {
    const d = localDay(f.at);
    if (!byDay.has(d)) byDay.set(d, []);
    byDay.get(d).push(f);
  }
  const drop = [];
  for (const [day, list] of byDay) {
    const age = daysBetween(day, today);
    let keep;
    if (age >= rules.days) keep = [];
    else keep = pickEven(list, age <= 0 ? rules.today : rules.perDay);
    const kept = new Set(keep.map((f) => f.id));
    for (const f of list) if (!kept.has(f.id)) drop.push(f.id);
  }
  return drop;
}

// a short fingerprint of the backup content, to skip writing a file when nothing changed
function fingerprint(text) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (h2 >>> 0).toString(16) + (h1 >>> 0).toString(16);
}
