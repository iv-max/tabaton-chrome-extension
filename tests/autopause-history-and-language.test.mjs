// 1.5.1: Autopause, ↶ ↷ in the sound view and in the bookmarks (each with its own history), the
// bookmarks' two ways to search, Sessions' rows that keep still under the pointer and ↺ that asks,
// closed groups opened as a copy, words in each language's own capitals, the Language setting,
// German and Russian at the panel's narrowest, and Show video.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'media', 'clip'], height: 900 });
const { panel, ctx, base, settingsPage } = run;
const wait = (ms) => panel.waitForTimeout(ms);
const second = await ctx.newPage(); await second.goto(base + 'media.html?paused');
const first = ctx.pages().find((p) => p.url().endsWith('/media.html'));
await panel.bringToFront();
await wait(2000);
const paused = (p) => p.evaluate(() => document.getElementById('a').paused);
const rowOf = (suffix) => panel.locator('.sndbox', { has: panel.locator(`.sndrow[title$="${suffix}"]`) });
const flash = () => panel.evaluate(() => { const f = document.getElementById('undoFlash'); return f ? f.textContent : ''; });
const stack = () => panel.evaluate(() => ({ u: !document.getElementById('undoBtn').disabled, r: !document.getElementById('redoBtn').disabled,
  title: document.getElementById('undoBtn').title }));

// ---- 1. Autopause ----
await panel.click('#soundBtn');
await wait(3500);
const top = await panel.evaluate(() => {
  const b = document.getElementById('sndAutoAll');
  return { order: [...document.querySelector('.sndtools').children].map((x) => x.id), box: !!b.querySelector('input[type=checkbox]'),
    globe: b.querySelectorAll('svg').length === 2, word: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height),
    hb: Math.round(document.getElementById('sndBypass').getBoundingClientRect().height) };
});
ok('Autopause for every tab: on the second row right after Default and Bypass — a box, the globe, "Auto", the pause sign',
  JSON.stringify(top.order.slice(0, 3)) === '["sndDefault","sndBypass","sndAutoAll"]' && top.box && top.globe && top.word === 'Auto' && top.h === top.hb, JSON.stringify(top));
await panel.click('#sndAutoAll');
await wait(600);
ok('  ...pressed, it stays on (kept in Settings)', await panel.evaluate(async () => (await chrome.storage.local.get('settings')).settings.autoPause === true &&
  document.getElementById('sndAutoAll').getAttribute('aria-pressed') === 'true'));
await second.evaluate(() => document.getElementById('a').play());
await wait(2500);
ok('  ...a tab that starts playing pauses the one that played', await paused(first) && !(await paused(second)));
await second.evaluate(() => document.getElementById('a').pause());
await wait(3000);
ok('  ...when it stops, exactly that one plays again', !(await paused(first)) && await paused(second));
await panel.click('#sndAutoAll');
await wait(600);
await second.evaluate(() => document.getElementById('a').play());
await wait(2000);
ok('  ...off again: both play side by side', !(await paused(first)) && !(await paused(second)));
await second.evaluate(() => document.getElementById('a').pause());
await wait(800);

// one tab's own Autopause, in its Ducker row: Ducker, "Dim others to" 1–9, then Autopause (1.5.6)
await rowOf('media.html?paused').locator('.sndfold').click();
await wait(600);
const drow = await panel.evaluate(() => {
  const r = document.querySelector('.sndbox.open .sndducker');
  const range = r.querySelector('input[type=range]');
  const parts = [...r.children].map((c) => (c.classList.contains('snddimlabel') ? 'dim' : c.tagName === 'INPUT' ? 'slider'
    : c.classList.contains('dimval') ? 'n' : c.classList.contains('spacer') ? '' : c.textContent.trim())).filter(Boolean);
  return { parts, min: range.min, max: range.max };
});
ok('a tab\'s Ducker row: Ducker, "Dim others to" with its slider 1–9, then Autopause',
  JSON.stringify(drow.parts) === '["Ducker","dim","slider","n","Auto"]' && drow.min === '1' && drow.max === '9', JSON.stringify(drow));
