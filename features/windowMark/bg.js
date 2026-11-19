// Window colour and number, the background's part. Every window gets a calm colour (none of them
// red) and keeps it: for as long as Chrome runs by the window's id, and across a restart by the
// window's record (the wuid the background already keeps). With two windows or more, the
// toolbar icon of each window carries Chrome's badge with the window's number, in the window's
// colour (a pinned icon shows it; the number is the one in "Win 3"); wmDraw stays for drawing
// the mark itself. Only the icon of each
// window's active tab is drawn, again whenever that changes.

// calm colours, a little saturated, that keep a white digit readable
const WM_COLORS = ['#b87c2e', '#6f9130', '#2f77b1', '#53936a', '#c66b2f', '#784ebc', '#29848e', '#a1862b', '#4165c8', '#9649a2'];

// every open window's colour and number: { winId: { num, color } }. `change` sets one window's
// colour (the next free one after its own, or a given index)
async function wmMarks(change) {
  const wins = (await chrome.windows.getAll({ windowTypes: ['normal'] })).sort((a, b) => a.id - b.id);
  const [ss, ls] = await Promise.all([chrome.storage.session.get(['idToWuid', 'winColor']), chrome.storage.local.get('winColors')]);
  const idToWuid = ss.idToWuid || {};
  const byId = {};
  const byWuid = ls.winColors || {};
  const had = JSON.stringify([ss.winColor || {}, byWuid]);
  const own = (w) => {
    const wuid = idToWuid[w.id];
    const c = wuid && byWuid[wuid] != null ? byWuid[wuid] : (ss.winColor || {})[w.id];
    return Number.isInteger(c) && c >= 0 && c < WM_COLORS.length ? c : null;
  };
  for (const w of wins) { const c = own(w); if (c != null) byId[w.id] = c; }
  // the colour asked for, else the next one nobody else has
  if (change && change.winId != null && wins.some((w) => w.id === change.winId)) {
    const others = new Set(wins.filter((w) => w.id !== change.winId).map((w) => byId[w.id]));
    let c = byId[change.winId] != null ? byId[change.winId] : -1;
    for (let k = 1; k <= WM_COLORS.length; k++) {
      const n = (c + k) % WM_COLORS.length;
      if (!others.has(n)) { c = n; break; }
    }
    byId[change.winId] = c;
    const wuid = idToWuid[change.winId];
    if (wuid) byWuid[wuid] = c;
  }
  // new windows: a random colour that no other window has (the least used, if all are taken)
  for (const w of wins) {
    if (byId[w.id] != null) continue;
    const used = WM_COLORS.map((_, i) => wins.filter((x) => byId[x.id] === i).length);
    const least = Math.min(...used);
    const pick = used.map((n, i) => (n === least ? i : -1)).filter((i) => i >= 0);
    byId[w.id] = pick[Math.floor(Math.random() * pick.length)];
  }
  // kept: by id for now, by record for the next start (only the last 100 records)
  for (const w of wins) {
    const wuid = idToWuid[w.id];
    if (wuid && byWuid[wuid] !== byId[w.id]) byWuid[wuid] = byId[w.id];
  }
  const keys = Object.keys(byWuid);
  for (const k of keys.slice(0, Math.max(0, keys.length - 100))) delete byWuid[k];
  if (JSON.stringify([byId, byWuid]) !== had) {
    await Promise.all([chrome.storage.session.set({ winColor: byId }), chrome.storage.local.set({ winColors: byWuid })]);
  }
  const out = {};
  wins.forEach((w, i) => { out[w.id] = { num: i + 1, color: WM_COLORS[byId[w.id]] }; });
  return out;
}

