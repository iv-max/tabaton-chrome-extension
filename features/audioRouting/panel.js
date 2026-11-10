// Audio routing: where a tab's sound goes, in the sound view.
//
// An open tab gets Bypass (on by default: the sound goes straight to the system with no delay)
// and, below it, Balance and Device, asleep while on Bypass. Unticking Bypass sends the tab's
// sound through the panel: Chrome asks for the permissions the first time (only then), and may
// want the extension called on that tab once (Alt (Option)+Shift+S, or the page's right-click menu).
// The view's own row gets Default (every tab back to normal) and Bypass all.
//
// The background does the work (audioRouting/bg.js, and the engine page offscreen.html).
// Everything here plugs into Playing Tabs through soundHook().

Object.assign(HINTS, {
  bypass: 'Bypass: the sound goes straight to your system, untouched and with no delay. Untick it to set volume, balance and device here.',
  volume: 'Volume of this tab: on Bypass the player\'s own (its slider moves too); through the panel, on top of it. Double-click: back to 100%.',
  volumeNone: 'This page plays sound without a player the panel can reach: untick Bypass to set its volume.',
  balance: 'Moves this tab\'s sound between the left and the right speaker. Double-click: back to the centre.',
  device: 'Which speakers or headphones play this tab. Double-click: back to the system device.',
  defaults: 'Every tab back to normal: full volume, centre, system device, Bypass, no duckers, no solo.',
  bypassAll: 'Bypass all: every tab straight to the system. Press again and the tabs that went through the panel do so again.'
});
Object.assign(sound, { perms: false, devices: [], named: false });

const balanceText = (b) => (b === 0 ? 'Centre' : (b < 0 ? 'L ' : 'R ') + Math.abs(b));

// ---- an open tab: Bypass, and below it what needs the tab to go through the panel ----

function routeRows(t, st) {
  const all = sound.state.bypassAll;
  const bypassed = st.bypass || all;
  const out = [];
  const bpRow = hinted(el('div', 'opt sndbypass'), 'bypass');
  const { label: bpLabel, box: bp } = soundCheck(all ? 'Bypass (all)' : 'Bypass', bypassed);
  bp.disabled = all;
  bpRow.append(bpLabel, el('span', 'sndaside', bypassed ? 'Untick to set balance and device'
    : 'If the delay is noticeable, use Bypass'));
  bp.onchange = () => {
    if (bp.checked) { setSound(t.id, { bypass: true, routed: false }); send({ type: 'audioStop', tabId: t.id }).catch((e) => note(e.message)); }
    else { bp.checked = true; routeTab(t, {}); }
  };
  out.push(bpRow);
  // Chrome wants the extension called on that tab first: say exactly what to do, right here
  if (sound.notice && sound.notice.tab === t.id && sound.notice.callout) {
    const call = el('div', 'sndcall');
    call.append(el('strong', null, 'Now press Alt (Option)+Shift+S'), el('span', null,
      ' on this tab (it is open now). Or right-click the page → "Send this tab\'s sound through the panel". ' +
      'If the keys do nothing, set them at chrome://extensions/shortcuts.'));
    out.push(call);
  }

  // faded and asleep while on Bypass
  const routed = el('div', 'sndroute' + (bypassed ? ' asleep' : ''));
  const bal = range(-100, 100, 5, st.balance);
  const balVal = el('span', 'num', balanceText(st.balance));
  bal.oninput = () => { balVal.textContent = balanceText(Number(bal.value)); tweak(t.id, { balance: Number(bal.value) }); };
  routed.append(soundRow('Balance', 'balance', bal, balVal, () => tweak(t.id, { balance: 0 }, true)));
  const dev = el('select', 'grow');
  fillDevices(dev, st.device);
  // opening the list reads the devices again, in case they changed without a word
  dev.addEventListener('focus', () => loadDevices().then(() => { dev.replaceChildren(); fillDevices(dev, st.device); }));
  dev.onchange = () => {
    if (dev.value === '__names') { dev.value = st.device || ''; openDeviceAccess(); return; }
    tweak(t.id, { device: dev.value }, true);
  };
  routed.append(soundRow('Device', 'device', dev, null, () => tweak(t.id, { device: '' }, true)));
  if (bypassed) {
    // asleep: hovering still explains each control, but a press on any of them is the same as
    // unticking Bypass (with Bypass all on, it does nothing)
    for (const c of routed.querySelectorAll('input, select, button')) c.tabIndex = -1;
    const wake = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'mousedown' && !all) routeTab(t, {});
    };
    for (const type of ['mousedown', 'click', 'keydown']) routed.addEventListener(type, wake, true);
  }
  out.push(routed);
  return out;
}
soundHook('controls', routeRows);

// ---- taking a tab off Bypass ----

function routeTab(t, patch) {
  if (!sound.perms) {
    chrome.permissions.request({ permissions: ['tabCapture', 'offscreen'] }).then((ok) => {
      sound.perms = ok;
      if (!ok) {
        sound.open.delete(t.id);
        setNotice(null);
        render();
        note('Without these permissions the tab keeps playing straight through your system.');
        return;
      }
      capture(t, patch);
    }, (e) => note(e.message || String(e)));
    return;
  }
  capture(t, patch);
}