await panel.locator('.sndbox.open .sndducker .sndautobox').locator('input').check();
await wait(1200);
const mark = await panel.evaluate(() => !!document.querySelector('.sndbox.open .sndrow .sndauto'));
await second.evaluate(() => document.getElementById('a').play());
await wait(2500);
ok('  ...ticked on one tab: when it starts, the other pauses; its row wears the pause sign', mark && await paused(first) && !(await paused(second)));
await second.evaluate(() => document.getElementById('a').pause());
await wait(3000);
ok('  ...and plays again when it stops', !(await paused(first)));
// two tabs with their own Autopause play together
await rowOf('/media.html').locator('.sndfold').click();
await wait(500);
await panel.locator('.sndbox', { has: panel.locator('.sndrow[title$="/media.html"]') }).locator('.sndducker .sndautobox').locator('input').check();
await wait(1200);
await second.evaluate(() => document.getElementById('a').play());
await wait(2500);
ok('  ...two tabs with Autopause play together', !(await paused(first)) && !(await paused(second)));
await second.evaluate(() => document.getElementById('a').pause());
await wait(500);

// ---- 2. ↶ ↷ in the sound view: its own history ----
const sv = await stack();
ok('↶ ↷ show in the sound view, with its own steps (the Autopause boxes just ticked)', sv.u && /AutoPause/.test(sv.title), JSON.stringify(sv));
const clip = rowOf('clip.html');
await clip.locator('.sndfold').click();
await wait(500);
await panel.click('#undoBtn');
await wait(400);
const foldBack = await panel.evaluate(() => {
  const b = [...document.querySelectorAll('.sndbox')].find((x) => x.querySelector('.sndrow[title$="clip.html"]'));
  return !b.classList.contains('open');
});
ok('  ...↶ takes back opening a tab ("Fold the tab")', foldBack && /Fold the tab/.test(await flash()), await flash());
await panel.click('#redoBtn');
await wait(400);
await clip.locator('.sndspeed').selectOption('1.5');
await wait(1200);
const rateOf = () => ctx.pages().find((p) => p.url().endsWith('clip.html')).evaluate(() => document.getElementById('v').playbackRate);
const sped = await rateOf();
await panel.click('#undoBtn');
await wait(1200);
ok('  ...the speed: 1.5× there, ↶ puts 1× back', sped === 1.5 && await rateOf() === 1 && /Speed 1×/.test(await flash()), JSON.stringify({ sped, now: await rateOf(), f: await flash() }));
await clip.locator('.sndplay').click();
await wait(900);
const clipPaused = () => ctx.pages().find((p) => p.url().endsWith('clip.html')).evaluate(() => document.getElementById('v').paused);
const wasPaused = await clipPaused();
await panel.click('#undoBtn');
await wait(1200);
ok('  ...pause, then ↶ plays it again', wasPaused && !(await clipPaused()));

// ---- 9. Show video (the clip is a plain file) ----
const peekBtn = await panel.evaluate(() => {
  const b = [...document.querySelectorAll('.sndbox')].find((x) => x.querySelector('.sndrow[title$="clip.html"]'));
  const btns = b.querySelector('.sndctl .sndbtns');
  const kids = [...btns.children].map((c) => (c.classList.contains('sndpeek') ? 'peek' : c.classList.contains('sndspeed') ? 'speed' : c.classList.contains('spacer') ? 'gap' : c.classList.contains('sndclock') ? 'clock' : 'btn'));
  const p = btns.querySelector('.sndpeek');
  return { kids, on: p && !p.disabled, title: p && p.title };
});
ok('Show video: a button between the player\'s buttons and the speed, live for a plain video file',
  JSON.stringify(peekBtn.kids) === '["btn","btn","clock","btn","btn","peek","gap","speed"]' && peekBtn.on && peekBtn.title === 'Show video', JSON.stringify(peekBtn));
