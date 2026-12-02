// The Settings window. Every change is saved at once; the panel beside it listens and redraws,
// so the result is visible while you choose.

// @feature styles
// a style slot holds the colours (wherever they are set: the Music page button, the bookmarks too),
// the sound view's look and the text: line height, letter width and height, and the text size
// (zoom); since 1.5.56 also the layout and the closed lists
const SLOT_KEYS = [...COLOR_KEYS, 'soundColor', 'showTime', 'bmBg', 'bmAlpha', 'linePct', 'letterWidth', 'letterHeight',
  'layout', 'closedView'];
const SLOTS = 5;
let slots = Array(SLOTS).fill(null);
// @end
let zoomNow = ZOOM_DEFAULT;

// @feature styles
const ICON_SAVE = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2.5h7.8L13.5 5.2V13a.5.5 0 0 1-.5.5H3a.5.5 0 0 1-.5-.5V3a.5.5 0 0 1 .5-.5z" ' +
  'fill="none" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/><path d="M5 2.5V6h5V2.5M5 13.5V9.5h6v4" fill="none" ' +
  'stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/></svg>';
const ICON_BRUSH = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M13.6 2.4 8.2 7.8" fill="none" stroke="currentColor" ' +
  'stroke-width="1.7" stroke-linecap="round"/><path d="M7.4 8.3c-1.4-.5-2.8.2-3.1 1.6-.3 1.2-.7 2-2.3 2.6 1.7.9 4.4.7 5.6-.6.9-.9.9-2.6-.2-3.6z" ' +
  'fill="currentColor"/></svg>';
// @end

// ---- saving ----

// one write at a time, the newest settings always win (sliders fire many times a second)
let writing = null, writeAgain = false;
function persist() {
  if (writing) { writeAgain = true; return; }
  writing = chrome.storage.local.set({ settings }).finally(() => {
    writing = null;
    if (writeAgain) { writeAgain = false; persist(); }
  });
}

// while a Chrome style is on, its colours are worked out, not stored; touching any colour turns
// the look into your own, starting from exactly what is on screen
function colourPatch(patch) {
  if (!lookDerived(settings)) return patch;
  const shown = colorsNow();
  const mine = {};
  for (const k of COLOR_KEYS) mine[k] = shown[k];
  return { ...mine, chromeMode: 'off', chromeSeed: settings.chromeSeed, scheme: settings.scheme, ...patch };
}

function save(patch, colour) {
  settings = { ...settings, ...(colour ? colourPatch(patch) : patch) };
  fill();
  persist();
  histNote(Object.keys(patch).sort().join());
}

// ---- back and forward: the last 20 changes of the look ----
// Every change of the look (a style button, a colour, a slider, a slot, the text) is a step. The
// arrows by the Styles heading walk back and forward through the steps, so a style pressed by
// accident costs one click on the back arrow and nothing has to ask "are you sure?". A slider or
// a colour box dragged about is one step, not a hundred. The steps live as long as Chrome runs.
const HIST_MAX = 20;
const HIST_KEYS = [...COLOR_KEYS, 'linePct', 'letterWidth', 'letterHeight', 'soundColor', 'bmBg', 'bmAlpha', 'layout', 'closedView'];
const hist = { list: [], at: -1, stamp: 0, key: '', join: 0, ready: false };
const histShot = () => ({ ...Object.fromEntries(HIST_KEYS.filter((k) => settings[k] !== undefined).map((k) => [k, settings[k]])), zoom: zoomNow });
// (the same look whatever order its settings are listed in: a stored look comes back reordered)
const histSame = (a, b) => !!a && !!b && Object.keys({ ...a, ...b }).every((k) => a[k] === b[k]);
// key: which control changed; the same control again within a moment is the same drag
function histNote(key = '') {
  if (!hist.ready) return;
  const shot = histShot();
  if (histSame(shot, hist.list[hist.at])) return;
  const now = Date.now();
  const sameDrag = (!!key && key === hist.key && now - hist.stamp < 700) || now < hist.join;
  hist.key = key;
  // a drag replaces its own last step, unless that would lose where it started
  if (sameDrag && hist.at > 0 && hist.at === hist.list.length - 1) hist.list[hist.at] = shot;
  else {
    hist.list = [...hist.list.slice(0, hist.at + 1), shot].slice(-(HIST_MAX + 1));
    hist.at = hist.list.length - 1;
  }
  hist.stamp = now;
  histSaved();
}
function histSaved() {
  chrome.storage.session.set({ styleHistory: { list: hist.list, at: hist.at } }).catch(() => {});
  $('histBack').disabled = hist.at <= 0;
  $('histFwd').disabled = hist.at >= hist.list.length - 1;
}
function histGo(d) {
  const to = hist.at + d;
  if (to < 0 || to >= hist.list.length) return;
  hist.at = to;
  hist.stamp = 0;
  hist.key = '';
  const { zoom, ...look } = hist.list[to];
  settings = { ...settings, ...look };
  if (zoom && zoom !== zoomNow) { zoomNow = zoom; chrome.storage.local.set({ zoom }); }
  fill();
  persist();
  histSaved();
}
$('histBack').onclick = () => histGo(-1);
$('histFwd').onclick = () => histGo(1);
// the steps kept from before this window opened carry on, as long as they end at today's look
async function histStart() {
  const { styleHistory } = await chrome.storage.session.get('styleHistory');
  const kept = styleHistory && Array.isArray(styleHistory.list) ? styleHistory : null;
  const shot = histShot();
  if (kept && histSame(kept.list[kept.at], shot)) { hist.list = kept.list; hist.at = kept.at; }
  else if (kept && kept.list.length) { hist.list = [...kept.list.slice(0, kept.at + 1), shot].slice(-(HIST_MAX + 1)); hist.at = hist.list.length - 1; }
  else { hist.list = [shot]; hist.at = 0; }
  hist.ready = true;
  histSaved();
}

