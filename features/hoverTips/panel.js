// Tips on hover: Show tips (the ⋯ menu) turns the panel's own tooltips into tips of their own,
// right where the pointer is.
//
// The pointer rests on something: a moment later a small tip shows by the pointer, what the thing
// is (for a tab its name and address). Where there is more to tell, an outline runs round the
// small tip (about a second, as round the magnifier held down), and then the longer tip opens in
// its place: what it does, how to drag it. The pointer may go onto it, to read it or scroll it;
// it goes as soon as the pointer leaves, as a tooltip does. Nothing to close.
// "Auto 1 sec tip", next to Show tips on the same line, unticked: the small tip shows, and the
// longer one opens only with a press on the small tip's text or on its Tip button.
// Show tips unticked: none of this; Chrome's own tooltips are back.
//
// The small text is the thing's own tooltip (its title), which is put aside while the pointer is
// on it, so Chrome's tooltip does not show too. The longer text: HT_TIPS below (the first that
// matches), else the explanation a control of the sound view carries (data-hint). A feature left
// out of a build takes its lines with it. Light: nothing runs until the pointer rests, one tip at
// a time, the outline is one CSS animation.
//
// It plugs into the core through hook('tipsItem') (its line in the ⋯ menu, in place of the old
// sheet of tips).

const HT_SMALL_MS = 600;
const HT_RING_MS = 1000;
// 1.5.59: the zone where a tip shown stays: the thing, the tip, and a narrow way from the spot
// where the tip came to the tip, each with this much more round it; out of it the tip goes at
// once (no more waiting 0.6 s; before, one box round the thing and the tip together took in a
// whole window header's width and the window below it)
const HT_ZONE_PX = 6;
const HT_WAY_PX = 24;

// the longer tips: [selector, () => texts], the first that matches the thing under the pointer
const HT_TIPS = [
  ['.tab .act[data-act=close]', () => [tx('tips_close_tab')]],
  ['.whead .act[data-act=close]', () => [tx('tips_close_window')]],
  ['.ghead .act[data-act=close]', () => [tx('tips_close_group')]],
  ['.act[data-act=sleep]', () => [tx('panel_the_moon_puts_tabs_to_sleep')]],
  ['#contentBtn, #scopeBtn', () => [tx('panel_the_content_button_also_searches_the')]],
  // @feature favorites
  ['.favbtn', () => [tx('favorites_tip_star')]],
  // @end
  // @feature snapshots
  ['.snphead, .snpbox > .whead, .snpitem > .whead', () => [tx('snap_tip_more')]],
  // @end
  // @feature bookmarks
  ['#bmBtn', () => [tx('bookmarks_b_next_to_the_text_size')]],
  // @end
  // @feature zoom
  ['#zoomBtn', () => [tx('zoom_the_magnifier_shows_each_tabs_own')]],
  // @end
  // @feature reload
  ['.arl', () => [tx('reload_auto_reload_a_tabs_menu_reloads')]],
  // @end
  // @feature memory
  ['#perfBtn', () => [tx('memory_the_line_at_the_very_bottom')]],
  ['#stats', () => [tx('memory_counters_read_tabs_groups_memory_16t')]],
  // @end
  // @feature playingTabs
  ['#soundBtn', () => [tx('sound_shows_only_tabs_that_play_sound')]],
  ['.sndfull', () => [tx('sound_the_four_corners_left_of_play')]],
  ['.sndx', () => [tx('tips_close_tab')]],
  // @end
  // @feature playingTabsPlus
  ['.sndducker > .sndcheck:first-child, .sndduck', () => [tx('soundplus_tip_ducker')]],
  ['.sndsolo', () => [tx('soundplus_s_next_to_play_is_solo')]],
  ['.sndautobox, #sndAutoAll', () => [tx('soundplus_tip_autopause')]],
  // @end
  // @feature videoPeek
  ['.sndpeek', () => [tx('videopeek_tip_more')]],
  // @end
  // @feature soundGlobal
  ['#sndDefault', () => [tx('soundglobal_default_hint')]],
  ['#sndBypass', () => [tx('soundglobal_bypass_hint')]],
  // @end
  // @feature audioRouting
  ['.sndbypass', () => [tx('routing_bypass_on_by_default_sends_a')]],
  // @end
  // @feature splitView
  ['.splitrow', () => [tx('split_two_tabs_chrome_shows_side_by')]],
  // @end
  ['#list .tab[data-tid]', () => [tx('tips_tab'),
    // @feature splitView
    tx('tips_tab_split'),
    // @end
    tx('panel_drag_tabs_onto_the_middle_of')]],
  ['.ghead:not(.closed)', () => [tx('panel_drag_a_group_into_an_open'), tx('panel_drag_a_group_onto_the_top'), tx('panel_while_dragging_hold_over_a_folded')]],
  ['.whead', () => [tx('panel_drag_a_whole_window_by_its'), tx('panel_while_dragging_hold_over_a_folded')]]
];

