// 1.5.3: a video nobody has started yet shows in the sound view (a short silent loop does not);
// a speed picked here is not lost when the player's click layer puts its own speed back; the
// playing tab is lighter; Full tab with the video on top and the page below.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'ready', 'deco', 'clicky'], height: 860 });
const { panel, ctx } = run;
const wait = (ms) => panel.waitForTimeout(ms);
const pg = (n) => ctx.pages().find((p) => p.url().endsWith('/' + n + '.html'));
const idOf = (n) => panel.evaluate(async (n) => (await chrome.tabs.query({})).find((t) => t.url.endsWith('/' + n + '.html')).id, n);
await panel.bringToFront();
await wait(1500);
await panel.click('#soundBtn');
await wait(4000);
const rows = () => panel.evaluate(() => [...document.querySelectorAll('.sndbox')].map((b) => ({
  url: (b.querySelector('.sndrow').title.split('\n')[1] || '').replace(/.*\//, ''), playing: b.classList.contains('playing') })));

// ---- a video ready to play, never started ----
const r1 = await rows();
const ready = r1.find((r) => r.url === 'ready.html');
ok('a page whose video nobody started yet is in the sound view, paused', !!ready && !ready.playing, JSON.stringify(r1));
ok('  ...a page with only a silent loop and a short clip is not', !r1.some((r) => r.url === 'deco.html'));
await panel.locator('.sndbox', { has: panel.locator('.sndrow[title*="ready.html"]') }).locator('.sndplay').click();
await wait(1200);
ok('  ...and play here starts it', await pg('ready').evaluate(() => !document.getElementById('v').paused));
await wait(3000);

// ---- the playing tab is lighter ----
await panel.mouse.move(5, 5);   // (under the pointer a tab takes the faint pink, playing or not)
await wait(200);
const bg = await panel.evaluate(() => {
  // colours as the browser gives them: rgb(…) in 0–255 or color(srgb …) in 0–1
  const lum = (c) => { const m = /(\d*\.?\d+)\D+(\d*\.?\d+)\D+(\d*\.?\d+)/.exec(c) || [0, 0, 0, 0]; const k = /^color\(/.test(c) ? 255 : 1; return Math.round((+m[1] + +m[2] + +m[3]) * k); };
  const probe = document.createElement('div'); probe.style.background = 'var(--sound-soft)'; document.body.append(probe);
  const soft = lum(getComputedStyle(probe).backgroundColor); probe.remove();
  const b = [...document.querySelectorAll('.sndbox')].find((x) => x.querySelector('.sndrow[title*="ready.html"]'));
  const other = [...document.querySelectorAll('.sndbox')].find((x) => x.querySelector('.sndrow[title*="clicky.html"]'));
  return { playing: b.classList.contains('playing'), it: lum(getComputedStyle(b).backgroundColor), soft,
    otherPlaying: other && other.classList.contains('playing') };
});
ok('the playing tab\'s box is lighter than the faint pink of the view', bg.playing && bg.it > bg.soft, JSON.stringify(bg));
await shot(panel, '153-ready-and-lighter');

// ---- the speed picked here stays when the player's click layer puts its own back ----
const clicky = pg('clicky');
const cid = await idOf('clicky');
await panel.evaluate((id) => visitPage({ tabId: id, allFrames: true }, pageMedia, ['rate', 1.5], 2500, 'MAIN'), cid);
await wait(300);
const rate = () => clicky.evaluate(() => document.getElementById('v').playbackRate);
ok('speed 1.5× set from the panel', (await rate()) === 1.5, String(await rate()));
await clicky.bringToFront();
await clicky.click('#layer', { position: { x: 300, y: 80 } });
await wait(300);
ok('  ...a click on the video (its click layer) does not put it back to 1×', (await rate()) === 1.5, String(await rate()));
await clicky.click('#menu');
await wait(300);
ok('  ...the player\'s own speed menu still works (2×)', (await rate()) === 2, String(await rate()));
await wait(1700);
await clicky.click('#layer', { position: { x: 300, y: 80 } });
await clicky.evaluate(() => { document.getElementById('v').playbackRate = 1; });
await wait(300);
ok('  ...and then 2× is the speed kept', (await rate()) === 2, String(await rate()));
await panel.bringToFront();

// ---- Full tab: the video on top, the page below ----
const page = pg('ready');
const rid = await idOf('ready');
const before = await page.evaluate(() => ({ html: document.documentElement.getAttribute('style'), body: document.body.getAttribute('style') }));
await panel.evaluate((id) => { fullSplit.on = true; fullSplit.h = {}; return fullTab(data.tabById[id], true); }, rid);
await wait(800);
await page.bringToFront();
const s1 = await page.evaluate(() => {
  const box = document.getElementById('player').getBoundingClientRect();
  const next = document.getElementById('next');
  next.scrollIntoView({ block: 'center' });
  const r = next.getBoundingClientRect();
  const hit = document.elementFromPoint(r.left + 5, r.top + r.height / 2);
  const b = document.body;
  return { boxTop: Math.round(box.top), boxH: Math.round(box.height), boxW: Math.round(box.width), H: innerHeight, W: innerWidth, r: window.__tgpRatio || 9 / 16,
    nextShown: hit === next && r.top > box.bottom, bodyScrolls: b.scrollHeight > b.clientHeight && getComputedStyle(b).overflowY === 'auto',
    htmlScrolls: document.documentElement.scrollHeight > innerHeight + 1, bar: !!document.querySelector('tabaton-split') };
});
const splitH = (o) => Math.round(o.H * Math.max(15, Math.min(90, Math.ceil(o.W * o.r / o.H * 100))) / 100);
ok('video on top: the player across the top of the tab, as tall as the video there (1.5.49), the page below it', s1.boxTop === 0 && s1.boxW === s1.W && Math.abs(s1.boxH - splitH(s1)) <= 3, JSON.stringify(s1));
ok('  ..."Next" under it can be reached and pressed', s1.nextShown);
ok('  ...only the page part scrolls, with a line to drag between them', s1.bodyScrolls && !s1.htmlScrolls && s1.bar, JSON.stringify(s1));
await shot(page, '153-split');
const line = await page.evaluate(() => { const r = document.querySelector('tabaton-split').getBoundingClientRect(); return { x: r.left + 200, y: r.top + r.height / 2 }; });
await page.mouse.move(line.x, line.y);
await page.mouse.down();
await page.mouse.move(line.x, line.y + 200, { steps: 8 });   // (1.5.49: the video starts as tall as it is at the tab's width, so it is pulled down)
await page.mouse.up();
await wait(200);
const h2 = await page.evaluate(() => Math.round(document.getElementById('player').getBoundingClientRect().height));
ok('  ...dragging the line down makes the video taller', h2 > s1.boxH + 90, `${s1.boxH} → ${h2}`);
await panel.bringToFront();
await panel.evaluate(() => checkFullTabs());
const kept = await panel.evaluate((id) => ({ tab: splitTabs.get(id), site: fullSplit.h.localhost || fullSplit.h['127.0.0.1'] }), rid);
ok('  ...the panel knows, and keeps that height for this tab (1.5.49: a new Full tab starts as tall as the video)', kept.tab > 0 && kept.tab < 90, JSON.stringify(kept));
await panel.locator('.sndbox', { has: panel.locator('.sndrow[title*="ready.html"]') }).hover();
await panel.locator('.sndbox', { has: panel.locator('.sndrow[title*="ready.html"]') }).locator('.sndsplit').click();
await wait(500);
const whole = await page.evaluate(() => ({ h: Math.round(document.getElementById('player').getBoundingClientRect().height), H: innerHeight, bar: !!document.querySelector('tabaton-split') }));
ok('the button again: the video takes the whole tab', whole.h === whole.H && !whole.bar, JSON.stringify(whole));
await page.bringToFront();
await page.keyboard.press('Escape');
await wait(300);
const after = await page.evaluate(() => ({ html: document.documentElement.getAttribute('style'), body: document.body.getAttribute('style'), h: Math.round(document.getElementById('player').getBoundingClientRect().height) }));
ok('Esc: the page is as it was', (after.html || '') === (before.html || '') && (after.body || '') === (before.body || '') && after.h === 315, JSON.stringify([before, after]));

// a lesson inside frames (a course site): the frame that holds it goes on top
await panel.bringToFront();
const course = await ctx.newPage();
await course.goto(run.base + 'course.html');
await wait(2500);
const coid = await idOf('course');
// (the way last used was the whole tab: on top is picked again)
await panel.evaluate(async (id) => { await refresh(); fullSplit.on = true; return fullTab(data.tabById[id], true); }, coid);
await wait(1200);
const c1 = await course.evaluate(() => { const r = document.getElementById('lti').getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height), H: innerHeight, W: innerWidth, r: window.__tgpRatio || 9 / 16, bodyFixed: getComputedStyle(document.body).position === 'fixed' }; });
ok('a course\'s lesson in frames: its frame on top, the course page below', c1.top === 0 && Math.abs(c1.h - splitH(c1)) <= 3 && c1.bodyFixed, JSON.stringify(c1));
await course.bringToFront();
await course.keyboard.press('Escape');
await wait(400);
const c2 = await course.evaluate(() => ({ h: Math.round(document.getElementById('lti').getBoundingClientRect().height), body: document.body.getAttribute('style') }));
ok('  ...Esc puts it back', c2.h === 330 && !c2.body, JSON.stringify(c2));

// the video taken off the page while it is on top (a "Next" that does not load a new page): the
// page gets its whole height back
await panel.bringToFront();
await panel.evaluate((id) => { fullSplit.on = true; return fullTab(data.tabById[id], true); }, rid);
await wait(600);
const on = await page.evaluate(() => getComputedStyle(document.body).position);
await page.evaluate(() => document.getElementById('player').remove());
await wait(1600);
const gone = await page.evaluate(() => ({ body: document.body.getAttribute('style') || '', html: document.documentElement.getAttribute('style') || '', bar: !!document.querySelector('tabaton-split') }));
ok('the video taken off the page: the page below gets its whole height back', on === 'fixed' && !gone.body && !gone.html && !gone.bar, JSON.stringify([on, gone]));

await finish(run);
