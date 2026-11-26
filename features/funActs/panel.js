// Other ways to play, in Fun mode (Tabs at play, features/idleRun). A round button beside the magnet
// shows which one is on, by a small picture, and steps to the next:
//   1 running round the edge (as ever);
//   2 proteins: chains that grow, fold and come apart again when warmed; a group curls up into a
//     ring of its own; window names and buttons bond too;
//   3 sticky patches: each one (tabs, names, buttons) has two, three or four patches (the kind
//     changes each round: chains and rings, honeycombs, squares); only patches stick, the other sides
//     push off; a group curls into a ring; cooled they gather, warmed they melt and fly apart;
//   4 seaweed: a few stalks grow from the bottom, each drawing in one tab (or a whole group) at a
//     time, and sway in a slow current; grown, they stand a while, then come loose and grow anew;
//   5 catch them: each window a school of fish fleeing the pointer, a hand; one it touches runs home.
//     Catch the next within the time on the button (3 s, half a second less for every 20 caught, down
//     to half a second), or the caught ones run out again. All caught: Fun mode is over;
//   6 thermals: warmed through at the bottom (a faint red there), they rise all the way up; cooled
//     through at the top (a faint blue), they sink all the way down.
// Started by themselves (left alone), the way to play changes every few minutes (Settings › Fun).
// Each of 2–5 starts with a shove from the walls: everything flies off the walls, inwards; then the
// edge no longer draws them, and the act's own forces move them (features/funActs/physics.js).
// The magnet still works in every act; a click on a window (or the wand, or Esc) still calls them
// home.
// Light: the forces look only at near pairs (a grid of cells), 30 times a second, as the knocks do;
// the lines (bonds, the stalks) are one path, drawn anew each frame. In 2–6 the springy ones do not
// leap and knocks are softer (they glide rather than twitch).

// visc: the medium's thickness; tau: how long a wander keeps its way (0: a jiggle every step)
// T: the temperature, when it does not change
const FA_ACTS = [
  { name: () => tx('funacts_act_run') },
  { name: () => tx('funacts_act_proteins'), period: 62, temp: [[0, 1.5], [3, 1], [40, 1], [50, 3.2], [58, 1], [62, 1]], visc: 4.2, tau: 0.9 },
  { name: () => tx('funacts_act_crystal'), period: 50, temp: [[0, 2.5], [5, 2.5], [14, 0.08], [42, 0.08], [46, 2.5], [50, 2.5]], tau: 0.5 },
  { name: () => tx('funacts_act_seaweed'), visc: 3, tau: 1.2 },
  { name: () => tx('funacts_act_flocks'), T: 0.25 },
  { name: () => tx('funacts_act_thermals'), visc: 4.5, tau: 1.5, T: 0.3 }
];
// the button's pictures: a runner, a molecule, sticky patches, seaweed, a hand, a thermometer (thermals)
const FA_ICON = [
  '<path d="M14 7.6l-2.4 5.4M13.6 8.6l-4 1.1-2 2.6M13.6 8.6l3 2.6 3-.9M11.6 13l3.6 2.5-1 5M11.6 13l-2 4.2-4.5.9"/><circle cx="15.2" cy="4.4" r="2.1" fill="currentColor" stroke="none"/>',
  '<circle cx="6" cy="16.5" r="2.6"/><circle cx="12" cy="6.5" r="2.6"/><circle cx="18" cy="15.5" r="2.6"/><path d="M7.4 14.2l3.2-5.4M13.4 8.8l3.3 4.5M8.6 16.3l6.8-.6"/>',
  '<circle cx="12" cy="12.5" r="5"/><circle cx="12" cy="4.6" r="2" fill="currentColor" stroke="none"/><circle cx="18.8" cy="16.4" r="2" fill="currentColor" stroke="none"/><circle cx="5.2" cy="16.4" r="2" fill="currentColor" stroke="none"/>',
  '<path d="M6 21c0-5-2.2-8 .2-13.5M12 21c0-6 2.2-9.5-.2-16.5M18 21c0-4.5 2-7.5-1-11.5M3.5 21h17"/>',
  '<path d="M8 13.5V6.6a1.5 1.5 0 0 1 3 0V12M11 11.6V4.6a1.5 1.5 0 0 1 3 0V12M14 11.6V5.9a1.5 1.5 0 0 1 3 0V13M17 9.6a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.4a6 6 0 0 1-4.7-2.3l-3.3-3.4a1.6 1.6 0 0 1 2.3-2.2L8 14.6"/>',
  '<path d="M8.5 13.6V4.2a2.5 2.5 0 0 1 5 0v9.4a4.5 4.5 0 1 1-5 0z"/><path d="M11 8.5v8.6"/><circle cx="11" cy="17.3" r="2.1" fill="currentColor" stroke="none"/><path d="M16.5 5.5h3M16.5 8.5h3M16.5 11.5h2"/>'
];
const faSvg = (i, cls = '') => `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${FA_ICON[i]}</svg>`;
const FA = { no: 1, btn: null, svg: null, path: null, tint: '', since: 0, shown: '' };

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
  FA.since = Date.now();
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
  Object.assign(FA, { btn: b, svg, path, tint: '', shown: '' });
  faPaint();
});
// home: nothing kept of the layer they played in
hook('irEnd', () => {
  document.body.classList.remove('fagame', 'fagrab');
  Object.assign(FA, { btn: null, svg: null, path: null, tint: '', shown: '' });
});
// the button: the way to play now, as a picture; in the game, bigger, with the time left to catch the
// next one and how many are caught
function faPaint() {
  const b = FA.btn;
  if (!b) return;
  const game = FA.no === 5;
  b.classList.toggle('game', game);
  b.innerHTML = faSvg(FA.no - 1, 'faico') + (game ? '<span class="fat"></span><span class="fan"></span>' : '');
  FA.shown = '';
  b.title = FA_ACTS[FA.no - 1].name();
  b.setAttribute('aria-label', b.title);
  document.body.classList.toggle('fagame', game);
}
// started by themselves: the next way to play every few minutes (not while the pointer plays in the
// corridor at the bottom, or drags the magnet)
setInterval(() => {
  if (!IR.on || IR.phase !== 'run' || !IR.auto) return;
  // out of sight, or played with, the minutes do not count
  if (document.hidden || IR.inCorr || IR.mag) { FA.since += 1000; return; }
  const every = Math.min(30, Math.max(1, Number(settings.funActEvery) || 3)) * 60000;
  if (Date.now() - FA.since >= every) faGo(FA.no % FA_ACTS.length + 1);
}, 1000);

