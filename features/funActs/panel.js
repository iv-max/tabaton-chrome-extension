// Other ways to play, in Fun mode (Tabs at play, features/idleRun). A round button beside the magnet
// shows which one is on, by number (for now, while they are tried out), and steps to the next:
//   1 running round the edge (as ever);
//   2 proteins: chains that grow, fold and come apart again when warmed;
//   3 crystal: a gas that cools into a lattice and melts again;
//   4 coral: grows from a seed in the middle, in branches, then dissolves and grows anew;
//   5 flocks: each window a school of fish, and the pointer a shark.
// Each of 2–5 starts with a shove from the walls: everything flies off the walls, inwards; then the
// edge no longer draws them, and the act's own forces move them (features/funActs/physics.js).
// The magnet still works in every act; a click on a window (or the wand, or Esc) still calls them
// home.
// Light: the forces look only at near pairs (a grid of cells), 30 times a second, as the knocks do;
// the lines (bonds, the coral's branches) are one path, drawn anew each frame.

const FA_ACTS = [
  { name: () => tx('funacts_act_run') },
  { name: () => tx('funacts_act_proteins'), period: 62, temp: [[0, 1.5], [3, 1], [40, 1], [50, 3.2], [58, 1], [62, 1]], visc: 2.5 },
  { name: () => tx('funacts_act_crystal'), period: 50, temp: [[0, 2.5], [8, 2.5], [28, 0.08], [40, 0.08], [45, 2.5], [50, 2.5]] },
  { name: () => tx('funacts_act_coral'), visc: 3 },
  { name: () => tx('funacts_act_flocks') }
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
  // under everything: the bonds and the coral's branches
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
      sp.k = 14; sp.z = 0.5; sp.vmax = 4000; sp.leapK = 0.3; sp.amax = 0;
      sp.s = irNear(sp.x, sp.y, IR.path);
    }
    return;
  }
  const act = { no, def: FA_ACTS[no - 1], t0: faNow(), round: 0, join: faJoin, step: faStep, draw: faDraw, end: faEnd };
  if (no === 4) act.grow = 0;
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
}

function faStep(t, W, H) {
  const act = IR.act, def = act.def, em = IR.em;
  let u = t - act.t0;
  // a new round: the walls shove again
  if (def.period && u >= def.period) { act.t0 = t; act.round++; u = 0; faShake(); }
  const all = IR.sprites.filter((sp) => sp.dyn);
  const play = all.filter((sp) => sp.mode === 'act');
  act.T = def.temp ? faTemp(def.temp, u) : act.no === 4 ? 2 : act.no === 5 ? 0.25 : 1;
  // just after the shove the medium is thin, and thickens over two and a half seconds
  const q = Math.min(1, Math.max(0, (t - (act.kick || 0)) / 2.5)), thick = q * q;
  if (act.no === 2) {
    faMedium(play, act.T, def.visc * thick, em);
    faProteins(play, all, act.T, em);
  } else if (act.no === 3) {
    // colder, thicker: they settle into place
    faMedium(play, act.T, (0.8 + 2.4 * (1 - Math.min(1, act.T / 2.5))) * thick, em);
    faCrystal(play, act.T, em, W, H);
  } else if (act.no === 4) {
    const stuck = IR.sprites.filter((sp) => sp.stuck);
    const free = play.filter((sp) => !sp.stuck);
    // grown (or long enough): it stands a while, then dissolves, and grows anew
    if (!act.done && (!free.length || u > 45)) act.done = t;
    if (act.done && t - act.done > 5) {
      faUnstick();
      act.done = 0; act.t0 = t;
      faShake();
      return;
    }
    faMedium(free, act.T, def.visc * thick, em);
    if (!act.done) faCoral(free, stuck, [W / 2, H / 2], em);
  } else if (act.no === 5) {
    faMedium(play, act.T, 0, em);
    faFlocks(play, em, W, H, IR.px >= 0 ? [IR.px, IR.py] : null);
  }
}
function faUnstick() {
  for (const sp of IR.sprites) {
    if (!sp.stuck) continue;
    sp.stuck = false; sp.on = null;
    sp.dyn = true;
    sp.px = sp.x; sp.py = sp.y; sp.pa = sp.a;
  }
}

// the lines: bonds (proteins) or branches (coral); and the warmth, as a faint tint
function faDraw() {
  const act = IR.act;
  if (!act) return;
  const f = (sp) => sp.dx.toFixed(1) + ' ' + sp.dy.toFixed(1);
  const seen = (sp) => sp.dx != null && sp.mode !== 'wait' && sp.mode !== 'gone';
  let d = '';
  for (const sp of IR.sprites) {
    if (!seen(sp)) continue;
    if (sp.bonds) for (const o of sp.bonds) if (o.fi > sp.fi && seen(o)) d += 'M' + f(sp) + 'L' + f(o);
    if (sp.stuck && sp.on && seen(sp.on)) d += 'M' + f(sp) + 'L' + f(sp.on);
  }
  FA.path.setAttribute('d', d);
  FA.path.classList.toggle('coral', act.no === 4);
  const T = act.T || 1;
  const tint = T > 1.05 ? `rgba(255, 110, 60, ${Math.min(0.07, (T - 1) * 0.035).toFixed(3)})`
    : T < 0.95 ? `rgba(70, 140, 255, ${Math.min(0.07, (1 - T) * 0.08).toFixed(3)})` : '';
  if (tint !== FA.tint) { FA.tint = tint; IR.layer.style.background = tint; }
}

// the act is over (another chosen, or they go home): bonds, marks, the coral and the tint go
function faEnd() {
  faUnstick();
  for (const sp of IR.sprites) {
    sp.bonds = null;
    sp.shy = false;
    if (sp.node) sp.node.classList.remove('fah');
  }
  if (FA.path) FA.path.setAttribute('d', '');
  if (IR.layer) IR.layer.style.background = '';
  FA.tint = '';
  IR.act = null;
}
