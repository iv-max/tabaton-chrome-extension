// Playing Tabs Plus: solo, the ducker, Autopause and what Settings › Sound menu adds to the sound view.
//
// S next to a tab's play button is Solo: every other playing tab pauses (several S keep them all
// playing). The ducker makes the other tabs quieter while its tab plays; its tab wears a duck.
// Autopause (for one tab, or the globe for every tab): a tab that starts playing pauses the others,
// and when it stops they play again. The globe is the same as AutoPause ticked on every tab: while
// it is on every tab's box shows ticked (and waits); each tab's own tick is kept under it and is
// there again once the globe is off. Held down for two seconds, the globe clears every tab's own
// tick, and only the globe is left.
// The view's own row gets the crossed duck (Reset Ducker) and the crossed S (Remove Solo, every S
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

// the pause sign and a globe: Autopause for one tab, and for every tab
const ICON_AUTO = '<svg viewBox="2.5 0 11 16" aria-hidden="true"><path d="M4.5 3h2.6v10H4.5zM8.9 3h2.6v10H8.9z" fill="currentColor"/></svg>';
const ICON_GLOBE = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.9" fill="none" stroke="currentColor" stroke-width="1.3"/>' +
  '<ellipse cx="8" cy="8" rx="2.5" ry="5.9" fill="none" stroke="currentColor" stroke-width="1.2"/><path d="M2.3 6h11.4M2.3 10h11.4" stroke="currentColor" stroke-width="1.1"/></svg>';

Object.assign(HINTS, {
  autopause: tx('soundplus_autopause_when_this_tab_starts'),
  autoAll: tx('soundplus_autopause_for_every_tab'),
  solo: tx('soundplus_solo_only_the_tabs_with_s'),
  ducker: tx('soundplus_ducker_while_this_tab_plays_every'),
  dim: tx('soundplus_how_quiet_the_other_tabs_get'),
  duckOff: tx('soundplus_reset_ducker'),
  soloOff: tx('soundplus_remove_solo_hint')
});

// ---- a tab's row: the duck after its name, S after its play button ----

soundHook('rowMarks', (t, st) => {
  const marks = [];
  if (st.autopause) {
    const a = el('span', 'sndauto');
    a.innerHTML = ICON_AUTO;
    a.title = tx('soundplus_autopause_other_tabs_pause_while');
    marks.push(a);
  }
  if (st.ducker) {
    const d = el('span', 'sndduck');
    d.innerHTML = ICON_DUCK;
    d.title = tx('soundplus_ducker_other_tabs_get_quieter_while');
    marks.push(d);
  }
  return marks;
});

soundHook('rowButtons', (t) => {
  const inSolo = sound.state.solo.includes(t.id);
  const solo = hinted(el('button', 'sndsolo' + (inSolo ? ' on' : ''), tx('soundplus_s')), 'solo');
  solo.type = 'button';
  solo.setAttribute('aria-pressed', String(inSolo));
  solo.setAttribute('aria-label', tx('soundplus_solo'));
  solo.title = inSolo ? tx('soundplus_solo_is_on_take_it_off') : tx('soundplus_solo_pause_every_other_tab');
  const setSolo = async (on) => {
    sound.state.solo = on ? [...new Set([...sound.state.solo, t.id])] : sound.state.solo.filter((x) => x !== t.id);
    render();
    await send({ type: 'audioSolo', tabId: t.id, on });
  };
  solo.onclick = (e) => {
    e.stopPropagation();
    run(() => setSolo(!inSolo));
    soundUndo(inSolo ? tx('soundplus_undo_solo_on') : tx('soundplus_undo_solo_off'), inSolo ? tx('soundplus_undo_solo_off') : tx('soundplus_undo_solo_on'),
      () => setSolo(inSolo), () => setSolo(!inSolo));
  };
  return solo;
});

// ---- the ducker: it works on Bypass too (it needs no capture); all on one line ----

// a box ticked or unticked on a tab (Ducker, Autopause), with its step back
function tickStep(t, key, on, name) {
  tweak(t.id, { [key]: on }, true);
  soundUndo(name, name, async () => tweak(t.id, { [key]: !on }, true), async () => tweak(t.id, { [key]: on }, true));
}

