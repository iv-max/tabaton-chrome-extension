// Other ways to play, the physics: forces on the bodies of Tabs at play (features/idleRun/physics.js
// moves them; this only says what pushes them). No page, no drawing: numbers only, so it can be
// timed on its own. Every pass looks only at near pairs, found through a grid of cells.
//
// The medium: each act sets a temperature T (1 is room warm): the warmer, the more each one wanders
// and the more easily bonds break; and a viscosity (thicker than the usual medium), so a push dies
// away sooner. How it wanders is the act's own: a jiggle every step (Brownian motion, for the
// flocks), or a slow drift whose way turns gently (a random push that changes smoothly, over about
// tau seconds), so that in a thick medium they glide rather than twitch.
//
//   Proteins (the HP model of protein folding, Ken Dill, 1985): two tabs that meet slowly may bond
//   (a short stiff spring, drawn as a thin line), at most two bonds each, so chains grow; two ends of
//   one long chain meeting close it into a ring. Tabs of one site bond most readily, of one window
//   less, any two least. Each tab is water-shy (H) or water-loving (P), by its site: the water-shy
//   ones of a chain draw together, so a chain folds into a ball with them inside. A group is a chain
//   from the start, and curls up: its last tab is drawn round to its name and bonds there, a ring
//   (its name keeps a third bond for the world, so rings and chains join, but never into a lump).
//   Window names and buttons bond like tabs. Warm it up and the bonds break (the hotter, the sooner: as in Arrhenius' law); a
//   bond pulled too far breaks at once.
//   Sticky patches (patchy particles, as in the Kern–Frenkel model): each one (tabs, names, buttons)
//   has n patches round its rim (2, 3 or 4, evenly spaced, turning with it). Two stick only patch to patch (the Morse
//   pull, much like Lennard-Jones', times how well both patches face each other); any other side
//   pushes off; and each turns its nearest patch to a neighbour. Two patches make chains and rings,
//   three (120° apart) honeycombs, four (90°) squares. Hot, a gas; cooled, they gather; warmed, they
//   melt and fly apart.
//   Seaweed: a few stalks grow from the bottom. Each calls one free tab (or a whole group) at a time
//   to its tip; it joins there on a soft spring, and the next is called. The stalks float upright and
//   a slow current sways them; the rest drift about.
//   Flocks (Reynolds' boids, 1987): each window's tabs swim as one school: keep near the others,
//   swim the way they swim, not too close; the walls turn them; the pointer is a shark they flee.
//   Thermals: each has a warmth; the bottom warms it and the top cools it, slowly. Warmed through, it
//   rises all the way to the top; cooled through there, it sinks all the way down (it keeps its warmth
//   on the way, so none hangs about in the middle); near ones going the same way cling a little, so
//   they move in blobs (convection).

const FA_DT = 1 / 30;
const fa01 = () => (Math.random() - 0.5) * 3.46; // a random push of spread 1

// each near pair once (closer than R between centres): fn(b, o, dx, dy, d)
function faPairs(B, R, fn) {
  const grid = new Map();
  for (const b of B) {
    const key = (Math.floor(b.x / R) + 512) * 4096 + Math.floor(b.y / R) + 512;
    const cell = grid.get(key);
    if (cell) cell.push(b); else grid.set(key, [b]);
  }
  const R2 = R * R;
  const meet = (b, o) => {
    const dx = o.x - b.x, dy = o.y - b.y, d2 = dx * dx + dy * dy;
    if (d2 < R2) fn(b, o, dx, dy, Math.sqrt(d2) || 0.01);
  };
  for (const [key, cell] of grid) {
    for (let i = 0; i < cell.length; i++) for (let j = i + 1; j < cell.length; j++) meet(cell[i], cell[j]);
    for (const off of [4096 - 1, 4096, 4096 + 1, 1]) {
      const near = grid.get(key + off);
      if (near) for (const b of cell) for (const o of near) meet(b, o);
    }
  }
}

