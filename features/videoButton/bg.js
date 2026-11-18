// The Full tab button on videos, the background's part: the button's script is put on the pages
// only while Settings has the button on (a script registered or taken away), and a press on it
// starts Full tab in that tab (the same code the sound view uses: features/playingTabs/page.js).

const VB_ID = 'tabaton-video-button';
async function vbSync() {
  try {
    const { settings } = await chrome.storage.local.get('settings');
    const on = !settings || settings.fullButton !== false;
    const have = (await chrome.scripting.getRegisteredContentScripts({ ids: [VB_ID] })).length > 0;
    if (on && !have) {
      await chrome.scripting.registerContentScripts([{ id: VB_ID, matches: ['<all_urls>'], js: ['features/videoButton/hover.js'],
        allFrames: true, runAt: 'document_idle', persistAcrossSessions: true }]);
    } else if (!on && have) await chrome.scripting.unregisterContentScripts({ ids: [VB_ID] });
  } catch (e) { /* not now */ }
}
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes.settings) vbSync(); });
BG.wake.push(vbSync);

// the button was pressed in a frame of a tab: that frame's player fills the tab
async function vbFull(tabId, frameId) {
  const go = (target, func, args) => chrome.scripting.executeScript({ target, func, args, injectImmediately: true, world: 'MAIN' });
  const tab = await chrome.tabs.get(tabId);
  let host = '';
  try { host = new URL(tab.url).hostname; } catch (e) { /* no address */ }
  const { fullSplit } = await chrome.storage.local.get('fullSplit');
  // the video at the width of the tab, the page below it (the height pulled by hand on this site, if any)
  const split = (fullSplit && fullSplit.h && fullSplit.h[host]) || -1;
  if (frameId !== 0) await go({ tabId, allFrames: true }, pageFull, ['arm', null, null, split]);
  await go({ tabId, frameIds: [frameId] }, pageMedia, ['keep']).catch(() => {});
  await go({ tabId, frameIds: [frameId] }, pageFull, ['video', SPEEDS, { pause: tx('sound_pause'), play: tx('sound_play'), split: tx('sound_full_split_tip'),
    out: tx('sound_put_the_video_back_from_full'), speed: tx('sound_playback_speed') }, split]);
  // the sound view (when it is open) learns of it
  const { fullTabs = [] } = await chrome.storage.session.get('fullTabs');
  if (!fullTabs.includes(tabId)) await chrome.storage.session.set({ fullTabs: [...fullTabs, tabId] });
  chrome.runtime.sendMessage({ type: 'fullStarted', tabId }).catch(() => {});
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (!msg || msg.type !== 'fullFromVideo' || !sender.tab) return false;
  vbFull(sender.tab.id, sender.frameId).then(() => reply({ ok: true }), (e) => reply({ error: e.message || String(e) }));
  return true;
});
