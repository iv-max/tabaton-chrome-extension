// constants, shared state and small helpers used everywhere

const COLORS = { grey: '#5f6368', blue: '#1a73e8', red: '#d93025', yellow: '#f9ab00', green: '#188038',
  pink: '#d01884', purple: '#a142f4', cyan: '#007b83', orange: '#fa903e' };
const COLOR_NAMES = { grey: tx('panel_grey'), blue: tx('panel_blue'), red: tx('panel_red'), yellow: tx('panel_yellow'), green: tx('panel_green'),
  pink: tx('panel_pink'), purple: tx('panel_purple'), cyan: tx('panel_cyan'), orange: tx('panel_orange') };
// the bookmark folder (in Other bookmarks) that groups are saved into; until 1.36 it was
// "Tab groups backup", and an old one is renamed the first time it is used
const BM_ROOT = 'Tabaton';
const BM_ROOT_OLD = tx('panel_tab_groups_backup');
const CHROME_HINT = tx('panel_this_group_is_closed_open_it');
const DAY = 86400000;
const ZOOM_MIN = 10, ZOOM_MAX = 22, ZOOM_DEFAULT = 14;
const $ = (id) => document.getElementById(id);
const isTmp = (uid) => uid.startsWith('tmp:');

const ui = { query: '', show: 'all', expanded: new Set(), started: false,
  zoom: ZOOM_DEFAULT, deep: false, perf: false, collapsedSecs: new Set(), audio: false, bookmarks: false };
const deep = { query: '', ids: new Set(), scanned: 0, total: 0, running: false };

// what the person chose in Settings; an empty colour means the theme's own
// (each feature's own settings sit between its marks, so a store build without the feature does
// not carry them)
const DEFAULT_SETTINGS = { previews: true, previewCount: 3, showGroups: true, showTabs: true,
  homeView: 'tabs', rememberView: false, lang: '',
  // @feature memory
  showMem: true, memAlert: false, memAlertMb: 500,
  // @end
  // @feature layouts
  layout: 'classic',
  // @end
  // @feature colors
  panelBg: '#808080', panelAlpha: 0, btnBg: '', btnLink: false,
  frame: '', frameLink: false, headBg: '', bg: '#808080', bgAlpha: 0,
  groupBg: '', groupAlpha: 0, groupTint: false, tintLevel: 3, groupSat: 10,
  activeBg: '', activeAlpha: 100, activeFrame: false, activeFrameColor: '', activePulse: false,
  activePulseText: true, activePulseBg: null, activePulseFrame: false,
  chromeMode: 'off', chromeSeed: '#1a73e8', scheme: 'auto',
  // @end
  // @feature zoom
  zoomButton: true,
  // @end
  // @feature playingTabs
  soundHints: true, soundColor: '#ff7f50',
  // @end
  // @feature videoButton
  fullButton: true,
  // @end
  // @feature windowMark
  winNumIcon: true, awFrame: '', awHead: '', awBg: '', awBgAlpha: 0, awShadow: 2,
  // @end
  // @feature idleRun
  funButtons: true, idleRun: true, idleRunSec: 180,
  // @end
  // @feature funActs
  funActEvery: 3,
  // @end
  // @feature iconScroll
  iconScroll: true, iconScrollSpeed: 2, iconZoom: true, iconPace: true,
  // @end
  // @feature playingTabsPlus
  soundShowPlayer: true, soundShowVolume: true, soundShowDucker: false, showTime: false, autoPause: false,
  // @end
  // @feature closedView
  closedView: 'tabs',
  // @end
  // @feature styles
  linePct: 100, letterWidth: 100, letterHeight: 100,
  // @end
  // @feature bookmarks
  bmBg: '', bmAlpha: 100, bmButton: true,
  // @end
  // @feature hoverTips
  showTips: true, autoTip: true,
  // @end
  // @feature undoRedo
  undoMax: 20,
  // @end
  // @feature snapshots
  snapOn: true, snapWin: 1, snapGroup: 1, snapSess: 1,
  // @end
  // @feature backup
  backupOn: false, backupFolder: 'Tabaton', backupDirName: '', backupEvery: 5, backupToday: 100, backupDays: 30, backupPerDay: 1,
  // @end
};
let settings = { ...DEFAULT_SETTINGS };

