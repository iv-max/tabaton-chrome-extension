// Auto-reload, the panel's side: the small form from a tab's menu, the green mark on the tab
// with the time left, and the × that stops it. The timers themselves run in the background
// (bg/reload.js), so they go on with the panel closed.

const AR_DEFAULT = { h: 0, m: 5, s: 0, random: true, spread: 30 };
const AR_MAX_HOURS = 25;

const pad2 = (n) => String(n).padStart(2, '0');
function fmtLeft(ms) {
  const t = Math.max(0, Math.round(ms / 1000));
  return Math.floor(t / 3600) + ':' + pad2(Math.floor((t % 3600) / 60)) + ':' + pad2(t % 60);
}

// a number with ▲ and ▼, like a timer: 00 to its maximum; the wheel and the arrow keys work too
function arSpinner(value, max, unit) {
  const box = el('span', 'arspin');
  const input = el('input', 'arnum');
  input.type = 'text';
  input.inputMode = 'numeric';
  input.maxLength = 2;
  input.setAttribute('aria-label', unit);
  const get = () => Math.min(max, Math.max(0, parseInt(input.value, 10) || 0));
  const put = (n) => { input.value = pad2(Math.min(max, Math.max(0, n))); };
  put(value);
  const step = (d) => put(get() + d);
  const btn = (cls, label, d) => {
    const b = el('button', 'arstep ' + cls, label);
    b.type = 'button';
    b.tabIndex = -1;
    b.setAttribute('aria-label', (d > 0 ? 'More ' : 'Less ') + unit);
    b.onclick = () => step(d);
    return b;
  };
  input.onkeydown = (e) => {
    if (e.key === 'ArrowUp') { e.preventDefault(); step(1); }
    if (e.key === 'ArrowDown') { e.preventDefault(); step(-1); }
  };
  input.onwheel = (e) => { e.preventDefault(); step(e.deltaY < 0 ? 1 : -1); };
  input.onblur = () => put(get());
  input.onfocus = () => input.select();
  const col = el('span', 'arcol');
  col.append(btn('up', '▲', 1), input, btn('down', '▼', -1));
  box.append(col, el('span', 'arunit', unit));
  return { box, get };
}

async function openAutoReload(t) {
  const on = data.autoReload[t.id];
  const { autoReloadLast } = await chrome.storage.local.get('autoReloadLast');
  const start = on
    ? { h: Math.floor(on.every / 3600), m: Math.floor((on.every % 3600) / 60), s: on.every % 60, random: !!on.spread, spread: on.spread || 30 }
    : { ...AR_DEFAULT, ...(autoReloadLast || {}) };

  const form = el('div', 'arform');
  form.append(el('div', 'arhead', 'Auto-reload'), el('div', 'artab', tabTitle(t) || t.url || ''));

  // a little earlier or later each time, by up to the share on the slider
  const rndRow = el('div', 'arrow2');
  const rndLabel = el('label', 'archeck');
  const rnd = el('input');
  rnd.type = 'checkbox';
  rnd.checked = start.random;
  rndLabel.append(rnd, el('span', null, 'Randomize timing'));
  rndLabel.title = 'Each reload comes a little earlier or later than the time set';
  const spread = el('input', 'arspread');
  spread.type = 'range';
  spread.min = '10'; spread.max = '100'; spread.step = '10';
  spread.value = String(start.spread);
  spread.setAttribute('aria-label', 'How much earlier or later');
  const spreadVal = el('span', 'arpct');
  const showSpread = () => {
    spreadVal.textContent = '±' + spread.value + '%';
    spread.disabled = !rnd.checked;
    spreadVal.classList.toggle('off', !rnd.checked);
  };
  spread.oninput = showSpread;
  rnd.onchange = showSpread;
  showSpread();
  rndRow.append(rndLabel, spread, spreadVal);

  // how often, as hours, minutes and seconds
  const every = el('div', 'arrow2 arevery');
  const h = arSpinner(start.h, AR_MAX_HOURS, 'h');
  const m = arSpinner(start.m, 59, 'm');
  const s = arSpinner(start.s, 59, 's');
  every.append(el('span', 'arlabel', 'Every'), h.box, m.box, s.box);

  const buttons = el('div', 'arbtns');
  const go = el('button', 'argo', on ? 'Update' : 'Start');
  go.type = 'button';
  go.onclick = () => run(async () => {
    const total = h.get() * 3600 + m.get() * 60 + s.get();
    if (total < 1) { note('Set a time of at least one second.'); return; }
    const pick = { h: h.get(), m: m.get(), s: s.get(), random: rnd.checked, spread: Number(spread.value) };
    await chrome.storage.local.set({ autoReloadLast: pick });
    closeMenu();
    await send({ type: 'autoReloadStart', tabId: t.id, every: total, spread: rnd.checked ? pick.spread : 0 });
  });
  buttons.append(go);
  if (on) {
    const stop = el('button', 'arstop', 'Stop');
    stop.type = 'button';
    stop.onclick = () => run(async () => { closeMenu(); await send({ type: 'autoReloadStop', tabId: t.id }); });
    buttons.append(stop);
  }
  form.append(rndRow, every, buttons);
  form.onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); go.click(); } };
  openForm(form);
  setTimeout(() => m.box.querySelector('input').focus());
}

