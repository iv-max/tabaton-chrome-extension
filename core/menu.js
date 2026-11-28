// right-click menus and the group name and colour editor

const menuEl = (level) => $(level ? 'menu2' : 'menu');

// while a menu is open the list under it is out of reach: a click outside only closes the menu,
// it never opens, folds or closes whatever was under the pointer
const menuShield = el('div', 'menushield');
menuShield.hidden = true;
document.body.append(menuShield);
for (const type of ['mousedown', 'click', 'contextmenu', 'dblclick']) {
  menuShield.addEventListener(type, (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (type !== 'mousedown') closeMenu();
  });
}

async function applyGroupEdit(it, title, color) {
  const props = {};
  if (title != null) props.title = title;
  if (color) props.color = color;
  await chrome.tabGroups.update(it.live.id, props);
}

function menuEditor(it) {
  const wrap = el('div', 'meditor');
  const input = el('input');
  input.value = it.title;
  input.placeholder = tx('panel_group_name');
  input.setAttribute('aria-label', tx('panel_group_name'));
  input.onclick = (e) => e.stopPropagation();
  input.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); closeMenu(); run(() => applyGroupEdit(it, input.value.trim(), null)); }
    if (e.key === 'Escape') closeMenu();
  };

  const sw = el('div', 'swatches');
  for (const [k, v] of Object.entries(COLORS)) {
    const b = el('button', 'sw');
    b.type = 'button';
    b.style.background = v;
    b.title = COLOR_NAMES[k];
    b.setAttribute('aria-label', COLOR_NAMES[k]);
    b.setAttribute('aria-pressed', String(k === it.color));
    b.onclick = (e) => {
      e.stopPropagation();
      sw.querySelectorAll('.sw').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      run(() => applyGroupEdit(it, input.value.trim(), k));
    };
    sw.append(b);
  }
  wrap.append(input, sw);
  setTimeout(() => { input.focus(); input.select(); });
  return wrap;
}

function openMenu(e, items, header, level = 0) {
  if (e.preventDefault) e.preventDefault();
  if (e.stopPropagation) e.stopPropagation();
  const m = menuEl(level);
  m.classList.remove('formhost');
  m.replaceChildren();
  if (header) { m.append(header); m.append(el('hr')); }
  // drop a separator that would sit first, last or next to another one
  items = items.filter((it, i, arr) => it || (i > 0 && i < arr.length - 1 && arr[i - 1]));
  const anyIcon = items.some((it) => it && it[3]);

  for (const item of items) {
    if (!item) { m.append(el('hr')); continue; }
    // a line a feature built itself (a row of boxes to tick): as it is
    if (item instanceof Node) { m.append(item); continue; }
    const [label, fn, sub, icon, off] = item;
    const b = el('button', sub ? 'sub' : null);
    // an item that does not apply right now stays in its place, greyed out
    if (off) b.disabled = true;
    if (anyIcon) {
      const box = el('span', 'mi');
      if (icon) box.innerHTML = ICONS[icon] || '';
      b.append(box);
    }
    b.append(el('span', 'ml', label));
    if (sub) b.append(el('span', 'arrow', '▸'));
    b.setAttribute('role', 'menuitem');
    if (sub) {
      const openSub = () => {
        const r = b.getBoundingClientRect();
        openMenu({ clientX: r.right - 4, clientY: r.top }, sub, null, 1);
      };
      b.onmouseenter = openSub;
      b.onfocus = openSub;
      b.onclick = (ev) => { ev.stopPropagation(); openSub(); };
    } else {
      b.onmouseenter = () => { if (!level) menuEl(1).hidden = true; };
      b.onclick = (ev) => { ev.stopPropagation(); closeMenu(); run(() => undoable(fn)); };
    }
    m.append(b);
  }

  m.hidden = false;
  if (!level) { menuEl(1).hidden = true; menuShield.hidden = false; }
  const x = Math.min(e.clientX || 20, innerWidth - m.offsetWidth - 4);
  const y = Math.min(e.clientY || 60, innerHeight - m.offsetHeight - 4);
  m.style.left = Math.max(4, x) + 'px';
  m.style.top = Math.max(4, y) + 'px';
  if (!level) menuAt = { x: Math.max(4, x), y: Math.max(4, y) };
  if (!header) {
    const first = m.querySelector('button');
    if (first) first.focus();
  }
}

// a small form in the menu's place (auto-reload): placed where the last menu was, a click
// beside it only closes it, clicks inside stay inside
let menuAt = { x: 20, y: 60 };
function openForm(node) {
  closeMenu();
  const m = menuEl(0);
  m.replaceChildren(node);
  m.classList.add('formhost');
  node.addEventListener('click', (e) => e.stopPropagation());
  m.hidden = false;
  menuShield.hidden = false;
  // measured at the left edge first, so its width is its own and not squeezed by where it was
  m.style.left = '0px';
  m.style.top = '0px';
  m.style.left = Math.max(4, Math.min(menuAt.x, innerWidth - m.offsetWidth - 4)) + 'px';
  m.style.top = Math.max(4, Math.min(menuAt.y, innerHeight - m.offsetHeight - 4)) + 'px';
}

function closeMenu() { menuEl(0).classList.remove('formhost'); menuEl(0).hidden = true; menuEl(1).hidden = true; menuShield.hidden = true; }
document.addEventListener('click', closeMenu);
// close when the person scrolls the list, but not when something inside the menu scrolls
// (the name field scrolls its own text when it is long and gets selected)
const insideMenu = (n) => !!(n && n.closest && n.closest('.menu'));
document.addEventListener('wheel', (e) => { if (!insideMenu(e.target)) closeMenu(); }, { passive: true, capture: true });
document.addEventListener('touchmove', (e) => { if (!insideMenu(e.target)) closeMenu(); }, { passive: true, capture: true });
window.addEventListener('blur', closeMenu);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeMenu();
    closeSheets();
    // what is picked lets go: tabs, or what a feature has picked (closed tabs, bookmarks)
    const own = callHooks('selection').find(Boolean);
    if (own) { own.clear(); render(); } else if (sel.size) { sel.clear(); render(); }
  }
  if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) { e.preventDefault(); setZoom(ui.zoom + 1); }
  if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); setZoom(ui.zoom - 1); }
  if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); setZoom(ZOOM_DEFAULT); }
});
