// Show video, the background part: when the video stops playing in the panel, its tab plays on
// from where the video got to.
//
// The tab's own player is moved there (YouTube through its player's commands, any other through
// its video element) and played again if the video was playing. A page that does not let that
// (its player gone, the page asleep) is opened again at that time, where its address can say one
// (YouTube, Vimeo, a Twitch video); any other page is left as it is.
//
// The panel says so itself (peekBack) when the video is switched off there. While a video shows,
// the panel also keeps a line open (a port named "peek") and tells where each video is every
// couple of seconds; a panel that is closed meanwhile ends that line, and every tab it named
// gets its place here.

// run inside the page's own world, in every frame: move its player to that time, play it again
function pagePeekBack(t, play) {
  const yt = /(^|\.)youtube\.com$/.test(location.hostname) && document.getElementById('movie_player');
  if (yt && typeof yt.seekTo === 'function') {
    if (t != null) yt.seekTo(t, true);
    if (play) yt.playVideo();
    return true;
  }
  const out = [];
  const walk = (r) => { for (const x of r.querySelectorAll('video, audio')) out.push(x); for (const e of r.querySelectorAll('*')) if (e.shadowRoot) walk(e.shadowRoot); };
  walk(document);
  const m = out.filter((x) => x.readyState > 0).sort((a, b) => (b.duration || 0) - (a.duration || 0))[0];
  if (!m) return false;
  if (t != null) m.currentTime = Number.isFinite(m.duration) ? Math.min(m.duration, t) : t;
  if (play) m.play().catch(() => {});
  return true;
}

// the tab's address with that time in it, where the site reads one
function peekTimeUrl(url, t) {
  let u;
  try { u = new URL(url); } catch (e) { return null; }
  const s = Math.max(0, Math.floor(t));
  const host = u.hostname.replace(/^(www|m|music)\./, '');
  if (host === 'youtube.com' || host === 'youtu.be') { u.searchParams.set('t', s + 's'); return u.href; }
  if (host === 'vimeo.com') { u.hash = 't=' + s + 's'; return u.href; }
  if (host === 'twitch.tv' && /^\/videos\/\d+/.test(u.pathname)) {
    u.searchParams.set('t', Math.floor(s / 3600) + 'h' + Math.floor((s % 3600) / 60) + 'm' + (s % 60) + 's');
    return u.href;
  }
  return null;
}

async function peekBack({ tabId, t, play }) {
  const at = t == null ? null : t;
  const done = (await inPage(tabId, pagePeekBack, [at, !!play], 'MAIN')).some(Boolean);
  if (done || at == null) return;
  const tab = await chrome.tabs.get(tabId).catch(() => null);
  const url = tab && peekTimeUrl(tab.url || '', at);
  if (url) await chrome.tabs.update(tabId, { url }).catch(() => {});
}

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'peek') return;
  let hand = [];
  port.onMessage.addListener((m) => { if (m && Array.isArray(m.hand)) hand = m.hand; });
  port.onDisconnect.addListener(() => {
    const now = Date.now();
    for (const h of hand) {
      const t = h.t == null ? null : h.t + (h.playing ? (now - h.at) / 1000 * (h.rate || 1) : 0);
      serial(() => peekBack({ tabId: h.tabId, t, play: h.playing })).catch(() => {});
    }
  });
});

Object.assign(HANDLERS, { peekBack });
