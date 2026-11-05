// Search highlighting (pulsing word, pulsing frame) and the colour and counter Settings.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'board', 'sheet', 'beta'], height: 900 });
const { panel, base } = run;
await panel.evaluate(async () => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const g = await chrome.tabs.group({ tabIds: [by('board'), by('sheet'), by('beta')] });
  await chrome.tabGroups.update(g, { title: 'Work', color: 'blue' });
});
await panel.waitForTimeout(2500);

// title match
await panel.fill('#search', 'onedeck');
await panel.waitForTimeout(500);
let r = await panel.evaluate(() => {
  const rows = [...document.querySelectorAll('.tab')];
  const row = (t) => rows.find((x) => x.textContent.includes(t));
  const sheet = row('OneDeck Sales sheet'), board = row('Sales board'), beta = row('Page beta');
  const m = sheet && sheet.querySelector('mark.hit');
  return {
    sheetMark: m ? m.textContent : null,
    anim: m ? getComputedStyle(m).animationName : null,
    sheetFrame: sheet && sheet.classList.contains('hitframe'),
    boardFrame: board && board.classList.contains('hitframe'),
    betaPlain: beta && !beta.querySelector('mark') && !beta.classList.contains('hitframe')
  };
});
ok('title match: the matching word is wrapped and pulses', r.sheetMark === 'OneDeck' && r.anim === 'hitpulse', JSON.stringify(r));
ok('title match: no frame', r.sheetFrame === false);
ok('other tabs of the group stay plain', r.betaPlain === true);

// row height does not change while the word pulses
const hgt = await panel.evaluate(async () => {
  const row = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('OneDeck Sales sheet'));
  const hs = [];
  for (let i = 0; i < 6; i++) { hs.push(row.getBoundingClientRect().height); await new Promise((r) => setTimeout(r, 170)); }
  return hs;
});
ok('pulsing never changes the row height', new Set(hgt).size === 1, JSON.stringify(hgt));

// content match
await panel.click('#contentBtn');
await panel.waitForTimeout(2500);
r = await panel.evaluate(() => {
  const board = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('Sales board'));
  return { frame: board && board.classList.contains('hitframe'), anim: board && getComputedStyle(board, '::after').animationName };
});
ok('content match: the row gets a pulsing frame', r.frame && r.anim === 'hitframe', JSON.stringify(r));

// address-only match
await panel.click('#contentBtn');
await panel.fill('#search', 'alpha.html');
await panel.waitForTimeout(500);
r = await panel.evaluate(() => {
  const a = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('Page alpha'));
  return { frame: a && a.classList.contains('hitframe'), mark: a && !!a.querySelector('mark') };
});
ok('address-only match: frame, no mark', r.frame && !r.mark, JSON.stringify(r));

// group name match
await panel.fill('#search', 'work');
await panel.waitForTimeout(500);
r = await panel.evaluate(() => { const m = document.querySelector('.ghead mark.hit'); return m && m.textContent; });
ok('group name match is highlighted', r === 'Work', String(r));
await shot(panel, 'search');
await panel.fill('#search', '');
await panel.waitForTimeout(400);

// settings: tabs come first in every counter
const sp = await run.settingsPage();
const sample = async () => sp.evaluate(() => document.getElementById('setSample').textContent);
ok('counter sample at start: tabs, groups, memory', (await sample()) === '16t/2g/0.3G', await sample());
await sp.uncheck('#setGroups');
ok('sample loses the groups part', (await sample()) === '16t/0.3G', await sample());
await sp.uncheck('#setMem');
ok('sample loses memory', (await sample()) === '16t', await sample());
await sp.uncheck('#setTabs');
ok('sample with nothing on', (await sample()) === 'nothing', await sample());
await sp.check('#setTabs'); await sp.check('#setGroups'); await sp.check('#setMem');
const labels = await sp.evaluate(() => ({
  bgReset: document.getElementById('setBgReset').textContent,
  frameReset: document.getElementById('setFrameReset').textContent,
  // the opacity sits in the Background row itself: name, slider, percent, colour, Default
  row: [...document.getElementById('setBgAlpha').closest('.opt').children].map((c) => c.id || c.tagName.toLowerCase()),
  tip: document.getElementById('setBgAlpha').dataset.tip
}));
ok('both window buttons say Default', labels.bgReset === 'Default' && labels.frameReset === 'Default', JSON.stringify(labels));
ok('window background: name, opacity slider and percent, colour, Default on one row', JSON.stringify(labels.row) ===
  '["label","setBgAlpha","setBgAlphaVal","setBg","setBgReset"]' && labels.tip === 'Opacity', JSON.stringify(labels));
await sp.locator('#setBgAlpha').scrollIntoViewIfNeeded();
const bgBox = await sp.locator('#setBgAlpha').boundingBox();
await sp.mouse.move(bgBox.x + bgBox.width / 2, bgBox.y + bgBox.height / 2);
await sp.waitForTimeout(200);
const tipText = await sp.evaluate(() => { const t = document.querySelector('.tipfloat'); return t && !t.hidden ? t.textContent : null; });
ok('  ..."Opacity" shows over the pointer on the slider', /^Opacity \d+%$/.test(tipText || ''), String(tipText));
await sp.mouse.move(5, 5);
// panel background
await sp.evaluate(() => { const b = document.getElementById('setPanelBg'); b.value = '#3a7d44'; b.dispatchEvent(new Event('input', { bubbles: true })); });
await panel.waitForTimeout(400);
r = await panel.evaluate(() => ({
  body: getComputedStyle(document.body).backgroundImage,
  header: getComputedStyle(document.querySelector('header')).backgroundImage,
  alpha: '15'
}));
r.alpha = await sp.evaluate(() => document.getElementById('setPanelAlpha').value);
ok('panel background tints body and header', /58, 125, 68, 0.15/.test(r.body) && /58, 125, 68, 0.15/.test(r.header) && r.alpha === '15', JSON.stringify(r));
// tint strength
await sp.check('#setTint');
const tintAt = async (v) => {
  await sp.evaluate((v) => { const s = document.getElementById('setTintLevel'); s.value = String(v); s.dispatchEvent(new Event('input', { bubbles: true })); }, v);
  await panel.waitForTimeout(300);
  return panel.evaluate(() => getComputedStyle(document.querySelector('.gbox.open > .inner')).backgroundImage);
};
const t1 = await tintAt(1), t3 = await tintAt(3), t5 = await tintAt(5);
ok('tint strength steps 1 < 3 < 5', /0\.04\)/.test(t1) && /0\.09\)/.test(t3) && /0\.18\)/.test(t5), [t1, t3, t5].join(' | '));
await shot(panel, 'settings-style');
await sp.click('#setPanelReset');
await panel.waitForTimeout(400);
r = await panel.evaluate(() => getComputedStyle(document.body).backgroundImage);
ok('panel Default removes the tint', /rgba\(0, 0, 0, 0\)|transparent/.test(r) || !/58, 125, 68/.test(r), r);
await finish(run);
