// Temporary: why the held-drag outline test fails on GitHub only. Prints what the panel sees.
import { launch, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta', 'course'], height: 900 });
const { panel } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await wait(2000);
const log = (k, v) => console.log('DBG', k, JSON.stringify(v));
await panel.evaluate(async () => {
  window.__ev = [];
  for (const t of ['dragstart', 'dragenter', 'dragover', 'drop', 'dragend', 'mousedown', 'mouseup', 'pointerdown'])
    document.addEventListener(t, (e) => { if (window.__ev.length < 400) window.__ev.push(t + ':' + (e.target.className || e.target.tagName)); }, true);
  const w = await chrome.windows.create({ url: 'about:blank', focused: false });
  window.__w2 = w.id;
  window.__focus = [];
  chrome.windows.onFocusChanged.addListener((id) => window.__focus.push(id));
});
await wait(1500);
await panel.bringToFront();
const w2 = await panel.evaluate(() => window.__w2);
log('state', await panel.evaluate((id) => ({
  cur: data.currentWindowId, w2: id, wins: data.windows.map((w) => [w.id, w.focused]), focus: window.__focus,
  wmFocus: typeof wmFocus !== 'undefined' ? wmFocus : 'none',
  boxes: [...document.querySelectorAll('.winbox')].map((b) => [b.dataset.win, b.className]),
  hasFocus: document.hasFocus(), vis: document.visibilityState
}), w2));
const folded = panel.locator(`.winbox[data-win="${w2}"] > .whead`);
const fb = await folded.boundingBox();
const tb = await panel.locator('.tab[data-tid]', { hasText: 'Page theta' }).first().boundingBox();
log('boxes', { fb, tb, inner: await panel.evaluate(() => [innerWidth, innerHeight, scrollY]) });
log('atHead', await panel.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e && (e.className + ' < ' + (e.parentElement && e.parentElement.className)); }, [fb.x + 60, fb.y + fb.height / 2]));
await panel.mouse.move(tb.x + 40, tb.y + tb.height / 2);
await panel.mouse.down();
await panel.mouse.move(tb.x + 50, tb.y + tb.height / 2 - 8, { steps: 4 });
log('afterStart', await panel.evaluate(() => ({ drag: typeof drag !== 'undefined' ? { ...drag, el: undefined } : 'none', cls: document.body.className })));
await panel.mouse.move(fb.x + 60, fb.y + fb.height / 2, { steps: 12 });
await wait(300);
log('at300', await panel.evaluate((id) => ({
  springing: [...document.querySelectorAll('.springing')].map((e) => e.className),
  ring: !!document.querySelector('.springring'),
  box: document.querySelector(`.winbox[data-win="${id}"]`).className,
  under: (() => { const r = document.querySelector(`.winbox[data-win="${id}"] > .whead`).getBoundingClientRect(); const e = document.elementFromPoint(r.x + 60, r.y + r.height / 2); return e && (e.className + ' < ' + (e.parentElement && e.parentElement.className)); })(),
  ev: window.__ev.slice(-30), bodyCls: document.body.className
}), w2));
await wait(1500);
log('at1800', await panel.evaluate((id) => ({ box: document.querySelector(`.winbox[data-win="${id}"]`).className, ev: window.__ev.slice(-10) }), w2));
await panel.mouse.up();
await wait(500);
log('errors', run.errors);
await finish(run);
