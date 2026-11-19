// The sound view: which tabs it lists, play/pause, Solo, ×, the folded settings with Bypass on
// by default, hints, the ducker, Bypass all, Default, search and the way back.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'media'], height: 900 });
const { panel, ctx, base } = run;
const paused = await ctx.newPage(); await paused.goto(base + 'media.html?paused');
const second = await ctx.newPage(); await second.goto(base + 'media.html?b');
const first = ctx.pages().find((p) => p.url().endsWith('/media.html'));
// a page busy for a minute, on another site so it runs in a process of its own
const stuck = await ctx.newPage();
await stuck.goto(base.replace('127.0.0.1', 'localhost') + 'stuck.html?stuck');
await panel.bringToFront();
await panel.waitForTimeout(2500);
const wait = (ms) => panel.waitForTimeout(ms);
const audioOf = (p) => p.evaluate(() => { const a = document.getElementById('a'); return { paused: a.paused, volume: Math.round(a.volume * 1000) / 1000 }; });
const rows = () => panel.evaluate(() => [...document.querySelectorAll('.sndbox')].map((b) => ({
  url: b.querySelector('.sndrow').title.split('\n').pop().split('/').pop(),
  play: (b.querySelector('.sndplay') || {}).title || null,
  note: b.querySelector('.sndfold').classList.contains('note')
})));
const rowOf = (suffix) => panel.locator('.sndbox', { has: panel.locator(`.sndrow[title$="${suffix}"]`) });

// into the view: a stuck page cannot hold up the others
await panel.click('#soundBtn');
await wait(4500);
const look = await panel.evaluate(() => ({
  on: document.body.classList.contains('audioview'),
  bg: getComputedStyle(document.body).backgroundImage,
  t: getComputedStyle(document.querySelector('#soundBtn .tlabel')).display,
  show: getComputedStyle(document.getElementById('show')).display,
  top: ['sndDefault', 'sndBypass', 'sndAutoAll', 'sndDuckOff', 'sndSoloOff'].map((id) => getComputedStyle(document.getElementById(id)).display),
  // the sound buttons have a row of their own, under the search buttons
  ownRow: document.querySelector('.sndtools').getBoundingClientRect().top >= document.getElementById('moreBtn').getBoundingClientRect().bottom - 1,
  heights: ['expandBtn', 'collapseBtn', 'zoomOut', 'zoomIn', 'bmBtn', 'moreBtn', 'sndPlayAll', 'sndDefault', 'sndBypass', 'sndAutoAll', 'sndDuckOff', 'sndSoloOff']
    .map((id) => Math.round(document.getElementById(id).getBoundingClientRect().height)),
  tHeight: Math.round(document.getElementById('soundBtn').getBoundingClientRect().height)
}));
ok('♪ opens the sound view: coral wash, the Tabaton T to go back, four sound buttons on a row of their own',
  look.on && /255, 127, 80, 0\.14/.test(look.bg) && look.t !== 'none' && look.show === 'none' && look.top.every((d) => d !== 'none') && look.ownRow, JSON.stringify(look));
ok('  ...the buttons are one height (within a pixel), T just as tall', Math.max(...look.heights) - Math.min(...look.heights) <= 1 && Math.abs(look.tHeight - look.heights[0]) <= 1, JSON.stringify(look));
let r = await rows();
ok('lists the playing and the paused tabs, not the silent one, even with a stuck page open', r.length === 3 && !r.some((x) => x.url === 'alpha.html') &&
  r.filter((x) => x.play === 'Pause').length === 2 && r.filter((x) => x.play === 'Play').length === 1, JSON.stringify(r));

// play and pause
await rowOf('media.html?paused').locator('.sndplay').click();
await wait(800);
ok('Play starts the paused page', !(await audioOf(paused)).paused);
await rowOf('media.html?paused').locator('.sndplay').click();
await wait(800);
ok('Pause stops it again', (await audioOf(paused)).paused);

// the folded settings: Bypass on, the rest asleep until it goes through the panel
await rowOf('media.html?b').locator('.sndfold').click();
await wait(500);
let st = await panel.evaluate(() => {
  const box = document.querySelector('.sndbox.open');
  return { bypass: box.querySelector('.sndbypass input').checked, asleep: box.querySelector('.sndroute').classList.contains('asleep'),
    wake: [...box.querySelectorAll('.sndroute input, .sndroute select')].every((c) => c.tabIndex === -1), bar: !document.getElementById('soundBar').hidden,
    note: document.getElementById('soundNote').textContent, defaults: box.querySelectorAll('.snddef').length,
    round: getComputedStyle(box.querySelector('.sndplay')).borderRadius, aside: (box.querySelector('.sndaside') || {}).textContent };
});
ok('Bypass is on by default; volume, balance and device sleep, no Default buttons', st.bypass && st.asleep && st.wake && st.defaults === 0, JSON.stringify(st));
ok('  ...a short note right by Bypass, and a round play button', /Untick/.test(st.aside || '') && st.round === '50%', JSON.stringify(st));
ok('  ...and the bar explains that Chrome will ask for permission', st.bar && /permission/.test(st.note), st.note);
await panel.locator('.sndbox.open .sndopt').first().hover();
await wait(200);
const hint = await panel.evaluate(() => document.getElementById('soundHint').textContent);
ok('hovering a control explains it at the bottom, double-click included', /Volume of this tab/.test(hint) && /Double-click/.test(hint), hint);
await shot(panel, 'sound-view');

