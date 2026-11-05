// Text styles in the panel: line height and letter width and height from Settings › Styles › Text
// (the five style slots that save them live in the Settings window)

hook('style', (root) => {
  root.setProperty('--lh', String(Math.round(lineSpacing(settings) * 1000) / 1000));
  const lw = letterWidthOf(settings), lhs = letterHeightOf(settings);
  root.setProperty('--lw', String(lw / 100));
  root.setProperty('--lhs', String(lhs / 100));
  document.body.classList.toggle('squash', lw !== 100 || lhs !== 100);
});
