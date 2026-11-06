// Version 1.39: a tab, group or window being dragged lifts off the list as a card of its own (as on
// the Tabaton website): narrower, lighter, tilted, with a shadow, a little below the pointer, only
// its icon and name; Settings › Home view (Tabs, Music, Bookmarks, Remember last view for an hour)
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

// ---- the carried card ----
async function carry(src, dst) {
  const a = await src.boundingBox(), b = await dst.boundingBox();
  await panel.mouse.move(a.x + 40, a.y + a.height / 2);
  await panel.mouse.down();
  await panel.mouse.move(a.x + 50, a.y + a.height / 2 - 6, { steps: 4 });
  await panel.mouse.move(b.x + 60, b.y + b.height / 2, { steps: 12 });
  await wait(250);
  const seen = await panel.evaluate((w) => {
    const c = document.querySelector('.carried-card');
    if (!c) return null;
    const cs = getComputedStyle(c);
    const from = document.querySelector('.carried');
    return { kids: [...c.children].map((k) => k.tagName.toLowerCase() + (k.className ? '.' + k.className : '')), name: (c.querySelector('.cname') || {}).textContent,
      kind: c.className, tilt: (() => { const m = cs.transform.match(/matrix\(([^,]+),\s*([^,]+)/); return !!m && Math.abs(Number(m[2])) > 0.01; })(), shadow: cs.boxShadow !== 'none', bg: cs.backgroundColor,
      narrower: from ? c.getBoundingClientRect().width < from.getBoundingClientRect().width : null, faded: from ? getComputedStyle(from).opacity : null };
  });
  await shot(panel, 'drag-card-' + (await src.evaluate((n) => n.className.split(' ')[1] || 'tab')));
  await panel.mouse.up();
  await wait(1500);
  return seen;
}
const tabCard = await carry(panel.locator('.tab', { hasText: 'Page alpha' }), panel.locator('.tab', { hasText: 'Page gamma' }));
ok('a tab being dragged lifts off as a card: only its icon and name, tilted, with a shadow, narrower, lighter', tabCard &&
  JSON.stringify(tabCard.kids) === '["img","span.cname"]' && tabCard.name === 'Page alpha' && tabCard.tilt && tabCard.shadow && tabCard.narrower &&
  tabCard.bg !== 'rgba(0, 0, 0, 0)', JSON.stringify(tabCard));
ok('  ...the row it came from stays behind, faded', tabCard && Number(tabCard.faded) < 0.6, JSON.stringify(tabCard));
ok('  ...and the card is gone after the drop', await panel.evaluate(() => !document.querySelector('.carried-card') && !document.querySelector('.carried')));
const groupCard = await carry(panel.locator('.ghead', { hasText: 'Work' }), panel.locator('.tab', { hasText: 'Long lecture' }));
ok('a group being dragged: its card with its name', groupCard && /group/.test(groupCard.kind) && groupCard.name === 'Work' && groupCard.tilt, JSON.stringify(groupCard));
const winCard = await carry(panel.locator('.whead').first(), panel.locator('.tab', { hasText: 'Long lecture' }));
ok('a window being dragged: its card with its name', winCard && /window/.test(winCard.kind) && winCard.tilt && winCard.shadow, JSON.stringify(winCard));

// ---- Settings: one line each ----
const sp = await run.settingsPage();
await sp.setViewportSize({ width: 360, height: 800 });
await wait(300);
const lines = await sp.evaluate(() => ['.homerow', '.pulserow'].map((s) => {
  const row = document.querySelector(s);
  const tops = [...row.querySelectorAll('label, .lbl')].map((l) => Math.round(l.getBoundingClientRect().top));
  return { one: Math.max(...tops) - Math.min(...tops) <= 2, fits: row.scrollWidth <= row.clientWidth + 1, n: tops.length };
}));
ok('Settings: Home view (Tabs, Music, Bookmarks, Remember last view) and Add pulsation (Text, Background, Frame) each on one line',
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
  return { text: getComputedStyle(r.querySelector('.tname')).animationName, bg: getComputedStyle(r, '::before').animationName,
    frame: getComputedStyle(r, '::after').animationName };
});
await sp.check('#setPulseText');
await wait(400);
const p1 = await pulse();
await sp.check('#setPulseFrame');
await sp.check('#setPulseBg');
await wait(400);
const p2 = await pulse();
ok('Add pulsation: the text alone, then the frame (shown with each pulse while Frame is off) and the background too',
  p1.text === 'textpulse' && p1.bg === 'none' && p1.frame === 'none' && p2.text === 'textpulse' && p2.bg === 'activepulse' && p2.frame === 'framein', JSON.stringify({ p1, p2 }));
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
ok('Remember last view: the panel opens on the view it was left in (Bookmarks)', v2 === 'bookmarks', v2);
// left more than an hour ago: the home view again
await panel.evaluate(async () => {
  window.noteView = () => {};
  await chrome.storage.local.set({ lastView: { view: 'bookmarks', at: Date.now() - 2 * 3600 * 1000 } });
});
const v3 = await viewAfterReload();
ok('  ...but after an hour, the home view again (Tabs)', v3 === 'tabs', v3);
await sp.uncheck('#setRememberView');

await finish(run);
