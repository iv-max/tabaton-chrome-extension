// the ⋯ menu, the tips sheet, and the look Settings give the panel (each feature adds its part)

$('moreBtn').onclick = (e) => {
  const top = callHooks('moreMenu').flat();
  openMenu(e, [
    ...top, ...(top.length ? [null] : []),
    ['Save everything to bookmarks', saveAllToBookmarks],
    ['Export session to file', exportAll],
    ['Import from file', async () => $('importFile').click()],
    null,
    ['Show tips', async () => openSheet('tips', 'tipsClose'), null, 'help'],
    ["What's new", async () => openSheet('news', 'newsClose')],
    ['Report a bug', reportBug],
    ['Rate Tabaton', () => chrome.tabs.create({ url: STORE_PAGE + '/reviews' })]
  ]);
};

// the store page (the same for every copy, whatever its own id: a copy loaded from a folder has
// another) and where bug reports go
const STORE_PAGE = 'https://chromewebstore.google.com/detail/kfhljmejlgjfokachohpeeeighehhnbo';
const HELP_MAIL = 'tabaton.help@gmail.com';
// a letter in the person's own mail program, with the versions already written in; nothing is
// sent by the extension itself
async function reportBug() {
  const chromeVer = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || 'unknown';
  const body = `What happened:\n\n\nWhat I expected:\n\n\n---\nTabaton ${chrome.runtime.getManifest().version}, Chrome ${chromeVer}`;
  await chrome.tabs.create({ url: `mailto:${HELP_MAIL}?subject=${encodeURIComponent('Tabaton: bug report')}&body=${encodeURIComponent(body)}` });
}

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
function closeSheets() { $('tips').hidden = true; $('news').hidden = true; }

$('tips').addEventListener('click', (e) => { if (e.target === $('tips')) closeSheets(); });
$('tipsClose').onclick = closeSheets;
$('news').addEventListener('click', (e) => { if (e.target === $('news')) closeSheets(); });
$('newsClose').onclick = closeSheets;