// the medium: wander by the temperature, and the viscosity (per second) over the usual, which stills
// the spin too. tau 0: a jiggle every step; tau > 0: a smooth drift, its way kept about tau seconds
function faMedium(B, T, visc, em, tau) {
  const s = Math.sqrt(Math.max(0, T));
  if (tau > 0) {
    const a = Math.exp(-FA_DT / tau), q = Math.sqrt(1 - a * a), j = em * 12 * s;
    for (const b of B) {
      b.wx = (b.wx || 0) * a + fa01() * q;
      b.wy = (b.wy || 0) * a + fa01() * q;
      b.fx += b.wx * j - b.vx * visc;
      b.fy += b.wy * j - b.vy * visc;
    }
  } else {
    const j = em * 38 * s;
    for (const b of B) {
      b.fx += fa01() * j - b.vx * visc;
      b.fy += fa01() * j - b.vy * visc;
    }
  }
  const still = Math.exp(-visc * 0.6 * FA_DT);
  for (const b of B) b.av *= still;
}

// ---- the walls give a shove: everyone off the nearest wall, inwards, with a twist ----
function faShock(B, W, H, em) {
  for (const b of B) {
    const dl = b.x, dr = W - b.x, dt = b.y, db = H - b.y, m = Math.min(dl, dr, dt, db);
    const nx = m === dl ? 1 : m === dr ? -1 : 0, ny = m === dl || m === dr ? 0 : m === dt ? 1 : -1;
    // the nearer the wall, the harder
    const v = em * (22 + 26 * Math.random()) * (1.3 - 0.6 * Math.min(1, m / (Math.min(W, H) / 2)));
    const side = (Math.random() - 0.5) * em * 22;
    b.vx += nx * v - ny * side; b.vy += ny * v + nx * side;
    b.av += (Math.random() - 0.5) * 9;
  }
}

// ---- proteins ----
// who is tied to whom: its bonds and its group's rope
const faTies = (b) => {
  const out = b.bonds ? b.bonds.slice() : [];
  if (b.lead) out.push(b.lead);
  if (b.link) out.push(b.link);
  return out;
};
// which chain each is in (cid) and how long that chain is (clen); the numbers only ever grow, so
// one from an earlier step never matches
let faCid = 0;
function faChains(B) {
  const from = faCid;
  for (const b of B) {
    if (b.cid > from) continue;
    const seen = [b];
    const id = b.cid = ++faCid;
    for (let i = 0; i < seen.length; i++) {
      for (const o of faTies(seen[i])) if (o.cid !== id) { o.cid = id; seen.push(o); }
    }
    for (const o of seen) o.clen = seen.length;
  }
}
// any one may bond while it has fewer than two ties (a tab, a window's name, a button); a group's
// name, three: one to its first tab, one to its last (the ring), one to the world
const faFree = (b) => faTies(b).length < (b.kind === 'gname' ? 3 : 2);
// a group's head and its last one, when the group has two tabs or more: they close it into a ring
const faRingEnds = (b, o) => {
  if (!b.grp || b.grp !== o.grp) return false;
  const h = b.kind === 'gname' ? b : o.kind === 'gname' ? o : null;
  if (!h) return false;
  const e = faTail(h);
  return e !== h && e !== h.link && (e === b || e === o);
};
// a group curls up into a ring: its last tab is drawn to its name (groups of two tabs or more), more
// gently the warmer it is (s: 0–1); once they touch, the pull rests (and in proteins they bond)
function faRings(B, em, s) {
  if (s <= 0) return;
  for (const b of B) {
    if (b.kind !== 'gname' || !b.link || b.lead) continue;
    const e = faTail(b);
    if (e === b || e === b.link || !e.dyn || (b.bonds && b.bonds.includes(e))) continue;
    const dx = e.x - b.x, dy = e.y - b.y, d = Math.hypot(dx, dy) || 0.01;
    const rest = b.r + e.r + em * 0.3;
    if (d <= rest) continue;
    const f = em * 12 * s * Math.min(1, (d - rest) / (em * 2));
    b.fx += (dx / d) * f; b.fy += (dy / d) * f; e.fx -= (dx / d) * f; e.fy -= (dy / d) * f;
  }
}
function faBond(b, o) {
  (b.bonds ||= []).push(o);
  (o.bonds ||= []).push(b);
}
function faUnbond(b, o) {
  if (b.bonds) b.bonds = b.bonds.filter((x) => x !== o);
  if (o.bonds) o.bonds = o.bonds.filter((x) => x !== b);
}
// how readily two bond: tabs of one site, of one window, or any two (names and buttons: as of one window)
const faLike = (b, o) => (b.host && b.host === o.host ? 1 : b.winId === o.winId || b.kind !== 'tab' || o.kind !== 'tab' ? 0.35 : 0.12);

