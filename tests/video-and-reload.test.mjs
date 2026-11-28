// Full tab (a video player stretched over its own tab), a sound tab's row staying put when its
// settings open, and Auto-reload: the form, the green mark with the time left, the × that stops
// it, and the way the time wanders around the time set.

import { launch, ok, shot, finish } from './lib.mjs';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const run = await launch({ pages: ['alpha', 'video'], height: 800 });
const { panel, ctx } = run;
const wait = (ms) => panel.waitForTimeout(ms);
const film = ctx.pages().find((p) => p.url().endsWith('/video.html'));
await panel.bringToFront();
await wait(1500);

// ---- the sound view: the row stays put, Full tab ----
await panel.click('#soundBtn');
await wait(3500);
const row = panel.locator('.sndbox', { has: panel.locator('.sndrow[title$="video.html"]') });
const places = () => row.evaluate((b) => [...b.querySelectorAll(':scope > .sndrow > *')]
  .map((e) => { const r = e.getBoundingClientRect(); return [Math.round(r.left * 10) / 10, Math.round(r.top * 10) / 10, Math.round(r.width * 10) / 10]; }));
// (the pointer stays on the row both times: on hover the row also shows the time)
await row.locator('.sndrow').hover();
await wait(200);
const p0 = await places();
await row.locator('.sndfold').click();
await wait(500);
const p1 = await places();
const steady = p0.length === p1.length && p0.every((x, i) => x.every((v, k) => Math.abs(v - p1[i][k]) < 0.6));
ok('opening a tab\'s settings moves nothing in its row', p0.length > 3 && steady, JSON.stringify({ p0, p1 }));
await row.locator('.sndfold').click();
await wait(400);

await panel.mouse.move(5, 5);
await wait(200);
const hidden = await row.locator('.sndfull').evaluate((b) => getComputedStyle(b).visibility);
await row.locator('.sndrow').hover();
await wait(200);
const shown = await row.locator('.sndfull').evaluate((b) => getComputedStyle(b).visibility);
const order = await row.evaluate((b) => [...b.querySelectorAll(':scope > .sndrow > button')].map((x) => x.className.split(' ')[0]));
ok('four corners left of play: only while the pointer is on the row', hidden === 'hidden' && shown === 'visible' &&
  order.indexOf('sndfull') === order.indexOf('sndplay') - 1, JSON.stringify({ hidden, shown, order }));

const playerBox = () => film.evaluate(() => {
  const r = document.querySelector('.player').getBoundingClientRect(), c = document.getElementById('ctl').getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height, vw: innerWidth, vh: innerHeight, W: innerWidth, H: innerHeight, r: window.__tgpRatio || 9 / 16, ctlBottom: Math.round(c.bottom) };
});
await panel.evaluate(() => { fullSplit.on = true; });   // (1.5.56: video on top only when last used)
await row.locator('.sndfull').click();
await wait(800);
let pb = await playerBox();
const splitH = (o) => Math.round(o.H * Math.max(15, Math.min(90, Math.ceil(o.W * o.r / o.H * 100))) / 100);
ok('Full tab: the player across the top of its tab, as tall as the video there (1.5.49), its own buttons along', pb.x === 0 && pb.y === 0 && pb.w === pb.vw && Math.abs(pb.h - splitH(pb)) <= 3 && Math.abs(pb.ctlBottom - pb.h) <= 1, JSON.stringify(pb));
await panel.mouse.move(5, 5);
await wait(300);
const onLook = await row.locator('.sndfull').evaluate((b) => ({ on: b.classList.contains('on'), vis: getComputedStyle(b).visibility, color: getComputedStyle(b).color }));
ok('  ...the button turns black and stays in sight while on', onLook.on && onLook.vis === 'visible' && onLook.color === 'rgb(32, 33, 36)', JSON.stringify(onLook));
await shot(film, 'full-tab');
await row.locator('.sndrow').hover();
await row.locator('.sndfull').click();
await wait(800);
pb = await playerBox();
ok('  ...pressed again, the player is small again', pb.w === 320 && pb.h === 180, JSON.stringify(pb));
await row.locator('.sndrow').hover();
await row.locator('.sndfull').click();
await wait(800);
await film.keyboard.press('Escape');
await wait(3500);
pb = await playerBox();
const offAgain = await row.locator('.sndfull').evaluate((b) => b.classList.contains('on'));
ok('  ...Esc in the tab puts it back too, and the button follows', pb.w === 320 && !offAgain, JSON.stringify({ pb, offAgain }));
await panel.click('#soundBtn');
await wait(800);

