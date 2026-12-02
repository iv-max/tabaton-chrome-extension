// Automatic backup to files.
//
// Every few minutes (Settings), if anything changed since the last file, the same content as
// "Export everything" is saved in the background, never with a question:
// - into a folder the person chose (Settings › Choose folder; File System Access, the folder's
//   handle kept in IndexedDB). Chrome may want access allowed again after it starts again: then
//   nothing is saved and Settings shows "Allow access" on the button;
// - else into Downloads/Tabaton (chrome.downloads, needs the "downloads" permission, asked for
//   when the backup is switched on). With Chrome's own "Ask where to save each file" on, Chrome
//   would ask every time: a file that is not saved within a few seconds is called off, nothing is
//   counted, and automatic saving there stops until a folder is chosen or "Back up now" works.
// Only a file that really got saved counts, and "kept" is checked against what is still there.
// Old files are thinned out by the rules in plan.js. Chrome only lets an extension delete
// downloads it saved itself and that are still in its download list.

const BACKUP_ALARM = 'backup';
const BACKUP_DEFAULTS = { backupOn: false, backupFolder: 'Tabaton', backupEvery: 10,
  backupToday: 15, backupDays: 14, backupPerDay: 3 };
const clampInt = (v, lo, hi, dflt) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};

async function backupRules() {
  const { settings = {} } = await chrome.storage.local.get('settings');
  const s = { ...BACKUP_DEFAULTS, ...settings };
  return {
    on: !!s.backupOn,
    folder: safeFolder(s.backupFolder),
    every: clampInt(s.backupEvery, 1, 3000, 10),
    today: clampInt(s.backupToday, 1, 300, 15),
    days: clampInt(s.backupDays, 1, 999, 14),
    perDay: clampInt(s.backupPerDay, 1, 300, 3)
  };
}

// a folder name inside Downloads: no way up and out of it, no odd characters
function safeFolder(name) {
  const parts = String(name || '').split(/[\\/]+/).map((p) => p.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim())
    .filter((p) => p && p !== '.' && p !== '..');
  return parts.join('/') || BACKUP_DEFAULTS.backupFolder;
}

const canDownload = () => chrome.permissions.contains({ permissions: ['downloads'] });
const canSave = async () => !!(await backupDir()) || canDownload();