// Features (in features/, one folder each) plug into the panel through these hooks; the core calls
// the hooks and never a feature by name, so a feature left out of a build leaves nothing behind.
//   view() → the nodes of a feature's own view while it is open (bookmarks, sound), else null
//   selection() → { size, label ("2 closed windows"), open, del, clear } while that view has things picked, else null
//   rendered() after every redraw · refreshed() after the numbers are fresh · visible() / hidden()
//   tabMarks(t) / tabTail(t) → a node before / after a tab's buttons · tabEnd(t) → after the marks
//   tabRight(t) → the very right edge of the row, after everything (it never moves on hover)
//   tabMenu(t, ids) → menu items
//   counts(kind, id) → nodes after a counter · foot() → { parts, tips } · footView() → its own line
//   expandAll() / collapseAll() → true when a view handled it · moreMenu() → ⋯ items
//   style(root) → CSS variables and classes from Settings · settingsChanged(old) · start()
//   sessionChanged(changes) → session storage changed · openView(name) → open that view ('sound', 'bookmarks')
//   closedTabRow(row, rec) · closedTabClick(e, rec) → true when a feature handled the click
//   winHead(w, head, box) → after a window's header is built (a mark on it) · winMenu(w) → items for its menu
//   closedHead(head, kind, key) → the header of a closed window, group or session ('windows', 'groups', 'sessions')
//   closedMenuTail() → items under "Clear all closed lists" in each closed list's menu
//   undoWatch(fn) → runs fn (a click or a drop) and keeps what it changed, to take back (one feature)
//   undoStep(view, step) → a change in a feature's own view ('sound', 'bookmarks'), to take back
//   scope() → the choice under the search for a feature's own view: { label, changed, items }
//   tabsPicked() → tabs were picked in the list (Cmd / Ctrl / Shift + click)
//   tabPair(a, b, ctx) → one node for two neighbouring tabs drawn as one row (a split view), else null
//   dragIds(ids) → the tabs that travel with these when dragged · tabsDropping(ids) → just before
//   they move (a drop) · tabsDropped(ids) → after they landed
//   tabHold(t) → true when one tab held over t can become one with it · tabsInto(ids, t) → that drop
//   favBtn(kind, key) → the star button for a tab ('t': the open tab or a closed tab's record), group ('g', uid) or window ('w', wuid)
//   favKeep(kind, key) → true: clearing a whole closed list leaves this one (starred)
//   favHeld(kind, key, quiet) → true: this closed one may not be taken off its list by hand (its star
//   is on); unless quiet, the feature says why
//   tipsItem() → its own line in the ⋯ menu in place of Show tips (a node), else nothing
const hooks = {};
function hook(name, fn) { (hooks[name] ||= []).push(fn); }
function callHooks(name, ...args) { return (hooks[name] || []).map((fn) => fn(...args)); }
const sel = new Set();
let lastTabClick = null;
let rendered = [];
// the window of each tab drawn, and the active tab of each window (a Shift range stays in one window)
const renderedWin = new Map();
const renderedActive = new Map();
let data = null;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

let toastTimer = null;
// a message at the bottom: it goes by itself after a while, but not while the pointer is on it
// (it stays to be read, and goes two seconds after the pointer leaves); × closes it at once
function toastShow(parts, ms) {
  const t = $('toast');
  const x = el('button', 'toastx', '×');
  x.type = 'button';
  x.title = tx('panel_close');
  x.setAttribute('aria-label', x.title);
  x.onclick = () => { clearTimeout(toastTimer); t.hidden = true; };
  t.replaceChildren(...parts, x);
  t.hidden = false;
  const later = (wait) => { clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), wait); };
  t.onpointerenter = () => clearTimeout(toastTimer);
  t.onpointerleave = () => later(2000);
  if (t.matches(':hover')) clearTimeout(toastTimer); else later(ms);
}
function note(msg) {
  toastShow([el('span', 'toastmsg', msg)], 5000);
}

