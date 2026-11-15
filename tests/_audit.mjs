import { launch, finish, shot } from './lib.mjs';
const W = Number(process.env.W || 320);
const lang = process.env.L || 'de';
const run = await launch({ pages: ['alpha', 'clip', 'media'] });
const { panel, settingsPage } = run;
const wait = (ms) => panel.waitForTimeout(ms);
await panel.evaluate(async (lang) => { const { settings = {} } = await chrome.storage.local.get('settings'); await chrome.storage.local.set({ settings: { ...settings, lang } }); }, lang);
await wait(1500);
await panel.setViewportSize({ width: W, height: 900 });
if (process.env.Z) { await panel.evaluate((z) => setZoom(z), Number(process.env.Z)); await wait(300); }
await panel.evaluate(async () => { const tabs = await chrome.tabs.query({ currentWindow: true }); await chrome.tabs.group({ tabIds: [tabs[0].id] }).then((g) => chrome.tabGroups.update(g, { title: 'Arbeit und Projekte' })); });
await wait(1200);
const AUDIT = () => {
  const sel = '.toolbar, .sndtools, .sndopt, .sndbtns, .sndducker, .whead, .ghead, .tab, .ctstrip, .opt, .seg, .homerow, .pulserow, .crow, .searchrow, .sopts, .foot, .askrow, .menu button, .barbtns';
  const bad = [];
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  for (const c of document.querySelectorAll(sel)) {
    if (!vis(c)) continue;
    const cr = c.getBoundingClientRect();
    const kids = [...c.children].filter((k) => vis(k) && getComputedStyle(k).position !== 'absolute' && getComputedStyle(k).position !== 'fixed');
    for (const k of kids) {
      const r = k.getBoundingClientRect();
      if (r.right > innerWidth + 1 || r.right > cr.right + 1.5) bad.push(['out', c.className, k.className || k.tagName, (k.textContent || '').trim().slice(0, 30), Math.round(r.right - Math.min(cr.right, innerWidth))]);
    }
    for (let i = 0; i < kids.length; i++) for (let j = i + 1; j < kids.length; j++) {
      const a = kids[i].getBoundingClientRect(), b = kids[j].getBoundingClientRect();
      const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left), oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ox > 1.5 && oy > 1.5) bad.push(['overlap', c.className, kids[i].className || kids[i].tagName, kids[j].className || kids[j].tagName, (kids[i].textContent||'').trim().slice(0,20), (kids[j].textContent||'').trim().slice(0,20)]);
    }
  }
  // text cut off inside buttons without an ellipsis
  for (const b of document.querySelectorAll('button, label, .sndlabel, .snddimlabel')) {
    if (!vis(b)) continue;
    if (b.scrollWidth > b.clientWidth + 2 && getComputedStyle(b).textOverflow !== 'ellipsis' && getComputedStyle(b).overflow !== 'visible') bad.push(['clipped', b.className || b.tagName, b.textContent.trim().slice(0, 30)]);
  }
  return bad;
};
const report = async (name) => { const bad = await panel.evaluate(AUDIT); console.log(name, bad.length, JSON.stringify(bad.slice(0, 12))); await shot(panel, `audit-${lang}-${W}-${name}`); };
await report('tabs');
// closed area menu, ⋯ menu
await panel.click('#moreBtn'); await wait(300); await report('moremenu'); await panel.keyboard.press('Escape'); await wait(200);
// sound view, open the clip tab
await panel.click('#soundBtn'); await wait(3500);
await panel.locator('.sndbox .sndfold').first().click(); await wait(800);
await report('sound');
// bookmarks
await panel.click('#bmBtn'); await wait(1200); await report('bookmarks');
await panel.click('#search'); await panel.keyboard.type('Page'); await wait(500); await report('bmsearch');
await panel.click('#bmBtn'); await wait(500);
await panel.fill('#search', ''); await wait(300);
// a question box
await panel.evaluate(() => { ask(tx('closed_how_to_open_this_window'), { ok: tx('closed_open_as_new_window'), alt: tx('closed_open_as_a_group') }); });
await wait(300); 
const askBad = await panel.evaluate(() => { const r = [...document.querySelectorAll('#ask button')].filter(b => !b.hidden).map(b => b.getBoundingClientRect()); const row = document.querySelector('.askrow').getBoundingClientRect(); return { out: r.some(x => x.right > row.right + 1 || x.left < row.left - 1), n: r.length, rows: [...new Set(r.map(x => Math.round(x.top)))].length }; });
console.log('ask', JSON.stringify(askBad)); await shot(panel, `audit-${lang}-${W}-ask`);
await panel.keyboard.press('Escape');
// settings page at the panel's width
const sp = await settingsPage();
await sp.setViewportSize({ width: W, height: 1600 });
await sp.waitForTimeout(600);
const sbad = await sp.evaluate(AUDIT);
console.log('settings', sbad.length, JSON.stringify(sbad.slice(0, 14)));
await sp.screenshot({ path: `output/audit-${lang}-${W}-settings.png`, fullPage: true });
await finish(run);
