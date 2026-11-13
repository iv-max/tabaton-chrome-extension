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


// the panel's colours: header, frame, buttons, window background and the panel's own tint
hook('style', (root) => {
  applyScheme();
  const c = colorsNow();
  const set = (k, v) => (v ? root.setProperty(k, v) : root.removeProperty(k));
  const ink = (hex) => (needsDarkText(hex) ? '#202124' : '#ffffff');
  set('--head-bg', c.headBg);
  set('--head-fg', c.headBg ? ink(c.headBg) : '');
  set('--head-accent', c.headBg ? (needsDarkText(c.headBg) ? '#1a73e8' : '#d2e3fc') : '');
  set('--win-frame', c.frameLink ? 'var(--head-bg, var(--hover))' : c.frame);
  const btn = c.btnLink ? c.headBg : c.btnBg;
  set('--btn-bg', c.btnLink ? 'var(--head-bg, var(--hover))' : c.btnBg);
  set('--btn-fg', btn ? ink(btn) : '');
  root.setProperty('--win-bg', c.bgAlpha ? fade(c.bg, c.bgAlpha / 100) : 'transparent');
  root.setProperty('--panel-tint', c.panelAlpha ? fade(c.panelBg, c.panelAlpha / 100) : 'transparent');

  // the open tab (Settings › Active tab): your colour at its opacity, or on its own a lighter
  // shade where the window or panel has a colour and light grey on white; a frame; a pulse
  const a = Number.isFinite(Number(c.activeAlpha)) ? Math.min(100, Math.max(0, Number(c.activeAlpha))) / 100 : 1;
  const tinted = !isDark() && (c.bgAlpha > 0 || c.panelAlpha > 0);
  set('--active-bg', /^#[0-9a-f]{6}$/i.test(c.activeBg || '') ? fade(c.activeBg, a)
    : tinted ? `rgba(255, 255, 255, ${Math.round(60 * a) / 100})`
    : a !== 1 ? `color-mix(in srgb, var(--fg) ${Math.round(8 * a * 10) / 10}%, transparent)` : '');
  set('--active-frame-w', c.activeFrame ? '1.5px' : '');
  const frameColor = /^#[0-9a-f]{6}$/i.test(c.activeFrameColor || '') ? c.activeFrameColor : 'var(--accent)';
  set('--active-frame', c.activeFrame ? frameColor : '');
  set('--active-frame-c', frameColor);
  // the pulse (Settings › Active tab › Add pulsation): the text, the background, the frame, or
  // several; a background pulse set before 1.39 (one Pulse box) carries on
  document.body.classList.toggle('activepulse', c.activePulseBg != null ? !!c.activePulseBg : !!c.activePulse);
  document.body.classList.toggle('pulsetext', !!c.activePulseText);
  document.body.classList.toggle('pulseframe', !!c.activePulseFrame);
  document.body.classList.toggle('activeframe', !!c.activeFrame);
  // the picked list among the closed ones: on a white header, light grey instead of a lighter shade
  const head = /^#[0-9a-f]{6}$/i.test(c.headBg || '') ? parseInt(c.headBg.slice(1), 16) : null;
  const white = head != null && [16, 8, 0].every((sh) => ((head >> sh) & 255) >= 240);
  set('--picked', white ? (isDark() ? '#3c4043' : '#e3e5e8') : '');
});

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
