// Closed lists as Tab view (Settings › Closed lists): one block with four tabs instead of four blocks

// one block, four tabs: "Windows (3)  Groups (5)  Tabs (12)  Sessions (2)"; the picked one
// gets a grey background, not bold letters, so its width never changes
// folded (the arrow by "Recently closed"): the counts stay, no tab is picked, no list
let closedFolded = false;
try { closedFolded = localStorage.getItem('tgpClosedFolded') === '1'; } catch (e) { /* no storage */ }
const setClosedFolded = (v) => { closedFolded = v; try { localStorage.setItem('tgpClosedFolded', v ? '1' : '0'); } catch (e) { /* no storage */ } render(); };
function renderClosedTabs() {
  const cur = closedFolded ? null : CLOSED_KINDS.find((k) => k.key === ui.closedTab) || CLOSED_KINDS[0];
  const box = el('div', 'wbox secbox closedtabs open');
  const strip = el('div', 'row whead ctstrip');
  for (const k of CLOSED_KINDS) {
    const n = k.count();
    const b = el('button', 'cttab' + (k === cur ? ' on' : ''));
    b.type = 'button';
    b.setAttribute('aria-pressed', String(k === cur));
    // the full name shows on hover when the strip had to shorten it
    b.title = k.many(n);
    b.append(el('span', 'ctname', k.name), el('span', 'ctcount', '\u00a0(' + n + ')'));
    b.onclick = (e) => { e.stopPropagation(); ui.closedTab = k.key; if (closedFolded) setClosedFolded(false); else render(); };
    strip.append(b);
  }
  // ⋯ is always there, so the tabs never change size when another one is picked
  const menuOf = () => (cur || CLOSED_KINDS.find((k) => k.key === ui.closedTab) || CLOSED_KINDS[0]).menu();
  strip.append(textBtn('more ctmore', '⋯', tx('closedview_closed_lists_menu'), (e) => openMenu(e, menuOf())));
  strip.oncontextmenu = (e) => openMenu(e, menuOf());
  box.append(strip);
  if (!cur) box.classList.remove('open');
  if (cur && cur.count()) {
    const inner = el('div', 'inner');
    inner.append(...cur.list());
    box.append(inner);
  }
  return box;
}

// when the tabs do not fit: first they move closer together, then the text gets smaller in small
// steps, so names and numbers both stay and no big gap is left; only past the smallest size do
// the numbers go, then the names fade at their ends
const SQUEEZE = ['p1', 'p2', 'z1', 'z2', 'z3', 'z4', 'z5', 'z6', 'sq2', 'sq3'];
function squeezeStrip(strip) {
  strip.classList.remove(...SQUEEZE);
  for (const step of SQUEEZE) {
    if (strip.scrollWidth <= strip.clientWidth + 1) return;
    strip.classList.add(step);
  }
}
new ResizeObserver(() => { for (const s of document.querySelectorAll('.ctstrip')) squeezeStrip(s); }).observe($('list'));

hook('closedHeadFold', () => {
  if (settings.closedView !== 'tabs') return null;
  const b = el('button', 'ico ctfold');
  b.type = 'button';
  b.setAttribute('aria-expanded', String(!closedFolded));
  b.title = tx('closedview_show_hide_list');
  b.setAttribute('aria-label', b.title);
  b.append(chevron(!closedFolded));
  b.onclick = (e) => { e.stopPropagation(); setClosedFolded(!closedFolded); };
  return b;
});
hook('closedArea', () => (settings.closedView === 'tabs' ? renderClosedTabs() : null));
hook('rendered', () => { for (const strip of document.querySelectorAll('.ctstrip')) squeezeStrip(strip); });