const pick = (s) => Object.fromEntries(COLOR_KEYS.map((k) => [k, s[k]]));
// the Chrome colour only matters while "Chrome current" is the style
const sameKey = (k, a, b) => a[k] === b[k] || (k === 'chromeSeed' && a.chromeMode !== 'seed' && b.chromeMode !== 'seed');
const sameColours = (a, b) => COLOR_KEYS.every((k) => sameKey(k, a, b));
// @feature styles
// a slot keeps colours and text together; a slot saved by an older version holds only colours,
// so only what it holds is compared and put back
const pickSlot = (s) => ({ ...Object.fromEntries(SLOT_KEYS.map((k) => [k, s[k]])), zoom: zoomNow });
const sameSlot = (slot, s) => Object.keys(slot).every((k) => (k === 'zoom' ? slot.zoom === zoomNow
  : k === 'condensed' ? letterWidthOf(slot) === letterWidthOf(s)
  : k === 'lineHeight' ? linePctOf(slot) === linePctOf(s) : sameKey(k, slot, s)));
// @end

// ---- showing the current state ----

const themeVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const hexOr = (v, name) => (/^#[0-9a-f]{6}$/i.test(v || '') ? v : (/^#[0-9a-f]{6}$/i.test(themeVar(name)) ? themeVar(name) : '#808080'));

// the counter sample; memory adds "0.3G" to it when it is part of the build
let memSample = () => '';
// @feature memory
memSample = (s) => (s.showMem ? '0.3G' : '');
// @end

function fill() {
  const s = settings;
  const c = colorsNow();
  $('setLang').value = TABATON_LANGS[s.lang] ? s.lang : '';
  // @feature layouts
  for (const b of document.querySelectorAll('[data-layout]')) {
    b.setAttribute('aria-checked', String(b.dataset.layout === s.layout));
  }
  // @end
  // @feature closedView
  for (const b of document.querySelectorAll('[data-closed]')) {
    b.setAttribute('aria-checked', String(b.dataset.closed === s.closedView));
  }
  // @end
  // @feature playingTabsPlus
  $('setSoundColor').value = hexOr(s.soundColor, '--accent');
  for (const m of document.querySelectorAll('.setpic.music')) m.style.color = $('setSoundColor').value;   // the ♪ under "i", in its colour
  // @end
  // @feature styles
  $('setFontVal').textContent = String(zoomNow);
  $('setFontDown').disabled = zoomNow <= ZOOM_MIN;
  $('setFontUp').disabled = zoomNow >= ZOOM_MAX;
  const lp = linePctOf(s);
  $('setLhVal').textContent = lp + '%';
  $('setLhDown').disabled = lp <= LINE_MIN;
  $('setLhUp').disabled = lp >= LINE_MAX;
  const lw = letterWidthOf(s), lhs = letterHeightOf(s);
  $('setLwVal').textContent = lw + '%';
  $('setLwDown').disabled = lw <= LETTER_MIN;
  $('setLwUp').disabled = lw >= LETTER_W_MAX;
  $('setLhsVal').textContent = lhs + '%';
  $('setLhsDown').disabled = lhs <= LETTER_MIN;
  $('setLhsUp').disabled = lhs >= LETTER_H_MAX;
  // @end
  // @feature playingTabs
  $('setSoundHints').checked = s.soundHints !== false;
  // @end
  // @feature videoButton
  $('setFullButton').checked = s.fullButton !== false;
  // @feature windowMark
  $('setWinNumIcon').checked = s.winNumIcon !== false;
  // @end
  // @end
  // @feature playingTabsPlus
  $('setShowTime').checked = !!s.showTime;
  $('setShowPlayer').checked = s.soundShowPlayer !== false;
  $('setShowVolume').checked = s.soundShowVolume !== false;
  $('setShowDucker').checked = !!s.soundShowDucker;
  // @end
  for (const r of document.querySelectorAll('input[name=homeView]')) r.checked = r.value === (s.homeView || 'tabs');
  $('setRememberView').checked = !!s.rememberView;
  // @feature zoom
  $('setZoomButton').checked = s.zoomButton !== false;
  // @end
  // @feature bookmarks
  $('setBmButton').checked = s.bmButton !== false;
  $('setBmBg').value = hexOr(s.bmBg, '--bm-base');
  const bmA = Number.isFinite(Number(s.bmAlpha)) ? Number(s.bmAlpha) : 100;
  $('setBmAlpha').value = String(bmA);
  $('setBmAlphaVal').textContent = bmA + '%';
  // @end
  // @feature backup
  $('setBackup').checked = !!s.backupOn;
  $('setBackupEvery').value = String(s.backupEvery);
  $('setBackupToday').value = String(s.backupToday);
  $('setBackupDays').value = String(s.backupDays);
  $('setBackupPerDay').value = String(s.backupPerDay);
  // @end
  $('setPreviews').checked = s.previews;
  $('setPreviewCount').value = String(s.previewCount);
  $('setPreviewCount').disabled = !s.previews;
  // @feature idleRun
  // Fun mode and button: off, there is no Fun mode at all (no wand, nothing starts by itself)
  $('setFunButtons').checked = s.funButtons !== false;
  $('setIdleRun').checked = s.idleRun !== false;
  $('setIdleRun').disabled = s.funButtons === false;
  $('setIdleRunSec').value = String(s.idleRunSec >= 1 ? s.idleRunSec : (s.idleRunMin || 3) * 60);
  $('setIdleRunSec').disabled = s.idleRun === false || s.funButtons === false;
  // @end
  // @feature funActs
  $('setFunActEvery').value = String(Math.min(30, Math.max(1, Number(s.funActEvery) || 3)));
  $('setFunActEvery').disabled = s.idleRun === false || s.funButtons === false;
  // @end
  // @feature iconScroll
  $('setIconScroll').checked = s.iconScroll !== false;
  $('setIconScrollSpeed').value = String(s.iconScrollSpeed || 2);
  $('setIconScrollSpeed').disabled = s.iconScroll === false;
  $('setIconZoom').checked = s.iconZoom !== false;
  $('setIconZoom').disabled = s.iconScroll === false;
  $('setIconPace').checked = s.iconPace !== false;
  $('setIconPace').disabled = s.iconScroll === false;
  // @end
  $('setGroups').checked = s.showGroups;
  $('setTabs').checked = s.showTabs;
  // @feature memory
  $('setMem').checked = s.showMem;
  // @end
  const sample = [counterBase([2, 16]), memSample(s)].filter(Boolean).join('/');
  $('setSample').textContent = sample || 'nothing';
  $('setSample').classList.toggle('none', !sample);
  // @feature memory
  $('setAlert').checked = s.memAlert;
  $('setAlertMb').value = String(s.memAlertMb);
  $('setAlertMb').disabled = !s.memAlert;
  $('setAlertSample').textContent = fmtMem(s.memAlertMb * 1048576);
  $('setAlertSample').classList.toggle('alarm', s.memAlert);
  // @end

  applyScheme(s);
  const preset = s.chromeMode === 'seed' ? 'preSeed' : s.chromeMode === 'default' ? (s.scheme === 'dark' ? 'preDark' : 'preChrome')
    : s.scheme !== 'dark' && sameColours(s, { ...s, ...pick(DEFAULT_SETTINGS), chromeSeed: s.chromeSeed }) ? 'preDefault' : '';
  for (const id of ['preDefault', 'preChrome', 'preDark', 'preSeed']) {
    $(id).classList.toggle('on', id === preset);
    $(id).setAttribute('aria-pressed', String(id === preset));
  }
  // Color is picked together with its colour box
  $('seedWrap').classList.toggle('on', preset === 'preSeed');
  $('setSeed').value = hexOr(s.chromeSeed, '--accent');

  $('setPanelBg').value = hexOr(c.panelBg, '--bg');
  $('setPanelAlpha').value = String(c.panelAlpha);
  $('setPanelAlphaVal').textContent = c.panelAlpha + '%';
  $('setBtnLink').checked = c.btnLink;
  $('setBtnBg').value = hexOr(c.btnLink ? c.headBg : c.btnBg, c.btnLink ? '--hover' : '--btn');
  $('setBtnBg').disabled = c.btnLink;
  $('setFrameLink').checked = c.frameLink;
  $('setFrame').value = hexOr(c.frameLink ? c.headBg : c.frame, c.frameLink ? '--hover' : '--wframe');
  $('setFrame').disabled = c.frameLink;
  $('setHead').value = hexOr(c.headBg, '--hover');
  $('setBg').value = hexOr(c.bg, '--bg');
  $('setBgAlpha').value = String(c.bgAlpha);
  $('setBgAlphaVal').textContent = c.bgAlpha + '%';
  $('setGroupBg').value = hexOr(c.groupBg, '--bg');
  $('setGroupBg').disabled = c.groupTint;
  $('setGroupReset').disabled = c.groupTint;
  $('setTint').checked = c.groupTint;
  $('setTintLevel').value = String(c.tintLevel);
  $('setTintLevel').disabled = !c.groupTint;
  $('setTintLevelVal').textContent = String(c.tintLevel);
  const gs = groupSatOf(c);
  $('setGroupSat').value = String(gs);
  $('setGroupSatVal').textContent = String(gs);
  // @feature windowMark
  // the window in focus: left empty, the boxes show the colours worked out for it
  const accent = hexOr('', '--accent'), head = hexOr(c.headBg, '--hover');
  $('setAwFrame').value = isHex(c.awFrame) ? c.awFrame : mixHex(accent, head, 0.4);
  $('setAwHead').value = isHex(c.awHead) ? c.awHead : mixHex(accent, head, 0.12);
  $('setAwBg').value = isHex(c.awBg) ? c.awBg : hexOr(c.bg, '--bg');
  const awa = Math.min(100, Math.max(0, Number(c.awBgAlpha) || 0));
  $('setAwBgAlpha').value = String(awa);
  $('setAwBgAlphaVal').textContent = awa + '%';
  $('setAwShadow').value = String(awShadowOf(c));
  $('setAwShadowVal').textContent = String(awShadowOf(c));
  // @end
  $('setGroupAlpha').value = String(c.groupAlpha);
  $('setGroupAlphaVal').textContent = c.groupAlpha + '%';
  const aa = Number.isFinite(Number(c.activeAlpha)) ? Number(c.activeAlpha) : 100;
  $('setActiveBg').value = hexOr(c.activeBg, '--hover');
  $('setActiveAlpha').value = String(aa);
  $('setActiveAlphaVal').textContent = aa + '%';
  $('setActiveFrame').checked = !!c.activeFrame;
  $('setActiveFrameColor').value = hexOr(c.activeFrameColor, '--accent');
  $('setPulseText').checked = !!c.activePulseText;
  $('setPulseBg').checked = c.activePulseBg != null ? !!c.activePulseBg : !!c.activePulse;
  $('setPulseFrame').checked = !!c.activePulseFrame;
  for (const r of document.querySelectorAll('input[type=range]')) paintRange(r);
  paintSamples(c);
  // @feature styles
  fillSlots();
  // @end
}

// a colour between two others: share of a, the rest b
function mixHex(a, b, share) {
  const x = parseInt(a.slice(1), 16), y = parseInt(b.slice(1), 16);
  return '#' + [16, 8, 0].map((sh) => Math.round(((x >> sh) & 255) * share + ((y >> sh) & 255) * (1 - share))
    .toString(16).padStart(2, '0')).join('');
}

// 1.5.56: the headings of Window style, Active window style and Active tab style are drawn as what
// they set, with the colours the panel works out (colors.js)
function paintSamples(c) {
  const dark = isDark(settings);
  putVars($('sampleWin').style, windowVars(c));
  // @feature windowMark
  putVars($('sampleAwin').style, { ...windowVars(c), ...activeWindowVars(c, dark) });
  // @end
  const at = activeTabVars(c, dark);
  putVars($('sampleTab').style, at.vars);
  waveSample();
  for (const [k, on] of Object.entries(at.classes)) document.body.classList.toggle(k, on);
}

// 1.5.57: the sample's name split into letters, as the panel does with the open tab's name, so its
// text pulse is the same wave running along the letters (not the whole name growing)
function waveSample() {
  const name = document.querySelector('#sampleTab .tname');
  if (!name || name.classList.contains('wave') || !name.textContent) return;
  const chars = [...name.textContent];
  name.textContent = '';
  chars.forEach((ch, i) => {
    const sp = document.createElement('span');
    sp.className = 'wl';
    sp.textContent = ch;
    sp.style.setProperty('--i', String(i));
    name.append(sp);
  });
  name.classList.add('wave');
}

// the thin sliders are filled up to their knob
function paintRange(r) {
  const lo = Number(r.min || 0), hi = Number(r.max || 100);
  r.style.setProperty('--p', ((Number(r.value) - lo) / (hi - lo) * 100) + '%');
}
document.addEventListener('input', (e) => { if (e.target.matches && e.target.matches('input[type=range]')) paintRange(e.target); });

// a slider with no word beside it says what it is over the pointer: "Opacity 40%"
const tipFloat = el('div', 'tipfloat');
tipFloat.hidden = true;
document.body.append(tipFloat);
function showTip(e, r) {
  const words = r.dataset.tip;
  tipFloat.textContent = words.split(':')[0] + ' ' + r.value + '%';
  tipFloat.title = words;
  tipFloat.style.left = e.clientX + 'px';
  tipFloat.style.top = e.clientY + 'px';
  tipFloat.hidden = false;
}
for (const r of document.querySelectorAll('input[data-tip]')) {
  r.addEventListener('pointermove', (e) => showTip(e, r));
  r.addEventListener('input', () => { if (!tipFloat.hidden) tipFloat.textContent = r.dataset.tip.split(':')[0] + ' ' + r.value + '%'; });
  r.addEventListener('pointerleave', () => { tipFloat.hidden = true; });
}

// @feature styles
// five style slots: the disk saves the style you have now (colours and text), the brush puts it
// back; "Slot 1"… on top is light blue while the slot holds a style, faded while it is empty
function fillSlots() {
  const box = $('slots');
  box.replaceChildren();
  slots.forEach((slot, i) => {
    const n = i + 1;
    const cell = el('div', 'slot' + (slot ? ' saved' : ' empty') + (slot && sameSlot(slot, settings) ? ' current' : ''));
    const saveBtn = el('button', 'slotsave');
    saveBtn.type = 'button';
    saveBtn.innerHTML = ICON_SAVE;
    saveBtn.title = slot ? tx('settings_replace_style_with_the_style_you', n) : tx('settings_save_the_style_you_have_now', n);
    saveBtn.setAttribute('aria-label', saveBtn.title);
    saveBtn.onclick = () => saveSlot(i);
    const useBtn = el('button', 'slotuse');
    useBtn.type = 'button';
    useBtn.innerHTML = ICON_BRUSH;
    useBtn.title = slot ? tx('settings_apply_style', n) : tx('settings_style_is_empty', n);
    useBtn.setAttribute('aria-label', useBtn.title);
    useBtn.disabled = !slot;
    useBtn.onclick = () => useSlot(i);
    cell.append(el('span', 'slotname', tx('settings_slot_n', n)), saveBtn, useBtn);
    box.append(cell);
  });
}

async function saveSlot(i) {
  const n = i + 1;
  // an empty slot is simply filled; a slot that holds a style asks, since the arrows cannot bring
  // a replaced slot back
  if (slots[i] && !(await ask(tx('settings_replace_style_with_the_style_you_2', n), { ok: tx('settings_replace') }))) return;
  slots[i] = pickSlot(settings);
  await chrome.storage.local.set({ styleSlots: slots });
  fillSlots();
  note(tx('settings_saved_as_style', n));
}

function useSlot(i) {
  const slot = slots[i];
  if (!slot) return;
  const { zoom, condensed, lineHeight, ...rest } = slot;
  // a slot saved by version 1.31 knows only "condensed", one saved up to 1.33 the line height as 1.45
  if (condensed != null && rest.letterWidth == null) rest.letterWidth = condensed ? 90 : 100;
  if (lineHeight != null && rest.linePct == null) rest.linePct = linePctOf({ lineHeight });
  // one step for the whole slot, its text size included
  hist.key = '';
  save(rest);
  hist.key = '';
  hist.join = Date.now() + 700;
  if (zoom) setFontSize(zoom);
}

// @end
// a style replaces your colours at once; the back arrow by the heading brings them back
function preset(id, patch) {
  hist.key = '';
  save(patch);
  hist.key = '';
}

// ---- controls ----

// @feature layouts
for (const b of document.querySelectorAll('[data-layout]')) b.onclick = () => save({ layout: b.dataset.layout });
// @end
// @feature closedView
for (const b of document.querySelectorAll('[data-closed]')) b.onclick = () => save({ closedView: b.dataset.closed });
// @end

// @feature styles
// ---- text: size (the panel's A− / A+), line height, narrow letters ----
function setFontSize(z) {
  zoomNow = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z)));
  chrome.storage.local.set({ zoom: zoomNow });
  fill();
}
$('setFontDown').onclick = () => setFontSize(zoomNow - 1);
$('setFontUp').onclick = () => setFontSize(zoomNow + 1);
$('setFontReset').onclick = () => setFontSize(ZOOM_DEFAULT);
const stepLh = (d) => save({ linePct: clampPct(linePctOf(settings) + d, LINE_MIN, LINE_MAX) });
$('setLhDown').onclick = () => stepLh(-LINE_STEP);
$('setLhUp').onclick = () => stepLh(LINE_STEP);
$('setLhReset').onclick = () => save({ linePct: 100 });
const stepLetters = (key, now, d) => save({ [key]: clampPct(now + d, LETTER_MIN, key === 'letterWidth' ? LETTER_W_MAX : LETTER_H_MAX) });
$('setLwDown').onclick = () => stepLetters('letterWidth', letterWidthOf(settings), -LETTER_STEP);
$('setLwUp').onclick = () => stepLetters('letterWidth', letterWidthOf(settings), LETTER_STEP);
$('setLwReset').onclick = () => save({ letterWidth: 100 });
$('setLhsDown').onclick = () => stepLetters('letterHeight', letterHeightOf(settings), -LETTER_STEP);
$('setLhsUp').onclick = () => stepLetters('letterHeight', letterHeightOf(settings), LETTER_STEP);
$('setLhsReset').onclick = () => save({ letterHeight: 100 });
// @end

