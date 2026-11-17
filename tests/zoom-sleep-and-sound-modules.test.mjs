// Version 1.38: the zoom of a tab is always the rightmost thing on its row and stays put on hover
// (the memory sits left of it and turns into the buttons); a sleeping tab's 💤 stays on the right
// (since 1.39 again: the space left of the icon is the speaker's); in the sound view the whole tab
// lights up wherever the pointer is on it; and sound is three modules (Playing Tabs, Playing Tabs
// Plus, audio routing), each one bringing its own part of the view.

import { launch, ok, shot, finish } from './lib.mjs';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const run = await launch({ pages: ['alpha', 'beta', 'gamma', 'long'], height: 860 });
const { panel } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await panel.bringToFront();
await wait(2000);

// ---- the zoom: at the right end, never moving ----
await panel.click('#zoomBtn');
await wait(900);
const rowSel = (name) => `.tab:has(.tname:text-is("${name}"))`;
const zoomAt = (name) => panel.evaluate((name) => {
  const r = [...document.querySelectorAll('.tab')].find((x) => x.querySelector('.tname') && x.querySelector('.tname').textContent === name);
  const z = r && r.querySelector('.zoomrow');
  const m = r && r.querySelector('.perfval');
  const a = r && r.querySelector('.tabacts');
  return z && { last: r.lastElementChild === z, right: z.getBoundingClientRect().right, left: z.getBoundingClientRect().left,
    rowRight: r.getBoundingClientRect().right, mem: m ? m.getBoundingClientRect().right <= z.getBoundingClientRect().left + 0.5 : null,
    acts: a && getComputedStyle(a).display !== 'none' ? a.getBoundingClientRect().right <= z.getBoundingClientRect().left + 0.5 : null };
}, name);
await panel.mouse.move(5, 5);
await wait(200);
const before = await zoomAt('Page beta');
ok('the zoom is the last thing on a tab\'s row, at its right end', before && before.last && before.rowRight - before.right < 12, JSON.stringify(before));
ok('  ...the tab\'s memory sits left of it', before && before.mem !== false, JSON.stringify(before));
await panel.locator(rowSel('Page beta')).hover({ position: { x: 60, y: 5 } });
await wait(250);
const hovered = await zoomAt('Page beta');
ok('  ...on hover the buttons come left of it and the zoom does not move', hovered && hovered.acts === true &&
  Math.abs(hovered.left - before.left) < 0.5 && Math.abs(hovered.right - before.right) < 0.5, JSON.stringify({ before, hovered }));
await shot(panel, 'zoom-right-end');
await panel.click('#zoomBtn');
await wait(300);

// ---- 💤 left of the icon; a pinned tab keeps its pin there ----
// (the tabs are shown asleep, one of them pinned, as the list gets them from Chrome: headless
// Chrome does not survive a real discard)
const sleep = await panel.evaluate(() => {
  for (const t of Object.values(data.tabById)) {
    if (/alpha\.html/.test(t.url)) t.discarded = true;
    if (/gamma\.html/.test(t.url)) { t.discarded = true; t.pinned = true; }
  }
  render();
  const find = (n) => [...document.querySelectorAll('.tab')].find((x) => x.querySelector('.tname') && x.querySelector('.tname').textContent.includes(n));
  const look = (r) => {
    if (!r) return null;
    const img = r.querySelector('img').getBoundingClientRect(), name = r.querySelector('.tname').getBoundingClientRect();
    const left = r.querySelector('.sleepmark'), right = r.querySelector('.state');
    return { asleep: r.classList.contains('discarded'), left: left ? left.getBoundingClientRect().right <= img.left + 0.5 : false,
      right: right ? right.getBoundingClientRect().left >= name.right - 0.5 : false, pin: !!r.querySelector('.pin') };
  };
  return { plain: look(find('alpha')), pinned: look(find('gamma')) };
});
// (1.38 put it left of the icon; 1.39 puts it back on the right: that space is the speaker's)
ok('a sleeping tab shows 💤 at the right end, the space left of its icon stays free', sleep.plain && sleep.plain.asleep && !sleep.plain.left && sleep.plain.right, JSON.stringify(sleep.plain));
ok('  ...a pinned sleeping tab too, its pin on the left', sleep.pinned && sleep.pinned.asleep && sleep.pinned.pin && !sleep.pinned.left && sleep.pinned.right, JSON.stringify(sleep.pinned));
await shot(panel, 'sleep-right');

// ---- the sound view: the whole tab lights up under the pointer ----
await panel.click('#soundBtn');
await wait(3500);
const boxSel = '.sndbox:has(.sndrow[title$="long.html"])';
const bg = () => panel.evaluate((sel) => getComputedStyle(document.querySelector(sel)).backgroundColor, boxSel);
await panel.mouse.move(5, 5);
await wait(200);
const rest = await bg();
await panel.locator(boxSel + ' .sndquick .sndopt').first().hover();
await wait(200);
const onVolume = await bg();
await panel.locator(boxSel + ' .sndrow .tname').hover();
await wait(200);
const onName = await bg();
ok('in the sound view, the pointer on a tab\'s Volume lights up the whole tab, as on its name', onVolume !== rest && onVolume === onName && onVolume !== 'rgba(0, 0, 0, 0)',
  JSON.stringify({ rest, onVolume, onName }));
