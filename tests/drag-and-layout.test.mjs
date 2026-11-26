// Moving groups, tabs and windows by drag and drop, long names, window frames and
// the first Settings: what is shown and what is measured.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta'], height: 1100 });
const { panel, base, ctx } = run;
await panel.evaluate(async (base) => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const mk = async (ids, title, color) => { const g = await chrome.tabs.group({ tabIds: ids }); await chrome.tabGroups.update(g, { title, color }); };
  await mk([by('beta'), by('gamma')], 'Work', 'blue');
  await mk([by('delta')], 'Study', 'orange');
  await mk([by('epsilon')], 'A rather long group name that will certainly not fit on one single line of this narrow panel at all', 'green');
  const w2 = await chrome.windows.create({ url: base + 'theta.html' });
  await chrome.storage.session.set({ winNames: { [w2.id]: 'A very long window name that someone typed on purpose to see how it wraps in the header of the window block' } });
}, base);
await panel.waitForTimeout(2500);
await panel.click('#expandBtn');
await panel.waitForTimeout(1500);

async function drag(srcLoc, dstLoc, frac, dx = 50) {
  const a = await srcLoc.boundingBox(), b = await dstLoc.boundingBox();
  await panel.mouse.move(a.x + 40, a.y + a.height / 2);
  await panel.mouse.down();
  await panel.mouse.move(a.x + 50, a.y + a.height / 2 - 8, { steps: 4 });
  await panel.mouse.move(b.x + dx, b.y + b.height * frac, { steps: 15 });
  await panel.waitForTimeout(150);
  const hint = await panel.evaluate(() => ({ line: !document.querySelector('.dropline').hidden, frame: document.querySelectorAll('.z-into').length }));
  await panel.mouse.up();
  await panel.waitForTimeout(2300);
  return hint;
}
const parents = () => panel.evaluate(async () => (await chrome.storage.local.get('parents')).parents || {});
const uidOf = (title) => panel.evaluate((t) => { const b = [...document.querySelectorAll('.gbox')].find((x) => x.querySelector(':scope > .ghead .name').textContent.startsWith(t)); return b && b.dataset.uid; }, title);

// 1. drop "Study" onto Work's open tab list, releasing over a tab row inside it
const workTab = panel.locator('.gbox[data-uid] >> .tab', { hasText: 'Page gamma' }).first();
let h = await drag(panel.locator('.ghead', { hasText: 'Study' }), workTab, 0.5);
let par = await parents();
ok('nest by dropping on the tab list', par[await uidOf('Study')] === await uidOf('Work'), JSON.stringify(h));

// 2. take it out through the strip under Work
const work = panel.locator('.gbox', { hasText: 'Work' }).first();
const strip = panel.locator('.gbox:has(> .ghead:has-text("Work")) + .dropstrip');
h = await drag(panel.locator('.ghead', { hasText: 'Study' }), strip, 0.5);
par = await parents();
ok('un-nest through the strip under a group', !par[await uidOf('Study')], JSON.stringify(h));
const orderAfterStrip = await panel.evaluate(() => [...document.querySelectorAll('.winbox:first-child > .inner > .gbox > .ghead .name')].map((n) => n.textContent.slice(0, 12)));
ok('  ...and it sits right below that group', orderAfterStrip.indexOf('Study') === orderAfterStrip.indexOf('Work') + 1, JSON.stringify(orderAfterStrip));

// 3. nest by dropping on the middle of a header, several times in a row
let nestedOk = 0;
for (let i = 0; i < 3; i++) {
  await drag(panel.locator('.ghead', { hasText: 'Study' }), panel.locator('.ghead', { hasText: 'Work' }).first(), 0.5);
  par = await parents();
  if (par[await uidOf('Study')] === await uidOf('Work')) nestedOk++;
  // undo through the window header
  await drag(panel.locator('.ghead', { hasText: 'Study' }), panel.locator('.winbox').first().locator('> .whead'), 0.5);
}
ok('nest on header middle, 3 of 3', nestedOk === 3, nestedOk + '/3');
par = await parents();
ok('window header takes a nested group out', !par[await uidOf('Study')]);

