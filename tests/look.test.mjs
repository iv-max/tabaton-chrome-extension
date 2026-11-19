// The look: counters order, centred arrows, folding animation, layouts, fading names,
// and the Settings window with its new colours, Chrome styles and style slots.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta'], height: 900 });
const { panel } = run;
await panel.evaluate(async () => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const work = await chrome.tabs.group({ tabIds: [by('beta'), by('gamma')] });
  await chrome.tabGroups.update(work, { title: 'Work', color: 'blue' });
  const study = await chrome.tabs.group({ tabIds: [by('delta')] });
  await chrome.tabGroups.update(study, { title: 'Study', color: 'orange' });
});
await panel.waitForTimeout(2500);
const wait = (ms) => panel.waitForTimeout(ms);
const css = (sel, prop) => panel.evaluate(([s, p]) => { const n = document.querySelector(s); return n ? getComputedStyle(n)[p] : null; }, [sel, prop]);

// counters: tabs, then groups, then memory
const count = await panel.evaluate(() => document.querySelector('.winbox > .whead .rowcount').textContent);
ok('window counter reads tabs first, then groups', /^\d+t\/\d+g/.test(count), count);

// arrows sit on the middle of the name's first line
const mid = await panel.evaluate(() => {
  const centre = (r) => r.top + r.height / 2;
  const firstChar = (nameEl) => {
    const node = [...nameEl.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim()) || nameEl.firstChild;
    const range = document.createRange();
    range.setStart(node, 0);
    range.setEnd(node, 1);
    return range.getBoundingClientRect();
  };
  const w = document.querySelector('.winbox > .whead');
  const g = document.querySelector('.ghead');
  return {
    win: centre(w.querySelector('.chev svg').getBoundingClientRect()) - centre(firstChar(w.querySelector('.name'))),
    group: centre(g.querySelector('.chev svg').getBoundingClientRect()) - centre(firstChar(g.querySelector('.name')))
  };
});
ok('window arrow centred on the name', Math.abs(mid.win) <= 1.5, mid.win.toFixed(2) + 'px');
ok('group arrow centred on the name', Math.abs(mid.group) <= 1.5, mid.group.toFixed(2) + 'px');

// folding slides instead of jumping
const uidWork = await panel.evaluate(() => [...document.querySelectorAll('.gbox')].find((b) => b.querySelector('.name').textContent === 'Work').dataset.uid);
const closing = await panel.evaluate((uid) => {
  document.querySelector(`[data-fold="${uid}"] > .ghead`).click();
  const ghost = document.querySelector(`[data-fold="${uid}"] > .inner.folding`);
  return { ghost: !!ghost, moving: ghost ? ghost.getAnimations().length : 0,
    arrow: document.querySelector(`[data-fold="${uid}"] > .ghead .chev svg`).getAnimations().length };
}, uidWork);
ok('closing: the old list slides shut and the arrow turns', closing.ghost && closing.moving > 0 && closing.arrow > 0, JSON.stringify(closing));
await wait(1200);
ok('  ...and is gone afterwards', await panel.evaluate(() => !document.querySelector('.folding')));
const opening = await panel.evaluate((uid) => {
  document.querySelector(`[data-fold="${uid}"] > .ghead`).click();
  const body = document.querySelector(`[data-fold="${uid}"] > .inner`);
  return { body: !!body, moving: body ? body.getAnimations().length : 0 };
}, uidWork);
ok('opening: the list slides open', opening.body && opening.moving > 0, JSON.stringify(opening));
await wait(1500);

// names fade out instead of ending in "…"
const fadeCss = await panel.evaluate(() => {
  const n = document.querySelector('.tab .tname');
  const cs = getComputedStyle(n);
  return { mask: cs.webkitMaskImage || cs.maskImage, overflow: cs.textOverflow };
});
ok('tab names fade out at the end', /linear-gradient/.test(fadeCss.mask) && fadeCss.overflow !== 'ellipsis', JSON.stringify(fadeCss));

