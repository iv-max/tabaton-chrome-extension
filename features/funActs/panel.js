// Other ways to play, in Fun mode (Tabs at play, features/idleRun). A round button beside the magnet
// shows which one is on, by number (for now, while they are tried out), and steps to the next:
//   1 running round the edge (as ever);
//   2 proteins: chains that grow, fold and come apart again when warmed;
//   3 crystal: a gas that cools into a lattice and melts again;
//   4 seaweed: a few stalks grow from the bottom, each drawing in one tab (or a whole group) at a
//     time, and sway in a slow current; grown, they stand a while, then come loose and grow anew;
//   5 flocks: each window a school of fish, and the pointer a shark;
//   6 lava lamp: warmed at the bottom (a faint red there), they rise in blobs; cooled at the top (a
//     faint blue), they sink.
// Each of 2–5 starts with a shove from the walls: everything flies off the walls, inwards; then the
// edge no longer draws them, and the act's own forces move them (features/funActs/physics.js).
// The magnet still works in every act; a click on a window (or the wand, or Esc) still calls them
// home.
// Light: the forces look only at near pairs (a grid of cells), 30 times a second, as the knocks do;
// the lines (bonds, the stalks) are one path, drawn anew each frame. In 2–6 the springy ones do not
// leap and knocks are softer (they glide rather than twitch).

// visc: the medium's thickness; tau: how long a wander keeps its way (0: a jiggle every step)
const FA_ACTS = [
  { name: () => tx('funacts_act_run') },
  { name: () => tx('funacts_act_proteins'), period: 62, temp: [[0, 1.5], [3, 1], [40, 1], [50, 3.2], [58, 1], [62, 1]], visc: 4.2, tau: 0.9 },
  { name: () => tx('funacts_act_crystal'), period: 50, temp: [[0, 2.5], [8, 2.5], [28, 0.08], [40, 0.08], [45, 2.5], [50, 2.5]], tau: 0.5 },
  { name: () => tx('funacts_act_seaweed'), visc: 3, tau: 1.2 },
  { name: () => tx('funacts_act_flocks') },
  { name: () => tx('funacts_act_lava'), visc: 4.5, tau: 1.5 }
];
const FA = { no: 1, btn: null, svg: null, path: null, tint: '' };

// the temperature at u seconds into the act's round (straight between the marks)
function faTemp(marks, u) {
  for (let i = 1; i < marks.length; i++) {
    const [u0, t0] = marks[i - 1], [u1, t1] = marks[i];
    if (u <= u1) return t0 + (t1 - t0) * Math.max(0, Math.min(1, (u - u0) / (u1 - u0 || 1)));
  }
  return marks[marks.length - 1][1];
}
const faNow = () => (performance.now() - IR.t0) / 1000;
const faHost = (url) => { try { return new URL(url).hostname; } catch { return ''; } };
// water-shy or not, by its site (the same site, the same)
const faShy = (host) => { let h = 7; for (const c of host) h = (h * 31 + c.charCodeAt(0)) | 0; return (h & 1) === 1; };

hook('irStart', () => {
  FA.no = 1;
  const b = el('button', 'iract');
  b.type = 'button';
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    if (IR.phase !== 'run') return;
    faGo(FA.no % FA_ACTS.length + 1);
  });
  IR.layer.append(b);
  IR.layer.classList.add('acts');
  // under everything: the bonds and the stalks
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('irbands', 'fabonds');
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  svg.append(path);
  IR.layer.prepend(svg);
  Object.assign(FA, { btn: b, svg, path, tint: '' });
  faPaint();
});
function faPaint() {
  const b = FA.btn;
  if (!b) return;
  b.replaceChildren(el('span', '', String(FA.no)));
  b.title = tx('funacts_mode_of', FA.no, FA_ACTS.length, FA_ACTS[FA.no - 1].name());
  b.setAttribute('aria-label', b.title);
}