// @feature playingTabs
// ---- the sound menu ----
$('setSoundHints').onchange = (e) => save({ soundHints: e.target.checked });
// @end
// @feature videoButton
$('setFullButton').onchange = (e) => save({ fullButton: e.target.checked });
// @feature windowMark
$('setWinNumIcon').onchange = (e) => save({ winNumIcon: e.target.checked });
// @end
// @end
// @feature playingTabsPlus
$('setSoundColor').oninput = (e) => {
  for (const m of document.querySelectorAll('.setpic.music')) m.style.color = e.target.value;
  save({ soundColor: e.target.value });
};
$('setSoundReset').onclick = () => save({ soundColor: DEFAULT_SETTINGS.soundColor });
$('setShowTime').onchange = (e) => save({ showTime: e.target.checked });
$('setShowPlayer').onchange = (e) => save({ soundShowPlayer: e.target.checked });
$('setShowVolume').onchange = (e) => save({ soundShowVolume: e.target.checked });
$('setShowDucker').onchange = (e) => save({ soundShowDucker: e.target.checked });
// @end

// ---- the view the panel opens on, and the magnifier ----
for (const r of document.querySelectorAll('input[name=homeView]')) r.onchange = () => { if (r.checked) save({ homeView: r.value }); };
$('setRememberView').onchange = (e) => save({ rememberView: e.target.checked });
// @feature zoom
$('setZoomButton').onchange = (e) => save({ zoomButton: e.target.checked });
// @end

