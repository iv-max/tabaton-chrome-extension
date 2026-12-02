# Tabaton: what changed in each version

The newest version is first. Each version is a short list; the store description is put together from
these lists before a release. (Older history is in the project notes.)

## 1.5.67 — store 1.5.2 being prepared (not released)
- store/release.json → 1.5.2: everything except audio routing; `snapshots` moves from store 1.6.0 to 1.5.2. Same permissions as 1.5.1 (no new install warning).
- What's new in 1.5.2 (snapshots, moving picked tabs to a new window and Move to, a window keeps its number and colour, Undo 10–50 steps, the "i" explanations in Settings, bug fixes), translated in ru, es, de.
- Settings: the Zoom pictures and its "i" sit by the Zoom heading; − 100% + is smaller.

## 1.5.67 — quick build (no checks)
- Settings: the buttons a setting is about are drawn beside it, always (Zoom, Sound menu ♪ in the Music page button colour, Ducker, History ↶ ↷, Fun wand, Bookmarks B); the Full tab buttons only inside its explanation. Explanations are plain text (no more two columns).
- Music page button colour: no "i". Automatic backup and Snapshots: "i" by the heading; the backup one says what is saved, when, and how earlier days are thinned out.
- Automatic backup defaults: every 10 minutes, 15 files today, 14 days, 3 per earlier day.

## 1.5.66 — quick build (no checks)
- Settings: an "i" button by Add Zoom button, the Sound menu heading, Full tab button on videos, Always show Ducker, Music page button, History and Fun mode and button, as by Enable snapshots: the explanation under it is hidden until pressed, a second press hides it. One handler for every "i" (`.setinfo` with `aria-controls`, features/colors/settings-page.js).
- Where it is about a button, the button is drawn there: the magnifier and − 100% +, the ♪ button (the Music page button in its chosen colour), the Full tab button on a video with "Full tab", play and the speed, the "video on top" and "back" buttons, the Ducker duck, ↶ ↷.
- The texts: Zoom changes each tab's zoom on its own; the sound view; Full tab instead of the browser's full screen, video on top with the page below; Ducker marks one tab as more important and turns the others down while it plays; what History takes back (moving, merging, closing, opening) and what not (the pages' address history, styles); Fun mode is made just for fun, with the six ways to play each in a line. en, ru, es, de.

## 1.5.65 — quick build (no checks)
- Snapshots: a group's snapshot no longer shows its sites' icons in its row, as a closed group in Recently closed has none. Window and session snapshots keep theirs.

## 1.5.64 — quick build (no checks)
- Snapshots: the longer tip (Tip) on a snapshot and on the Snapshots heading now opens: what a snapshot is (the saved version from Recently closed, taken as it is opened again) and that signed-in windows keep their full addresses in it, while the restored window's pages may be redirected.
- Settings › Snapshots: the explanation is hidden by default; an "i" button by Enable snapshots shows it, a second press hides it. The text says the same as the tip.

## 1.5.63 — quick build (look only, no checks)
- Snapshots: a group's snapshot looks like a closed group — a ring in its colour before its name and a frame in its colour. A snapshot's tab count sits at the end of its row, before the buttons, and stays on the name's line while it fits.

## 1.5.62 — quick build
- Picked tabs: the bar's buttons are Add to new window · Add to new group · ✕ Close · Clear selection. Close is pale red and sits between the others; Clear selection, the safe one, is last on the right.
- Snapshots have no list (or tab) of their own any more: under Recently closed › Windows, Groups and Sessions, after the closed ones, a thin "Snapshots" heading and the snapshots of that kind. Each of those lists' menus has Clear snapshots in this list and Clear all snapshots. A list's count is still its closed ones only.
- Each window keeps its number ("Win 4") for as long as it is anywhere: open, in Recently closed or in a snapshot. A closed window and its snapshots show "Win 4" with the window's round mark and a frame in its colour, as a closed group does. A new window takes the smallest number that is free; a number and its colour are free again only once the window is gone from all of them.

## 1.5.61 — quick build
- New feature `snapshots` (store 1.6.0): Snapshots (Recently restored). Just before a closed window, group or session is opened again from Recently closed (↺, as a group, picked several at once, a previous session), a copy of it as it was is kept in a new list, Snapshots, under Recently closed. Signed-in tabs can lose the sign-in when a window opens again; its snapshot keeps the addresses it had. Each snapshot shows the time it was taken; several of one window, group or session sit together under its name. ↺ on a snapshot opens a copy (a new window opens in the middle of the screen, not full size); the snapshot stays. Clear all closed lists leaves the snapshots; each closed list's menu has Clear all snapshots. Settings › Snapshots (Recently restored): Enable snapshots, and how many to keep per window, group and session (1–5, default 1).
- A window opened again from Recently closed (or from a previous session) stays the same window: it keeps its own id and name, so closed again it is the same record (and its snapshots and star follow it).
- Settings › History: how many steps Undo can take back — 10, 20 (default), 30, 40 or 50.
- Picked tabs: the bar's buttons are Add to new window · Add to new group · Clear selection · ✕ Close. Add to new window moves the tabs to a new window; a group whose tabs are all picked moves as the group it is, tabs taken out of a group make a group of the same name and colour.
- A tab's (or picked tabs') right-click menu: Move to → each window, and New window.
- ⋯ menu: the import item is a short "Import session from file" (the long line stays in the import question, where it now wraps instead of being cut).

