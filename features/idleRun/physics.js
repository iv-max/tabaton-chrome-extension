// Tabs at play, the physics: round bodies in a box, each pulled on a spring of its own towards a
// point that moves (its place on the loop round the edge, or round the magnet), pushing one another
// apart, bouncing off the four walls alike, and set spinning by the rub of a knock; the medium is
// a little thicker than air, so moving and spinning both die away. A group's members are tied one to
// the next on a slack rope, so a group keeps together; where a group meets a stranger the push is
// soft, so the group crawls over it like a pebble. Knocks are found through a grid of cells, each
// body checked only against those in its own and the next cells. No page, no drawing: numbers only
// (so it can be timed on its own).
//
// A body: x, y, vx, vy (px, px/s); a, av (turn, rad and rad/s); r (px); dyn (moved by the physics);
// tx, ty, tvx, tvy (where its spring pulls and how fast that point moves); k (spring, 1/s²);
// z (how quickly the spring settles, 0–1); fx, fy (any other push, px/s²); grp (its group, or '');
// link (the next member of its group, or null); vmax (its top speed, px/s).

const IRP = {
  drag: 0.55,      // the medium: moving dies away (per second)
  spinDrag: 1.6,   // the medium: spinning dies away (per second)
  upright: 6,      // a slow pull back upright (per second²)
  bounce: 0.45,    // knocks between bodies keep this much of their speed
  wall: 0.5,       // and off the walls
  rub: 0.12,       // the share of a sliding knock that turns into spin
  wallRub: 0.3,
  rope: 18,        // a group's rope pulls this hard once slack is taken up
  soft: 0.3,       // a group and a stranger push each other only this hard
  spinMax: 8,      // rad/s
};

function irStep(B, dt, W, H) {
  // springs and other pushes
  for (const b of B) {
    if (!b.dyn) continue;
    const c = 2 * Math.sqrt(b.k) * b.z;
    b.vx += ((b.tx - b.x) * b.k - (b.vx - b.tvx) * c + b.fx) * dt;
    b.vy += ((b.ty - b.y) * b.k - (b.vy - b.tvy) * c + b.fy) * dt;
    b.av -= b.a * IRP.upright * dt;
  }
  // a group's slack rope, one member to the next
  for (const b of B) {
    const o = b.link;
    if (!o || !b.dyn || !o.dyn) continue;
    const dx = o.x - b.x, dy = o.y - b.y, d = Math.hypot(dx, dy) || 1;
    const slack = b.r + o.r + 3;
    if (d <= slack) continue;
    const f = ((d - slack) * IRP.rope * dt) / d;
    b.vx += dx * f; b.vy += dy * f; o.vx -= dx * f; o.vy -= dy * f;
  }
  // move, in the medium
  const lin = Math.exp(-IRP.drag * dt), ang = Math.exp(-IRP.spinDrag * dt);
  for (const b of B) {
    if (!b.dyn) continue;
    b.vx *= lin; b.vy *= lin;
    const v = Math.hypot(b.vx, b.vy);
    if (v > b.vmax) { b.vx *= b.vmax / v; b.vy *= b.vmax / v; }
    b.av = Math.max(-IRP.spinMax, Math.min(IRP.spinMax, b.av * ang));
    b.x += b.vx * dt; b.y += b.vy * dt; b.a += b.av * dt;
  }
  irKnocks(B);
  irWalls(B, W, H);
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
  const soft = b.grp === o.grp ? 1 : IRP.soft;
  const push = (rs - d) * 0.5 * soft;
  b.x -= nx * push; b.y -= ny * push; o.x += nx * push; o.y += ny * push;
  const rvx = o.vx - b.vx, rvy = o.vy - b.vy, vn = rvx * nx + rvy * ny;
  if (vn >= 0) return;
  const j = (-(1 + IRP.bounce) * vn * 0.5) * soft;
  b.vx -= j * nx; b.vy -= j * ny; o.vx += j * nx; o.vy += j * ny;
  // the sliding part of the knock sets both turning the same way, as two wheels rubbing (only a
  // real knock, in proportion to how hard it was: brushing past in the line does little)
  const vt = -rvx * ny + rvy * nx;
  const spin = vt * IRP.rub * soft * Math.min(1, Math.max(0, (-vn - 15) / 200));
  b.av += spin / b.r; o.av += spin / o.r;
}

// the four walls alike: a bounce, the rub along the wall turning into a roll
// (only a real knock turns into spin, in proportion to how hard it was: sliding along a wall
// does not keep it rolling for ever)
function irWalls(B, W, H) {
  const k = IRP.wallRub;
  const hit = (vn, r) => Math.min(1, Math.max(0, (vn - 25) / 250)) * k / r;
  for (const b of B) {
    if (!b.dyn) continue;
    if (b.x < b.r) { b.x = b.r; if (b.vx < 0) { b.av += b.vy * hit(-b.vx, b.r); b.vx = -b.vx * IRP.wall; b.vy *= 0.85; } }
    if (b.x > W - b.r) { b.x = W - b.r; if (b.vx > 0) { b.av -= b.vy * hit(b.vx, b.r); b.vx = -b.vx * IRP.wall; b.vy *= 0.85; } }
    if (b.y < b.r) { b.y = b.r; if (b.vy < 0) { b.av -= b.vx * hit(-b.vy, b.r); b.vy = -b.vy * IRP.wall; b.vx *= 0.85; } }
    if (b.y > H - b.r) { b.y = H - b.r; if (b.vy > 0) { b.av += b.vx * hit(b.vy, b.r); b.vy = -b.vy * IRP.wall; b.vx *= 0.85; } }
  }
}