// Tabaton's icon with the round mark at its bottom right, at the two sizes the toolbar uses
const wmCache = new Map();
const wmLogo = {};
async function wmLogoAt(s) {
  if (!wmLogo[s]) wmLogo[s] = fetch(chrome.runtime.getURL(`icons/icon${s}.png`)).then((r) => r.blob()).then((b) => createImageBitmap(b));
  return wmLogo[s];
}
async function wmDraw(num, color) {
  const key = num + color;
  if (wmCache.has(key)) return wmCache.get(key);
  const out = {};
  for (const s of [16, 32]) {
    const g = new OffscreenCanvas(s, s).getContext('2d');
    try { g.drawImage(await wmLogoAt(s), 0, 0, s, s); } catch (e) { /* the mark alone */ }
    const text = String(num);
    const r = s * 0.34;                                   // the mark's half height
    const w = text.length > 1 ? s * 0.12 : 0;             // a wider pill for two digits
    const cx = s - r - w, cy = s - r;                     // right in the corner
    const pill = (pad) => {
      g.beginPath();
      g.moveTo(cx - w, cy - r - pad);
      g.lineTo(cx + w, cy - r - pad);
      g.arc(cx + w, cy, r + pad, -Math.PI / 2, Math.PI / 2);
      g.lineTo(cx - w, cy + r + pad);
      g.arc(cx - w, cy, r + pad, Math.PI / 2, Math.PI * 1.5);
      g.closePath();
    };
    // a thin clear ring between the icon and the mark, whatever the toolbar's colour
    g.globalCompositeOperation = 'destination-out';
    pill(s * 0.05);
    g.fill();
    g.globalCompositeOperation = 'source-over';
    g.fillStyle = color;
    pill(0);
    g.fill();
    g.fillStyle = '#fff';
    g.font = `bold ${Math.round(r * 2 * (text.length > 1 ? 0.8 : 0.95))}px Arial, Helvetica, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(text, cx, cy + r * 0.1);
    out[s] = g.getImageData(0, 0, s, s);
  }
  wmCache.set(key, out);
  if (wmCache.size > 60) wmCache.delete(wmCache.keys().next().value);
  return out;
}

const WM_PLAIN = { 16: 'icons/icon16.png', 32: 'icons/icon32.png' };
// the window's number as Chrome's own badge on Tabaton's icon (as other extensions show a count):
// big, at the icon's bottom right, in the window's colour; the icon itself stays whole
async function wmBadge(tabId, m) {
  const a = chrome.action;
  if (!m) return a.setBadgeText({ tabId, text: '' }).catch(() => {});
  await Promise.all([
    a.setIcon({ tabId, path: WM_PLAIN }).catch(() => {}),
    a.setBadgeBackgroundColor({ tabId, color: m.color }).catch(() => {}),
    a.setBadgeTextColor ? a.setBadgeTextColor({ tabId, color: '#ffffff' }).catch(() => {}) : null,
    a.setBadgeText({ tabId, text: String(m.num) }).catch(() => {}),
  ]);
}
let wmTimer = null;
const wmSoon = () => { clearTimeout(wmTimer); wmTimer = setTimeout(wmApply, 250); };
const wmDrawn = new Set(); // tabs whose icon is drawn now: set back when it is no longer needed
async function wmApply() {
  try {
    const [marks, { settings = {} }, { wmShown }] = await Promise.all([wmMarks(), chrome.storage.local.get('settings'), chrome.storage.session.get('wmShown')]);
    // only with two windows or more, and while Settings › Counters asks for it
    const many = Object.keys(marks).length > 1 && settings.winNumIcon !== false;
    if (!many) {
      if (wmShown !== false) {
        for (const t of await chrome.tabs.query({})) wmBadge(t.id, null);
        await chrome.storage.session.set({ wmShown: false });
      }
      wmDrawn.clear();
      return;
    }
    if (!wmShown) await chrome.storage.session.set({ wmShown: true });
    const active = await chrome.tabs.query({ active: true });
    const now = new Set();
    for (const t of active) {
      const m = marks[t.windowId];
      if (!m) continue;
      if (many) {
        now.add(t.id);
        await wmBadge(t.id, m);
      } else if (wmDrawn.has(t.id)) {
        await wmBadge(t.id, null);
      }
    }
    // a tab that is no longer the active one keeps its icon: put it back when it comes up again
    for (const id of wmDrawn) {
      if (!now.has(id) && !active.some((t) => t.id === id)) wmBadge(id, null);
    }
    wmDrawn.clear();
    for (const id of now) wmDrawn.add(id);
  } catch (e) { /* a window closed in the middle of it */ }
}

HANDLERS.windowMarks = async (msg) => {
  const marks = await wmMarks(msg && msg.next != null ? { winId: msg.next } : null);
  wmSoon();
  return marks;
};
chrome.windows.onCreated.addListener(wmSoon);
chrome.windows.onRemoved.addListener(wmSoon);
chrome.tabs.onActivated.addListener(wmSoon);
chrome.tabs.onAttached.addListener(wmSoon);
chrome.tabs.onUpdated.addListener((id, info) => { if (info.status === 'loading' || info.url) wmSoon(); });
BG.wake.push(wmSoon);
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) wmSoon(); });
wmSoon();
