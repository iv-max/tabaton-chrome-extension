// Start text size: on a fresh install the panel's text starts one pixel smaller than the names of
// Chrome's own tabs, so it sits well beside them. Chrome draws those names in the system's font for
// window text (13 px on a Mac, 12 on Windows unless the system's text is set larger). A page can
// read it as the "menu" font (Windows: the system's menu font, the same size; Mac: 13 px), or the
// "message-box" font (Mac: 13 px). 16 is a page's own default, not the system's: then, or for a
// size that cannot be read, the usual 14 stays. Only once: A− / A+ change it as always, and a size
// already chosen is kept.

function startFontPx() {
  const read = (font) => {
    const probe = document.createElement('span');
    probe.style.cssText = 'position:absolute;visibility:hidden';
    probe.style.font = font;
    probe.textContent = 'Tab';
    document.body.append(probe);
    const px = parseFloat(getComputedStyle(probe).fontSize);
    probe.remove();
    return px;
  };
  const menu = read('menu');
  const px = menu !== 16 ? menu : read('message-box');
  return px >= 9 && px <= 24 && px !== 16 ? Math.min(18, Math.max(11, Math.round(px) - 1)) : ZOOM_DEFAULT;
}

async function startFontApply() {
  const { startFont, zoom } = await chrome.storage.local.get(['startFont', 'zoom']);
  if (startFont !== 'measure') return;
  await chrome.storage.local.remove('startFont');
  if (!zoom) await setZoom(startFontPx());
}
hook('start', startFontApply);
// the panel may open before the install's note is written (it opens at once on a fresh install):
// then the note, when it comes, is taken up right away
chrome.storage.onChanged.addListener((ch, area) => {
  if (area === 'local' && ch.startFont && ch.startFont.newValue === 'measure') startFontApply().catch(() => {});
});
