// Words on the screen come from _locales/<language>/messages.json, never from the code:
//
//   tx('panel_close_tab')                    → "Close tab"
//   tx('panel_moved_into', name)            → "Moved into $NAME$." with the name put in
//   txp('panel_moved_tabs', 5, name)        → panel_moved_tabs_one / _few / _many / _other, by the
//                                             language's own number rules (Intl.PluralRules)
//   <button data-i18n="panel_close">        → its text; data-i18n-title, -aria, -placeholder, -tip its
//                                             tooltip, label, placeholder, slider tip; data-i18n-html keeps the
//                                             message's own <b> / <kbd> / <a> marks
//
// The language is Chrome's own, through chrome.i18n (instant, nothing to load), unless Settings ›
// Language picked another one for Tabaton alone (settings.lang). That one is kept in localStorage
// too, so every page reads that language's words (and English under them) before its first line
// of code runs; the background, which has no localStorage, reads it from the settings and swaps
// its words a moment after it starts. A word missing in the picked language shows in English; one
// missing in English shows its key, so it is seen.

// the languages Tabaton has words for, each named in itself (a new _locales folder adds a line)
const TABATON_LANGS = { en: 'English', ru: 'Русский', es: 'Español', de: 'Deutsch' };

const i18n = (() => {
  const ui = chrome.i18n.getUILanguage();
  let lang = ui;
  let pick = null, en = null;
  // the language this page was asked for as it started ('' for Chrome's own)
  let asked = '';
  try { asked = (typeof localStorage !== 'undefined' && localStorage.getItem('tabatonLang')) || ''; } catch (e) { /* a service worker */ }
  lang = asked || ui;
  const file = (code) => chrome.runtime.getURL('_locales/' + code.replace('-', '_') + '/messages.json');
  // only a language other than Chrome's needs its own dictionary, read at once from the extension
  const read = (code) => {
    try {
      const x = new XMLHttpRequest();
      x.open('GET', file(code), false);
      x.send();
      return x.status === 200 || x.status === 0 ? JSON.parse(x.responseText) : null;
    } catch (e) { return null; }
  };
  if (lang !== ui && typeof XMLHttpRequest !== 'undefined') {
    pick = read(lang) || read(lang.split('-')[0]);
    en = read('en');
    if (!pick) lang = ui;
  }
  let rules = new Intl.PluralRules(lang);
  // the background: the language from the settings, read after it starts (and when it changes)
  if (typeof XMLHttpRequest === 'undefined' && typeof fetch === 'function' && chrome.storage) {
    const load = async (want) => {
      try {
        if (!want || want === ui) { pick = null; en = null; lang = ui; rules = new Intl.PluralRules(ui); return; }
        const get = (code) => fetch(file(code)).then((r) => r.json()).catch(() => null);
        const [p, e] = await Promise.all([get(want), get('en')]);
        if (p) { pick = p; en = e; lang = want; rules = new Intl.PluralRules(want); }
      } catch (e) { /* stays Chrome's */ }
    };
    chrome.storage.local.get('settings').then(({ settings }) => load(settings && settings.lang)).catch(() => {});
    chrome.storage.onChanged.addListener((ch, area) => {
      if (area === 'local' && ch.settings && (ch.settings.newValue || {}).lang !== (ch.settings.oldValue || {}).lang) load((ch.settings.newValue || {}).lang);
    });
  }
  // a message with its $NAME$ marks filled from the arguments (as chrome.i18n does it)
  const fill = (m, subs) => {
    if (!m) return '';
    let s = m.message;
    if (m.placeholders) {
      s = s.replace(/\$([A-Za-z0-9_@]+)\$/g, (all, name) => {
        const p = m.placeholders[name.toLowerCase()];
        return p ? p.content.replace(/\$(\d)/g, (x, d) => (subs[d - 1] == null ? '' : String(subs[d - 1]))) : all;
      });
    }
    return s.replace(/\$\$/g, '$');
  };
  const get = (key, subs) => {
    if (pick) return fill(pick[key], subs) || fill(en && en[key], subs);
    return chrome.i18n.getMessage(key, subs.map(String));
  };
  return {
    get lang() { return lang; },
    asked,
    tx: (key, ...subs) => get(key, subs) || key,
    txp: (key, n, ...subs) => get(key + '_' + rules.select(n), [n, ...subs]) || get(key + '_other', [n, ...subs]) || key,
    // one pass over a page (or a piece of one) at load: its marked texts, tooltips, labels
    page(root = document) {
      // the page says which language it is in (lines break and hyphenate by that language's rules)
      if (root === document && document.documentElement) document.documentElement.lang = lang;
      for (const node of root.querySelectorAll('[data-i18n],[data-i18n-html],[data-i18n-title],[data-i18n-aria],[data-i18n-placeholder],[data-i18n-tip]')) {
        const d = node.dataset;
        if (d.i18n) node.textContent = get(d.i18n, []) || d.i18n;
        if (d.i18nHtml) node.innerHTML = get(d.i18nHtml, []) || d.i18nHtml;
        if (d.i18nTitle) node.title = get(d.i18nTitle, []) || d.i18nTitle;
        if (d.i18nAria) node.setAttribute('aria-label', get(d.i18nAria, []) || d.i18nAria);
        if (d.i18nPlaceholder) node.placeholder = get(d.i18nPlaceholder, []) || d.i18nPlaceholder;
        if (d.i18nTip) node.dataset.tip = get(d.i18nTip, []) || d.i18nTip;
      }
    }
  };
})();
// (tx, not t: t is everywhere the name of a tab)
const tx = i18n.tx;
const txp = i18n.txp;
if (typeof document !== 'undefined') i18n.page();
