// Default and Bypass all, the background part.
//
// Default: every tab back to how Chrome plays it — full volume, no ducker, no solo, no AutoPause
// (for one tab or for every tab), Bypass all off; with audio routing also centre, the system's
// device and no tab through the panel.
// Bypass all: Ducker and Solo are left out while it is on (the tabs Solo paused play again, the
// dimmed ones get their volume back); AutoPause keeps working. With audio routing it also sends
// every tab straight to the system. Pressed again, Ducker and Solo act again.
//
// Each sound module does its own part through Playing Tabs' sockets (SOUND_BG.reset, .bypass);
// this file never calls them by name.

async function audioDefaults() {
  const a = await audioState();
  const after = [];
  for (const fn of SOUND_BG.reset) {
    const next = await fn(a);
    if (next) after.push(next);
  }
  // on Bypass a tab's volume is its player's own: back to full
  for (const [id, s] of Object.entries(a.tabs)) if (!s.routed && s.volume != null && s.volume !== 100) await playerVolume(Number(id), 100);
  await saveAudio({ tabs: {}, bypassAll: false, routedBefore: [], solo: [], held: {} });
  for (const next of after) await next();
}

async function audioBypassAll({ on, restart }) {
  const a = await audioState();
  a.bypassAll = !!on;
  const after = [];
  for (const fn of SOUND_BG.bypass) {
    const next = await fn(!!on, a, restart || []);
    if (next) after.push(next);
  }
  await saveAudio(a);
  const out = {};
  for (const next of after) Object.assign(out, (await next()) || {});
  return out;
}

Object.assign(HANDLERS, { audioDefaults, audioBypassAll });