// to act no (1: back to running round the edge)
function faGo(no) {
  // leaving the game: the caught ones come out again to play on
  if (IR.act && IR.act.game) for (const sp of IR.act.game.caught) if (sp.mode === 'gone' || sp.mode === 'home') irSendOut(sp);
  if (IR.act) IR.act.end();
  FA.no = no;
  FA.since = Date.now();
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
  if (no === 3) act.np = 2;
  if (no === 4) { act.stalks = faRoots(); act.done = 0; }
  if (no === 5) act.game = { caught: [], streak: 0, limit: 3, until: 0 };
  if (no === 6) IR.layer.classList.add('fatherm');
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
  if (no === 3) faPatchKind(sp, IR.act.np);
  if (no === 5) {
    sp.school = sp.kind === 'btn' ? 'btn' : sp.winId;
    sp.cruise = 5 + Math.random() * 2.5;
  }
  // the thermals: the lower half starts warm (on its way up), the upper half cool (on its way down)
  if (no === 6 && sp.heat == null) {
    const up = sp.y > irH() / 2;
    sp.heat = up ? 0.85 + Math.random() * 0.15 : Math.random() * 0.15;
    sp.lv = up ? 1 : -1;
  }
}
// sticky patches: every one gets n patches, drawn as dots round its rim, turning with it: on a tab's
// icon by its shadow (fap2–4), on a name or a button by little dots of their own round its edge
function faPatchKind(sp, n) {
  if (!sp.node) return;
  if (sp.np) sp.node.classList.remove('fap' + sp.np);
  if (sp.dots) { for (const d of sp.dots) d.remove(); sp.dots = null; }
  sp.np = n;
  if (!n) return;
  if (sp.node.tagName === 'IMG') { sp.node.classList.add('fap' + n); return; }
  sp.dots = [];
  for (let k = 0; k < n; k++) {
    const th = (2 * Math.PI * k) / n, dot = document.createElement('i');
    dot.className = 'fapd';
    dot.style.left = (sp.w / 2) * (1 + Math.cos(th)) + 'px';
    dot.style.top = (sp.h / 2) * (1 + Math.sin(th)) + 'px';
    sp.node.append(dot);
    sp.dots.push(dot);
  }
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
  // a new round: the walls shove again (sticky patches: the next kind of patch)
  if (def.period && u >= def.period) {
    act.t0 = t; act.round++; u = 0;
    if (act.no === 3) { act.np = act.np % 4 + 2; for (const sp of IR.sprites) if (sp.mode === 'act' || sp.mode === 'mag') faPatchKind(sp, act.np); }
    faShake();
  }
  const all = IR.sprites.filter((sp) => sp.dyn);
  const play = all.filter((sp) => sp.mode === 'act');
  act.T = def.temp ? faTemp(def.temp, u) : def.T || 1;
  // just after the shove the medium is thin, and thickens over two and a half seconds
  const q = Math.min(1, Math.max(0, (t - (act.kick || 0)) / 2.5)), thick = q * q;
  if (act.no === 2) {
    faMedium(play, act.T, def.visc * thick, em, def.tau);
    faProteins(play, all, act.T, em);
  } else if (act.no === 3) {
    // colder, thicker: they settle into place
    faMedium(play, act.T, (0.8 + 2.4 * (1 - Math.min(1, act.T / 2.5))) * thick, em, def.tau);
    faPatches(play, act.T, em, W, H);
  } else if (act.no === 4) {
    faSeaweed(act, play, all, t, thick);
  } else if (act.no === 5) {
    faMedium(play, act.T, 0, em, 0);
    faFlocks(play, em, W, H, IR.px >= 0 ? [IR.px, IR.py] : null);
    faGame(act, play, t);
  } else if (act.no === 6) {
    faMedium(play, act.T, def.visc * thick, em, def.tau);
    faThermals(play, em, H);
  }
}

