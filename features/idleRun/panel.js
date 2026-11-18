// Tabs at play (Settings › Fun). Left alone for a few minutes (Run when idle), or from the little
// fun button at the bottom, the tabs' icons run out of the list, from the bottom window up: first
// each window's own tabs, then its groups whole. They run round the panel's edge, against the
// clock, each one jiggling a little as molecules do; the list behind them fades. Under the pointer
// they grow; moving the pointer up drives them one way, down the other, and left alone they run
// on at an easy pace. A magnet waits at the bottom: drag it and they all gather round it; let go
// and they run again. The pointer resting on a window, a click in the list or Esc calls them home:
// they speed up and are back in their places in about two seconds.
// Light: nothing runs until it starts; then one frame loop moves at most 48 icons by transforms,
// and it pauses while the panel is out of sight.

const IR_MAX = 48;
const IR_SPEED = 3.4;   // em a second round the panel, left alone
const IR = { on: false, phase: '', sprites: [], raf: 0, t0: 0, last: 0, off: 0, vel: 0, dir: 1, em: 13,
  px: -1, py: -1, mag: null, layer: null, magnet: null, wakeTimer: 0, active: Date.now(), path: null };

const irEase = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));

// the panel's edge, inset a little, as a loop against the clock from the top right corner
function irPath() {
  const m = IR.em * 0.95;
  const w = Math.max(10, innerWidth - 2 * m), h = Math.max(10, innerHeight - 2 * m);
  return { m, w, h, P: 2 * (w + h) };
}
function irAt(s, p) {
  s = ((s % p.P) + p.P) % p.P;
  if (s < p.w) return [p.m + p.w - s, p.m];
  s -= p.w;
  if (s < p.h) return [p.m, p.m + s];
  s -= p.h;
  if (s < p.w) return [p.m + s, p.m + p.h];
  s -= p.w;
  return [p.m + p.w, p.m + p.h - s];
}

// where a tab or a group sits in the list now: its icon, its group's header, or its window's header
function irHome(sp) {
  const seen = (r) => r && r.width && r.bottom > 0 && r.top < innerHeight;
  const list = $('list');
  let r = null;
  if (sp.tabId != null) {
    const img = list.querySelector(`.tab[data-tid="${sp.tabId}"] img`);
    r = img && img.getBoundingClientRect();
  } else {
    const head = list.querySelector(`.gbox[data-uid="${CSS.escape(sp.uid)}"] > .ghead`);
    if (head) { const g = head.getBoundingClientRect(); r = { left: g.left, top: g.top, width: sp.w, height: g.height, bottom: g.bottom }; }
  }
  if (!seen(r)) {
    const wh = list.querySelector(`.winbox[data-win="${sp.winId}"] > .whead`);
    const g = wh && wh.getBoundingClientRect();
    if (seen(g)) return [g.left + IR.em * 2.6, g.top + g.height / 2];
    return null;
  }
  return [r.left + r.width / 2, r.top + r.height / 2];
}

function irIcon(url) {
  const img = el('img');
  img.src = favicon(url).replace('size=16', 'size=32');
  img.alt = '';
  return img;
}

// what runs: from the bottom window up, each window's own tabs first, then its groups whole
function irMake() {
  const out = [];
  for (const w of [...data.windows].reverse()) {
    for (const e of w.seq) if (e.type === 'tab' && out.length < IR_MAX) out.push({ tabId: e.tab.id, winId: w.id, url: e.tab.url });
    for (const e of w.seq) {
      if (e.type !== 'group' || out.length >= IR_MAX) continue;
      const g = data.items[e.uid];
      if (g) out.push({ uid: e.uid, winId: w.id, title: g.title || tx('panel_no_name_paren'), color: COLORS[g.color] || COLORS.grey, urls: (g.tabs || []).slice(0, 4).map((t) => t.url) });
    }
  }
  return out;
}

function irCan() {
  return data && !IR.on && !document.hidden && !drag && !ui.query && !ui.audio && !ui.bookmarks &&
    data.windows.reduce((n, w) => n + w.tabCount, 0) > 1;
}