// @feature bookmarks
// ---- bookmarks ----
$('setBmButton').onchange = (e) => save({ bmButton: e.target.checked });
$('setBmBg').oninput = (e) => save({ bmBg: e.target.value, bmAlpha: Number(settings.bmAlpha) || 100 });
$('setBmAlpha').oninput = (e) => save({ bmAlpha: Number(e.target.value) });
$('setBmReset').onclick = () => save({ bmBg: '', bmAlpha: DEFAULT_SETTINGS.bmAlpha });
// @end

// ---- the language: Chrome's, or one of Tabaton's own (each named in itself); the words are read
// when a page starts, so this window and the panel start again in it ----
for (const [code, name] of Object.entries(TABATON_LANGS)) {
  const o = el('option', null, name);
  o.value = code;
  $('setLang').append(o);
}
$('setLang').onchange = (e) => {
  const lang = e.target.value;
  try { lang ? localStorage.setItem('tabatonLang', lang) : localStorage.removeItem('tabatonLang'); } catch (err) { /* kept in the settings */ }
  save({ lang });
  setTimeout(() => location.reload(), 150);
};

// which Tabaton this is, at the very bottom
$('setVersion').textContent = tx('settings_version', chrome.runtime.getManifest().version);

// @feature backup
// ---- automatic backup: saving files needs a permission, asked for when it is switched on ----
const backupPerms = { permissions: ['downloads', 'downloads.ui'] };
async function allowFiles() {
  if (await chrome.permissions.contains({ permissions: ['downloads'] })) return true;
  glue.asking = true;
  try { return await chrome.permissions.request(backupPerms).catch(() => false); }
  finally { setTimeout(() => { glue.asking = false; }, 500); }
}
// the folder chosen for backups (its handle in IndexedDB, 'tabaton' › 'kv' › 'backupDir', where
// the background reads it); none chosen: Downloads/Tabaton
function backupDb() {
  return new Promise((done, fail) => {
    const req = indexedDB.open('tabaton', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => done(req.result);
    req.onerror = () => fail(req.error);
  });
}
async function backupDirKv(value) {
  const db = await backupDb();
  try {
    return await new Promise((done, fail) => {
      const t = db.transaction('kv', value === undefined ? 'readonly' : 'readwrite');
      const r = value === undefined ? t.objectStore('kv').get('backupDir') : t.objectStore('kv').put(value, 'backupDir');
      r.onsuccess = () => done(value === undefined ? r.result || null : value);
      r.onerror = () => fail(r.error);
    });
  } finally { db.close(); }
}
const backupDirGet = () => backupDirKv().catch(() => null);
let backupDirNow = null;
async function showBackupDir() {
  backupDirNow = await backupDirGet();
  const allowed = !backupDirNow || (await backupDirNow.queryPermission({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted';
  $('setBackupWhere').textContent = backupDirNow ? backupDirNow.name : 'Downloads/' + (settings.backupFolder || 'Tabaton');
  $('setBackupPick').textContent = allowed ? tx('backup_choose_folder') : tx('backup_allow_access');
  $('setBackupPick').dataset.access = allowed ? '' : '1';
}
// 1.5.57: Chrome puts its folder and file dialogs in the middle of the window that asks; Settings
// stand at the side of the screen, so the dialog's buttons fell past its edge. For the dialog the
// window moves to the middle of the screen, and goes back to its place when the dialog closes.
async function inMiddle(ask) {
  glue.asking = true;
  glue.busy = true;
  const me = glue.me ? await chrome.windows.get(glue.me).catch(() => null) : null;
  try {
    if (me) {
      const sx = screen.availLeft || 0, sy = screen.availTop || 0;
      const left = Math.round(sx + (screen.availWidth - me.width) / 2);
      const top = Math.round(sy + Math.max(0, (screen.availHeight - me.height) / 2));
      await chrome.windows.update(me.id, { left, top }).catch(() => {});
    }
    return await ask();
  } finally {
    if (me) await chrome.windows.update(me.id, { left: me.left, top: me.top }).catch(() => {});
    setTimeout(() => { glue.asking = false; glue.busy = false; if (glue.me) placeSoon(); }, 500);
  }
}
$('setBackupPick').onclick = async () => {
  // the folder chosen before only needs its access allowed again
  if (backupDirNow && $('setBackupPick').dataset.access) {
    const ok = (await backupDirNow.requestPermission({ mode: 'readwrite' }).catch(() => 'denied')) === 'granted';
    await showBackupDir();
    if (ok) { await send({ type: 'backupNow' }).catch(() => {}); showBackupStatus(); }
    return;
  }
  if (typeof showDirectoryPicker !== 'function') { note(tx('backup_could_not_save_in_the_folder')); return; }
  let dir;
  try { dir = await inMiddle(() => showDirectoryPicker({ id: 'tabaton-backup', mode: 'readwrite' })); }
  catch (e) { return; }   // the picker was closed
  await backupDirKv(dir);
  // (the background schedules itself again on a settings change)
  save({ backupDirName: dir.name });
  await showBackupDir();
  if (settings.backupOn) await send({ type: 'backupNow' }).catch(() => {});
  showBackupStatus();
};
showBackupDir();
$('setBackup').onchange = async (e) => {
  const on = e.target.checked;
  if (on && !backupDirNow && !(await allowFiles())) {
    e.target.checked = false;
    note(tx('settings_without_permission_to_save_files_the'));
    return;
  }
  save({ backupOn: on });
  setTimeout(showBackupStatus, 300);
};
// 1.5.56: no more digits than the largest number takes (typed or pasted), cut while typing
const numberSetting = (id, key, lo, hi, what) => {
  const digits = String(hi).length;
  $(id).oninput = (e) => { const v = e.target.value; if (v.length > digits) e.target.value = v.slice(0, digits); };
  $(id).onchange = (e) => {
    const n = Math.round(Number(e.target.value));
    if (!Number.isFinite(n) || n < lo || n > hi) {
      note(tx('settings_enter_a_number_from_to', what, lo, hi));
      e.target.value = String(settings[key]);
      return;
    }
    save({ [key]: n });
  };
};
numberSetting('setBackupEvery', 'backupEvery', 1, 3000, tx('settings_minutes_between_backups'));
numberSetting('setBackupToday', 'backupToday', 1, 300, tx('settings_files_kept_today'));
numberSetting('setBackupDays', 'backupDays', 1, 999, tx('settings_days_of_backups'));
numberSetting('setBackupPerDay', 'backupPerDay', 1, 300, tx('settings_files_per_earlier_day'));
$('setBackupNow').onclick = async () => {
  if (!backupDirNow && !(await allowFiles())) { note(tx('settings_without_permission_to_save_files_no')); return; }
  try {
    await send({ type: 'backupNow' });
    note(tx('settings_backup_saved'));
  } catch (e) { note(e.message || String(e)); }
  showBackupStatus();
};
// a folder chosen by hand: Chrome cannot open it in Finder / Explorer (it never learns where the
// folder is), so the files are shown in a file dialog opened in that folder (1.5.57); the backups
// in Downloads are shown in their folder by Chrome
$('setBackupShow').onclick = async () => {
  if (backupDirNow && typeof showOpenFilePicker === 'function') {
    try { await inMiddle(() => showOpenFilePicker({ startIn: backupDirNow, types: [{ description: 'Tabaton backup', accept: { 'application/json': ['.json'] } }] })); }
    catch (e) { if (e && e.name !== 'AbortError') note(tx('backup_chrome_cannot_open_the_chosen_folder', backupDirNow.name)); }
    return;
  }
  send({ type: 'backupShow' }).catch((e) => note(e.message || String(e)));
};
async function showBackupStatus() {
  let st;
  try { st = await send({ type: 'backupStatus' }); } catch (e) { return; }
  const where = st.dir || 'Downloads/' + st.folder;
  const last = st.last ? tx('settings_last_saved', new Date(st.last).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })) : tx('settings_nothing_saved_yet');
  // 1.5.56: how much the files take, always in megabytes with one decimal (300 KB is 0.3 MB)
  const mb = (Math.round((st.bytes || 0) / 104857.6) / 10).toLocaleString([], { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  $('setBackupStatus').textContent = txp('settings_backup_status', st.kept, st.on ? tx('settings_on') : tx('settings_off'), where, last) +
    ' · ' + tx('backup_size_mb', mb) +
    (st.problem ? ' · ' + (st.problem === 'access' ? tx('backup_allow_access_to_the_folder_first') : st.problem === 'asked' ? tx('backup_chrome_asks_where_to_save') : tx('backup_the_file_was_not_saved')) : '');
  $('setBackupShow').disabled = !st.canShow;
}
showBackupStatus();
// @end
$('setPreviews').onchange = (e) => save({ previews: e.target.checked });
$('setPreviewCount').onchange = (e) => save({ previewCount: Number(e.target.value) });
// @feature idleRun
$('setFunButtons').onchange = (e) => save({ funButtons: e.target.checked });
$('setIdleRun').onchange = (e) => save({ idleRun: e.target.checked });
$('setIdleRunSec').onchange = (e) => {
  const v = Math.round(Math.min(600, Math.max(1, Number(e.target.value) || 180)));
  e.target.value = String(v);
  save({ idleRunSec: v });
};
// @end
// @feature funActs
$('setFunActEvery').onchange = (e) => {
  const v = Math.round(Math.min(30, Math.max(1, Number(e.target.value) || 3)));
  e.target.value = String(v);
  save({ funActEvery: v });
};
// @end
// @feature iconScroll
$('setIconScroll').onchange = (e) => save({ iconScroll: e.target.checked });
$('setIconScrollSpeed').onchange = (e) => save({ iconScrollSpeed: Number(e.target.value) });
$('setIconZoom').onchange = (e) => save({ iconZoom: e.target.checked });
$('setIconPace').onchange = (e) => save({ iconPace: e.target.checked });
// @end
$('setGroups').onchange = (e) => save({ showGroups: e.target.checked });
$('setTabs').onchange = (e) => save({ showTabs: e.target.checked });
// @feature memory
$('setMem').onchange = (e) => save({ showMem: e.target.checked });
$('setAlert').onchange = (e) => save({ memAlert: e.target.checked });
$('setAlertMb').onchange = (e) => {
  const mb = Math.round(Number(e.target.value));
  if (!Number.isFinite(mb) || mb < 50 || mb > 16000) {
    note(tx('settings_enter_a_number_of_megabytes_between'));
    e.target.value = String(settings.memAlertMb);
    return;
  }
  save({ memAlertMb: mb });
};
// @end

$('preDefault').onclick = () => preset('preDefault', { ...pick(DEFAULT_SETTINGS), chromeSeed: settings.chromeSeed });
$('preChrome').onclick = () => preset('preChrome', { chromeMode: 'default', scheme: 'auto' });
$('preDark').onclick = () => preset('preDark', { chromeMode: 'default', scheme: 'dark' });
$('preSeed').onclick = () => preset('preSeed', { chromeMode: 'seed', scheme: 'auto', chromeSeed: $('setSeed').value });
// picking a colour in the box is picking the Color style
$('setSeed').oninput = (e) => save({ chromeMode: 'seed', scheme: 'auto', chromeSeed: e.target.value });

$('setPanelBg').oninput = (e) => save({ panelBg: e.target.value, panelAlpha: colorsNow().panelAlpha || 15 }, true);
$('setPanelAlpha').oninput = (e) => save({ panelAlpha: Number(e.target.value) }, true);
$('setPanelReset').onclick = () => save({ panelBg: DEFAULT_SETTINGS.panelBg, panelAlpha: 0 }, true);
$('setBtnBg').oninput = (e) => save({ btnBg: e.target.value, btnLink: false }, true);
$('setBtnReset').onclick = () => save({ btnBg: '', btnLink: false }, true);
$('setBtnLink').onchange = (e) => save({ btnLink: e.target.checked }, true);
$('setFrame').oninput = (e) => save({ frame: e.target.value, frameLink: false }, true);
$('setFrameReset').onclick = () => save({ frame: '', frameLink: false }, true);
$('setFrameLink').onchange = (e) => save({ frameLink: e.target.checked }, true);
$('setHead').oninput = (e) => save({ headBg: e.target.value }, true);
$('setHeadReset').onclick = () => save({ headBg: '' }, true);
$('setBg').oninput = (e) => save({ bg: e.target.value, bgAlpha: colorsNow().bgAlpha || 15 }, true);
$('setBgAlpha').oninput = (e) => save({ bgAlpha: Number(e.target.value) }, true);
$('setBgReset').onclick = () => save({ bg: DEFAULT_SETTINGS.bg, bgAlpha: 0 }, true);
// a group background is there to cover the window's: picking one makes it solid
$('setGroupBg').oninput = (e) => save({ groupBg: e.target.value, groupAlpha: colorsNow().groupAlpha || 100 }, true);
$('setGroupReset').onclick = () => save({ groupBg: '', groupAlpha: 0 }, true);
$('setTint').onchange = (e) => save({ groupTint: e.target.checked }, true);
$('setTintLevel').oninput = (e) => save({ tintLevel: Number(e.target.value) }, true);
$('setGroupAlpha').oninput = (e) => save({ groupAlpha: Number(e.target.value) }, true);
// 1.5.56: how much of Chrome's colour a group's header and frame keep (a Chrome style stays on)
$('setGroupSat').oninput = (e) => save({ groupSat: Number(e.target.value) });
// @feature windowMark
// the window in focus: frame, header, background, shadow (a Chrome style stays on)
$('setAwFrame').oninput = (e) => save({ awFrame: e.target.value });
$('setAwFrameReset').onclick = () => save({ awFrame: '' });
$('setAwHead').oninput = (e) => save({ awHead: e.target.value });
$('setAwHeadReset').onclick = () => save({ awHead: '' });
$('setAwBg').oninput = (e) => save({ awBg: e.target.value, awBgAlpha: Number(settings.awBgAlpha) || 15 });
$('setAwBgAlpha').oninput = (e) => save({ awBgAlpha: Number(e.target.value) });
$('setAwBgReset').onclick = () => save({ awBg: '', awBgAlpha: 0 });
$('setAwShadow').oninput = (e) => save({ awShadow: Number(e.target.value) });
// @end
// the open tab: its background, a frame and a pulse
$('setActiveBg').oninput = (e) => save({ activeBg: e.target.value, activeAlpha: Number(colorsNow().activeAlpha) || 100 }, true);
$('setActiveAlpha').oninput = (e) => save({ activeAlpha: Number(e.target.value) }, true);
$('setActiveBgReset').onclick = () => save({ activeBg: '', activeAlpha: 100 }, true);
$('setActiveFrame').onchange = (e) => save({ activeFrame: e.target.checked }, true);
$('setActiveFrameColor').oninput = (e) => save({ activeFrameColor: e.target.value, activeFrame: true }, true);
$('setActiveFrameReset').onclick = () => save({ activeFrameColor: '', activeFrame: false }, true);
$('setPulseText').onchange = (e) => save({ activePulseText: e.target.checked }, true);
$('setPulseBg').onchange = (e) => save({ activePulseBg: e.target.checked, activePulse: e.target.checked }, true);
$('setPulseFrame').onchange = (e) => save({ activePulseFrame: e.target.checked }, true);

$('setClose').onclick = () => window.close();
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') window.close(); });

// another window (or the panel) may change things too: keep in step
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  // @feature styles
  if (changes.styleSlots) slots = Array.from({ length: SLOTS }, (_, i) => (changes.styleSlots.newValue || [])[i] || null);
  // @end
  if (changes.settings && !writing) settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
  if (changes.styleSlots || changes.settings) fill();
  if (changes.settings && !writing) histNote();
});
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', fill);

// the text size follows the panel's A− / A+
// the text is the panel's size, always
const applyPageZoom = (z) => {
  zoomNow = z || ZOOM_DEFAULT;
  document.documentElement.style.fontSize = zoomNow + 'px';
  fill();
  histNote();
};
chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.zoom) applyPageZoom(changes.zoom.newValue);
  if (area === 'local' && changes.panelBox) placeSoon();
  // @feature backup
  if (area === 'local' && (changes.backupState || changes.backups)) showBackupStatus();
  // @end
});

