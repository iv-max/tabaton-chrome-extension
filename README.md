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
  `closedView`, `backup`, `reload`, `bookmarks`, `sound`, `memory`). Each has a `feature.json`
  (its permissions and which store version brings it), its panel script, background script and
  styles. The core never calls a feature by name: features plug in through hooks (`hook(...)` in
  `core/core.js`, `HANDLERS` and `BG` in `background.js`). Where a page holds a feature's part
  inline, it is marked `@feature <id>` … `@end`.
- Loaded as it is (Load unpacked), the folder has every feature on: this is the working version.

## The Chrome Web Store build

`store/release.json` says which store version this is and which features are in it. Then:

```
node tools/build-store.mjs
```

writes `dist/store-<version>/` and `dist/tabaton-store-<version>.zip` with only the core and the
features switched on, and stops if:

- a permission is asked for that nothing in the build uses (the store refuses those);
- an install warning would be new against `store/warnings.json` (it would switch the extension off
  for everyone until they accept it);
- anything of a feature left out is still there;
- a script does not parse.

## Tests

Browser tests live in `tests/` (see `tests/README.md`): `cd tests && npm install && npx playwright install chromium && npm test`.
