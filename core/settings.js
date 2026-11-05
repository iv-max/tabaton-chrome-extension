// the ⋯ menu, the tips sheet, and the look Settings give the panel (each feature adds its part)

$('moreBtn').onclick = (e) => {
  const top = callHooks('moreMenu').flat();
  openMenu(e, [
    ...top, ...(top.length ? [null] : []),
    ['Save everything to bookmarks', saveAllToBookmarks],
    ['Export session to file', exportAll],
    ['Import from file', async () => $('importFile').click()],
    null,
    ['Show tips', async () => openSheet('tips', 'tipsClose'), null, 'help']
  ]);
};

// the look lives in CSS variables and classes, so changing it needs no redraw: each feature
// sets its own (colours, text, layout, sound, bookmarks)
function applyWindowStyle() {
  callHooks('style', document.documentElement.style);
}

function openSheet(id, focusId) {
  closeMenu();
  $(id).hidden = false;
  $(focusId).focus();
}
function closeSheets() { $('tips').hidden = true; }

$('tips').addEventListener('click', (e) => { if (e.target === $('tips')) closeSheets(); });
$('tipsClose').onclick = closeSheets;
