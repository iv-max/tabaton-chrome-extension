# Tabaton

A Chrome side-panel extension: windows, tab groups (nested too), tabs, sound and bookmarks in one panel.

## Install from this folder

1. Open `chrome://extensions` and turn on Developer mode.
2. Load unpacked, and pick this folder.
3. After `git pull`, press the reload arrow on the extension's card.

Keep the folder in the same place: Chrome ties the extension's saved data to the folder's path.

## Branches

- `main` — released versions
- `develop` — the next release, built from finished features
- `feature/…` — one change set each, merged into `develop` when done

## How the code is laid out

- `core/` — what store version 1.0.0 is made of: windows, groups and tabs, drag and drop, search,
  Recently closed, files, sleeping tabs. `core/feature.json` lists the permissions it uses.
- `features/<id>/` — one folder per feature of the store roadmap (`colors`, `layouts`, `styles`,
  `closedView`, `closedSelect`, `backup`, `reload`, `zoom`, `splitView`, `bookmarks`, `playingTabs`,
  `playingTabsPlus`, `audioRouting`, `memory`, `undoRedo`, `startFont`, `videoPeek`). Each has a `feature.json` (its permissions, which store version brings
  it, and the features it `requires`), its panel script, background script and styles. The core
  never calls a feature by name: features plug in through hooks (`hook(...)` in `core/core.js`,
  `HANDLERS` and `BG` in `background.js`). Where a page holds a feature's part inline, it is marked
  `@feature <id>` … `@end`; the marks stay flat, one after another, never one inside another.
- Sound is four features: `playingTabs` (the ♪ view: play/pause, the player, volume through the
  player, Full tab), `playingTabsPlus` (solo, the ducker, Autopause, Always show), `audioRouting`
  (Bypass, balance, device, the engine page) and `videoPeek` (Show video, a trial: the tab's video,
  small, under its name). The others plug into the first through `soundHook(...)` in its panel
  script and `SOUND_BG` in its background script, so any of them can be left out. Autopause puts its
  small listener into pages (`autopause-watch.js`) only while it is on somewhere.
- Undo / Redo (`undoRedo`) keeps one history per view: the tabs (read from what a click or a drop
  changed, `undoable`), the ♪ view and the bookmarks (their steps come through the core's `undoStep`).
- Words: every visible text is a key in `_locales/en/messages.json`, translated in `ru`, `es`, `de`.
  Settings › Language picks Tabaton's own language (else Chrome's); `TABATON_LANGS` in `core/i18n.js`
  lists the languages.
- Split view (`splitView`) draws two tabs Chrome shows side by side as one row through the core's
  `tabPair` hook, takes the drops on its halves itself (`ownDrop`), sends the other half along in a
  drag (`dragIds`) and puts a pair back together after a move (`tabsDropped`); a tab held over a tab
  makes a pair through `tabHold` / `tabsInto`. Chrome lets an extension read the pairs from 140,
  make and part them from 155; the feature offers only what the running Chrome can do.
- Loaded as it is (Load unpacked), the folder has every feature on: this is the working version.

## The Chrome Web Store build

`store/release.json` says which store version this is. Every feature whose `store` version has come
by then is in; a `features` list in it (`{ "id": true | false }`) can still pick them by hand. Then:

```
node tools/build-store.mjs
```

writes `dist/store-<version>/` and `dist/tabaton-store-<version>.zip` with only the core and the
features switched on, and stops if:

- a feature is in without one it requires;
- a permission is unknown to the build (it must be added to the build's table of install warnings,
  or to its list of permissions without one);
- a permission is asked for that nothing in the build uses (the store refuses those);
- an install warning would be new against `store/warnings.json` (it would switch the extension off
  for everyone until they accept it);
- anything of a feature left out is still there;
- a script does not parse.

The package then loses what only the build needs: every `feature.json` and the icons' SVG drawings.

A feature's default settings and icons live in the core's lists (`DEFAULT_SETTINGS` in
`core/core.js`, `ICONS` in `core/pieces.js`) between that feature's marks, so a build without the
feature does not carry them. A new setting of a feature goes between its marks there.

`node tools/build-roadmap.mjs --each-off` builds every store release of the roadmap in order
(each feature comes with the store version in its `feature.json`), and every set with one feature
left out (with the features that require it), and stops at the first that fails.

## Questions and the look of things

- The panel asks in its own box: `await ask('Close this window?\n\nSmall print', { ok: 'Close', danger: true })`
  and `await askText('Name', 'value')` (`core/dialog.js`). The browser's `confirm()`, `prompt()`
  and `alert()` are not used anywhere; a test checks that.
- Dark is the system's dark mode or the Dark style of Settings (the class `dark` on the page).
  A rule under `@media (prefers-color-scheme: dark)` needs its twin under `:root.dark`.

## GitHub Actions

- `.github/workflows/tests.yml` — on every push and pull request: every roadmap release builds,
  then all the browser tests run (the store builds are loaded and checked too). Content that
  already passed (the same tree, say a feature branch merged into `develop`) is not tested again;
  a newer push to the same branch cancels the run still going.
- `.github/workflows/store-release.yml` — the Run workflow button on `main`, or a tag `store-x.y.z`
  on a commit in `main` (matching `store/release.json`). Two jobs: `build` runs the tests and makes
  the zip with no rights at all (it installs the test tools from npm); `publish` takes the zip and
  is the only one that signs in to Google and writes to the repository. The store gets the zip
  first; the tag and the GitHub Release come after, so a failed upload leaves nothing marked as
  released and the run can simply be started again.
- Both run on `ubuntu-24.04` and install the Playwright pinned in `tests/package-lock.json` (`npm ci`).

## Tests

Browser tests live in `tests/` (see `tests/README.md`): `cd tests && npm ci && npx playwright install chromium && npm test`.
