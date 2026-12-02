// Sessions and matching restored windows.
//
// Every snapshot notes which windows are open. The first snapshot after Chrome (or the
// extension) starts compares that note with the windows it finds: windows from the last run
// that are not open again become one "session" that can be brought back in one go.
// A window Chrome reopens by itself (on start, with Cmd/Ctrl+Shift+T, or simply still open
// after the extension was updated) is matched to its old record by its tabs, so it counts as
// open again instead of turning up a second time under Closed windows.

const MAX_SESSIONS = 10;
const MATCH_SHARE = 0.6;          // share of addresses two windows must have in common
const FRESH_START_MS = 3 * 60000; // right after Chrome starts, one-tab windows may match too

// how much two lists of addresses overlap, counting repeats: 1 is the same set of tabs
function tabsOverlap(a, b) {
  if (!a.length || !b.length) return 0;
  const left = new Map();
  for (const u of a) left.set(u, (left.get(u) || 0) + 1);
  let hit = 0;
  for (const u of b) {
    const n = left.get(u);
    if (n) { hit++; left.set(u, n - 1); }
  }
  return hit / Math.max(a.length, b.length);
}

// the closed record this freshly seen window most likely is, if any
function matchRecord(store, taken, urls, fresh) {
  if (urls.length < 2 && !fresh) return null;
  let best = null, score = 0;
  for (const rec of Object.values(store)) {
    if (taken.has(rec.wuid) || !rec.tabs || !rec.tabs.length) continue;
    const s = tabsOverlap(rec.tabs.map((t) => t.url), urls);
    if (s > score) { best = rec; score = s; }
  }
  return score >= MATCH_SHARE ? best.wuid : null;
}

async function freshStart() {
  const { startedAt } = await chrome.storage.session.get('startedAt');
  return !!startedAt && Date.now() - startedAt < FRESH_START_MS;
}

// the first look of this run: is this a new start? (session storage is empty after a restart)
async function firstLook() {
  const { startedAt } = await chrome.storage.session.get('startedAt');
  if (startedAt) return null;
  await chrome.storage.session.set({ startedAt: Date.now() });
  const { lastOpen } = await chrome.storage.local.get('lastOpen');
  return lastOpen && Array.isArray(lastOpen.wuids) && lastOpen.wuids.length ? lastOpen : { wuids: [] };
}

// the windows open at the end of the last run, when some of them are not open again, become
// a session; the ones open again stay in it, marked as open
async function endSession(lastOpen, store, taken) {
  const wins = lastOpen.wuids.map((u) => store[u]).filter((r) => r && r.tabs && r.tabs.length);
  if (!wins.length || wins.every((r) => taken.has(r.wuid))) return;
  const { sessions = [] } = await chrome.storage.local.get('sessions');
  sessions.unshift({ sid: crypto.randomUUID(), endedAt: lastOpen.at || Date.now(),
    windows: wins.map((r) => ({ wuid: r.wuid, tabs: r.tabs, ...(r.name ? { name: r.name } : {}) })) });
  await chrome.storage.local.set({ sessions: sessions.slice(0, MAX_SESSIONS) });
}

// opens the windows of a session that are not open already, or just the one asked for;
// a window brought back leaves the session and the Closed windows list
async function restoreSession(msg) {
  const { sid, wuid } = msg;
  const { sessions = [], windows = {} } = await chrome.storage.local.get(['sessions', 'windows']);
  const s = sessions.find((x) => x.sid === sid);
  if (!s) throw new Error(tx('panel_that_session_is_no_longer_in'));
  await restoring('s', sid, s, msg);
  const { idToWuid = {} } = await chrome.storage.session.get('idToWuid');
  const open = new Set(Object.values(idToWuid));
  const todo = s.windows.filter((w) => (wuid ? w.wuid === wuid : !open.has(w.wuid)));
  let opened = 0;
  for (const w of todo) {
    await tieWindow(await openWindowFromTabs(w.tabs), w.wuid, w.name);
    opened++;
    if (w.wuid) delete windows[w.wuid];
  }
  s.windows = s.windows.filter((w) => !todo.includes(w));
  const left = sessions.filter((x) => x.sid !== sid || x.windows.length);
  await chrome.storage.local.set({ sessions: left, windows });
  return opened;
}

async function deleteSessions({ sids, all }) {
  const { sessions = [] } = await chrome.storage.local.get('sessions');
  const drop = new Set(sids || []);
  await chrome.storage.local.set({ sessions: all ? [] : sessions.filter((s) => !drop.has(s.sid)) });
}