// ---- the window: glued to the left edge of the panel ----
// It stands just left of the panel (only its shadow touches it), starts at the panel's top and is
// as tall as its settings, at most the panel's height (then it scrolls). It opens as wide as the
// panel, is never narrower than that nor wider than one and a half panels, keeps the width you
// give it (only a width you set yourself is kept, never one it was given), moves with
// the browser window, closes when you click back in Chrome, and never goes full screen. All of
// this only when it is the small Settings window (opened as a tab, as in the tests, it is a page).
const HOST = Number(new URLSearchParams(location.search).get('host')) || null;
const GAP = 5;
const glue = { me: null, busy: false, timer: 0, asking: false, pw: 360, ph: 0, host: null, width: 0 };
const clampWidth = (w, pw) => Math.min(Math.round(pw * 1.5), Math.max(pw, Math.round(w)));

// where the window belongs for a given width: its right edge a few pixels left of the panel
function spot(width) {
  const h = glue.host;
  return { left: Math.max(screen.availLeft || 0, h.left + h.width - glue.pw - GAP - width),
    top: Math.max(screen.availTop || 0, h.top + h.height - glue.ph) };
}
// as tall as what is in it, plus the window's own title bar, at most the panel's height
function wantedHeight() {
  const frame = Math.max(0, window.outerHeight - window.innerHeight);
  const content = Math.ceil(document.querySelector('main').getBoundingClientRect().height);
  return Math.max(200, Math.min(glue.ph, content + frame));
}

