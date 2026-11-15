// 1.5.2: AutoPause never mutes and no tab stays silenced by Tabaton; a tab muted in Chrome says so
// in the sound view and one click unmutes it; tabs keep their places on play and pause; a frame
// round the playing tab; AutoPause's look; one ↺ with a question in Recently closed.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'media'], height: 900 });
const { panel, ctx, base } = run;
const wait = (ms) => panel.waitForTimeout(ms);
const second = await ctx.newPage(); await second.goto(base + 'media.html?paused');
const first = ctx.pages().find((p) => p.url().endsWith('/media.html'));
await panel.bringToFront();
await wait(2000);
const paused = (p) => p.evaluate(() => document.getElementById('a').paused);
const play = (p, on) => p.evaluate((x) => { const a = document.getElementById('a'); return x ? a.play() : a.pause(); }, on);
const muted = () => panel.evaluate(async () => (await chrome.tabs.query({ muted: true })).length);
const order = () => panel.evaluate(() => [...document.querySelectorAll('.sndrow')].map((r) => r.title.split('\n')[1].replace(/.*\//, '')));

await panel.click('#soundBtn');
await wait(3500);

// ---- places: play and pause move no tab ----
const o1 = await order();
await play(first, false); await play(second, true);
await wait(3500);
const o2 = await order();
ok('a tab that starts playing keeps its place in the sound view', o1.length >= 2 && JSON.stringify(o1) === JSON.stringify(o2), JSON.stringify([o1, o2]));
ok('  ...and no tab opened by itself', (await panel.locator('.sndbox.open').count()) === 0);

// ---- the frame round the playing tab ----
const fr = await panel.evaluate(() => {
  const boxes = [...document.querySelectorAll('.sndbox')];
  const p = boxes.filter((b) => b.classList.contains('playing'));
  return { n: p.length, total: boxes.length, border: p[0] && getComputedStyle(p[0]).borderTopColor, run: p[0] && getComputedStyle(p[0], '::after').animationName };
});
ok('the playing tab, and only it, has a frame with a part running round', fr.n === 1 && fr.total >= 2 && !/, 0\)$/.test(fr.border) && fr.run === 'sndrun', JSON.stringify(fr));
await shot(panel, '152-playing-frame');

// ---- AutoPause's look ----
await panel.click('#sndAutoAll');
await wait(400);
const look = await panel.evaluate(() => {
  const b = document.getElementById('sndAutoAll');
  const cs = getComputedStyle(b);
  return { shadow: cs.boxShadow, icon: getComputedStyle(b.querySelector('.sndicon')).color, fg: getComputedStyle(document.body).color };
});
ok('Auto pressed: no outline, its signs in the text\'s colour', look.shadow === 'none' && look.icon === look.fg, JSON.stringify(look));

// ---- quick switching with AutoPause: no tab is left muted ----
for (let i = 0; i < 6; i++) { await play(i % 2 ? second : first, true); await wait(i % 3 ? 150 : 900); }
await wait(2500);
ok('AutoPause, two tabs started in turn quickly: no tab is muted in Chrome', (await muted()) === 0);
ok('  ...and one of them plays, the other is paused', (await paused(first)) !== (await paused(second)), JSON.stringify([await paused(first), await paused(second)]));

// ---- a tab muted in Chrome: said in the view, one click unmutes ----
const tid = await panel.evaluate(async () => { const t = (await chrome.tabs.query({})).find((x) => /media\.html$/.test(x.url)); await chrome.tabs.update(t.id, { muted: true }); return t.id; });
await wait(1500);
ok('a tab muted in Chrome shows a crossed speaker on its row', (await panel.locator('.sndmuted').count()) === 1);
await panel.click('.sndmuted');
await wait(800);
ok('  ...one click gives its sound back', (await muted()) === 0 && (await panel.locator('.sndmuted').count()) === 0);
// a mute this extension set is taken off by Default
await panel.evaluate((id) => chrome.tabs.update(id, { muted: true }), tid);
await wait(300);
await panel.click('#sndDefault');
await wait(300); if (await panel.locator('#askOk').isVisible()) await panel.click('#askOk');
await wait(1500);
ok('Default takes off a mute Tabaton set', (await muted()) === 0);

// ---- Recently closed › Sessions: ↺ asks how; a session's window stays on one line ----
await panel.click('#soundBtn');
await wait(600);
await panel.evaluate(() => { window.__askByHand = true; });
await panel.evaluate(async (base) => {
  const win = (u, name) => ({ wuid: crypto.randomUUID(), name, tabs: [{ url: base + u + '.html?a', title: u }, { url: base + u + '.html?b', title: u + ' 2' }] });
  await chrome.runtime.sendMessage({ type: 'importSessions', sessions: [{ sid: 'S152', endedAt: Date.now() - 1e6,
    windows: [win('alpha', 'A window with quite a long name that would not fit on one line of the panel'), win('beta', 'Trip')] }] });
}, base);
await wait(800);
await panel.evaluate(() => { const t = [...document.querySelectorAll('.cttab')].find((b) => b.textContent.startsWith('Sessions')); if (t) t.click(); });
await wait(300);
await panel.locator('.sessbox > .whead').first().click();
await wait(300);
const hs = await panel.evaluate(() => [...document.querySelectorAll('.sesswbox > .sesshead')].map((h) => {
  h.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  return { h: Math.round(h.getBoundingClientRect().height), btns: [...h.querySelectorAll('.actions button')].map((b) => b.title) };
}));
ok('a session\'s windows: each on one line whatever its name, with ↺ and ×', hs.length === 2 && Math.abs(hs[0].h - hs[1].h) <= 1 &&
  hs.every((x) => JSON.stringify(x.btns) === '["Restore this window","Remove from this session"]'), JSON.stringify(hs));
await panel.locator('.sessbox > .whead').first().hover();
await panel.locator('.sessbox > .whead button[title="Restore this session"]').click();
await wait(300);
const q = await panel.evaluate(() => ({ ok: document.getElementById('askOk').textContent, alt: document.getElementById('askAlt').textContent }));
ok('↺ on a session asks: Restore all windows / One window with groups', q.ok === 'Restore all windows' && q.alt === 'One window with groups', JSON.stringify(q));
await shot(panel, '152-session-ask');
await panel.evaluate(() => document.getElementById('askNo').click()); await wait(200);
await panel.locator('.sesswbox > .sesshead').first().hover();
await panel.locator('.sesswbox > .sesshead button[title="Restore this window"]').first().click();
await wait(300);
const qw = await panel.evaluate(() => ({ ok: document.getElementById('askOk').textContent, alt: document.getElementById('askAlt').textContent }));
ok('↺ on a session\'s window asks: Open as new window / Open as a group', qw.ok === 'Open as new window' && qw.alt === 'Open as a group', JSON.stringify(qw));
await panel.evaluate(() => document.getElementById('askNo').click()); await wait(200);

await finish(run);
