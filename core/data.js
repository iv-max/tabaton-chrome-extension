// reading windows, groups and tabs from Chrome; the nesting tree; search matching

async function load() {
  const [liveGroups, tabs, cur, wins, local, session] = await Promise.all([
    chrome.tabGroups.query({}), chrome.tabs.query({}), chrome.windows.getCurrent(),
    chrome.windows.getAll({ windowTypes: ['normal'] }),
    chrome.storage.local.get(['groups', 'parents', 'nestAt', 'zoom', 'windows', 'settings', 'closedTabs', 'sessions', 'winNums']),
    chrome.storage.session.get(['idToUid', 'renames', 'winNames', 'idToWuid', 'winOrder', 'autoReload'])
  ]);
  const idToUid = session.idToUid || {};
  const renames = session.renames || {};
  const winNames = session.winNames || {};
  if (local.zoom && local.zoom !== ui.zoom) { ui.zoom = local.zoom; applyZoom(); }
  settings = { ...DEFAULT_SETTINGS, ...(local.settings || {}) };
  applyWindowStyle();
  const closedTabs = (local.closedTabs || []).filter((r) => r && r.cid && r.url)
    .sort((a, b) => b.closedAt - a.closedAt);

  const items = {};
  for (const s of Object.values(local.groups || {})) items[s.uid] = { ...s, live: null };

  const uidOfGroupId = {};
  const byGroup = {};
  for (const t of tabs) if (t.groupId !== -1) (byGroup[t.groupId] ||= []).push(t);
  for (const g of liveGroups) {
    const known = idToUid[g.id];
    const uid = known && items[known] ? known : 'tmp:' + g.id;
    uidOfGroupId[g.id] = uid;
    items[uid] = {
      uid, title: g.title || '', color: g.color, live: g, lastSeen: Date.now(),
      tabs: (byGroup[g.id] || []).sort((a, b) => a.index - b.index)
    };
  }

  // 1.5.62: each window's number is its own (winNums, kept by the background for as long as the
  // window is open, in Recently closed or in a snapshot); a window the background has not numbered
  // yet takes the smallest number that is free, as the background will give it
  const winNums = local.winNums || {};
  const idToWuid = session.idToWuid || {};
  const numUsed = new Set(Object.values(winNums));
  const numOf = (w) => {
    const n = winNums[idToWuid[w.id]];
    if (n) return n;
    let k = 1;
    while (numUsed.has(k)) k++;
    numUsed.add(k);
    return k;
  };
  // each window keeps Chrome's own order: tabs and groups interleaved by tab index
  const windows = wins.sort((a, b) => a.id - b.id).map((w) => {
    const own = tabs.filter((t) => t.windowId === w.id).sort((a, b) => a.index - b.index);
    const seq = [];
    const seen = new Set();
    for (const t of own) {
      if (t.groupId === -1) { seq.push({ type: 'tab', tab: t }); continue; }
      if (seen.has(t.groupId)) continue;
      seen.add(t.groupId);
      seq.push({ type: 'group', uid: uidOfGroupId[t.groupId] });
    }
    return {
      id: w.id, num: numOf(w), label: winNames[w.id] || '', current: w.id === cur.id, wuid: idToWuid[w.id] || '',
      seq, groupCount: seen.size, tabCount: own.length, audible: own.some((t) => t.audible)
    };
  });

  const parents = {};
  for (const [c, p] of Object.entries(local.parents || {})) if (items[c] && items[p] && c !== p) parents[c] = p;
  for (const c of Object.keys(parents)) {
    const chain = new Set([c]);
    for (let p = parents[c]; p; p = parents[p]) {
      if (chain.has(p)) { delete parents[c]; break; }
      chain.add(p);
    }
  }
  // where each nested group sits among its parent's own tabs (none: above them all)
  const nestAt = {};
  for (const [c, a] of Object.entries(local.nestAt || {})) if (a && parents[c] && a.p === parents[c]) nestAt[c] = a;

  // Chrome decides whether an open group is expanded; the panel follows it
  for (const it of Object.values(items)) {
    if (!it.live) continue;
    if (it.live.collapsed) ui.expanded.delete(it.uid); else ui.expanded.add(it.uid);
  }

  const closed = Object.values(items).filter((it) => !it.live).sort((a, b) => b.lastSeen - a.lastSeen);

  const openWuids = new Set(Object.values(session.idToWuid || {}));
  const closedWindows = Object.values(local.windows || {})
    .filter((r) => r && r.wuid && !openWuids.has(r.wuid))
    .sort((a, b) => b.lastSeen - a.lastSeen);

  const ids = new Set(tabs.map((t) => t.id));
  for (const id of [...sel]) if (!ids.has(id)) sel.delete(id);

  // the numbers follow Chrome's window ids; the order on screen is the one dragged in the panel
  const order = session.winOrder || [];
  const pos = (id) => { const i = order.indexOf(id); return i < 0 ? 1e9 + id : i; };
  windows.sort((a, b) => pos(a.id) - pos(b.id));

  const tabById = {};
  for (const t of tabs) tabById[t.id] = t;
  const sessions = (local.sessions || []).filter((x) => x && x.sid && Array.isArray(x.windows) && x.windows.length)
    .sort((a, b) => b.endedAt - a.endedAt);
  return { items, parents, nestAt, windows, closed, closedWindows, closedTabs, sessions, openWuids, renames, tabById, winNums,
    autoReload: session.autoReload || {},
    currentWindowId: cur.id };
}

