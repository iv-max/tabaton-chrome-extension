// Shared setup for the tests: a small web server for the pages in site/, Chromium with
// the extension loaded from the folder above this one, the side panel opened as a page
// with its errors collected, and PASS / FAIL lines with a total at the end.

import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const EXT = path.resolve(here, '..');
export const OUT = path.join(here, 'output');

function serve() {
  const root = path.join(here, 'site');
  const server = http.createServer((req, res) => {
    const name = path.basename(decodeURIComponent(new URL(req.url, 'http://x').pathname));
    const file = path.join(root, name);
    if (!/\.(html|webm)$/.test(name) || !fs.existsSync(file)) { res.writeHead(404); res.end(); return; }
    if (name.endsWith('.webm')) {
      // a small video file, with byte ranges, as a real server gives it (a player seeks with them)
      const size = fs.statSync(file).size;
      const m = /bytes=(\d*)-(\d*)/.exec(req.headers.range || '');
      if (m) {
        const start = m[1] ? Number(m[1]) : 0, end = m[2] ? Number(m[2]) : size - 1;
        res.writeHead(206, { 'content-type': 'video/webm', 'accept-ranges': 'bytes', 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
        fs.createReadStream(file, { start, end }).pipe(res);
      } else {
        res.writeHead(200, { 'content-type': 'video/webm', 'accept-ranges': 'bytes', 'content-length': size });
        fs.createReadStream(file).pipe(res);
      }
      return;
    }
    // a page named *-tt.html comes with the rule YouTube has: no HTML put in as a string (Trusted Types)
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8',
      ...(name.endsWith('-tt.html') ? { 'content-security-policy': "require-trusted-types-for 'script'" } : {}) });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done(server)));
}

// pages: names from site/ to open as tabs, in order; height: the panel's height in pixels
// profile: a folder to keep between two launches (a Chrome restart); otherwise a fresh one
// ext: the folder to load (the repository itself, or a store build)
export async function launch({ pages = [], height = 900, colorScheme = 'light', profile: keep = null, ext = EXT, firstRun = false, tips = false } = {}) {
  const server = await serve();
  const base = `http://127.0.0.1:${server.address().port}/`;
  const profile = keep || fs.mkdtempSync(path.join(os.tmpdir(), 'tgwm-test-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    // a screen bigger than the panel, as on a real computer (the pages see it as window.screen)
    channel: 'chromium', headless: true, viewport: { width: 360, height }, screen: { width: 1600, height: 1000 }, colorScheme,
    args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--autoplay-policy=no-user-gesture-required']
  });
  // the panel's own questions (core/dialog.js) are answered yes at once, as the browser's
  // confirm and prompt boxes are below; a test that wants to answer itself sets
  // window.__askByHand = true in the page first
  await ctx.addInitScript(() => {
    const yes = () => {
      if (window.__askByHand) return;
      const b = document.querySelector('#ask:not([hidden]) #askOk');
      if (b) b.click();
    };
    new MutationObserver(yes).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden'] });
  });
  let [sw] = ctx.serviceWorkers();
  if (!sw) sw = await ctx.waitForEvent('serviceworker');
  const id = sw.url().split('/')[2];
  // a fresh install starts the text one pixel smaller than Chrome's tab titles (features/startFont);
  // the tests keep the usual 14 unless they look at that first start themselves
  if (!firstRun) await sw.evaluate(async () => { const { zoom } = await chrome.storage.local.get('zoom'); if (!zoom) await chrome.storage.local.set({ zoom: 14 }); });
  // tips on hover (features/hoverTips) are on at first; a tip by the pointer would lie over the
  // next thing a test clicks, so the tests run with them off unless they look at them (tips: true)
  if (!firstRun && !tips) await sw.evaluate(async () => { const { settings } = await chrome.storage.local.get('settings'); if (!settings || settings.showTips === undefined) await chrome.storage.local.set({ settings: { ...(settings || {}), showTips: false } }); });

  const [first, ...rest] = pages;
  if (first) await ctx.pages()[0].goto(base + first + '.html');
  for (const n of rest) { const p = await ctx.newPage(); await p.goto(base + n + '.html'); }

  const panel = await ctx.newPage();
  const errors = [];
  panel.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  panel.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  panel.on('dialog', (d) => d.accept());
  await panel.goto(`chrome-extension://${id}/panel.html`);

  const close = async () => {
    await ctx.close();
    server.close();
    if (!keep) fs.rmSync(profile, { recursive: true, force: true });
  };
  // the Settings window, opened as a page of its own; its errors count as the panel's
  const settingsPage = async () => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push('settings pageerror: ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') errors.push('settings console: ' + m.text()); });
    p.on('dialog', (d) => d.accept());
    await p.goto(`chrome-extension://${id}/features/colors/settings.html`);
    await p.waitForTimeout(300);
    return p;
  };
  return { ctx, panel, base, errors, close, id, settingsPage, profile };
}

let passed = 0, failed = 0;
export function ok(name, cond, extra = '') {
  if (cond) passed++; else failed++;
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? '  ' + extra : ''));
}

// screenshots go to tests/output, for looking at by eye
export async function shot(panel, name, opts = {}) {
  fs.mkdirSync(OUT, { recursive: true });
  await panel.screenshot({ path: path.join(OUT, name + '.png'), ...opts });
}

// the last check of every file: the panel logged no errors
export async function finish({ errors, close }) {
  ok('no errors in the panel', errors.length === 0, JSON.stringify(errors));
  await close();
  console.log(`${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}
