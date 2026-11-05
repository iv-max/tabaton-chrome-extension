// Layouts: Classic (the core's own look), Compact and Edge to edge, from Settings › Layout

hook('style', () => {
  document.body.classList.toggle('lay-compact', settings.layout === 'compact');
  document.body.classList.toggle('lay-edge', settings.layout === 'edge');
});
