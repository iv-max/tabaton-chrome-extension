// Version 1.39: Full tab on a course site, where the lesson's player sits in a frame inside a frame
// from another site, under a menu, a field and a fixed bar that the page draws above its content:
// the video covers them all (the page's top layer), our button in its corner and Esc (inside the
// player or on the page itself) put the whole tab back, and the panel notices. And the speed: a
// player that puts its own speed back keeps the one picked in the panel, until its own menu is used.

import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'course'], height: 860 });
const { panel, ctx } = run;
const wait = (ms) => panel.waitForTimeout(ms);
const page = ctx.pages().find((p) => p.url().endsWith('/course.html'));
await page.setViewportSize({ width: 900, height: 640 });
await wait(2500);
const tool = () => page.frames().find((f) => f.url().endsWith('/course-tool.html'));
const player = () => page.frames().find((f) => f.url().endsWith('/course-player.html'));
ok('the course page holds its player in a frame from another site, inside another frame', !!tool() && !!player() &&
  new URL(tool().url()).hostname !== new URL(page.url()).hostname, JSON.stringify(page.frames().map((f) => f.url())));

await panel.bringToFront();
await panel.click('#soundBtn');
await wait(4000);
const tabId = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/course.html' }))[0].id);
ok('the sound view finds the lesson', await panel.evaluate((id) => !!sound.found[id], tabId));

// what the page shows at its menu, its field and its bar
const covered = () => page.evaluate(() => {
  const at = (x, y) => { const e = document.elementFromPoint(x, y); return e ? (e.id || e.tagName.toLowerCase()) : null; };
  return { menu: at(40, 30), field: at(260, 420), bar: at(450, innerHeight - 20), top: document.getElementById('lti').matches(':popover-open') };
});
const full = async () => {
  await panel.evaluate((id) => fullTab(data.tabById[id], true), tabId);
  await wait(1200);
};
const allBack = async () => ({ page: await covered(), tool: await tool().evaluate(() => !!window.__tgpFull),
  player: await player().evaluate(() => ({ full: !!window.__tgpFull, exit: !!document.querySelector('tabaton-exit') })) });

await full();
const on = await covered();
// (1.5.56: the first Full tab fills the whole tab, the page's bar too; "on top" only by choice)
ok('Full tab: the video covers the whole tab the first time, the menu, the field the page draws above its content and its bar', on.menu === 'lti' && on.field === 'lti' && on.bar === 'lti' && on.top, JSON.stringify(on));
const mid = await tool().evaluate(() => { const e = document.elementFromPoint(innerWidth / 2, innerHeight / 2); return e && (e.id || e.tagName); });
ok('  ...the frame in between stretches the player\'s frame too', mid === 'player', String(mid));
await page.bringToFront();
await page.mouse.move(300, 300);
await page.mouse.move(320, 310);
await wait(300);
await shot(page, 'full-tab-course');

// our button, top right of the video
await page.mouse.move(860, 40);
await wait(200);
await page.mouse.click(870, 30);
await wait(700);
const byButton = await allBack();
ok('our button in the corner puts the whole tab back', byButton.page.menu !== 'lti' && !byButton.page.top && !byButton.tool && !byButton.player.full && !byButton.player.exit, JSON.stringify(byButton));
await panel.bringToFront();
await wait(3800);
ok('  ...and the panel sees it within a few seconds', await panel.evaluate((id) => !fullTabs.has(id), tabId));

// Esc inside the player
await full();
await page.bringToFront();
await page.mouse.click(450, 300);
await page.keyboard.press('Escape');
await wait(700);
const byEsc = await allBack();
ok('Esc inside the player puts back the whole tab, frames and page', byEsc.page.menu !== 'lti' && !byEsc.page.top && !byEsc.tool && !byEsc.player.full, JSON.stringify(byEsc));

// Esc on the page itself
await full();
await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })));
await wait(700);
const byTopEsc = await allBack();
ok('Esc on the page itself puts the player back too', byTopEsc.page.menu !== 'lti' && !byTopEsc.tool && !byTopEsc.player.full && !byTopEsc.player.exit, JSON.stringify(byTopEsc));

// ---- the speed of a player that keeps its own ----
await panel.bringToFront();
await panel.evaluate((id) => playerDo(data.tabById[id], 'rate', 1.5), tabId);
await wait(800);
const rate1 = await player().evaluate(() => document.getElementById('v').playbackRate);
await wait(1500);
const rate2 = await player().evaluate(() => document.getElementById('v').playbackRate);
ok('the speed picked in the panel holds against a player that puts its own back', rate1 === 1.5 && rate2 === 1.5, JSON.stringify({ rate1, rate2 }));
await wait(1200);
const shown = await panel.evaluate((id) => sound.found[id] && sound.found[id].info && sound.found[id].info.rate, tabId);
ok('  ...and the panel shows it', shown === 1.5, String(shown));
await page.bringToFront();
await player().click('#own');
await wait(500);
const rate3 = await player().evaluate(() => document.getElementById('v').playbackRate);
ok('  ...until the player\'s own menu picks another', rate3 === 1.25, String(rate3));

await finish(run);