async function placeNow() {
  if (!glue.me || !HOST || glue.asking) return;
  const host = await chrome.windows.get(HOST).catch(() => null);
  if (!host) return;
  const { panelBox, settingsW } = await chrome.storage.local.get(['panelBox', 'settingsW']);
  const me = await chrome.windows.get(glue.me).catch(() => null);
  if (!me) return;
  if (me.state !== 'normal') await chrome.windows.update(glue.me, { state: 'normal' }).catch(() => {});
  glue.host = host;
  glue.pw = (panelBox && panelBox.w) || 360;
  glue.ph = Math.min((panelBox && panelBox.h) || host.height, host.height);
  const width = clampWidth(settingsW || glue.pw, glue.pw);
  glue.width = width;
  const want = { ...spot(width), width, height: wantedHeight() };
  if (Object.keys(want).some((k) => Math.abs((me[k] || 0) - want[k]) > 2)) {
    glue.busy = true;
    await chrome.windows.update(glue.me, want).catch(() => {});
    setTimeout(() => { glue.busy = false; }, 400);
  }
}
function placeSoon() { clearTimeout(glue.timer); glue.timer = setTimeout(placeNow, 120); }

chrome.windows.getCurrent().then((w) => {
  if (!w || w.type !== 'popup' || !HOST) return;
  glue.me = w.id;
  glue.width = w.width;
  placeSoon();
  chrome.windows.onBoundsChanged.addListener((b) => {
    if (b.id === HOST) { placeSoon(); return; }
    if (b.id !== glue.me || glue.busy) return;
    // maximized or full screen (some systems report it only as a window the size of the screen):
    // back to its place, at the width it had
    if (b.state !== 'normal' || b.width >= screen.availWidth - 8) { placeSoon(); return; }
    // you changed the width: keep it (within its limits), and stay glued to the panel; a width
    // it was only given (when it opened, or by the glue) is not taken for your choice
    if (Math.abs(b.width - glue.width) <= 2) { placeSoon(); return; }
    glue.width = clampWidth(b.width, glue.pw);
    chrome.storage.local.set({ settingsW: glue.width }).then(placeSoon);
  });
  chrome.windows.onFocusChanged.addListener((id) => {
    if (glue.asking || id === glue.me || id === chrome.windows.WINDOW_ID_NONE) return;
    window.close();
  });
  chrome.windows.onRemoved.addListener((id) => { if (id === HOST) window.close(); });
});

