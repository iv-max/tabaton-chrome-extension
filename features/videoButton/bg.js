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
// tabs already open when the extension was installed, updated or reloaded get the button too,
// without a reload of the page (the script itself runs only once per page)
BG.wake.push(async () => {
  try {
    const { settings } = await chrome.storage.local.get('settings');
    if (settings && settings.fullButton === false) return;
    for (const t of await chrome.tabs.query({ url: ['http://*/*', 'https://*/*'] })) {
      if (t.discarded) continue;
      chrome.scripting.executeScript({ target: { tabId: t.id, allFrames: true }, files: ['features/videoButton/hover.js'] }).catch(() => {});
    }
  } catch (e) { /* not now */ }
});
// and the registration is checked each time the background starts, not only on install
vbSync();

// the button was pressed in a frame of a tab: that frame's player fills the tab
async function vbFull(tabId, frameId) {
  const go = (target, func, args) => chrome.scripting.executeScript({ target, func, args, injectImmediately: true, world: 'MAIN' });
  const tab = await chrome.tabs.get(tabId);
  // 1.5.56: the way used last time (the sound view keeps it): the whole tab, or the video on top
  // with the page below it (the page keeps a height pulled by hand for this tab)
  const { fullSplit } = await chrome.storage.local.get('fullSplit').catch(() => ({}));
  const split = fullSplit && fullSplit.on ? -1 : 0;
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
