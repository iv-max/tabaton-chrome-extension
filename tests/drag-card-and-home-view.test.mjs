// Version 1.39 (1.40: Chrome carries the card as its picture; groups between loose tabs): a tab, group or window being dragged lifts off the list as a card of its own (as on
// the Tabaton website): narrower, lighter, tilted, with a shadow, a little below the pointer, only
// its icon and name; Settings › Home view (Tabs, Music, Bookmarks, Use last view for an hour)
// and Add pulsation (Text, Background, Frame), each on one line; Add Zoom button.

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'long'], height: 860 });
const { panel } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await panel.evaluate(async () => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const g = await chrome.tabs.group({ tabIds: [by('beta'), by('gamma')] });
  await chrome.tabGroups.update(g, { title: 'Work', color: 'blue' });
});
await panel.bringToFront();
await wait(2000);
await panel.click('#expandBtn');
await wait(1200);

// ---- the carried card: drawn once, out of sight, and handed to Chrome as the picture it carries ----
await panel.evaluate(() => {
  const real = DataTransfer.prototype.setDragImage;
  DataTransfer.prototype.setDragImage = function (node, x, y) {
    const c = node && node.querySelector && node.querySelector('.carried-card');
    if (c) {
      const cs = getComputedStyle(c), pr = node.getBoundingClientRect(), cr = c.getBoundingClientRect();
      const m = cs.transform.match(/matrix\(([^,]+),\s*([^,]+)/);
      window.__pic = { kids: [...c.children].map((k) => k.tagName.toLowerCase() + (k.className ? '.' + k.className : '')),
        name: (c.querySelector('.cname') || {}).textContent, kind: c.className, tilt: !!m && Math.abs(Number(m[2])) > 0.01,
        shadow: cs.boxShadow !== 'none', bg: cs.backgroundColor, width: c.offsetWidth, hidden: pr.right < 0,
        room: cr.left - pr.left >= 20 && pr.bottom - cr.bottom >= 20, below: cr.top - pr.top > y + 6 };
    }
    return real.call(this, node, x, y);
  };
});
async function carry(src, dst, frac = 0.5) {
  const a = await src.boundingBox(), b = await dst.boundingBox();
  const from = await src.evaluate((n) => n.getBoundingClientRect().width);
  await panel.evaluate(() => { window.__pic = null; });
  await panel.mouse.move(a.x + 40, a.y + a.height / 2);
  await panel.mouse.down();
  await panel.mouse.move(a.x + 50, a.y + a.height / 2 - 6, { steps: 4 });
  await panel.mouse.move(b.x + 60, b.y + b.height * frac, { steps: 12 });
  await wait(250);
  const mid = await panel.evaluate(() => {
    const f = document.querySelector('.carried');
    return { faded: f ? getComputedStyle(f).opacity : null, left: document.querySelectorAll('.dragpic').length };
  });
  await panel.mouse.up();
  await wait(1500);
  const pic = await panel.evaluate(() => window.__pic);
  return pic && { ...pic, narrower: pic.width < from, ...mid };
}
const tabCard = await carry(panel.locator('.tab', { hasText: 'Page alpha' }), panel.locator('.tab', { hasText: 'Page gamma' }));
ok('a tab being dragged: Chrome carries a card of it, only its icon and name, tilted, with a shadow, narrower, lighter', tabCard &&
  JSON.stringify(tabCard.kids) === '["img","span.cname"]' && tabCard.name === 'Page alpha' && tabCard.tilt && tabCard.shadow && tabCard.narrower &&
  tabCard.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(tabCard));
ok('  ...drawn out of sight, with room for its tilt and shadow, a little below the pointer, and gone at once', tabCard && tabCard.hidden && tabCard.room && tabCard.below && tabCard.left === 0, JSON.stringify(tabCard));
ok('  ...the row it came from stays behind, faded, until the drop', tabCard && Number(tabCard.faded) < 0.6 &&
  await panel.evaluate(() => !document.querySelector('.carried')), JSON.stringify(tabCard));
const winCard = await carry(panel.locator('.whead').first(), panel.locator('.tab', { hasText: 'Long lecture' }));
ok('a window being dragged: its card with its name', winCard && /window/.test(winCard.kind) && winCard.tilt && winCard.shadow, JSON.stringify(winCard));

// ---- a group between loose tabs, in its own window and in another ----
await panel.evaluate(async (base) => { await chrome.windows.create({ url: [base + 'delta.html', base + 'epsilon.html'], focused: false }); }, run.base);
await wait(2000);
await panel.click('#expandBtn');
await wait(1200);
const where = () => panel.evaluate(async () => {
  const [g] = await chrome.tabGroups.query({ title: 'Work' });
  const tabs = await chrome.tabs.query({ windowId: g.windowId });
  return { win: g.windowId, order: tabs.sort((a, b) => a.index - b.index).map((t) => (t.groupId === g.id ? 'W' : (t.title || '').split(' ').pop())) };
});
const before = await where();
const groupCard = await carry(panel.locator('.ghead', { hasText: 'Work' }), panel.locator('.tab', { hasText: 'Page delta' }), 0.25);
const there = await where();
ok('a group being dragged: its card with its name', groupCard && /group/.test(groupCard.kind) && groupCard.name === 'Work' && groupCard.tilt, JSON.stringify(groupCard));
ok('a group dropped above a tab of another window goes there, whole', there.win !== before.win && there.order.join(',').startsWith('W,W,W,delta'), JSON.stringify({ before, there }));
await carry(panel.locator('.ghead', { hasText: 'Work' }), panel.locator('.tab', { hasText: 'Long lecture' }), 0.75);
const back = await where();
ok('  ...and below a tab of its first window', back.win === before.win && /lecture,W,W,W/.test(back.order.join(',')), JSON.stringify(back));
await carry(panel.locator('.ghead', { hasText: 'Work' }), panel.locator('.tab', { hasText: 'Long lecture' }), 0.25);
const above = await where();
ok('  ...and, in its own window, above a tab', above.win === before.win && /W,W,W,lecture/.test(above.order.join(',')), JSON.stringify(above));
await shot(panel, 'group-between-tabs');

// ---- Settings: one line each ----
const sp = await run.settingsPage();
await sp.setViewportSize({ width: 360, height: 800 });
await wait(300);
const lines = await sp.evaluate(() => ['.homerow', '.pulserow'].map((s) => {
  const row = document.querySelector(s);
  const tops = [...row.querySelectorAll('label, .lbl')].map((l) => Math.round(l.getBoundingClientRect().top));
  return { one: Math.max(...tops) - Math.min(...tops) <= 2, fits: row.scrollWidth <= row.clientWidth + 1, n: tops.length };
}));
ok('Settings: Home view (Tabs, Music, Bookmarks, Use last view) and Add pulsation (Text, Background, Frame) each on one line',
  lines.every((l) => l.one && l.fits) && lines[0].n === 4 && lines[1].n === 4, JSON.stringify(lines));
await shot(sp, 'settings-home-view');

// Add Zoom button
await sp.uncheck('#setZoomButton');
await wait(500);
const zoomOff = await panel.evaluate(() => document.getElementById('zoomBtn').hidden);
await sp.check('#setZoomButton');
await wait(500);
const zoomOn = await panel.evaluate(() => !document.getElementById('zoomBtn').hidden);
ok('Add Zoom button takes the magnifier away and back', zoomOff && zoomOn, JSON.stringify({ zoomOff, zoomOn }));

// Add pulsation
const pulse = () => panel.evaluate(() => {
  const r = document.querySelector('.tab.active');
  // the text pulses as a wave along its letters (1.45): the animation of its letters
  const n = r.querySelector('.tname');
  const letter = n.querySelector('.wl');
  return { text: letter ? getComputedStyle(letter).animationName : getComputedStyle(n).animationName, bg: getComputedStyle(r, '::before').animationName,
    frame: getComputedStyle(r, '::after').maskImage !== 'none' ? 'mask' : 'none' };   // (1.5.11: a running light, drawn by a mask)
});
await sp.check('#setPulseText');
await wait(400);
const p1 = await pulse();
await sp.check('#setPulseFrame');
await sp.check('#setPulseBg');
await wait(400);
const p2 = await pulse();
ok('Add pulsation: the text alone, then the frame (shown with each pulse while Frame is off) and the background too',
  p1.text === 'letterwave' && p1.bg === 'none' && p1.frame === 'none' && p2.text === 'letterwave' && p2.bg === 'activepulse' && p2.frame === 'mask', JSON.stringify({ p1, p2 }));
const size = await panel.evaluate(() => { const n = document.querySelector('.tab.active .tname'); return [n.offsetWidth, n.offsetHeight, document.querySelector('.tab.active').offsetHeight]; });
await wait(900);
const size2 = await panel.evaluate(() => { const n = document.querySelector('.tab.active .tname'); return [n.offsetWidth, n.offsetHeight, document.querySelector('.tab.active').offsetHeight]; });
ok('  ...the growing text never changes the size of the row', JSON.stringify(size) === JSON.stringify(size2), JSON.stringify({ size, size2 }));
for (const id of ['#setPulseText', '#setPulseFrame', '#setPulseBg']) await sp.uncheck(id);

// ---- Home view ----
const viewAfterReload = async () => {
  await panel.reload();
  await wait(1800);
  return panel.evaluate(() => (ui.audio ? 'sound' : ui.bookmarks ? 'bookmarks' : 'tabs'));
};
await sp.check('input[name=homeView][value=sound]');
await wait(300);
const v1 = await viewAfterReload();
ok('Home view › Music: the panel opens on the sound view', v1 === 'sound', v1);
await sp.check('input[name=homeView][value=tabs]');
await sp.check('#setRememberView');
await wait(300);
await panel.click('#bmBtn');
await wait(600);
const v2 = await viewAfterReload();
ok('Use last view: the panel opens on the view it was left in (Bookmarks)', v2 === 'bookmarks', v2);
// left more than an hour ago: the home view again
await panel.evaluate(async () => {
  window.noteView = () => {};
  await chrome.storage.local.set({ lastView: { view: 'bookmarks', at: Date.now() - 2 * 3600 * 1000 } });
});
const v3 = await viewAfterReload();
ok('  ...but after an hour, the home view again (Tabs)', v3 === 'tabs', v3);
await sp.uncheck('#setRememberView');

await finish(run);
