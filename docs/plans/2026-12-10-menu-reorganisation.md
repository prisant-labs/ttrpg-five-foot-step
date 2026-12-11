# Plan: reorganise the editor's menus ("Options on the map")

**Status: shipped.** All seven slices merged by 2026-12-11 (PRs #67 and #69 to #74), for release 0.3.0, and issue #61 is closed. Written 2026-12-10, after three rounds of prototypes with the owner. The owner chose round 3, option 2, "Options on the map". This plan says what to build in the phase 1 editor, in what order, and how to check it. The backlog row and issue are listed in [the plans index](README.md).

## What the owner chose

The idea fits in one sentence. The top bar holds only what belongs to the whole map, so it never changes when you switch views. A bar along the top of the map holds everything about the view you are in.

![Map view: the bar on the map, with the Display panel open](img/menu-map-display.jpg)

The prototype is in `_local/designs/2026-12-10-menu-reorg/round-3.html`, with its source in `source/` beside it. The `_local` folder is gitignored, so it exists only on the owner's machine. The pictures in this folder are the record that travels with the repo.

### The top bar, left to right

1. The tool panel button and the brand, as today.
2. **The map chip**, in two parts. The left part shows a small picture of the setting and the map's name; it opens a menu with Rename map and Change setting. The right part reads "Dungeon ▾". It opens the setting picker (below).
3. **The view switcher**: Map, Bird's-eye and Walk, each with an icon. These replace "2D", "3D" and "First person". Bird's-eye is the 3D view; Walk is first person.
4. Undo and Redo as icon buttons.
5. **File ▾**, a menu with New map, Open, Picture of this level (PNG) and Player copy (PNG). It replaces the New, Load and Export PNG buttons.
6. **Save**, with a dot when there are unsaved changes. Share, as an icon.
7. **A gear button** that opens Preferences: first-person detail, smooth scaling and reduce motion. These move out of the Help dialog. They stay browser preferences (`gridwalk.fpDetail`, `gridwalk.fpSmooth`), never map data.
8. Help (`?`), as today.

The Setting and Style lists, the Grid, Light and Below buttons, and the level tabs all leave the top bar.

### The bar on the map

The bar is an overlay along the top of the map area. Its contents depend on the view.

| View | Left side | Right side |
|---|---|---|
| Map | The tool's name and icon, then its keys as key-caps, such as "Drag paint", "Shift+drag rectangle" | The tool's current choice (floor, wall type, door, object, prebuilt), then the **Display** button |
| Bird's-eye | "Bird's-eye" and its keys: drag to turn, right-drag to pan, wheel to zoom | Levels: Stacked or Side by side; Refresh; New tab |
| Walk | "Walk" and its keys: WASD move, E door or stairs, Esc back to the map, ? more keys | Mouse: **Hold and drag** or **Mouse lock** |

The keys text comes from each tool's `hint` in `TOOLS` (`legacy/03-editor.js`). The hint under the tool cards goes away.

**Display** opens a panel under the button's right edge, with two groups of thumbnails. **Show** holds Grid, Light and Below, each with a check mark when on. **Style** holds Tactical, Parchment and Painted, and the unselected ones are faded. The panel stays open while you toggle, and Esc closes it. Below is greyed out on the lowest level, and its tooltip says why. The G, L and H keys keep working.

![Walk view: the bar holds the keys and the mouse mode](img/menu-walk-bar.jpg)

### The levels list

The level tabs become a list in the top-left corner of the map, under the bar. Each level takes one line, with its elevation on the right, and "+ Add level" sits at the bottom. The list shows in all three views. Right-clicking a level opens Rename, Move up, Move down, Duplicate and Delete. These are today's level buttons in the right panel, which go away. All of them already exist as history ops in `legacy/03-editor.js`.

### The left panel

- **Nine tools in a 3 × 3 grid**: Select, Measure, Erase, Brush, Room, Wall, Door, Object and Prebuilt. Measure and Erase come from their own plans, so this slice lands after them.
- **The library follows the tool.** The Object tool shows the object list; the Prebuilt tool shows the prebuilt list. Other tools show their choices (floors, wall types, doors). The Objects / Prebuilts switch goes away.
- **The "All" box goes away.** The object list always shows every object, in three groups: "Picks for [setting]" (the setting's `objectPalette`), "Everything else", and "Usually in other settings". Each list keeps a search box that filters as you type.
- In Bird's-eye and Walk, the tools are dimmed, with a note: pick a tool to go back to the map with it, or press Esc.

![The object library under the Object tool](img/menu-object-library.jpg)

### The setting picker

"Dungeon ▾" opens a panel that says, in one line, that the setting covers the whole map and every level. It lists what the setting changes, and that changing it keeps everything drawn. Below that come all 33 settings in their groups, each with a thumbnail. Clicking one calls `Editor.setSetting`, which is already one undoable step. The right panel keeps a setting row that opens the same picker.

![The setting picker under the map chip](img/menu-setting-picker.jpg)

## What must not change

- **Saved maps.** Nothing here touches saved data, so `SCHEMA_VERSION` stays as it is. The setting stays a whole-map property.
- **The core library function.** `catalogFor` in `legacy/01-model.js` stays. The library code in `legacy/07-ui.js` stops passing `showAllSettings`, and builds the three groups itself. Check the object reset at `legacy/03-editor.js:186-187`: with no "All" box, it should keep the chosen object even when the setting changes.
- **First person.** The Walk bar sits outside the first-person canvas. Run `npm run fp-ab` before and after the Walk slice anyway; it must print 60 identical frames.
- **The size budget.** Draw every thumbnail at runtime with `Render2D.draw` on a small canvas, as `settingPreview` in `legacy/07-ui.js` already does. Never embed pictures. The built file is about 527 KB, against a budget of 750,000 bytes.
- **No external requests and no build step** in `legacy/` (AGENTS.md).

## Build it in slices

Each slice is its own pull request, merged through the solo-repo merge check before the next one starts. Every slice changes what the editor looks like, so every slice also refreshes the reference screenshots (see "Checking each slice").

| # | Slice | Main files | Notes |
|---|---|---|---|
| 1 | Top bar: map chip, view switcher with icons, File menu, Save dot, gear and Preferences | `head.html`, `07-ui.js` | Keep the element ids that the e2e scripts use, or update the scripts in the same PR. Today they use `selStyle`, `btnExport` and `btnNew`. Put `btnNew` and `btnExport` on the File menu's items |
| 2 | Setting picker under the chip, and the right panel's setting row | `07-ui.js`, `head.html` | Reuse the setting picker's cards and `settingPreview`. Removes the `selSetting` list |
| 3 | The bar on the map in Map view: tool keys, the tool's choice, Display and its panel | `07-ui.js`, `head.html` | Removes the Style list and the Grid, Light and Below buttons from the top bar. Draw the six Display thumbnails once and cache them, redrawing when the setting changes |
| 4 | The levels list on the map, with its right-click menu | `07-ui.js`, `head.html` | Removes the level tabs and the right panel's level buttons |
| 5 | Nine-tool grid, and the library that follows the tool | `03-editor.js` (`TOOLS`), `07-ui.js` | Needs Measure and Erase merged first. Removes the switch and the "All" box |
| 6 | The Walk bar: keys and mouse mode | `07-ui.js`, `05-raycaster.js` only if the mouse mode needs a new hook | Run `npm run fp-ab` before and after |
| 7 | The Bird's-eye bar | `07-ui.js`, `prototypes/spike3d/` | The 3D view is an iframe of `prototypes/spike3d/` with its own controls inside. The bar must drive that page, for example through `postMessage`. That page ships with the public site, so do this slice last. If it grows, split it into its own backlog row and release the rest without it |

### Progress

- **Slice 7 (the Bird's-eye bar) is built, so every slice is built.** It stayed one slice: the 3D page already had both layouts behind its Explode button, so driving it took 24 added and 7 removed lines in `prototypes/spike3d/index.html`, with no change to how the page loads or draws the map. In Bird's-eye, `#mapBar` shows "Bird's-eye" and the keys Drag turn, Right+drag pan and Wheel zoom, as in the prototype. On the right are Levels (`#mbLevels3d`: Stacked or Side by side), Refresh and New tab ↗. The layout is the browser preference `gridwalk.levels3d`. The bar talks to the framed page through `postMessage`, to the editor's own origin only: `{ type: "gridwalk:levels", layout: "stacked" | "side" }` and `{ type: "gridwalk:level", level }`. The page accepts a message only from its parent frame on the same origin. It starts from `&levels=side` in its address, which New tab also uses. It differs from the plan in four ways:
  - **The 3D page's own bar is hidden inside the editor**, as in the round-3 prototype, because the bar on the map sits where it was. That bar held Overview and Walk, a button per level, and Explode. Explode is now Levels in the bar. **The levels list now picks the level the 3D view shows** (`gridwalk:level`); before, a click on it changed only the editor's level. The 3D page's own walk mode is reachable only by a click on the 3D picture and then Tab, which the page's bottom line says; after a click on the bar the keyboard is in the editor, where Tab starts the editor's Walk. New tab shows the page with its own bar, as before.
  - **The old bar at the bottom right is gone.** Its Back to the map is the Map button and Esc, and its caption, "Edits show after Refresh", is in Refresh's tooltip.
  - **The 3D page's message listener and its `embed` class come before its three.js check**, so they work even when three.js does not load. That also lets `e2e/editor-menu.cjs` test the real page, with three.js answered by an empty script. Sections 1 to 6 still use the stub page.
  - **Messages are re-sent when the frame loads**, because a message sent while Refresh reloads the page would be lost.
  Checked with the real three.js r128 (not in CI: `npm install` in `prototypes/spike3d`, then the editor framing it): Stacked and Side by side lay the levels out as the Explode button did, a click on Level 2 shows the Level 2 cutaway, a drag turns the view, and Refresh keeps the layout and level, with no console errors.
  Notes:
  - **The reference screenshots** do not show Bird's-eye, so slice 7 changes none of them.
  - **At 1200 x 760 the Bird's-eye bar had 70 px to spare on Windows**, so expect about 10 px on Linux; `e2e/editor-menu.cjs` prints the number (`slack`). At that width the bar already uses the short labels "Stack" and "Side", and hides the word "Levels" and the name "Bird's-eye".
  - **The 3D view shows the map as it was when it opened.** Moving, adding or deleting a level in Bird's-eye can leave the levels list and the 3D view out of step until Refresh, as before. A level the 3D view does not have is ignored.
  - **Taking the stairs in the 3D page's own walk mode does not move the levels list's mark.** The page does not tell the editor.
  - Side by side frames the whole row from far away, so on a map with three large levels the first level can sit at the bottom-left edge of the view. That framing is the 3D page's own, and it is unchanged.

- **Slice 6 (the Walk bar) is built.** In Walk, `#mapBar` shows "Walk" and the keys WASD move, E door or stairs, Esc back to the map and ? more keys, and on the right `#mbMouse`: Hold and drag or Mouse lock. Display is hidden in Walk. `npm run fp-ab` printed 60 identical frames before and after. It differs from the prototype in four ways:
  - **Hold and drag is the default** (the owner's decision of 2026-12-11, to try it; the slice first shipped with Mouse lock as the default, because it is how first person had always worked). A saved choice still wins. Mouse lock does not capture the pointer when you click it in the bar, only at the next click on the view, so the bar stays clickable.
  - **? did nothing while walking**, so the capture listener in `init()` now opens the keyboard shortcuts for it, after freeing the pointer.
  - **The line at the bottom of the view stays**, shortened to the keys the bar leaves out: Shift run, the arrow keys, F, G and (in Mouse lock) M.
  - **The minimap and the top line moved under the bar.** The minimap starts at 52 px, level with the levels list, and the top line sits under it. The prototype did not show the top line.
  The two notes from slices 3 and 4:
  - **A click on a level line while walking now takes the walker there** (`pickLevel()` and `Raycaster.goToLevel`). It keeps the walker's spot when that level has floor there, and otherwise uses `Editor.walkStart()` on that level. A level with no floor says so and nothing moves. The stairs now set the editor's level too, so the list always marks the level being walked. This was chosen over a tooltip because the old click was silently undone when you left Walk: `leaveFirstPerson` put the editor back on the walker's level. + Add level while walking keeps the list on the walker's level.
  - **Display is still not reachable while walking.** It changes only the 2D map; G, L and H still work in the Map view. Nothing breaks: entering Walk with the Display panel open closes it.
  - A right-click on a level with no floor while walking shows the same "no floor" note and opens no menu, because the menu acts on the current level and the walker cannot go there.
  Notes for slice 7:
  - **The reference screenshots** that show Walk need the usual refresh from a Linux CI run: the bar is new over the view, and the minimap, the top line and the bottom line moved or changed.
  - **At 1200 x 760 the Walk bar had 83 px to spare on Windows.** Linux fonts ran about 60 px wider on the Map bar, so expect about 20 px there; `e2e/editor-menu.cjs` prints the number (`slack`).
  - **The level menu while walking** (Move up, Move down, Duplicate, Delete) still acts on the editor's level list without telling the walker. Move and Delete can leave the walker's level number pointing at another level until you leave Walk. This is as slice 4 left it.
  - **`renderMapBar()` now has two branches**, Map and Walk (`renderWalkBar()`); Bird's-eye can follow the Walk branch's pattern, with `mapBarKey` starting with its own prefix.

- **Slice 5 (the left panel) is built.** `TOOLS` is in grid order, so `renderTools()` draws the 3 x 3 grid as it is; keys go by `key`, not position. The library follows `Editor.state.tool`: `#catalogSection` shows only for the Object and Prebuilt tools, with `#catalogTitle` saying which. `libTab`, `#chkAllSettings` and `state.showAllSettings` are gone; `showAllSettings` was never in the saved map. The object list builds its three groups from `objectPalette` and `catalogFor()`, with `data-group` `picks`, `rest` and `other`. It differs from the prototype in four ways:
  - Every object shows; there is no "Show all" button. Inside Everything else and Usually in other settings the objects sit under small headings by kind, in `CATEGORIES` order, because 127 objects in one grid are hard to scan.
  - **Recent** stays, as its own strip above the three groups, and hides while you search. A group heading folds its group, as the category headings did, and the fold is kept in `gridwalk.collapsed`.
  - The tool cards keep their native tooltips (name, key and hint). The prototype's rich hover card and "new" badges were not built.
  - Doors are among the 148 objects, so they are listed (under Everything else, Doors). Picking one switches to the Door tool, as before.
  A setting change now keeps the chosen object (`syncPaletteToSetting(true)` in `setSetting`); a new map still starts on an object its setting offers.
  In Walk and Bird's-eye, `#app.tools-away` dims the cards and shows `#viewNote`; `pickTool()` leaves the view before `setTool`. A tool key in Bird's-eye does the same, when the page has the keyboard (the 3D frame usually has it). `#app.walking` no longer disables `#left`.
  Notes for the later slices:
  - **`#toolSection` now scrolls** (`flex: 0 1 auto`) so the Brush's floors stay reachable on a short window with the library hidden.
  - **The reference screenshots** that show the left panel need the usual refresh from a Linux CI run; `y2-prebuilts` now shows the Prebuilt tool's list without the switch.

- **Slice 4 (the levels list) is built.** `#levels` sits in `#stage` at left 8 px, top 52 px (under the bar), z-index 5 so it also shows over Walk and Bird's-eye. It is 168 px wide and its lines scroll after 150 px. The right-click menu is `#levelMenu`, opened by `openLevelMenu()` through `menuEl` and `menuAnchor`; it makes the clicked level current first, as the prototype does, so Rename, Move up, Move down, Duplicate and Delete act on the current level. The list order is the order of `map.levels`: Move up is the old Move left. A level's elevation does not follow its order.
  Notes for the later slices:
  - **`#viewSection` is not empty.** It still holds the setting row (`#btnSettingRow`) under a "Setting" heading, so slice 4 did not delete it. The slice that moves the setting row out deletes the section and its CSS.
  - **`Editor.setInsetLeft()`** tells `fitView` how much room the list needs at the left (list right edge plus 12 px). A map that starts under a taller list needs a new value there. An e2e script that drags on the map at a fixed view must keep its cells clear of the list, as `e2e/editor-erase.cjs` now does (zoom 38, ox 184).
  - **While walking, a click on a line changes the editor's current level, not the walker's level.** That is what the tabs did, so slice 6 may want the Walk bar to say so or to follow the click.
  - **Undoing an Add level on that level crashed the bar** (slice 3 reads the current level in `renderMapBar`). `syncAfterHistory()` now fixes the level index before it emits "tool".

- **Slice 3 (the bar on the map, Map view) is built.** `#mapBar` floats over the top of `#stage`, 8 px in from the edges and 36 px tall, and hides whenever the view is not Map (`mode !== "2d"` or the Bird's-eye view is open). It differs from the prototype in four ways:
  - The tool's choice is shown, not a drop-down. You still pick it in the left panel.
  - Erase's choices sit in the bar with no "A drag removes" label, as Everything, Floor, Walls and doors (written "Walls, doors") and Objects. The left panel keeps them too, two by two.
  - The bar shrinks in two steps on a narrow stage, using CSS container queries on the bar. At 760 px of bar or less (a 1280 px window with both panels open), Display loses its small pictures, the choice loses its label word, and Erase's choices shorten to All, Floor, Walls and Objects. At 680 px or less (1200 px), the tool's name and the choice's name go where an icon stands for them. Every tier keeps room to spare for the widest tool (8 px on Linux, 70 px on Windows). Narrower still, the keys hide whole pairs from the end.
  - The Show thumbnails are drawn in the style in use, so they look like the map.

  Notes for the later slices:
  - **The bar is click-through** (`pointer-events: none`), except its buttons and its two ends (`#mbTool`, `#mbChoice`), whose tooltips name what a narrow window hides. `Editor.setInsetTop()` tells the editor its height. `fitView` starts the map below the bar, with room for a top-row object's rotate handle, and the Measure label drops below it. Slice 4's levels list sits under the bar on the map's left; give it the same treatment, or raise the inset, so a fitted map does not start under it.
  - **The Walk and Bird's-eye bars (slices 6 and 7) go in the same `#mapBar`.** `renderMapBar()` hides it outside Map view today; change that test and fill `#mbTool`, `#mbKeys` and `#mbChoice` per view. `keyChip()` draws a `[keys, what]` pair. While walking, keys reach the raycaster first, so the Walk bar must not take focus.
  - **Display is not reachable while walking.** The old Grid, Light and Below buttons in the right panel were. They only change the 2D map, so nothing is lost, but slice 6 may want them in the Walk bar if the owner asks.
  - **The reference screenshots** in `e2e/reference/` show the old right panel and no bar, so they need the usual refresh from a Linux CI run.

- **Slice 2 (the setting picker) is built.** "Dungeon ▾" and Change setting… open `#settingMenu` under the chip, through `toggleMenu`. It is 580 px wide, with a heading, the list of what a setting changes, and the 33 settings in five groups; the list scrolls inside the panel, so it fits 1280 × 800. `settingCard()` in `legacy/07-ui.js` builds the cards for this picker and for New map. The previews are drawn once per map style and kept. The right panel's `selSetting` list became a setting row (`#btnSettingRow`) that opens the same picker. One small difference from the prototype: the right panel's row says "Setting for all levels, change..." and does not give the level count. The picker's heading line does.

- **Slice 1 (the top bar) is built.** It differs from the prototype in three small ways:
  - Preferences opens as a dialog, not as a drop-down. The dialog reuses the existing controls, a list and two tick boxes, and their ids, so the tests carried over.
  - The level tabs, the Setting and Style lists, and Grid, Light and Below did not fit beside the new top bar at 1280 pixels wide. They wait in a temporary section at the top of the right panel (`#viewSection` in `legacy/head.html`) until slices 2 to 4 move them. The last of those slices deletes the section. They stay usable while walking, as they were in the top bar.

  The menus run through `toggleMenu` and `closeMenu`, for later slices to reuse. `e2e/editor-menu.cjs` has one section per slice.

  **A rule for the later slices.** `npm run fp-ab` compares the first-person canvas byte for byte with `main`'s, and that canvas takes its size from the map area. So the top bar's height (43 px), the status bar and the side panels' widths must not change. A second row under the top bar was tried first, and it failed `fp-ab` on all 60 frames. New controls for a view go on the map area as an overlay, or inside a panel.

## Checking each slice

1. `npm run check` passes: typecheck, tests, both builds, and the size budget.
2. `npm run e2e` passes, and you have looked at the screenshots in `e2e/out/` for every view the slice touches.
3. **Reference screenshots.** Most of the 16 references in `e2e/reference/` capture the whole page, so most slices change them. Push the branch and let CI run. Download its `e2e-screenshots` artifact, then run `npm run screenshots:accept -- <folder>`, look at the new images, commit and push again. Never take references from Windows or macOS (`docs/TESTING.md`).
4. Add an e2e check for each new control, with real clicks: the chip opens the setting picker, Display toggles Grid, the levels list switches levels, and the library follows the tool.
5. Record the change under `## [Unreleased]` in `CHANGELOG.md`, in plain words for the DM.

## Done looks like

- The top bar is the same in Map, Bird's-eye and Walk.
- Every control that was in the old top bar has one home, and its keyboard shortcut still works.
- No feature was lost. Every button in the old editor maps to a place in the new one, and the e2e scripts prove the main ones.
- `docs/ROADMAP.md` and the README describe the new layout. The README's screenshots are refreshed if they show the old top bar.

## Open questions for the owner

- **Map size in the map chip's menu.** The prototype showed it, but the editor has no resize operation today. The plan leaves it out. **Answered 2026-12-11:** the owner chose to keep map size in the right panel, where the level's Size (cells) fields already are.
- **Bird's-eye bar (slice 7).** Answered by the build: driving the 3D page fitted in one slice (see Progress), so it does not need to wait for a later release.
