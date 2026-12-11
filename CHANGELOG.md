# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and version numbers follow [Semantic Versioning](https://semver.org/). [docs/RELEASING.md](docs/RELEASING.md) says how versions are chosen, how entries are written, and how a release is cut.

## [Unreleased]

### Added

- **Measure tool** (key **T**). Drag across the map to read a distance in feet and squares, such as "35 ft · 7 squares". The line runs from the centre of the first square to the centre of the square under the pointer. Hold **Shift** while dragging to measure a radius instead: the squares it covers are outlined, as for a spell's area. The line stays on screen after you let go, so you can turn the screen to the table. **Esc**, a click, the next drag, or changing tool or level clears it. A measurement is never saved, never part of undo, and never in an exported image or the player copy. Diagonals count the same as straight steps: every square is 5 feet.
- **Erase tool** (key **X**). One tool removes floor, walls, doors and objects. A click removes the top thing under the pointer: an object first, then a wall or door right next to the pointer, then the floor. A drag removes everything in a rectangle that matches the choice in the tool's options: **Everything**, **Floor only**, **Walls and doors**, or **Objects only**. Before you let go, what will be removed is tinted red, and pointing at something shows what a click would remove. One click or one drag is one undo. When floor goes, any wall left standing in empty space goes with it; a wall that still has floor on one side stays.

### Changed

- **A new top bar** (step 1 of the menu reorganisation). The top bar now holds only what belongs to the whole map, so it looks the same in every view:
  - **The map chip** shows a small picture of the setting and the map's name. Click the name for **Rename map** and **Change setting**. Renaming is one undo step. Click **Dungeon ▾** (the setting's name) to change the setting. That opens the setting picker (next entry).
  - **The view buttons are now Map, Bird's-eye and Walk**, each with an icon. They replace 2D, 3D and First person, and work the same way. Tab still walks and comes back, and Esc still returns to the map.
  - **New, Open and Export PNG are now in the File menu**: New map, Open, Picture of this level (PNG) and Player copy (PNG). Player copy opens the export dialog with Player copy already ticked. Ctrl+O still opens a file.
  - **Save shows a dot** while the map has changes you have not saved. Ctrl+S still saves.
  - **Undo, Redo and Share are now icon buttons.** Ctrl+Z and Ctrl+Y work as before.
  - **First-person detail, Smooth scaling and Reduce motion moved out of Help** into **Preferences**, the new gear button. They still belong to this browser, not to the map. Help (**?**) keeps the keyboard shortcuts and the self-check.
  - **The setting picker** opens under the chip. It says that the setting covers the whole map and every level, lists what a setting changes (floors and walls, the objects the library offers first, the first-person look) and says that changing it keeps everything you drew. Below that come all 33 settings in their five groups, each with a small picture, and the one in use is outlined. Click one to change the whole map to it. That is one undo step, so Ctrl+Z puts the old setting back. Esc or a click elsewhere closes the picker. The right panel keeps a **setting row** showing the current setting's name and picture, and it opens the same picker.
  - **The level tabs** moved to the top of the right panel for now, under **Levels**. The tabs wrap onto more lines when there are many levels, and they still work while you walk. A later step of the reorganisation moves them onto the map.
- **A bar along the top of the map** (step 3 of the menu reorganisation), in the Map view:
  - **On the left, the tool you are using and its keys**, drawn as keys on a keyboard. For the Brush it reads "Drag paint floor", "Shift + drag fill a rectangle" and "Alt + drag erase". The same hint no longer sits under the tool buttons in the left panel.
  - **On the right, what the tool will put down**: the floor with its colour, the wall type, the door or object with its picture, or the prebuilt. For the Erase tool, the bar holds its four choices (Everything, Floor, Walls and doors, Objects), so you can switch between them without looking away from the map. The left panel still has them, now two by two so no label wraps.
  - **Display**, at the right end of the bar, is the new home of the **map style** and of **Grid, Light and Below**. It opens a small panel with a picture for each. Click Grid, Light or Below to show or hide it; a tick marks the ones that are on, and the panel stays open while you try them. Click Tactical, Parchment or Painted to change the style. The style still belongs to this browser, not to the map, so Undo does not change it back. Below is greyed out on the lowest level, because there is nothing under it to show. Esc or a click elsewhere closes the panel. **G, L and H** still toggle grid, light and the level below.
  - The Style list and the Grid, Light and Below buttons are gone from the right panel.
  - The bar shows only in the Map view for now; later steps give it the Walk and Bird's-eye controls. It never covers the map when you open it or press 0 to fit: the map starts just below the bar. A distance label from the Measure tool also moves below the bar when there is no room above it. Clicks on the bar's empty middle still reach the map.
  - On a small window with both side panels open, the bar drops its extras first: the small pictures on Display, then, at 1200 pixels wide, the tool's name and the choice's name where a colour or picture stands for it. Point at the bar to read them.
