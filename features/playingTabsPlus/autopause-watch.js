// Autopause's ear in a page: tells the background when the page's own audio or video starts or
// stops, so a tab that starts playing can pause the others at once (Chrome's "playing sound" sign
// comes later and misses a video that is quiet for a moment). Only put into pages while Autopause
// is on somewhere; it changes nothing on the page. Muted media is no news.
(() => {
  if (window.__tabatonAuto) { window.__tabatonAutoOff = false; return; }
  window.__tabatonAuto = true;
  const tell = (playing) => {
    if (window.__tabatonAutoOff) return;
    try { chrome.runtime.sendMessage({ type: 'autoMedia', playing }).catch(() => {}); } catch (e) { /* the extension was reloaded */ }
  };
  document.addEventListener('play', (e) => { const m = e.target; if (m && !m.muted && m.volume > 0) tell(true); }, true);
  document.addEventListener('pause', () => tell(false), true);
  document.addEventListener('ended', () => tell(false), true);
})();
