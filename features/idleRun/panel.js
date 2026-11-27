// Tabs at play (Settings › Fun). Left alone for a while (Run when idle, in seconds), or from the
// magic wand at the bottom, everything leaves its place in the list, from the bottom window up:
// each window's own tabs, then each group (its name, then its tabs), then the window's name; the
// buttons up top go last. Each runs out of its window through the header (its door) and on round
// the panel's edge, against the clock; its place in the list stays empty until it is back.
// Out there they live in a little world of their own (physics.js): each pulled along on a spring,
// a little faster or slower than the others, so they catch up and push; they knock into one another
// and off the walls and corners, which sets them spinning, and the medium slows both down; some are
// springier and, squeezed in a crowd, leap off (gently on the run, more round the magnet). One knocked
// off the edge does not fly back to its old place: it is drawn to the nearest edge and runs on there. A group crawls along as a worm on a pale band of
// its colour: only its head (its name) has a place on the loop, each of its tabs follows the one in
// front, close behind; it crawls over a stranger in its way. Under the pointer they grow; with the pointer high in the
// panel they race one way, low the other, and in the middle (or away) they run at an easy pace.
// A magnet waits at the bottom: drag it and they chase it, each its own way; let go and they
// tumble apart and run on. Home: started from the wand, a click on a window or a group; started by
// themselves, the pointer anywhere in the panel but the corridor at the bottom (the strip with the
// magnet and the button beside it: while the pointer is there you may play — drag the magnet, change
// the way to play — and the next way to play waits; out of it, they go home), a click anywhere out
// of the corridor or a key pressed; Esc or the wand always. They run home round the edge, queue at their door and are back in their places in two or
// three seconds (see irWake); a window's door is its header, or, with the header out of sight, the
// edge of the list in sight above or below it (always out to the right).
// Left alone means nothing done in the panel for the time set (Run when idle), with the pointer away
// from the panel, no menu open, nothing typed in the search and nothing being typed in the panel.
// The walls are felt: the panel resized, the walls coming in push what they meet; the window moved
// across the screen, everything lags behind it and knocks about (inertia).
// Another way to play may take the little world over for a while (IR.act, see features/funActs):
// then each one there is moved by its forces, not by its place on the loop or round the magnet.
// Light: nothing runs until it starts; then the physics runs 30 times a second (knocks found
// through a grid of cells) and the drawing only moves and turns things; it pauses while the panel
// is out of sight.

const IR_MAX = 160;
const IR_SPEED = 3.4;   // em a second round the edge, at an easy pace
const IR_FAST = 60;     // em a second with the pointer high or low in the panel
// how far from the pointer one starts to grow under it (em)
const IR_REACH = 3.6;
const IR_OUT = 40;      // em a second on the way out of the list
const IR_EXIT = 12;     // em a second round the edge while they are still coming out, in a line
const IR_DT = 1 / 30;   // the physics' step
const IR = { on: false, manual: false, phase: '', sprites: [], bands: [], raf: 0, t0: 0, last: 0, acc: 0, vel: 0,
  dir: 1, em: 13, px: -1, py: -1, mag: null, magSlot: 0, layer: null, low: null, high: null, svg: null,
  magnet: null, wakeTimer: 0, active: Date.now(), path: null, watch: null, rehide: 0, act: null,
  auto: false, box: null, sv: [0, 0], ov: [0, 0], mv: null, winId: null, winFocused: true };

const irEase = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u));
const irDist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
// the panel without its scroll bar
const irW = () => document.documentElement.clientWidth || innerWidth;
const irH = () => document.documentElement.clientHeight || innerHeight;

