// Audio routing, the background part: where a tab's sound goes.
//
// By default every tab is on Bypass: its sound goes straight to the system, untouched and
// without delay. A tab taken off Bypass is captured (Chrome's tabCapture) and played by the
// hidden engine page (offscreen.html) with its own volume, balance and output device.
// Capturing needs extra permissions, asked for only then, and Chrome allows it only for a tab
// on which the extension was called (its icon, its shortcut or its item in the page menu).
//
// It plugs into Playing Tabs (playingTabs/bg.js) through SOUND_BG; where it touches Playing Tabs
// Plus (the ducker, solo) the lines are marked, so either can be left out.

const hasCapture = () => chrome.permissions.contains({ permissions: ['tabCapture', 'offscreen'] });

async function ensureEngine() {
  const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open.length) return;
  await chrome.offscreen.createDocument({ url: 'features/audioRouting/offscreen.html', reasons: ['USER_MEDIA'],
    justification: 'Plays the sound of tabs you send through the panel on the output device you picked.' });
}
async function closeEngineIfIdle(a) {
  if (Object.values(a.tabs).some((s) => s.routed)) return;
  if (!chrome.offscreen) return;
  const open = await chrome.runtime.getContexts({ contextTypes: ['OFFSCREEN_DOCUMENT'] });
  if (open.length) await chrome.offscreen.closeDocument().catch(() => {});
}
async function engine(msg) {
  const r = await chrome.runtime.sendMessage({ ...msg, to: 'engine' });
  if (!r || !r.ok) throw new Error((r && r.error) || 'The sound engine did not answer.');
  return r;
}

// a stream id for this tab was just granted: start sending it through the engine
async function audioStart({ tabId, streamId, patch }) {
  const a = await audioState();
  const s = { ...tabAudio(a, tabId), ...(patch || {}), bypass: false };
  let duck = 1;
  // @feature playingTabsPlus
  duck = duckApplied.get(tabId) || 1;
  // @end
  await ensureEngine();
  try {
    await engine({ cmd: 'start', tabId, streamId, settings: s, duck });
  } catch (e) {
    throw new Error('Chrome did not hand over the sound of this tab: ' + e.message);
  }
  a.tabs[tabId] = { ...s, routed: true };
  await saveAudio(a);
  // the panel's engine sets the volume now: the player itself goes back to full
  if (s.volume !== 100) await playerVolume(tabId, 100);
  // @feature playingTabsPlus
  await updateDucking();
  // @end
}

// back to Bypass: the capture ends and Chrome plays the tab itself again; settings are kept
async function audioStop({ tabId }) {
  const a = await audioState();
  const s = tabAudio(a, tabId);
  if (s.routed) await engine({ cmd: 'stop', tabId }).catch(() => {});
  a.tabs[tabId] = { ...s, routed: false, bypass: true };
  await saveAudio(a);
  await closeEngineIfIdle(a);
  if (s.volume !== 100) await playerVolume(tabId, s.volume);
}

// Bypass all: every tab straight to the system; switched off again, the tabs that went
// through the panel before do so again (the panel hands over fresh stream ids for them)
async function audioBypassAll({ on, restart }) {
  const a = await audioState();
  if (on) {
    a.routedBefore = Object.entries(a.tabs).filter(([, s]) => s.routed).map(([id]) => Number(id));
    for (const id of a.routedBefore) {
      await engine({ cmd: 'stop', tabId: id }).catch(() => {});
      a.tabs[id] = { ...tabAudio(a, id), routed: false, bypass: true };
      if (a.tabs[id].volume !== 100) await playerVolume(id, a.tabs[id].volume);
    }
    a.bypassAll = true;
    await saveAudio(a);
    await closeEngineIfIdle(a);
    return { stopped: a.routedBefore.length };
  }
  a.bypassAll = false;
  a.routedBefore = [];
  await saveAudio(a);
  let failed = 0;
  for (const r of restart || []) {
    try { await audioStart(r); } catch (e) { failed++; }
  }
  return { failed };
}

// Default: every tab back to how Chrome plays it — full volume, centre, system device, Bypass,
// no duckers, no solo, Bypass all off
async function audioDefaults() {
  const a = await audioState();
  for (const [id, s] of Object.entries(a.tabs)) {
    if (s.routed) await engine({ cmd: 'stop', tabId: Number(id) }).catch(() => {});
    else if (s.volume != null && s.volume !== 100) await playerVolume(Number(id), 100);
  }
  // @feature playingTabsPlus
  for (const id of Object.keys(a.held)) await releaseTab(a, Number(id));
  // @end
  const fresh = { tabs: {}, bypassAll: false, routedBefore: [], solo: [], held: {} };
  await saveAudio(fresh);
  await closeEngineIfIdle(fresh);
  // @feature playingTabsPlus
  await updateDucking();
  // @end
}

async function audioEnded({ tabId }) {
  const a = await audioState();
  if (!a.tabs[tabId]) return;
  a.tabs[tabId] = { ...a.tabs[tabId], routed: false, bypass: true };
  await saveAudio(a);
}

// ---- calling the extension on a tab: its shortcut and its page menu item ----

function captureFromGesture(tabId) {
  if (!chrome.tabCapture) return;
  // Chrome wants this call right inside the click or key press
  chrome.tabCapture.getMediaStreamId({ targetTabId: tabId }, (streamId) => {
    if (chrome.runtime.lastError || !streamId) return;
    serial(() => audioStart({ tabId, streamId })).catch(() => {});
  });
}

async function setupSoundMenu() {
  if (!chrome.contextMenus) return;
  await chrome.contextMenus.removeAll();
  if (await hasCapture()) {
    chrome.contextMenus.create({ id: 'routeSound', title: "Send this tab's sound through the panel",
      contexts: ['page', 'video', 'audio'] });
  }
}

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'routeSound' && tab) captureFromGesture(tab.id);
});
chrome.commands.onCommand.addListener((cmd, tab) => {
  if (cmd === 'route-sound' && tab) captureFromGesture(tab.id);
});
// one at a time, so the menu item is never created twice
chrome.permissions.onAdded.addListener(() => serial(setupSoundMenu).catch(() => {}));
chrome.permissions.onRemoved.addListener(() => serial(setupSoundMenu).catch(() => {}));

// ---- in Playing Tabs' sockets ----

// a tab that goes through the panel: the engine sets its volume, balance and device
SOUND_BG.volume.push(async (tabId, s) => {
  if (!s.routed) return false;
  await engine({ cmd: 'update', tabId, settings: s }).catch(() => {});
  return true;
});
// a closed tab that went through the panel: its sound stops there, and the engine closes when idle
SOUND_BG.gone.push(async (tabId, was, a) => {
  if (!was || !was.routed) return null;
  await engine({ cmd: 'stop', tabId }).catch(() => {});
  await closeEngineIfIdle(a);
  return null;
});

Object.assign(HANDLERS, { audioStart, audioStop, audioBypassAll, audioDefaults, audioEnded });
BG.wake.push(() => serial(setupSoundMenu).catch(() => {}));