await clip.locator('.sndpeek').click();
await wait(2500);
const shown = await panel.evaluate(() => {
  const b = [...document.querySelectorAll('.sndbox')].find((x) => x.querySelector('.sndrow[title$="clip.html"]'));
  const kids = [...b.children].map((c) => c.classList.contains('sndrow') ? 'name' : c.classList.contains('sndvideo') ? 'video' : c.classList.contains('sndvidprog') ? 'progress' : c.classList.contains('sndctl') ? 'controls' : c.className);
  const spot = b.querySelector('.sndvideo').getBoundingClientRect();
  const v = document.querySelector('#peekLayer video.peekframe');
  const r = v && v.getBoundingClientRect();
  return { kids, over: !!r && Math.abs(r.top - spot.top) < 1.5 && Math.abs(r.left - spot.left) < 1.5 && Math.abs(r.width - spot.width) < 1.5,
    wide: spot.width > innerWidth * 0.8, muted: v && v.muted, playing: v && !v.paused, src: v && v.src.split('/').pop(),
    rowProg: getComputedStyle(b.querySelector('.sndrow .sndprog')).display };
});
ok('  ...pressed: under the name the video (the panel\'s width, with its sound: 1.5.52), under it the progress line, then the controls',
  JSON.stringify(shown.kids) === '["name","video","progress","controls"]' && shown.over && shown.wide && !shown.muted && shown.playing &&
  shown.src === 'clip.webm' && shown.rowProg === 'none', JSON.stringify(shown));
const inStep = await panel.evaluate(() => {
  const id = Number(Object.keys(sound.found).find((k) => (data.tabById[k] || {}).url.endsWith('clip.html')));
  return Math.abs(document.querySelector('#peekLayer video.peekframe').currentTime - playerNow(id).t);
});
ok('  ...in step with the tab (within a couple of seconds)', inStep < 3, String(inStep));
await shot(panel, 'show-video-1.5.1');
await clip.locator('.sndpeek').click();
await wait(600);
ok('  ...pressed again: the video is gone and the tab looks as before', await panel.evaluate(() => !document.querySelector('.sndvideo') &&
  !document.querySelector('#peekLayer .peekframe')));
const kinds = await panel.evaluate(() => [
  'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10', 'https://youtu.be/dQw4w9WgXcQ', 'https://www.youtube.com/shorts/abcdefghijk',
  'https://vimeo.com/76979871', 'https://www.twitch.tv/somechannel', 'https://www.twitch.tv/videos/123456789', 'https://www.twitch.tv/directory',
  'https://example.com/page'
].map((url) => { const s = peekSourceOf({ id: -1, url }); return s ? s.kind + ':' + (s.id || s.channel || s.video) : null; }));
ok('  ...where a video can come from: YouTube, Vimeo, Twitch by their numbers; other pages only with a plain file',
  JSON.stringify(kinds) === '["youtube:dQw4w9WgXcQ","youtube:dQw4w9WgXcQ","youtube:abcdefghijk","vimeo:76979871","twitch:somechannel","twitch:123456789",null,null]', JSON.stringify(kinds));
const urls = await panel.evaluate(() => [peekUrl({ src: { kind: 'youtube', id: 'dQw4w9WgXcQ' }, playing: true }, 42), peekUrl({ src: { kind: 'twitch', channel: 'x' }, playing: true }, 0)]);
ok('  ...YouTube with its sound, without its own buttons, from the same moment; Twitch told it is inside this extension',
  !/mute=1/.test(urls[0]) && /controls=0/.test(urls[0]) && /start=42/.test(urls[0]) && urls[1].includes('parent=' + run.id) && /muted=false/.test(urls[1]), JSON.stringify(urls));