async function importSessions({ sessions: incoming }) {
  const { sessions = [] } = await chrome.storage.local.get('sessions');
  const known = new Set(sessions.map((s) => s.sid));
  let added = 0;
  for (const s of incoming || []) {
    if (!s || !s.sid || known.has(s.sid) || !Array.isArray(s.windows)) continue;
    const wins = s.windows.filter((w) => w && Array.isArray(w.tabs) && w.tabs.length).map((w) => ({
      wuid: w.wuid ? String(w.wuid) : null,
      tabs: w.tabs.filter((t) => t && t.url).map((t) => ({ title: String(t.title || t.url), url: String(t.url), pinned: !!t.pinned,
        group: t.group && t.group.color ? { title: String(t.group.title || ''), color: String(t.group.color) } : null }))
    })).filter((w) => w.tabs.length);
    if (!wins.length) continue;
    sessions.push({ sid: String(s.sid), endedAt: Number(s.endedAt) || Date.now(), windows: wins });
    known.add(s.sid);
    added++;
  }
  sessions.sort((a, b) => b.endedAt - a.endedAt);
  await chrome.storage.local.set({ sessions: sessions.slice(0, MAX_SESSIONS) });
  return added;
}

// one window taken out of a session (the rest of the session stays)
async function deleteSessionWindow({ sid, index }) {
  const { sessions = [] } = await chrome.storage.local.get('sessions');
  const s = sessions.find((x) => x.sid === sid);
  if (!s || !s.windows[index]) return;
  s.windows.splice(index, 1);
  await chrome.storage.local.set({ sessions: sessions.filter((x) => x.windows.length) });
}

// Windows of a record (a session, a closed window) opened as groups: each window's loose tabs
// become one group named after the window, and the window's own groups are nested inside it
// (Chrome cannot nest groups, the panel draws them so). In the given window, or in a new one.
// parts: [{ title, tabs: [{ url, pinned, group: { title, color } | null }] }]
const PART_COLORS = ['blue', 'green', 'purple', 'cyan', 'orange', 'pink', 'yellow', 'red', 'grey'];
async function openAsGroups({ windowId, parts, snap }) {
  // from a closed window or a session record (snap: { kind, key }): its snapshot first
  if (snap && snap.kind === 'w') {
    const { windows = {} } = await chrome.storage.local.get('windows');
    await restoring('w', snap.key, windows[snap.key]);
  } else if (snap && snap.kind === 's') {
    const { sessions = [] } = await chrome.storage.local.get('sessions');
    await restoring('s', snap.key, sessions.find((x) => x.sid === snap.key));
  }
  const made = [];
  let winId = windowId || null;
  for (const [pi, part] of (parts || []).entries()) {
    for (const t of (part.tabs || []).filter((x) => x && x.url)) {
      try {
        let id;
        if (!winId) {
          const win = await chrome.windows.create({ url: String(t.url) });
          winId = win.id;
          id = win.tabs[0].id;
        } else {
          id = (await chrome.tabs.create({ windowId: winId, url: String(t.url), active: false })).id;
        }
        made.push({ pi, id, group: t.group && t.group.color ? t.group : null });
      } catch (e) { /* some addresses cannot be opened */ }
    }
  }
  const nest = [];
  for (const [pi, part] of (parts || []).entries()) {
    const own = made.filter((m) => m.pi === pi);
    const loose = own.filter((m) => !m.group).map((m) => m.id);
    let outer = null;
    if (loose.length) {
      outer = await chrome.tabs.group({ tabIds: loose, createProperties: { windowId: winId } });
      await chrome.tabGroups.update(outer, { title: String(part.title || ''), color: PART_COLORS[pi % PART_COLORS.length] });
    }
    // the window's own groups, from neighbouring tabs that shared one, right after it
    const runs = [];
    let run = null;
    for (const m of own) {
      const key = m.group ? m.group.title + '|' + m.group.color : null;
      if (key && run && run.key === key) run.ids.push(m.id);
      else if (key) { run = { key, title: m.group.title, color: m.group.color, ids: [m.id] }; runs.push(run); }
      else run = null;
    }
    for (const r of runs) {
      const gid = await chrome.tabs.group({ tabIds: r.ids, createProperties: { windowId: winId } });
      await chrome.tabGroups.update(gid, { title: String(r.title || ''), color: r.color });
      if (outer != null) nest.push([gid, outer]);
    }
  }
  // the nesting needs the groups' records: store them, then write who sits inside whom
  if (nest.length) {
    await snapshot();
    const { idToUid = {} } = await chrome.storage.session.get('idToUid');
    const { parents = {} } = await chrome.storage.local.get('parents');
    for (const [child, parent] of nest) {
      if (idToUid[child] && idToUid[parent]) parents[idToUid[child]] = idToUid[parent];
    }
    await chrome.storage.local.set({ parents });
  }
  return winId;
}