// catch them: the pointer coming near one (it has begun to grow under the hand) sends it home, alone:
// its group closes up over the gap and goes on as if it were there; the next must be caught within the time (3 s,
// half a second less for every 20 caught in a row, down to half a second), or the caught ones run out
// again and it starts over; every one caught, Fun mode is over
function faGame(act, play, t) {
  const g = act.game, em = IR.em;
  // caught: one that has begun to grow under the hand (a little inside where the growing starts)
  if (IR.px >= 0 && !IR.mag) {
    const reach = em * IR_REACH * 0.8;
    for (const sp of play) {
      if (Math.hypot(sp.x - IR.px, sp.y - IR.py) > reach) continue;
      irSendHome(sp);
      g.caught.push(sp);
      g.streak++;
      g.limit = Math.max(0.5, 3 - 0.5 * Math.floor(g.streak / 20));
      g.until = t + g.limit;
      faGrab();
    }
  }
  if (g.until && t > g.until) {
    for (const sp of g.caught) if (sp.mode === 'gone' || sp.mode === 'home') irSendOut(sp);
    Object.assign(g, { caught: [], streak: 0, limit: 3, until: 0 });
  } else if (g.caught.length && !IR.sprites.some((sp) => sp.dyn || sp.mode === 'out' || sp.mode === 'wait')) {
    irWake();
  }
}
// the hand closes for a moment
function faGrab() {
  document.body.classList.add('fagrab');
  clearTimeout(FA.grab);
  FA.grab = setTimeout(() => document.body.classList.remove('fagrab'), 180);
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
// the lines: bonds (proteins) or stalks (seaweed); in the thermals the warm and the cool glow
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
  // the game: the time left to catch the next (or the whole time, until the first is caught)
  if (act.game && FA.btn) {
    const g = act.game, left = g.until ? Math.max(0, g.until - faNow()) : g.limit;
    const show = left.toLocaleString(undefined, { minimumFractionDigits: g.until ? 1 : 0, maximumFractionDigits: 1 });
    const n = g.caught.length + '/' + IR.sprites.length;
    if (show + n !== FA.shown) {
      FA.shown = show + n;
      FA.btn.querySelector('.fat').textContent = show;
      FA.btn.querySelector('.fan').textContent = n;
      FA.btn.classList.toggle('hurry', !!g.until && left < 1);
    }
  }
  // (only where the warmth changes round by round; a steady one, like the calm of thermals or the
  // game's, is no weather: the layer keeps its own look)
  const T = FA_ACTS[act.no - 1].temp ? act.T || 1 : 1;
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
    sp.heat = null; sp.lv = null; sp.lf = 0;
    faPatchKind(sp, 0);
    if (sp.hc && sp.node) sp.node.classList.remove(sp.hc);
    sp.hc = '';
    if (sp.pop0 != null) sp.pop = sp.pop0;
    if (sp.node) sp.node.classList.remove('fah');
  }
  if (IR.layer) IR.layer.classList.remove('fatherm');
  if (FA.path) FA.path.setAttribute('d', '');
  if (IR.layer) IR.layer.style.background = '';
  FA.tint = '';
  IR.act = null;
}