// 4. a top-level group dropped on its own window header goes to the bottom of the window
await drag(panel.locator('.ghead', { hasText: 'Work' }).first(), panel.locator('.winbox').first().locator('> .whead'), 0.5);
const lastIsWork = await panel.evaluate(async () => {
  const w = await chrome.windows.getCurrent();
  const tabs = (await chrome.tabs.query({ windowId: w.id })).sort((a, b) => a.index - b.index);
  const last = tabs[tabs.length - 1];
  return last.groupId !== -1 && (await chrome.tabGroups.get(last.groupId)).title === 'Work';
});
ok('group dropped on own window header goes to the bottom', lastIsWork);

// 5. tabs still move: alpha before zeta
await drag(panel.locator('.tab', { hasText: 'Page alpha' }), panel.locator('.tab', { hasText: 'Page zeta' }), 0.15);
const order = await panel.evaluate(async () => {
  const w = await chrome.windows.getCurrent();
  return (await chrome.tabs.query({ windowId: w.id })).sort((a, b) => a.index - b.index).map((t) => t.title);
});
ok('tab reorder', order.indexOf('Page alpha') === order.indexOf('Page zeta') - 1, JSON.stringify(order));

// 6. long names: window name wraps to at most 3 lines, group name too
const lay = await panel.evaluate(() => {
  const lh = (el) => parseFloat(getComputedStyle(el).lineHeight);
  const wn = [...document.querySelectorAll('.winbox > .whead .name')].find((n) => n.textContent.startsWith('A very long'));
  const wtail = wn.parentElement.querySelector('.wtail');
  const gn = [...document.querySelectorAll('.ghead .name')].find((n) => n.textContent.startsWith('A rather long'));
  const headW = wn.closest('.whead').getBoundingClientRect(), list = document.getElementById('list').getBoundingClientRect();
  return {
    winLines: Math.round(wn.getBoundingClientRect().height / lh(wn)),
    tailBelowName: wtail.getBoundingClientRect().top >= wn.getBoundingClientRect().bottom - 2,
    winInside: headW.right <= list.right + 1,
    grpLines: Math.round(gn.getBoundingClientRect().height / lh(gn)),
    grpCountOnLastLine: Math.abs(gn.closest('.ghead').querySelector('.rowcount').getBoundingClientRect().bottom - gn.getBoundingClientRect().bottom) < 6
  };
});
ok('long window name wraps, max 3 lines', lay.winLines >= 2 && lay.winLines <= 3, 'lines=' + lay.winLines);
ok('  counters on their own line below it', lay.tailBelowName);
ok('  nothing runs past the edge', lay.winInside);
ok('long group name wraps, max 3 lines', lay.grpLines >= 2 && lay.grpLines <= 3, 'lines=' + lay.grpLines);
ok('  counter sits on its last line', lay.grpCountOnLastLine);

// 7. menus on a long-named group stay open
await panel.locator('.ghead', { hasText: 'A rather long' }).click({ button: 'right' });
await panel.waitForTimeout(400);
ok('menu stays open on a long group name', await panel.evaluate(() => !document.getElementById('menu').hidden));
await panel.keyboard.press('Escape');

// 8. the window frame goes around the header too
const frame = await panel.evaluate(() => {
  const box = document.querySelector('.winbox'), head = box.querySelector(':scope > .whead');
  const bs = getComputedStyle(box), hr = head.getBoundingClientRect(), br = box.getBoundingClientRect();
  return { width: bs.borderTopWidth, color: bs.borderTopColor, headInside: hr.top >= br.top + 1 && hr.left >= br.left + 1 };
});
ok('window frame on every side, header inside it', frame.width === '2px' && frame.headInside, JSON.stringify(frame));
await shot(panel, 'layout', { fullPage: true });

// 9. memory shows before any setting changes
await panel.waitForTimeout(1500);
const memShown = await panel.evaluate(() => [...document.querySelectorAll('.perfcount')].some((n) => /G/.test(n.textContent)));
ok('memory shown in counters', memShown);

