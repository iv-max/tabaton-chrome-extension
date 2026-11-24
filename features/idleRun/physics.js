// Tabs at play, the physics: round bodies in a box, each pulled on a spring of its own towards a
// point that moves (its place on the loop round the edge, or round the magnet), pushing one another
// apart, bouncing off the four walls alike, and set spinning by the rub of a knock; the medium is
// a little thicker than air, so moving and spinning both die away (a name, once it has nearly stopped
// turning, slowly rights itself; an icon stays as it came to rest). A group's members are tied one to
// the next on a slack rope, so a group keeps together; where a group meets a stranger (a tab of no
// group) the push is soft, so the group crawls over it like a pebble; two groups push in full. A
// group's rope also has a top length (ropeMax times its slack length), so a knock can never draw a
// group out into a long tail. Some are springier than others (pop): pressed in a crowd or against a
// wall they gather a charge and then leap off, the way they are pushed, knocking the others aside as
// they go: for a moment their spring lets go of them and the medium slows them down, then the spring
// takes hold again bit by bit, so they glide back instead of stopping dead and turning round. How
// strong a leap is and how much charge it needs is set per body (leapK: full round the magnet, much
// less on the run round the edge). Knocks are found through a grid of cells, each
// body checked only against those in its own and the next cells. No page, no drawing: numbers only
// (so it can be timed on its own).
//
// A body: x, y, vx, vy (px, px/s); a, av (turn, rad and rad/s); r (px); dyn (moved by the physics);
// tx, ty, tvx, tvy (where its spring pulls and how fast that point moves); k (spring, 1/s²);
// amax (the most its spring may pull, px/s², or none);
// z (how quickly the spring settles, 0–1); fx, fy (any other push, px/s²); grp (its group, or '');
// link (the next member of its group, or null); vmax (its top speed, px/s); up (how it rights itself,
// 0 for none); pop (springiness, about 0.5–2.2); press, cx, cy, charge, jumpAt, fly (the leap: how
// hard it is pressed and which way, what it has gathered, when it goes, how long it is flying).

const IRP = {
  drag: 0.55,      // the medium: moving dies away (per second)
  spinDrag: 1.1,   // the medium: spinning dies away (per second)
  bounce: 0.45,    // knocks between bodies keep this much of their speed (times the springier one's pop)
  kick: 40,        // a springy one squeezed in a crowd shoots off (per px pressed in, per unit of pop over 1)
  wall: 0.5,       // and off the walls
  rub: 0.45,       // the share of a sliding knock that turns into spin
  wallRub: 0.6,
  wallGrip: 0.3,   // touching a wall, how far its spin is drawn into a roll each step
  rope: 18,        // a group's rope pulls this hard once slack is taken up
  ropeMax: 2.2,    // and never stretches past this many times its slack length
  leap: 40,        // a leap's speed: this many radii a second, times its pop (and its leapK)
  flyDrag: 2.2,    // the medium holds a leaping one back harder (per second)
  relax: 1.0,      // seconds for the spring to take hold again after a leap (smoothly)
  soft: 0.3,       // a group and a stranger push each other only this hard
  spinMax: 14,     // rad/s
};

// mv: how fast the right and bottom walls move this moment (px/s; the panel or the window resized),
// or none: a wall coming in pushes what it meets along with it
function irStep(B, dt, W, H, mv) {
  // springs and other pushes
  for (const b of B) {
    if (!b.dyn) continue;
    // leaping: its spring lets go of it; landed, the spring takes hold again bit by bit
    if (b.fly > 0) { b.fly -= dt; if (b.fly <= 0) b.relax = IRP.relax; continue; }
    let hold = 1;
    if (b.relax > 0) { b.relax -= dt; const u = 1 - Math.max(0, b.relax) / IRP.relax; hold = u * u * (3 - 2 * u); }
    const c = 2 * Math.sqrt(b.k) * b.z * hold;
    let ax = (b.tx - b.x) * b.k * hold - (b.vx - b.tvx) * c + b.fx;
    let ay = (b.ty - b.y) * b.k * hold - (b.vy - b.tvy) * c + b.fy;
    // a top pull (amax, px/s²): it speeds up towards its place as gently as it slowed down leaving
    if (b.amax) { const a = Math.hypot(ax, ay); if (a > b.amax) { ax *= b.amax / a; ay *= b.amax / a; } }
    b.vx += ax * dt;
    b.vy += ay * dt;
    // a name rights itself, the short way round, once it has nearly stopped turning
    if (b.up && Math.abs(b.av) < 1.2) b.av -= Math.atan2(Math.sin(b.a), Math.cos(b.a)) * b.up * dt;
  }
  // a group's slack rope, one member to the next
  for (const b of B) {
    const o = irNext(b);
    if (!o || !b.dyn || !o.dyn) continue;
    const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 1;
    const slack = b.r + o.r + 3;
    if (d <= slack) continue;
    const f = ((d - slack) * IRP.rope * dt) / d;
    b.vx += dx * f; b.vy += dy * f; o.vx -= dx * f; o.vy -= dy * f;
  }
  // move, in the medium
  const lin = Math.exp(-IRP.drag * dt), ang = Math.exp(-IRP.spinDrag * dt);
  const flyLin = Math.exp(-IRP.flyDrag * dt);
  for (const b of B) {
    if (!b.dyn) continue;
    b.vx *= lin; b.vy *= lin;
    if (b.fly > 0) { b.vx *= flyLin; b.vy *= flyLin; }
    const v = Math.hypot(b.vx, b.vy), vmax = b.fly > 0 ? Math.max(b.vmax, 3000) : b.vmax;
    if (v > vmax) { b.vx *= vmax / v; b.vy *= vmax / v; }
    b.av = Math.max(-IRP.spinMax, Math.min(IRP.spinMax, b.av * ang));
    b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.av * dt;
  }
  irKnocks(B);
  irRopes(B);
  irWalls(B, W, H, mv);
  irLeaps(B);
}

