// Favourites (★), the background's part: what is starred is kept when the closed lists are cleared
// or trimmed (closed tabs by their address; a closed window by its record, or for a starred tab in it)
BG.keep.push(async () => {
  const { favs = {} } = await chrome.storage.local.get('favs');
  const t = favs.t || {}, w = favs.w || {};
  return (kind, r) => {
    if (!r) return false;
    if (kind === 't') return !!t[r.url];
    if (kind === 'w') return !!w[r.wuid] || (r.tabs || []).some((x) => x && t[x.url]);
    return false;
  };
});
