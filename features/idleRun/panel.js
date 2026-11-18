// Tabs at play (Settings › Fun). Left alone for a few minutes (Run when idle), or from the magic
// wand at the bottom, the tabs run out of their windows, from the bottom window up: each tab leaves
// its row, runs out through its window's header (its door) and on round the panel's edge, against
// the clock, jiggling a little as molecules do; first a window's own tabs, then its groups, each
// group as its name and its tabs one after another on a pale band of its colour that follows them.
// The list behind fades. Under the pointer they grow. With the pointer high in the panel they speed
// up one way, low the other way, and in the middle (or away) they run at an easy pace. A magnet
// waits at the bottom: drag it and they chase it, each on a path of its own, lagging behind and
// overshooting; let go and they run on. Coming home they run back to their window's door and in to
// their places, in about two seconds: started from the wand, a click on a window or a group calls
// them; started by themselves, the pointer coming over the windows does (and any click, or Esc).
// The buttons up top run out with them, after the tabs, and come back to their places too.
// Light: nothing runs until it starts; then one frame loop moves the icons by transforms, and it
// pauses while the panel is out of sight.

const IR_MAX = 90;
const IR_SPEED = 3.4;   // em a second round the edge, at an easy pace
const IR_FAST = 24;     // em a second with the pointer high or low in the panel
const IR_OUT = 40;      // em a second on the way out of the list
const IR_EXIT = 12;     // em a second round the edge while they are still coming out, in a line
const IR = { on: false, manual: false, phase: '', sprites: [], bands: [], raf: 0, t0: 0, last: 0, vel: 0, dir: 1,
  em: 13, px: -1, py: -1, mag: null, layer: null, svg: null, magnet: null, wakeTimer: 0, active: Date.now(), path: null };

const irEase = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const irDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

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
// the place on the loop nearest a point
function irNear(x, y, p) {
  const c = (v, a, b) => Math.max(a, Math.min(b, v));
  const opts = [
    [Math.abs(y - p.m), c(p.m + p.w - x, 0, p.w)],
    [Math.abs(x - p.m), p.w + c(y - p.m, 0, p.h)],
    [Math.abs(y - p.m - p.h), p.w + p.h + c(x - p.m, 0, p.w)],
    [Math.abs(x - p.m - p.w), 2 * p.w + p.h + c(p.m + p.h - y, 0, p.h)]];
  return opts.sort((a, b) => a[0] - b[0])[0][1];
}
// a point along a line of points, at a share u of its length
function irAlong(pts, u) {
  const lens = [];
  let total = 0;
  for (let i = 1; i < pts.length; i++) { const l = irDist(pts[i - 1], pts[i]); lens.push(l); total += l; }
  let d = Math.max(0, Math.min(1, u)) * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const k = lens[i] ? Math.min(1, d / lens[i]) : 1;
      return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * k, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * k];
    }
    d -= lens[i];
  }
  return pts[pts.length - 1];
}
const irLen = (pts) => pts.slice(1).reduce((n, q, i) => n + irDist(pts[i], q), 0);

const irSeen = (r) => r && r.width && r.bottom > 0 && r.top < innerHeight;
// a window's door: its header, near its name; and where its tabs come out on the edge: the right
// edge, level with the door
function irDoor(winId) {
  const wh = $('list').querySelector(`.winbox[data-win="${winId}"] > .whead`);
  const r = wh && wh.getBoundingClientRect();
  if (!irSeen(r)) return null;
  const y = Math.max(IR.path.m, Math.min(IR.path.m + IR.path.h, r.top + r.height / 2));
  return { door: [r.left + IR.em * 2.4, r.top + r.height / 2], exit: [IR.path.m + IR.path.w, y],
    exitS: 2 * IR.path.w + IR.path.h + (IR.path.m + IR.path.h - y) };
}
// where a tab or a group's name sits in the list now (its window's door when it cannot be seen)
function irHome(sp, d) {
  let r = null;
  const list = $('list');
  if (sp.tabId != null) {
    const img = list.querySelector(`.tab[data-tid="${sp.tabId}"] img`);
    r = img && img.getBoundingClientRect();
  } else {
    const head = list.querySelector(`.gbox[data-uid="${CSS.escape(sp.uid)}"] > .ghead`);
    const g = head && head.getBoundingClientRect();
    if (g) r = { left: g.left + IR.em * 0.6, top: g.top, width: sp.w, height: g.height, bottom: g.bottom };
  }
  if (irSeen(r)) return [r.left + r.width / 2, r.top + r.height / 2];
  return d ? d.door : null;
}
// the way out of the list (and, backwards, the way home); a button up top goes straight up
function irWay(sp) {
  if (sp.btn) {
    const r = sp.btn.getBoundingClientRect();
    const home = [r.left + r.width / 2, r.top + r.height / 2];
    return { pts: [home, [home[0], IR.path.m]], exitS: irNear(home[0], IR.path.m, IR.path) };
  }
  const d = irDoor(sp.winId);
  const home = irHome(sp, d);
  if (d && home) return { pts: [home, d.door, d.exit], exitS: d.exitS };
  const at = home || [innerWidth / 2, innerHeight / 2];
  const s = irNear(at[0], at[1], IR.path);
  return { pts: [at, irAt(s, IR.path)], exitS: s };
}

