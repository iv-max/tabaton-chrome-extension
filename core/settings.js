// the ⋯ menu, the tips sheet, and the look Settings give the panel (each feature adds its part)

$('moreBtn').onclick = (e) => {
  const top = callHooks('moreMenu').flat();
  openMenu(e, [
    ...top, ...(top.length ? [null] : []),
    [tx('panel_save_everything_to_bookmarks'), saveAllToBookmarks],
    [tx('panel_export_session_to_file'), exportAll],
    [tx('panel_import_session_from_file'), async () => $('importFile').click()],
    null,
    // a feature may put its own line here (the tips on hover); else the sheet of tips
    callHooks('tipsItem').find(Boolean) || [tx('panel_show_tips'), async () => openSheet('tips', 'tipsClose'), null, 'help'],
    [tx('panel_whats_new'), async () => openSheet('news', 'newsClose')],
    [tx('panel_report_a_bug'), reportBug],
    [tx('panel_rate_tabaton'), () => chrome.tabs.create({ url: STORE_PAGE + '/reviews' })]
  ]);
};

// the store page (the same for every copy, whatever its own id: a copy loaded from a folder has
// another) and where bug reports go
const STORE_PAGE = 'https://chromewebstore.google.com/detail/kfhljmejlgjfokachohpeeeighehhnbo';
const HELP_MAIL = 'tabaton.help@gmail.com';
// a letter in the person's own mail program, with the versions already written in; nothing is
// sent by the extension itself
async function reportBug() {
  const chromeVer = (navigator.userAgent.match(/Chrome\/([\d.]+)/) || [])[1] || tx('panel_unknown');
  const body = tx('panel_bug_body', chrome.runtime.getManifest().version, chromeVer);
  await chrome.tabs.create({ url: `mailto:${HELP_MAIL}?subject=${encodeURIComponent(tx('panel_bug_subject'))}&body=${encodeURIComponent(body)}` });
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
