// Colours, and the Settings window they are chosen in: the ⋯ menu's "Settings", the window glued
// to the panel (features/colors/settings-page.js is its inside), and the panel's colours.

hook('moreMenu', () => [[tx('settings_settings'), openSettingsWindow, null, 'gear']]);

// Settings open in a small window glued to the left edge of this panel, as tall as the panel,
// so every change can be watched here as it happens; the window keeps itself in place
// (settings-page.js) and closes when you click back in Chrome
function notePanelBox() { return chrome.storage.local.set({ panelBox: { w: window.innerWidth, h: window.innerHeight } }); }
let boxTimer = 0;
addEventListener('resize', () => { clearTimeout(boxTimer); boxTimer = setTimeout(notePanelBox, 300); });

async function openSettingsWindow() {
  const url = chrome.runtime.getURL('features/colors/settings.html');
  const open = (await chrome.runtime.getContexts({ contextTypes: ['TAB'] })).find((c) => (c.documentUrl || '').startsWith(url));
  if (open && open.windowId >= 0) {
    await chrome.windows.update(open.windowId, { focused: true });
    return;
  }
  const cur = await chrome.windows.getCurrent();
  await notePanelBox();
  const { settingsW } = await chrome.storage.local.get('settingsW');
  // as wide as the panel, unless you made it wider (up to one and a half of it)
  const pw = window.innerWidth;
  const width = Math.min(Math.round(pw * 1.5), Math.max(pw, settingsW || pw));
  const height = Math.min(window.innerHeight, cur.height || window.innerHeight);
  // the side panel sits at the right edge of the browser window and runs to its bottom; Settings
  // stand 5 px left of it; a window too near the screen's edge for that gets Settings at the edge
  const sx = screen.availLeft || 0, sy = screen.availTop || 0;
  const left = Math.max(sx, (cur.left || 0) + (cur.width || 1200) - pw - 5 - width);
  const top = Math.max(sy, (cur.top || 0) + (cur.height || 800) - height);
  const opts = { url: url + '?host=' + cur.id, type: 'popup', width, height, left, top, focused: true };
  try { await chrome.windows.create(opts); }
  catch (e) { await chrome.windows.create({ url: opts.url, type: 'popup', width, height, focused: true }); }
}


// the panel's colours: header, frame, buttons, window background and the panel's own tint, the
// open tab (colors.js works them out, the samples in Settings use the same)
hook('style', (root) => {
  applyScheme();
  const c = colorsNow();
  putVars(root, windowVars(c));
  const at = activeTabVars(c, isDark());
  putVars(root, at.vars);
  for (const [k, on] of Object.entries(at.classes)) document.body.classList.toggle(k, on);
  // the picked list among the closed ones: on a white header, light grey instead of a lighter shade
  const head = /^#[0-9a-f]{6}$/i.test(c.headBg || '') ? parseInt(c.headBg.slice(1), 16) : null;
  const white = head != null && [16, 8, 0].every((sh) => ((head >> sh) & 255) >= 240);
  putVars(root, { '--picked': white ? (isDark() ? '#3c4043' : '#e3e5e8') : '' });
});

// a group's colour at the saturation picked in Settings › Groups (render.js asks for it)
hook('groupColor', (color) => groupTone(color, colorsNow()));

// what lies under a group's tabs: the group background and, on top of it, the faint wash of the
// group's own colour; with the wash on, the base is the theme's background, so at full opacity
// only the wash shows and lower values let the window background through

hook('groupWash', (color, live) => {
  const c = colorsNow();
  const layers = [];
  if (c.groupTint && live) {
    const t = fade(color, TINT[c.tintLevel] || TINT[3]);
    layers.push(`linear-gradient(${t}, ${t})`);
  }
  if (c.groupAlpha) {
    const base = !c.groupTint && c.groupBg
      ? fade(c.groupBg, c.groupAlpha / 100)
      : `color-mix(in srgb, var(--bg) ${c.groupAlpha}%, transparent)`;
    layers.push(`linear-gradient(${base}, ${base})`);
  }
  return layers.join(', ');
});