// the one in front of a group's member and the one behind it, passing over one that is away (caught
// in a game and gone home: the group closes up over its gap, as if it were still there)
function irPrev(b) { let o = b.lead; while (o && o.away) o = o.lead; return o; }
function irNext(b) { let o = b.link; while (o && o.away) o = o.link; return o; }

// a group's rope at its full length: the two ends are drawn together, and stop drawing apart
function irRopes(B) {
  for (let pass = 0; pass < 2; pass++) {
    for (const b of B) {
      const o = irNext(b);
      if (!o || !b.dyn || !o.dyn) continue;
      const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 1;
      const max = (b.r + o.r + 3) * IRP.ropeMax;
      if (d <= max) continue;
      const nx = dx / d, ny = dy / d, c = (d - max) / 2;
      b.x += nx * c; b.y += ny * c; o.x -= nx * c; o.y -= ny * c;
      const vn = (o.vx - b.vx) * nx + (o.vy - b.vy) * ny;
      if (vn > 0) { const h = vn / 2; b.vx += nx * h; b.vy += ny * h; o.vx -= nx * h; o.vy -= ny * h; }
    }
  }
}

// a springy one gathers a charge while it is pressed (it fades when it is not); once full it leaps
// off the way it is pushed, with a twist, and the next charge it needs is a new one
function irLeaps(B) {
  for (const b of B) {
    if (!b.dyn) continue;
    if ((b.pop || 1) > 1 && !(b.fly > 0)) {
      const lk = b.leapK == null ? 1 : b.leapK;
      b.charge = (b.charge || 0) * 0.92 + (b.press || 0);
      if (lk > 0 && b.charge > (b.jumpAt || 30) / lk) {
        const dx = (b.cx || 0) + (Math.random() - 0.5) * b.r, dy = (b.cy || 0) + (Math.random() - 0.5) * b.r;
        const d = Math.hypot(dx, dy) || 1, v = b.r * IRP.leap * b.pop * lk;
        b.vx = (dx / d) * v; b.vy = (dy / d) * v;
        b.av += (Math.random() - 0.5) * 12 * lk;
        b.fly = 0.35 + Math.random() * 0.3;
        b.charge = 0;
        b.jumpAt = 15 + Math.random() * 30;
      }
    }
    b.press = 0; b.cx = 0; b.cy = 0;
  }
}

// knocks: each body against those in its own cell and the cells next to it
function irKnocks(B) {
  let cs = 8;
  for (const b of B) if (b.dyn && b.r * 2 > cs) cs = b.r * 2;
  const grid = new Map();
  for (const b of B) {
    if (!b.dyn) continue;
    const key = (Math.floor(b.x / cs) + 512) * 4096 + Math.floor(b.y / cs) + 512;
    const cell = grid.get(key);
    if (cell) cell.push(b); else grid.set(key, [b]);
  }
  for (const [key, cell] of grid) {
    for (let i = 0; i < cell.length; i++) for (let j = i + 1; j < cell.length; j++) irKnock(cell[i], cell[j]);
    // the next cells on one side only, so no pair is met twice
    for (const off of [4096 - 1, 4096, 4096 + 1, 1]) {
      const near = grid.get(key + off);
      if (!near) continue;
      for (const b of cell) for (const o of near) irKnock(b, o);
    }
  }
}

