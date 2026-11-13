// the Content search: looking for text inside open pages

function findInPage(needle) {
  const text = document.body ? document.body.innerText : '';
  return text.toLowerCase().includes(needle);
}

async function scanPages(q) {
  if (deep.query === q && !deep.running) return;
  deep.query = q;
  deep.ids = new Set();
  deep.running = true;
  deep.scanned = 0;
  const tabs = (await chrome.tabs.query({})).filter((t) => /^https?:/.test(t.url || ''));
  deep.total = tabs.length;
  updateDeepState();
  for (let i = 0; i < tabs.length; i += 8) {
    if (deep.query !== q) return;
    await Promise.all(tabs.slice(i, i + 8).map(async (t) => {
      try {
        const [r] = await visitPage({ tabId: t.id }, findInPage, [q.toLowerCase()]);
        if (r && r.result) deep.ids.add(t.id);
      } catch (e) { /* sleeping or protected page */ }
      deep.scanned++;
    }));
    updateDeepState();
    render();
  }
  deep.running = false;
  updateDeepState();
  render();
}

function updateDeepState() {
  const label = $('contentLabel');
  const btn = $('contentBtn');
  btn.setAttribute('aria-pressed', String(ui.deep));
  if (!ui.deep || !ui.query) { label.textContent = tx('panel_content'); return; }
  if (ui.query.length < 3) { label.textContent = tx('panel_3_chars'); return; }
  label.textContent = deep.running ? `${deep.scanned}/${deep.total}` : txp('panel_hits', deep.ids.size);
}

let deepTimer = null;
function scheduleScan() {
  clearTimeout(deepTimer);
  if (!ui.deep || ui.query.length < 3) { updateDeepState(); return; }
  deepTimer = setTimeout(() => scanPages(ui.query), 500);
  updateDeepState();
}