// B: the bodies that play; all: every body moving (a bond still holds one held by the magnet)
function faProteins(B, all, T, em) {
  faChains(all);
  // bonds: a short stiff spring; pulled too far it breaks; warm, it may break by itself
  const kb = 70, cb = 12;
  const brk = 0.004 * Math.exp(3.2 * (T - 1)) * FA_DT;
  for (const b of all) {
    if (!b.bonds) continue;
    for (const o of b.bonds.slice()) {
      if (o.fi < b.fi) continue;
      const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 0.01;
      const L = b.r + o.r + em * 0.55;
      if (d > L * 2.6 || Math.random() < brk) { faUnbond(b, o); continue; }
      const nx = dx / d, ny = dy / d;
      const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
      const f = kb * (d - L) + cb * vn;
      b.fx += nx * f; b.fy += ny * f; o.fx -= nx * f; o.fy -= ny * f;
    }
  }
  // a group curls its last tab round to its name
  faRings(B, em, Math.min(1, Math.max(0, (1.6 - T) * 2)));
  // new bonds: two that meet slowly, both free; two ends of one chain close it into a ring
  const p = 3 * Math.max(0, 1.6 - T) * FA_DT;
  const eps = em * 7, R = em * 3.4;
  faPairs(B, R, (b, o, dx, dy, d) => {
    // a group's name and its last tab: they close the group's ring
    if (faRingEnds(b, o)) {
      if (p > 0 && d < b.r + o.r + em * 0.9 && !(b.bonds && b.bonds.includes(o)) && faFree(b) && faFree(o) && Math.random() < p * 3) {
        faBond(b, o); faChains(all);
      }
      return;
    }
    // the water-shy draw together: hard within a chain, a little between chains
    if (b.shy && o.shy && !(b.bonds && b.bonds.includes(o)) && b.lead !== o && b.link !== o) {
      const f = eps * (1 - d / R) * (b.cid === o.cid ? 1 : 0.3);
      b.fx += (dx / d) * f; b.fy += (dy / d) * f; o.fx -= (dx / d) * f; o.fy -= (dy / d) * f;
    }
    if (p <= 0 || d > b.r + o.r + em * 0.8 || !faFree(b) || !faFree(o)) return;
    if (Math.hypot(o.vx - b.vx, o.vy - b.vy) > em * 12) return;
    if (b.cid === o.cid && (b.clen < 6 || faTies(b).length !== 1 || faTies(o).length !== 1)) return;
    if (Math.random() < p * faLike(b, o)) { faBond(b, o); faChains(all); }
  });
}

// ---- sticky patches ----
const FA_PW = 0.6; // a patch's half width (rad): facing within this, it sticks
// the turn from b's nearest patch to the way ang (its patches at b.a + k·2π/n)
function faPatchOff(b, ang) {
  const step = (2 * Math.PI) / b.np;
  const d = ang - b.a;
  return d - step * Math.round(d / step);
}
function faPatches(B, T, em, W, H) {
  const eps = em * 9, a = 2;
  let rmax = 1;
  for (const b of B) if (b.r > rmax) rmax = b.r;
  faPairs(B, 2.6 * (2 * rmax + em * 0.15), (b, o, dx, dy, d) => {
    const s0 = b.r + o.r + em * 0.12;
    const x = Math.max(0.8, d / s0);
    if (x > 2.6) return;
    const ang = Math.atan2(dy, dx);
    const sb = b.np ? faPatchOff(b, ang) : 9, so = o.np ? faPatchOff(o, ang + Math.PI) : 9;
    const g = Math.max(0, 1 - (sb / FA_PW) ** 2) * Math.max(0, 1 - (so / FA_PW) ** 2);
    // Morse (a wide well): repels below its distance, attracts beyond it, fading out to 2.6
    const morse = 2 * a * eps * (Math.exp(-2 * a * (x - 1)) - Math.exp(-a * (x - 1))) * (x > 2.2 ? (2.6 - x) / 0.4 : 1);
    // close up, all repel; further, only patches facing each other pull; the other sides push off
    const f = x < 1 ? morse : morse * g + eps * 0.6 * (1 - g) * Math.max(0, (1.5 - x) / 0.5);
    const nx = dx / d, ny = dy / d;
    b.fx -= nx * f; b.fy -= ny * f; o.fx += nx * f; o.fy += ny * f;
    // each turns its nearest patch to the other (the nearer, the harder; quickly, no overshoot)
    const w = 0.22 * Math.min(1, (2.6 - x) / 0.8);
    if (b.np) b.av += (sb * 9 - b.av) * w;
    if (o.np) o.av += (so * 9 - o.av) * w;
  });
  // a group curls up into a ring (not while it is hot)
  faRings(B, em, Math.min(1, Math.max(0, 1.4 - T / 1.5)));
  // a faint pull to the middle, only so the bits do not sit apart in the corners
  const cx = W / 2, cy = H / 2, kc = 0.02 + 0.1 * (1 - Math.min(1, T / 2.5));
  for (const b of B) { b.fx += (cx - b.x) * kc; b.fy += (cy - b.y) * kc; }
}

