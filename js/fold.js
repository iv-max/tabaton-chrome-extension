// folding: a list slides open under its header, or slides shut into it, instead of jumping
// in one frame. The list is rebuilt on every change, so a closing list's old content is kept
// for a moment and folded away inside the new box. Many changes at once (expand all, a search)
// and "reduce motion" in the system settings skip the animation.

const FOLD_MS = 180;
const FOLD_MAX = 6;
const FOLD_EASE = 'cubic-bezier(.2, .7, .3, 1)';
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
let foldReady = false;
let foldQuery = '';

function foldBoxes(roots) {
  const m = new Map();
  for (const r of roots) {
    if (!r.querySelectorAll) continue;
    if (r.dataset && r.dataset.fold) m.set(r.dataset.fold, r);
    for (const b of r.querySelectorAll('[data-fold]')) m.set(b.dataset.fold, b);
  }
  return m;
}
const bodyOf = (box) => box.querySelector(':scope > .inner');

// compares what is on screen with what is about to replace it; measures what will close
function foldPlan(list, nodes) {
  const ready = foldReady && !ui.query && foldQuery === ui.query && !reducedMotion.matches;
  foldReady = true;
  foldQuery = ui.query;
  if (!ready) return null;
  const before = foldBoxes([list]);
  const after = foldBoxes(nodes);
  const opening = [], closing = [];
  for (const [key, nb] of after) {
    const ob = before.get(key);
    if (!ob) continue;
    const was = ob.classList.contains('open'), now = nb.classList.contains('open');
    if (!was && now) opening.push(nb);
    else if (was && !now) {
      const body = bodyOf(ob);
      if (body) closing.push({ box: nb, body, h: body.offsetHeight });
    }
  }
  const n = opening.length + closing.length;
  return n && n <= FOLD_MAX ? { opening, closing } : null;
}

function slide(node, from, to, done) {
  const cs = getComputedStyle(node);
  const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
  const full = { height: Math.max(0, (to || from) - pt - pb) + 'px', paddingTop: pt + 'px', paddingBottom: pb + 'px', opacity: 1 };
  const none = { height: '0px', paddingTop: '0px', paddingBottom: '0px', opacity: 0.2 };
  node.style.overflow = 'hidden';
  const a = node.animate(to ? [none, full] : [full, none], { duration: FOLD_MS, easing: FOLD_EASE });
  const end = () => { node.style.overflow = ''; if (done) done(); };
  a.onfinish = end;
  a.oncancel = end;
}

function turnArrow(box, open) {
  const svg = box.querySelector(':scope > .row > .chev svg');
  if (!svg) return;
  // a note (a tab whose sound was changed) spins a full turn: one way to open, back to close
  if (svg.parentElement.classList.contains('note')) {
    svg.animate([{ transform: 'rotate(0deg)' }, { transform: `rotate(${open ? 360 : -360}deg)` }], { duration: 450, easing: FOLD_EASE });
    return;
  }
  svg.animate([{ transform: `rotate(${open ? 0 : 90}deg)` }, { transform: `rotate(${open ? 90 : 0}deg)` }],
    { duration: FOLD_MS, easing: FOLD_EASE });
}

function foldPlay(plan) {
  if (!plan) return;
  for (const box of plan.opening) {
    const body = bodyOf(box);
    if (!body) continue;
    slide(body, 0, body.offsetHeight);
    turnArrow(box, true);
  }
  for (const { box, body, h } of plan.closing) {
    // the old content, already detached, folds away under the new header and then goes
    body.classList.add('folding');
    box.append(body);
    slide(body, h, 0, () => body.remove());
    turnArrow(box, false);
  }
}