// anchor: the thing the tip is about · stripped: elements whose tooltip is put aside meanwhile
const HT = { box: null, anchor: null, timer: 0, ring: 0, x: 0, y: 0, px: 0, py: 0, more: [], open: false,
  stripped: [], watch: null, off: false };

const htOn = () => settings.showTips !== false;
const htMoreOf = (n) => {
  for (const [sel, texts] of HT_TIPS) if (n.matches(sel)) return texts().filter(Boolean);
  return n.dataset.hint ? [n.dataset.hint] : [];
};
const htTitleOf = (n) => (n.dataset.httitle != null ? n.dataset.httitle : n.getAttribute('title')) || '';

// the thing under the pointer that has something to tell: its own tooltip, or a longer tip
function htAnchorOf(target) {
  if (!target || !target.closest || target.closest('.menu, .sheet, .httip, .irlayer')) return null;
  for (let n = target; n && n !== document.body; n = n.parentElement) {
    if (!(n instanceof HTMLElement)) continue;
    if (htTitleOf(n) || HT_TIPS.some(([sel]) => n.matches(sel)) || n.dataset.hint) return n;
  }
  return null;
}

// Chrome's own tooltips put aside, the thing's and those round it (the innermost would show).
// Meanwhile .title still reads (and writes) the text, so code that reads a button's title as it
// is pressed gets it as before.
const HT_TITLE = { configurable: true, get() { return this.dataset.httitle != null ? this.dataset.httitle : ''; },
  set(v) { this.dataset.httitle = String(v); if (this === HT.anchor && HT.box && !HT.box.hidden && !HT.open) htFill(); } };
function htStrip(from) {
  htUnstrip();
  for (let n = from; n && n !== document.body; n = n.parentElement) {
    if (!(n instanceof HTMLElement) || !n.hasAttribute('title')) continue;
    n.dataset.httitle = n.getAttribute('title');
    n.removeAttribute('title');
    Object.defineProperty(n, 'title', HT_TITLE);
    HT.stripped.push(n);
  }
  // a tooltip written again meanwhile (the memory of a tab, every few seconds) is put aside too
  if (HT.stripped.length) {
    HT.watch = new MutationObserver((list) => {
      for (const m of list) {
        const n = m.target;
        if (!n.hasAttribute('title')) continue;
        const v = n.getAttribute('title');
        n.removeAttribute('title');
        n.title = v;
      }
    });
    for (const n of HT.stripped) HT.watch.observe(n, { attributes: true, attributeFilter: ['title'] });
  }
}
function htUnstrip() {
  if (HT.watch) { HT.watch.disconnect(); HT.watch = null; }
  for (const n of HT.stripped) {
    const v = n.dataset.httitle;
    delete n.title;
    if (v != null && !n.hasAttribute('title')) n.setAttribute('title', v);
    delete n.dataset.httitle;
  }
  HT.stripped = [];
}

function htSmallText(n) {
  const own = htTitleOf(n);
  if (own) return own;
  const name = n.querySelector('.name, .tname');
  const text = ((name || n).textContent || '').replace(/\s+/g, ' ').trim();
  return text.length > 80 ? text.slice(0, 78) + '…' : text || n.getAttribute('aria-label') || '';
}

// ---- the tip itself ----

function htBox() {
  if (!HT.box) {
    HT.box = el('div', 'httip');
    HT.box.setAttribute('role', 'tooltip');
    HT.box.hidden = true;
    HT.box.addEventListener('pointerleave', (e) => {
      if (HT.anchor && HT.anchor.isConnected && HT.anchor.contains(e.relatedTarget)) return;
      if (!htInZone(e.clientX, e.clientY)) htLeaveNow();
    });
    document.body.append(HT.box);
  }
  return HT.box;
}