const audioOnly = await panel.evaluate(() => {
  const b = [...document.querySelectorAll('.sndbox')].find((x) => x.querySelector('.sndrow[title$="/media.html"]'));
  const p = b && b.querySelector('.sndpeek');
  return p && p.disabled;
});
ok('  ...grey where there is nothing to show (a page with only sound)', audioOnly === true);

// back to the tabs: their own history, untouched by the sound view's steps
await panel.click('#soundBtn');
await wait(800);
const tv = await stack();
ok('the tabs view keeps its own history (nothing done there yet)', !tv.u, JSON.stringify(tv));

// ---- 3. ↶ ↷ in the bookmarks ----
const ids = await panel.evaluate(async () => {
  const [tree] = await chrome.bookmarks.getTree();
  const bar = tree.children[0];
  const a = await chrome.bookmarks.create({ parentId: bar.id, title: 'Recipe soup', url: 'https://example.com/soup' });
  const f = await chrome.bookmarks.create({ parentId: bar.id, title: 'Kitchen' });
  return { a: a.id, f: f.id, bar: bar.id };
});
await panel.click('#bmBtn');
await wait(900);
await panel.evaluate(({ a, f }) => run(() => moveBookmarks([a], f)), ids);
await wait(700);
const parentOf = (id) => panel.evaluate(async (id) => (await chrome.bookmarks.get(id))[0].parentId, id);
const moved = await parentOf(ids.a);
await panel.click('#undoBtn');
await wait(800);
ok('↶ in the bookmarks: a bookmark moved into a folder goes back ("Move the bookmark back")', moved === ids.f && await parentOf(ids.a) === ids.bar &&
  /Move the bookmark back/.test(await flash()), JSON.stringify({ moved, now: await parentOf(ids.a), f: await flash() }));
await panel.click('#redoBtn');
await wait(800);
ok('  ...↷ moves it again', await parentOf(ids.a) === ids.f);
await panel.evaluate(({ a }) => run(() => deleteBookmarks([a])), ids);
await wait(800);
const gone = await panel.evaluate(async () => (await chrome.bookmarks.search({ title: 'Recipe soup' })).length);
await panel.click('#undoBtn');
await wait(900);
const back = await panel.evaluate(async () => (await chrome.bookmarks.search({ title: 'Recipe soup' })).map((b) => b.parentId));
ok('  ...a deleted bookmark comes back where it was', gone === 0 && back.length === 1 && back[0] === ids.f, JSON.stringify({ gone, back }));
await panel.click('#redoBtn');
await wait(800);
ok('  ...↷ deletes it again', (await panel.evaluate(async () => (await chrome.bookmarks.search({ title: 'Recipe soup' })).length)) === 0);

// ---- 4. the bookmarks' search: two ways ----
await panel.evaluate(async () => {
  const [tree] = await chrome.bookmarks.getTree();
  await chrome.bookmarks.create({ parentId: tree.children[0].id, title: 'Page alpha notes', url: 'https://example.com/alpha' });
});
await wait(500);
await panel.fill('#search', 'alpha');
await wait(500);
const one = await panel.evaluate(() => ({ tag: document.getElementById('scopeBtn').textContent, shown: getComputedStyle(document.getElementById('scopeBtn')).display !== 'none',
  heads: [...document.querySelectorAll('.bmhitsec > .whead')].map((h) => h.textContent) }));
ok('in the bookmarks the tag under the search says "Search bookmarks": bookmarks only', one.shown && one.tag === 'Search bookmarks' &&
  JSON.stringify(one.heads) === '["Bookmarks found: 1"]', JSON.stringify(one));