// ---- Auto-reload ----
const alphaId = await panel.evaluate(async () => (await chrome.tabs.query({ url: '*://*/alpha.html' }))[0].id);
await panel.evaluate((id) => {
  window.__reloads = 0;
  chrome.tabs.onUpdated.addListener((tid, ch) => { if (tid === id && ch.status === 'loading') window.__reloads++; });
}, alphaId);
const alphaRow = panel.locator('.tab', { hasText: 'Page alpha' }).first();
await alphaRow.click({ button: 'right' });
await wait(300);
const item = panel.locator('#menu > button', { hasText: 'Auto-reload' });
ok('a tab\'s menu has Auto-reload… under the reload items', await panel.evaluate(() => {
  const labels = [...document.querySelectorAll('#menu > button')].map((b) => b.textContent.trim());
  return labels.indexOf('Auto-reload…') === labels.indexOf('Hard reload (clear site data)') + 1;
}));
await item.click();
await wait(400);
const form = await panel.evaluate(() => {
  const f = document.querySelector('.arform');
  return f && { random: f.querySelector('.archeck input').checked, label: f.querySelector('.archeck').textContent.trim(),
    pct: f.querySelector('.arpct').textContent, nums: [...f.querySelectorAll('.arnum')].map((i) => i.value),
    go: f.querySelector('.argo').textContent };
});
ok('the form: "Randomize timing" on at ±30%, a timer of hours, minutes and seconds, Start', form && form.random &&
  form.label === 'Randomize timing' && form.pct === '±30%' && JSON.stringify(form.nums) === '["00","05","00"]' && form.go === 'Start', JSON.stringify(form));
const nums = panel.locator('.arform .arnum');
await nums.nth(1).fill('0');
await nums.nth(2).fill('1');
await panel.locator('.arform .arspin').nth(2).locator('.arstep.up').click();
const secs = await nums.nth(2).inputValue();
ok('  ...▲ counts a number up', secs === '02', secs);
await shot(panel, 'auto-reload-form');
await panel.locator('.arform .argo').click();
await wait(500);
const rec = await panel.evaluate(async (id) => (await chrome.storage.session.get('autoReload')).autoReload[id], alphaId);
ok('Start: the tab reloads every 2 seconds, ±30%', rec && rec.every === 2 && rec.spread === 30 && rec.next > Date.now() - 5000, JSON.stringify(rec));
await wait(800);
await panel.mouse.move(5, 5);
await wait(200);
const rest = await panel.evaluate(() => {
  const r = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('Page alpha'));
  const a = r && r.querySelector('.arl');
  return a && { icon: getComputedStyle(a.querySelector('.arlicon svg')).animationName, time: getComputedStyle(a.querySelector('.arltime')).display,
    color: getComputedStyle(a).color, beforeMem: !!(a.nextElementSibling && a.nextElementSibling.matches('.tabacts, .perfval')) };
});
ok('  ...a green sign pulses on the tab, left of the memory', rest && rest.icon === 'notepulse' && rest.time === 'none' && rest.color === 'rgb(24, 128, 56)' && rest.beforeMem, JSON.stringify(rest));
await panel.locator('.tab', { hasText: 'Page alpha' }).first().hover();
await wait(1200);
const hover = await panel.evaluate(() => {
  const r = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('Page alpha'));
  const a = r.querySelector('.arl');
  return { time: a.querySelector('.arltime').textContent, x: getComputedStyle(a.querySelector('.arlx')).display,
    xLeft: a.querySelector('.arlx').getBoundingClientRect().left < a.querySelector('.arltime').getBoundingClientRect().left };
});
ok('  ...on hover: a ×, then the time to the next reload', /^0:00:0\d$/.test(hover.time) && hover.x !== 'none' && hover.xLeft, JSON.stringify(hover));
await wait(5000);
const reloads = await panel.evaluate(() => window.__reloads);
ok('  ...and it does reload', reloads >= 2, String(reloads));
await panel.locator('.tab', { hasText: 'Page alpha' }).first().hover();
await wait(300);
await panel.locator('.tab', { hasText: 'Page alpha' }).first().locator('.arlx').click();
await wait(800);
const stopped = await panel.evaluate(async (id) => ({ rec: ((await chrome.storage.session.get('autoReload')).autoReload || {})[id] || null,
  mark: !!document.querySelector('.arl'), n: window.__reloads }), alphaId);
await wait(4000);
const later = await panel.evaluate(() => window.__reloads);
ok('the × stops it: no mark, no more reloads', !stopped.rec && !stopped.mark && later === stopped.n, JSON.stringify({ stopped, later }));

// the time wanders around the time set: never three times in a row on the same side, never very short
const code = fs.readFileSync(path.join(here, '..', 'features', 'reload', 'bg.js'), 'utf8');
const box = { chrome: { storage: { session: { get: async () => ({}), set: async () => {} } },
  alarms: { create() {}, clear: async () => {}, onAlarm: { addListener() {} } },
  tabs: { onRemoved: { addListener() {} }, reload: async () => {}, get: async () => ({}) } }, HANDLERS: {}, setTimeout, clearTimeout, Math, Date };
vm.createContext(box);
vm.runInContext(code + '\nthis.nextReloadDelay = nextReloadDelay;', box);
const base = 90000;
const r2 = { every: base / 1000, spread: 100, run: null };
let worst = 0, shortest = Infinity, longest = 0, same = 0, last = 0;
for (let i = 0; i < 5000; i++) {
  const d = box.nextReloadDelay(r2);
  const side = d < base ? -1 : 1;
  same = side === last ? same + 1 : 1;
  last = side;
  worst = Math.max(worst, same);
  shortest = Math.min(shortest, d);
  longest = Math.max(longest, d);
}
ok('random timing: never more than twice in a row earlier, or later; never very short', worst <= 2 && shortest >= base * 0.25 && longest <= base * 2,
  JSON.stringify({ worst, shortest, longest }));
const exact = { every: 5, spread: 0, run: null };
ok('  ...without it, exactly the time set', box.nextReloadDelay(exact) === 5000);

await finish(run);