## 1.5.60 — store 1.5.1 ready
- store/release.json → 1.5.1: a bug-fix release on top of 1.5.0, the same features and permissions (no new install warning). It brings the core's and features' changes of 1.5.56–1.5.60: styles in Settings (windows, the active window, groups, the active tab, shadow intensity), groups in closed windows, Recently closed folding on a second click, tips that go at once, Full tab opening the way used last, the backup folder fixes.
- What's new in 1.5.1, translated in ru, es, de.
- Tests: Full tab expects the whole tab the first time (video-and-reload sets "on top" first, as the other Full tab tests do); What's new "Bug fixes" names no feature, so older store builds do not show feature words; the closed-pick test opens the Windows list only when it is not open already (a second click folds it since 1.5.58).

## 1.5.60 — quick build
- Recently closed › Windows: a closed window shows its groups as groups, in their colours, the way it had them; tabs outside groups show as tabs. ↺ on such a group (or a right click) opens a copy of it, here or in a new window; the closed window stays in the list. The same goes for windows of a previous session.

## 1.5.59 — quick build
- Tips on hover: a smaller zone — the thing, the tip, and a narrow way from where the tip came to the tip. Out of it the tip goes at once (no more 0.6 s wait); a window header no longer keeps its tip over the window below.

## 1.5.58 — quick build
- Recently closed (Tab view): a click on the list already open (Windows, Groups, Tabs, Sessions) folds it, the way a window's header folds; a click on any of them opens it again. The fold arrow by "Recently closed" is gone.