function irKnock(b, o) {
  const dx = o.x - b.x, dy = o.y - b.y, rs = b.r + o.r, d2 = dx * dx + dy * dy;
  if (d2 >= rs * rs) return;
  const d = Math.sqrt(d2) || 0.01, nx = d2 ? dx / d : 1, ny = d2 ? dy / d : 0;
  // a group and a stranger push softly (the group crawls over it); anything else, in full
  const soft = b.grp === o.grp || (b.grp && o.grp) ? 1 : IRP.soft;
  const pen = rs - d;
  // how hard each is pressed, and which way (for a springy one's leap)
  b.press = (b.press || 0) + pen; o.press = (o.press || 0) + pen;
  b.cx = (b.cx || 0) - nx * pen; b.cy = (b.cy || 0) - ny * pen;
  o.cx = (o.cx || 0) + nx * pen; o.cy = (o.cy || 0) + ny * pen;
  const push = pen * 0.5 * soft;
  b.x -= nx * push; b.y -= ny * push; o.x += nx * push; o.y += ny * push;
  // a springy one pressed in a crowd shoots off
  const pop = Math.max(b.pop || 1, o.pop || 1);
  if (pop > 1) {
    const kick = pen * IRP.kick * (pop - 1) * soft;
    b.vx -= nx * kick; b.vy -= ny * kick; o.vx += nx * kick; o.vy += ny * kick;
  }
  const rvx = o.vx - b.vx, rvy = o.vy - b.vy, vn = rvx * nx + rvy * ny;
  if (vn >= 0) return;
  const j = (-(1 + Math.min(0.9, IRP.bounce * pop)) * vn * 0.5) * soft;
  b.vx -= j * nx; b.vy -= j * ny; o.vx += j * nx; o.vy += j * ny;
  // the sliding part of the knock sets both turning the same way, as two wheels rubbing (only a
  // real knock, in proportion to how hard it was: brushing past in the line does little)
  const vt = -rvx * ny + rvy * nx;
  const spin = vt * IRP.rub * soft * Math.min(1, Math.max(0, (-vn - 15) / 200));
  b.av += spin / b.r; o.av += spin / o.r;
}

// the four walls alike: a bounce, and the rub along the wall. A knock turns into spin in proportion
// to how hard it was (even a light one, on a turn, gives a little); and while one touches a wall it
// grips it: part of its sliding along the wall turns into rolling, as a wheel's, and the sliding
// slows a little (no more than that: it does not stick there). Off the wall, the medium stills it.
function irWalls(B, W, H, mv) {
  const k = IRP.wallRub;
  // a wall coming in (narrower or lower): what it meets goes along at its speed, and a little more
  const pr = mv && mv.r < 0 ? -mv.r * 1.15 : 0, pb = mv && mv.b < 0 ? -mv.b * 1.15 : 0;
  const hit = (vn, r) => Math.min(1, Math.max(0, (vn - 6) / 180)) * k / r;
  // how far into a roll it is drawn each step it touches, and how much of its sliding it keeps
  const grip = IRP.wallGrip, keep = 1 - IRP.wallGrip * 0.12;
  const roll = (b, w) => { b.av += (w - b.av) * grip; };
  for (const b of B) {
    if (!b.dyn) continue;
    // pressed against a wall counts for a leap too: it pushes back off the wall
    const left = b.r - b.x, right = b.x - (W - b.r), top = b.r - b.y, bottom = b.y - (H - b.r);
    if (left > 0) { b.press = (b.press || 0) + left; b.cx = (b.cx || 0) + left; }
    if (right > 0) { b.press = (b.press || 0) + right; b.cx = (b.cx || 0) - right; }
    if (top > 0) { b.press = (b.press || 0) + top; b.cy = (b.cy || 0) + top; }
    if (bottom > 0) { b.press = (b.press || 0) + bottom; b.cy = (b.cy || 0) - bottom; }
    if (b.x < b.r) { b.x = b.r; if (b.vx < 0) { b.av += b.vy * hit(-b.vx, b.r); b.vx = -b.vx * IRP.wall; b.vy *= 0.85; } }
    if (b.x > W - b.r) { b.x = W - b.r; if (b.vx > 0) { b.av -= b.vy * hit(b.vx, b.r); b.vx = -b.vx * IRP.wall; b.vy *= 0.85; } if (pr && b.vx > -pr) b.vx = -pr; }
    if (b.y < b.r) { b.y = b.r; if (b.vy < 0) { b.av -= b.vx * hit(-b.vy, b.r); b.vy = -b.vy * IRP.wall; b.vx *= 0.85; } }
    if (b.y > H - b.r) { b.y = H - b.r; if (b.vy > 0) { b.av += b.vx * hit(b.vy, b.r); b.vy = -b.vy * IRP.wall; b.vx *= 0.85; } if (pb && b.vy > -pb) b.vy = -pb; }
    // touching (within half a pixel): it grips and rolls along
    const touch = 0.5;
    if (b.x <= b.r + touch) { roll(b, b.vy / b.r); b.vy *= keep; }
    else if (b.x >= W - b.r - touch) { roll(b, -b.vy / b.r); b.vy *= keep; }
    if (b.y <= b.r + touch) { roll(b, -b.vx / b.r); b.vx *= keep; }
    else if (b.y >= H - b.r - touch) { roll(b, b.vx / b.r); b.vx *= keep; }
  }
}
