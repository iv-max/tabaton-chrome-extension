// Playing Tabs Plus: solo, the ducker and what Settings › Sound menu adds to the sound view.
//
// S next to a tab's play button is Solo: every other playing tab pauses (several S keep them all
// playing). The ducker makes the other tabs quieter while its tab plays; its tab wears a duck.
// The view's own row gets the crossed duck (remove every ducker) and the crossed S (take every S
// off). Settings › Sound menu: Show time always, Always show (the player's buttons, Volume,
// Ducker under a folded tab) and the colour of the ♪ button and the view.
//
// Neither needs a tab's sound to be captured; the background does the work (playingTabsPlus/bg.js).
// Everything here plugs into Playing Tabs through soundHook() and hook().

// a rubber duck seen from the side: body, head, beak, eye
const DUCK_SHAPES = '<path d="M1.6 8.1c1 .6 2.1.7 3.3.6 1.1-.1 2.2-.6 3.6-.6 1.5 0 2.6.4 3.6.1.8-.3 1.3-.8 1.6-1.5' +
  '.7.9 1 1.9 1 2.9 0 2.4-2.5 4-6.3 4C4 13.6 1.6 12 1.6 9.4z" fill="currentColor"/>' +
  '<circle cx="10.3" cy="5" r="2.6" fill="currentColor"/><path d="M12.5 4.2 15.3 5l-2.8 1z" fill="currentColor"/>' +
  '<circle cx="10.9" cy="4.3" r=".55" fill="var(--bg)"/>';
const ICON_DUCK = `<svg viewBox="0 0 16 16" aria-hidden="true">${DUCK_SHAPES}</svg>`;

Object.assign(HINTS, {
  solo: 'Solo: only the tabs with S on keep playing, every other tab is paused. Take the last S off and they play again.',
  ducker: 'Ducker: while this tab plays, every other tab gets quieter. Several duckers dim the others but not each other.',
  dim: 'How quiet the other tabs get while a ducker plays: 9 barely quieter, 0 silent.',
  duckOff: 'Remove every ducker.',
  soloOff: 'Take every S off: the tabs Solo paused play again.'
});

// ---- a tab's row: the duck after its name, S after its play button ----

soundHook('rowMarks', (t, st) => {
  if (!st.ducker) return null;
  const d = el('span', 'sndduck');
  d.innerHTML = ICON_DUCK;
  d.title = 'Ducker: other tabs get quieter while this one plays';
  return d;
});

soundHook('rowButtons', (t) => {
  const inSolo = sound.state.solo.includes(t.id);
  const solo = hinted(el('button', 'sndsolo' + (inSolo ? ' on' : ''), 'S'), 'solo');
  solo.type = 'button';
  solo.setAttribute('aria-pressed', String(inSolo));
  solo.setAttribute('aria-label', 'Solo');
  solo.title = inSolo ? 'Solo is on: take it off' : 'Solo: pause every other tab';
  solo.onclick = (e) => {
    e.stopPropagation();
    sound.state.solo = inSolo ? sound.state.solo.filter((x) => x !== t.id) : [...sound.state.solo, t.id];
    render();
    run(() => send({ type: 'audioSolo', tabId: t.id, on: !inSolo }));
  };
  return solo;
});

// ---- the ducker: it works on Bypass too (it needs no capture); all on one line ----

function duckerRow(t, st) {
  const dRow = hinted(el('div', 'opt sndducker'), 'ducker');
  const { label: dl, box: dc } = soundCheck('Ducker', st.ducker, ICON_DUCK);
  dc.onchange = () => tweak(t.id, { ducker: dc.checked }, true);
  const dim = range(0, 9, 1, st.dim);
  const dimVal = el('span', 'num dimval', String(st.dim));
  dim.disabled = !st.ducker;
  dim.oninput = () => { dimVal.textContent = dim.value; tweak(t.id, { dim: Number(dim.value) }); };
  const dimLabel = hinted(el('span', 'snddimlabel', 'Dim others to'), 'dim');
  dim.dataset.hint = HINTS.dim;
  dRow.append(dl, dimLabel, dim, dimVal);
  return dRow;
}
soundHook('controls', duckerRow);

// a folded tab: the rows chosen in Settings › Sound menu › Always show, under its progress line
function soundQuick(t, st) {
  const f = sound.found[t.id] || {};
  const box = el('div', 'sndctl sndquick');
  if (settings.soundShowPlayer !== false && f.media && f.info) box.append(playerRow(t));
  if (settings.soundShowVolume !== false && (f.media || !(st.bypass || sound.state.bypassAll))) box.append(volumeRow(t, st));
  if (settings.soundShowDucker) box.append(duckerRow(t, st));
  return box.childElementCount ? box : null;
}
soundHook('folded', soundQuick);

// ---- the crossed duck and the crossed S on the view's own row ----

$('sndDuckOff').onclick = () => run(() => send({ type: 'audioDuckReset' }));
$('sndSoloOff').onclick = () => { sound.state.solo = []; render(); run(() => send({ type: 'audioSoloOff' })); };
soundTopHint('sndDuckOff', 'duckOff');
soundTopHint('sndSoloOff', 'soloOff');
soundHook('paint', () => { $('sndSoloOff').disabled = !sound.state.solo.length; });
// a tab on solo counts as changed: the ♪ button pulses
soundHook('changed', () => sound.state.solo.some((id) => !data || data.tabById[id]));

// the sound view's colour (Settings › Sound menu) and the time always in sight; after Playing
// Tabs' own colour, so this one wins
hook('style', (root) => {
  const sc = /^#[0-9a-f]{6}$/i.test(settings.soundColor || '') ? settings.soundColor : DEFAULT_SETTINGS.soundColor;
  root.setProperty('--sound', sc);
  root.setProperty('--sound-bg', fade(sc, 0.14));
  document.body.classList.toggle('timealways', !!settings.showTime);
});