// the panel's edge, inset a little, as a loop against the clock from the top right corner
function irPath() {
  const m = IR.em * 0.95;
  const w = Math.max(10, irW() - 2 * m), h = Math.max(10, irH() - 2 * m);
  return { m, w, h, P: 2 * (w + h) };
}
const irMod = (s, P) => ((s % P) + P) % P;
function irAt(s, p) {
  s = irMod(s, p.P);
  if (s < p.w) return [p.m + p.w - s, p.m];
  s -= p.w;
  if (s < p.h) return [p.m, p.m + s];
  s -= p.h;
  if (s < p.w) return [p.m + s, p.m + p.h];
  s -= p.w;
  return [p.m + p.w, p.m + p.h - s];
}
// the way along the loop at s (against the clock)
function irTan(s, p) {
  s = irMod(s, p.P);
  return s < p.w ? [-1, 0] : s < p.w + p.h ? [0, 1] : s < 2 * p.w + p.h ? [1, 0] : [0, -1];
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
// the corners passed going round the loop from s0 to s1 one way (dir 1: against the clock)
function irCorners(s0, s1, dir, p) {
  const D = irMod(dir * (s1 - s0), p.P);
  return [0, p.w, p.w + p.h, 2 * p.w + p.h]
    .map((c) => [irMod(dir * (c - s0), p.P), c])
    .filter(([d]) => d > 0.5 && d < D - 0.5)
    .sort((a, b) => a[0] - b[0])
    .map(([, c]) => irAt(c, p));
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

const irSeen = (r) => r && r.width && r.bottom > 0 && r.top < irH();
// what it stands for in the list (left empty while it is away)
function irOrig(sp) {
  if (sp.btn) return sp.btn;
  const list = $('list');
  if (sp.kind === 'tab') return list.querySelector(`.tab[data-tid="${sp.tabId}"] > img`);
  if (sp.kind === 'gname') return list.querySelector(`.gbox[data-uid="${CSS.escape(sp.uid)}"] > .ghead .name`);
  return list.querySelector(`.winbox[data-win="${sp.winId}"] > .whead .name`);
}
// the part of the list in sight: under the header, above the line at the bottom
function irView() {
  const hd = document.querySelector('header');
  const top = Math.max(0, hd ? hd.getBoundingClientRect().bottom : 0);
  const ft = $('foot').getBoundingClientRect();
  const bottom = ft.height ? Math.min(irH(), ft.top) : irH();
  return [top, Math.max(top + IR.em * 2, bottom)];
}
// a window's door: its header, near its name; with the header out of sight, the edge of the list in
// sight, above or below (never the middle, never the left); and where its things come out on the
// edge: the right edge, level with the door
function irDoor(winId) {
  const wh = $('list').querySelector(`.winbox[data-win="${winId}"] > .whead`);
  const r = wh && wh.getBoundingClientRect();
  if (!r || !r.width) return null;
  const p = IR.path, em = IR.em, [top, bottom] = irView();
  const y = Math.max(top + em * 0.7, Math.min(bottom - em * 0.7, r.top + r.height / 2));
  const ye = Math.max(p.m, Math.min(p.m + p.h, y));
  return { door: [r.left + em * 2.4, y], exit: [p.m + p.w, ye], exitS: 2 * p.w + p.h + (p.m + p.h - ye) };
}
// the way out of the list: [its place, its door, the edge] (a button up top goes straight up)
function irWay(sp) {
  const p = IR.path;
  const o = irOrig(sp);
  const r = o && o.getBoundingClientRect();
  const home = irSeen(r) ? [r.left + r.width / 2, r.top + r.height / 2] : null;
  // a button up top has a door of its own: the right end of its row, like the windows' doors
  if (sp.btn && home) {
    const y = Math.max(p.m, Math.min(p.m + p.h, home[1]));
    return { pts: [home, [p.m + p.w, y]], exitS: 2 * p.w + p.h + (p.m + p.h - y) };
  }
  const d = sp.btn ? null : irDoor(sp.winId);
  if (d) return { pts: [home || d.door, d.door, d.exit], exitS: d.exitS };
  // (its window is not in the list at all: out by the right edge)
  const at = home || [p.m + p.w, irH() / 2];
  const s = irNear(at[0], at[1], p);
  return { pts: [at, irAt(s, p)], exitS: s };
}

function irIcon(url) {
  const img = el('img');
  img.src = favicon(url).replace('size=16', 'size=32');
  img.alt = '';
  return img;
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
// a window's name, as it reads in its header (with its numbered mark)
function irWinName(w) {
  const node = el('span', 'irwin');
  const o = $('list').querySelector(`.winbox[data-win="${w.id}"] > .whead .name`);
  if (o) {
    for (const n of o.childNodes) node.append(n.cloneNode(true));
    // the numbered mark's colour lives on the window's box (--wc): it goes along with the copy
    const wc = getComputedStyle(o).getPropertyValue('--wc');
    if (wc) node.style.setProperty('--wc', wc.trim());
  } else node.textContent = windowName(w);
  return node;
}

// who runs: from the bottom window up, each window's own tabs, then each group (its name, then its
// tabs), then the window's name
function irMake() {
  const out = [];
  const add = (sp) => { if (out.length < IR_MAX) out.push(sp); };
  for (const w of [...data.windows].reverse()) {
    for (const e of w.seq) if (e.type === 'tab') add({ kind: 'tab', tabId: e.tab.id, winId: w.id, url: e.tab.url, grp: '' });
    for (const e of w.seq) {
      if (e.type !== 'group') continue;
      const g = data.items[e.uid];
      if (!g) continue;
      const color = COLORS[g.color] || COLORS.grey;
      // a group goes a touch slower than lone tabs, so they catch it up, bump into it and get past
      const pace = 0.86 + Math.random() * 0.12;
      add({ kind: 'gname', uid: e.uid, winId: w.id, title: g.title || tx('panel_no_name_paren'), color, grp: e.uid, pace });
      for (const t of g.tabs || []) add({ kind: 'tab', tabId: t.id, winId: w.id, url: t.url, color, grp: e.uid, pace });
    }
    add({ kind: 'wname', winId: w.id, win: w, grp: '' });
  }
  return out;
}

// the wand starts it whatever is going on in the list (not mid-drag, not in another view)
function irCan(manual) {
  return data && !IR.on && !document.hidden && settings.funButtons !== false && !drag && (manual || !ui.query) && !ui.audio && !ui.bookmarks && !irOtherView() &&
    data.windows.reduce((n, w) => n + w.tabCount, 0) > 1;
}

function irStart(manual) {
  if (!irCan(manual)) return;
  IR.em = parseFloat(getComputedStyle(document.body).fontSize) || 13;
  IR.path = irPath();
  // the buttons up top leave by the right end of their row, so the rightmost goes first (none passes
  // through another)
  const buttons = [...document.querySelectorAll('header .toolbar button')]
    .filter((b) => !b.hidden && b.getBoundingClientRect().width > 0 && getComputedStyle(b).visibility !== 'hidden')
    .sort((a, b) => b.getBoundingClientRect().left - a.getBoundingClientRect().left)
    .map((b) => ({ kind: 'btn', btn: b, grp: '' }));
  // three floors: strangers, then the groups' bands, then the groups crawling over them
  const layer = el('div', 'irlayer');
  layer.setAttribute('aria-hidden', 'true');
  const low = el('div', 'irfloor');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('irbands');
  const high = el('div', 'irfloor');
  layer.append(low, svg, high);
  document.body.append(layer);
  Object.assign(IR, { layer, low, high, svg });
  IR.sprites = [...irMake(), ...buttons].map((sp) => {
    let node;
    if (sp.kind === 'btn') node = irButton(sp.btn);
    else if (sp.kind === 'tab') node = irIcon(sp.url);
    else if (sp.kind === 'gname') { node = el('span', 'irgn' + (needsDarkText(sp.color) ? ' dark' : ''), sp.title); node.style.setProperty('--gc', sp.color); }
    else node = irWinName(sp.win);
    node.classList.add('irs');
    node.style.opacity = '0';
    (sp.grp ? high : low).append(node);
    return Object.assign(sp, { node, mode: 'wait', dyn: false, x: 0, y: 0, vx: 0, vy: 0, a: 0, av: 0, s: 0,
      tx: 0, ty: 0, tvx: 0, tvy: 0, fx: 0, fy: 0, k: 55, z: 0.5, vmax: 4000, link: null,
      pace: sp.pace || 1 + (Math.random() - 0.5) * 0.24,
      ph: [0, 1, 2, 3, 4].map(() => Math.random() * 6.3), fq: 0.8 + Math.random() * 0.9 });
  });
  for (let i = 0; i < IR.sprites.length - 1; i++) {
    const a = IR.sprites[i], b = IR.sprites[i + 1];
    if (a.grp && a.grp === b.grp) { a.link = b; b.lead = a; }
  }
  // names right themselves once they stop turning (to be read); icons rest at any angle; one in five
  // is springy
  for (const sp of IR.sprites) {
    sp.up = sp.kind === 'tab' ? 0 : 4;
    sp.pop = Math.random() < 0.2 ? 1.4 + Math.random() * 0.8 : 0.5 + Math.random() * 0.5;
    Object.assign(sp, { press: 0, cx: 0, cy: 0, charge: 0, fly: 0, jumpAt: 15 + Math.random() * 30 });
  }
  // they come out evenly spaced (closer, when there are more than the edge holds): each leaves its
  // place so as to reach the edge one gap after the one before
  const gap = IR.em * 0.45;
  const v0 = IR_SPEED * IR.em, vo = IR_OUT * IR.em, ve = IR_EXIT * IR.em;
  for (const sp of IR.sprites) {
    sp.w = sp.node.offsetWidth || IR.em * 1.3;
    sp.h = sp.node.offsetHeight || IR.em * 1.3;
    sp.r = sp.kind === 'tab' ? Math.max(sp.w, sp.h) / 2 : Math.min(sp.w, sp.h * 1.8) / 2;
  }
  const need = IR.sprites.reduce((n, sp) => n + 2 * sp.r + gap, 0);
  const squeeze = Math.min(1, IR.path.P / need);
  let at = 0;
  IR.sprites.forEach((sp, i) => {
    if (i) at += ((IR.sprites[i - 1].r + gap + sp.r) * squeeze) / ve;
    const way = irWay(sp);
    sp.pts = way.pts; sp.exitS = way.exitS;
    sp.dur = irLen(sp.pts) / vo;
    sp.go = at - sp.dur;
    [sp.x, sp.y] = sp.pts[0];
  });
  const first = Math.min(0, ...IR.sprites.map((sp) => sp.go));
  for (const sp of IR.sprites) sp.go += 0.15 - first;
  // a pale band of its colour under each group, from its name through its tabs
  const bands = new Map();
  for (const sp of IR.sprites) {
    if (!sp.grp) continue;
    if (!bands.has(sp.grp)) {
      const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      path.style.setProperty('--gc', sp.color);
      svg.append(path);
      bands.set(sp.grp, { path, members: [] });
    }
    bands.get(sp.grp).members.push(sp);
  }
  IR.bands = [...bands.values()];
  Object.assign(IR, { vel: ve, dir: 1, mag: null, magSlot: 0, manual: !!manual, auto: !manual, on: true, phase: 'run', acc: 0,
    box: null, sv: [0, 0], ov: [0, 0], mv: null });
  // started by themselves, the pointer is away (see irMayStart): where it comes in decides
  if (!manual) IR.px = IR.py = -1;
  IR.outLeft = IR.sprites.length;
  IR.t0 = IR.last = performance.now();
  document.body.classList.add('irun');
  irMagnet();
  callHooks('irStart');
  addEventListener('pointermove', irPointer, { passive: true });
  document.documentElement.addEventListener('pointerleave', irAway);
  addEventListener('keydown', irKey, true);
  addEventListener('pointerdown', irDown, true);
  IR.inCorr = false;
  $('list').addEventListener('click', irClick, true);
  $('list').addEventListener('contextmenu', irClick, true);
  // the list may be drawn anew while they are out: their places stay empty
  IR.watch = new MutationObserver(() => { if (!IR.rehide) IR.rehide = requestAnimationFrame(irReHide); });
  IR.watch.observe($('list'), { childList: true, subtree: true });
  // Fun mode lives in the tabs' view: the sound (♪) or bookmarks view opened meanwhile ends it at once,
  // everything back in its place
  IR.viewWatch = new MutationObserver(() => { if (irOtherView()) irQuit(); });
  IR.viewWatch.observe(document.body, { attributes: true, attributeFilter: ['class'] });
  irPaintBtn();
  IR.framed = false;
  IR.raf = requestAnimationFrame(irFrame);
  // started by themselves in a window Chrome is not drawing (out of sight, not yet "hidden"): no
  // frame comes, and they would hang half way out; then all goes back at once, nothing is spent
  if (!manual) setTimeout(() => { if (IR.on && !IR.framed && !document.hidden) irEnd(); }, 2000);
}
function irReHide() {
  IR.rehide = 0;
  for (const sp of IR.sprites) {
    if (sp.mode === 'wait' || sp.mode === 'gone') continue;
    const o = irOrig(sp);
    if (o) o.classList.add('iraway');
  }
}

// the speed round the edge: high in the panel fast one way, low fast the other, else easy (and,
// while they are still coming out, quicker, so the line comes out at once, evenly spaced)
function irWant() {
  const v0 = IR_SPEED * IR.em, vf = IR_FAST * IR.em;
  const easy = IR.dir * (IR.outLeft ? IR_EXIT * IR.em : v0);
  if (IR.phase !== 'run' || IR.py < 0) return easy;
  const q = IR.py / irH();
  if (q < 0.35) return v0 + (vf - v0) * irEase((0.35 - q) / 0.25);
  if (q > 0.65) return -(v0 + (vf - v0) * irEase((q - 0.65) / 0.25));
  return easy;
}

// where each one's spring pulls: its place on the loop (it wiggles round it, and falls back when
// it is held up), or its place round the magnet, with a wander of its own
function irAim(t) {
  const p = IR.path, em = IR.em;
  for (const sp of IR.sprites) {
    if (!sp.dyn) continue;
    // a tab of a group follows the one in front of it, close behind (a worm), wherever its head goes
    const L = irPrev(sp);
    if (L && L.dyn) {
      const dx = sp.x - L.x, dy = sp.y - L.y, d = Math.hypot(dx, dy) || 1;
      const gap = L.r + sp.r + em * 0.12;
      sp.tx = Math.max(sp.r + 1, Math.min(irW() - sp.r - 1, L.x + (dx / d) * gap));
      sp.ty = Math.max(sp.r + 1, Math.min(irH() - sp.r - 1, L.y + (dy / d) * gap));
      sp.tvx = L.vx; sp.tvy = L.vy;
      sp.fx = sp.fy = 0;
      continue;
    }
    // round the magnet: each is drawn to the magnet itself (not to a seat round it, which near a wall
    // could lie beyond the wall and press it there); the others' bodies keep it off, so they heap up
    // round the magnet, and the walls only bounce them
    if (sp.mode === 'mag' && IR.mag) {
      sp.tx = IR.mag.x + sp.ph[1] - 3.15; sp.ty = IR.mag.y + sp.ph[2] - 3.15;
      sp.tvx = sp.tvy = 0;
      const wander = em * 30;
      sp.fx = wander * Math.sin(t * 1.3 * sp.fq + sp.ph[4]);
      sp.fy = wander * Math.cos(t * 1.1 * sp.fq + sp.ph[0]);
      continue;
    }
    // another way to play has it: its forces move it (set in IR.act.step), no place to be drawn to
    if (sp.mode === 'act') { sp.tx = sp.x; sp.ty = sp.y; sp.tvx = sp.tvy = 0; sp.fx = sp.fy = 0; continue; }
    // knocked off the edge: its place becomes the nearest point of the edge, and a softer spring
    // draws it there (no flying back to where it was); back on the edge, the spring firms up again
    const held = Math.hypot(sp.tx - sp.x, sp.ty - sp.y);
    if (held > em * 1.6) { sp.s = irNear(sp.x, sp.y, p); sp.k = 14; } else if (held < em * 0.6) sp.k = 55;
    const go = Math.max(0.15, Math.min(1, 1 - (held - em * 1.5) / (em * 2)));
    // a group's head waits for its group: slow while its tabs are still coming out, and the more the
    // group is drawn out behind it, the slower it goes (so it does not drag its tabs into a tail)
    let wait = 1;
    if (sp.link) {
      let len = 0, slack = 0, out = true;
      for (let a = sp; a.link; a = a.link) {
        const o = a.link;
        if (!o.dyn) { out = false; break; }
        len += Math.hypot(o.x - a.x, o.y - a.y);
        slack += a.r + o.r + 3;
      }
      wait = out ? Math.max(0.3, Math.min(1, 2 - (slack ? len / slack : 1))) : 0.35;
    }
    const v = IR.vel * sp.pace * go * wait;
    sp.s += v * IR_DT;
    const q = irAt(sp.s, p), d = irTan(sp.s, p), a = em * 0.38;
    sp.tx = q[0] + a * (0.65 * Math.sin(t * 2.1 * sp.fq + sp.ph[0]) + 0.35 * Math.sin(t * 5.3 * sp.fq + sp.ph[1]));
    sp.ty = q[1] + a * (0.65 * Math.sin(t * 1.7 * sp.fq + sp.ph[2]) + 0.35 * Math.sin(t * 4.7 * sp.fq + sp.ph[3]));
    // a big one's place keeps it clear of the walls, so it does not scrape along them
    sp.tx = Math.max(sp.r + 1, Math.min(irW() - sp.r - 1, sp.tx));
    sp.ty = Math.max(sp.r + 1, Math.min(irH() - sp.r - 1, sp.ty));
    sp.tvx = d[0] * v; sp.tvy = d[1] * v;
    sp.fx = sp.fy = 0;
  }
}

// one joins the world: on the loop where it stands, or round the magnet if it is held
function irLive(sp, t) {
  sp.dyn = true;
  sp.px = sp.x; sp.py = sp.y; sp.pa = sp.a;
  if (IR.mag) return irToMagnet(sp);
  if (IR.act) return IR.act.join(sp);
  sp.mode = 'run';
  sp.k = 55; sp.z = 0.5; sp.vmax = 4000; sp.leapK = 0.3; sp.amax = 0;
  const d = irTan(sp.s, IR.path);
  sp.vx = d[0] * IR.vel; sp.vy = d[1] * IR.vel;
}
function irToMagnet(sp) {
  sp.mode = 'mag';
  sp.leapK = 1;
  sp.amax = IR.em * 90;
  if (!sp.lead) sp.slot = IR.magSlot++;
  sp.k = 2 + Math.random() * 10;
  sp.z = 0.3 + Math.random() * 0.2;
  sp.vmax = IR.em * (15 + Math.random() * 30);
}

function irFrame(now) {
  if (!IR.on) return;
  IR.framed = true;
  const real = Math.min(0.1, (now - IR.last) / 1000);
  IR.last = now;
  const t = (now - IR.t0) / 1000;
  IR.path = irPath();
  const W = irW(), H = irH(), em = IR.em;
  let away = 0;
  IR.outLeft = 0;
  // the ones on their way out (or home) are led along their path
  for (const sp of IR.sprites) {
    if (sp.mode === 'gone') continue;
    away++;
    if (sp.mode === 'wait') {
      IR.outLeft++;
      if (t < sp.go) continue;
      sp.mode = 'out'; sp.start = sp.go;
      sp.node.style.opacity = '';
      const o = irOrig(sp);
      if (o) o.classList.add('iraway');
    }
    if (sp.mode === 'out') {
      IR.outLeft++;
      const u = (t - sp.start) / sp.dur;
      [sp.x, sp.y] = irAlong(sp.pts, u);
      if (u >= 1) { sp.s = sp.exitS; irLive(sp, t); }
    } else if (sp.mode === 'home') {
      // a second leg (a window's name: from where it waited by its door, in)
      if (sp.leg2 && t >= sp.leg2.start) { Object.assign(sp, sp.leg2, { a0: 0 }); sp.leg2 = null; }
      const u = (t - sp.start) / sp.dur;
      [sp.x, sp.y] = irAlong(sp.pts, irEase(u));
      sp.a = sp.a0 * (1 - irEase(u));
      if (u >= 1 && !sp.leg2) {
        sp.mode = 'gone'; sp.node.style.opacity = '0';
        const o = irOrig(sp);
        if (o) o.classList.remove('iraway');
      }
    }
  }
  IR.vel += (irWant() - IR.vel) * (1 - Math.exp(-real * 3));
  if (Math.abs(IR.vel) > IR_SPEED * em * 0.5) IR.dir = Math.sign(IR.vel);
  irFeel(real, W, H);
  // the world moves on in steps of its own
  IR.acc += real;
  while (IR.acc >= IR_DT) {
    for (const sp of IR.sprites) if (sp.dyn) { sp.px = sp.x; sp.py = sp.y; sp.pa = sp.a; }
    irAim(t);
    if (IR.act) IR.act.step(t, W, H);
    irStep(IR.sprites, IR_DT, W, H, IR.mv);
    IR.acc -= IR_DT;
  }
  const k = IR.acc / IR_DT;
  // drawn between the last two steps, so it moves smoothly
  const reach = em * IR_REACH;
  for (const sp of IR.sprites) {
    if (sp.mode === 'wait' || sp.mode === 'gone') continue;
    const x = sp.dyn ? sp.px + (sp.x - sp.px) * k : sp.x;
    const y = sp.dyn ? sp.py + (sp.y - sp.py) * k : sp.y;
    const a = sp.dyn ? sp.pa + (sp.a - sp.pa) * k : sp.a;
    sp.dx = x; sp.dy = y;
    const d = Math.hypot(x - IR.px, y - IR.py);
    const s = IR.phase === 'home' || d >= reach ? 1 : 1 + 1.25 * irEase(1 - d / reach);
    sp.node.style.transform = `translate(${(x - sp.w / 2).toFixed(1)}px, ${(y - sp.h / 2).toFixed(1)}px)` +
      (Math.abs(a) > 0.01 ? ` rotate(${a.toFixed(3)}rad)` : '') + (s > 1.01 ? ` scale(${s.toFixed(3)})` : '');
    sp.node.style.zIndex = s > 1.01 ? '2' : '';
  }
  irBands();
  if (IR.act) IR.act.draw();
  if (IR.phase === 'home' && (!away || t > IR.homeBy)) { irEnd(); return; }
  IR.raf = requestAnimationFrame(irFrame);
}

// where the panel's top left corner is on the screen. The page reads the browser window's place
// (screenX / screenY) and size; the side panel sits at its right (or left) side, at its bottom. Read
// once a frame while they play: nothing is read at any other time.
function irOrigin() {
  const ow = outerWidth || 0, oh = outerHeight || 0;
  // outer sizes of the window itself (bigger than the panel): the panel's corner from them
  const x = ow > innerWidth + 40 ? screenX + (IR.side === 'left' ? 0 : ow - innerWidth) : screenX;
  const y = oh > innerHeight + 40 ? screenY + oh - innerHeight : screenY;
  return [x, y];
}
// the walls are felt. The panel resized: the right and bottom walls coming in push what they meet
// (IR.mv, for irStep). The window moving across the screen (or the panel's left edge, dragged): what
// plays lags behind it, as if it had weight, knocks into the walls and the others, and comes back
// (its speed in the panel changes by the window's change of speed; the speed is smoothed over a
// tenth of a second, as the window's place does not come every frame).
function irFeel(real, W, H) {
  const o = irOrigin(), last = IR.box;
  IR.box = { x: o[0], y: o[1], W, H };
  IR.mv = null;
  if (!last || real <= 0) return;
  const em = IR.em;
  let dx = o[0] - last.x, dy = o[1] - last.y;
  // a jump (to another screen, or the panel moved to the other side): not felt
  if (Math.abs(dx) > em * 40 || Math.abs(dy) > em * 40) { dx = dy = 0; IR.sv = [0, 0]; IR.ov = [0, 0]; }
  const q = 1 - Math.exp(-real / 0.1);
  IR.sv = [IR.sv[0] + (dx / real - IR.sv[0]) * q, IR.sv[1] + (dy / real - IR.sv[1]) * q];
  let ax = IR.sv[0] - IR.ov[0], ay = IR.sv[1] - IR.ov[1];
  IR.ov = IR.sv.slice();
  const a = Math.hypot(ax, ay), cap = em * 120;
  if (a > cap) { ax *= cap / a; ay *= cap / a; }
  if (a > 1) for (const sp of IR.sprites) if (sp.dyn) { sp.vx -= ax; sp.vy -= ay; }
  const dW = W - last.W, dH = H - last.H;
  if (dW || dH) IR.mv = { r: dW / real, b: dH / real };
}
// which side of the window the panel is on (Chrome 140 and newer tell; else the usual right)
IR.side = 'right';
try { chrome.sidePanel.getLayout().then((l) => { if (l && l.side) IR.side = l.side; }).catch(() => {}); } catch {}

// one caught (or let go) by itself, in a game (features/funActs): home round the edge the shorter
// way, through its door, quickly; or out again from its place (or from where it is, on its way home)
function irSendHome(sp) {
  const t = (performance.now() - IR.t0) / 1000, p = IR.path;
  const here = [sp.x, sp.y], way = irWay(sp);
  const s0 = irNear(here[0], here[1], p);
  const ccw = irMod(way.exitS - s0, p.P), dir = ccw <= p.P / 2 ? 1 : -1;
  sp.pts = [here, irAt(s0, p), ...irCorners(s0, way.exitS, dir, p), ...way.pts.slice().reverse()];
  Object.assign(sp, { dyn: false, away: true, mode: 'home', leg2: null, start: t, a0: Math.atan2(Math.sin(sp.a), Math.cos(sp.a)),
    dur: Math.max(0.45, Math.min(1.3, irLen(sp.pts) / (IR.em * 80))) });
}
function irSendOut(sp) {
  const t = (performance.now() - IR.t0) / 1000;
  const way = irWay(sp);
  const pts = sp.mode === 'home' ? [[sp.x, sp.y], ...way.pts.slice(1)] : way.pts;
  Object.assign(sp, { pts, exitS: way.exitS, start: t, go: t, dur: Math.max(0.3, irLen(pts) / (IR_OUT * IR.em)),
    mode: 'out', leg2: null, away: false, vx: 0, vy: 0, a: 0, av: 0 });
  [sp.x, sp.y] = pts[0];
  sp.node.style.opacity = '';
  const o = irOrig(sp);
  if (o) o.classList.add('iraway');
}

// each group's band: a smooth line through its name and its tabs, wherever they are
function irBands() {
  for (const b of IR.bands) {
    const pts = b.members.filter((sp) => !sp.away && sp.mode !== 'wait' && sp.mode !== 'gone' && sp.dx != null).map((sp) => [sp.dx, sp.dy]);
    if (!pts.length) { b.path.setAttribute('d', ''); continue; }
    const f = (q) => q[0].toFixed(1) + ' ' + q[1].toFixed(1);
    let d = 'M' + f(pts[0]);
    if (pts.length === 1) d += ' l0.1 0';
    for (let i = 1; i < pts.length - 1; i++) d += ' Q' + f(pts[i]) + ' ' + f([(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]);
    if (pts.length > 1) d += ' L' + f(pts[pts.length - 1]);
    b.path.setAttribute('d', d);
  }
}

// home: no more knocks. Every lone one (a tab, a button) runs round the edge the shorter way to its
// door, queueing there, and in to its place. A group first gathers round its head and then runs as
// one, the head's way, its tabs close behind it; it comes in through its own door. A window's name
// comes last: it waits where it is until all of its window is home. About two to three seconds.
function irWake() {
  if (!IR.on || IR.phase === 'home') return;
  IR.phase = 'home';
  if (IR.act) IR.act.end();
  IR.mag = null;
  irMagnetHome();
  if (IR.magnet) IR.magnet.classList.add('gone');
  document.body.classList.remove('irun');
  const t = (performance.now() - IR.t0) / 1000;
  const p = IR.path;
  const going = [];
  for (const sp of IR.sprites) {
    sp.away = false;
    if (sp.mode === 'wait' || sp.mode === 'gone') { sp.mode = 'gone'; sp.node.style.opacity = '0'; continue; }
    sp.here = [sp.dx != null ? sp.dx : sp.x, sp.dy != null ? sp.dy : sp.y];
    sp.way = irWay(sp);
    sp.dyn = false; sp.mode = 'home'; sp.a0 = Math.atan2(Math.sin(sp.a), Math.cos(sp.a));
    going.push(sp);
  }
  // the lone ones and the groups' heads: round the edge, the shorter way
  const heads = going.filter((sp) => !sp.lead && sp.kind !== 'wname');
  for (const sp of heads) {
    const s0 = irNear(sp.here[0], sp.here[1], p);
    const ccw = irMod(sp.way.exitS - s0, p.P);
    const dir = ccw <= p.P / 2 ? 1 : -1;
    sp.arc = Math.min(ccw, p.P - ccw);
    sp.pts = [sp.here, irAt(s0, p), ...irCorners(s0, sp.way.exitS, dir, p), ...sp.way.pts.slice().reverse()];
  }
  // a queue at each door: the nearest go in first; a group's head goes after its tabs have gathered
  heads.sort((a, b) => a.arc - b.arc).forEach((sp, i) => {
    sp.start = t + 0.15 + Math.min(0.35, i * 0.015) + (sp.link ? 0.3 : 0);
    sp.dur = 1.2;
  });
  // the buttons up top first, and quick; they come in by the right end of their row: the leftmost
  // first, so none passes through another
  going.filter((sp) => sp.btn).sort((a, b) => a.way.pts[0][0] - b.way.pts[0][0])
    .forEach((sp, i) => { sp.start = t + i * 0.04; sp.dur = 0.75; });
  // a group's tabs: first to their head, then after it along its way, one close behind the other,
  // and at the door off to each one's own place
  for (const sp of going) {
    if (!sp.lead) continue;
    let head = sp.lead, n = 1;
    while (head.lead) { head = head.lead; n++; }
    if (!head.pts) { sp.pts = [sp.here, ...sp.way.pts.slice().reverse()]; sp.start = t; sp.dur = 1.45; continue; }
    sp.pts = [sp.here, head.here, ...head.pts.slice(1, -1), sp.way.pts[0]];
    sp.start = head.start - 0.35 + 0.02 * n;
    sp.dur = head.dur + 0.35 + 0.05 * n;
  }
  // a window's name: runs at once round the edge to its door and waits there until the last of its
  // window is home, then goes in
  let end = t;
  for (const sp of going) if (sp.kind !== 'wname') end = Math.max(end, sp.start + sp.dur);
  for (const sp of going) {
    if (sp.kind !== 'wname') continue;
    let last = t;
    for (const o of going) if (o.kind !== 'wname' && o.winId === sp.winId) last = Math.max(last, o.start + o.dur);
    const s0 = irNear(sp.here[0], sp.here[1], p);
    const ccw = irMod(sp.way.exitS - s0, p.P);
    const dir = ccw <= p.P / 2 ? 1 : -1;
    const back = sp.way.pts.slice().reverse();
    sp.pts = [sp.here, irAt(s0, p), ...irCorners(s0, sp.way.exitS, dir, p), back[0]];
    sp.start = t + 0.1;
    sp.dur = 0.9;
    const go = Math.max(last + 0.05, sp.start + sp.dur);
    sp.leg2 = { pts: back, start: go, dur: 0.5 };
    end = Math.max(end, go + 0.5);
  }
  IR.homeBy = end + 0.4;
}

const irOtherView = () => document.body.classList.contains('audioview') || document.body.classList.contains('bmview');
// over at once (another view was opened): the runners fade where they are, their places come back
function irQuit() {
  if (!IR.on || IR.phase === 'quit') return;
  IR.phase = 'quit';
  if (IR.act) IR.act.end();
  IR.mag = null;
  document.body.classList.remove('irun');
  for (const b of document.querySelectorAll('.iraway')) b.classList.remove('iraway');
  if (IR.layer) IR.layer.classList.add('irquit');
  setTimeout(irEnd, 260);
}

function irEnd() {
  if (IR.viewWatch) IR.viewWatch.disconnect();
  IR.viewWatch = null;
  cancelAnimationFrame(IR.raf);
  cancelAnimationFrame(IR.rehide);
  IR.rehide = 0;
  if (IR.watch) IR.watch.disconnect();
  IR.watch = null;
  for (const b of document.querySelectorAll('.iraway')) b.classList.remove('iraway');
  if (IR.act) IR.act.end();
  IR.on = false; IR.phase = '';
  document.body.classList.remove('irun');
  if (IR.layer) IR.layer.remove();
  // nothing keeps the runners (or their layer) once they are home
  callHooks('irEnd');
  Object.assign(IR, { layer: null, low: null, high: null, svg: null, magnet: null, sprites: [], bands: [], mag: null, box: null, mv: null });
  removeEventListener('pointermove', irPointer);
  document.documentElement.removeEventListener('pointerleave', irAway);
  removeEventListener('keydown', irKey, true);
  removeEventListener('pointerdown', irDown, true);
  IR.inCorr = false;
  $('list').removeEventListener('click', irClick, true);
  $('list').removeEventListener('contextmenu', irClick, true);
  clearTimeout(IR.wakeTimer);
  IR.wakeTimer = 0;
  IR.active = Date.now();
  irPaintBtn();
}

// the pointer: they grow under it, and its height sets their speed. Run out by themselves, they go
// home as soon as it is in the panel anywhere but the corridor at the bottom (the strip with the
// magnet and the button beside it, about a tenth of the panel): while it is there you may play;
// once it is out of the corridor (anywhere in the panel), home. Where it is, is known afresh at
// every move (IR.inCorr), so playing in the corridor never turns into "started from the wand".
function irPointer(e) {
  IR.px = e.clientX; IR.py = e.clientY;
  if (!IR.auto || IR.phase !== 'run') return;
  // the magnet being dragged: letting it go decides (see irMagnet)
  if (IR.mag) return;
  IR.inCorr = e.clientY >= irCorridor();
  if (IR.inCorr) { clearTimeout(IR.wakeTimer); IR.wakeTimer = 0; return; }
  if (!IR.wakeTimer) IR.wakeTimer = setTimeout(() => { IR.wakeTimer = 0; if (!IR.inCorr && !IR.mag) irWake(); }, 120);
}
// the corridor's top: a tenth of the panel up from the bottom, or the top of the magnet if higher
function irCorridor() {
  const H = irH();
  const m = IR.magnet && !IR.mag && IR.magnet.getBoundingClientRect();
  return Math.min(H * 0.9, m && m.height ? m.top - IR.em * 0.6 : H);
}
function irAway() { IR.px = IR.py = -1; IR.inCorr = false; }
// Esc always calls them home; run out by themselves, so does any key (typing in the search, say)
function irKey(e) {
  if (e.key === 'Escape') { e.preventDefault(); irWake(); return; }
  if (IR.auto && !['Shift', 'Control', 'Alt', 'Meta', 'CapsLock', 'Fn'].includes(e.key)) irWake();
}
// run out by themselves: a press anywhere out of the corridor calls them home (the search, the
// buttons up top, the empty room); the magnet and the button of the ways to play never do
function irDown(e) {
  if (!IR.auto || IR.phase !== 'run' || IR.mag) return;
  if (e.target && e.target.closest && e.target.closest('.irmagnet, .iract')) return;
  if (e.clientY >= irCorridor()) return;
  irWake();
}
// a click in the list while they run does nothing else; it calls them home when it lands on a
// window or a group (run out by themselves: anywhere)
function irClick(e) {
  if (!IR.on) return;
  e.preventDefault();
  e.stopPropagation();
  if (IR.auto || (e.target.closest && e.target.closest('.winbox, .gbox'))) irWake();
}

// ---- the magnet: waits at the bottom; dragged, they chase it; let go, they tumble apart ----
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
    IR.magSlot = 0;
    irMagnetAt(e.clientX, e.clientY);
    for (const sp of IR.sprites) if (sp.dyn) irToMagnet(sp);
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
    const em = IR.em;
    for (const sp of IR.sprites) {
      if (sp.mode !== 'mag') continue;
      if (IR.act) IR.act.join(sp);
      else {
        sp.mode = 'run';
        sp.k = 14; sp.z = 0.5; sp.vmax = 4000; sp.leapK = 0.3; sp.amax = 0;
        sp.s = irNear(sp.x, sp.y, IR.path);
      }
      // the heap falls apart
      sp.vx += (Math.random() - 0.5) * em * 14; sp.vy += (Math.random() - 0.5) * em * 14;
      sp.av += (Math.random() - 0.5) * 4;
    }
    // run out by themselves: let go above the corridor, they go home
    if (IR.auto && IR.py >= 0) {
      IR.inCorr = IR.py >= irCorridor();
      if (!IR.inCorr) irWake();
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
irBtn.onclick = () => {
  irTried();
  if (IR.on) { if (irOtherView()) irQuit(); else irWake(); } else irStart(true);
};
$('foot').append(irBtn);
// until the wand is first tried (on a new install, or for anyone who has not yet), it shimmers gold
// once a minute, and then sits and waits again
IR.tried = true;
chrome.storage.local.get('funTried').then(({ funTried }) => {
  IR.tried = !!funTried;
  if (!IR.tried) setTimeout(irShine, 4000);
}).catch(() => {});
function irTried() {
  if (IR.tried) return;
  IR.tried = true;
  irBtn.classList.remove('shine');
  chrome.storage.local.set({ funTried: true }).catch(() => {});
}
function irShine() {
  if (IR.tried || IR.on || document.hidden || irBtn.hidden) return;
  irBtn.classList.remove('shine');
  void irBtn.offsetWidth;
  irBtn.classList.add('shine');
}
setInterval(irShine, 60000);
irBtn.addEventListener('animationend', () => irBtn.classList.remove('shine'));
function irPaintBtn() {
  irBtn.hidden = settings.funButtons === false;
  if (irBtn.hidden && IR.on && IR.phase !== 'quit') irQuit();
  irBtn.title = IR.on ? tx('idlerun_call_the_tabs_home') : tx('idlerun_try_fun_mode');
  irBtn.setAttribute('aria-label', irBtn.title);
  irBtn.setAttribute('aria-pressed', String(IR.on));
}
hook('style', irPaintBtn);

// left alone: anything done in the panel, or a tab switched to, counts as not, and so does this
// Chrome window coming to the front (a click into it from another window must not set them off).
// They start by themselves only with the pointer away from the panel, no menu or sheet open, nothing
// in the search and nothing being typed in the panel. Where the pointer is is kept as a point; only
// the pointer really leaving the panel forgets it (in a window at the back Chrome may send a "leave"
// while the pointer has not moved, so there only a leave at the very edge is believed).
for (const ev of ['pointerdown', 'keydown', 'wheel', 'pointermove']) {
  addEventListener(ev, () => { if (!IR.on) IR.active = Date.now(); }, { passive: true, capture: true });
}
for (const ev of ['pointermove', 'pointerover', 'pointerdown']) {
  addEventListener(ev, (e) => { IR.ptr = [e.clientX, e.clientY]; }, { passive: true, capture: true });
}
document.documentElement.addEventListener('pointerleave', (e) => {
  const x = e.clientX, y = e.clientY;
  if (x <= 1 || y <= 1 || x >= innerWidth - 2 || y >= innerHeight - 2) { IR.ptr = null; return; }
  // a leave from inside the panel: Chrome sends one when its window goes to the back with the pointer
  // still here, so it is believed only if this window still has the focus a moment later and the
  // pointer has not moved here since
  const was = IR.ptr;
  if (IR.winFocused) setTimeout(() => { if (IR.winFocused && IR.ptr === was) IR.ptr = null; }, 400);
});
chrome.windows.getCurrent().then((w) => { IR.winId = w.id; IR.winFocused = !!w.focused; }).catch(() => {});
chrome.windows.onFocusChanged.addListener((id) => {
  const f = id === IR.winId;
  if (f && !IR.winFocused && !IR.on) IR.active = Date.now();
  IR.winFocused = f;
});
function irMayStart() {
  if (IR.ptr || document.documentElement.matches(':hover')) return false;
  if (document.querySelector('.menu:not([hidden]), .sheet:not([hidden]), [role=listbox]:not([hidden])')) return false;
  const q = $('search');
  if (q && q.value.trim()) return false;
  const a = document.activeElement;
  if (document.hasFocus() && a && a !== document.body && a.matches('input, textarea, select, [contenteditable]')) return false;
  return true;
}
chrome.tabs.onActivated.addListener(() => { if (!IR.on) IR.active = Date.now(); });
document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    if (IR.on) { cancelAnimationFrame(IR.raf); IR.hidAt = performance.now(); }
    return;
  }
  IR.active = Date.now();
  if (IR.on) {
    // the time out of sight does not count: the ways to play go on where they were
    if (IR.hidAt) IR.t0 += performance.now() - IR.hidAt;
    IR.hidAt = 0;
    IR.last = performance.now(); IR.box = null; IR.raf = requestAnimationFrame(irFrame);
  }
});
// how long it waits, in seconds (1–600; an older choice in minutes still counts)
function irIdleSec() {
  const s = Number(settings.idleRunSec);
  if (s >= 1) return Math.min(600, s);
  return (Number(settings.idleRunMin) || 3) * 60;
}
setInterval(() => {
  if (IR.on || settings.idleRun === false || settings.funButtons === false) return;
  // out of sight (another desktop, the window covered or folded away): the time left alone does not count
  if (document.hidden) { IR.active = Date.now(); return; }
  if (Date.now() - IR.active < irIdleSec() * 1000) return;
  if (irMayStart()) irStart(false);
}, 1000);
