# Tests

Browser tests for Tabaton. Each one starts a real Chromium with the extension
loaded from the folder above, opens a few test pages from `site/`, opens the side panel as a page
and works it with the mouse, the way a person would. Every check prints PASS or FAIL.

## First time

You need Node.js 18 or newer. In this `tests` folder:

```
npm ci
npx playwright install chromium
```

`npm ci` installs exactly the Playwright written in `package-lock.json`, the same one GitHub Actions
uses, so a new Playwright never breaks the tests by itself. To move to a newer one on purpose:
`npm install --save-dev --save-exact playwright@<version>`, run the tests, and commit both files.

## Running

```
npm test
```

This runs every `*.test.mjs` file one after another and prints a total at the end.
One file on its own: `node memory-alert.test.mjs`.

Screenshots for looking at by eye are saved in `tests/output` (not kept in git; safe to delete).

## Files

Files are named by what they check, not by the version that brought it (until 1.5.56 some were
named `fixes-<version>`; the tests of old store releases 1.2.1, 1.2.5 and 1.4.0 were removed then).

| File | What it checks |
| --- | --- |
| `drag-and-layout.test.mjs` | Nesting and un-nesting groups by drag and drop, moving groups to the bottom, tab and window order, long names, window frames, the first Settings |
| `search-and-settings.test.mjs` | Search highlighting, the counter sample, panel and window colours, group tint |
| `memory-alert.test.mjs` | The memory alert: the setting and its sample, a heavy tab, its group, the group around it and the window pulsing, the limit field |
| `look.test.mjs` | Counters order, centred arrows, folding animation, fading names, the three layouts, header / frame / buttons / group colours, style slots, line height, condensed letters and text size, Chrome styles |
| `closed-and-windows.test.mjs` | Closed tabs and empty closed sections; a whole window dropped into a group, at a spot inside a group, between tabs and onto another window |
| `export.test.mjs` | Export of a session, one window and one group; import of one window (opens at once) and of a session (asks; all in one window with windows as groups and their groups nested); an open menu keeping clicks off the list |
| `sound.test.mjs` | The sound view: which tabs it lists (a stuck page open does not hold it up), play/pause, Solo, ×, Bypass on by default, hints, the ducker, Bypass all, Default, search, the way back |
| `sessions-and-backup.test.mjs` | Backup thinning rules and fingerprint, closed lists as tabs, a big text size, a reopened window recognised, the last session after a Chrome restart |
| `search-history-and-settings.test.mjs` | Recent searches (a click beside the list only closes it), the go-to dot on folded windows and groups, the speaker left of a playing tab's icon, the Settings sections and rows, the Settings window glued to the panel |
| `video-and-reload.test.mjs` | Full tab (a video stretched over its own tab, back with the button or Esc), a sound tab's row staying put when it opens, Auto-reload: the form, the green mark and its time, the × that stops it, the random timing rule |
| `bottom-line-bookmarks-and-player.test.mjs` | The line at the bottom (counts, memory, the speedometer and the load), B and the bookmarks view, the Add Bookmarks button setting, bigger tab buttons, a drag held over a folded window opening it, the Merge label above the header, the player in the sound view (time, progress, ±10 s, speed, next through the page's media key, volume on Bypass), the play/pause for everything, Show time always |
| `store-build.test.mjs` | The store build: every roadmap release and every set with one feature left out builds, loads and draws its panel and Settings without an error; store 1.0.0 (the core alone) passes the build's checks, asks only for the core's permissions, runs on its own (tree, search, closed lists, a tab's menu) with no B, ♪, speedometer, Settings, auto-reload or memory; with every feature on it asks for the same permissions as the repository; a build that would add an install warning is refused; without a list in release.json the release number picks the features (1.4.1, 1.6.1); a feature without one it requires is refused; a permission the build does not know stops it |
| `look-sound-zoom.test.mjs` | The open tab's background and Settings › Active tab (colour and opacity, frame, pulse), the picked closed list lighter than its header, the tabs' memory as an amount, unselectable button text, Save everything to bookmarks into the Tabaton folder, the store summary in the manifest, the sound view's always-shown rows, the play/pause next to Bypass, the full tab's corners in the tab list, the device list read again, settings that stay inside the panel at the biggest text, the zoom of each tab |
| `speed.test.mjs` | 100 tabs in 4 windows: drawing the whole list stays under 200 ms, and the panel shows its tabs soon after it opens (the numbers are printed) |
| `bookmarks-drag-and-look.test.mjs` | Bookmarks dragged to a spot, into a folder and into a top folder (several picked at once too), a folded folder opening under a held drag, a folder never going into itself, the trash can with Undo, Delete, the Tabaton T in place of B and ♪, the faint pink sound view buttons, Settings › Bookmarks (background, opacity) and the version line |
| `zoom-sleep-and-sound-modules.test.mjs` | The zoom as the last thing on a tab's row, not moving on hover with the memory and buttons left of it; 💤 left of a sleeping tab's icon (a pinned one keeps it on the right); the whole sound tab lighting up wherever the pointer is on it; the three sound modules each bringing their part of an open tab, the second row and the bottom line |
| `full-tab-and-speed.test.mjs` | Full tab on a course-like page (the player in a frame from another site inside another frame, under a menu, a field and a fixed bar): the video covers them all, our corner button and Esc (in the player or on the page) put the whole tab back and the panel notices; the speed picked in the panel holds against a player that puts its own back, until the player's own menu is used |
| `drag-card-and-home-view.test.mjs` | The card a dragged tab, group or window becomes, handed to Chrome as the picture it carries (icon and name only, tilted, shadow, narrower, drawn out of sight with room for its shadow, the row left faded); a group dropped above or below a loose tab, in another window and in its own; Settings › Home view and Add pulsation each on one line; Add Zoom button; the text, background and frame pulses (the row keeps its size); the panel opening on Music, on the last view within an hour, and on the home view after it |
| `rename-ask-and-style-presets.test.mjs` | Version 1.43: a tab renamed twice keeps the second name; snapshots with nothing changed write nothing and one change redraws the list once; the panel's own questions (`ask`, `askText`) with Enter and Esc, and no `confirm()` / `prompt()` left in any script; a new tab slides in; ⋯ What's new, Report a bug, Rate; Settings › Styles: Default, Follow Chrome, Dark, Color on one line at every width, Dark without the system, the back / forward arrows (one step per drag, 20 kept, kept while Chrome runs), Default turning dark with the system; the store package without `feature.json`, SVG drawings or any feature's settings |
| `split-closed-full.test.mjs` | Version 1.44: split view as one row (no buttons with nobody on it; a half pointed at grows, the other keeps its icon and two letters; eased), ⇄ swapping the halves, the pair dragged together, ✋ pulling one tab out, a tab dropped on a half taking its place, a tab held over a tab making a pair, the half's menu, nothing of it without Chrome 155 (Chrome's split view API is given to the panel by hand, see the file); several closed tabs picked (Cmd / Ctrl, Shift, Esc), Delete from list in red with Undo, Open in new group; the outline of a held drag in 1.5 s, eased; Full tab's play / pause and speed on the video (the speed holding against the player); Use last view whole at every width |
| `group-drop-and-split-pull.test.mjs` | Version 1.45 (the spot over the parent's tabs as 1.46 has it): a group carried into an open group shows its line where it lands, the list around never stays lit, nested groups reorder inside their parent; ✋ (first, larger) puts a tab pulled out of its pair right above or below the pair, also when the pair is last in its window and on the row beside it, the pair parted first; a wider middle; the outline of a held drag on the open tab; a card let go where nothing changes glides back onto its row; Active tab › Text as a wave along the letters; the store build 1.2.0 (its features, the 1.0 permissions, What's new in 1.2) |
| `group-spot-and-closed-pick.test.mjs` | Version 1.46: a group carried into an open group lands anywhere among that group's tabs (the line at the very spot, top and bottom, beside nested groups, moving inside, from another window), keeps that spot when tabs are moved by a drop, after the panel opens again and by address when tab ids are new, and in the exported file; several closed windows, groups or sessions picked by their headers (Cmd / Ctrl, Shift, Esc, one kind at a time), Restore / Open in this window, Delete from list with Undo; a fresh install starts with the text pulse and Recently closed as tabs, and its text one pixel smaller than Chrome's tab titles, once (the test browser has no system font, so there it is the usual 14); `launch()` keeps the usual 14 for the other files (`firstRun: true` lets the first start measure) |
| `header-undo-and-window-merge.test.mjs` | Version 1.5.0: the header (Search and Content only until the search is clicked, then the Everywhere tag with its own list; a long search wraps; Content off for Closed only; the three glued pairs, Undo greyed); Undo / Redo of a moved tab (note right of the arrows), a closed tab (reopened at its place, out of Recently closed), a record taken off Recently closed; a window dropped on another asks Merge / Move as new group (no "at this spot"), Move as new group makes one group named after the window, and Undo puts the window back; session windows fold open with their groups, Open window as a group (nested), Restore as single window with groups |
| `autopause-history-and-language.test.mjs` | Autopause; ↶ ↷ in the sound view and in the bookmarks (each with its own history); the bookmarks' two ways to search; Sessions' rows that keep still under the pointer and ↺ that asks; closed groups opened as a copy; words in each language's own capitals; Settings › Language; German and Russian at the panel's narrowest; Show video |
| `autopause-mute-and-playing-frame.test.mjs` | AutoPause never mutes and no tab stays silenced by Tabaton; a tab muted in Chrome says so in the sound view and one click unmutes it; tabs keep their places on play and pause; a frame round the playing tab; one ↺ with a question in Recently closed |
| `full-tab-on-top-and-silent-video.test.mjs` | A video nobody has started yet shows in the sound view (a short silent loop does not); a speed picked in the panel survives the player's click layer; the playing tab lighter; Full tab with the video on top and the page below (the line dragged, the height kept for the tab, a lesson in frames, the video taken off the page) |
| `closed-search-and-window-marks.test.mjs` | Search finds closed tabs, groups and windows; × and Esc empty the search; Chrome's own closing and opening of tabs can be taken back; each window's colour and number, the one in focus standing out; a bigger sound view; Full tab with the video on top, on a page with YouTube's rules too; the button on a video; players that make their video only after the first press |
| `window-marks-and-sound-rows.test.mjs` | The window's mark in place of the number in "Win 2"; the window in focus without an outline, nothing folding by itself; the toolbar icon with the mark in its corner; the sound view's rows on one line at the biggest text |
| `full-tab-youtube.test.mjs` | Full tab on a page built like YouTube's watch page: the player's own box stretched, no scroll bar on the whole tab, the video on top with the page below starting at the title, back and forth the same every time, Esc giving the page back |
| `i18n.test.mjs` | Translations' base (1.5.0): `tools/check-i18n.mjs` (every key used is in `_locales/en/messages.json`, no orphans, placeholders match); the panel shows words, not keys; a count picks its plural form; a missing key shows as itself |
| `lib.mjs` | Shared setup: test page server, Chromium with the extension, the Settings page, PASS and FAIL. The panel's own questions are answered yes at once (set `window.__askByHand = true` in the page to answer them in the test) |
| `site/` | The test pages. `heavy.html` holds about 160 MB of script memory, `media.html` plays a quiet tone (`?paused` stops it after a moment), `stuck.html?stuck` keeps its page busy for a minute, `video.html` plays a small video drawn on the page, `long.html` a 30-second tone with its own "next" media key |

Capturing a tab's sound (Bypass off) needs a real click on the extension and a permission
prompt, which a test browser cannot give, so that part is checked by hand.

## Before publishing to the Chrome Web Store

Chrome ignores this folder when the extension runs. The store upload is made by
`node tools/build-store.mjs` (see the README one folder up), not by zipping this folder.
