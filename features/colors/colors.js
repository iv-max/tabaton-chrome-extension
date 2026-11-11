// Colours from Settings: which settings a colour style holds, the group tint's steps, Chrome's
// own look worked out for light or dark, and the colours in force right now. Used by the panel
// and by the Settings window.

// the settings a colour style holds: presets set them, the five style slots save and restore them
const COLOR_KEYS = ['panelBg', 'panelAlpha', 'btnBg', 'btnLink', 'frame', 'frameLink', 'headBg', 'bg', 'bgAlpha',
  'groupBg', 'groupAlpha', 'groupTint', 'tintLevel', 'chromeMode', 'chromeSeed', 'scheme',
  'activeBg', 'activeAlpha', 'activeFrame', 'activeFrameColor', 'activePulse',
  'activePulseText', 'activePulseBg', 'activePulseFrame'];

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
