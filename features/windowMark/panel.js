// Window colour and number, the panel's part: in each window's header the number of "Win 3" is a
// round mark in the window's colour (the same mark sits on the toolbar icon, bg.js; a window with
// a name of its own has the mark after its name). The window you clicked last in Chrome opens in
// the list and is drawn in full: its colour stronger and a faint shadow, no outline; the others
// fade a little, as windows do on a Mac. Nothing folds by itself. The colour is changed in the
// window's menu.

let wmMarksNow = {};
let wmKey = '';
let wmFocus = null;

// the colours of windows that are not open (Recently closed, snapshots): { wuid: colour }
let wmWuidColors = {};
async function wmLoad(next) {
  try {
    [wmMarksNow, wmWuidColors] = await Promise.all([send({ type: 'windowMarks', next }), send({ type: 'wuidColors' })]);
    wmMarksNow = wmMarksNow || {};
    wmWuidColors = wmWuidColors || {};
  } catch (e) { return; }
  render();
}
hook('refreshed', () => {
  const key = data.windows.map((w) => w.id + ':' + w.num).join(',') + '|' + Object.keys(data.winNums || {}).join(',');
  if (key !== wmKey) { wmKey = key; wmLoad(); }
});

// "Win 4": the mark takes the place of the number, wherever the language puts it
function wmMarkName(at, num, dot) {
  const [before, after = ''] = tx('panel_win_n', '⁣').split('⁣');
  at.replaceChildren(before, dot, after);
}

// 1.5.62: a window that is not open (Recently closed, a snapshot of it) shows the number and
// colour it had, and keeps them while it is anywhere; its frame takes the colour, as a group's
hook('closedWinHead', (wuid, head, box) => {
  const num = (data.winNums || {})[wuid];
  const color = wmWuidColors[wuid];
  if (!num || !color) return;
  box.classList.add('wmc');
  box.style.setProperty('--wc', color);
  const at = head.querySelector('.name .wn');
  if (!at) return;
  const dot = el('span', 'wmdot', String(num));
  dot.setAttribute('aria-hidden', 'true');
  if (at.textContent !== tx('panel_win_n', num)) { at.append(' ', dot); return; }
  at.setAttribute('aria-label', at.textContent);
  wmMarkName(at, num, dot);
});

// the window drawn in full: the one clicked last, else the panel's own
const wmFocused = () => (wmFocus != null && data.windows.some((x) => x.id === wmFocus) ? wmFocus : data.currentWindowId);

hook('winHead', (w, head, box) => {
  const m = wmMarksNow[w.id];
  // one window needs no way to be told from the others
  if (!m || data.windows.length < 2) return;
  box.classList.add('wm');
  box.style.setProperty('--wc', m.color);
  box.classList.toggle('focus', w.id === wmFocused());
  const dot = el('span', 'wmdot', String(w.num));
  dot.setAttribute('aria-hidden', 'true');
  const name = head.querySelector('.name');
  if (!name) return;
  const at = name.querySelector('.ti') || name;
  if (w.label) { at.append(' ', dot); return; }
  wmMarkName(at, w.num, dot);
  name.setAttribute('aria-label', windowName(w));
});

// Settings › Active window style (colors.js works the colours out)
hook('style', (root) => putVars(root, activeWindowVars(colorsNow(), isDark())));

hook('winMenu', (w) => (data.windows.length > 1 ? [[tx('winmark_change_colour'), () => wmLoad(w.id)]] : []));

// only the look of the boxes changes: nothing is drawn again, so a drag that starts as the
// window gets the focus goes on undisturbed
function wmShowFocus() {
  const id = wmFocused();
  for (const b of $('list').querySelectorAll('.winbox.wm')) b.classList.toggle('focus', Number(b.dataset.win) === id);
}

// a click in another window of Chrome: it opens here (if it was folded) and is drawn in full.
// Nothing folds again, and coming back to the panel's own window moves nothing in the list.
// (The list may not know a window that has just opened: it waits.)
let wmWant = null;
function wmTryFocus() {
  if (wmWant == null || !data) return;
  const id = wmWant;
  if (id === wmFocus) { wmWant = null; return; }
  if (!data.windows.some((x) => x.id === id)) return;
  wmWant = null;
  wmFocus = id;
  if (data.windows.length < 2) return;
  if (id === data.currentWindowId || ui.expanded.has('w:' + id)) { wmShowFocus(); return; }
  ui.expanded.add('w:' + id);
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