// 10. settings open in a window of their own, beside the panel
await panel.click('#moreBtn');
const [sp] = await Promise.all([
  ctx.waitForEvent('page'),
  panel.locator('#menu > button', { hasText: 'Settings' }).click()
]);
sp.on('dialog', (d) => d.accept());
sp.on('pageerror', (e) => run.errors.push('settings pageerror: ' + e.message));
await sp.waitForLoadState();
await sp.waitForTimeout(400);
const kind = await sp.evaluate(async () => (await chrome.windows.getCurrent()).type);
ok('settings open in their own small window', /\/settings\.html\?host=\d+$/.test(sp.url()) && kind === 'popup', sp.url() + ' ' + kind);
await sp.uncheck('#setMem'); await sp.uncheck('#setGroups');
await sp.selectOption('#setPreviewCount', '2');
await sp.evaluate(() => { const f = document.getElementById('setFrame'); f.value = '#3f7d3a'; f.dispatchEvent(new Event('input', { bubbles: true })); });
await sp.evaluate(() => { const b = document.getElementById('setBg'); b.value = '#2266cc'; b.dispatchEvent(new Event('input', { bubbles: true })); });
await sp.evaluate(() => { const a = document.getElementById('setBgAlpha'); a.value = '20'; a.dispatchEvent(new Event('input', { bubbles: true })); });
await sp.check('#setTint');
await shot(sp, 'settings-basic');
// (the window closes during the click itself: that is not an error)
await sp.click('#setClose').catch(() => {});
await panel.waitForTimeout(800);
const st = await panel.evaluate(async () => {
  const box = document.querySelector('.winbox');
  const counts = [...document.querySelectorAll('.winbox > .whead .rowcount')].map((n) => n.textContent);
  return {
    saved: (await chrome.storage.local.get('settings')).settings,
    counts,
    frame: getComputedStyle(box).borderTopColor,
    bg: getComputedStyle(box).backgroundColor,
    tint: getComputedStyle(document.querySelector('.gbox.open > .inner')).backgroundImage,
    measuring: typeof perf === 'undefined' ? 'no perf in scope' : perf.timer !== null
  };
});
ok('settings saved', st.saved && st.saved.showMem === false && st.saved.previewCount === 2 && st.saved.groupTint === true);
ok('counters follow settings (no g, no G)', st.counts.every((c) => !/\dg|G/.test(c)), JSON.stringify(st.counts));
ok('frame colour applied', st.frame === 'rgb(63, 125, 58)', st.frame);
ok('background with transparency applied', /rgba\(34, 102, 204, 0\.2/.test(st.bg), st.bg);
ok('group tint applied', /gradient\(rgba/.test(st.tint), st.tint);
ok('memory off and fast mode off: no readings run', st.measuring === false);
await panel.click('#collapseBtn');
await panel.waitForTimeout(800);
const prev = await panel.evaluate(() => [...document.querySelectorAll('.winbox > .whead .preview')].map((p) => p.querySelectorAll('img, .chip').length));
ok('preview shows 2 items', prev.every((n) => n <= 2) && prev.some((n) => n === 2), JSON.stringify(prev));

// 11. fast mode still works with memory off (CPU only)
await panel.click('#perfBtn');
await panel.waitForTimeout(6500);
const fast = await panel.evaluate(() => ({ sys: document.getElementById('stats').textContent, timer: perf.timer !== null }));
ok('the speedometer (in the bottom line) shows the load, with memory hidden', fast.timer && /CPU \d+%/.test(fast.sys) && /RAM [\d.]+ of [\d.]+G/.test(fast.sys), fast.sys);

// 12. windows: reorder still works
const before = await panel.evaluate(() => [...document.querySelectorAll('.winbox > .whead .name')].map((n) => n.textContent.slice(0, 8)));
await drag(panel.locator('.winbox').nth(1).locator('> .whead'), panel.locator('.winbox').first().locator('> .whead'), 0.05);
const after = await panel.evaluate(() => [...document.querySelectorAll('.winbox > .whead .name')].map((n) => n.textContent.slice(0, 8)));
ok('window reorder', JSON.stringify(after) === JSON.stringify([before[1], before[0]]), JSON.stringify(before) + ' -> ' + JSON.stringify(after));

await shot(panel, 'after-settings', { fullPage: true });
await finish(run);