function capture(t, patch) {
  // Chrome hands over a tab's sound only after the extension was called on that tab: open the
  // tab for the person and say, under the tab's row, which keys to press
  const fail = () => {
    sound.open.add(t.id);
    setNotice({ tab: t.id, go: true, callout: true,
      text: 'Now press Alt (Option)+Shift+S on that tab — it is open now. Chrome asks for this once per tab.' });
    render();
    run(async () => {
      await chrome.tabs.update(t.id, { active: true });
      await chrome.windows.update(t.windowId, { focused: true });
    });
  };
  try {
    chrome.tabCapture.getMediaStreamId({ targetTabId: t.id }, (streamId) => {
      if (chrome.runtime.lastError || !streamId) { fail(); return; }
      setNotice(null);
      run(() => send({ type: 'audioStart', tabId: t.id, streamId, patch }));
    });
  } catch (e) { fail(); }
}

// ---- Default and Bypass all on the view's own row ----

$('sndDefault').onclick = () => run(async () => {
  if (!(await ask('Put every tab back to normal?\n\nFull volume, centre, system device, Bypass, no duckers, no solo.', { ok: 'Reset' }))) return;
  sound.state = EMPTY_SOUND();
  await send({ type: 'audioDefaults' });
});
$('sndBypass').onclick = () => {
  if (!sound.state.bypassAll) { run(() => send({ type: 'audioBypassAll', on: true })); return; }
  // back from Bypass all: the tabs that went through the panel need fresh stream ids, asked for
  // right here inside the click
  const ids = sound.state.routedBefore || [];
  const asks = ids.map((tabId) => new Promise((done) => {
    try {
      chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
        done(chrome.runtime.lastError || !streamId ? null : { tabId, streamId, patch: {} });
      });
    } catch (e) { done(null); }
  }));
  run(async () => {
    const restart = (await Promise.all(asks)).filter(Boolean);
    const r = await send({ type: 'audioBypassAll', on: false, restart });
    const missed = ids.length - restart.length + ((r && r.failed) || 0);
    if (missed) note(`${missed} tab${missed > 1 ? 's' : ''} stayed on Bypass: Chrome wants the extension called on them again (Alt (Option)+Shift+S).`);
  });
};
soundTopHint('sndDefault', 'defaults');
soundTopHint('sndBypass', 'bypassAll');
soundHook('paint', () => { $('sndBypass').setAttribute('aria-pressed', String(!!sound.state.bypassAll)); });
// Bypass all counts as changed: the ♪ button pulses
soundHook('changed', () => sound.state.bypassAll);

// ---- devices ----

async function loadDevices() {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    sound.devices = all.filter((d) => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default');
    sound.named = sound.devices.some((d) => d.label);
  } catch (e) { sound.devices = []; sound.named = false; }
}
// the list is read again whenever it may have changed: a device plugged in or out, the names
// allowed in the small window (it says so), or the microphone permission changing anyhow
const devicesAgain = () => loadDevices().then(() => ui.audio && render());
navigator.mediaDevices && navigator.mediaDevices.addEventListener('devicechange', devicesAgain);
chrome.runtime.onMessage.addListener((m) => { if (m && m.type === 'devicesAllowed') devicesAgain(); });
navigator.permissions && navigator.permissions.query({ name: 'microphone' })
  .then((p) => { p.onchange = devicesAgain; }).catch(() => {});
soundHook('opened', loadDevices);

function fillDevices(select, current) {
  const add = (value, label) => { const o = el('option', null, label); o.value = value; select.append(o); };
  add('', 'System default');
  for (const d of sound.devices) if (d.label) add(d.deviceId, d.label);
  if (!sound.named) add('__names', 'Show my devices…');
  select.value = current && [...select.options].some((o) => o.value === current) ? current : '';
}

function openDeviceAccess() {
  chrome.windows.create({ url: chrome.runtime.getURL('features/audioRouting/audio-access.html'), type: 'popup', width: 440, height: 300, focused: true });
}

// ---- the bar at the bottom and the bottom line ----

// an open tab on Bypass, before the permissions were given: say what unticking it does
soundHook('barText', () => (!sound.perms && [...sound.open].some((id) => sound.found[id] && soundOf(id).bypass)
  ? 'To set balance or device, untick Bypass: Chrome then asks for permission to send this tab\'s sound through the panel.'
  : ''));
// the tab asked for has gone through the panel: the message about the keys is done
soundHook('state', (fresh) => {
  if (sound.notice && sound.notice.callout && (fresh.tabs[sound.notice.tab] || {}).routed) {
    sound.notice = null;
    paintSoundBar();
    redrawSoon();
  }
});
soundHook('foot', () => `through the panel ${Object.values(sound.state.tabs).filter((x) => x.routed).length}`);

const checkSoundPerms = () => chrome.permissions.contains({ permissions: ['tabCapture', 'offscreen'] })
  .then((ok) => { sound.perms = ok; paintSoundBar(); });
checkSoundPerms();
chrome.permissions.onAdded.addListener(checkSoundPerms);
chrome.permissions.onRemoved.addListener(checkSoundPerms);