// the green mark on a tab: at rest a pulsing reload sign; with the pointer on the row also the
// time to the next reload and a × that stops it
function autoReloadMark(t) {
  const rec = data.autoReload[t.id];
  if (!rec) return null;
  const mark = el('span', 'arl');
  const x = textBtn('arlx', '×', 'Stop auto-reload', () => run(() => send({ type: 'autoReloadStop', tabId: t.id })));
  const time = el('span', 'arltime', fmtLeft(rec.next - Date.now()));
  time.dataset.next = String(rec.next);
  const icon = el('span', 'arlicon');
  icon.innerHTML = ICONS.reload;
  icon.title = 'Auto-reload: every ' + fmtLeft(rec.every * 1000) + (rec.spread ? ' (±' + rec.spread + '%)' : '');
  mark.append(x, time, icon);
  return mark;
}

// the time left ticks once a second, in place, while there is anything to count down
let arTicker = 0;
function tickAutoReload() {
  const marks = document.querySelectorAll('.arltime');
  if (!marks.length || document.hidden) { clearInterval(arTicker); arTicker = 0; return; }
  const now = Date.now();
  for (const m of marks) m.textContent = fmtLeft(Number(m.dataset.next) - now);
}
function startAutoReloadTicker() {
  if (arTicker || !document.querySelector('.arltime')) return;
  arTicker = setInterval(tickAutoReload, 1000);
}

async function wipeAndReload(t) {
  const host = t.url ? new URL(t.url).hostname : 'this site';
  if (!(await ask(`Clear cookies and stored data for ${host} and reload the tab?\n\nYou will be signed out of that site.`, { ok: 'Clear and reload', danger: true }))) return;
  const origin = await send({ type: 'clearSiteAndReload', tabId: t.id });
  note('Cleared site data for ' + origin);
}

// ---- auto-reload and the other reloads in the panel's hooks ----
hook('tabMarks', autoReloadMark);
hook('rendered', startAutoReloadTicker);
hook('tabMenu', (t, ids) => (ids.length > 1 ? [
  [`Reload ${ids.length} tabs (ignore cache)`, async () => { for (const id of ids) await chrome.tabs.reload(id, { bypassCache: true }); }, null, 'nocache']
] : [
  ['Reload (ignore cache)', () => chrome.tabs.reload(t.id, { bypassCache: true }), null, 'nocache'],
  ['Hard reload (clear site data)', () => wipeAndReload(t), null, 'wipe'],
  [data.autoReload[t.id] ? 'Auto-reload… (on)' : 'Auto-reload…', () => openAutoReload(t), null, 'autoreload'],
  ...(data.autoReload[t.id] ? [['Stop auto-reload', () => send({ type: 'autoReloadStop', tabId: t.id })]] : [])
]));