- While you walk, a dialog opened from the top bar gets your typing, and Esc closes the dialog or menu before it leaves Walk.
- **X now picks the Erase tool.** Before, X switched to the Brush and turned on its Erase swatch. To erase floor the old way, press X and choose **Floor only**. The Brush still has its Erase swatch, which you can click, and the Alt shortcuts work as before: Alt+drag erases with the Brush and Wall tools, and Alt+click removes a door or an object.
- The setting picker shows bigger previews, four settings to a row on a wide screen instead of five. Each preview now shows a larger room that fills the card, so large objects such as boulders and coffins sit inside its walls.
- Setting descriptions in the picker no longer leave a single word alone on the last line, and setting names line up across each row.
- The picker groups settings into clearly marked categories, each with a colour tab and a count. A row of buttons above the list jumps to a category and lights up the one you are looking at.
- Every option beside the picker now has a short description under it and a fuller one when you point at it. The size fields show the map's size in feet, for example "150 × 150 ft". The Hazards line names the hazards the chosen setting really places, or says when it places none. On a short screen only the size in feet stays, so the buttons stay in view; point at an option to read its description.
- A **Map style** switch at the top of the setting picker shows every preview in Tactical, Parchment or Painted. It starts at Tactical each time. If you change it, the new map opens in that style; if you leave it alone, the map keeps the style you were already using.

### For developers

