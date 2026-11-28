// Default and Bypass all on the sound view's own row.
//
// Default puts every tab back to normal (after a question). Bypass all leaves Ducker and Solo out
// until it is pressed again; with audio routing it also sends every tab straight to the system.
// The background does the work (soundGlobal/bg.js); the other sound modules do their part through
// Playing Tabs' sockets:
//   soundHook('reset') → Default was pressed (the panel's own copy of their state)
//   soundHook('bypassBack') → Bypass all goes off: promises asked for right inside the click
//     (audio routing: the fresh stream ids of the tabs that went through the panel), each giving
//     what the background is to start again, or null
//   soundHook('bypassMissed', n) → that many could not be started again

Object.assign(HINTS, {
  defaults: tx('soundglobal_default_hint'),
  bypassAll: tx('soundglobal_bypass_hint')
});

$('sndDefault').onclick = () => run(async () => {
  if (!(await ask(tx('soundglobal_default_ask'), { ok: tx('soundglobal_reset') }))) return;
  sound.state = EMPTY_SOUND();
  setNotice(null);
  callSound('reset');
  render();
  await send({ type: 'audioDefaults' });
});

$('sndBypass').onclick = () => {
  if (!sound.state.bypassAll) { run(() => send({ type: 'audioBypassAll', on: true })); return; }
  const asks = callSound('bypassBack').flat().filter(Boolean);
  run(async () => {
    const restart = (await Promise.all(asks)).filter(Boolean);
    const r = await send({ type: 'audioBypassAll', on: false, restart });
    const missed = asks.length - restart.length + ((r && r.failed) || 0);
    if (missed) callSound('bypassMissed', missed);
  });
};

soundTopHint('sndDefault', 'defaults');
soundTopHint('sndBypass', 'bypassAll');
soundHook('paint', () => { $('sndBypass').setAttribute('aria-pressed', String(!!sound.state.bypassAll)); });
// Bypass all counts as changed: the ♪ button pulses
soundHook('changed', () => sound.state.bypassAll);