function htFill() {
  const box = htBox();
  const small = el('div', 'htsmall', htSmallText(HT.anchor));
  box.replaceChildren(small);
  if (HT.open) {
    // each line of a text is a paragraph of its own, set apart as the text is from the bold line
    for (const p of HT.more) for (const line of p.split('\n')) {
      const t = line.trim();
      // a line that starts with ** is set in bold (a note, such as a disclaimer)
      if (t) box.append(iconText(el('div', t.startsWith('**') ? 'htmore htbold' : 'htmore'), t.replace(/^\*\*\s*/, '')));
    }
  } else if (HT.more.length && settings.autoTip === false) {
    // the longer tip with a press: on the small text, or on Tip
    const b = el('button', 'htbtn', tx('tips_tip'));
    b.type = 'button';
    box.append(b);
    box.onclick = (e) => { e.stopPropagation(); htExpand(); };
  } else box.onclick = null;
}

function htPlace() {
  const box = HT.box;
  // measured at the left edge first: placed near the right edge, the box would be squeezed into
  // the little room left there (a column of words) and stay that narrow once moved
  box.style.left = box.style.top = '0px';
  const w = box.offsetWidth, h = box.offsetHeight;
  const W = document.documentElement.clientWidth, H = innerHeight;
  let x = HT.x + 12, y = HT.y + 14;
  if (x + w > W - 6) x = Math.max(6, W - 6 - w);
  if (y + h > H - 6) y = HT.y - 10 - h;
  if (y < 6) y = Math.max(6, Math.min(H - 6 - h, HT.y + 14));
  box.style.left = x + 'px';
  box.style.top = y + 'px';
}

function htShow() {
  if (!HT.anchor || !HT.anchor.isConnected || HT.off) return;
  HT.more = htMoreOf(HT.anchor);
  HT.open = false;
  htFill();
  const box = HT.box;
  if (!box.firstChild.textContent && !HT.more.length) return;
  box.classList.remove('open');
  box.classList.toggle('press', HT.more.length > 0 && settings.autoTip === false);
  box.hidden = false;
  htPlace();
  if (HT.more.length && settings.autoTip !== false) {
    // the outline runs round it, then the longer tip opens
    springRing(box, 0);
    const ring = box.querySelector(':scope > .springring');
    if (ring) ring.style.setProperty('--spring-ms', HT_RING_MS + 'ms');
    HT.ring = setTimeout(htExpand, HT_RING_MS);
  }
}

function htExpand() {
  clearTimeout(HT.ring);
  if (!HT.box || HT.box.hidden || !HT.more.length) return;
  springOff(HT.box);
  HT.open = true;
  htFill();
  HT.box.classList.add('open');
  HT.box.classList.remove('press');
  htPlace();
}

function htHide() {
  clearTimeout(HT.timer);
  clearTimeout(HT.ring);
  if (HT.box) { springOff(HT.box); HT.box.hidden = true; HT.box.classList.remove('open', 'press'); }
  HT.open = false;
  htUnstrip();
  HT.anchor = null;
}

// ---- following the pointer ----