// ---- the Settings window ----
const sp = await run.settingsPage();
const setColour = (id, v) => sp.evaluate(([id, v]) => {
  const n = document.getElementById(id); n.value = v; n.dispatchEvent(new Event('input', { bubbles: true }));
}, [id, v]);

// layouts
await sp.click('[data-layout=classic]');   // (1.5.23: a fresh install starts in Compact)
await wait(400);
const padClassic = parseFloat(await css('main', 'paddingLeft'));
await sp.click('[data-layout=compact]');
await wait(400);
const padCompact = parseFloat(await css('main', 'paddingLeft'));
ok('Compact: narrower side margins', padCompact < padClassic * 0.5, padClassic + ' -> ' + padCompact);
await sp.click('[data-layout=edge]');
await wait(400);
const edge = await panel.evaluate(() => {
  const w = getComputedStyle(document.querySelector('.winbox'));
  const g = document.querySelector('.gbox.open');
  const gs = getComputedStyle(g);
  return { pad: getComputedStyle(document.querySelector('main')).paddingLeft, wl: w.borderLeftWidth, wt: w.borderTopWidth,
    gl: gs.borderLeftWidth, gt: gs.borderTopWidth, gc: gs.borderLeftColor,
    head: getComputedStyle(g.querySelector(':scope > .ghead')).backgroundColor,
    label: getComputedStyle(g.querySelector(':scope > .ghead .name')).backgroundColor };
});
ok('Edge to edge: no outer margin, windows and groups as stripes', edge.pad === '0px' && edge.wl === '3px' && edge.wt === '0px' &&
  edge.gl === '3px' && edge.gt === '0px', JSON.stringify(edge));
ok('Edge to edge: group name in a label of its colour', edge.head === 'rgba(0, 0, 0, 0)' && edge.label === edge.gc, edge.head + ' / ' + edge.label);
await shot(panel, 'layout-edge');
await sp.click('[data-layout=classic]');
await wait(300);

// window header colour, frame and buttons that follow it
await setColour('setHead', '#203a80');
await wait(400);
let r = await panel.evaluate(() => {
  const h = document.querySelector('.winbox > .whead');
  return { bg: getComputedStyle(h).backgroundColor, ink: getComputedStyle(h).color };
});
ok('header background applies, its text turns white', r.bg === 'rgb(32, 58, 128)' && r.ink === 'rgb(255, 255, 255)', JSON.stringify(r));
await sp.check('#setFrameLink');
await sp.check('#setBtnLink');
await wait(400);
r = await panel.evaluate(() => ({
  frame: getComputedStyle(document.querySelector('.winbox')).borderTopColor,
  btn: getComputedStyle(document.getElementById('moreBtn')).backgroundColor,
  btnInk: getComputedStyle(document.getElementById('moreBtn')).color
}));
const off = await sp.evaluate(() => ({ frame: document.getElementById('setFrame').disabled, btn: document.getElementById('setBtnBg').disabled }));
ok('frame "Same as header"', r.frame === 'rgb(32, 58, 128)' && off.frame, JSON.stringify(r) + JSON.stringify(off));
ok('buttons "Same as header", with readable text', r.btn === 'rgb(32, 58, 128)' && r.btnInk === 'rgb(255, 255, 255)' && off.btn, JSON.stringify(r));

// group background covers a loud window background
await setColour('setBg', '#ff0000');
await sp.evaluate(() => { const a = document.getElementById('setBgAlpha'); a.value = '100'; a.dispatchEvent(new Event('input', { bubbles: true })); });
await setColour('setGroupBg', '#ffffff');
await wait(400);
r = await panel.evaluate(() => getComputedStyle(document.querySelector('.gbox.open > .inner')).backgroundImage);
const alpha = await sp.evaluate(() => document.getElementById('setGroupAlpha').value);
ok('group background: picking white makes it solid over a red window', /rgb\(255, 255, 255\)/.test(r) && alpha === '100', r + ' alpha ' + alpha);
await sp.check('#setTint');
await wait(400);
r = await panel.evaluate(() => getComputedStyle(document.querySelector('.gbox.open > .inner')).backgroundImage);
const st = await sp.evaluate(() => ({ bg: document.getElementById('setGroupBg').disabled, alpha: document.getElementById('setGroupAlpha').disabled }));
ok('faint colour on: Background off, Opacity still on', st.bg && !st.alpha, JSON.stringify(st));
ok('  ...the faint colour lies over the theme background', (r.match(/linear-gradient/g) || []).length === 2 && /0\.09\)/.test(r), r);
await shot(panel, 'colours');