function irStart() {
  if (!irCan()) return;
  IR.em = parseFloat(getComputedStyle(document.body).fontSize) || 13;
  IR.path = irPath();
  const layer = el('div', 'irlayer');
  layer.setAttribute('aria-hidden', 'true');
  document.body.append(layer);
  IR.layer = layer;
  IR.sprites = irMake().map((sp) => {
    let node;
    if (sp.tabId != null) node = irIcon(sp.url);
    else {
      node = el('span', 'irg');
      node.style.setProperty('--gc', sp.color);
      node.append(el('span', 'irgn', sp.title), ...sp.urls.map(irIcon));
    }
    node.classList.add('irs');
    layer.append(node);
    return Object.assign(sp, { node, mode: 'wait', x: 0, y: 0, ph: [Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3, Math.random() * 6.3], fq: 0.8 + Math.random() * 0.9 });
  });
  // their places in the train round the edge; what would not fit round it stays home
  let o = 0;
  const gap = IR.em * 0.55;
  IR.sprites = IR.sprites.filter((sp, i) => {
    sp.w = sp.node.offsetWidth || IR.em * 1.3;
    sp.h = sp.node.offsetHeight || IR.em * 1.3;
    if (i) o += sp.w / 2 + gap;
    sp.o = o;
    o += sp.w / 2;
    if (o > IR.path.P - gap) { sp.node.remove(); return false; }
    const home = irHome(sp) || [innerWidth / 2, innerHeight / 2];
    sp.x = home[0]; sp.y = home[1];
    return true;
  });
  // the first out reaches the edge where the bottom of the list is, then runs on from there
  IR.off = innerWidth * 0.5 + IR.path.w + IR.path.h;
  const stagger = Math.min(0.09, 3 / Math.max(1, IR.sprites.length));
  IR.sprites.forEach((sp, i) => { sp.go = 0.15 + i * stagger; });
  IR.vel = IR_SPEED * IR.em; IR.dir = 1; IR.mag = null;
  IR.on = true; IR.phase = 'run';
  IR.t0 = IR.last = performance.now();
  document.body.classList.add('irun');
  irMagnet();
  addEventListener('pointermove', irPointer, { passive: true });
  addEventListener('keydown', irKey, true);
  $('list').addEventListener('click', irClick, true);
  $('list').addEventListener('contextmenu', irClick, true);
  irPaintBtn();
  IR.raf = requestAnimationFrame(irFrame);
}

// a jiggle round each one's place: two slow waves each way, its own pace and start
function irJiggle(sp, t) {
  const a = IR.em * 0.32;
  return [a * (0.65 * Math.sin(t * 2.1 * sp.fq + sp.ph[0]) + 0.35 * Math.sin(t * 5.3 * sp.fq + sp.ph[1])),
    a * (0.65 * Math.sin(t * 1.7 * sp.fq + sp.ph[2]) + 0.35 * Math.sin(t * 4.7 * sp.fq + sp.ph[3]))];
}

// where one is headed now
function irTarget(sp, t) {
  if (sp.to === 'home') return sp.home;
  if (sp.to === 'mag' && IR.mag) {
    // round the magnet, packed close as seeds in a sunflower
    const r = IR.em * 1.05 * Math.sqrt(sp.k + 0.6);
    const a = sp.k * 2.39996;
    return [IR.mag.x + r * Math.cos(a), IR.mag.y + r * Math.sin(a)];
  }
  return irAt(IR.off - sp.o, IR.path);
}

function irFly(sp, to, t, dur) {
  sp.mode = 'fly'; sp.to = to; sp.from = [sp.x, sp.y]; sp.start = t; sp.dur = dur;
}