document.addEventListener('pointerover', (e) => {
  if (!htOn() || HT.off || e.pointerType === 'touch') return;
  if (HT.box && HT.box.contains(e.target)) return;
  const a = htAnchorOf(e.target);
  if (a === HT.anchor) return;
  // left the thing while its tip shows: on the way to the tip (in its zone) it stays, out of the
  // zone it goes now and the thing under the pointer gets its own tip
  if (HT.anchor && HT.box && !HT.box.hidden) {
    if (!htInZone(e.clientX, e.clientY)) htLeaveNow();
    return;
  }
  htHide();
  htBegin(e.target, e.clientX, e.clientY);
}, true);
function htLeaveNow() {
  htHide();
  const under = document.elementFromPoint(HT.px, HT.py);
  if (under && !(HT.box && HT.box.contains(under))) htBegin(under, HT.px, HT.py);
}
// is the pointer on the thing, on its tip, or on the narrow way between (from the spot where the
// tip came, HT.x / HT.y, to the tip's near corner)?
function htInZone(x, y) {
  if (!HT.anchor || !HT.anchor.isConnected || !HT.box) return false;
  const z = HT_ZONE_PX;
  const inRect = (r) => x >= r.left - z && x <= r.right + z && y >= r.top - z && y <= r.bottom + z;
  const a = HT.anchor.getBoundingClientRect(), b = HT.box.getBoundingClientRect();
  if (inRect(a) || inRect(b)) return true;
  const top = b.top >= HT.y ? HT.y : b.bottom, bottom = b.top >= HT.y ? b.top : HT.y;
  return x >= Math.min(HT.x, b.left) - z && x <= Math.max(HT.x, b.left) + HT_WAY_PX && y >= top - z && y <= bottom + z;
}
function htBegin(target, x, y) {
  const a = htAnchorOf(target);
  if (!a || HT.off) return;
  HT.anchor = a;
  HT.x = x;
  HT.y = y;
  htStrip(target);
  HT.timer = setTimeout(htShow, HT_SMALL_MS);
}
document.addEventListener('pointermove', (e) => {
  HT.px = e.clientX;
  HT.py = e.clientY;
  // a tip shown: out of its zone, it goes now
  if (HT.anchor && HT.box && !HT.box.hidden && !HT.box.contains(e.target) && !htInZone(e.clientX, e.clientY)) {
    htLeaveNow();
    return;
  }
  if (!HT.anchor || (HT.box && !HT.box.hidden)) return;
  HT.x = e.clientX;
  HT.y = e.clientY;
}, { passive: true, capture: true });
// a press, a key, the wheel, a drag or the panel left: the tip goes (a press on the tip itself
// stays there)
document.addEventListener('pointerdown', (e) => { if (HT.anchor && !(HT.box && HT.box.contains(e.target))) htHide(); }, true);
document.addEventListener('keydown', () => { if (HT.anchor) htHide(); }, true);
document.addEventListener('wheel', (e) => { if (HT.anchor && !(HT.box && HT.box.contains(e.target))) htHide(); }, { passive: true, capture: true });
document.addEventListener('dragstart', () => { HT.off = true; htHide(); }, true);
document.addEventListener('dragend', () => { HT.off = false; }, true);
document.documentElement.addEventListener('pointerleave', () => { if (HT.anchor) htHide(); });
addEventListener('blur', () => { if (HT.anchor) htHide(); });
// the list drawn again under the pointer: the same thing, drawn anew, keeps its tip (read on the
// pointer's spot); a thing that is gone takes its tip with it
hook('rendered', () => {
  if (!HT.anchor || HT.anchor.isConnected) return;
  if (HT.box && !HT.box.hidden && HT.box.matches(':hover')) return;
  const under = document.elementFromPoint(HT.px, HT.py);
  const a = htAnchorOf(under);
  const was = HT.anchor;
  if (!a || a.className !== was.className || htTitleOf(a) !== htTitleOf(was)) { htHide(); return; }
  HT.stripped = HT.stripped.filter((n) => n.isConnected);
  HT.anchor = a;
  htStrip(under);
});

// ---- its line in the ⋯ menu: Show tips (with the question mark) and, on the same line, Auto 1 sec tip ----

async function htSet(patch) {
  const { settings: saved } = await chrome.storage.local.get('settings');
  settings = { ...settings, ...patch };
  await chrome.storage.local.set({ settings: { ...(saved || {}), ...patch } });
}

function htMenuRow() {
  const row = el('div', 'htrow');
  row.setAttribute('role', 'none');
  const mi = el('span', 'mi');
  mi.innerHTML = ICONS.help || '';
  const check = (text, on, cls) => {
    const l = el('label', 'htcheck' + (cls ? ' ' + cls : ''));
    const c = el('input');
    c.type = 'checkbox';
    c.checked = on;
    l.append(c, el('span', null, text));
    return { l, c };
  };
  const tips = check(tx('panel_show_tips'), htOn());
  const auto = check(tx('tips_auto_1_sec_tip'), settings.autoTip !== false, 'htauto');
  const paint = () => { auto.c.disabled = !tips.c.checked; auto.l.classList.toggle('off', !tips.c.checked); };
  paint();
  tips.c.onchange = () => { paint(); if (!tips.c.checked) htHide(); run(() => htSet({ showTips: tips.c.checked })); };
  auto.c.onchange = () => run(() => htSet({ autoTip: auto.c.checked }));
  tips.l.prepend(mi);
  row.append(tips.l, auto.l);
  // a press here ticks a box and leaves the menu open
  row.addEventListener('click', (e) => e.stopPropagation());
  return row;
}
hook('tipsItem', htMenuRow);
