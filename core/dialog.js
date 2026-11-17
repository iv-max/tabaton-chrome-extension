// Questions the panel asks, in its own look: "Close Win 2 with 14 tabs?" and "Name for the new
// group". They take the place of the browser's confirm() and prompt() boxes, which look foreign,
// name the extension's address and freeze the panel while they are up.
//
//   await ask('Close this window?\n\nYou can bring it back.', { ok: 'Close', danger: true }) → true | false
//   await askText('New tab name', 'Old name') → the text, or null when cancelled
//   await ask('Move all 5 tabs…?', { ok: 'Merge', alt: 'Move as new group' }) → true | 'alt' | false
//
// The first line is the question, the lines after a blank one the small print. Enter answers yes,
// Esc and a click beside the box answer no. Used by the panel and by the Settings window.

let askBox = null;
let askDone = null;

function askBuild() {
  const back = el('div', 'sheet askback');
  back.id = 'ask';
  back.hidden = true;
  back.setAttribute('role', 'dialog');
  back.setAttribute('aria-modal', 'true');
  back.setAttribute('aria-labelledby', 'askTitle');
  const box = el('div', 'sheetbox askbox');
  const title = el('div', 'asktitle');
  title.id = 'askTitle';
  const more = el('div', 'askmore');
  const input = el('input', 'askinput');
  input.id = 'askInput';
  input.type = 'text';
  input.spellcheck = false;
  const row = el('div', 'askrow');
  const no = el('button', 'askno', tx('panel_cancel'));
  no.id = 'askNo';
  no.type = 'button';
  // a third answer, when a question has one: "Merge" or "Move as new group"
  const alt = el('button', 'askalt', '');
  alt.id = 'askAlt';
  alt.type = 'button';
  const yes = el('button', 'askyes', tx('panel_ok'));
  yes.id = 'askOk';
  yes.type = 'button';
  row.append(no, alt, yes);
  box.append(title, more, input, row);
  back.append(box);
  document.body.append(back);
  no.onclick = () => askEnd(false);
  yes.onclick = () => askEnd(true);
  alt.onclick = () => askEnd('alt');
  back.addEventListener('mousedown', (e) => { if (e.target === back) askEnd(false); });
  // the keys belong to the question while it is up: nothing under it hears them
  document.addEventListener('keydown', (e) => {
    if (back.hidden) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); askEnd(false); }
    else if (e.key === 'Enter' && document.activeElement !== no) { e.preventDefault(); askEnd(true); }
    else if (e.key === 'Tab') {
      // the focus stays inside the box
      const stops = [input, no, alt, yes].filter((n) => !n.hidden);
      const i = stops.indexOf(document.activeElement);
      e.preventDefault();
      stops[(i + (e.shiftKey ? stops.length - 1 : 1)) % stops.length].focus();
    }
  }, true);
  return { back, title, more, input, yes, no, alt };
}

function askEnd(yes) {
  if (!askBox || askBox.back.hidden) return;
  const withText = !askBox.input.hidden;
  askBox.back.hidden = true;
  const done = askDone;
  askDone = null;
  if (done) done(withText ? (yes ? askBox.input.value : null) : yes);
}

function askOpen(text, opts, value) {
  askBox ||= askBuild();
  // a question still up when the next one comes is answered no
  askEnd(false);
  if (typeof closeMenu === 'function') closeMenu();
  const [first, ...rest] = String(text).split('\n\n');
  askBox.title.textContent = first;
  askBox.more.textContent = rest.join('\n\n');
  askBox.more.hidden = !rest.length;
  askBox.input.hidden = value == null;
  askBox.input.value = value == null ? '' : value;
  askBox.yes.textContent = opts.ok || tx('panel_ok');
  askBox.yes.classList.toggle('danger', !!opts.danger);
  askBox.no.textContent = opts.cancel || tx('panel_cancel');
  askBox.alt.hidden = !opts.alt;
  askBox.alt.textContent = opts.alt || '';
  return new Promise((done) => {
    askDone = done;
    askBox.back.hidden = false;
    if (value == null) askBox.yes.focus(); else { askBox.input.focus(); askBox.input.select(); }
  });
}

const ask = (text, opts = {}) => askOpen(text, opts, null);
const askText = (label, value = '', opts = {}) => askOpen(label, opts, String(value));
