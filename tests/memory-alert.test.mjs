// The memory alert: a tab over the limit pulses, and so do its group, the group that
// holds that group, and its window. The Settings sample and the limit field follow along.
import { launch, ok, shot, finish } from './lib.mjs';

const run = await launch({ pages: ['alpha', 'heavy', 'beta'], height: 900 });
const { panel } = run;

// "Heavy" holds the heavy page and sits inside "Outer", which is folded in Chrome
await panel.evaluate(async () => {
  const tabs = await chrome.tabs.query({});
  const by = (n) => tabs.find((t) => (t.url || '').endsWith(n + '.html')).id;
  const outer = await chrome.tabs.group({ tabIds: [by('beta')] });
  await chrome.tabGroups.update(outer, { title: 'Outer', color: 'purple' });
  const heavy = await chrome.tabs.group({ tabIds: [by('heavy')] });
  await chrome.tabGroups.update(heavy, { title: 'Heavy', color: 'green' });
  await chrome.tabGroups.update(outer, { collapsed: true });
});
await panel.waitForTimeout(2500);
const uids = await panel.evaluate(() => Object.fromEntries([...document.querySelectorAll('.gbox[data-uid]')]
  .map((b) => [b.querySelector(':scope > .ghead .name').textContent, b.dataset.uid])));
await panel.evaluate(async (u) => { await chrome.storage.local.set({ parents: { [u.Heavy]: u.Outer } }); }, uids);
await panel.reload();
await panel.waitForTimeout(2500);

let sp = null;
const openSettings = async () => { if (!sp) sp = await run.settingsPage(); };
const sample = () => sp.evaluate(() => {
  const s = document.getElementById('setAlertSample');
  return { text: s.textContent, pulsing: s.classList.contains('alarm'), anim: getComputedStyle(s).animationName,
    fieldOff: document.getElementById('setAlertMb').disabled };
});
const setMb = (v) => sp.evaluate((v) => {
  const f = document.getElementById('setAlertMb');
  f.value = String(v);
  f.dispatchEvent(new Event('change', { bubbles: true }));
}, v);
const rows = () => panel.evaluate(() => {
  const row = (t) => [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes(t));
  const alarmIn = (n) => (n ? n.querySelector('.alarm') : null);
  const heavy = row('Heavy page'), alpha = row('Page alpha');
  const hv = alarmIn(heavy && heavy.querySelector('.perfval'));
  const head = (name) => [...document.querySelectorAll('.ghead')].find((h) => h.querySelector('.name').textContent === name);
  const outer = head('Outer');
  return {
    heavyAlarm: !!hv,
    heavyAnim: hv ? getComputedStyle(hv).animationName : null,
    heavyText: heavy ? heavy.querySelector('.perfval').textContent : null,
    heavyTip: heavy ? heavy.title : '',
    alphaAlarm: !!alarmIn(alpha && alpha.querySelector('.perfval')),
    alphaText: alpha ? alpha.querySelector('.perfval').textContent : null,
    winAlarm: !!document.querySelector('.winbox > .whead .perfcount .alarm'),
    outerAlarm: !!alarmIn(outer),
    outerAnim: alarmIn(outer) ? getComputedStyle(alarmIn(outer)).animationName : null,
    heavyGroupShown: !!head('Heavy'),
    anyAlarm: document.querySelectorAll('#list .alarm').length,
    timer: perf.timer !== null,
    reading: perf.tabs[Object.values(data.tabById).find((t) => /heavy/.test(t.url)).id]
  };
});

// off by default
let r = await rows();
ok('off by default: nothing pulses', r.anyAlarm === 0, JSON.stringify(r.reading));
await openSettings();
let s = await sample();
ok('off: the sample shows 500 MB, grey, field disabled', s.text === '0.49G' && !s.pulsing && s.fieldOff, JSON.stringify(s));

// on, with a 50 MB limit
await sp.check('#setAlert');
s = await sample();
ok('on: the sample pulses', s.pulsing && s.anim === 'alarm' && !s.fieldOff, JSON.stringify(s));
await setMb(50);
await panel.waitForTimeout(200);
s = await sample();
ok('limit of 50 MB shows as 0.05G', s.text === '0.05G', s.text);
await shot(sp, 'alert-settings');
await panel.waitForTimeout(1500);

r = await rows();
ok('window counter pulses', r.winAlarm, JSON.stringify(r.reading));
ok('folded parent group pulses for the nested heavy tab (red pill)', !r.heavyGroupShown && r.outerAlarm && r.outerAnim === 'alarmpill', JSON.stringify(r));
ok('light tab stays plain', !r.alphaAlarm, r.alphaText);
await shot(panel, 'alert-folded');

// unfold the parent: the inner group pulses too
await panel.evaluate(async () => {
  for (const g of await chrome.tabGroups.query({ title: 'Outer' })) await chrome.tabGroups.update(g.id, { collapsed: false });
});
await panel.waitForTimeout(1500);
const inner = await panel.evaluate(() => {
  const h = [...document.querySelectorAll('.ghead')].find((x) => x.querySelector('.name').textContent === 'Heavy');
  const a = h && h.querySelector('.alarm');
  return a ? getComputedStyle(a).animationName : null;
});
ok('the heavy tab\'s own group pulses', inner === 'alarmpill', String(inner));
r = await rows();
ok('heavy tab pulses', r.heavyAlarm && r.heavyAnim === 'alarm', JSON.stringify({ text: r.heavyText, reading: r.reading }));
ok('tooltip names the alert', /over the 0\.05G alert/.test(r.heavyTip), r.heavyTip.split('\n').pop());

// pulsing never moves the rows
const hs = await panel.evaluate(async () => {
  const row = [...document.querySelectorAll('.tab')].find((x) => x.textContent.includes('Heavy page'));
  const out = [];
  for (let i = 0; i < 6; i++) { out.push(row.getBoundingClientRect().height); await new Promise((d) => setTimeout(d, 170)); }
  return out;
});
ok('row height stays the same while it pulses', new Set(hs).size === 1, JSON.stringify(hs));
await shot(panel, 'alert-open', { fullPage: true });

// memory hidden: only the heavy tab still shows its number
await openSettings();
await sp.uncheck('#setMem');
await panel.waitForTimeout(300);
r = await rows();
ok('memory hidden: the heavy tab still shows it, pulsing', r.heavyAlarm && /G/.test(r.heavyText), r.heavyText);
ok('memory hidden: light tabs show nothing', r.alphaText === '', JSON.stringify(r.alphaText));
ok('readings keep running for the alert', r.timer);

// a limit out of range is refused
await setMb(10);
await panel.waitForTimeout(200);
const bad = await sp.evaluate(() => ({ field: document.getElementById('setAlertMb').value, saved: settings.memAlertMb,
  toast: document.getElementById('toast').textContent }));
ok('a limit under 50 MB is refused and the field goes back', bad.field === '50' && bad.saved === 50 && /between 50/.test(bad.toast), JSON.stringify(bad));

// off again: nothing pulses and, with memory hidden, nothing is measured
await sp.uncheck('#setAlert');
await panel.waitForTimeout(300);
r = await rows();
s = await sample();
ok('alert off: nothing pulses, sample grey', r.anyAlarm === 0 && !s.pulsing, JSON.stringify(s));
ok('alert off and memory hidden: no readings run', !r.timer);
const saved = await panel.evaluate(async () => (await chrome.storage.local.get('settings')).settings);
ok('settings saved', saved.memAlert === false && saved.memAlertMb === 50 && saved.showMem === false, JSON.stringify(saved));
await finish(run);