// ---- the chosen folder (the Settings window keeps its handle in IndexedDB, 'tabaton' › 'kv') ----
function backupDb() {
  return new Promise((done, fail) => {
    const req = indexedDB.open('tabaton', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
}
async function backupDir() {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await backupDb();
    try {
      return await new Promise((done) => {
        const r = db.transaction('kv').objectStore('kv').get('backupDir');
        r.onsuccess = () => done(r.result || null);
        r.onerror = () => done(null);
      });
    } finally { db.close(); }
  } catch (e) { return null; }
}
const dirAllowed = async (dir) => (await dir.queryPermission({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted';
async function writeInDir(dir, name, text) {
  const fh = await dir.getFileHandle(name, { create: true });
  const w = await fh.createWritable();
  try { await w.write(text); } catch (e) { await w.abort().catch(() => {}); throw e; }
  await w.close();
}

async function scheduleBackup() {
  const r = await backupRules();
  if (!r.on || !(await canSave())) { await chrome.alarms.clear(BACKUP_ALARM); return; }
  const a = await chrome.alarms.get(BACKUP_ALARM);
  if (!a || a.periodInMinutes !== r.every) {
    await chrome.alarms.create(BACKUP_ALARM, { periodInMinutes: r.every, delayInMinutes: Math.min(r.every, 1) });
  }
}

// everything the panel knows, in the export format; lastSeen times change all the time,
// so they are left out of the fingerprint
async function buildBackup() {
  const [wins, tabs, live] = await Promise.all([
    chrome.windows.getAll({ windowTypes: ['normal'] }), chrome.tabs.query({}), chrome.tabGroups.query({})
  ]);
  const local = await chrome.storage.local.get(['groups', 'parents', 'nestAt', 'windows', 'closedTabs', 'sessions']);
  const sess = await chrome.storage.session.get(['idToWuid', 'winNames', 'renames']);
  const idToWuid = sess.idToWuid || {}, names = sess.winNames || {}, renames = sess.renames || {};
  const byId = {};
  for (const g of live) byId[g.id] = g;
  const now = Date.now();
  const open = wins.sort((a, b) => a.id - b.id).map((w, i) => ({
    wuid: idToWuid[w.id] || null, name: names[w.id] || tx('panel_win_n', i + 1), open: true, lastSeen: now,
    tabs: tabs.filter((t) => t.windowId === w.id).sort((a, b) => a.index - b.index).map((t) => {
      const g = t.groupId !== -1 ? byId[t.groupId] : null;
      const url = t.url || t.pendingUrl || '';
      return { title: renames[t.id] || t.title || url, url, pinned: !!t.pinned, group: g ? { title: g.title || '', color: g.color } : null };
    }).filter((t) => t.url)
  }));
  const openWuids = new Set(Object.values(idToWuid));
  const closed = Object.values(local.windows || {}).filter((r) => r && !openWuids.has(r.wuid)).map((r) => ({ ...r, open: false }));
  return { kind: 'everything', windows: [...open, ...closed], groups: local.groups || {}, parents: local.parents || {}, nestAt: local.nestAt || {},
    closedTabs: local.closedTabs || [], sessions: local.sessions || [] };
}

function toBase64(text) {
  const bytes = new TextEncoder().encode(text);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

// 'ok', 'asked' (Chrome asked where to save and nobody answered, or it was cancelled) or 'failed'
function waitForDownload(id, ms = 8000) {
  return new Promise((done) => {
    const stop = (how) => { chrome.downloads.onChanged.removeListener(seen); clearTimeout(timer); done(how); };
    const seen = (d) => {
      if (d.id !== id) return;
      if (d.state && d.state.current === 'complete') stop('ok');
      if (d.state && d.state.current === 'interrupted') stop(d.error && d.error.current === 'USER_CANCELED' ? 'asked' : 'failed');
    };
    const timer = setTimeout(() => stop('asked'), ms);
    chrome.downloads.onChanged.addListener(seen);
    // (it may have finished before the listener was there)
    chrome.downloads.search({ id }).then(([d]) => {
      if (d && d.state === 'complete') stop('ok');
      else if (d && d.state === 'interrupted') stop(d.error === 'USER_CANCELED' ? 'asked' : 'failed');
    }).catch(() => {});
  });
}

const stamp = (ms) => {
  const d = new Date(ms);
  return localDay(ms) + '_' + String(d.getHours()).padStart(2, '0') + '-' + String(d.getMinutes()).padStart(2, '0');
};

// what the state says went wrong last time (shown in Settings): 'access' (the chosen folder needs
// access allowed again), 'asked' (Chrome asks where to save each download), 'failed'
async function backupProblem(problem) {
  const { backupState = {} } = await chrome.storage.local.get('backupState');
  if ((backupState.problem || null) === (problem || null)) return;
  await chrome.storage.local.set({ backupState: { ...backupState, problem: problem || null } });
}

async function runBackup({ force } = {}) {
  const r = await backupRules();
  if (!force && !r.on) return { skipped: 'off' };
  const dir = await backupDir();
  if (!dir && (!(await canDownload()) || !chrome.downloads)) throw new Error(tx('backup_allow_saving_files_first_switch_the'));
  if (dir && !(await dirAllowed(dir))) {
    await backupProblem('access');
    if (force) throw new Error(tx('backup_allow_access_to_the_folder_first'));
    return { skipped: 'access' };
  }
  const { backupState = {} } = await chrome.storage.local.get('backupState');
  // Chrome asked where to save last time: no more automatic tries there (it would ask every time)
  if (!dir && !force && backupState.problem === 'asked') return { skipped: 'asked' };
  const content = await buildBackup();
  const print = fingerprint(JSON.stringify(content, (k, v) => (k === 'lastSeen' ? undefined : v)));
  if (!force && backupState.print === print && !backupState.problem) {
    await thinBackups(r, dir);
    return { skipped: 'same' };
  }
  const now = Date.now();
  const body = JSON.stringify({ app: 'tab-groups-panel', version: 6, exportedAt: now, auto: true, ...content }, null, 1);
  const name = `tabaton-bk-${stamp(now)}.json`;
  let id;
  if (dir) {
    let file = name;
    try {
      // (two in one minute: the second gets a number, as a download would)
      for (let n = 1; n < 100 && await dir.getFileHandle(file).then(() => true, () => false); n++) file = name.replace(/\.json$/, ` (${n}).json`);
      await writeInDir(dir, file, body);
    } catch (e) {
      await backupProblem('failed');
      throw new Error(tx('backup_could_not_save_in_the_folder'));
    }
    id = 'f:' + file;
  } else {
    // the downloads bubble would pop up every few minutes: keep it hidden while this one saves
    const quiet = !!chrome.downloads.setUiOptions && await chrome.permissions.contains({ permissions: ['downloads.ui'] });
    if (quiet) await chrome.downloads.setUiOptions({ enabled: false }).catch(() => {});
    let how;
    try {
      id = await chrome.downloads.download({
        url: 'data:application/json;base64,' + toBase64(body),
        filename: `${r.folder}/${name}`, conflictAction: 'uniquify', saveAs: false
      });
      how = await waitForDownload(id);
    } finally {
      if (quiet) await chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
    }
    if (how !== 'ok') {
      // not saved: not counted, not remembered as saved, tried again only as said above
      await chrome.downloads.cancel(id).catch(() => {});
      await chrome.downloads.erase({ id }).catch(() => {});
      await backupProblem(how);
      throw new Error(how === 'asked' ? tx('backup_chrome_asks_where_to_save') : tx('backup_the_file_was_not_saved'));
    }
  }
  const { backups = [] } = await chrome.storage.local.get('backups');
  backups.push({ id, at: now });
  await chrome.storage.local.set({ backups, backupState: { print, last: now, lastId: id, problem: null } });
  await thinBackups(r, dir);
  return { saved: true, id };
}

// (an id 'f:<name>' is a file in the chosen folder, a number a download)
async function thinBackups(r, dir) {
  const { backups = [] } = await chrome.storage.local.get('backups');
  const drop = new Set(backupsToDrop(backups, r, Date.now()));
  if (!drop.size) return;
  const canDir = !!dir && await dirAllowed(dir);
  for (const id of drop) {
    if (typeof id === 'string') {
      if (canDir) await dir.removeEntry(id.slice(2)).catch(() => {});
      continue;
    }
    try { await chrome.downloads.removeFile(id); } catch (e) { /* already gone from disk */ }
    try { await chrome.downloads.erase({ id }); } catch (e) { /* not in the list any more */ }
  }
  await chrome.storage.local.set({ backups: backups.filter((b) => !drop.has(b.id)) });
}

async function backupNow() { return runBackup({ force: true }); }

// the files still there: downloads that are complete and still on disk, files in the chosen folder
// (when it can be looked into); the ones gone are taken off the list. 1.5.56: with how many bytes
// they take, as far as it is known (`size` on the list's own copies, not saved)
async function backupsThere(backups, dir) {
  const there = [];
  const names = dir && await dirAllowed(dir) ? new Set() : null;
  if (names) { try { for await (const k of dir.keys()) names.add(k); } catch (e) { /* not readable now */ } }
  const dls = chrome.downloads && await canDownload();
  let bytes = 0;
  for (const b of backups) {
    if (typeof b.id === 'string') {
      if (names && !names.has(b.id.slice(2))) continue;
      there.push(b);
      if (names) bytes += await dir.getFileHandle(b.id.slice(2)).then((h) => h.getFile()).then((f) => f.size, () => 0);
      continue;
    }
    if (!dls) { there.push(b); continue; }
    const [d] = await chrome.downloads.search({ id: b.id }).catch(() => []);
    if (d && d.state === 'complete' && d.exists !== false) { there.push(b); bytes += d.fileSize > 0 ? d.fileSize : d.bytesReceived || 0; }
  }
  there.bytes = bytes;
  return there;
}

async function backupStatus() {
  const r = await backupRules();
  const dir = await backupDir();
  const { backups = [], backupState = {} } = await chrome.storage.local.get(['backups', 'backupState']);
  const there = await backupsThere(backups, dir);
  if (there.length !== backups.length) await chrome.storage.local.set({ backups: [...there] });
  // 1.5.56: "Show in folder" works with any file kept (not only one saved since Chrome started)
  return { on: r.on, allowed: await canSave(), folder: r.folder, dir: dir ? dir.name : null, last: backupState.last || null,
    canShow: there.length > 0, kept: there.length, bytes: there.bytes, problem: backupState.problem || null };
}

// the newest file kept: a download is shown in its folder; a folder chosen by hand cannot be opened
// by Chrome (it gives the folder's name only, not where it is), so that is said instead
async function backupShow() {
  const { backups = [] } = await chrome.storage.local.get('backups');
  const dir = await backupDir();
  const there = await backupsThere(backups, dir);
  if (!there.length) throw new Error(tx('backup_no_backup_saved_yet'));
  const dl = [...there].reverse().find((b) => typeof b.id === 'number');
  if (dl && chrome.downloads) { chrome.downloads.show(dl.id); return { shown: true }; }
  throw new Error(tx('backup_chrome_cannot_open_the_chosen_folder', dir ? dir.name : '?'));
}

// what the next file would hold, without saving it: used by the tests and the status line
async function backupPreview() {
  const content = await buildBackup();
  return { print: fingerprint(JSON.stringify(content, (k, v) => (k === 'lastSeen' ? undefined : v))),
    windows: content.windows.length, groups: Object.keys(content.groups).length };
}

chrome.alarms.onAlarm.addListener((a) => {
  if (a.name === BACKUP_ALARM) serial(() => runBackup()).catch(() => {});
});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.settings) scheduleBackup().catch(() => {});
});
chrome.permissions.onAdded.addListener(() => scheduleBackup().catch(() => {}));
chrome.permissions.onRemoved.addListener(() => scheduleBackup().catch(() => {}));

Object.assign(HANDLERS, { backupNow, backupStatus, backupShow, backupPreview });
BG.wake.push(() => scheduleBackup().catch(() => {}));
