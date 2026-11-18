// 1.5.7: the window's mark takes the number's place in "Win 2"; the window in focus has no outline
// and nothing folds by itself; the toolbar icon keeps Tabaton's own icon with the mark in its corner;
// the sound view's rows stay on one line at the biggest text, the Autopause box whole.
import { launch, ok, shot, finish } from './lib.mjs';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const run = await launch({ pages: ['alpha', 'long'], height: 860 });
const { panel, base, ctx } = run;
await wait(2000);
const sw = ctx.serviceWorkers()[0];

// ---- windows ----
const w2 = await panel.evaluate(async (base) => (await chrome.windows.create({ url: base + 'zeta.html' })).id, base);
await panel.evaluate(async (base) => (await chrome.windows.create({ url: base + 'eta.html' })).id, base);
await wait(2500);
await panel.bringToFront();
const heads = await panel.evaluate(() => [...document.querySelectorAll('.winbox.wm .whead .name')].map((n) => ({ text: n.textContent, first: n.querySelector('.wmdot') && n.textContent.indexOf(n.querySelector('.wmdot').textContent) })));
ok('"Win 2": the round mark takes the place of the number', heads.length === 3 && heads.every((h, i) => h.text === 'Win ' + (i + 1) && h.first === 4), JSON.stringify(heads));
const look = await panel.evaluate(() => [...document.querySelectorAll('.winbox.wm')].map((b) => ({ focus: b.classList.contains('focus'),
  border: getComputedStyle(b).borderTopColor, name: getComputedStyle(b.querySelector('.name')).borderTopColor, shadow: getComputedStyle(b).boxShadow })));
const plain = await panel.evaluate(() => { const d = document.createElement('div'); d.className = 'wbox winbox open'; document.getElementById('list').append(d); const c = getComputedStyle(d).borderTopColor; d.remove(); return c; });
ok('the window in focus: a shadow, no outline (its frame as any window\'s, no line around its name)',
  look.filter((l) => l.focus).length === 1 && look.every((l) => l.border === plain && /rgba\(0, 0, 0, 0\)|transparent/.test(l.name)) && look.find((l) => l.focus).shadow !== 'none', JSON.stringify({ look, plain }));
// a click in window 2 opens it; coming back to the panel's own window folds nothing and draws nothing again
await panel.evaluate((id) => ui.expanded.delete('w:' + id), w2);
await panel.evaluate((id) => { render(); wmWant = id; wmTryFocus(); }, w2);
await wait(400);
const marker = await panel.evaluate((id) => { const b = document.querySelector(`.winbox[data-win="${id}"]`); b.__keep = 1; return b.classList.contains('open') && b.classList.contains('focus'); }, w2);
await panel.evaluate(() => { wmWant = data.currentWindowId; wmTryFocus(); });
await wait(400);
const back = await panel.evaluate((id) => { const b = document.querySelector(`.winbox[data-win="${id}"]`); const own = document.querySelector(`.winbox[data-win="${data.currentWindowId}"]`);
  return { open: b.classList.contains('open'), same: b.__keep === 1, focus: b.classList.contains('focus'), ownFocus: own.classList.contains('focus') }; }, w2);
ok('a click in another window opens it; back in the panel\'s window it stays open, nothing drawn again', marker && back.open && back.same && !back.focus && back.ownFocus, JSON.stringify(back));
await shot(panel, '157-windows');
// the toolbar icon: Tabaton's icon, the mark at the bottom right
const icon = await sw.evaluate(async () => { const d = await wmDraw(3, '#4a7ca5'); const at = (s, x, y) => [...d[s].data.slice((y * s + x) * 4, (y * s + x) * 4 + 4)];
  return { logo: at(32, 16, 8), mark32: at(32, 19, 24), mark16: at(16, 9, 12), top: at(32, 26, 4) }; });
ok('the toolbar icon: Tabaton\'s own icon with the window\'s mark in its corner',
  icon.logo[3] > 0 && icon.mark32[3] === 255 && icon.mark32[2] === 0xa5 && icon.mark16[3] > 200 && icon.top[3] > 0, JSON.stringify(icon));
