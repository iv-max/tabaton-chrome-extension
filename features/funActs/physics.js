// Other ways to play, the physics: forces on the bodies of Tabs at play (features/idleRun/physics.js
// moves them; this only says what pushes them). No page, no drawing: numbers only, so it can be
// timed on its own. Every pass looks only at near pairs, found through a grid of cells.
//
// The medium: each act sets a temperature T (1 is room warm): the warmer, the more each one jiggles
// (Brownian motion: a small random push each step) and the more easily bonds break; and a viscosity
// (thicker than the usual medium), so a push dies away sooner.
//
//   Proteins (the HP model of protein folding, Ken Dill, 1985): two tabs that meet slowly may bond
//   (a short stiff spring, drawn as a thin line), at most two bonds each, so chains grow; two ends of
//   one long chain meeting close it into a ring. Tabs of one site bond most readily, of one window
//   less, any two least. Each tab is water-shy (H) or water-loving (P), by its site: the water-shy
//   ones of a chain draw together, so a chain folds into a ball with them inside. A group is a chain
//   from the start. Warm it up and the bonds break (the hotter, the sooner: as in Arrhenius' law); a
//   bond pulled too far breaks at once.
//   Crystal: each pair attracts at a little distance and repels close up (the Morse potential, much
//   like Lennard-Jones'): hot, a gas; cooled, they settle into a hexagonal lattice; warmed, it melts.
//   Coral (diffusion-limited aggregation, Witten and Sander, 1981): a seed in the middle; the others
//   wander at random (drifting a little towards it) and stick where they first touch the coral, so it
//   grows in branches.
//   Flocks (Reynolds' boids, 1987): each window's tabs swim as one school: keep near the others,
//   swim the way they swim, not too close; the walls turn them; the pointer is a shark they flee.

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

// the medium: jiggle by the temperature, and the viscosity (per second) over the usual
function faMedium(B, T, visc, em) {
  const j = em * 38 * Math.sqrt(Math.max(0, T));
  for (const b of B) {
    b.fx += fa01() * j - b.vx * visc;
    b.fy += fa01() * j - b.vy * visc;
  }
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
// a tab may bond while it has fewer than two ties
const faFree = (b) => b.kind === 'tab' && faTies(b).length < 2;
function faBond(b, o) {
  (b.bonds ||= []).push(o);
  (o.bonds ||= []).push(b);
}
function faUnbond(b, o) {
  if (b.bonds) b.bonds = b.bonds.filter((x) => x !== o);
  if (o.bonds) o.bonds = o.bonds.filter((x) => x !== b);
}
// how readily two tabs bond: of one site, of one window, or any two
const faLike = (b, o) => (b.host && b.host === o.host ? 1 : b.winId === o.winId ? 0.35 : 0.12);

// B: the bodies that play; all: every body moving (a bond still holds one held by the magnet)
function faProteins(B, all, T, em) {
  faChains(all);
  // bonds: a short stiff spring; pulled too far it breaks; warm, it may break by itself
  const kb = 90, cb = 7;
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
  // new bonds: two that meet slowly, both free; two ends of one chain close it into a ring
  const p = 3 * Math.max(0, 1.6 - T) * FA_DT;
  const eps = em * 9, R = em * 3.4;
  faPairs(B, R, (b, o, dx, dy, d) => {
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

// ---- crystal ----
function faCrystal(B, T, em, W, H) {
  const eps = em * 6, a = 4;
  // no pair further apart than twice its resting distance feels anything: the cells no bigger
  let rmax = 1;
  for (const b of B) if (b.r > rmax) rmax = b.r;
  faPairs(B, 2 * (2 * rmax + em * 0.15), (b, o, dx, dy, d) => {
    const s0 = b.r + o.r + em * 0.15;
    const x = Math.max(0.8, d / s0);
    if (x > 2) return;
    // Morse: repels below its distance, attracts beyond it, fading out
    const f = 2 * a * eps * (Math.exp(-2 * a * (x - 1)) - Math.exp(-a * (x - 1))) * (x > 1.7 ? (2 - x) / 0.3 : 1);
    const nx = dx / d, ny = dy / d;
    b.fx -= nx * f; b.fy -= ny * f; o.fx += nx * f; o.fy += ny * f;
  });
  // a pull to the middle, so the bits find one another and grow into one crystal: light while it
  // is hot (a gas all over), firmer as it cools
  const cx = W / 2, cy = H / 2, kc = 0.15 + 0.6 * (1 - Math.min(1, T / 2.5));
  for (const b of B) { b.fx += (cx - b.x) * kc; b.fy += (cy - b.y) * kc; }
}

// ---- coral ----
// seed: [x, y] in the middle; free: those wandering; stuck: the coral so far (they keep still: dyn
// false). A free one touching the coral (or the seed) sticks to it
function faCoral(free, stuck, seed, em) {
  const drift = em * 4;
  for (const b of free) {
    const dx = seed[0] - b.x, dy = seed[1] - b.y, d = Math.hypot(dx, dy) || 1;
    b.fx += (dx / d) * drift; b.fy += (dy / d) * drift;
    if (d < b.r + em * 0.4) faStick(b, null);
  }
  faPairs(free.concat(stuck), em * 3, (b, o, dx, dy, d) => {
    if (!!b.stuck === !!o.stuck || d > b.r + o.r + 1.5) return;
    const free = b.stuck ? o : b;
    if (Math.random() < 0.9) faStick(free, b.stuck ? b : o);
  });
}
function faStick(b, to) {
  b.stuck = true;
  b.on = to;
  b.dyn = false;
  b.vx = b.vy = 0; b.av = 0;
  b.px = b.x; b.py = b.y; b.pa = b.a;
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
    const tail = b.lead && b.lead.dyn;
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
