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

## Tests

Browser tests live in `tests/` (see `tests/README.md`): `cd tests && npm install && npx playwright install chromium && npm test`.
