// Version 1.37: the panel stays quick with every feature in. With 100 tabs in 4 windows (some in
// groups), drawing the whole list, opened, has to stay well under a fifth of a second, and the
// panel has to show its tabs soon after it opens. The numbers are printed, so a slower version
// shows even when it still passes.

import { launch, ok, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta'] });
const { panel, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);

await panel.evaluate(async (base) => {
  const wins = [(await chrome.windows.getCurrent()).id];
  for (let w = 0; w < 3; w++) wins.push((await chrome.windows.create({ url: 'about:blank' })).id);
  let n = 0;
  for (const winId of wins) {
    const ids = [];
    for (let i = 0; i < 24; i++, n++) {
      const t = await chrome.tabs.create({ windowId: winId, url: n % 5 ? 'about:blank#' + n : base + 'gamma.html?' + n, active: false });
      ids.push(t.id);
    }
    // two groups in each window
    const g1 = await chrome.tabs.group({ tabIds: ids.slice(0, 6), createProperties: { windowId: winId } });
    await chrome.tabGroups.update(g1, { title: 'Work ' + winId, color: 'blue' });
    const g2 = await chrome.tabs.group({ tabIds: ids.slice(6, 12), createProperties: { windowId: winId } });
    await chrome.tabGroups.update(g2, { title: 'Read ' + winId, color: 'green' });
  }
}, base);
await panel.bringToFront();
await wait(3000);

const timing = await panel.evaluate(async () => {
  data.windows.forEach((w) => ui.expanded.add('w:' + w.id));
  Object.keys(data.items).forEach((u) => ui.expanded.add(u));
  render();
  const runs = [];
  for (let i = 0; i < 7; i++) {
    const t0 = performance.now();
    render();
    runs.push(performance.now() - t0);
    await new Promise((r) => setTimeout(r, 50));
  }
  runs.sort((a, b) => a - b);
  return { tabs: document.querySelectorAll('.tab').length, median: Math.round(runs[3]), worst: Math.round(runs[6]) };
});
ok('100 tabs in 4 windows: drawing the whole list stays well under 200 ms', timing.tabs >= 100 && timing.median < 200,
  `${timing.tabs} tabs, median ${timing.median} ms, worst ${timing.worst} ms`);

const start = Date.now();
await panel.reload();
await panel.waitForSelector('.tab', { timeout: 10000 });
const opened = Date.now() - start;
ok('  ...and the panel shows its tabs soon after it opens', opened < 2500, `${opened} ms`);

await finish(run);