- The Measure tool keeps its line in `Editor.state.measure` (editor state, not a history op) and draws it in `drawOverlay`. The counting lives in the shared core as `measureSquares`, `measureFeet` and `radiusCells`, with a rule name argument so another diagonal rule can be added later. `Render2D.measureLabel` builds the label text. `e2e/editor-measure.cjs` drives it with real mouse input and is part of `npm run e2e`.
- The Erase tool's rules live in the shared core as `eraseTargets(level, rect, mode)` and `eraseTargetAt(level, { wx, wy })`. Both are pure: they list the cells, edges and object ids to remove and never change the level. The editor applies the list inside one `inTx("Erase", ...)` with `removeObject`, `putEdge` and `paintCell`, so a linked stair's partner is unlinked in the same undo step. `tests/erase.test.ts` covers every mode, a room's edge, a whole room, a stair linked to another level, an empty rectangle and undo; `e2e/editor-erase.cjs` drives the tool with real mouse and keyboard input and is part of `npm run e2e`. The keyboard handler's old `case "x"` is gone, because the tool's key now catches X first.
- Menu reorganisation, slice 3: the bar on the map is `#mapBar` inside `#stage`, an absolutely positioned overlay, so the canvas keeps its size and place and `npm run fp-ab` still prints 60 identical frames. It has `pointer-events: none` except on its buttons and its two ends, `#mbTool` and `#mbChoice`, so their tooltips show. Each `TOOLS` entry in `legacy/03-editor.js` gains a `keys` list of `[keys, what it does]` pairs, which the bar draws as key-caps; `hint` stays for tooltips and the status bar. `renderMapBar()` in `legacy/07-ui.js` runs from `renderTopbar` and only touches the page when the tool, its choice, the setting, the style or a Show flag changed. It hides the bar when `mode !== "2d"` or the Bird's-eye view is open, and closes the Display panel with it. `#displayMenu` is a drop-down run by `toggleMenu` with `alignRight`. Its six thumbnails are drawn at runtime by `Render2D.draw` (`settingPreview` for the styles, `showPreview` for Grid, Light and Below) into canvases that are kept and redrawn in place: the styles when the setting changes, the Show pictures when the setting or style changes. Below is `aria-disabled` when `levelBelow()` finds nothing. `setStyle()` keeps the old storage: `Editor.setOption("styleId")` and `gridwalk.style` in localStorage, no history op. `Editor.setInsetTop(px)` tells the editor how much of the canvas the bar covers: `fitView` starts the map below it, with room above the top row for an object's rotate handle, and the scene's `safeTop` makes `drawOverlay` drop the Measure label below it. The bar is a CSS size container, and two `@container` tiers (760 px and 680 px) drop extras so it keeps 40 px spare at 1200, 1280 and 1440 px wide. The e2e scripts that used `#selStyle` now open Display and click the style (`pickStyle`). `e2e/editor-menu.cjs` has a slice 3 section and writes `e2e/out/menu-bar-*.png`.
- Menu reorganisation, slice 2: `openSettingPicker()` in `legacy/07-ui.js` now opens `#settingMenu`, a drop-down run by `toggleMenu` and `closeMenu` like `#mapMenu`. The `selSetting` list is gone; the right panel has `#btnSettingRow` instead. `settingCard()` builds the cards for both New map and the picker (compact for the picker). The picker's 33 previews are drawn the first time it opens and kept in the panel, redrawn only when the map style changes, so opening it again draws nothing. `e2e/editor-menu.cjs` has a slice 2 section with real clicks and writes `e2e/out/menu-setting-picker-1440.png` and `-1280.png`.
- Menu reorganisation, slice 1 ([plan](docs/plans/2026-12-10-menu-reorganisation.md)): the top bar markup is in `legacy/head.html`, and its wiring is in `legacy/07-ui.js`. `toggleMenu` and `closeMenu` run the drop-down menus (`#mapMenu`, `#fileMenu`), which later slices can reuse. `openPrefs()` holds the Preferences dialog; its controls keep the ids `help-fp-detail`, `help-fp-smooth`, `help-reduce-motion`, `help-reduce-motion-follow` and `help-reduce-motion-note`. The ids `btnNew`, `btnLoad` and `btnExport` are now File menu items, so the e2e scripts click `#btnFile` first. The Save dot reads `IO.isDirty()` from `setSaveStatus`, which IO calls whenever that flag changes. The temporary `#viewSection` at the top of the right panel holds the controls that slices 2 to 4 move; it is exempt from the dimming while walking, as those controls were in the top bar. The top bar stays 43 px tall, because `npm run fp-ab` compares the first-person canvas, whose size follows the stage's; an earlier draft with a second row under the top bar made every frame two dozen columns wider and failed it. A capture-phase keydown listener in `UI.init` runs before the raycaster's own: Esc closes an open menu or dialog first, and while walking, an open dialog keeps the keyboard.
- `e2e/editor-menu.cjs` checks the top bar with real clicks, in sections that later slices extend. It serves the editor over a local http server and stubs the 3D viewer, because Bird's-eye refuses `file://` pages and the real viewer loads three.js from a CDN. It checks that the top bar is pixel-identical in Map, Walk and Bird's-eye, with the view switcher's columns masked, because its lit button is meant to move. It also checks that every control sits in the same place in all three views, and that nothing overflows at 1280 and 1440 pixels wide. It is part of `npm run e2e`. Most of the 16 reference screenshots show the old top bar, so they need refreshing from a Linux CI run.

