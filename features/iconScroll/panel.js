// Scroll icons on hover (Settings › Window headers). On a folded window's header the pointer in
// the left part starts, at once, a running strip of everything in the window, from its name to the
// header's edge: each group's full name on the group's colour with its tabs' icons (only the
// names when there are more than two groups), and the icons of the tabs outside groups. The
// window's buttons show only with the pointer in the right 35 % of the header.
// Light: the strip is made only for the header under the pointer and taken away when it leaves;
// it moves by a transform alone. A window with one tab, or one whose icons all show already,
// keeps its header as it is. With Zoom icons on hover the icons near the pointer grow, as in a
// Mac's dock, a touch past the header's own height, and push the others apart (then every window
// of two tabs or more has it).
// With Speed follows the pointer the strip creeps with the pointer near the header's left edge
// (to 25 % of its width), speeds up from there and runs at the chosen speed from 45 % to 65 %.

// (the speeds and the running itself: strip.js)

const iscZoomOn = () => settings.iconZoom !== false;

function iscWorth(w) {
  if (w.tabCount < 2) return false;
  return iscZoomOn() || w.groupCount > 0 || !settings.previews || w.seq.length > settings.previewCount;
}

hook('winHead', (w, head, box) => {
  if (settings.iconScroll === false || box.classList.contains('open') || !iscWorth(w)) return;
  head.addEventListener('mousemove', (e) => {
    head.iscX = e.clientX;
    const r = head.getBoundingClientRect();
    const left = e.clientX < r.left + r.width * 0.65;
    if (left === head.classList.contains('iscl')) { if (left) iscPace(head, r); return; }
    if (left) iscStart(head, w); else iscStop(head);
  }, { passive: true });
  head.addEventListener('mouseleave', () => iscStop(head));
});

function iscStart(head, w) {
  const tail = head.querySelector('.wtail');
  if (!tail) return;
  head.classList.add('iscl');
  const strip = el('span', 'iscstrip');
  const track = el('span', 'isctrack');
  const part = iscContent(w);
  track.append(part);
  strip.append(track);
  tail.append(strip);
  head.iscAnim = iscRoll(strip, track, part, settings.iconScrollSpeed);
  iscPace(head, head.getBoundingClientRect());
  if (iscZoomOn()) iscZoom(head, strip);
}

// the strip's speed from where the pointer is along the header: slowest to 25 % of its width,
// then faster and faster (smoothly) up to the chosen speed at 45 %, which holds to 65 % (the buttons begin there)
const ISC_CREEP = 1.2; // em a second
function iscPace(head, r) {
  const a = head.iscAnim;
  if (!a || settings.iconPace === false) return;
  const max = ISC_SPEED[(Number(settings.iconScrollSpeed) || 2) - 1] || ISC_SPEED[1];
  const p = (head.iscX - r.left) / r.width;
  const k = p <= 0.25 ? 0 : p >= 0.45 ? 1 : (p - 0.25) / 0.2;
  const v = ISC_CREEP + (max - ISC_CREEP) * k * k * (3 - 2 * k);
  const rate = Math.round((v / max) * 100) / 100;
  if (a.playbackRate !== rate) a.updatePlaybackRate(rate);
}

// the icons near the pointer grow (the nearest the most, up to a touch past the header's height)
// and, as in a Mac's dock, push the others apart, so no two grown icons lie over each other.
// Each thing in the strip (an icon, a group's name) moves by how much everything between it and the
// pointer has grown; the strip's start stays put, so all of it is pushed to the right. A group's
// pale wash stretches to keep its name and icons inside. Followed every frame while the pointer is
// on the header (the strip may run under a still pointer); all reads first, then the writes.
function iscZoom(head, strip) {
  const atoms = [...strip.querySelectorAll('img, .iscgn')];
  const pills = [...strip.querySelectorAll('.iscg')];
  const img0 = strip.querySelector('img');
  if (!img0) return;
  const ih = img0.getBoundingClientRect().height || 16;
  const max = Math.min(3, Math.max(1.6, (head.getBoundingClientRect().height * 1.12) / ih));
  const reach = ih * 3;
  const grow = (d) => (d >= reach ? 1 : 1 + (max - 1) * (0.5 + 0.5 * Math.cos(Math.PI * d / reach)));
  // how far a point at distance u from the pointer is pushed: all the growth between them
  const push = (u) => { const v = Math.min(u, reach); return (max - 1) * (v / 2 + (reach / (2 * Math.PI)) * Math.sin(Math.PI * v / reach)); };
  const shift = (c, x) => Math.sign(c - x) * push(Math.abs(c - x));
  const was = new Float64Array(atoms.length);   // each one's own shift of the last frame
  const tick = () => {
    const x = head.iscX;
    const left = strip.getBoundingClientRect().left;
    const rs = atoms.map((a) => a.getBoundingClientRect());
    const ps = pills.map((p) => p.getBoundingClientRect());
    const base = shift(left, x);
    atoms.forEach((a, i) => {
      const c = rs[i].left + rs[i].width / 2 - was[i];
      const sh = shift(c, x) - base;
      was[i] = sh;
      const k = a.tagName === 'IMG' ? grow(Math.abs(c - x)) : 1;
      a.style.transform = Math.abs(sh) < 0.2 && k < 1.01 ? ''
        : `translateX(${sh.toFixed(1)}px)` + (k > 1.01 ? ` scale(${k.toFixed(3)})` : '');
    });
    pills.forEach((p, i) => {
      p.style.setProperty('--gl', (shift(ps[i].left, x) - base).toFixed(1) + 'px');
      p.style.setProperty('--gr', (shift(ps[i].right, x) - base).toFixed(1) + 'px');
    });
    head.iscRaf = requestAnimationFrame(tick);
  };
  head.iscRaf = requestAnimationFrame(tick);
}

function iscStop(head) {
  cancelAnimationFrame(head.iscRaf);
  head.iscAnim = null;
  head.classList.remove('iscl');
  const strip = head.querySelector('.iscstrip');
  if (!strip) return;
  for (const a of strip.getAnimations({ subtree: true })) a.cancel();
  strip.remove();
}

function iscContent(w) {
  const part = el('span', 'iscpart');
  const few = w.groupCount <= 2;
  for (const e of w.seq) {
    if (e.type === 'tab') { part.append(iscIcon(e.tab.url)); continue; }
    const g = data.items[e.uid] || { title: '', color: 'grey', tabs: [] };
    const color = COLORS[g.color] || COLORS.grey;
    const pill = el('span', 'iscg');
    pill.style.setProperty('--gc', color);
    pill.append(el('span', 'iscgn', g.title || tx('panel_no_name_paren')));
    if (few) for (const t of g.tabs || []) pill.append(iscIcon(t.url));
    part.append(pill);
  }
  return part;
}

function iscIcon(url) {
  const img = el('img');
  // sharper when it grows
  img.src = iscZoomOn() ? favicon(url).replace('size=16', 'size=32') : favicon(url);
  img.alt = '';
  return img;
}
