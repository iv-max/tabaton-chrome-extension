// small building blocks of the list: icons, buttons, chips, previews

function shortLabel(title) {
  const t = (title || '').trim();
  if (!t) return '–';
  const first = Array.from(t)[0];
  if (/\p{Extended_Pictographic}/u.test(first)) return first;
  return Array.from(t).slice(0, 2).join('').toUpperCase();
}

// the fold arrow: one drawn arrow, turned a quarter when open; it sits in a box as tall
// as the first line of the name, so it is always centred on that line
function chevron(open) {
  const s = el('span', 'chev' + (open ? ' open' : ''));
  s.innerHTML = '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M4.4 2.6 7.8 6 4.4 9.4" fill="none" ' +
    'stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  return s;
}

function soundIcon(title) {
  const s = el('span', 'sound', '🔊');
  s.title = title;
  s.setAttribute('aria-label', title);
  return s;
}

// a coloured pill with the first two letters (or the emoji) of a group's name
function groupChip(title, colorKey, tip) {
  const color = COLORS[colorKey] || COLORS.grey;
  const chip = el('span', 'chip' + (needsDarkText(color) ? ' dark' : ''), shortLabel(title));
  chip.style.background = color;
  chip.title = tip;
  return chip;
}

// the first few things inside a window: favicons for tabs, chips for groups
function previewBox(entries) {
  const box = el('span', 'preview');
  if (!settings.previews) return box;
  const limit = settings.previewCount;
  for (const e of entries.slice(0, limit)) {
    if (e.group) box.append(groupChip(e.group.title, e.group.color, e.group.title || tx('panel_no_name_paren')));
    else {
      const img = el('img');
      img.src = favicon(e.url);
      img.alt = '';
      img.title = e.title || e.url;
      box.append(img);
    }
  }
  if (entries.length > limit) box.append(el('span', 'meta', '+' + (entries.length - limit)));
  return box;
}

function favicon(url) {
  const u = new URL(chrome.runtime.getURL('/_favicon/'));
  u.searchParams.set('pageUrl', url || '');
  u.searchParams.set('size', '16');
  return u.toString();
}

const ICONS = {
  check: '<svg viewBox="0 0 16 16"><path d="M3.5 8.3 6.6 11.4 12.5 4.8" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  none: '',
  trash: '<svg viewBox="0 0 16 16"><path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.2a1 1 0 0 0 1 .8h3.6a1 1 0 0 0 1-.8l.7-8.2M6.7 7v4M9.3 7v4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  expand: '<svg viewBox="0 0 16 16"><path d="M8 1.5 5 4.5h6zM8 14.5l-3-3h6zM2 8h12" stroke="currentColor" stroke-width="1.5" fill="currentColor" stroke-linejoin="round"/></svg>',
  collapse: '<svg viewBox="0 0 16 16"><path d="M8 6.5 5 3.5h6zM8 9.5l-3 3h6zM2 8h12" stroke="currentColor" stroke-width="1.5" fill="currentColor" stroke-linejoin="round"/></svg>',
  // @feature colors
  gear: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  // @end
  duplicate: '<svg viewBox="0 0 16 16"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M10.5 3.5h-7a1 1 0 0 0-1 1v7" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>',
  // @feature reload
  autoreload: '<svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M12.8 2v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M8 5.6V8l1.6 1" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // @end
  reload: '<svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M12.8 2v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // @feature reload
  wipe: '<svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M12.8 2v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.6 7.2h4.8M6.4 7.2l.4 3.4h2.4l.4-3.4M7.2 7.2V6h1.6v1.2" fill="none" stroke="currentColor" stroke-width="1.1" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // @end
  // @feature reload
  nocache: '<svg viewBox="0 0 16 16"><path d="M13 8a5 5 0 1 1-1.6-3.7" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M12.8 2v3h-3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.3 6.3l3.4 3.4M9.7 6.3l-3.4 3.4" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>',
  // @end
  restore: '<svg viewBox="0 0 16 16"><rect x="2.5" y="3.5" width="11" height="9" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M8 10.5V6M8 6 6.2 7.8M8 6l1.8 1.8" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // a window with an arrow out of its corner: opens as a new window, at once
  newwin: '<svg viewBox="0 0 16 16"><path d="M8.5 3.5h-5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1v-5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><path d="M10 2.5h3.5V6M13.5 2.5 8.5 7.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  sleep: '<svg viewBox="0 0 16 16"><path d="M13 9.6A5.2 5.2 0 0 1 6.4 3a5.4 5.4 0 1 0 6.6 6.6z" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/></svg>',
  close: '<svg viewBox="0 0 16 16"><path d="M4.5 4.5l7 7M11.5 4.5l-7 7" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>',
  help: '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.3"/><path d="M6.3 6.4a1.8 1.8 0 1 1 2.5 1.6c-.5.2-.8.6-.8 1.1v.4" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/><circle cx="8" cy="11.3" r=".8" fill="currentColor"/></svg>',
  pin: '<svg viewBox="0 0 16 16"><path d="M6 2.5h4M6.8 2.5v4L4.5 9h7L9.2 6.5v-4M8 9v4.5" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // @feature splitView
  splitGrip: '<svg viewBox="0 0 16 16"><path d="M5.5 8V3.6a1 1 0 0 1 2 0V7.5M7.5 7V2.8a1 1 0 0 1 2 0V7.5M9.5 7.3V3.6a1 1 0 0 1 2 0v5.2c0 2.9-1.8 4.7-4.3 4.7-1.6 0-2.6-.7-3.5-2L2.4 9.2a1 1 0 0 1 1.6-1.2L5.5 9.6" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  splitSwap: '<svg viewBox="0 0 16 16"><path d="M2.5 5.5h10M10 3l2.5 2.5L10 8M13.5 10.5h-10M6 8l-2.5 2.5L6 13" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  // @end
  // @feature memory
  perf: '<svg viewBox="0 0 16 16"><path d="M2.5 11a5.5 5.5 0 1 1 11 0" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/><path d="M8 11l2.6-3.4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><circle cx="8" cy="11" r="1.1" fill="currentColor"/></svg>',
  // @end
};

// A text with {name} marks (the name of an ICONS entry) is shown with that icon in the line, so a
// text never carries its own copy of an icon: change ICONS.restore and every text follows
function iconText(node, text) {
  const parts = String(text).split(/\{(\w+)\}/);
  parts.forEach((part, k) => {
    if (k % 2 === 0) { if (part) node.append(part); return; }
    if (!ICONS[part]) { node.append('{' + part + '}'); return; }
    const mark = document.createElement('span');
    mark.className = 'txicon';
    mark.innerHTML = ICONS[part];
    node.append(mark);
  });
  return node;
}

// a text button (+, ⋯, ●); the handler gets the click event
function textBtn(cls, label, title, onClick) {
  const b = el('button', cls, label);
  b.title = title;
  b.setAttribute('aria-label', title);
  b.onclick = (e) => { e.stopPropagation(); onClick(e); };
  return b;
}

function iconBtn(name, title, onClick) {
  const b = el('button', 'act ico');
  b.dataset.act = name;
  b.innerHTML = ICONS[name];
  b.title = title;
  b.setAttribute('aria-label', title);
  b.onclick = (e) => { e.stopPropagation(); run(() => undoable(onClick)); };
  return b;
}