function irFrame(now) {
  if (!IR.on) return;
  const dt = Math.min(0.05, (now - IR.last) / 1000);
  IR.last = now;
  const t = (now - IR.t0) / 1000;
  IR.path = irPath();
  const v0 = IR_SPEED * IR.em;
  const want = IR.phase === 'home' ? IR.dir * v0 * 6 : IR.dir * v0;
  IR.vel += (want - IR.vel) * (1 - Math.exp(-dt * 1.4));
  if (Math.abs(IR.vel) > v0 * 0.5) IR.dir = Math.sign(IR.vel);
  IR.off += IR.vel * dt;
  const reach = IR.em * 3.6;
  let left = 0;
  for (const sp of IR.sprites) {
    if (sp.mode === 'wait') {
      if (t < sp.go) { sp.node.style.opacity = '0'; left++; continue; }
      sp.node.style.opacity = '';
      irFly(sp, 'loop', t, 0.95);
    }
    if (sp.mode === 'gone') continue;
    left++;
    const T = irTarget(sp, t);
    if (sp.mode === 'fly') {
      const u = (t - sp.start) / sp.dur;
      const k = irEase(u);
      sp.x = sp.from[0] + (T[0] - sp.from[0]) * k;
      sp.y = sp.from[1] + (T[1] - sp.from[1]) * k;
      if (u >= 1) {
        if (sp.to === 'home') { sp.mode = 'gone'; sp.node.style.opacity = '0'; continue; }
        sp.mode = 'follow';
      }
    } else {
      const k = 1 - Math.exp(-dt * 14);
      sp.x += (T[0] - sp.x) * k;
      sp.y += (T[1] - sp.y) * k;
    }
    // jiggling while it runs or waits by the magnet, not on its way home
    const j = sp.to === 'home' ? [0, 0] : irJiggle(sp, t);
    // a wide one (a group) keeps all of itself inside the panel at the corners
    const x = Math.min(innerWidth - sp.w / 2 - 2, Math.max(sp.w / 2 + 2, sp.x + j[0]));
    const y = Math.min(innerHeight - sp.h / 2 - 2, Math.max(sp.h / 2 + 2, sp.y + j[1]));
    const d = Math.hypot(x - IR.px, y - IR.py);
    const s = IR.phase === 'home' || d >= reach ? 1 : 1 + 1.25 * irEase(1 - d / reach);
    sp.node.style.transform = `translate(${(x - sp.w / 2).toFixed(1)}px, ${(y - sp.h / 2).toFixed(1)}px)` + (s > 1.01 ? ` scale(${s.toFixed(3)})` : '');
    sp.node.style.zIndex = s > 1.01 ? '2' : '';
  }
  if (IR.phase === 'home' && (!left || t > IR.homeBy)) { irEnd(); return; }
  IR.raf = requestAnimationFrame(irFrame);
}

// home: a short dash round the edge, then each flies back to its place; the list comes back
function irWake() {
  if (!IR.on || IR.phase === 'home') return;
  IR.phase = 'home';
  irMagnetHome();
  if (IR.magnet) IR.magnet.classList.add('gone');
  const t = (performance.now() - IR.t0) / 1000;
  IR.homeBy = t + 2.6;
  setTimeout(() => {
    if (!IR.on) return;
    document.body.classList.remove('irun');
    const now = (performance.now() - IR.t0) / 1000;
    IR.sprites.forEach((sp, i) => {
      const home = irHome(sp);
      if (sp.mode === 'wait') { sp.mode = 'gone'; sp.node.style.opacity = '0'; return; }
      if (!home) { sp.mode = 'gone'; sp.node.style.opacity = '0'; return; }
      sp.home = home;
      irFly(sp, 'home', now + Math.min(0.35, i * 0.012), 1.0);
      sp.start = now + Math.min(0.35, i * 0.012);
      sp.from = [sp.x, sp.y];
    });
  }, 550);
}

function irEnd() {
  cancelAnimationFrame(IR.raf);
  IR.on = false; IR.phase = '';
  document.body.classList.remove('irun');
  if (IR.layer) IR.layer.remove();
  IR.layer = null; IR.magnet = null; IR.sprites = [];
  removeEventListener('pointermove', irPointer);
  removeEventListener('keydown', irKey, true);
  $('list').removeEventListener('click', irClick, true);
  $('list').removeEventListener('contextmenu', irClick, true);
  clearTimeout(IR.wakeTimer);
  IR.active = Date.now();
  irPaintBtn();
}

// the pointer: they grow under it; up drives them one way, down the other; resting on a window
// calls them home
function irPointer(e) {
  if (IR.py >= 0 && IR.phase === 'run' && !IR.mag) {
    const dy = e.clientY - IR.py;
    const cap = IR_SPEED * IR.em * 12;
    IR.vel = Math.max(-cap, Math.min(cap, IR.vel - dy * 4));
  }
  IR.px = e.clientX; IR.py = e.clientY;
  const onWin = IR.phase === 'run' && !IR.mag && e.target.closest && e.target.closest('#list .winbox');
  if (onWin && !IR.wakeTimer) IR.wakeTimer = setTimeout(() => { IR.wakeTimer = 0; irWake(); }, 320);
  if (!onWin && IR.wakeTimer) { clearTimeout(IR.wakeTimer); IR.wakeTimer = 0; }
}
function irKey(e) { if (e.key === 'Escape') { e.preventDefault(); irWake(); } }
// a click in the list while they run only calls them home
function irClick(e) {
  if (!IR.on) return;
  e.preventDefault();
  e.stopPropagation();
  irWake();
}

