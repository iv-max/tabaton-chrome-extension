// Start text size, the background's part: a fresh install (not an update, so nobody's chosen size
// changes) leaves a note for the panel, which sets the size the first time it opens.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === 'install') chrome.storage.local.set({ startFont: 'measure' }).catch(() => {});
});