await panel.evaluate(() => { for (const id of Object.keys(sound.found)) sound.open.add(Number(id)); render(); });
await wait(400);
await panel.locator(boxSel + ' .sndctl .sndducker').hover();
await wait(200);
const openBg = await bg();
ok('  ...an open tab too, from its settings', openBg === onName, JSON.stringify({ openBg, onName }));
await shot(panel, 'sound-whole-tab-hover');

// ---- each sound module brings its own part ----
const parts = await panel.evaluate(() => {
  const box = document.querySelector('.sndbox.open');
  return { solo: !!box.querySelector('.sndsolo'), ducker: !!box.querySelector('.sndducker'), bypass: !!box.querySelector('.sndbypass'),
    route: !!box.querySelector('.sndroute'), top: [...document.querySelector('.sndtools').children].map((b) => b.id),
    order: [...box.querySelector('.sndctl').children].map((c) => c.className.split(' ').find((k) => k.startsWith('snd')) || c.className) };
});
ok('the open tab: player and Volume (Playing Tabs), Ducker (Plus), then Bypass, Balance and Device (audio routing)',
  parts.solo && parts.ducker && parts.bypass && parts.route && JSON.stringify(parts.order) === '["sndbtns","sndopt","sndducker","sndbypass","sndroute"]', JSON.stringify(parts));
ok('  ...the second row keeps its order across the three modules', JSON.stringify(parts.top) === '["sndDefault","sndBypass","sndAutoAll","sndPlayAll","sndDuckOff","sndSoloOff"]', JSON.stringify(parts.top));
const foot = await panel.evaluate(() => document.getElementById('stats').textContent);
ok('  ...the bottom line counts the tabs with sound and those through the panel', /^Tabs with sound \d+ · through the panel \d+$/.test(foot), foot);

await run.close();

// ---- the store releases 1.6.0 (Playing Tabs) and 1.6.1 (+ Plus): the view works without the rest ----
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'tabaton-sound-'));
const errors = [];
let lastRun = null;
for (const v of ['1.6.0', '1.6.1']) {
  fs.writeFileSync(path.join(tmp, v + '.json'), JSON.stringify({ version: v }));
  execFileSync(process.execPath, [path.join(ROOT, 'tools/build-store.mjs'), path.join(tmp, v + '.json'), path.join(tmp, v)], { stdio: 'pipe' });
  const r = await launch({ pages: ['alpha', 'long'], ext: path.join(tmp, v) });
  await r.panel.bringToFront();
  await r.panel.waitForTimeout(1500);
  await r.panel.click('#soundBtn');
  await r.panel.waitForTimeout(3500);
  await r.panel.locator('.sndbox:has(.sndrow[title$="long.html"]) .sndfold').click();
  await r.panel.waitForTimeout(500);
  await r.panel.locator('.sndbox.open .sndopt').first().hover();
  await r.panel.waitForTimeout(200);
  const look = await r.panel.evaluate(() => {
    const box = document.querySelector('.sndbox.open');
    return { tabs: document.querySelectorAll('.sndbox').length, player: !!box.querySelector('.sndbtns'), volume: !!box.querySelector('.sndopt'),
      solo: !!box.querySelector('.sndsolo'), ducker: !!box.querySelector('.sndducker'), bypass: !!box.querySelector('.sndbypass'),
      top: [...document.querySelector('.sndtools').children].map((b) => b.id), hint: document.getElementById('soundHint').textContent,
      foot: document.getElementById('stats').textContent };
  });
  const want = v === '1.6.0' ? { solo: false, ducker: false, top: '["sndPlayAll"]' } : { solo: true, ducker: true, top: '["sndAutoAll","sndPlayAll","sndDuckOff","sndSoloOff"]' };
  ok(`store ${v}: the sound view lists the tab with its player and Volume` + (v === '1.6.0' ? ', no solo, ducker or Bypass' : ', solo and Ducker, no Bypass'),
    look.tabs === 1 && look.player && look.volume && look.solo === want.solo && look.ducker === want.ducker && !look.bypass && JSON.stringify(look.top) === want.top, JSON.stringify(look));
  ok(`  ...its hints and bottom line speak of nothing it does not have`, /the player's own/.test(look.hint) && !/Bypass|panel/.test(look.hint) && /^Tabs with sound 1$/.test(look.foot), JSON.stringify(look));
  await r.panel.locator('.sndbox.open .sndplay').click();
  await r.panel.waitForTimeout(800);
  ok('  ...pause works', await r.panel.evaluate(() => Object.values(sound.found).some((f) => f.media && !f.playing)));
  errors.push(...r.errors.map((e) => v + ': ' + e));
  if (v === '1.6.1') lastRun = r; else await r.close();
}
lastRun.errors.length = 0;
lastRun.errors.push(...errors);
fs.rmSync(tmp, { recursive: true, force: true });
await finish(lastRun);