## 1.5.57 — quick build
- Automatic backup › Choose folder: the folder dialog opens in the middle of the screen (Settings move there for it and go back), so its Select button is never past the screen's edge.
- Automatic backup › Show in folder, for a folder chosen by hand: Chrome cannot open that folder in Finder / Explorer, so a file dialog opens in it instead, showing the backup files (close it with Cancel).
- Window style: the frame is paler by default (#e0e0e0, RGB 224, 224, 224, in light).
- Active window style › Shadow intensity: a new scale. 1 is the old 2, 2 (the default) a little darker; up to 5 it grows much darker and only a little wider, and spreads a little on every side (above and below too), not only downward.
- Active tab style: the sample's text pulse is the same wave running along the letters as in the panel (it was the whole name growing).
- Tips on hover: leaving the thing and its tip (and the way between them, with a little room around), the tip goes at once instead of waiting 0.6 s.

## 1.5.56 — quick build
- Settings › Styles: the order is Panel style, Window style, Active window style, Group style, Active tab style (the Active tab block moved down from above Styles). Window style, Active window style and Active tab style are drawn as what they set: a window not in focus, the window in focus, the open tab (with its pulse).
- Window style is now the look of a window not in focus; its frame is paler by default (#d6d6d6 in light).
- Active window style (new, with the window colours and numbers): the window in focus gets its own frame colour (by default a darker blue than before), header background, background, and Shadow intensity 0–5 (2 is the shadow until now; 0 none).
- Group style › Header saturation 0–10: a group's colour from Chrome, for its header and frame, moved toward grey (10 as in Chrome, 0 grey). Header saturation and Strength are sliders of one length, starting at the same place.
- Style slots also keep the layout and the closed lists (as well as every colour, the Music page button colour included).
- Full tab: the first time it fills the whole tab; after that it opens the way used last (whole tab, or the video on top with the page below), from the panel and from the button on a video.
- Full tab, video on top: on sites that keep rewriting the player frame's size (Canvas / AWS Academy) the video stayed in the middle of the whole tab; the size of "video on top" now wins over the whole-tab one.
- Automatic backup: the boxes take at most 3000 minutes, 300 files today, 999 days, 300 per earlier day (no more digits can be typed), and are only as wide as that; a word stays with its box when the line wraps. The status says how much the files take, in MB with one decimal. Show in folder works whenever a backup file is kept (not only after Back up now); for a folder chosen by hand Chrome cannot open it, and says so.
- Tests: files named by what they check instead of by version (fixes-1.45 … fixes-1.5.8, fable-review); the tests of old store releases 1.2.1, 1.2.5 and 1.4.0 removed; tests brought up to date (Full tab on top by choice, backup limit 3000, Settings sections).

## 1.5.55 — store 1.5.0 ready
- store/release.json → 1.5.0: the store build brings everything but audio routing. On top of 1.4.2 it adds tips on hover (hoverTips), Default and Bypass (soundGlobal) and Show video (videoPeek), with the core's changes of 1.5.52–1.5.55 (tips, the header's buttons, only the list scrolls, the grey magnifier). Audio routing (Balance, Device) stays for later (2.0.0).
- Show video brings one optional permission, declarativeNetRequestWithHostAccess, asked for the first time a YouTube video is shown; it gives no install warning. The install warnings are the same five.
- What's new in 1.5: tips on hover, Show video, Default and Bypass, Global AutoPause, the header's buttons that stay; translated in ru, es, de.
- Tests: store-1.2.5 and store-1.4.0 leave the 1.5 heading out.

## 1.5.55 — quick build
- Sound view: the play button no longer has the long tip ("Play or pause the audio or video on this page"); only its short Play / Pause remains.
- The restore sign in the tips (the tips of × on a tab, a group and a window) is now the very icon of Recently closed, not a look-alike character: a text carries a {restore} mark and the panel draws ICONS.restore in its place (one function, iconText, for any icon in any text), so changing the icon changes it everywhere.
- Tips: every tip was gone through again in all four languages; the device tip joined the others broken into paragraphs by sense.

## 1.5.54 — quick build
- Tips: the longer tips are broken into paragraphs where the sense changes (what it is, how to use it, what happens switched off, what it is handy for), in English, Russian, Spanish and German alike. A line that starts with ** is set in bold.
- Show video: three short paragraphs and, at the bottom in bold, "Disclaimer: Beta. Does not work on every site." The remark about a click on the video is gone (it is plain enough).
- AutoPause: the small tip on a tab's Auto box now says "AutoPause" (it said "Auto"), and "AutoPause for every tab" is now "Global AutoPause" in every tip and tooltip.
- The magnifier in the ♪ and bookmarks views stays in its place, grey and inactive (no click, no hold, no blue), instead of an empty space.

## 1.5.53 — quick build
- Tips on hover: a tip near the right edge of the panel is no longer squeezed into a narrow column of words (it was measured where little room was left); a short tip is as wide as its text, the longer one at least a fair width.
- The pointer can go down onto a tip even across the tab below it: leaving the thing, it has a moment (about 0.6 s) to reach the tip, which stays while the pointer is on it; the small tip can be reached too, before the longer one opens.
- A longer tip with several lines shows them as paragraphs, set apart as the text is from its bold line. The magnifier's tip says it changes only that tab, not every page of the site, and that holding it down puts every tab back to Chrome's own default zoom (Chrome settings › Appearance › Page zoom).
- Fun mode: a press anywhere in the panel now calls them home, whether it started by itself or by hand (Recently closed, the search, the buttons up top, the empty room, the bottom strip). Only the magnet and the button of the ways to play do not.

## 1.5.52 — quick build
- Show video (a trial) plays the video in the panel: pressed, the tab's video starts right under its name from where the tab was, with its sound and its speed, and the tab itself pauses. Only the player shows, small (so the site sends a small picture), and none of its own buttons, panels or pictures: a click on the video pauses or plays it, and a paused video gets a dark veil with ▶. The tab's controls in the sound view (play / pause, ±10 s, the progress line, the speed) work on this video while it shows; previous / next go back to the tab. Switched off, the view left or the panel closed: the tab plays on from where the video got to (its own player is moved there; a page that does not let that is opened again at that time, where its address can say one: YouTube, Vimeo, a Twitch video).
- Tips on hover (new feature hoverTips, for store 1.5.0): Show tips in the ⋯ menu is now a box to tick, with "Auto 1 sec tip" on the same line (both on at first; Auto greys out while Show tips is off). The pointer rests on something: a small tip by the pointer says what it is (a tab: its name and address); where there is more to tell, an outline runs round it for a second and the longer tip opens: how to drag a tab, a group or a window, what × and the star do, Ducker, Show video, the sound view's controls and the rest of the old Tips. The pointer may go onto it to read or scroll; it goes when the pointer leaves. With Auto unticked the longer tip opens with a press on the small one (or its Tip button). Chrome's own tooltip does not show at the same time; with Show tips off, Chrome's tooltips are back as before.
- Default and Bypass are a module of their own (soundGlobal, still for store 1.7.0); Balance, Device and a tab's sound through the panel stay in audio routing, which moves to the very end of the roadmap (2.0.0) and can be left out without touching Default, Bypass, Solo, Ducker or AutoPause.
  - Default also clears AutoPause, for every tab and for each tab (and, as before, every Ducker and Solo).
  - Bypass leaves Ducker and Solo out while it is on: no tab is dimmed, the tabs Solo paused play again, and the S stay to act again once Bypass is off. AutoPause keeps working.
- AutoPause for every tab (the globe) is the same as AutoPause on every tab: while it is on, each tab's Auto box shows ticked and waits; a tab's own tick is kept under it and is there again once the globe is off. Held down for 2 seconds (an outline draws round it, as round the magnifier), the globe clears every tab's own AutoPause; only the globe is left.
- The view buttons keep their places: the magnifier shows only in the Tabaton view (in ♪ and the bookmarks its place stays, empty), and B and ♪ no longer move when their view opens.
- Only the list scrolls: a scroll bar (many tabs or bookmarks) starts under the header and never narrows it or moves its buttons.
- Sound view: the crossed duck says "Reset Ducker", the crossed S "Remove Solo".

## 1.5.51 — quick build
- Favourites: a tab is starred as itself, not by its address. Two tabs with one address have stars of their own; a starred tab keeps its star when it closes (as a closed tab, or in its closed window or group) and when it is opened again from there, and clearing a list keeps only that copy. When Chrome starts again, a starred tab is found by its address. Stars set by address before are moved over once, each to the first tab with that address.
- Automatic backup:
  - Settings: "Choose folder" instead of the "Folder in Downloads" field, with the chosen folder's name next to it. Until one is chosen, backups go to Downloads/Tabaton as before. Files in a chosen folder are written in the background, with no "Save as" window ever; if Chrome wants access to the folder allowed again (after it starts again), nothing is saved and the button says "Allow access".
  - A backup that was not really saved (cancelled, or Chrome asked where to save it) no longer counts: it is not in "files kept", and the next backup tries again. With Chrome's own "Ask where to save each file" on, the file is called off after a few seconds and Settings says so; automatic saving into Downloads then waits until a folder is chosen or "Back up now" works, so the question does not pop up every few minutes.
  - "Files kept" counts the files still there (downloads deleted by hand or from Chrome's list drop out).
  - Files are named tabaton-bk-<date>.json (were tab-groups-…); old files are thinned out as before.

## 1.5.50 — quick build
- Favourites, where the star sits:
  - A starred group's header looks as before 1.5.49 again (the star no longer drops to a second line under the name and no longer pushes the counter away); its star sits after the counter.
  - One star at a time: at rest a small gold star at the row's right end (a tab: right before its memory or 💤; a group: after its counter; a window, open or closed: after its counters and preview, at the right edge); under the pointer that star gives way to the lit star button among the other buttons.
- Recently closed: a starred closed tab, group or window can't be taken off the list while its star is on: its × is greyed and only says to take the star off first, and so does "Remove from this list" in its menu. "Remove from this list" for the picked ones (Cmd / Ctrl) leaves the starred ones and removes the rest. Open starred tabs, groups and windows close as before.
- Fun mode, started by themselves: the corridor at the bottom (the magnet and the button of the ways to play) no longer turns the run into one "started from the wand" for good. While the pointer is in the corridor you may play (drag the magnet, change the way to play) and the next way to play waits; once the pointer is out of the corridor anywhere in the panel, or the magnet is let go above it, they go home. A press anywhere out of the corridor (the search, the buttons, empty room) or a key pressed calls them home too; the magnet and the mode button never do. Started from the wand: as before.

## 1.5.49 — quick build
- Favourites (new feature favorites, for store 1.5.0): a star left of the moon on a tab, a group or a window, open or closed (on a closed tab or window, first of its buttons). What has its star on is kept: its window closing, clearing the closed lists or the lists growing long never takes it away (only its own × does). A small gold star stays after its name. The ★ next to Everywhere, under the search, shows only the starred ones (a window or a group holding one stays, with only its starred ones; a starred window or group shows whole). Tabs are starred by their address, groups and windows by the panel's record of them.
- Close group (a group's menu): the question now says that Chrome keeps among its saved groups only a group closed in Chrome itself; closed here, the group stays in Tabaton under Recently closed (an extension has no way to close a group as Chrome does).
- Recently closed: a click on a tab of a closed group opens just that tab, as in a closed window or a session (no message; what Chrome does with the group itself is told on the group's header).
- Shift and click picks every tab from the last one clicked (or, with none in that window, from the window's open tab) to this one, in that window; Cmd / Ctrl and click picks or lets go one, and with Shift adds a run.
- Messages at the bottom stay while the pointer is on them and go two seconds after it leaves; a × closes one at once.
- Fun mode:
  - Settings › Fun: one checkbox, "Fun mode and button": off, there is no Fun mode at all (no wand, nothing starts by itself), and the other Fun settings grey out.
  - Started by themselves only after the pointer has really left the panel (a "leave" Chrome sends when its window goes to the back no longer counts, and not while the browser still shows the pointer over the panel). Started by themselves, the pointer coming into the panel calls them home, unless it comes in from outside straight into the corridor at the bottom (a pointer already inside no longer counts as coming in by the corridor).
  - Out of sight (another desktop, the window covered or folded away): the time left alone does not count, and a run pauses (nothing moves, nothing is counted) and goes on where it was once back in sight; one started in a window Chrome is not drawing goes back at once.
  - The runners stay under menus, sheets, messages and tips (they used to run over an open menu).
  - Way to play 6 is now Thermals (was the lava lamp; that name is a trademark), with a thermometer on its button.
- Full tab, the video on top: the video's part of the tab is as tall as the video at the tab's width (no black bands above and below it in a narrow, tall window; a player's subtitles keep the video's size), and the page shows right under it; a height pulled by hand is kept for the tab. A wide window is as it was. A new video's shape (a player that changes its video) sets that height again.
- Full tab, the row of buttons on the video: it shows what the video really does (playing or paused, its speed), also when it starts by itself, the site sets its speed or the player puts a new video in.
- Start text size (fresh install): taken up also when the install's note comes after the panel has opened (it was missed when the panel opened first; the test failed on slow GitHub runs).
- Tests: the Full tab checks expect the video's own height instead of 90 % of the tab; the line is pulled down, not up.

## 1.5.48 — quick build
- Fun mode, the ways to play (funActs):
  - Proteins: a group curls up into a ring of its own (its last tab bonds to its name; the name keeps one more bond, so rings and chains can join, never into a lump); window names and buttons bond too.
  - Sticky patches: patches pull harder and from further off and turn to a neighbour faster, the pull to the middle is faint (no lump in the middle when cold), the cold part of each round is twice as long, so chains, honeycombs and squares have time to form; window names and buttons have patches too (dots round their edge); a group curls into a ring.
  - The button by the magnet: its tooltip is the name alone (Proteins, Sticky patches, …), not "Mode N of 6".
  - Catch them: one is caught as soon as it begins to grow under the hand; caught, it runs home alone, and its group closes up over the gap (no long strand drawn after it, no tearing apart).
  - Fixed: the lava lamp lost its faint red bottom and blue top (all of it went blue); the bands now match the warm and cool zones. The game's background is no longer blue either.
- Full tab button on videos and the Full tab row of buttons: they step aside while the video is in the browser's full screen (the player's ⛶ or F) and come back after.

## 1.5.47 — quick build
- Fun mode, the ways to play (funActs, for store 1.5.0):
  - The button by the magnet shows a small picture instead of a number: a runner, a molecule, sticky patches, seaweed, a hand, a lava lamp.
  - Started by themselves (left alone), the way to play changes every few minutes: Settings › Fun › "Started by themselves, change the way to play every … min" (1–30, 3 by default).
  - 3 crystal is now sticky patches: each tab has 2, 3 or 4 patches round its rim (dots that turn with it), and the kind changes each round: two make chains and rings, three (120° apart) honeycombs, four (90°) squares. Only patches stick, the other sides push off, and a tab turns a patch to its neighbour; melting and flying apart stay.
  - 5 flocks is now a game, catch them: the pointer is a hand; a tab it touches runs home. The button grows and counts down: catch the next within 3 seconds, or the caught ones run out again; every 20 caught, half a second less, down to half a second. All caught: Fun mode is over.
  - 6 lava lamp: smaller warm and cool zones, slower warming and cooling; warmed through at the bottom a tab rises all the way up, cooled through at the top it sinks all the way down (none hangs about in the middle).
- Fun mode (idleRun):
  - The walls are felt: the panel made narrower or lower, the walls coming in push what they meet; the browser window moved across the screen, everything lags behind it and knocks about.
  - Fixed: with a long list scrolled, some came out to the left or from the middle of the panel, and groups tore into strips. A window whose header is out of sight now has its door on the edge of the list in sight, above or below; all go out to the right and come back the same way.
  - Home quicker: the buttons up top first and fast; a window's name runs to its door at once and waits there.
  - Started by themselves only with the pointer away from the panel, no menu or sheet open, nothing in the search and nothing being typed; the Chrome window coming to the front counts as something done. The pointer coming back into the panel calls them home, unless it comes in by the corridor at the bottom (the strip with the magnet, about a tenth of the panel): then you may play, as if started from the wand. The wand starts it always.
  - Memory: home from Fun mode, the layer they played in was kept until the next time (about 270 page elements and their icons); now it goes.
- Tips (⋯ › Show tips): only what the buttons do not tell by themselves (dragging, holding over a folded window, sleep, B and ♪, Content, holding the magnifier, auto-reload, the counters, the sound controls); 37 texts that went are gone from all languages.

## 1.5.46 — test build
- Fun mode, other ways to play (funActs, still for store 1.5.0): six now (1 running round, 2 proteins, 3 crystal, 4 seaweed, 5 flocks, 6 lava lamp).
  - New, 6 lava lamp: a faint blue at the top of the panel and a faint red at the bottom. Down at the bottom each one warms and floats up; up at the top it cools and sinks, each at a pace of its own; near ones cling a little and move in blobs, slowly, in a thick medium. Warm ones glow faintly red, cool ones blue.
  - 4 coral is now seaweed: stalks grow from a few points on the bottom; each draws in one tab at a time (a group comes whole, its tabs trailing its name) and the stalks float upright and sway in a slow current; grown, they sway a while, then come loose after a shove and grow anew. No more heaps or groups drawn into long strips.
  - Smoother: in 2–6 the springy ones no longer leap and knocks are softer; the wandering is the mode's own: proteins, crystal, seaweed and the lava lamp drift slowly in a thicker medium (a push that turns gently) instead of a jiggle every step, and spin is stilled by the medium too (measured: the paths bend five times less in proteins, four times less in the crystal). Flocks stay as they were.
  - Crystal: softer attraction, thicker as it cools, so it settles without twitching.

## 1.5.45 — test build
- Fun mode, other ways to play (new feature funActs, for store 1.5.0: not in the store 1.4.0 build): a round button with a number beside the magnet (the magnet steps left, the two side by side) steps through them: 1 running round the edge; 2 proteins; 3 crystal; 4 coral; 5 flocks. The number is there for trying them out. Each of 2–5 starts with a shove from the walls (a flash round the edge): everything flies off the walls inwards through a thin medium that then thickens; the edge no longer draws them.
  - 2 proteins (the HP model of protein folding): tabs that meet slowly bond (a short stick between them, ball-and-stick), two bonds at most, so chains grow, and a long chain's two ends may close into a ring; tabs of one site bond most readily. Water-shy tabs (a faint warm ring, by site) draw together within a chain, so chains fold into balls. A group is a chain from the start. Every minute it warms (a faint warm tint): the bonds break, the chains come apart; it cools and they grow again, after a new shove.
  - 3 crystal: a hot gas all over the panel cools (a faint blue tint) into one hexagonal lattice in the middle (attraction at a little distance, repulsion close up: the Morse potential), stands, melts, and cools again.
  - 4 coral (diffusion-limited aggregation): they wander at random and stick where they first touch the coral, which grows in branches from the middle (thin coral-coloured branches); grown, it stands a few seconds, dissolves and grows anew.
  - 5 flocks (boids): each window's tabs swim as one school, the buttons up top as another; the walls turn them; the pointer is a shark they flee.
  - The magnet works in every mode; a click on a window, Esc or the wand calls them home as before. Light: forces only between near pairs (a grid of cells), 30 times a second; on 160 bodies a step takes 0.1–0.9 ms (crystal the most).
- Fun mode: the walls grip. Touching a wall, an icon now rolls a little along it, as a wheel, and slides a little slower; even a light knock on a turn gives a small turn (before, only a hard one did). Off the wall the spin dies away in the medium.

## 1.5.44
- Fixed: opening the sound (♪) or bookmarks view while Fun mode ran left it running (with the view buttons run away, the view could not be changed back). Fun mode lives in the tabs' view: opening another view now ends it at once, the runners fade and everything is back in its place; it cannot start in another view.
- While Fun mode is on the magic wand shimmers gold every two seconds, and stays visible in any view until it is switched off.

## 1.5.43
- Fixed: the magic wand (Try Fun mode) showed in the sound (♪) and bookmarks views too; it belongs to the tabs' view only.

## 1.5.42 — store 1.3.0 ready
- store/release.json → 1.3.0: the store build brings Fun mode (idleRun), window colours and numbers (windowMark), icons in the windows' headers (iconScroll) and the Full tab button on videos (videoButton) on top of 1.2.5; no new permission, the same five install warnings.
- ⋯ › What's new: "What's new in 1.3" (Fun mode, window marks, header icons, the video button, zoom kept and hold to reset, search finds closed tabs), each line with its feature; ru / es / de.
- Tests brought up to date with the changes since 1.5.4 (settings order, Full tab at 90 %, the badge number, the frame pulse, Compact on a fresh install, zoom rows that stay, the header's button zone); store-1.2.5 builds from a release file of its own; new store-1.3.0 test.

## 1.5.41
- The magic wand at the bottom (on by default): until it is first tried — on a new install, or for anyone who has not yet — it shimmers gold once a minute, gives a little wave, and waits again; its tip now reads "Try Fun mode". Tabs run round by themselves after 3 minutes left alone, as before.

## 1.5.40
- Tabs at play, the magnet: each is now drawn to the magnet itself, not to a seat of its own round it. Near a wall many of those seats lay beyond the wall, so the tabs pressed against it as if the wall were a magnet; now the walls only bounce them, and they heap up round the magnet, pushing one another.

## 1.5.39
- Fixed: a window's name running round the panel showed its number without the coloured round mark behind it (the colour came back only once it was home).

## 1.5.38
- Fixed: with the pointer resting over the windows of a panel in a Chrome window in the background, the tabs came home and then ran out again after the short wait, though the pointer had not moved. Where the pointer rests is now kept as a point and looked up when the time comes, the same in every window; a "leave" Chrome sends while the pointer has not left the panel is not believed, only one at the panel's edge.

## 1.5.37
- Tabs at play: a group's head waits for its group — slow while its tabs are still coming out, and the more the group is drawn out behind it, the slower it goes — so it no longer drags its tabs into a tail; groups also run a touch slower than lone tabs, which catch them up, bump into them and get past.
- The pointer resting over the windows keeps counting (three minutes more) when the window goes to the background; only the pointer leaving the panel ends it.

## 1.5.36
- Tabs at play: the buttons up top leave by the right end of their row rightmost first (⋯, then ♪, …) and come back leftmost first, so none passes through another.
- Round the magnet, the way back after a leap is as gentle as the slowing down: the pull takes hold smoothly over a second and is capped, so they speed up softly instead of shooting back.

## 1.5.35
- Tabs at play: while the pointer rests over the windows (reading them), they wait three minutes longer before running out; once the pointer leaves the panel, the usual wait counts.
- Coming home, no more knocks: a group first gathers round its head and then runs as one, the head's way, its tabs close behind, and comes in through its own door (no more a band arriving from both sides); lone tabs and buttons run the shorter way to their door; a window's name comes last, waiting where it is until all of its window is home.
- The buttons up top have a door of their own too: the right end of their row (out and back the same way).

## 1.5.34
- Tabs at play: leaps are gentler (about half as fast) and slow down smoothly in flight; landed, the spring takes hold again bit by bit, so they glide back instead of stopping dead and turning round.
- On the run round the edge leaps are rare and soft (a third of the strength, three times the charge); round the magnet they keep their full strength.
- One knocked off the edge no longer flies back to its old place: it is drawn, on a softer spring, to the nearest point of the edge and runs on from there.

## 1.5.33
- Tabs at play: a group's rope now has a top length — no link stretches past 2.2 times its slack length, so a knock can no longer draw a group out into a long tail.
- Popcorn that really pops: a springy one pressed in a crowd or against a wall gathers a charge and leaps off hard, the way it is pushed and with a twist, knocking the others aside as it goes (for a moment its spring lets go of it).

## 1.5.32
- Tabs at play: a group is a real worm now — only its head (its name) has a place on the loop, and each of its tabs follows the one in front, close behind, round the edge and round the magnet alike; so a group no longer stretches across the panel. Two groups push each other in full (only a group and a lone tab push softly, so the worm crawls over it).
- Real spinning: a knock sets icons and names turning round, and the medium slows it down smoothly; an icon rests at any angle, a name rights itself once it has nearly stopped.
- Popcorn: about one in five is springier; squeezed in a crowd (round the magnet, in a corner) it shoots off hard and scatters the others.

## 1.5.31
- Tabs at play, a little world of its own (features/idleRun/physics.js, no library: about 0.02–0.3 ms a step for 50–140 runners, at 30 steps a second): each runner is pulled along on a spring, some a little faster than others, so they catch up and push; they knock into one another and bounce off all four walls alike ("popcorn"), and a real knock sets them gently spinning; the medium, thicker than air, slows both down, and they turn upright again.
- Everything really leaves its place: tab icons, groups' names and windows' names run too (window names last), and their places in the list stay empty until they are back, even if the list is drawn anew meanwhile.
- Groups crawl as worms: the name leads, its tabs follow on a pale band of the group's colour drawn as a smooth curve; a slack rope keeps a group together, and a group crawls over a stranger in its way.
- The magnet: each chases it its own way (springs from slack to stiff, top speeds from slow to quick, a wander of its own); let go, the heap tumbles apart and they run on.
- Home: round the edge (no more straight across), queueing at their door, in to their places in about two seconds, turning upright on the way.
- With the pointer high or low in the panel they race about 2.5 times as fast as before.
- They run left of the panel's scroll bar.
- Settings › Fun: Tabs run round when idle after N seconds (1–600, 180 by default), checked every second.

## 1.5.30
- Tabs at play: each tab now leaves its row and runs out through its window's header, in a line, then round the edge; coming home, it runs back to its window's header and in to its place, in about two seconds.
- Groups run too: a group's name leads, its tabs follow, all on a pale band of its colour that follows them as they run.
- The buttons up top run out with them, after the tabs, and come back to their places.
- Speed by the pointer's height: high in the panel they speed up one way, low the other (fast, as Speed 4), in the middle (or away) they run at an easy pace.
- The magnet: they chase it, each on a spring of its own — lagging, overshooting, coming in on paths of their own — instead of holding round it in a cloud.
- Calling them home: started from the button, only a click on a window or a group does it (a click elsewhere in the list does nothing); started by themselves, the pointer coming over the windows does.
- The fun button is now a magic wand.

## 1.5.29
- New: Tabs at play. Left alone for a few minutes (Settings › Fun › Tabs run round when idle, after 1–4 min, 3 by default), or from the little fun button at the bottom, the tabs' icons run out of the list from the bottom window up — first each window's own tabs, then its groups whole — and run round the panel's edge against the clock, jiggling a little like molecules, while the list fades behind them. They grow under the pointer; moving the pointer up drives them one way, down the other. A magnet waits at the bottom: drag it and they gather round it; let go and they run on. Resting the pointer on a window, a click in the list or Esc calls them home in about two seconds.
- Settings › Fun (at the very bottom, under Language): Show fun buttons; Tabs run round when idle, after N min.

## 1.5.28
- Speed follows the pointer: the strip creeps to 25 % of the header's width (was 10 %), speeds up to 45 %, and runs at the chosen speed from 45 % to 65 % (was 60 %); the window's buttons now show in the right 35 % of the header.

## 1.5.27
- Fixed: on a page Chrome keeps from extensions (the Chrome Web Store, Chrome's own pages, other extensions' pages) the zoom could look stuck: − / + and the reset did nothing, with "The extensions gallery cannot be scripted". Such a page now shows its zoom only as a number with a tip (zoom it with ⌘/Ctrl and + − 0 on the page); it does not keep the magnifier blue; a zoom refused by Chrome is no longer kept to be put back at every load.

## 1.5.26
- Zoom icons on hover works like a Mac's dock: the icons near the pointer grow and push the others apart, so no two grown icons lie over each other; a group's pale wash stretches to keep its name and icons inside.

## 1.5.25
- Scroll icons on hover: while the strip runs, its two ends fade out, as a tab's name does at its end; the first icon starts just past the fade.
- New: Speed follows the pointer (on by default; needs Scroll icons on hover). With the pointer near the header's left edge (to 10 % of its width) the strip creeps; it speeds up smoothly from there and runs at the chosen speed from 45 % to 60 % (the buttons' part begins at 60 %).

## 1.5.24
- Scroll icons on hover: a group in the strip sits on a pale wash of its colour (its name in a deeper shade), so its tabs' icons are easy to see on any group colour.
- New: Zoom icons on hover (on by default; needs Scroll icons on hover). In the strip the icons near the pointer grow, as in a Mac's dock, a touch past the header; it works on a window of two tabs or more, even when the strip does not need to run.

## 1.5.23
- Settings › Window headers: How many sits on the line of Show icons, and Speed on the line of Scroll icons on hover (each drops under when there is no room).
- With the pointer on Speed (or while picking it), the words Scroll icons on hover give way to a strip of icons from the open tabs, running at the chosen speed.
- Speeds are faster at the top: 4 is about half again as fast as before; 2 and 3 sit in between.
- A fresh install starts in the Compact layout (an update keeps the layout chosen).

## 1.5.22
- Zoom: with the magnifier off, a tab whose zoom is not the normal one keeps its − 100% + on its row, and the magnifier's icon stays blue (on a plain button) while any tab is zoomed.
- Zoom: hold the magnifier down — an outline draws itself round it, as round a header held over in a drag — and every tab goes back to normal zoom.
- The magnifier's tip is now: Zoom each tab / Hold to reset zoom.

## 1.5.21
- Settings › Window headers: Show what is inside is now Show icons.
- New: Scroll icons on hover, with Speed 1–4 (2 is normal). With the pointer in the left part of a folded window's header, a strip runs at once with everything in the window: up to two groups each show their full name on the group's colour with their tabs' icons, more groups show their names only; tabs outside groups show their icons. The window's buttons show in the right 40 % of the header. A window with one tab, or one whose icons all show already, is left as it was.

## 1.5.20
- Settings › Window headers › Show what is inside: How many now goes up to 6; what does not fit on the header is cut off on the right.

## 1.5.19
- Sleep on a window or a group no longer unloads the open tab of a window; only a window put away in the dock or taskbar (minimized) goes to sleep whole.

## 1.5.18
- Settings › Counters: Show the window's number on [icon] now comes after Memory and the high-memory alert.
- Settings › Home view: Use last view moves up beside the heading when it would not fit on the row.

## 1.5.17
- The window in focus has a frame in its header's colour around its tabs again, and a smaller, slightly darker shadow (no coloured haze).

## 1.5.16
- Recently closed (Tab view): an arrow at the end of the heading folds the list. Folded, the counts of windows, groups, tabs and sessions stay and nothing is picked; unfolded (or a click on one of them), the last picked list shows again, Windows the first time. Remembered.

## 1.5.15
- The Full tab button on videos now reaches the tabs already open when Tabaton is installed, updated or reloaded (before, only pages loaded afterwards had it), and its script is checked each time the background starts.

## 1.5.14
- Settings: a line between Bookmarks and Layout.
- Settings › Counters › Show the window's number on [Tabaton's icon]: on by default; off, the icon carries no number. With one window there is never a number.

## 1.5.13
- Settings: Layout and Closed lists sit under Bookmarks, above Active tab.

## 1.5.12
- Settings: Active tab now sits just above Styles; Language is at the very bottom.
- The frame's pulse is a line of light: it comes up softly with a faint glow, runs around the tab at the same speed and fades slowly until the next round.

## 1.5.11
- Search: the × that empties it sits next to Content, above Everywhere.
- The buttons up top: their signs a step bigger.
- Settings › Styles: bigger words on Default, Follow Chrome (two lines when needed), Dark, Color.
- Pulse of the open tab's frame: a line runs once around the tab, closes the ring and fades; the same two-second beat.
- Settings in a new order: Home view, Zoom, Window headers, Counters, Layout, Closed lists, Sound menu, Automatic backup, Bookmarks, Language, then Styles.
- Full tab, video on top: by default the page keeps a tenth of the tab below the video; a height pulled by hand is kept for that tab only (no longer for the whole site); the video can take up to nine tenths.

## 1.5.10
- The window's number on Tabaton's icon is Chrome's own badge now, as other extensions show a count: big, at the bottom right, in the window's colour; the icon stays whole.
- Window colours stronger.
- The line around the name of the panel's own window is back; no line around a whole window.
- Window headers keep Chrome's colours: the one in focus a little bluer, the others paler.

## 1.5.9
- The window's number on the toolbar icon is about twice as big (the mark at the bottom right is larger).

## 1.5.8
- Full tab on YouTube: the player's own box fills the tab. Before, a box around it was taken, one that keeps the video's place with a space as tall as the video: the video was pushed half out of sight below a black strip.
- Full tab: no scroll bar of the page behind while the video fills the tab.
- Video on top: the page below starts right after the place the player had (on YouTube, at the title), not at that empty place.

## 1.5.7
- Windows: the round mark takes the number's place in "Win 2" (after the name of a named window); the colours are a little stronger.
- Windows: the one in focus has its colour in full, a faint tint and a faint shadow, no outline; the others fade a little. Nothing folds by itself any more, and coming back to the panel's window moves nothing in the list.
- The toolbar icon keeps Tabaton's own icon, with the window's number in a small round mark at its bottom right.
- Sound view: Autopause for every tab keeps its own width (Default and Bypass are no longer cut short), its globe at full size; the pause sign back to its size, close to Auto; the box, Auto and the sign on one line.
- Sound view: Dim others to and its slider show only while Ducker is ticked; Autopause sits at the end of the line; at the biggest text the slider keeps its length.

## 1.5.6
- Sound view: the player buttons, the time and the speed stay on one line when the text size grows (they shrink to fit, with less space between them); the speed text is bigger.
- Sound view: Ducker comes first, then Dim others to, then Autopause, all on one line; the pause sign is bigger and close to Auto.
- Autopause for every tab (the button on the view's row): the tick box is no longer cut off at a big text size.

## 1.5.5
- Sound view: the progress line is thin again (2 px, 6 px under the pointer), as before 1.5.4.
- Sound view: Volume is a thin grey line with a small dot; under the pointer the line and the dot grow a little.
- Sound view: more room between the tabs.

## 1.5.4
- Search finds closed tabs, groups and windows too: Everywhere shows the open ones, then Recently closed with what was found (closed windows and sessions open with just the tabs found); This window shows only open tabs of this window; Closed only shows only closed ones.
- × next to Content (and Esc) empties the search.
- ↶ ↷ in the tabs view also take back and redo closing and opening of tabs done in Chrome itself (a window or several tabs at once are one step).
- Every window has a colour (calm, never red) and a number: a round mark in its header and on the Tabaton toolbar icon (with two windows or more). A click in another window opens it in the list and draws it in full colour with a faint shadow; the others fade. The colour is changed in the window's menu. (new module windowMark)
- Sound view: bigger player buttons and time, a thicker progress line, a grey Volume bar with a round dot.
- Sound view: a player of a known video or lesson service that makes its video only after the first press (Kaltura, Panopto, Canvas Studio, YouTube, Vimeo, Wistia, Brightcove, JW Player) is shown with its play button; play presses the player's big button.
- Full tab: the video always takes the width of the tab and the height of its picture, with the page below it when there is room (the whole tab when the picture is as tall as the tab); the button on the video switches between the top part and the whole tab; a height pulled by hand is kept for the site.
- Full tab fixed on YouTube: the buttons on the video were missing (the page refuses HTML put in as a string) and the video could sit lower than the top and sink with every switch (the page sets the video's place again after a resize; what Tabaton sets now stays set, and the page is given back at the same scroll).
- A Full tab button right on a big video while the pointer is on it (Settings › Full tab button on videos, on by default). (new module videoButton)
- The parts of the sound view that run inside a page moved to features/playingTabs/page.js, shared by the panel and the background.

## 1.5.3
- The sound view shows a video nobody has started yet; a speed picked here is not lost on a click on the video; the playing tab is lighter; Full tab with the video on top and the page below; Show video keeps closer to the tab's time.