// to act no (1: back to running round the edge)
function faGo(no) {
  if (IR.act) IR.act.end();
  FA.no = no;
  faPaint();
  const em = IR.em;
  IR.sprites.forEach((sp, i) => { sp.fi = i; });
  if (no === 1) {
    for (const sp of IR.sprites) {
      if (sp.mode !== 'act') continue;
      sp.mode = 'run';
      if (sp.pop0 != null) sp.pop = sp.pop0;
      sp.k = 14; sp.z = 0.5; sp.vmax = 4000; sp.leapK = 0.3; sp.amax = 0;
      sp.s = irNear(sp.x, sp.y, IR.path);
    }
    return;
  }
  const act = { no, def: FA_ACTS[no - 1], t0: faNow(), round: 0, join: faJoin, step: faStep, draw: faDraw, end: faEnd };
  if (no === 4) { act.stalks = faRoots(); act.done = 0; }
  if (no === 6) IR.layer.classList.add('falava');
  IR.act = act;
  for (const sp of IR.sprites) if (sp.dyn && (sp.mode === 'run' || sp.mode === 'act')) faJoin(sp);
  faShake();
}
// the walls give a shove, and flash; for a moment the medium is thin, so they fly far
function faShake() {
  if (IR.act) IR.act.kick = faNow();
  const now = IR.sprites.filter((sp) => sp.dyn && sp.mode === 'act');
  faShock(now, irW(), irH(), IR.em);
  const L = IR.layer;
  L.classList.remove('fashock');
  void L.offsetWidth;
  L.classList.add('fashock');
}

// one comes into the act (it starts, one comes out of the list, or the magnet lets go of it)
function faJoin(sp) {
  const em = IR.em;
  sp.mode = 'act';
  // a group's tab keeps following the one in front; the rest are moved by the forces alone
  sp.k = sp.lead ? 55 : 0; sp.z = 0.5; sp.leapK = 0; sp.amax = 0; sp.vmax = em * 60;
  // no leaping, softer knocks: they glide rather than twitch
  if (sp.pop0 == null) sp.pop0 = sp.pop;
  sp.pop = Math.min(sp.pop0, 0.8);
  if (sp.fi == null) sp.fi = IR.sprites.indexOf(sp);
  const no = IR.act && IR.act.no;
  if (no === 2 && sp.kind === 'tab') {
    sp.host = faHost(sp.url);
    sp.shy = faShy(sp.host);
    sp.node.classList.toggle('fah', sp.shy);
  }
  if (no === 5) {
    sp.school = sp.kind === 'btn' ? 'btn' : sp.winId;
    sp.cruise = 5 + Math.random() * 2.5;
  }
  // the lava lamp: the lower half starts warm (on its way up), the upper half cool (on its way down)
  if (no === 6 && sp.heat == null) sp.heat = sp.y > irH() / 2 ? 0.75 + Math.random() * 0.2 : 0.05 + Math.random() * 0.2;
}

// seaweed: a root every seven letters or so along the bottom (two to five), a little off even
function faRoots() {
  const W = irW(), H = irH(), em = IR.em;
  const n = Math.max(2, Math.min(5, Math.round(W / (em * 7))));
  return Array.from({ length: n }, (_, i) => {
    const root = faRoot((W * (i + 0.5)) / n + (Math.random() - 0.5) * em * 2, H - em * 0.15);
    return { root, segs: [], tip: null, call: null, full: false, ph: Math.random() * 6.3 };
  });
}

function faStep(t, W, H) {
  const act = IR.act, def = act.def, em = IR.em;
  let u = t - act.t0;
  // a new round: the walls shove again
  if (def.period && u >= def.period) { act.t0 = t; act.round++; u = 0; faShake(); }
  const all = IR.sprites.filter((sp) => sp.dyn);
  const play = all.filter((sp) => sp.mode === 'act');
  act.T = def.temp ? faTemp(def.temp, u) : act.no === 5 ? 0.25 : 1;
  // just after the shove the medium is thin, and thickens over two and a half seconds
  const q = Math.min(1, Math.max(0, (t - (act.kick || 0)) / 2.5)), thick = q * q;
  if (act.no === 2) {
    faMedium(play, act.T, def.visc * thick, em, def.tau);
    faProteins(play, all, act.T, em);
  } else if (act.no === 3) {
    // colder, thicker: they settle into place
    faMedium(play, act.T, (0.8 + 3.6 * (1 - Math.min(1, act.T / 2.5))) * thick, em, def.tau);
    faCrystal(play, act.T, em, W, H);
  } else if (act.no === 4) {
    faSeaweed(act, play, all, t, thick);
  } else if (act.no === 5) {
    faMedium(play, act.T, 0, em, 0);
    faFlocks(play, em, W, H, IR.px >= 0 ? [IR.px, IR.py] : null);
  } else if (act.no === 6) {
    faMedium(play, act.T, def.visc * thick, em, def.tau);
    faLava(play, em, H);
  }
}