// forget where a group sits in the nesting: as a child, and as anyone's parent
function unlinkGroup(uid) {
  delete data.parents[uid];
  for (const [c, p] of Object.entries(data.parents)) if (p === uid) delete data.parents[c];
}

// the nesting and the spots of nested groups among their parents' tabs, saved together
async function saveParents() {
  const parents = {};
  for (const [c, p] of Object.entries(data.parents)) if (!isTmp(c) && !isTmp(p)) parents[c] = p;
  const nestAt = {};
  for (const [c, a] of Object.entries(data.nestAt || {})) if (parents[c] && a && a.p === parents[c]) nestAt[c] = a;
  await chrome.storage.local.set({ parents, nestAt });
}

// A nested group is drawn among its parent's own tabs, right under one of them (or above them
// all). The spot is kept as that tab: its id while Chrome runs, its address after a restart, and
// how many tabs were above it, for when that tab is gone. { p: parent, n, id, url }
const tabUrl = (t) => t.url || t.pendingUrl || '';
function nestSlot(uid, tabs) {
  const a = data.nestAt && data.nestAt[uid];
  if (!a || !a.n || a.p !== data.parents[uid]) return 0;
  let k = a.id != null ? tabs.findIndex((t) => t.id === a.id && tabUrl(t) === a.url) : -1;
  if (k < 0 && a.url) {
    // the same address, the one nearest to where it was
    tabs.forEach((t, i) => {
      if (tabUrl(t) === a.url && (k < 0 || Math.abs(i - a.n + 1) < Math.abs(k - a.n + 1))) k = i;
    });
  }
  return k >= 0 ? k + 1 : Math.min(a.n, tabs.length);
}
// the spot under the first `slot` tabs of this list
function nestAnchor(p, tabs, slot) {
  const t = slot > 0 ? tabs[Math.min(slot, tabs.length) - 1] : null;
  return t ? { p, n: slot, id: t.id, url: tabUrl(t) } : { p, n: 0 };
}

async function setWindowName(id, name) {
  const { winNames = {} } = await chrome.storage.session.get('winNames');
  if (name) winNames[id] = name; else delete winNames[id];
  await chrome.storage.session.set({ winNames });
}

const isLiveIn = (uid, winId) => {
  const it = data.items[uid];
  return !!it && !!it.live && it.live.windowId === winId;
};
// a group is nested here only when its parent is open in the same window
function nestedUnder(uid, winId) {
  const p = data.parents[uid];
  return p && isLiveIn(p, winId) ? p : null;
}
function childGroupsOf(uid, winId) {
  const w = data.windows.find((x) => x.id === winId);
  if (!w) return [];
  return w.seq.filter((e) => e.type === 'group' && nestedUnder(e.uid, winId) === uid).map((e) => e.uid);
}
const closedChildren = (uid) => data.closed.filter((it) => data.parents[it.uid] === uid).map((it) => it.uid);
const closedTop = () => data.closed.filter((it) => {
  const p = data.parents[it.uid];
  return !p || !data.items[p] || !!data.items[p].live;
}).map((it) => it.uid);

function isDescendant(uid, ancestor) {
  for (let p = data.parents[uid]; p; p = data.parents[p]) if (p === ancestor) return true;
  return false;
}
function pathOf(uid) {
  const names = [];
  for (let p = data.parents[uid]; p; p = data.parents[p]) names.unshift(data.items[p].title || tx('panel_no_name_paren'));
  return names.join(' / ');
}
const windowName = (w) => w.label || tx('panel_win_n', w.num);
// a window that is not open (Recently closed, a snapshot): its own name, else "Win 4" by the
// number it keeps (none: '')
const closedWinLabel = (wuid, name) => { const n = (data.winNums || {})[wuid]; return name || (n ? tx('panel_win_n', n) : ''); };
const tabTitle = (t) => data.renames[t.id] || t.title || t.url;

// where the search text was found in a tab: its title, its address, its page text
function tabHit(t) {
  const q = ui.query.toLowerCase();
  if (!q) return null;
  const hit = {
    title: (tabTitle(t) || '').toLowerCase().includes(q),
    url: (t.url || '').toLowerCase().includes(q),
    content: ui.deep && deep.query === q && deep.ids.has(t.id)
  };
  return hit.title || hit.url || hit.content ? hit : null;
}
function matchesTab(t) {
  return !ui.query || !!tabHit(t);
}

// the text with every match of the search wrapped, so it can pulse
// Styles › Letter width / height (the body's "squash" class): a name's letters are drawn narrower
// or flatter inside the same place, so more of a long name fits; the name gets an inner box
function squashed(span) {
  if (!document.body.classList.contains('squash')) return span;
  const inner = el('span', 'ti');
  inner.append(...span.childNodes);
  span.append(inner);
  return span;
}
function highlighted(cls, text) {
  return squashed(markHits(cls, text));
}
function markHits(cls, text) {
  const span = el('span', cls);
  const q = ui.query.toLowerCase();
  const low = (text || '').toLowerCase();
  if (!q || !low.includes(q)) { span.textContent = text || ''; return span; }
  let i = 0;
  for (let j = low.indexOf(q); j >= 0; j = low.indexOf(q, i)) {
    if (j > i) span.append(text.slice(i, j));
    span.append(el('mark', 'hit', text.slice(j, j + q.length)));
    i = j + q.length;
  }
  if (i < text.length) span.append(text.slice(i));
  return span;
}
function matchesGroup(it) {
  const q = ui.query.toLowerCase();
  if (!q) return true;
  return (it.title || '').toLowerCase().includes(q) || it.tabs.some((t) => matchesTab(t));
}
