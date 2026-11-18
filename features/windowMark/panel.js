// Window colour and number, the panel's part: a round mark with the window's number in its
// colour in each window's header (the same mark is drawn on the toolbar icon, bg.js), the window
// you clicked last opens in the list and is the one drawn in full colour with a faint shadow
// (the others fade a little, as windows do on a Mac). The colour is changed in the window's menu.

let wmMarksNow = {};
let wmKey = '';
let wmFocus = null;
const wmAuto = new Set(); // windows that opened by themselves when focused: they fold again after

async function wmLoad(next) {
  try { wmMarksNow = await send({ type: 'windowMarks', next }) || {}; } catch (e) { return; }
  render();
}
hook('refreshed', () => {
  const key = data.windows.map((w) => w.id).join(',');
  if (key !== wmKey) { wmKey = key; wmLoad(); }
});

hook('winHead', (w, head, box) => {
  const m = wmMarksNow[w.id];
  // one window needs no way to be told from the others
  if (!m || data.windows.length < 2) return;
  box.classList.add('wm');
  box.style.setProperty('--wc', m.color);
  box.classList.toggle('focus', w.id === (wmFocus != null && data.windows.some((x) => x.id === wmFocus) ? wmFocus : data.currentWindowId));
  const dot = el('span', 'wmdot', String(w.num));
  dot.setAttribute('aria-hidden', 'true');
  const name = head.querySelector('.name');
  if (name) name.prepend(dot);
});

hook('winMenu', (w) => (data.windows.length > 1 ? [[tx('winmark_change_colour'), () => wmLoad(w.id)]] : []));

// a click in another window of Chrome: it opens here, drawn in full; the one that opened by
// itself before folds again. (The list may not know a window that has just opened: it waits.)
let wmWant = null;
function wmTryFocus() {
  if (wmWant == null || !data) return;
  const id = wmWant;
  if (id === wmFocus) { wmWant = null; return; }
  if (!data.windows.some((x) => x.id === id)) return;
  wmWant = null;
  const prev = wmFocus;
  wmFocus = id;
  if (data.windows.length < 2) return;
  if (!ui.expanded.has('w:' + id)) { ui.expanded.add('w:' + id); wmAuto.add(id); }
  if (prev != null && prev !== id && wmAuto.has(prev) && prev !== data.currentWindowId) {
    ui.expanded.delete('w:' + prev);
    wmAuto.delete(prev);
  }
  render();
  const box = $('list').querySelector(`.winbox[data-win="${id}"]`);
  if (box) box.scrollIntoView({ block: 'nearest' });
}
chrome.windows.onFocusChanged.addListener((id) => {
  if (id === chrome.windows.WINDOW_ID_NONE) return;
  wmWant = id;
  wmTryFocus();
});
hook('refreshed', wmTryFocus);