// ---- the magnet: waits at the bottom; dragged, they gather round it; let go, they run again ----
const IR_MAGNET = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3h5v8.5a2 2 0 0 0 4 0V3h5v8.5a7 7 0 0 1-14 0z" fill="#e5484d"/><path d="M5 3h5v3.6H5zM14 3h5v3.6h-5z" fill="#d7dade"/></svg>';
function irMagnet() {
  const b = el('button', 'irmagnet');
  b.type = 'button';
  b.title = tx('idlerun_magnet_drag_it_and_the_tabs');
  b.setAttribute('aria-label', b.title);
  b.innerHTML = IR_MAGNET;
  IR.layer.append(b);
  IR.magnet = b;
  b.addEventListener('pointerdown', (e) => {
    if (IR.phase !== 'run') return;
    e.preventDefault();
    b.setPointerCapture(e.pointerId);
    b.classList.add('held');
    IR.mag = { x: e.clientX, y: e.clientY };
    irMagnetAt(e.clientX, e.clientY);
    const t = (performance.now() - IR.t0) / 1000;
    let k = 0;
    for (const sp of IR.sprites) if (sp.mode !== 'wait' && sp.mode !== 'gone') { sp.k = k++; irFly(sp, 'mag', t, 0.55); }
  });
  b.addEventListener('pointermove', (e) => {
    if (!IR.mag) return;
    IR.mag.x = e.clientX; IR.mag.y = e.clientY;
    irMagnetAt(e.clientX, e.clientY);
  });
  const drop = () => {
    if (!IR.mag) return;
    IR.mag = null;
    irMagnetHome();
    const t = (performance.now() - IR.t0) / 1000;
    for (const sp of IR.sprites) if (sp.to === 'mag') irFly(sp, 'loop', t, 0.9);
  };
  b.addEventListener('pointerup', drop);
  b.addEventListener('pointercancel', drop);
}
function irMagnetAt(x, y) {
  const b = IR.magnet;
  b.style.left = x + 'px';
  b.style.top = y + 'px';
  b.style.bottom = 'auto';
}
function irMagnetHome() {
  const b = IR.magnet;
  if (!b) return;
  b.classList.remove('held');
  b.style.left = b.style.top = b.style.bottom = '';
}

// ---- the fun button at the bottom; Run when idle ----
const irBtn = el('button', 'ico irbtn');
irBtn.id = 'irBtn';
irBtn.type = 'button';
irBtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 1.6l1.3 3.6 3.6 1.3-3.6 1.3L8 11.4 6.7 7.8 3.1 6.5l3.6-1.3z" fill="currentColor"/><circle cx="13" cy="12.6" r="1.1" fill="currentColor"/><circle cx="3.4" cy="12.2" r=".8" fill="currentColor"/></svg>';
irBtn.onclick = () => (IR.on ? irWake() : irStart());
$('foot').append(irBtn);
function irPaintBtn() {
  irBtn.hidden = settings.funButtons === false;
  irBtn.title = IR.on ? tx('idlerun_call_the_tabs_home') : tx('idlerun_let_the_tabs_run_round');
  irBtn.setAttribute('aria-label', irBtn.title);
  irBtn.setAttribute('aria-pressed', String(IR.on));
}
hook('style', irPaintBtn);

// left alone: anything done in the panel, or a tab switched to, counts as not
for (const ev of ['pointerdown', 'keydown', 'wheel', 'pointermove']) {
  addEventListener(ev, () => { if (!IR.on) IR.active = Date.now(); }, { passive: true, capture: true });
}
chrome.tabs.onActivated.addListener(() => { if (!IR.on) IR.active = Date.now(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (IR.on) cancelAnimationFrame(IR.raf); return; }
  IR.active = Date.now();
  if (IR.on) { IR.last = performance.now(); IR.raf = requestAnimationFrame(irFrame); }
});
setInterval(() => {
  if (IR.on || settings.idleRun === false) return;
  const min = Number(settings.idleRunMin) || 3;
  if (Date.now() - IR.active >= min * 60000) irStart();
}, 10000);
