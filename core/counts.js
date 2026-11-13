// The counts: a window's or group's counter ("16t/2g"; features add after it, memory "0.3G"),
// and the line at the very bottom of the panel (windows, groups, tabs; features add their part,
// and a feature's own view writes its own line)

function countSpan(kind, id, counts, extra = '') {
  const sp = el('span', 'rowcount perfcount');
  sp.dataset.pk = kind;
  sp.dataset.pid = String(id);
  sp.dataset.base = counterBase(counts);
  sp.dataset.extra = extra;
  fillCount(sp);
  return sp;
}
function fillCount(sp) {
  const parts = callHooks('counts', sp.dataset.pk, Number(sp.dataset.pid)).flat().filter(Boolean);
  const base = sp.dataset.base;
  sp.replaceChildren(base, base && parts.length ? '/' : '', ...parts, sp.dataset.extra);
}

function paintFoot() {
  const box = $('stats');
  if (!data) return;
  const own = callHooks('footView').find((x) => x != null);
  if (own != null) { box.textContent = own; box.title = ''; return; }
  const liveN = Object.values(data.items).filter((x) => x.live).length;
  const tabsN = data.windows.reduce((n, w) => n + w.tabCount, 0);
  const parts = [tx('panel_windows', data.windows.length), tx('panel_groups_2', liveN), tx('panel_tabs', tabsN)];
  const tips = [];
  for (const more of callHooks('foot')) if (more) { parts.push(...more.parts); tips.push(...more.tips); }
  box.textContent = parts.join(' · ');
  box.title = tips.join('\n');
}