// seaweed: each stalk calls the nearest free tab (or group) to its tip, one at a time; grown (none
// left to call, or every stalk up near the top), they sway a while, then come loose and grow anew
function faSeaweed(act, play, all, t, thick) {
  const em = IR.em, H = irH(), def = act.def;
  const S = act.stalks;
  for (const st of S) {
    const o = st.call;
    // the one called was taken off (by the magnet, or home)
    if (o && (o.mode !== 'act' || !o.dyn)) { o.called = null; st.call = null; }
  }
  const can = play.filter((sp) => !sp.weed && !sp.called && !sp.lead && (sp.kind === 'tab' || sp.kind === 'gname'));
  for (const st of S) {
    if (st.call || st.full || !can.length) continue;
    const tip = st.tip || st.root;
    let best = -1, bd = Infinity;
    can.forEach((sp, i) => { const d = Math.hypot(sp.x - tip.x, sp.y - tip.y); if (d < bd) { bd = d; best = i; } });
    st.call = can.splice(best, 1)[0];
    st.call.called = st;
  }
  if (!act.done && !S.some((st) => st.call) && (!can.length || S.every((st) => st.full))) act.done = t;
  if (act.done && t - act.done > 20) {
    for (const sp of IR.sprites) { sp.weed = null; sp.called = null; }
    act.stalks = faRoots();
    act.done = 0;
    faShake();
    return;
  }
  faMedium(play.filter((sp) => !sp.weed && !sp.called), act.T, def.visc * thick, em, def.tau);
  faMedium(play.filter((sp) => sp.weed), act.T * 0.3, def.visc, em, def.tau);
  faWeed(S, t, em, H);
}
// the lines: bonds (proteins) or stalks (seaweed); in the lava lamp the warm and the cool glow
// faintly; and the warmth of the medium, as a faint tint
function faDraw() {
  const act = IR.act;
  if (!act) return;
  const f = (sp) => sp.dx.toFixed(1) + ' ' + sp.dy.toFixed(1);
  const seen = (sp) => sp.dx != null && sp.mode !== 'wait' && sp.mode !== 'gone';
  let d = '';
  for (const sp of IR.sprites) {
    if (!seen(sp)) continue;
    if (sp.bonds) for (const o of sp.bonds) if (o.fi > sp.fi && seen(o)) d += 'M' + f(sp) + 'L' + f(o);
    // warm (red) and cool (blue) ones glow, with a margin so it does not flicker
    if (act.no === 6 && sp.heat != null) {
      const hc = sp.heat > 0.72 ? 'fahot' : sp.heat < 0.28 ? 'facold' : sp.hc === 'fahot' && sp.heat > 0.6 ? 'fahot' : sp.hc === 'facold' && sp.heat < 0.4 ? 'facold' : '';
      if (hc !== (sp.hc || '')) { if (sp.hc) sp.node.classList.remove(sp.hc); if (hc) sp.node.classList.add(hc); sp.hc = hc; }
    }
  }
  if (act.stalks) {
    const g = (e) => (e.fixed ? e.x.toFixed(1) + ' ' + e.y.toFixed(1) : f(e));
    for (const st of act.stalks) for (const [a, b] of st.segs) if ((a.fixed || seen(a)) && seen(b)) d += 'M' + g(a) + 'L' + f(b);
  }
  FA.path.setAttribute('d', d);
  FA.path.classList.toggle('weed', act.no === 4);
  const T = act.T || 1;
  const tint = T > 1.05 ? `rgba(255, 110, 60, ${Math.min(0.07, (T - 1) * 0.035).toFixed(3)})`
    : T < 0.95 ? `rgba(70, 140, 255, ${Math.min(0.07, (1 - T) * 0.08).toFixed(3)})` : '';
  if (tint !== FA.tint) { FA.tint = tint; IR.layer.style.background = tint; }
}

// the act is over (another chosen, or they go home): bonds, marks, stalks and tints go; the springy
// ones are springy again
function faEnd() {
  for (const sp of IR.sprites) {
    sp.bonds = null;
    sp.shy = false;
    sp.weed = null; sp.called = null;
    sp.heat = null;
    if (sp.hc && sp.node) sp.node.classList.remove(sp.hc);
    sp.hc = '';
    if (sp.pop0 != null) sp.pop = sp.pop0;
    if (sp.node) sp.node.classList.remove('fah');
  }
  if (IR.layer) IR.layer.classList.remove('falava');
  if (FA.path) FA.path.setAttribute('d', '');
  if (IR.layer) IR.layer.style.background = '';
  FA.tint = '';
  IR.act = null;
}