// a message with a way back: Undo next to it, for a few seconds longer than a plain message
function noteUndo(msg, undo) {
  const t = $('toast');
  const b = el('button', 'toastbtn', tx('panel_undo'));
  b.type = 'button';
  b.onclick = () => { clearTimeout(toastTimer); t.hidden = true; run(undo); };
  toastShow([el('span', 'toastmsg', msg), b], 8000);
}

async function send(msg) {
  const r = await chrome.runtime.sendMessage(msg);
  if (r && r.error) throw new Error(r.error);
  return r && r.result;
}

async function run(fn) {
  try { await fn(); } catch (e) { note(e.message || String(e)); }
  refresh(true);
}

// A click or a drop that may change tabs, groups, windows or the Recently closed lists: a feature
// (undoRedo) may look at what it changed, to take it back later. Without one it just runs. Steps
// inside a step (a merge that moves tabs) are part of it.
let undoDepth = 0;
async function undoable(fn) {
  const watch = hooks.undoWatch && hooks.undoWatch[0];
  if (!watch || undoDepth) return fn();
  undoDepth++;
  try { return await watch(fn); } finally { undoDepth--; }
}

// A change made in a feature's own view (the sound view, the bookmarks) that can be taken back:
// { undoLabel, redoLabel, undo, redo }. Each view keeps a history of its own, in a feature
// (undoRedo); without that feature nothing is kept.
function undoStep(view, step) { callHooks('undoStep', view, step); }

// a group's colour as the panel draws it: Chrome's, or as a feature tones it (Settings › Groups ›
// Header saturation)
function groupColor(key) {
  const c = COLORS[key] || COLORS.grey;
  return callHooks('groupColor', c).find(Boolean) || c;
}

function fade(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

// dark text on light group colours
function needsDarkText(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45;
}

// memory in gigabytes, the way every counter writes it: 0.12G
function fmtMem(bytes) {
  if (bytes == null) return '';
  const g = bytes / 1073741824;
  if (g >= 10) return g.toFixed(0) + 'G';
  if (g >= 1) return g.toFixed(1) + 'G';
  if (g >= 0.01) return g.toFixed(2) + 'G';
  return g > 0 ? '<0.01G' : '0G';
}

// "16t/2g" from [groups, tabs]: tabs first, then groups, each only when Settings asks for it
function counterBase([groups, tabs]) {
  const parts = [];
  if (tabs != null && settings.showTabs) parts.push(tabs + 't');
  if (groups != null && settings.showGroups) parts.push(groups + 'g');
  return parts.join('/');
}


// every short visit to a page goes through here: it does not wait for a page that is still
// loading, and gives up after a moment, so one stuck tab can never hold up all the others; a
// page that did not answer is left alone for half a minute (or until it loads again)
const slowPages = new Map();   // tabId -> until when it is left alone
// world 'MAIN' runs it in the page's own world, where a player's own commands (YouTube's) live
function visitPage(target, func, args = [], ms = 2500, world) {
  const id = target.tabId;
  if ((slowPages.get(id) || 0) > Date.now()) return Promise.reject(new Error(tx('panel_the_page_is_busy')));
  let timer;
  return Promise.race([
    chrome.scripting.executeScript({ target, func, args, injectImmediately: true, ...(world ? { world } : {}) }),
    new Promise((_, fail) => {
      timer = setTimeout(() => { slowPages.set(id, Date.now() + 30000); fail(new Error(tx('panel_the_page_did_not_answer'))); }, ms);
    })
  ]).then((r) => { slowPages.delete(id); return r; }).finally(() => clearTimeout(timer));
}
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.status === 'loading') slowPages.delete(id); });
}

// Pro: everyone has it for now. One place decides, so a paid version later only changes this
// (the first install date is kept in storage as installedAt, so early users can keep Pro)
const isPro = () => true;

function applyZoom() { document.documentElement.style.fontSize = ui.zoom + 'px'; }
async function setZoom(px) {
  ui.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, px));
  applyZoom();
  await chrome.storage.local.set({ zoom: ui.zoom });
}
