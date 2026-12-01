// Snapshots (Recently restored), the background's part. Just before a closed window, group or
// session is opened again from its record (BG.restoring), a copy of the record as it was is kept:
//   snapshots: [{ id, kind: 'w' | 'g' | 's', key (wuid / uid / sid), at, rec }], newest first
// up to Settings › snapWin / snapGroup / snapSess (1–5) for each window, group or session, the
// newest kept; nothing at all with Settings › Enable snapshots off. A snapshot opens as a copy: a
// new window opens in the middle of the screen, not full size, so it is clear what happened.
// Light: read and written only when something is restored, opened or cleared.

const SNP_DEFAULTS = { snapOn: true, snapWin: 1, snapGroup: 1, snapSess: 1 };
const SNP_ALL = 300;

async function snpRules() {
  const { settings = {} } = await chrome.storage.local.get('settings');
  const s = { ...SNP_DEFAULTS, ...settings };
  const n = (v) => Math.min(5, Math.max(1, Math.round(Number(v)) || 1));
  return { on: s.snapOn !== false, w: n(s.snapWin), g: n(s.snapGroup), s: n(s.snapSess) };
}

BG.restoring.push(async (kind, key, rec) => {
  if (!key || !rec) return;
  const rules = await snpRules();
  if (!rules.on) return;
  const { snapshots = [] } = await chrome.storage.local.get('snapshots');
  snapshots.unshift({ id: crypto.randomUUID(), kind, key: String(key), at: Date.now(), rec });
  const seen = new Map();
  const keep = snapshots.filter((x) => {
    const k = x.kind + ':' + x.key;
    const n = (seen.get(k) || 0) + 1;
    seen.set(k, n);
    return n <= (rules[x.kind] || 1);
  }).slice(0, SNP_ALL);
  await chrome.storage.local.set({ snapshots: keep });
});

async function snapDelete({ ids, all }) {
  if (all) { await chrome.storage.local.set({ snapshots: [] }); return; }
  const drop = new Set(ids || []);
  const { snapshots = [] } = await chrome.storage.local.get('snapshots');
  await chrome.storage.local.set({ snapshots: snapshots.filter((x) => !drop.has(x.id)) });
}

// the size and place for a new window: in the middle of the window that was in front, about
// two thirds of it (each further one a little lower and to the right)
async function snpBounds() {
  try {
    const ref = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
    const width = Math.max(640, Math.round(ref.width * 0.68));
    const height = Math.max(480, Math.round(ref.height * 0.74));
    return { left: Math.round(ref.left + (ref.width - width) / 2), top: Math.round(ref.top + (ref.height - height) / 2), width, height };
  } catch (e) { return null; }
}
async function snpPlace(winId, b, i) {
  if (!b || winId == null) return;
  const step = 28 * i;
  await chrome.windows.update(winId, { state: 'normal' }).catch(() => {});
  await chrome.windows.update(winId, { left: b.left + step, top: b.top + step, width: b.width, height: b.height }).catch(() => {});
}

// a copy is not the window itself: its tabs keep no own ids (the open window may still hold those
// groups and starred tabs)
const snpClean = (tabs) => (tabs || []).filter((t) => t && t.url).map((t) => ({ title: t.title, url: t.url, pinned: !!t.pinned,
  group: t.group && t.group.color ? { title: t.group.title || '', color: t.group.color } : null }));
// a group record's tabs, each marked with the group, as a window record has them
const snpGroupTabs = (r) => (r.tabs || []).filter((t) => t && t.url)
  .map((t) => ({ title: t.title, url: t.url, group: { title: r.title || '', color: r.color || 'grey' } }));

// how: 'window' (as a window, or a group in a new window) · 'group' (a window as a group in
// windowId) · 'here' (a group in windowId) · 'all' (a session: every window) · 'one' (a session in
// one new window, each window a group)
async function snapOpen({ id, how, windowId }) {
  const { snapshots = [] } = await chrome.storage.local.get('snapshots');
  const x = snapshots.find((s) => s.id === id);
  if (!x || !x.rec) throw new Error(tx('snap_none'));
  const r = x.rec;
  const b = await snpBounds();
  if (x.kind === 'w') {
    const tabs = snpClean(r.tabs);
    if (!tabs.length) return;
    if (how === 'group') { await openAsGroups({ windowId, parts: [{ title: r.name || '', tabs }] }); return; }
    await snpPlace(await openWindowFromTabs(tabs), b, 0);
  } else if (x.kind === 'g') {
    const tabs = snpGroupTabs(r);
    if (!tabs.length) return;
    if (how === 'here') { await openAsGroups({ windowId, parts: [{ title: '', tabs }] }); return; }
    await snpPlace(await openAsGroups({ windowId: null, parts: [{ title: '', tabs }] }), b, 0);
  } else if (x.kind === 's') {
    const wins = (r.windows || []).map((w) => ({ name: w && w.name, tabs: snpClean(w && w.tabs) })).filter((w) => w.tabs.length);
    if (how === 'one') {
      const parts = wins.map((w, i) => ({ title: w.name || tx('snap_window_n', i + 1), tabs: w.tabs }));
      await snpPlace(await openAsGroups({ windowId: null, parts }), b, 0);
      return;
    }
    for (const [i, w] of wins.entries()) await snpPlace(await openWindowFromTabs(w.tabs), b, i);
  }
}

Object.assign(HANDLERS, { snapDelete, snapOpen });

// 1.5.62: a window with a snapshot keeps its number ("Win 4") while it is neither open nor in
// Recently closed (the windows the snapshots are of, kept here, read again only when they change)
let snpWuids = [];
const snpWuidsOf = (list) => (list || []).filter((x) => x && x.kind === 'w' && x.key).map((x) => x.key);
chrome.storage.local.get('snapshots').then((r) => { snpWuids = snpWuidsOf(r.snapshots); }).catch(() => {});
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.snapshots) snpWuids = snpWuidsOf(c.snapshots.newValue); });
BG.winRefs.push(() => snpWuids);