// a running copy of a button up top, looking as it does there
function irButton(b) {
  const r = b.getBoundingClientRect();
  const cs = getComputedStyle(b);
  const node = b.cloneNode(true);
  node.removeAttribute('id');
  for (const n of node.querySelectorAll('[id]')) n.removeAttribute('id');
  node.disabled = false;
  node.className = 'irbutton';
  const bg = cs.backgroundColor;
  Object.assign(node.style, { width: r.width + 'px', height: r.height + 'px', color: cs.color, fontSize: cs.fontSize,
    fontWeight: cs.fontWeight, fontFamily: cs.fontFamily, opacity: cs.opacity,
    background: !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)' ? 'var(--hover, #f1f3f4)' : bg });
  const svgs = b.querySelectorAll('svg');
  node.querySelectorAll('svg').forEach((v, i) => {
    const q = svgs[i] && svgs[i].getBoundingClientRect();
    if (q) { v.style.width = q.width + 'px'; v.style.height = q.height + 'px'; }
  });
  return node;
}

function irIcon(url) {
  const img = el('img');
  img.src = favicon(url).replace('size=16', 'size=32');
  img.alt = '';
  return img;
}

// who runs: from the bottom window up, each window's own tabs first, then each group: its name,
// then its tabs
function irMake() {
  const out = [];
  const add = (sp) => { if (out.length < IR_MAX) out.push(sp); };
  for (const w of [...data.windows].reverse()) {
    for (const e of w.seq) if (e.type === 'tab') add({ tabId: e.tab.id, winId: w.id, url: e.tab.url });
    for (const e of w.seq) {
      if (e.type !== 'group') continue;
      const g = data.items[e.uid];
      if (!g) continue;
      const color = COLORS[g.color] || COLORS.grey;
      add({ uid: e.uid, winId: w.id, title: g.title || tx('panel_no_name_paren'), color, band: e.uid });
      for (const t of g.tabs || []) add({ tabId: t.id, winId: w.id, url: t.url, color, band: e.uid });
    }
  }
  return out;
}

function irCan() {
  return data && !IR.on && !document.hidden && !drag && !ui.query && !ui.audio && !ui.bookmarks &&
    data.windows.reduce((n, w) => n + w.tabCount, 0) > 1;
}

function irStart(manual) {
  if (!irCan()) return;
  IR.em = parseFloat(getComputedStyle(document.body).fontSize) || 13;
  IR.path = irPath();
  // after the tabs, the buttons up top, left to right
  const buttons = [...document.querySelectorAll('header .toolbar button')]
    .filter((b) => !b.hidden && b.getBoundingClientRect().width > 0).map((b) => ({ btn: b }));
  const layer = el('div', 'irlayer');
  layer.setAttribute('aria-hidden', 'true');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('irbands');
  layer.append(svg);
  document.body.append(layer);
  IR.layer = layer; IR.svg = svg;
  IR.sprites = [...irMake(), ...buttons].map((sp) => {
    let node;
    if (sp.btn) node = irButton(sp.btn);
    else if (sp.tabId != null) node = irIcon(sp.url);
    else { node = el('span', 'irgn' + (needsDarkText(sp.color) ? ' dark' : ''), sp.title); node.style.setProperty('--gc', sp.color); }
    node.classList.add('irs');
    node.style.opacity = '0';
    layer.append(node);
    return Object.assign(sp, { node, mode: 'wait', x: 0, y: 0, s: 0, vx: 0, vy: 0,
      ph: [0, 1, 2, 3, 4].map(() => Math.random() * 6.3), fq: 0.8 + Math.random() * 0.9,
      k: 5 + Math.random() * 8, spd: 0.6 + Math.random() * 0.4 });
  });
  // they come out evenly spaced: each leaves its row so as to reach the edge one gap after the one
  // before; what would not fit round the edge stays home
  const gap = IR.em * 0.5;
  const v0 = IR_SPEED * IR.em, vo = IR_OUT * IR.em, ve = IR_EXIT * IR.em;
  let room = 0, at = 0;
  IR.sprites = IR.sprites.filter((sp, i) => {
    sp.w = sp.node.offsetWidth || IR.em * 1.3;
    sp.h = sp.node.offsetHeight || IR.em * 1.3;
    const step = i ? IR.sprites[i - 1].w / 2 + gap + sp.w / 2 : 0;
    room += step;
    if (room + sp.w > IR.path.P) { sp.node.remove(); return false; }
    at += step / ve;
    const way = irWay(sp);
    sp.pts = way.pts; sp.exitS = way.exitS;
    sp.dur = irLen(sp.pts) / vo;
    sp.go = at - sp.dur;
    [sp.x, sp.y] = sp.pts[0];
    return true;
  });
  const first = Math.min(0, ...IR.sprites.map((sp) => sp.go));
  for (const sp of IR.sprites) sp.go += 0.15 - first;
  // a pale band of its colour under each group's name and tabs
  const bands = new Map();
  for (const sp of IR.sprites) {
    if (!sp.band) continue;
    if (!bands.has(sp.band)) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.style.setProperty('--gc', sp.color);
      svg.append(path);
      bands.set(sp.band, { path, members: [] });
    }
    bands.get(sp.band).members.push(sp);
  }
  IR.bands = [...bands.values()];
  IR.vel = ve; IR.dir = 1; IR.mag = null; IR.manual = !!manual; IR.outLeft = IR.sprites.length;
  IR.on = true; IR.phase = 'run';
  IR.t0 = IR.last = performance.now();
  document.body.classList.add('irun');
  irMagnet();
  addEventListener('pointermove', irPointer, { passive: true });
  document.documentElement.addEventListener('pointerleave', irAway);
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

// the speed round the edge: high in the panel fast one way, low fast the other, else easy
// (while they are still coming out, quicker, so the line comes out at once, evenly spaced)
function irWant() {
  const v0 = IR_SPEED * IR.em, vf = IR_FAST * IR.em;
  const easy = IR.dir * (IR.outLeft ? IR_EXIT * IR.em : v0);
  if (IR.phase !== 'run' || IR.py < 0) return easy;
  const q = IR.py / innerHeight;
  if (q < 0.35) return v0 + (vf - v0) * irEase((0.35 - q) / 0.25);
  if (q > 0.65) return -(v0 + (vf - v0) * irEase((q - 0.65) / 0.25));
  return easy;
}

function irFrame(now) {
  if (!IR.on) return;
  const dt = Math.min(0.1, (now - IR.last) / 1000);
  IR.last = now;
  const t = (now - IR.t0) / 1000;
  IR.path = irPath();
  const v0 = IR_SPEED * IR.em;
  IR.outLeft = IR.sprites.filter((sp) => sp.mode === 'wait' || sp.mode === 'out').length;
  IR.vel += (irWant() - IR.vel) * (1 - Math.exp(-dt * 3));
  if (Math.abs(IR.vel) > v0 * 0.5) IR.dir = Math.sign(IR.vel);
  const reach = IR.em * 3.6;
  let left = 0;
  for (const sp of IR.sprites) {
    if (sp.mode === 'gone') continue;
    left++;
    if (sp.mode === 'wait') {
      if (t < sp.go) continue;
      sp.mode = 'out'; sp.start = sp.go;
      sp.node.style.opacity = '';
      if (sp.btn) sp.btn.classList.add('iraway');
    }
    let p;
    let jig = true;
    if (sp.mode === 'out') {
      const u = (t - sp.start) / sp.dur;
      p = irAlong(sp.pts, u);
      jig = false;
      if (u >= 1) { sp.mode = 'loop'; sp.s = sp.exitS; }
    } else if (sp.mode === 'loop' || sp.mode === 'rejoin') {
      sp.s += IR.vel * dt;
      const q = irAt(sp.s, IR.path);
      if (sp.mode === 'rejoin') {
        const u = (t - sp.start) / 0.9;
        const k = irEase(u);
        p = [sp.from[0] + (q[0] - sp.from[0]) * k, sp.from[1] + (q[1] - sp.from[1]) * k];
        if (u >= 1) sp.mode = 'loop';
      } else p = q;
    } else if (sp.mode === 'mag') {
      // each chases its place round the magnet on a spring of its own, nudged by a slow wander,
      // so they lag, overshoot and come in on paths of their own
      const r = IR.em * 1.05 * Math.sqrt(sp.slot + 0.6);
      const a = sp.slot * 2.39996;
      const tx = (IR.mag ? IR.mag.x : innerWidth / 2) + r * Math.cos(a), ty = (IR.mag ? IR.mag.y : innerHeight / 2) + r * Math.sin(a);
      const c = 2 * Math.sqrt(sp.k) * 0.42;
      const wander = IR.em * 22;
      sp.vx += ((tx - sp.x) * sp.k - sp.vx * c + wander * Math.sin(t * 1.3 * sp.fq + sp.ph[4])) * dt;
      sp.vy += ((ty - sp.y) * sp.k - sp.vy * c + wander * Math.cos(t * 1.1 * sp.fq + sp.ph[0])) * dt;
      const vmax = IR.em * 45 * sp.spd, v = Math.hypot(sp.vx, sp.vy);
      if (v > vmax) { sp.vx *= vmax / v; sp.vy *= vmax / v; }
      p = [sp.x + sp.vx * dt, sp.y + sp.vy * dt];
    } else if (sp.mode === 'home') {
      const u = (t - sp.start) / sp.dur;
      p = irAlong(sp.pts, irEase(u));
      jig = false;
      if (u >= 1) { sp.mode = 'gone'; sp.node.style.opacity = '0'; if (sp.btn) sp.btn.classList.remove('iraway'); continue; }
    }
    [sp.x, sp.y] = p;
    const j = jig ? irJiggle(sp, t) : [0, 0];
    // a wide one (a group's name) keeps all of itself inside the panel at the corners
    const x = Math.min(innerWidth - sp.w / 2 - 2, Math.max(sp.w / 2 + 2, sp.x + j[0]));
    const y = Math.min(innerHeight - sp.h / 2 - 2, Math.max(sp.h / 2 + 2, sp.y + j[1]));
    sp.dx = x; sp.dy = y;
    const d = Math.hypot(x - IR.px, y - IR.py);
    const s = IR.phase === 'home' || d >= reach ? 1 : 1 + 1.25 * irEase(1 - d / reach);
    sp.node.style.transform = `translate(${(x - sp.w / 2).toFixed(1)}px, ${(y - sp.h / 2).toFixed(1)}px)` + (s > 1.01 ? ` scale(${s.toFixed(3)})` : '');
    sp.node.style.zIndex = s > 1.01 ? '2' : '';
  }
  // each group's band runs through its name and its tabs, wherever they are
  for (const b of IR.bands) {
    const pts = b.members.filter((sp) => sp.mode !== 'wait' && sp.mode !== 'gone').map((sp) => sp.dx.toFixed(1) + ' ' + sp.dy.toFixed(1));
    b.path.setAttribute('d', pts.length ? 'M' + pts.join(' L') + (pts.length === 1 ? ' l0.1 0' : '') : '');
  }
  if (IR.phase === 'home' && (!left || t > IR.homeBy)) { irEnd(); return; }
  IR.raf = requestAnimationFrame(irFrame);
}

// home: each runs back to its window's door and in to its place; the list comes back
function irWake() {
  if (!IR.on || IR.phase === 'home') return;
  IR.phase = 'home';
  IR.mag = null;
  irMagnetHome();
  if (IR.magnet) IR.magnet.classList.add('gone');
  document.body.classList.remove('irun');
  const t = (performance.now() - IR.t0) / 1000;
  IR.homeBy = t + 2.4;
  IR.sprites.forEach((sp, i) => {
    if (sp.mode === 'wait' || sp.mode === 'gone') { sp.mode = 'gone'; sp.node.style.opacity = '0'; return; }
    const way = irWay(sp);
    sp.pts = [[sp.x, sp.y], ...way.pts.slice(1).reverse(), way.pts[0]];
    sp.mode = 'home';
    sp.start = t + Math.min(0.3, i * 0.008);
    sp.dur = 1.6;
  });
}

function irEnd() {
  cancelAnimationFrame(IR.raf);
  for (const b of document.querySelectorAll('.iraway')) b.classList.remove('iraway');
  IR.on = false; IR.phase = '';
  document.body.classList.remove('irun');
  if (IR.layer) IR.layer.remove();
  IR.layer = null; IR.svg = null; IR.magnet = null; IR.sprites = []; IR.bands = [];
  removeEventListener('pointermove', irPointer);
  document.documentElement.removeEventListener('pointerleave', irAway);
  removeEventListener('keydown', irKey, true);
  $('list').removeEventListener('click', irClick, true);
  $('list').removeEventListener('contextmenu', irClick, true);
  clearTimeout(IR.wakeTimer);
  IR.wakeTimer = 0;
  IR.active = Date.now();
  irPaintBtn();
}

// the pointer: they grow under it, and its height sets their speed; run out by themselves, they
// go home as soon as it comes over the windows
function irPointer(e) {
  IR.px = e.clientX; IR.py = e.clientY;
  const onWin = !IR.manual && IR.phase === 'run' && !IR.mag && e.target.closest && e.target.closest('#list .winbox');
  if (onWin && !IR.wakeTimer) IR.wakeTimer = setTimeout(() => { IR.wakeTimer = 0; irWake(); }, 120);
  if (!onWin && IR.wakeTimer) { clearTimeout(IR.wakeTimer); IR.wakeTimer = 0; }
}
function irAway() { IR.px = IR.py = -1; }
function irKey(e) { if (e.key === 'Escape') { e.preventDefault(); irWake(); } }
// a click in the list while they run does nothing else; it calls them home when it lands on a
// window or a group (run out by themselves: anywhere)
function irClick(e) {
  if (!IR.on) return;
  e.preventDefault();
  e.stopPropagation();
  if (!IR.manual || (e.target.closest && e.target.closest('.winbox, .gbox'))) irWake();
}

// ---- the magnet: waits at the bottom; dragged, they chase it; let go, they run again ----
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
    let k = 0;
    for (const sp of IR.sprites) {
      if (sp.mode === 'wait' || sp.mode === 'gone') continue;
      sp.slot = k++;
      sp.mode = 'mag';
      sp.vx = (Math.random() - 0.5) * IR.em * 10; sp.vy = (Math.random() - 0.5) * IR.em * 10;
    }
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
    for (const sp of IR.sprites) {
      if (sp.mode !== 'mag') continue;
      sp.mode = 'rejoin'; sp.start = t; sp.from = [sp.x, sp.y];
      sp.s = irNear(sp.x, sp.y, IR.path);
    }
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

// ---- the magic wand at the bottom; Run when idle ----
const irBtn = el('button', 'ico irbtn');
irBtn.id = 'irBtn';
irBtn.type = 'button';
irBtn.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M2.6 13.4l7.6-7.6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><path d="M8.9 7.1l1.3-1.3" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".55"/><path d="M12.2 1.4l.55 1.3 1.3.55-1.3.55-.55 1.3-.55-1.3-1.3-.55 1.3-.55z" fill="currentColor"/><circle cx="14" cy="7.2" r=".75" fill="currentColor"/><circle cx="8.6" cy="2.2" r=".6" fill="currentColor"/></svg>';
irBtn.onclick = () => (IR.on ? irWake() : irStart(true));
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
  if (Date.now() - IR.active >= min * 60000) irStart(false);
}, 10000);