// style slots: save, switch away, bring back
await sp.click('.slot:nth-child(1) .slotsave');
await wait(300);
const saved = await panel.evaluate(async () => (await chrome.storage.local.get('styleSlots')).styleSlots);
const face = await sp.evaluate(() => {
  const name = (n) => document.querySelector(`.slot:nth-child(${n}) .slotname`);
  return { names: [...document.querySelectorAll('.slotname')].map((x) => x.textContent),
    savedBg: getComputedStyle(name(1)).backgroundColor, emptyBg: getComputedStyle(name(5)).backgroundColor,
    emptyFaded: Number(getComputedStyle(name(5)).opacity) < 1, picture: !!document.querySelector('.slotface') };
});
ok('style 1 saved: "Slot 1" turns light blue, empty slots stay faded', saved && saved[0] && saved[0].headBg === '#203a80' &&
  face.names.join() === 'Slot 1,Slot 2,Slot 3,Slot 4,Slot 5' && face.savedBg === 'rgb(232, 240, 254)' &&
  face.emptyBg === 'rgba(0, 0, 0, 0)' && face.emptyFaded && !face.picture, JSON.stringify(face));
await sp.click('#preDefault');
await wait(400);
r = await panel.evaluate(() => getComputedStyle(document.querySelector('.winbox > .whead')).backgroundColor);
ok('Default puts the theme colours back', r === 'rgb(241, 243, 244)', r);
await sp.click('.slot:nth-child(1) .slotuse');
await wait(400);
r = await panel.evaluate(() => getComputedStyle(document.querySelector('.winbox > .whead')).backgroundColor);
const cur = await sp.evaluate(() => document.querySelector('.slot:nth-child(1)').classList.contains('current'));
ok('style 1 applied again, and marked as the one in use', r === 'rgb(32, 58, 128)' && cur, r);

// text: line height, letter width and height, and size, from Settings; a style slot keeps them too
const rowH = () => panel.evaluate(() => document.querySelector('.tab').getBoundingClientRect().height);
const h0 = await rowH();
for (let i = 0; i < 3; i++) await sp.click('#setLhDown');
await wait(400);
const h1 = await rowH();
const lhNow = await panel.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--lh').trim());
const lhShown = await sp.evaluate(() => document.getElementById('setLhVal').textContent);
ok('Line height −: lines closer, rows shorter, shown in percent', h1 < h0 && lhNow === '1.233' && lhShown === '85%', JSON.stringify({ h0, h1, lhNow, lhShown }));
const chev = await panel.evaluate(() => {
  const c = document.querySelector('.gbox > .row > .chev');
  return { h: c.getBoundingClientRect().height, want: parseFloat(getComputedStyle(c).fontSize) * 1.233 };
});
ok('  ...the arrows follow the line height', Math.abs(chev.h - chev.want) < 0.6, JSON.stringify(chev));
const textW = () => panel.evaluate(() => {
  const r = document.createRange();
  r.selectNodeContents(document.querySelector('.tab .tname'));
  return r.getBoundingClientRect().width;
});
const w0 = await textW();
const ht0 = await panel.evaluate(() => {
  const r = document.createRange();
  r.selectNodeContents(document.querySelector('.tab .tname'));
  return r.getBoundingClientRect().height;
});
for (let i = 0; i < 4; i++) await sp.click('#setLwDown');
await sp.click('#setLhsDown');
await sp.click('#setLhsDown');
await wait(500);
const cond = await panel.evaluate(() => {
  const n = document.querySelector('.tab .tname');
  const ti = n.querySelector('.ti');
  return { on: document.body.classList.contains('squash'), ti: !!ti, w: ti && ti.getBoundingClientRect().width,
    box: n.getBoundingClientRect().width, h: ti && ti.getBoundingClientRect().height };
});
const shown = await sp.evaluate(() => [document.getElementById('setLwVal').textContent, document.getElementById('setLhsVal').textContent]);
ok('Letter width 80%: names drawn narrower in the same place', cond.on && cond.ti && Math.abs(cond.w - cond.box) < 1.5 && shown[0] === '80%', JSON.stringify({ cond, shown }));
ok('Letter height 90%: letters flatter', cond.h < ht0 * 0.95 && shown[1] === '90%', JSON.stringify({ ht0, h: cond.h }));
await sp.click('#setFontUp');
await wait(600);
const fz = await panel.evaluate(() => getComputedStyle(document.documentElement).fontSize);
ok('Font size + in Settings: the panel text grows (same as A+)', fz === '15px', fz);
await sp.click('.slot:nth-child(2) .slotsave');
await wait(300);
const s2 = (await panel.evaluate(async () => (await chrome.storage.local.get('styleSlots')).styleSlots))[1];
ok('a style slot keeps the text as well as the colours', s2 && s2.linePct === 85 && s2.letterWidth === 80 && s2.letterHeight === 90 &&
  s2.zoom === 15 && s2.headBg === '#203a80', JSON.stringify(s2));
