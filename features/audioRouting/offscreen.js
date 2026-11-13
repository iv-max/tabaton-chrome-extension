// The sound engine: a hidden page that receives the sound of captured tabs and plays each one
// through its own small chain: volume, ducker, balance, then the chosen output device.

const chains = new Map();   // tabId -> { stream, ctx, vol, duck, pan, device }

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.to !== 'engine') return false;
  handle(msg).then((r) => reply({ ok: true, ...(r || {}) }), (e) => reply({ ok: false, error: e.message || String(e) }));
  return true;
});

async function handle(m) {
  if (m.cmd === 'start') return start(m.tabId, m.streamId, m.settings, m.duck);
  if (m.cmd === 'update') return update(m.tabId, m.settings);
  if (m.cmd === 'duck') return duck(m.tabId, m.factor);
  if (m.cmd === 'stop') return stop(m.tabId);
  if (m.cmd === 'list') return { tabs: [...chains.keys()] };
  throw new Error('Unknown engine command');
}

async function start(tabId, streamId, s, d = 1) {
  stop(tabId);
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { mandatory: { chromeMediaSource: 'tab', chromeMediaSourceId: streamId } }, video: false
  });
  const ctx = new AudioContext({ latencyHint: 'interactive' });
  const src = ctx.createMediaStreamSource(stream);
  const vol = ctx.createGain(), dk = ctx.createGain(), pan = ctx.createStereoPanner();
  src.connect(vol).connect(dk).connect(pan).connect(ctx.destination);
  dk.gain.value = d;
  chains.set(tabId, { stream, ctx, vol, duck: dk, pan, device: '' });
  // the tab closed or Chrome ended the capture: tell the background, which puts it on Bypass
  for (const tr of stream.getAudioTracks()) {
    tr.onended = () => { stop(tabId); chrome.runtime.sendMessage({ type: 'audioEnded', tabId }).catch(() => {}); };
  }
  await update(tabId, s);
  return {};
}

async function update(tabId, s) {
  const c = chains.get(tabId);
  if (!c) return { missing: true };
  const t = c.ctx.currentTime;
  c.vol.gain.setTargetAtTime(Math.max(0, Number(s.volume) || 0) / 100, t, 0.03);
  c.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, (Number(s.balance) || 0) / 100)), t, 0.03);
  const device = s.device || '';
  if (device !== c.device && c.ctx.setSinkId) {
    try { await c.ctx.setSinkId(device); c.device = device; }
    catch (e) { throw new Error(tx('routing_that_output_device_is_not_available')); }
  }
  return {};
}

// quick to duck, slower to come back, like a radio ducker
function duck(tabId, f) {
  const c = chains.get(tabId);
  if (c) c.duck.gain.setTargetAtTime(f, c.ctx.currentTime, f < 1 ? 0.06 : 0.3);
  return {};
}

function stop(tabId) {
  const c = chains.get(tabId);
  if (!c) return {};
  chains.delete(tabId);
  for (const tr of c.stream.getTracks()) { tr.onended = null; tr.stop(); }
  c.ctx.close().catch(() => {});
  return {};
}
