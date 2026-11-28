// Colours from Settings: which settings a colour style holds, the group tint's steps, Chrome's
// own look worked out for light or dark, and the colours in force right now. Used by the panel
// and by the Settings window.

// the settings a colour style holds: presets set them, the five style slots save and restore them
const COLOR_KEYS = ['panelBg', 'panelAlpha', 'btnBg', 'btnLink', 'frame', 'frameLink', 'headBg', 'bg', 'bgAlpha',
  'groupBg', 'groupAlpha', 'groupTint', 'tintLevel', 'chromeMode', 'chromeSeed', 'scheme',
  'activeBg', 'activeAlpha', 'activeFrame', 'activeFrameColor', 'activePulse',
  'activePulseText', 'activePulseBg', 'activePulseFrame', 'groupSat'];
// @feature windowMark
// Settings › Active window style: the window in focus (1.5.56)
COLOR_KEYS.push('awFrame', 'awHead', 'awBg', 'awBgAlpha', 'awShadow');
// @end

// how strong the group tint is at each of its five steps
const TINT = [0, 0.04, 0.06, 0.09, 0.13, 0.18];

// ---- colours shared by the panel and the Settings window ----

// Dark is the system's dark mode, or the Dark style picked in Settings (scheme 'dark'). Chrome's
// own Light / Dark switch (Customize Chrome) is not told to extensions: their pages only hear the
// system's mode, so a person with only Chrome set to Dark picks the Dark style.
const systemDark = () => matchMedia('(prefers-color-scheme: dark)').matches;
const isDark = (s = settings) => s.scheme === 'dark' || systemDark();
// the class the dark colours hang on (core/panel.css), for the panel and the Settings window
const applyScheme = (s = settings) => document.documentElement.classList.toggle('dark', s.scheme === 'dark');

// the four styles of Settings › Styles:
//   Default        your own colours left at Tabaton's defaults; in dark it takes Chrome's dark look
//   Follow Chrome  chromeMode 'default': Chrome's soft look, light or dark with the system
//   Dark           the same look, always dark (scheme 'dark')
//   Color          chromeMode 'seed': Chrome's look tinted by the colour in the box
// Anything else is a look of your own (chromeMode 'off' with your colours).
const LOOK_KEYS = ['panelBg', 'panelAlpha', 'btnBg', 'btnLink', 'frame', 'frameLink', 'headBg', 'bg', 'bgAlpha',
  'groupBg', 'groupAlpha', 'groupTint', 'tintLevel'];
const ownMode = (s) => !s.chromeMode || s.chromeMode === 'off';
const isDefaultLook = (s) => ownMode(s) && LOOK_KEYS.every((k) => s[k] === DEFAULT_SETTINGS[k]);
// the colours on screen are worked out, not the stored ones
const lookDerived = (s) => !ownMode(s) || (isDefaultLook(s) && isDark(s));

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
  if (!lookDerived(s)) return s;
  return { ...s, ...chromePalette(s.chromeMode === 'seed' ? s.chromeSeed : null, isDark(s)) };
}

// ---- the colours as the panel draws them (1.5.56: shared with the samples in Settings) ----

const isHex = (v) => /^#[0-9a-f]{6}$/i.test(v || '');
const inkOn = (hex) => (needsDarkText(hex) ? '#202124' : '#ffffff');

// the window boxes: header, frame, buttons, background; the panel's own tint
function windowVars(c) {
  return {
    '--head-bg': c.headBg || '',
    '--head-fg': c.headBg ? inkOn(c.headBg) : '',
    '--head-accent': c.headBg ? (needsDarkText(c.headBg) ? '#1a73e8' : '#d2e3fc') : '',
    '--win-frame': c.frameLink ? 'var(--head-bg, var(--hover))' : c.frame,
    '--btn-bg': c.btnLink ? 'var(--head-bg, var(--hover))' : c.btnBg,
    '--btn-fg': (c.btnLink ? c.headBg : c.btnBg) ? inkOn(c.btnLink ? c.headBg : c.btnBg) : '',
    '--win-bg': c.bgAlpha ? fade(c.bg, c.bgAlpha / 100) : 'transparent',
    '--panel-tint': c.panelAlpha ? fade(c.panelBg, c.panelAlpha / 100) : 'transparent'
  };
}

