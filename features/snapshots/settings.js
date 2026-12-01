// Settings › Snapshots (Recently restored): on or off, and how many snapshots of each window,
// group or session are kept (1–5; the newest)
const SNP_SET = { setSnapWin: 'snapWin', setSnapGroup: 'snapGroup', setSnapSess: 'snapSess' };
async function snpSetFill() {
  const { settings: saved = {} } = await chrome.storage.local.get('settings');
  const s = { ...DEFAULT_SETTINGS, ...saved };
  const on = s.snapOn !== false;
  $('setSnapOn').checked = on;
  for (const [id, key] of Object.entries(SNP_SET)) {
    const n = Math.min(5, Math.max(1, Math.round(Number(s[key])) || 1));
    $(id).value = String(n);
    $(id).disabled = !on;
  }
}
$('setSnapOn').onchange = (e) => save({ snapOn: e.target.checked });
for (const [id, key] of Object.entries(SNP_SET)) $(id).onchange = (e) => save({ [key]: Number(e.target.value) });
chrome.storage.onChanged.addListener((c, area) => { if (area === 'local' && c.settings) snpSetFill(); });
snpSetFill();
// "i" by Enable snapshots: the explanation shows, a second press hides it; hidden at every opening
$('setSnapInfo').onclick = () => {
  const show = $('setSnapAbout').hidden;
  $('setSnapAbout').hidden = !show;
  $('setSnapInfo').setAttribute('aria-expanded', String(show));
};