// the ducker on the first page: the second gets quieter while it plays
await rowOf('/media.html').locator('.sndfold').click();
await wait(400);
await rowOf('/media.html').locator('.sndducker .sndcheck', { hasText: 'Ducker' }).locator('input').check();
await wait(4500);
let v = await audioOf(second);
r = await rows();
ok('Ducker: another playing tab drops to 3 of 10 (Dim others to 3)', Math.abs(v.volume - 0.3) < 0.01, JSON.stringify(v));
ok('  ...the ducker tab shows a duck and a pulsing note', await panel.evaluate(() => !!document.querySelector('.sndduck')) &&
  r.find((x) => x.url === 'media.html').note, JSON.stringify(r));
await panel.click('#sndDuckOff');
await wait(3000);
v = await audioOf(second);
ok('Remove duckers: its volume comes back', v.volume === 1, JSON.stringify(v));

// Solo: S keeps a tab playing and pauses the others; S works like a checkbox; the last S off,
// or the crossed S, plays again what Solo paused
const soloState = () => panel.evaluate(async () => (await chrome.storage.session.get('audio')).audio.solo || []);
await rowOf('/media.html').locator('.sndsolo').click();
await wait(2500);
let a1 = await audioOf(first), a2 = await audioOf(second);
ok('Solo: S keeps this tab playing and pauses the other', !a1.paused && a2.paused && (await audioOf(paused)).paused, JSON.stringify({ a1, a2 }));
const soloLook = await panel.evaluate(() => {
  const on = document.querySelector('.sndsolo.on');
  return { anim: on && getComputedStyle(on).animationName, off: document.getElementById('sndSoloOff').disabled,
    pulse: getComputedStyle(document.querySelector('#soundBtn svg')).animationName };
});
ok('  ...S pulses and the crossed S is ready', soloLook.anim === 'notepulse' && !soloLook.off, JSON.stringify(soloLook));
await rowOf('media.html?b').locator('.sndsolo').click();
await wait(2500);
a1 = await audioOf(first); a2 = await audioOf(second);
ok('  ...S on a second tab adds it: both play', !a1.paused && !a2.paused && (await soloState()).length === 2, JSON.stringify({ a1, a2 }));
await rowOf('media.html?b').locator('.sndsolo').click();
await wait(2500);
a2 = await audioOf(second);
ok('  ...S off on it again: paused again, the first keeps its S', a2.paused && (await soloState()).length === 1, JSON.stringify(a2));
await panel.click('#sndSoloOff');
await wait(2500);
a2 = await audioOf(second);
const after = await soloState();
ok('  ...the crossed S takes every S off and the paused tab plays again', !a2.paused && after.length === 0 &&
  await panel.evaluate(() => document.getElementById('sndSoloOff').disabled && !document.querySelector('.sndsolo.on')), JSON.stringify({ a2, after }));

// Bypass all: lit while on, every Bypass box locked on
await panel.click('#sndBypass');
await wait(700);
st = await panel.evaluate(() => ({ pressed: document.getElementById('sndBypass').getAttribute('aria-pressed'),
  boxes: [...document.querySelectorAll('.sndbypass input')].map((i) => i.checked && i.disabled) }));
ok('Bypass all: the button lights up, every Bypass is on and locked', st.pressed === 'true' && st.boxes.length === 2 && st.boxes.every(Boolean), JSON.stringify(st));
await panel.click('#sndBypass');
await wait(700);
ok('  ...pressed again it goes faded', await panel.evaluate(() => document.getElementById('sndBypass').getAttribute('aria-pressed')) === 'false');

// a changed tab makes ♪ pulse in the normal view; Default clears it
await rowOf('/media.html').locator('.sndducker .sndcheck', { hasText: 'Ducker' }).locator('input').check();
await wait(500);
await panel.click('#soundBtn');
await wait(800);
const pulse = await panel.evaluate(() => getComputedStyle(document.querySelector('#soundBtn svg')).animationName);
ok('back in the tab view, ♪ pulses while a tab is set up', pulse === 'notepulse', pulse);
await panel.click('#soundBtn');
await wait(2500);
await panel.click('#sndDefault');
await wait(1500);
st = await panel.evaluate(async () => ({ state: (await chrome.storage.session.get('audio')).audio, changed: document.getElementById('soundBtn').classList.contains('changed') }));
ok('Default puts every tab back to normal', st.state && Object.keys(st.state.tabs).length === 0 && !st.changed, JSON.stringify(st));

// search, ×, empty
await panel.fill('#search', 'zzzz');
await wait(600);
ok('search finds nothing for nonsense', /No tabs with sound match/.test(await panel.evaluate(() => document.getElementById('list').textContent)));
await panel.fill('#search', 'Lecture');
await wait(600);
ok('search by title keeps the sound tabs', (await rows()).length === 3);
await panel.fill('#search', '');
await rowOf('media.html?b').locator('.sndx').click();
await wait(3500);
ok('× closes the tab', (await rows()).length === 2 && second.isClosed());
await panel.evaluate(async () => {
  for (const t of await chrome.tabs.query({ url: '*://*/media.html*' })) await chrome.tabs.remove(t.id);
});
await wait(3500);
ok('nothing with sound: "No tabs with active sound"', /No tabs with active sound/.test(await panel.evaluate(() => document.getElementById('list').textContent)));
await panel.click('#soundBtn');
await wait(800);
ok('T takes you back to all tabs', await panel.evaluate(() => !document.body.classList.contains('audioview') && !!document.querySelector('.winbox')));
await finish(run);
