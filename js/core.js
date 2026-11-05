// constants, shared state and small helpers used everywhere

const COLORS = { grey: '#5f6368', blue: '#1a73e8', red: '#d93025', yellow: '#f9ab00', green: '#188038',
  pink: '#d01884', purple: '#a142f4', cyan: '#007b83', orange: '#fa903e' };
const COLOR_NAMES = { grey: 'Grey', blue: 'Blue', red: 'Red', yellow: 'Yellow', green: 'Green',
  pink: 'Pink', purple: 'Purple', cyan: 'Cyan', orange: 'Orange' };
const BM_ROOT = 'Tab groups backup';
const CHROME_HINT = 'This group is closed. Open it from Chrome — the bookmarks bar or the tab groups menu. Its tabs become active here and the list refreshes.';
const DAY = 86400000;
const ZOOM_MIN = 10, ZOOM_MAX = 22, ZOOM_DEFAULT = 13;
const $ = (id) => document.getElementById(id);
const isTmp = (uid) => uid.startsWith('tmp:');

const ui = { query: '', show: 'all', expanded: new Set(), started: false,
  zoom: ZOOM_DEFAULT, deep: false, perf: false, collapsedSecs: new Set() };
const deep = { query: '', ids: new Set(), scanned: 0, total: 0, running: false };

// what the person chose in Settings; an empty colour means the theme's own
const DEFAULT_SETTINGS = { previews: true, previewCount: 3, showGroups: true, showTabs: true, showMem: true,
  memAlert: false, memAlertMb: 500, layout: 'classic',
  panelBg: '#808080', panelAlpha: 0, btnBg: '', btnLink: false,
  frame: '', frameLink: false, headBg: '', bg: '#808080', bgAlpha: 0,
  groupBg: '', groupAlpha: 0, groupTint: false, tintLevel: 3,
  chromeMode: 'off', chromeSeed: '#1a73e8',
  soundColor: '#ff7f50', soundHints: true, closedView: 'separate', lineHeight: 1.45, letterWidth: 100, letterHeight: 100,
  backupOn: false, backupFolder: 'Tab Group Window Manager', backupEvery: 5, backupToday: 100, backupDays: 30, backupPerDay: 1 };
// the settings a colour style holds: presets set them, the five style slots save and restore them
const COLOR_KEYS = ['panelBg', 'panelAlpha', 'btnBg', 'btnLink', 'frame', 'frameLink', 'headBg', 'bg', 'bgAlpha',
  'groupBg', 'groupAlpha', 'groupTint', 'tintLevel', 'chromeMode', 'chromeSeed'];
// a style slot holds the colours and the text: line height, letter width and height, and the
// text size (zoom)
const SLOT_KEYS = [...COLOR_KEYS, 'soundColor', 'lineHeight', 'letterWidth', 'letterHeight'];
const LH_MIN = 1.1, LH_MAX = 2, LH_DEFAULT = 1.45;
const lineHeightOf = (s) => {
  const v = Number(s && s.lineHeight);
  return Number.isFinite(v) ? Math.min(LH_MAX, Math.max(LH_MIN, v)) : LH_DEFAULT;
};
// letters squeezed sideways or flattened, in percent of their normal width and height
// (version 1.31 had a Condensed checkbox: on is 90% wide)
const LETTER_MIN = 50, LETTER_STEP = 5;
const letterPct = (v, fallback) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== '' && v != null ? Math.min(100, Math.max(LETTER_MIN, Math.round(n))) : fallback;
};
const letterWidthOf = (s) => letterPct(s && s.letterWidth, s && s.condensed ? 90 : 100);
const letterHeightOf = (s) => letterPct(s && s.letterHeight, 100);
// how strong the group tint is at each of its five steps
const TINT = [0, 0.04, 0.06, 0.09, 0.13, 0.18];
let settings = { ...DEFAULT_SETTINGS };
const sel = new Set();
let lastTabClick = null;
let rendered = [];
let data = null;

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

let toastTimer = null;
function note(msg) {
  const t = $('toast');
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 5000);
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

// ---- colours shared by the panel and the Settings window ----

const isDark = () => matchMedia('(prefers-color-scheme: dark)').matches;

function hexToHsl(hex) {
  const n = parseInt(hex.slice(1), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
function hslToHex(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
  return '#' + [f(0), f(8), f(4)].map((v) => v.toString(16).padStart(2, '0')).join('');
}

// Chrome's own look, light or dark: a soft panel, slightly deeper window headers and buttons,
// frames in the panel colour so they disappear. With a colour, the same look tinted by it,
// the way Chrome tints itself from the colour chosen in "Customize Chrome".
function chromePalette(seed, dark) {
  const [h, s] = seed ? hexToHsl(seed) : [215, 0.16];
  const sat = seed ? Math.min(0.5, Math.max(0.12, s * 0.55)) : s;
  const panel = dark ? hslToHex(h, sat * 0.5, 0.13) : hslToHex(h, sat, 0.97);
  const head = dark ? hslToHex(h, sat * 0.6, 0.2) : hslToHex(h, sat, 0.91);
  return { panelBg: panel, panelAlpha: 100, btnBg: head, btnLink: false, frame: panel, frameLink: false,
    headBg: head, bg: '#808080', bgAlpha: 0, groupBg: '', groupAlpha: 0, groupTint: false, tintLevel: 3 };
}

// the colours in force right now: your own, or a Chrome style worked out for light or dark
function colorsNow(s = settings) {
  if (!s.chromeMode || s.chromeMode === 'off') return s;
  return { ...s, ...chromePalette(s.chromeMode === 'seed' ? s.chromeSeed : null, isDark()) };
}

// every short visit to a page goes through here: it does not wait for a page that is still
// loading, and gives up after a moment, so one stuck tab can never hold up all the others; a
// page that did not answer is left alone for half a minute (or until it loads again)
const slowPages = new Map();   // tabId -> until when it is left alone
function visitPage(target, func, args = [], ms = 2500) {
  const id = target.tabId;
  if ((slowPages.get(id) || 0) > Date.now()) return Promise.reject(new Error('The page is busy'));
  let timer;
  return Promise.race([
    chrome.scripting.executeScript({ target, func, args, injectImmediately: true }),
    new Promise((_, fail) => {
      timer = setTimeout(() => { slowPages.set(id, Date.now() + 30000); fail(new Error('The page did not answer')); }, ms);
    })
  ]).then((r) => { slowPages.delete(id); return r; }).finally(() => clearTimeout(timer));
}
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((id, ch) => { if (ch.status === 'loading') slowPages.delete(id); });
}

function applyZoom() { document.documentElement.style.fontSize = ui.zoom + 'px'; }
async function setZoom(px) {
  ui.zoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, px));
  applyZoom();
  await chrome.storage.local.set({ zoom: ui.zoom });
}