// ---- seaweed ----
// stalks: [{ x, y (its root, on the bottom wall), segs: [[from, to], …], tip, call, full }]: from is the
// root (a fixed point) or the body before; to the body hung on it (a group's name, its tabs trailing
// behind it: the group joins whole, and its last tab is the new tip). call: the one free body the
// stalk is drawing to its tip (one at a time); touching the tip, it joins.
const faRoot = (x, y) => ({ x, y, r: 0, vx: 0, vy: 0, fixed: true });
// a group's last tab (or the body itself)
const faTail = (b) => { let e = b; while (e.link && e.link.dyn) e = e.link; return e; };
function faWeed(stalks, t, em, H) {
  const k = 45, c = 8;
  for (const st of stalks) {
    st.segs.forEach(([a, b], i) => {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 0.01;
      const L = a.r + b.r + em * 0.35, nx = dx / d, ny = dy / d;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      const f = k * (d - L) + c * vn;
      b.fx -= nx * f; b.fy -= ny * f;
      if (!a.fixed) { a.fx += nx * f; a.fy += ny * f; }
      // it floats, and a slow current sways it: a wave going up the stalk, stronger higher up
      for (let e = b; e; e = e.link && e.link.dyn ? e.link : null) {
        e.fy -= em * 7;
        e.fx += em * (3 + Math.min(4, i * 0.6)) * Math.sin(t * 0.7 + st.ph - e.y / (em * 9));
      }
    });
    if (st.tip && st.tip.y < H * 0.2) st.full = true;
    // the one it calls: drawn to its tip; on touching, it joins
    const o = st.call;
    if (!o) continue;
    const tip = st.tip || st.root;
    const dx = tip.x - o.x, dy = tip.y - o.y, d = Math.hypot(dx, dy) || 0.01;
    if (d < tip.r + o.r + em * 0.6) {
      st.segs.push([tip, o]);
      for (let e = o; e; e = e.link) e.weed = st;
      o.called = null; st.call = null;
      st.tip = faTail(o);
      continue;
    }
    const f = em * 30 * Math.min(1, d / (em * 4));
    o.fx += (dx / d) * f - o.vx * 2; o.fy += (dy / d) * f - o.vy * 2;
  }
}