// "Dim others to" with its short slider (1 much quieter … 9 barely), then Autopause, then Ducker
function duckerRow(t, st) {
  const dRow = hinted(el('div', 'opt sndducker'), 'ducker');
  const { label: dl, box: dc } = soundCheck(tx('soundplus_ducker'), st.ducker, ICON_DUCK);
  // "Dim others to" and its slider show only while Ducker is ticked
  const dimShow = (on) => { for (const n of [dimLabel, dim, dimVal]) n.hidden = !on; dim.disabled = !on; };
  dc.onchange = () => { dimShow(dc.checked); tickStep(t, 'ducker', dc.checked, tx('soundplus_ducker')); };
  const level = Math.max(1, Math.min(9, st.dim));
  const dim = range(1, 9, 1, level);
  const dimVal = el('span', 'num dimval', String(level));
  dim.disabled = !st.ducker;
  dim.oninput = () => { dimVal.textContent = dim.value; tweak(t.id, { dim: Number(dim.value) }); };
  dim.classList.add('snddim');
  const dimLabel = hinted(el('span', 'snddimlabel', tx('soundplus_dim_others_to')), 'dim');
  dim.dataset.hint = HINTS.dim;
  // "Auto" and the pause sign after it; with AutoPause for every tab (the globe) it is ticked here
  // too and waits, the tab's own tick kept under it
  const every = !!settings.autoPause;
  const { label: al, box: ac } = soundCheck(tx('soundplus_auto'), every || !!st.autopause);
  al.classList.add('sndautobox');
  al.setAttribute('aria-label', tx('soundplus_autopause'));
  al.title = tx('soundplus_autopause');
  const ai = el('span', 'sndicon sndpause'); ai.innerHTML = ICON_AUTO; al.append(ai);
  hinted(al, 'autopause');
  if (every) { ac.disabled = true; al.classList.add('every'); al.title = tx('soundplus_auto_on_for_every_tab'); }
  ac.onchange = () => tickStep(t, 'autopause', ac.checked, tx('soundplus_autopause'));
  hinted(dl, 'ducker');
  al.classList.add('sndautoend');
  dRow.append(dl, dimLabel, dim, dimVal, al);
  dimShow(!!st.ducker);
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

// ---- Autopause for every tab, on the view's own row: a box, the globe, "Auto" and the pause sign;
// kept in Settings, so it stays on after Chrome restarts ----

$('sndAutoAll').innerHTML = '<input type="checkbox" tabindex="-1" aria-hidden="true"><span class="sndicon">' + ICON_GLOBE + '</span><span></span><span class="sndicon sndpause">' + ICON_AUTO + '</span>';
$('sndAutoAll').querySelector('span:nth-of-type(2)').textContent = tx('soundplus_auto');
const autoAll = { timer: 0, held: false };
const AUTO_HOLD_MS = 2000;
const autoAllBtn = $('sndAutoAll');
autoAllBtn.onclick = () => {
  if (autoAll.held) { autoAll.held = false; return; }
  run(async () => {
    const on = !settings.autoPause;
    const { settings: saved } = await chrome.storage.local.get('settings');
    settings = { ...settings, autoPause: on };
    paintSoundBtn();
    render();
    await chrome.storage.local.set({ settings: { ...(saved || {}), autoPause: on } });
  });
};
// held down: an outline draws itself round it (as round the magnifier), then every tab's own
// AutoPause tick goes; only the globe is left
const autoHoldEnd = () => { clearTimeout(autoAll.timer); springOff(autoAllBtn); };
autoAllBtn.addEventListener('pointerdown', (e) => {
  if (e.button !== 0) return;
  autoAll.held = false;
  autoHoldEnd();
  springRing(autoAllBtn, 0);
  const ring = autoAllBtn.querySelector(':scope > .springring');
  if (ring) ring.style.setProperty('--spring-ms', AUTO_HOLD_MS + 'ms');
  autoAll.timer = setTimeout(() => {
    autoHoldEnd();
    autoAll.held = true;
    for (const id of Object.keys(sound.state.tabs)) if (sound.state.tabs[id].autopause) sound.state.tabs[id] = { ...sound.state.tabs[id], autopause: false };
    render();
    run(() => send({ type: 'audioAutoReset' }));
    note(tx('soundplus_tab_autopauses_reset'));
  }, AUTO_HOLD_MS);
});
for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
  autoAllBtn.addEventListener(ev, () => {
    autoHoldEnd();
    // a hold that ended away from the button brings no click: the next click is a click again
    if (autoAll.held) setTimeout(() => { autoAll.held = false; }, 0);
  });
}
soundTopHint('sndAutoAll', 'autoAll');
soundHook('paint', () => {
  const b = $('sndAutoAll');
  b.setAttribute('aria-pressed', String(!!settings.autoPause));
  b.querySelector('input').checked = !!settings.autoPause;
});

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