// past its limits while you drag its edge, the window is held at the limit right away
addEventListener('resize', () => {
  if (!glue.me || !glue.host || glue.busy) return;
  const w = window.outerWidth, ok = clampWidth(w, glue.pw);
  if (Math.abs(ok - w) <= 1) return;
  glue.busy = true;
  glue.width = ok;
  chrome.storage.local.set({ settingsW: ok });
  chrome.windows.update(glue.me, { ...spot(ok), width: ok }).catch(() => {})
    .finally(() => setTimeout(() => { glue.busy = false; }, 150));
});
// the settings grow or shrink (a bigger text size): the window follows their height
new ResizeObserver(() => { if (glue.me) placeSoon(); }).observe(document.querySelector('main'));

chrome.storage.local.get(['settings', 'styleSlots', 'zoom']).then(({ settings: saved, styleSlots, zoom }) => {
  settings = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  applyPageZoom(zoom);
  histStart();
  // @feature styles
  slots = Array.from({ length: SLOTS }, (_, i) => (styleSlots && styleSlots[i]) || null);
  // @end
  fill();
});

// Home view: "Use last view" goes up beside the heading when it would wrap onto a line of its own,
// and back down when there is room again
(() => {
  const row = document.querySelector('.homerow'), head = document.querySelector('.homehead'), rem = document.querySelector('.remember');
  if (!row || !head || !rem) return;
  const fit = () => {
    if (rem.parentElement !== row) row.append(rem);
    const first = row.querySelector('label');
    if (first && rem.offsetTop > first.offsetTop + 2) head.append(rem);
  };
  new ResizeObserver(fit).observe(head);
  fit();
})();

// "i" by a setting: its explanation (aria-controls) shows, a second press hides it; hidden at every opening
for (const b of document.querySelectorAll('.setinfo')) {
  b.onclick = (e) => {
    e.preventDefault();
    const box = document.getElementById(b.getAttribute('aria-controls'));
    if (!box) return;
    box.hidden = !box.hidden;
    b.setAttribute('aria-expanded', String(!box.hidden));
  };
}
