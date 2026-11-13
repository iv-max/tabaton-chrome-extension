// Automatic backup to files.
//
// Every few minutes (Settings), if anything changed since the last file, the same content as
// "Export everything" is saved into a folder inside Downloads. Old files are thinned out by the
// rules in backup-plan.js. Chrome only lets an extension delete files it saved itself and that
// are still in its download list, so files saved before the list was cleared stay on disk.
// Saving needs the "downloads" permission, asked for when the backup is switched on.

const BACKUP_ALARM = 'backup';
const BACKUP_DEFAULTS = { backupOn: false, backupFolder: 'Tabaton', backupEvery: 5,
  backupToday: 100, backupDays: 30, backupPerDay: 1 };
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
    every: clampInt(s.backupEvery, 1, 1000, 5),
    today: clampInt(s.backupToday, 1, 100, 100),
    days: clampInt(s.backupDays, 1, 1000, 30),
    perDay: clampInt(s.backupPerDay, 1, 100, 1)
  };
}

// a folder name inside Downloads: no way up and out of it, no odd characters
function safeFolder(name) {
  const parts = String(name || '').split(/[\\/]+/).map((p) => p.replace(/[<>:"|?*\u0000-\u001f]/g, '').trim())
    .filter((p) => p && p !== '.' && p !== '..');
  return parts.join('/') || BACKUP_DEFAULTS.backupFolder;
}

const canSave = () => chrome.permissions.contains({ permissions: ['downloads'] });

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

function waitForDownload(id, ms = 15000) {
  return new Promise((done) => {
    const stop = (ok) => { chrome.downloads.onChanged.removeListener(seen); clearTimeout(timer); done(ok); };
    const seen = (d) => {
      if (d.id !== id || !d.state) return;
      if (d.state.current === 'complete') stop(true);
      if (d.state.current === 'interrupted') stop(false);
    };
    const timer = setTimeout(() => stop(false), ms);
    chrome.downloads.onChanged.addListener(seen);
  });
}

const stamp = (ms) => {
  const d = new Date(ms);
  return localDay(ms) + '_' + String(d.getHours()).padStart(2, '0') + '-' + String(d.getMinutes()).padStart(2, '0');
};

async function runBackup({ force } = {}) {
  const r = await backupRules();
  if (!force && !r.on) return { skipped: 'off' };
  if (!(await canSave()) || !chrome.downloads) throw new Error(tx('backup_allow_saving_files_first_switch_the'));
  const content = await buildBackup();
  const print = fingerprint(JSON.stringify(content, (k, v) => (k === 'lastSeen' ? undefined : v)));
  const { backupState = {} } = await chrome.storage.local.get('backupState');
  if (!force && backupState.print === print) {
    await thinBackups(r);
    return { skipped: 'same' };
  }
  const now = Date.now();
  const body = JSON.stringify({ app: 'tab-groups-panel', version: 6, exportedAt: now, auto: true, ...content }, null, 1);
  // the downloads bubble would pop up every few minutes: keep it hidden while this one saves
  const quiet = !!chrome.downloads.setUiOptions && await chrome.permissions.contains({ permissions: ['downloads.ui'] });
  if (quiet) await chrome.downloads.setUiOptions({ enabled: false }).catch(() => {});
  let id;
  try {
    id = await chrome.downloads.download({
      url: 'data:application/json;base64,' + toBase64(body),
      filename: `${r.folder}/tab-groups-${stamp(now)}.json`, conflictAction: 'uniquify', saveAs: false
    });
    await waitForDownload(id);
  } finally {
    if (quiet) await chrome.downloads.setUiOptions({ enabled: true }).catch(() => {});
  }
  const { backups = [] } = await chrome.storage.local.get('backups');
  backups.push({ id, at: now });
  await chrome.storage.local.set({ backups, backupState: { print, last: now, lastId: id } });
  await thinBackups(r);
  return { saved: true, id };
}

async function thinBackups(r) {
  const { backups = [] } = await chrome.storage.local.get('backups');
  const drop = new Set(backupsToDrop(backups, r, Date.now()));
  if (!drop.size) return;
  for (const id of drop) {
    try { await chrome.downloads.removeFile(id); } catch (e) { /* already gone from disk */ }
    try { await chrome.downloads.erase({ id }); } catch (e) { /* not in the list any more */ }
  }
  await chrome.storage.local.set({ backups: backups.filter((b) => !drop.has(b.id)) });
}

async function backupNow() { return runBackup({ force: true }); }

async function backupStatus() {
  const r = await backupRules();
  const { backups = [], backupState = {} } = await chrome.storage.local.get(['backups', 'backupState']);
  return { on: r.on, allowed: await canSave(), folder: r.folder, last: backupState.last || null,
    lastId: backupState.lastId || null, kept: backups.length };
}

async function backupShow() {
  const { backupState = {} } = await chrome.storage.local.get('backupState');
  if (!backupState.lastId || !chrome.downloads) throw new Error(tx('backup_no_backup_saved_yet'));
  chrome.downloads.show(backupState.lastId);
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