- Decision D4 is settled: new features go into the phase 1 editor first, with their data logic in the shared core files so the phase 2 port gets it for free. Phase 2 is paused but still built and tested. See [docs/TRANSITION.md](docs/TRANSITION.md); `AGENTS.md` carries the rule for agents.
- Decision D6 is settled: players see the map mostly on paper, as a print or a hand-drawn mat, and sometimes on a TV. The backlog now puts true-scale printing and a mat reference sheet first, and the calibrated TV mode after them.
- The backlog gained seven rows from a review of visual features (creature tokens, a printer-friendly map look, room dressing, sharper first-person textures, setting packs, object variants and small polish), and every backlog row now has a GitHub issue with a description, a checklist and pictures. `docs/BACKLOG.md` keeps the order; the issue pictures live in `docs/backlog/img/`.
- A research report, [docs/research/2026-12-10-object-art-options.md](docs/research/2026-12-10-object-art-options.md), compares keeping all object art drawn in code with bundled or imported art, and lists libraries and techniques that would improve code-drawn objects.
- Two editor tools now head the backlog, at the owner's request: a Measure tool that reads distances in feet ([#58](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/58)) and an Erase tool that removes anything ([#59](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/59)). Every other row moved down two places, and the issues' rank lines and priority labels moved with them.
- Build plans for the Measure tool, the Erase tool and a menu reorganisation are in [docs/plans/](docs/plans/README.md), with the order for the next release. The menu reorganisation is backlog row 3 ([#61](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/61)), and every later row moved down one place.
- Backlog row 28 ([#63](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/63)), added at the owner's request: a per-level switch so floor next to empty space no longer always counts as a wall in first person and the 3D view.

## [0.2.0] - 2026-12-09

This release makes first person sharper and easier to move around in. A new detail setting draws the walkthrough at up to full screen height with finer textures and lighting, and lowers itself on a slower computer, so the worst case is the picture you had before. You can also walk through walls, and the editor shows larger previews.

**Highlights**

- **First-person detail** in the Help panel (the **?** button): **High**, the new default, draws first person sharper, with finer textures and smoother torchlight. **Normal** is the original look.
- On a slower computer, High lowers itself to keep walking smooth and tells you once. It never drops below the picture first person used to show.
- **Smooth scaling** softens the blocky pixels in first person, if you prefer that look. It is off by default.
- Press **G** in first person to walk through walls and reach any part of the level.
- Press **M** to free the mouse without leaving first person. A prompt now tells you how to look around with the mouse.
- Bigger previews in the setting picker and the object library.
- Small Dwarven landscape and Mine maps no longer fail to generate.

### Added

- First person has a **First-person detail** setting in the Help panel (the **?** button). **High**, the new default, draws first person sharper on a fast computer, up to the full height of the view. On a slower computer it lowers itself to keep walking smooth, and says so once. **Normal** keeps the original look: it uses the same four sizes as before, picks between them the same way, and draws each of them exactly as before. A **Smooth scaling** box under it softens the blocky pixels instead of keeping them sharp and square. Both choices are remembered in this browser, not in the map.
- At **High**, first person also draws walls, floors, doors and objects from textures twice as fine, so edges are cleaner and the grain of stone and wood is finer, and pools of torchlight have smaller steps. The pictures are the same ones, only sharper. Entering first person at High takes a moment longer while the finer textures are made. **Normal** is unchanged.
- First person has a walk-through-walls mode. Press **G** to pass through walls, doors and solid rock, so you can reach any part of the level quickly. Press **G** again to stop; if you are inside a wall, you step back onto the nearest open floor.
- First person makes the mouse easier to find. When mouse look is off, a prompt under the crosshair says to click the view, or to turn with the arrow keys. **M** turns mouse look off and on without leaving first person, so you can get your cursor back. The help line and the Help panel list both keys.

### Changed

- At **High**, first person measures how fast your computer draws each time you enter it, while the view is still dark, and starts at the sharpness it can keep up. **Normal** picks its sharpness as before.
- The setting picker shows bigger previews, about five settings to a row on a wide screen instead of eight. The same picker opens from **New**.
- Object and prebuilt previews in the library are a little larger and sharper, and the selected object's preview in the properties panel is half again as big.

### Fixed

- Dwarven landscape and Mine maps less than 8 squares tall no longer fail to generate. A very small one now comes out as a small furnished hall. Every map that generated before is unchanged, so old seeds and share links give the same map.

### For developers

- At High, first person's resolution steps are chosen by a new step controller (`Raycaster.stepper`), which measures on entry with the view held dark, drops at the original 13 ms threshold, predicts the next step's cost from its pixel count before rising, waits five seconds after a drop before rising, and is tested with made-up frame costs in the new `e2e/editor-fp-detail.cjs`. `Raycaster.setDetail(level, { adapt, rows })` pins the detail for tests, and every first-person screenshot script now pins Normal at 380 rows. On High only, a step change scales the look pitch with the row count, so the horizon stays put; Normal leaves the pitch alone, as before.
- At High, first person uses 128 px textures (`TS`) drawn on the same 64-unit grid (`T`) with a scaled context, and four light samples per square (`LR`). Each prepared level stores both, `Raycaster.debug()` reports them as `texSize` and `lightRes`, and changing the detail level inside first person rebuilds the level in place. If 128 px textures cannot be made, it warns once and uses 64 px ones. `e2e/editor-fp-detail.cjs` checks all of this. See [docs/FIRST-PERSON.md](docs/FIRST-PERSON.md).
- `npm run fp-ab` (`scripts/fp-ab.cjs`) builds `main` and this checkout and checks that Normal draws byte-identical first-person frames: it should print `60 identical, 0 different`.
- Two new compared screenshots, `fp-high-dungeon.png` and `fp-high-village.png`, with references from Linux CI. Normal keeps first person's original step rule (`Raycaster.legacyStepper`), so a computer settles on the same step at Normal as before.
- `npm run e2e` now compares 16 stable screenshots with reference images in `e2e/reference/`, using `pixelmatch`. The comparison runs on Linux only, so in practice in CI. Refresh the references from a CI run with `npm run screenshots:accept -- <folder>`.
- A new map sweep (`tests/map-sweep.test.ts`) generates 2,526 maps across every setting, level count and ten sizes, and checks the rules a generated map should follow. Today's 176 known problems are tracked in `tests/sweep/known-failures.txt`, and `npm run sweep:update` rewrites that file after a fix. The sweep found the dwarven and mine crash fixed above; the rest is backlog row 3.
- A share-link fuzzer (`tests/share-link-fuzz.test.ts`) throws generated text at the link decoder with `fast-check`. It found one bug, now fixed: the decoder accepted a seed holding half of a surrogate pair, which could never be shared again. A browser address cannot carry that character, so no DM could have hit it.
- `npm run build-legacy` fails when the single-file editor grows past 750,000 bytes. It is about 527,000 bytes at v0.2.0.
- `e2e/editor-fp-modes.cjs` checks walking through walls and the mouse-look prompt, and `npm run e2e` runs it.
- New development dependencies: `fast-check`, `pixelmatch` and `pngjs`.
- The README has an "If something goes wrong" table and says how to reach first person from the quick start. The unit-test count in the README, ROADMAP and TRANSITION docs is now 102.
- The code is now licensed under the GNU Affero General Public License, version 3 or later (`LICENSE`, and `"license": "AGPL-3.0-or-later"` in `package.json`). v0.1.0 was released before the licence was added, so this is the first licensed release. The repository is still private.

## [0.1.0] - 2026-12-07

The first numbered release of Five Foot Step. It covers everything built so far: the battle map editor from the original build chat, and the work since it moved into this repository.

**Highlights**

- A battle map editor that runs in one browser page, works offline and needs no install. It has 33 settings that each generate a starter map from a seed, 48 prebuilt rooms and scenes, three map styles (Tactical, Parchment and Painted), and maps with several levels.
- Walk your map in first person. Torches flicker, doors open and close with a short animation, and the Dwarven, Fungal grotto and Natural caverns settings each have their own look.
- **Share** a generated map with a link. Anyone who opens the link gets the same map.
- Export a **Player copy** that hides secret doors, concealed traps and DM notes, ready to hand to players or put on a screen.
- See the map in 3D inside the editor with the **3D** button.
- The editor is on the web at https://projects.prisantlabs.com/ttrpg-five-foot-step/.

### Added

- The battle map editor itself, from the claude.ai build chat (29 November to 3 December 2026), with 15 sample maps. The handoff also brought the phase 2 app foundation and two prototypes, listed under For developers.
- First person feels alive. Fire-like lights (torch, brazier, campfire, fireplace, bonfire, fire, candles, chandelier, forge) flicker smoothly, lava flickers gently, and the other lights hold steady. Doors now take a quarter of a second to open and close: a wood or iron door slides along its edge, a double door parts from the middle, and a portcullis rises. The door still opens or closes at once for movement and for Undo, and only the drawing is animated. The doors slide or rise rather than swing on a hinge, because a true swing needs a rotated wall segment in the ray loop. That is a possible follow-up.
- A **Reduce motion** checkbox in the Help panel (the `?` button) turns off flicker and door animation. It follows your system setting until you tick or untick it, and a "Follow system setting" button returns to that. The choice is saved on this device.
- A **Player copy** option in the Export PNG dialog. It exports a map the DM can hand to players or put on a screen: secret doors are drawn as plain wall, and concealed traps (pit, spike trap, pressure plate, collapsing floor, bear trap, arrow trap, warding glyph, poison gas, falling rocks, quicksand), the monster spawn, boss and note pin markers, object labels and cell notes are left out. Visible hazards such as lava, deep water and a chasm stay, and so do locked doors. The file name gets a `-player` suffix before the size, and the Labels checkbox is disabled while it is ticked. Your map is not changed.
- A **Share** button in the editor's top bar. It makes a link that opens the same generated map on the public site: the link carries the setting, seed and generator options (size, levels, object density, hazards), not the map. The dialog says what it can honestly promise. A map that still matches its seed gets a link and "Anyone who opens this link gets this exact map." An edited map gets a link to the original layout, with a note that edits are shared by saving the file. A hand-drawn map gets no link. Opening a link builds the map without the setting picker, warns when the link was made with an older generator, and leaves the autosave alone. Pasting a link into a tab that is already open asks before it replaces the map. Links from strangers are read as plain text only. Full-map links (the whole map compressed into the address) are not part of this release.
- A **3D** button in the editor's top bar. On the website it shows the current map and level in the 3D Spike inside the editor, with Refresh, Open in new tab ↗ and Back to 2D buttons. Esc goes back to 2D.
- The website, live at https://projects.prisantlabs.com/ttrpg-five-foot-step/. The editor is at the site root, and the phase 2 app is at `/next/`.

### Changed

- Natural caverns looks distinct in first person: warm lantern light on pale limestone, dripstone curtains that taper down the walls, and a rough rock ceiling dotted with stalactite bases. Before, it was a murky grey close to Dungeon.
- Fungal grotto looks distinct in first person: a dark, cool teal atmosphere, glowing shelf fungus on the walls and glowing spores on the ceiling.
- Dwarven landscape looks distinct in first person: warmer and brighter lamplit light, carved walls with a rune band and bronze inlay, and a ribbed vaulted ceiling. Before, it looked almost the same as Dungeon.
- The top bar no longer squeezes its button groups until they overlap. The level tabs give way first and scroll, and the "battle map editor" subtitle hides below 1600 px.
- The setting picker uses a landscape layout on desktop: the settings fill the left and the map options stay in view on the right. On narrow or portrait windows it falls back to one column.
- A new map starts with a generated starter layout by default, so double-clicking a setting shows that setting instead of an empty grid. The editor remembers if you switch to blank maps.
- The product is renamed from the working name Gridwalk to Five Foot Step in page titles, app headers, the prototypes, the docs and the npm package name. Internal storage keys, the default seed and file names keep the old name, so existing saves and seeds still work.

### For developers

- The handoff also brought the phase 2 Vite and React foundation, the Style Lab and 3D Spike prototypes, unit tests, browser tests and docs.
- `Model.flicker(t, phase, amount)` in the shared core: a smooth, deterministic flicker multiplier (no random source and no clock). Test hooks `Gridwalk.Raycaster.setReduceMotion`, `lightAt` and `doorAnims`, and a browser check that is the first to use Playwright's fake clock. The Reduce motion choice is stored under `gridwalk.reduceMotion`.
- Catalog entries can carry a `dmOnly` flag, and `Model.playerView(level)` builds the player copy. The flag is never saved, so there is no schema change.
- `GENERATOR_VERSION` and the link functions `encodeLink`, `decodeLink`, `mapFromLink`, `recoverLink` and `linkReproduces` in the shared core, with `tests/share-link.test.ts`, a share-link self-check entry and browser checks. Bump `GENERATOR_VERSION` whenever an intended change alters what an existing seed generates.
- Settings can carry an optional light `tint`, and wall and ceiling textures can carry a glow layer that stays bright in the dark. Settings and textures without them render exactly as before.
- Pinned generator fingerprints: 104 maps across every setting are compared on each `npm test`, so an unintended change to any generator fails the build. `npm run fingerprints:update` rewrites them after an intended change.
- Browser tests run in CI on pull requests that change more than documents, with full Chromium, and upload their screenshots as an artifact. In three of the four editor scripts, a failed in-app self-check now fails the browser run. [docs/TESTING.md](docs/TESTING.md) explains what to run when and what each test proves.
- Repo scaffolding: `AGENTS.md` with `CLAUDE.md` importing it, `.gitattributes`, `.editorconfig`, this changelog, and issue and pull request templates.
- `npm run build:site`, which assembles the GitHub Pages site into `_site/`. The Pages workflow calls it instead of assembling the site inline, and puts the phase 1 editor at the root instead of the phase 2 app.
- The CI job is named `build-and-test`.
- [docs/RELEASING.md](docs/RELEASING.md): how versions are numbered, how this changelog is written, and how a release is cut and published.

[Unreleased]: https://github.com/prisant-labs/ttrpg-five-foot-step/compare/v0.2.0...HEAD
[0.2.0]: https://github.com/prisant-labs/ttrpg-five-foot-step/compare/v0.1.0...v0.2.0
[0.1.0]: https://github.com/prisant-labs/ttrpg-five-foot-step/releases/tag/v0.1.0