for (const w of await panel.evaluate(() => data.windows.filter((x) => x.id !== data.currentWindowId).map((x) => x.id))) await panel.evaluate((id) => chrome.windows.remove(id), w).catch(() => {});
await wait(1500);
await panel.bringToFront();

// ---- the sound view at the biggest text ----
await panel.evaluate(() => chrome.storage.local.set({ settings: { ...settings, soundShowDucker: true } }));
await panel.click('#soundBtn');
await wait(3500);
await panel.evaluate(() => { setZoom(ZOOM_MAX); for (const id of Object.keys(sound.found)) sound.open.add(Number(id)); render(); });
await wait(700);
const dimOff = await panel.evaluate(() => [...document.querySelectorAll('.sndctl .sndducker')].every((d) => d.querySelector('.snddim').offsetParent === null && d.querySelector('.snddimlabel').offsetParent === null));
ok('Dim others to and its slider are hidden while Ducker is unticked', dimOff);
await panel.evaluate(() => document.querySelector('.sndctl .sndducker .sndcheck input').click());
await wait(800);
const rows = await panel.evaluate(() => {
  const one = (r) => { const ks = [...r.children].filter((k) => k.offsetParent); const mid = (k) => { const b = k.getBoundingClientRect(); return (b.top + b.bottom) / 2; };
    const m = ks.map(mid); return Math.max(...m) - Math.min(...m) < r.getBoundingClientRect().height * 0.5 && r.scrollWidth <= r.clientWidth + 1; };
  const btns = document.querySelector('.sndctl .sndbtns'), duck = document.querySelector('.sndctl .sndducker');
  const order = [...duck.children].map((k) => k.className.split(' ').filter((c) => c !== 'sndautoend').pop());
  const tools = [...document.querySelectorAll('.sndtools > button')].filter((b) => b.offsetParent).map((b) => ({ id: b.id, cut: b.scrollWidth > b.clientWidth + 1 }));
  const slider = duck.querySelector('.snddim').getBoundingClientRect().width / parseFloat(getComputedStyle(duck).fontSize);
  const mid = (e) => { const b = e.getBoundingClientRect(); return (b.top + b.bottom) / 2; };
  const txt = (l) => { const s = [...l.querySelectorAll('span')].find((x) => /Auto/.test(x.textContent) && !x.querySelector('svg')); const r = document.createRange(); r.selectNodeContents(s); return mid(r); };
  const all = document.getElementById('sndAutoAll'), box = duck.querySelector('.sndautobox');
  const spread = (l) => { const m = [mid(l.querySelector('input')), txt(l), mid(l.querySelector('.sndpause svg'))]; return Math.max(...m) - Math.min(...m); };
  const fs = parseFloat(getComputedStyle(all).fontSize);
  return { btns: one(btns), duck: one(duck), order, tools, slider, align: [spread(all), spread(box)],
    globe: all.querySelector('svg').getBoundingClientRect().width / fs, pause: all.querySelector('.sndpause svg').getBoundingClientRect().height / fs };
});
ok('biggest text: the player row with the speed on one line', rows.btns, JSON.stringify(rows));
ok('  ...Ducker ticked: Ducker, Dim others to, Autopause on one line in that order, the slider usable', rows.duck && rows.order[0] === 'sndcheck' && rows.order[1] === 'snddimlabel' && rows.order.at(-1) === 'sndautobox' && rows.slider >= 2.9, JSON.stringify(rows));
ok('  ...no button of the sound row cut off (Default, Bypass, Autopause for every tab)', rows.tools.every((t) => !t.cut), JSON.stringify(rows.tools));
ok('Autopause: the box, Auto and the pause sign on one middle line; the globe and the pause sign at their size', rows.align.every((d) => d < 1.5) && rows.globe > 0.9 && rows.pause > 0.85 && rows.pause < 1, JSON.stringify(rows));
await shot(panel, '157-sound-big-text');
await panel.evaluate(() => { setZoom(ZOOM_DEFAULT); sound.open.clear(); render(); });
await finish(run);