await panel.click('#scopeBtn');
await wait(300);
const items = await panel.evaluate(() => [...document.querySelectorAll('#menu button')].map((b) => b.textContent));
await panel.locator('#menu button', { hasText: 'Bookmarks and tabs' }).click();
await wait(500);
const two = await panel.evaluate(() => ({ tag: document.getElementById('scopeBtn').textContent, heads: [...document.querySelectorAll('.bmhitsec > .whead')].map((h) => h.textContent) }));
ok('  ..."Bookmarks and tabs": the bookmarks and the open tabs whose titles match', JSON.stringify(items) === '["Search bookmarks","Bookmarks and tabs"]' &&
  two.tag === 'Bookmarks and tabs' && two.heads.includes('Bookmarks found: 1') && two.heads.includes('Open tabs: 1'), JSON.stringify({ items, two }));
await panel.fill('#search', 'example.com/alpha');
await wait(400);
ok('  ...titles only there (the address finds nothing)', await panel.evaluate(() => !document.querySelector('.bmhitsec')));
await panel.fill('#search', '');
await panel.click('#bmBtn');
await wait(500);

// ---- 5. Sessions: rows keep still under the pointer; ↺ asks ----
await panel.setViewportSize({ width: 250, height: 900 });
await panel.evaluate(async (base) => {
  const win = (u, g) => ({ wuid: crypto.randomUUID(), tabs: ['a', 'b', 'c', 'd', 'e'].map((x, i) => ({ url: base + u + '.html?' + x, title: u + ' ' + x, group: i === 1 || i === 2 ? g : null })) });
  await chrome.runtime.sendMessage({ type: 'importSessions', sessions: [{ sid: 'S9', endedAt: Date.now() - 1e6,
    windows: [win('alpha', { title: 'Work', color: 'blue' }), win('beta', { title: 'Trip', color: 'red' }), win('gamma', null)] }] });
}, base);
await wait(900);
await panel.evaluate(() => { const t = [...document.querySelectorAll('.cttab')].find((b) => b.textContent.startsWith('Sessions')); if (t) t.click(); });
await wait(300);
await panel.locator('.sessbox > .whead').first().click();
await wait(400);
const geo = () => panel.evaluate(() => [...document.querySelectorAll('.sesswbox > .whead')].map((h) => Math.round(h.getBoundingClientRect().top * 10) / 10));
const still = await geo();
let moves = 0;
for (let i = 0; i < 3; i++) {
  await panel.locator('.sesswbox > .whead').nth(i).hover();
  await wait(120);
  if (JSON.stringify(await geo()) !== JSON.stringify(still)) moves++;
}
const btns = await panel.evaluate(() => [...document.querySelectorAll('.sesswbox')][0].querySelector('.whead .actions').children.length);
ok('Sessions: a window under the pointer shows ↺ and ×, and no row moves (narrow panel)', moves === 0 && btns === 2, JSON.stringify({ moves, btns }));
await panel.setViewportSize({ width: 360, height: 900 });
await panel.evaluate(() => { window.__askByHand = true; });
const winsBefore = await panel.evaluate(async () => (await chrome.windows.getAll()).length);
await panel.locator('.sesswbox').first().locator('.whead').hover();
await panel.locator('.sesswbox').first().locator('button[title="Restore this window"]').click();
await wait(400);
const q = await panel.evaluate(() => ({ title: document.getElementById('askTitle').textContent, ok: document.getElementById('askOk').textContent,
  alt: document.getElementById('askAlt').hidden ? null : document.getElementById('askAlt').textContent, open: !document.getElementById('ask').hidden }));
ok('  ...↺ asks first: Open as new window, Open as a group, Cancel', q.open && q.ok === 'Open as new window' && q.alt === 'Open as a group', JSON.stringify(q));
await panel.click('#askAlt');
await wait(2500);
const asGroup = await panel.evaluate(async () => ({ wins: (await chrome.windows.getAll()).length,
  groups: (await chrome.tabGroups.query({ windowId: data.currentWindowId })).map((g) => g.title) }));
ok('  ...Open as a group: in this window, a group named after the window', asGroup.wins === winsBefore && asGroup.groups.includes('Window 1'), JSON.stringify(asGroup));