// ---- thermals ----
// heat 0–1. The bottom eighth warms, the top eighth cools, slowly, each at a pace of its own (lk).
// One on its way up (lv 1) goes on up until it is cooled through at the top (heat under 0.08), then
// sinks (lv -1) until it is warmed through at the bottom (over 0.92): so each goes all the way, top to
// bottom and back, and none hangs about in the middle. Held short of its end by a crowd, it warms or
// cools there too, slowly. The lift eases in (about a second) when it turns. Near ones going the
// same way cling a little: they move in blobs.
function faThermals(B, em, H) {
  const zone = H * 0.12, rate = 0.3 * FA_DT;
  for (const b of B) {
    if (b.heat == null) b.heat = b.y > H / 2 ? 0.9 : 0.1;
    if (b.lk == null) b.lk = 0.6 + Math.random() * 0.8;
    if (b.lv == null) b.lv = b.heat > 0.5 ? 1 : -1;
    const slow = Math.abs(b.vy) < em * 0.6;
    if (b.y > H - zone) b.heat = Math.min(1, b.heat + rate * b.lk);
    else if (b.y < zone) b.heat = Math.max(0, b.heat - rate * b.lk);
    else if (slow && b.lv < 0 && b.y > H * 0.66) b.heat = Math.min(1, b.heat + rate * b.lk * 0.35);
    else if (slow && b.lv > 0 && b.y < H * 0.34) b.heat = Math.max(0, b.heat - rate * b.lk * 0.35);
    if (b.lv < 0 && b.heat > 0.92) b.lv = 1;
    else if (b.lv > 0 && b.heat < 0.08) b.lv = -1;
    b.lf = (b.lf || 0) + (b.lv - (b.lf || 0)) * 0.04;
  }
  const R = em * 2.6;
  faPairs(B, R, (b, o, dx, dy, d) => {
    if (b.lv !== o.lv) return;
    const rest = b.r + o.r + em * 0.15;
    if (d <= rest) return;
    const f = em * 2.5 * Math.min(1, (R - d) / (R - rest));
    b.fx += (dx / d) * f; b.fy += (dy / d) * f; o.fx -= (dx / d) * f; o.fy -= (dy / d) * f;
  });
  for (const b of B) b.fy -= em * 14 * (0.7 + 0.3 * b.lk) * b.lf;
}

// ---- flocks ----
// key: which school (a window, or the buttons up top); ptr: the shark, or null
function faFlocks(B, em, W, H, ptr) {
  const R = em * 6, sep = em * 0.8;
  for (const b of B) { b.n = 0; b.mx = 0; b.my = 0; b.mvx = 0; b.mvy = 0; }
  faPairs(B, R, (b, o, dx, dy, d) => {
    // not too close, whoever it is (another school: keep further off)
    const keep = b.r + o.r + (b.school === o.school ? sep : sep * 3);
    if (d < keep) {
      const f = em * 34 * (1 - d / keep);
      b.fx -= (dx / d) * f; b.fy -= (dy / d) * f; o.fx += (dx / d) * f; o.fy += (dy / d) * f;
    }
    if (b.school !== o.school) return;
    b.n++; b.mx += o.x; b.my += o.y; b.mvx += o.vx; b.mvy += o.vy;
    o.n++; o.mx += b.x; o.my += b.y; o.mvx += b.vx; o.mvy += b.vy;
  });
  const edge = em * 3;
  for (const b of B) {
    // a group's tab trails the one in front (a fish's tail): only the shark and the walls move it
    const L = irPrev(b), tail = L && L.dyn;
    if (b.n && !tail) {
      // towards the others, and the way they swim
      b.fx += (b.mx / b.n - b.x) * 1.1 + (b.mvx / b.n - b.vx) * 1.4;
      b.fy += (b.my / b.n - b.y) * 1.1 + (b.mvy / b.n - b.vy) * 1.4;
    }
    // each keeps to a speed of its own
    if (!tail) {
      const v = Math.hypot(b.vx, b.vy) || 0.01, want = em * b.cruise;
      b.fx += (b.vx / v) * (want - v) * 1.6; b.fy += (b.vy / v) * (want - v) * 1.6;
    }
    // the walls turn them
    if (b.x < edge) b.fx += em * 28 * (1 - b.x / edge);
    if (b.x > W - edge) b.fx -= em * 28 * (1 - (W - b.x) / edge);
    if (b.y < edge) b.fy += em * 28 * (1 - b.y / edge);
    if (b.y > H - edge) b.fy -= em * 28 * (1 - (H - b.y) / edge);
    // the shark
    if (ptr) {
      const dx = b.x - ptr[0], dy = b.y - ptr[1], d = Math.hypot(dx, dy) || 1, far = em * 8;
      if (d < far) { const f = em * 70 * (1 - d / far); b.fx += (dx / d) * f; b.fy += (dy / d) * f; }
    }
  }
}
