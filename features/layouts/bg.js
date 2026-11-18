// Layouts, the background's part: a fresh install (not an update, so nobody's chosen layout
// changes) starts in Compact.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason !== 'install') return;
  chrome.storage.local.get('settings')
    .then(({ settings: s }) => chrome.storage.local.set({ settings: { ...(s || {}), layout: 'compact' } }))
    .catch(() => {});
});