// closed windows: the window icon opens at once, ↺ asks
await panel.evaluate(async (base) => {
  await chrome.runtime.sendMessage({ type: 'importWindows', windows: [{ wuid: 'W-test', name: 'Old', lastSeen: Date.now() - 5000,
    tabs: [{ url: base + 'beta.html?w', title: 'beta w' }] }] });
}, base);
await wait(800);
await panel.evaluate(() => { const t = [...document.querySelectorAll('.cttab')].find((b) => b.textContent.startsWith('Windows')); if (t) t.click(); });
await wait(300);
// (1.5.49: the star of favourites, where it is part of the build, comes first; it is left out here)
const cw = await panel.evaluate(() => [...document.querySelectorAll('.closedwin:not(.sessbox):not(.sesswbox) > .whead .actions button:not(.favbtn)')].map((b) => b.title));
ok('Closed windows: one ↺ that asks, and × (1.5.2)', JSON.stringify(cw.slice(0, 2)) === '["Restore this window","Remove from this list"]', JSON.stringify(cw));

// closed groups: ↺ opens a copy, here or in a new window; no "How do I open this group?"
await panel.evaluate(async (base) => {
  await chrome.runtime.sendMessage({ type: 'importGroups', groups: { 'G-test': { uid: 'G-test', title: 'Saved trip', color: 'green', lastSeen: Date.now() - 5000,
    tabs: [{ url: base + 'gamma.html?g', title: 'gamma g' }] } } });
}, base);
await wait(800);
await panel.evaluate(() => { const t = [...document.querySelectorAll('.cttab')].find((b) => b.textContent.startsWith('Groups')); if (t) t.click(); });
await wait(300);
const gh = panel.locator('.gbox.closedbox > .ghead', { hasText: 'Saved trip' });
await gh.hover();
const gbtn = await gh.evaluate((h) => [...h.querySelectorAll('.actions button:not(.favbtn)')].map((b) => b.title));
await gh.click({ button: 'right' });
await wait(200);
const gmenu = await panel.evaluate(() => [...document.querySelectorAll('#menu button')].map((b) => b.textContent));
await panel.keyboard.press('Escape');
await gh.locator('button[title="Open a copy of this group"]').click();
await wait(300);
const gq = await panel.evaluate(() => ({ ok: document.getElementById('askOk').textContent, alt: document.getElementById('askAlt').textContent,
  more: document.querySelector('#ask .askmore').textContent }));
await panel.click('#askNo');
ok('Closed groups: ↺ asks Open a copy here / in a new window, and says the group in Chrome stays',
  gbtn[0] === 'Open a copy of this group' && gq.ok === 'Open a copy here' && gq.alt === 'Open a copy in a new window' && /stays/.test(gq.more) &&
  gmenu.includes('Open a copy here') && !gmenu.some((x) => /How do I open/.test(x)), JSON.stringify({ gbtn, gq, gmenu }));
await panel.evaluate(() => { window.__askByHand = false; });

// ---- 7. Language (Settings, at the very bottom) and 6. each language's own capitals ----
const sp = await settingsPage();
const langRow = await sp.evaluate(() => {
  const s = document.getElementById('setLang');
  const all = [...document.querySelectorAll('main > *')];
  const fun = [...document.querySelectorAll('h2.part')].find((h) => h.textContent === 'Fun');
  return { opts: [...s.options].map((o) => o.textContent), value: s.value, last: fun ? all.indexOf(fun) - all.indexOf(s.closest('.opt')) <= 2 : all.indexOf(s.closest('.opt')) >= all.length - 3 };
});
ok('Settings › Language, at the bottom: As in Chrome, then each language named in itself', JSON.stringify(langRow.opts) === '["As in Chrome","English","Русский","Español","Deutsch"]' &&
  langRow.value === '' && langRow.last, JSON.stringify(langRow));