await sp.click('#setLhReset');
await sp.click('#setLwReset');
await sp.click('#setLhsReset');
await sp.click('#setFontReset');
await wait(500);
const reset = await panel.evaluate(() => ({ lh: getComputedStyle(document.documentElement).getPropertyValue('--lh').trim(),
  c: document.body.classList.contains('squash') || !!document.querySelector('.ti'), fz: getComputedStyle(document.documentElement).fontSize }));
ok('Default buttons put the text back', reset.lh === '1.45' && !reset.c && reset.fz === '14px', JSON.stringify(reset));
await sp.click('.slot:nth-child(2) .slotuse');
await wait(600);
const back2 = await panel.evaluate(() => ({ lh: getComputedStyle(document.documentElement).getPropertyValue('--lh').trim(),
  c: getComputedStyle(document.documentElement).getPropertyValue('--lw').trim(), fz: getComputedStyle(document.documentElement).fontSize }));
ok('  ...and style 2 brings its text back', back2.lh === '1.233' && back2.c === '0.8' && back2.fz === '15px', JSON.stringify(back2));
await shot(panel, 'text-squashed');
await sp.click('#setLhReset');
await sp.click('#setLwReset');
await sp.click('#setLhsReset');
await sp.click('#setFontReset');
await wait(400);

// Chrome styles
await sp.click('#preChrome');
await wait(400);
r = await panel.evaluate(() => ({
  tint: getComputedStyle(document.documentElement).getPropertyValue('--panel-tint').trim(),
  head: getComputedStyle(document.querySelector('.winbox > .whead')).backgroundColor,
  frame: getComputedStyle(document.querySelector('.winbox')).borderTopColor
}));
ok('Chrome default: solid soft panel, deeper headers, frames gone into the panel', /, 1\)$/.test(r.tint) && r.head !== 'rgb(32, 58, 128)', JSON.stringify(r));
await sp.evaluate(() => { const s = document.getElementById('setSeed'); s.value = '#7b1fa2'; s.dispatchEvent(new Event('input', { bubbles: true })); });
await sp.click('#preSeed');
await wait(400);
const seedHead = await panel.evaluate(() => getComputedStyle(document.querySelector('.winbox > .whead')).backgroundColor);
ok('Chrome current: the same look tinted by the picked colour', seedHead !== r.head, r.head + ' -> ' + seedHead);
await setColour('setHead', '#004d40');
await wait(400);
const mode = await panel.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
ok('touching a colour turns a Chrome style into your own, keeping the rest', mode.chromeMode === 'off' && mode.headBg === '#004d40' && mode.panelAlpha === 100, JSON.stringify({ m: mode.chromeMode, h: mode.headBg, a: mode.panelAlpha }));
await shot(sp, 'settings-window', { fullPage: true });
await finish(run);
