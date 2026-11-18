// Scroll icons on hover (Settings › Window headers). On a folded window's header the pointer in
// the left part starts, at once, a running strip of everything in the window, from its name to the
// header's edge: each group's full name on the group's colour with its tabs' icons (only the
// names when there are more than two groups), and the icons of the tabs outside groups. The
// window's buttons show only with the pointer in the right 40 % of the header.
// Light: the strip is made only for the header under the pointer and taken away when it leaves;
// it moves by a transform alone. A window with one tab, or one whose icons all show already,
// keeps its header as it is.

// (the speeds and the running itself: strip.js)

function iscWorth(w) {
  if (w.tabCount < 2) return false;
  return w.groupCount > 0 || !settings.previews || w.seq.length > settings.previewCount;
}

hook('winHead', (w, head, box) => {
  if (settings.iconScroll === false || box.classList.contains('open') || !iscWorth(w)) return;
  head.addEventListener('mousemove', (e) => {
    const r = head.getBoundingClientRect();
    const left = e.clientX < r.left + r.width * 0.6;
    if (left === head.classList.contains('iscl')) return;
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
  iscRoll(strip, track, part, settings.iconScrollSpeed);
}

function iscStop(head) {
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
    const pill = el('span', 'iscg' + (needsDarkText(color) ? ' dark' : ''));
    pill.style.background = color;
    pill.append(el('span', 'iscgn', g.title || tx('panel_no_name_paren')));
    if (few) for (const t of g.tabs || []) pill.append(iscIcon(t.url));
    part.append(pill);
  }
  return part;
}

function iscIcon(url) {
  const img = el('img');
  img.src = favicon(url);
  img.alt = '';
  return img;
}
