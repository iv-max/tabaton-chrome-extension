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
  bypass: tx('routing_bypass_the_sound_goes_straight_to'),
  volume: 'Volume of this tab: on Bypass the player\'s own (its slider moves too); through the panel, on top of it. Double-click: back to 100%.',
  volumeNone: tx('routing_this_page_plays_sound_without_a'),
  balance: tx('routing_moves_this_tabs_sound_between_the'),
  device: tx('routing_which_speakers_or_headphones_play_this'),
  defaults: tx('routing_every_tab_back_to_normal_full'),
  bypassAll: tx('routing_bypass_all_every_tab_straight_to')
});
Object.assign(sound, { perms: false, devices: [], named: false });

const balanceText = (b) => (b === 0 ? tx('routing_centre') : (b < 0 ? tx('routing_left', Math.abs(b)) : tx('routing_right', Math.abs(b))));

// ---- an open tab: Bypass, and below it what needs the tab to go through the panel ----

function routeRows(t, st) {
  const all = sound.state.bypassAll;
  const bypassed = st.bypass || all;
  const out = [];
  const bpRow = hinted(el('div', 'opt sndbypass'), 'bypass');
  const { label: bpLabel, box: bp } = soundCheck(all ? tx('routing_bypass_all') : tx('routing_bypass'), bypassed);
  bp.disabled = all;
  bpRow.append(bpLabel, el('span', 'sndaside', bypassed ? tx('routing_untick_to_set_balance_and_device')
    : tx('routing_if_the_delay_is_noticeable_use')));
  bp.onchange = () => {
    if (bp.checked) { setSound(t.id, { bypass: true, routed: false }); send({ type: 'audioStop', tabId: t.id }).catch((e) => note(e.message)); }
    else { bp.checked = true; routeTab(t, {}); }
  };
  out.push(bpRow);
  // Chrome wants the extension called on that tab first: say exactly what to do, right here
  if (sound.notice && sound.notice.tab === t.id && sound.notice.callout) {
    const call = el('div', 'sndcall');
    call.append(el('strong', null, tx('routing_now_press_alt_option_shift_s')), el('span', null,
      tx('routing_press_keys_more') +
      tx('routing_if_the_keys_do_nothing_set')));
    out.push(call);
  }

  // faded and asleep while on Bypass
  const routed = el('div', 'sndroute' + (bypassed ? ' asleep' : ''));
  const bal = range(-100, 100, 5, st.balance);
  const balVal = el('span', 'num', balanceText(st.balance));
  bal.oninput = () => { balVal.textContent = balanceText(Number(bal.value)); tweak(t.id, { balance: Number(bal.value) }); };
  routed.append(soundRow(tx('routing_balance'), 'balance', bal, balVal, () => tweak(t.id, { balance: 0 }, true)));
  const dev = el('select', 'grow');
  fillDevices(dev, st.device);
  // opening the list reads the devices again, in case they changed without a word
  dev.addEventListener('focus', () => loadDevices().then(() => { dev.replaceChildren(); fillDevices(dev, st.device); }));
  dev.onchange = () => {
    if (dev.value === '__names') { dev.value = st.device || ''; openDeviceAccess(); return; }
    tweak(t.id, { device: dev.value }, true);
  };
  routed.append(soundRow(tx('routing_device'), 'device', dev, null, () => tweak(t.id, { device: '' }, true)));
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
        note(tx('routing_without_these_permissions_the_tab_keeps'));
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
      text: tx('routing_now_press_alt_option_shift_s_2') });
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
  if (!(await ask(tx('routing_put_every_tab_back_to_normal'), { ok: tx('routing_reset') }))) return;
  sound.state = EMPTY_SOUND();
  setNotice(null);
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
    if (missed) note(txp('routing_stayed_on_bypass', missed));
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
  add('', tx('routing_system_default'));
  for (const d of sound.devices) if (d.label) add(d.deviceId, d.label);
  if (!sound.named) add('__names', tx('routing_show_my_devices'));
  select.value = current && [...select.options].some((o) => o.value === current) ? current : '';
}

function openDeviceAccess() {
  chrome.windows.create({ url: chrome.runtime.getURL('features/audioRouting/audio-access.html'), type: 'popup', width: 440, height: 300, focused: true });
}

// ---- the bar at the bottom and the bottom line ----

// an open tab on Bypass, before the permissions were given: say what unticking it does
soundHook('barText', () => (!sound.perms && [...sound.open].some((id) => sound.found[id] && soundOf(id).bypass)
  ? tx('routing_to_set_balance_or_device_untick')
  : ''));
// the tab asked for has gone through the panel: the message about the keys is done
soundHook('state', (fresh) => {
  if (sound.notice && sound.notice.callout && (fresh.tabs[sound.notice.tab] || {}).routed) {
    sound.notice = null;
    paintSoundBar();
    redrawSoon();
  }
});
soundHook('foot', () => tx('routing_through_the_panel', Object.values(sound.state.tabs).filter((x) => x.routed).length));

const checkSoundPerms = () => chrome.permissions.contains({ permissions: ['tabCapture', 'offscreen'] })
  .then((ok) => { sound.perms = ok; paintSoundBar(); });
checkSoundPerms();
chrome.permissions.onAdded.addListener(checkSoundPerms);
chrome.permissions.onRemoved.addListener(checkSoundPerms);
