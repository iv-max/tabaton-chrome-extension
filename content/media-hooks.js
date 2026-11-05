// Runs in every page, in the page's own world, before the page's scripts. It only notes which
// media keys (next, previous…) the page itself answers to, so the panel's ⏮ ⏭ can press them
// and stay greyed out on pages that have none. It changes nothing on the page.
(() => {
  const ms = navigator.mediaSession;
  if (!ms || ms.__tgp || typeof ms.setActionHandler !== 'function') return;
  const handlers = {};
  const set = ms.setActionHandler.bind(ms);
  Object.defineProperty(ms, '__tgp', { value: handlers });
  ms.setActionHandler = (action, fn) => {
    if (fn) handlers[action] = fn; else delete handlers[action];
    return set(action, fn);
  };
})();
