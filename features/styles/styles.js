// Text styles: line height in percent, letter width and height, and what a style slot holds.
// Used by the panel and by the Settings window.

// line height in percent: 100% is the usual spacing (1.45 lines) for the letter height chosen,
// so lower letters bring the lines closer by themselves (versions up to 1.33 kept 1.45 itself)
const LH_BASE = 1.45, LINE_MIN = 70, LINE_MAX = 150, LINE_STEP = 5;
const clampPct = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(v)));
const linePctOf = (s) => {
  if (s && Number.isFinite(Number(s.linePct)) && s.linePct !== '' && s.linePct != null) return clampPct(Number(s.linePct), LINE_MIN, LINE_MAX);
  const old = Number(s && s.lineHeight);
  return Number.isFinite(old) && old > 0 ? clampPct(Math.round(old / LH_BASE * 20) * 5, LINE_MIN, LINE_MAX) : 100;
};
// letters squeezed sideways (50–100%) or made lower or taller (50–150%), in percent of their
// normal size (version 1.31 had a Condensed checkbox: on is 90% wide)
const LETTER_MIN = 50, LETTER_STEP = 5, LETTER_W_MAX = 100, LETTER_H_MAX = 150;
const letterPct = (v, fallback, hi) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== '' && v != null ? clampPct(n, LETTER_MIN, hi) : fallback;
};
const letterWidthOf = (s) => letterPct(s && s.letterWidth, s && s.condensed ? 90 : 100, LETTER_W_MAX);
const letterHeightOf = (s) => letterPct(s && s.letterHeight, 100, LETTER_H_MAX);
// the spacing of lines as a number of lines: 1.45 at 100%
const lineSpacing = (s) => LH_BASE * linePctOf(s) / 100;

// a style slot holds the colours, the sound view's look and the text: line height, letter width
// and height, and the text size (zoom)
const SLOT_KEYS = [...COLOR_KEYS, 'soundColor', 'showTime', 'bmBg', 'bmAlpha', 'linePct', 'letterWidth', 'letterHeight'];
