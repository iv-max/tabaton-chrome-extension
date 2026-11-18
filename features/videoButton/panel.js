// The Full tab button on a video (features/videoButton): when it starts Full tab in a tab, the
// sound view is told, so that tab's own Full tab button shows it is on.
chrome.runtime.onMessage.addListener((msg) => {
  if (!msg || msg.type !== 'fullStarted' || typeof fullTabs === 'undefined') return;
  fullTabs.add(msg.tabId);
  if (typeof checkFullTabs === 'function') checkFullTabs();
  render();
});