// the open tab (Settings › Active tab style): your colour at its opacity, or on its own a lighter
// shade where the window or panel has a colour and light grey on white; a frame; a pulse (the
// classes go on the body: the text, the background, the frame, or several; a background pulse set
// before 1.39, one Pulse box, carries on)
function activeTabVars(c, dark) {
  const a = Number.isFinite(Number(c.activeAlpha)) ? Math.min(100, Math.max(0, Number(c.activeAlpha))) / 100 : 1;
  const tinted = !dark && (c.bgAlpha > 0 || c.panelAlpha > 0);
  const frameColor = isHex(c.activeFrameColor) ? c.activeFrameColor : 'var(--accent)';
  return {
    vars: {
      '--active-bg': isHex(c.activeBg) ? fade(c.activeBg, a)
        : tinted ? `rgba(255, 255, 255, ${Math.round(60 * a) / 100})`
        : a !== 1 ? `color-mix(in srgb, var(--fg) ${Math.round(8 * a * 10) / 10}%, transparent)` : '',
      '--active-frame-w': c.activeFrame ? '1.5px' : '',
      '--active-frame': c.activeFrame ? frameColor : '',
      '--active-frame-c': frameColor
    },
    classes: {
      activepulse: c.activePulseBg != null ? !!c.activePulseBg : !!c.activePulse,
      pulsetext: !!c.activePulseText,
      pulseframe: !!c.activePulseFrame,
      activeframe: !!c.activeFrame
    }
  };
}

// Settings › Groups › Header saturation, 0–10: a group's colour from Chrome moved toward grey
// (10 is Chrome's own colour, 0 grey), for its header and its frame
const groupSatOf = (c) => (Number.isFinite(Number(c.groupSat)) && c.groupSat !== '' && c.groupSat != null
  ? Math.min(10, Math.max(0, Math.round(Number(c.groupSat)))) : 10);
function groupTone(hex, c) {
  const k = groupSatOf(c) / 10;
  if (k >= 1 || !isHex(hex)) return hex;
  const [h, sat, l] = hexToHsl(hex);
  return hslToHex(h, sat * k, l);
}

// @feature windowMark
// Settings › Active window style: the window in focus. Left empty, a frame of Chrome's blue mixed
// into the header colour, the header a little bluer, the window's own background; a shadow
// 0–5 (1.5.57: 1 is the 2 of 1.5.56, 2 by default; it spreads a little on every side, above and
// below too, and grows darker much faster than wider, so it never reaches the panel's edges)
// [blur all around px, its opacity, drop below px, its blur px, its opacity]
const AW_SHADOW = [null, [3, 0.12, 1, 3, 0.2], [4, 0.2, 1, 3, 0.28], [4, 0.3, 1, 4, 0.36], [5, 0.4, 1, 4, 0.46], [5, 0.52, 2, 5, 0.56]];
const awShadowOf = (c) => (Number.isFinite(Number(c.awShadow)) && c.awShadow !== '' && c.awShadow != null
  ? Math.min(5, Math.max(0, Math.round(Number(c.awShadow)))) : 2);
function activeWindowVars(c, dark) {
  const sh = AW_SHADOW[awShadowOf(c)];
  const k = dark ? 1.8 : 1;
  const a = (x) => Math.min(0.9, Math.round(x * k * 100) / 100);
  const alpha = Number(c.awBgAlpha) || 0;
  return {
    '--aw-frame': isHex(c.awFrame) ? c.awFrame : '',
    '--aw-head': isHex(c.awHead) ? c.awHead : '',
    '--aw-head-img': isHex(c.awHead) ? 'none' : '',
    '--aw-head-fg': isHex(c.awHead) ? inkOn(c.awHead) : '',
    '--aw-bg': alpha > 0 ? fade(isHex(c.awBg) ? c.awBg : (isHex(c.bg) ? c.bg : '#808080'), alpha / 100) : '',
    '--aw-shadow': sh ? `0 0 ${sh[0]}px rgba(0, 0, 0, ${a(sh[1])}), 0 ${sh[2]}px ${sh[3]}px rgba(0, 0, 0, ${a(sh[4])})` : 'none'
  };
}
// @end

// css variables put on an element: an empty value takes the variable off (the default shows)
function putVars(style, vars) {
  for (const [k, v] of Object.entries(vars)) (v ? style.setProperty(k, v) : style.removeProperty(k));
}
