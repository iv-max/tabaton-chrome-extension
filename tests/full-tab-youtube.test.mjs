// 1.5.8: Full tab on YouTube's watch page as it really is built. The player's own box is the one
// stretched (not the column around it, nor the box that keeps the video's place with a padding as
// tall as the video, which pushed the video half out of sight); the whole tab has no scroll bar;
// video on top: the video at the top, the page below starting at the title, not at the empty place.
import { launch, ok, shot, finish } from './lib.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = await launch({ pages: ['alpha', 'yt-watch-tt'], height: 860 });
const { panel, ctx } = run;
await wait(2500);
const yt = ctx.pages().find((p) => p.url().endsWith('/yt-watch-tt.html'));
const id = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/yt-watch-tt.html' }))[0].id);
const look = () => yt.evaluate(() => {
  const v = document.getElementById('v').getBoundingClientRect(), t = document.getElementById('title').getBoundingClientRect();
  const root = document.documentElement;
  return { top: Math.round(v.top), h: Math.round(v.height), w: Math.round(v.width), W: innerWidth, H: innerHeight, r: window.__tgpRatio || 9 / 16, line: !!document.querySelector('tabaton-split'),
    title: Math.round(t.top), scrollBar: root.scrollHeight > innerHeight && getComputedStyle(root).overflowY !== 'hidden',
    stretched: document.getElementById('movie_player').matches(':popover-open'), column: document.getElementById('player').hasAttribute('popover') };
});
await yt.bringToFront();
await panel.evaluate((tid) => { fullSplit.on = true; return fullTab(data.tabById[tid], true); }, id);   // (1.5.56: video on top only when last used)
await wait(1200);
const a = await look();
ok('Full tab on a page built as YouTube\'s: the player\'s own box is stretched, not the boxes around it', a.stretched && !a.column, JSON.stringify(a));
const splitH = (o) => Math.round(o.H * Math.max(15, Math.min(90, Math.ceil(o.W * o.r / o.H * 100))) / 100);
ok('  ...video on top: at the top of the tab, at its width, as tall as the video there (1.5.49)', a.line && a.top === 0 && a.w === a.W && Math.abs(a.h - splitH(a)) <= 2, JSON.stringify(a));
ok('  ...the page below starts at the title, not at the empty place the player had', a.title >= a.h && a.title <= a.h + 40, JSON.stringify(a));
await shot(yt, '158-yt-top');
await yt.evaluate(() => postMessage({ tabaton: 'full-split' }, '*'));
await wait(600);
const b = await look();
ok('the whole tab: the video fills it, no scroll bar', !b.line && b.top === 0 && b.h === b.H && !b.scrollBar, JSON.stringify(b));
await shot(yt, '158-yt-whole');
const rounds = [];
for (let i = 0; i < 4; i++) {
  await yt.evaluate(() => postMessage({ tabaton: 'full-split' }, '*')); await wait(450);
  const c = await look();
  await yt.evaluate(() => postMessage({ tabaton: 'full-split' }, '*')); await wait(450);
  const d = await look();
  rounds.push([c.top, c.h, c.title, d.top, d.h]);
}
ok('  ...4 times back and forth: the same every time', rounds.every((x) => x.join() === rounds[0].join()) && rounds[0][0] === 0 && rounds[0][3] === 0, JSON.stringify(rounds));
await yt.keyboard.press('Escape');
await wait(600);
const e = await yt.evaluate(() => ({ html: document.documentElement.getAttribute('style'), body: document.body.getAttribute('style'), sy: scrollY, top: Math.round(document.getElementById('v').getBoundingClientRect().top) }));
ok('Esc: the page as it was', !e.html && !e.body && e.sy === 0 && e.top > 56, JSON.stringify(e));
await finish(run);
