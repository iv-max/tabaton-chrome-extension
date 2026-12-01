// Settings › History: how many steps ↶ can take back (10 to 50; 20 unless chosen)
async function undoSetFill() {
  const { settings: saved = {} } = await chrome.storage.local.get('settings');
  const n = Number({ ...DEFAULT_SETTINGS, ...saved }.undoMax);
  $('setUndoMax').value = String([10, 20, 30, 40, 50].includes(n) ? n : 20);
}
$('setUndoMax').onchange = (e) => save({ undoMax: Number(e.target.value) });
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) undoSetFill(); });
undoSetFill();