await sp.selectOption('#setLang', 'de');
await wait(2500);
const de = await panel.evaluate(() => ({ ph: document.getElementById('search').placeholder, lang: document.documentElement.lang,
  strip: [...document.querySelectorAll('.cttab')].map((b) => b.title) }));
ok('  ...Deutsch: the panel starts again in German', de.ph === 'Suchen' && de.lang === 'de', JSON.stringify(de));
ok('  ...German nouns keep their capitals (the closed lists\' names are not lower-cased)', de.strip.includes('0 geschlossene Fenster') || de.strip.some((t) => /geschlossene(s)? Fenster/.test(t)), JSON.stringify(de.strip));
await sp.close().catch(() => {});

// ---- 8. German and Russian at the panel's narrowest: nothing runs over or into anything ----
const AUDIT = () => {
  const sel = '.toolbar, .sndtools, .sndopt, .sndbtns, .sndducker, .whead, .ghead, .tab, .ctstrip, .opt, .seg, .homerow, .pulserow, .crow, .searchrow, .sopts, .foot';
  const bad = [];
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  for (const c of document.querySelectorAll(sel)) {
    if (!vis(c)) continue;
    const cr = c.getBoundingClientRect();
    const kids = [...c.children].filter((k) => vis(k) && !['absolute', 'fixed'].includes(getComputedStyle(k).position));
    for (const k of kids) {
      const r = k.getBoundingClientRect();
      if (r.right > innerWidth + 1 || r.right > cr.right + 1.5) bad.push('out: ' + (k.textContent || k.className).trim().slice(0, 30));
    }
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 1.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 1.5) bad.push('overlap: ' + (kids[i].textContent || '').trim().slice(0, 20) + ' / ' + (kids[j].textContent || '').trim().slice(0, 20));
    }
  }
  // words that do not fit their button, sideways or downwards
  for (const b of document.querySelectorAll('.toolbar > button, .sndtools > button, .seg > button, .askrow > button, .opt > button')) {
    if (!vis(b) || getComputedStyle(b).textOverflow === 'ellipsis') continue;
    if (b.scrollHeight > b.clientHeight + 2 || b.scrollWidth > b.clientWidth + 2) bad.push('cut: ' + b.textContent.trim().slice(0, 30));
  }
  return bad;
};
for (const lang of ['de', 'ru']) {
  await panel.evaluate(async (lang) => { const { settings = {} } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, lang } }); }, lang);
  await wait(1800);
  await panel.setViewportSize({ width: 320, height: 900 });
  await wait(400);
  const bad = [...await panel.evaluate(AUDIT)];
  await panel.click('#soundBtn');
  await wait(3000);
  await panel.click('#expandBtn');
  await wait(600);
  bad.push(...await panel.evaluate(AUDIT));
  await shot(panel, 'narrow-sound-' + lang);
  await panel.click('#soundBtn');
  await wait(400);
  await panel.click('#bmBtn');
  await wait(800);
  bad.push(...await panel.evaluate(AUDIT));
  await panel.click('#bmBtn');
  await wait(300);
  const s2 = await settingsPage();
  await s2.setViewportSize({ width: 320, height: 1600 });
  await s2.waitForTimeout(500);
  bad.push(...(await s2.evaluate(AUDIT)).map((x) => 'settings ' + x));
  await s2.screenshot({ path: 'output/narrow-settings-' + lang + '.png', fullPage: true });
  await s2.close();
  ok(`${lang === 'de' ? 'German' : 'Russian'} at 320 px (tabs, sound with every tab open, bookmarks, Settings): nothing runs over the edge or into another part`, bad.length === 0, JSON.stringify(bad.slice(0, 8)));
}
await panel.evaluate(async () => { const { settings = {} } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, lang: '' } }); });
await wait(1800);
ok('As in Chrome: back to English', await panel.evaluate(() => document.getElementById('search').placeholder === 'Search'));
await finish(run);
