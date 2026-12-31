# Five Foot Step: technical architecture

**Snapshot:** `main` at commit `712ca20`, read on 2026-12-21, after Run 1 of the modernization run (stage R1.11, documents and release). Run 1 deleted the one-file build, the generated core copy and the React app, turned every editor and core file into TypeScript, moved browser calls behind `src/platform/`, moved Bird's-eye onto three.js from npm, and split the largest files. Line counts, byte counts and the list of files were measured on that date. Prose that carries an older date is a record of what was true then.

This document says how Five Foot Step is built, for a reader who has not seen the code. The companion document, [FEATURES.md](FEATURES.md), says what it does.

## How to read this document

- **Part 1** is a summary that stands on its own.
- **Part 2** is the detailed breakdown, one section per part of the system.
- This document describes the code as it is. It does not repeat four documents that own their subjects. [SCHEMA.md](SCHEMA.md) owns the save format. [TESTING.md](TESTING.md) owns the test layers. [FIRST-PERSON.md](FIRST-PERSON.md) owns the first-person detail levels. [RELEASING.md](RELEASING.md) owns the release steps.
- The learning guide [Editor structure](learn/editor-structure/README.md) teaches the ideas behind this structure: modules, bundlers and load order. Its plan is superseded in part, and its header says how.
- Confidence marks: **high** means I read it in the code or ran it. **Medium** means a helper agent read it and I spot-checked it. The last section lists both.

---

# Part 1. Summary

Five Foot Step is one app: a battle map editor that includes a 3D view of the map called Bird's-eye. Its parts share one save format.

- The **editor** is the product. It is TypeScript modules in `src/core/`, `src/editor/` and `src/platform/` that Vite builds into `dist/`: an `index.html` and its JavaScript in `assets/` (the editor's own file, and `platform-*.js`, the platform layer it shares with the Bird's-eye page). It has no libraries at run time and makes no network request. (The one-file build was retired in R1.4 C1, the owner's OD-12 answer on 2026-12-19.)
- The **Bird's-eye viewer** is a second Vite page, `birdseye/index.html`, built from the modules in `src/birdseye/` with three.js from npm. The editor shows it in a frame on the website, and it works with the network off.
- The **React app** was retired in R1.3 F4. Nothing in it had shipped.

Both pages read the same map: one plain JSON object with no renderer in it. The data logic (`model.ts`, `library.ts`, `history.ts`, `generators.ts`, and the tables `model.ts` imports from `src/core/tables/`) touches no page elements. The editor and the unit tests import those modules directly.

## The shape of the system

```mermaid
flowchart TB
    editor["<b>src/editor/</b><br/>the editor modules<br/>and the page entry"]
    platform["<b>src/platform/</b><br/>the one door to the browser"]
    core["<b>src/core/</b><br/>model, library, history and<br/>generators, with tables/"]
    birdseye["<b>src/birdseye/</b><br/>the Bird's-eye modules<br/>(three.js from npm)"]
    tests["<b>tests/</b><br/>Vitest"]
    dist["<b>dist/</b><br/>the editor and Bird's-eye,<br/>built by Vite"]
    protos["<b>prototypes/</b><br/>Style Lab and the<br/>spike3d redirect"]
    site["<b>_site/</b><br/>the website"]

    editor -- "vite build<br/>bundles them" --> dist
    birdseye --> dist
    core -- "imported by<br/>the editor modules" --> dist
    editor --> platform
    birdseye --> platform
    core --> tests
    dist -- "build-site" --> site
    protos -- "build-site" --> site
```

The website puts each part at its own address:

| Address | What it serves |
|---|---|
| `/` | The editor |
| `/next/` | A short page that sends visitors to the editor |
| `/birdseye/` | The Bird's-eye viewer, built by Vite from `src/birdseye/`, with three.js 0.188 inside its script |
| `/prototypes/spike3d/` | A redirect to `/birdseye/` that keeps the query string |
| `/prototypes/style-lab/` | The Style Lab |

## How an edit flows through the editor

```mermaid
flowchart TB
    pointer(["Pointer on the map"])
    panel(["Panel, menu or shortcut"])
    door(["Opening a door in Walk"])
    ui["UI"]
    editor["Editor"]
    history["History"]
    map[("The map<br/>a plain object")]
    listener["The Editor's listener<br/>marks what to repaint"]
    changed["Editor.changed()"]
    render["Render2D<br/>repaints the marked part,<br/>then draws the overlay"]
    ray["Raycaster<br/>reloads the walked level<br/>if the op touched it"]

    pointer --> editor
    panel --> ui --> editor
    editor -- "builds an op" --> history
    door -- "Raycaster builds an op" --> history
    history -- "applies the op" --> map
    history -- "onApply(op)" --> listener
    editor -- "when the edit is finished" --> changed
    changed -- "in the Map view" --> render
    changed -- "while walking" --> ray
    listener -. "what to repaint" .-> render
    listener -. "noteOp(op)" .-> ray
```

The listener keeps what to repaint as one dirty rectangle, and the Map view repaints it on the next animation frame.

No view changes the map directly. A view calls an action. The action builds a small before-and-after record called an op. The history applies the op, and every view redraws. Undo and redo replay the same ops.

## The design decisions that shape the code

| Decision | Why | What it costs |
|---|---|---|
| Walls live on the lines between squares. | A room stays the size you drew, a door needs no square of its own, and line of sight is exact. | The first-person renderer had to handle thin walls, not solid blocks. |
| Floor next to empty space counts as a wall, unless the level has open edges. | Caves, hulls and cliffs need no drawn walls. | Every view must apply the same rule. |
| Every edit is a before-and-after op. | Undo, redo and both renderers use one log. | UI code must never change the map directly. |
| The save format holds no renderer data. | The same file drives 2D, first person and 3D. | Each view rebuilds its own drawing data from the map. |
| Content is data. | A floor, object, setting or prebuilt is a table row, and adding one does not change the save format. | Several tables must stay in step. Tests and the self-check enforce that. |
| Generators use one seeded number stream. | The same seed gives a byte-identical map on any machine. | Changing how a generator draws numbers changes old maps, so it is frozen by a test. |
| First person is a software raycaster. | It runs wherever a canvas does and needs no graphics card. | Objects are flat pictures, and one level shows at a time. |
| The editor has no run-time libraries and makes no outside request. It is a static folder, `index.html` plus `assets/`, served over HTTP (the owner's OD-12 answer on 2026-12-19 ended the one-file build). | It works from any static host, and Bird's-eye works with the network off. | The page loads its script as a module, so it does not open from disk or travel as one emailed file. |
| The editor and the tests share the core by importing the same four modules. | No generated copy exists to keep in sync. | A change to a core file is a change to the editor, so the fingerprints and `gen-ab` guard it. |

The reasons come from [HISTORY.md](HISTORY.md).

## Technology

| Part | Technology | Version in `package.json` |
|---|---|---|
| Editor | TypeScript, Canvas 2D, Web Audio. No libraries at run time. | Not applicable |
| Bird's-eye on the current three.js | three | `^0.188.0` |
| Build | Vite, TypeScript, Node scripts | `^8.4.6`, `^7.1.2` |
| Unit tests | Vitest, fast-check | `^5.1.2`, `^5.0.1` |
| Browser tests | Playwright, pixelmatch, pngjs | `^1.66.1`, `^8.0.0`, `^7.0.0` |
| Checks | dependency-cruiser, oxlint, knip, rolldown | `18.9.1`, `1.99.0`, `6.58.0`, `1.6.0` (pinned) |
| Runtime for tools | Node 22 (`.nvmrc`); `engines` allows 20.19 or later | Not applicable |
| License | AGPL-3.0-or-later | Not applicable |

## Three version numbers

| Number | Where | Value | Changes when |
|---|---|---|---|
| App version | `package.json` | Read `version` in `package.json` (0.7.0 at the v0.7.0 release) | A release is cut. |
| `SCHEMA_VERSION` | `src/core/model.ts` | 2 | The shape of saved data changes. |
| `GENERATOR_VERSION` | `src/core/generators.ts` | 3 | An existing seed is meant to give a different map. |

The editor does not display its version yet.

## Size and scale on 2026-12-28

| Measure | Value |
|---|---|
| Editor and core source | 20,346 lines in 37 files (`src/core/` 6,048 in 17, `src/editor/` 14,298 in 20) |
| Platform layer | 993 lines in 10 files |
| Bird's-eye source | 4,137 lines in 29 files |
| Built editor | `assets/index-*.js` 802,564 bytes, `assets/platform-*.js` 11,645, `index.html` 79,756 (limits in `size-budget.json`) |
| Whole `dist/` | 3,359,736 bytes raw, 606,495 gzip, against a total limit of 3,733,136 raw (measured on 2026-12-28) |
| Unit tests | 2,235 tests in 77 files, all passing (2026-12-29) |
| Browser scripts | 50 in the editor suite (`e2e/run-suite.cjs`), plus the Bird's-eye scripts (`e2e/run-birdseye.cjs`) |
| Compared screenshots | 18 editor views, and 16 Bird's-eye pictures |

## The main weaknesses

- Four editor modules import one another in cycles (Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO). The dependency check allows those four pairs and two more imports that close the longer cycles they make together (`io` imports `editor`, and `ui` imports `raycaster`), and it fails any other cycle.
- First-person drawing is ready for a Web Worker (`fp-render.ts` touches no page globals) but still runs on the main thread.
- The owner has tried and used the editor quite a bit (2026-12-19), but a change an agent makes has not been tried by a person until the owner tries it.

Section 16 lists these in full. Section 17 says what is proposed and not approved.

---

# Part 2. Detailed breakdown

## 1. Repository map

| Path | What it holds |
|---|---|
| `index.html` | The editor page's HTML and CSS. It loads `src/editor/main.ts`. |
| `birdseye/index.html` | The Bird's-eye page. It loads `src/birdseye/main.ts`. |
| `src/core/` | The four core modules, `area.ts` and `personal.ts` (an area of a map, and the DM's own prebuilts), `index.ts` (the re-exports), `types.ts` (the shared types), `nav.ts`, and `tables/` (`terrains.ts`, `settings.ts` and `catalog.ts`, the rows `model.ts` imports). |
| `src/editor/` | The editor modules (`editor.ts`, `render2d.ts`, `raycaster.ts`, `fp-render.ts`, `fp-shared.ts`, `sprites.ts`, `ui.ts`, `io.ts`, `print-map.ts`, `print-dialog.ts`, `tv-mode.ts`, `earlier-maps.ts`, `home-dialog.ts`, `shape-finder.ts`, `area-tool.ts`, `dress-tool.ts`, `dress-panel.ts`, `my-prebuilts.ts`, `prebuilts-dialog.ts`), their shared types (`types.ts`) and the page entry (`main.ts`). |
| `src/birdseye/` | The 29 Bird's-eye modules, TypeScript, with three.js from npm. |
| `public/birdseye/maps/` | The eight Bird's-eye sample maps, copied to `birdseye/maps/` by the build. |
| `config/` | The rules for dependency-cruiser and oxlint. `size-budget.json` and `knip.json` sit at the repository root. |
| `src/platform/` | The platform interface (`types.ts`), the start-up link router (`startup-link.ts`), the web adapter (`web-storage.ts`, `web-kept-maps.ts`, `web-files.ts`, `web-links.ts`, `web-misc.ts`), the save rule both adapters share (`kept-rule.ts`), the desktop stub (`desktop.ts`) and `index.ts`, which picks one at build time, stage R1.7. See [The platform layer](#the-platform-layer-stage-r17). |
| `tests/` | Vitest unit tests, with pinned fingerprints, the map sweep and the frozen content list. |
| `e2e/` | Playwright scripts, and `reference/` screenshots. |
| `scripts/` | The proof tools (`check-*.mjs`, `fp-ab.cjs`, `b3d-ab.cjs`, `gen-ab.mjs`), site assembly, and the screenshot and backlog helpers. |
| `prototypes/spike3d/` | `index.html`, a redirect to `/birdseye/` that keeps old links working (the editor opens `birdseye/` itself since R1.9 X8), and three fixture scripts in `test/` that the Bird's-eye checks run (`make-creatures.cjs`, `make-every-object.cjs`, `make-photo.cjs`). The vendored three.js r128 and the folder's own `package.json` were deleted in R1.8 BE4. |
| `prototypes/style-lab/` | The Style Lab, one self-contained page. |
| `tests/fixtures/maps/` | The sample maps as JSON, read by `tests/core.test.ts`. |
| `docs/` | Reference documents, plans, research and learning guides. |
| `.github/workflows/` | `ci.yml`, `e2e.yml`, `pages.yml` and `security.yml`. |
| `_local/` | Gitignored working notes. Never committed. |
| `dist/`, `_site/` | Build output. Gitignored. |

### The source files

The page shell is `index.html` at the repository root. The sections run in the order below, and every one is a module: four in `src/core/`, and the editor's in `src/editor/`. The old `legacy` folder is gone (deleted in R1.5 S6), and R1.6 converted each file to TypeScript. The page loads `src/editor/main.ts`, which holds the last lines of the old `08-io.js` and runs after every module. The bodies run in the order Render2D, Raycaster, Editor, UI, IO, then `main.ts`. Lines and bytes were counted as `wc -l` and `wc -c` count them, on 2026-12-28.

| File | Lines | Bytes | Public object | Role |
|---|---|---|---|---|
| `index.html` | 880 | 79,657 | None | The page's HTML and CSS, and the one script tag. |
| `src/core/model.ts` (was `01-model.js`) | 754 | 56,665 | `Model`, and the names on its export line | Schema, edges, sight, migration, makers and queries. R1.9 X1 and X2 moved the content tables out, so it imports and re-exports them. |
| `src/core/tables/terrains.ts` (R1.9 X2) | 34 | 3,739 | `TERRAINS` | The floors. Append-only. |
| `src/core/tables/settings.ts` (R1.9 X2) | 422 | 50,069 | `SETTINGS`, `SETTING_GROUPS` | The settings, and the block that adds the newer ones. |
| `src/core/tables/catalog.ts` (R1.9 X2) | 412 | 36,869 | `CATALOG` | The object catalog, and the helpers that write its rows (`entry`, `bb`, `flat`, `cr`, `door`). |
| `src/core/library.ts` (was `01b-library.js`) | 216 | 31,985 | `Library` | Prebuilt rooms and scenes, and their recipe language. |
| `src/core/history.ts` (was `02-history.js`) | 166 | 8,879 | `createHistory`, `History` | Undo and redo as ops. |
| `src/core/generators.ts` (was `06-generators.js`) | 1,946 | 165,742 | `Generators` | Seeded generators, sample maps, share links. |
| `src/core/area.ts` | 236 | 19,594 | `cutArea`, `stampArea`, `moveArea`, `eraseArea`, `turnPiece` | A rectangle of a level: cut out, turned, moved, erased and stamped as ops (#43). |
| `src/core/personal.ts` | 287 | 23,381 | The names on its export line | The DM's own prebuilts, their stored form, and the library of them (#43). |
| `src/core/dress.ts` | 661 | 41,032 | `roomAt`, `dressRoom`, `scatterDecor`, `DRESS_THEMES` and others | What Dress a room and Scatter put where (#40), with the themes and the scatter kinds as data. |
| `src/core/fences.ts` | 87 | 7,476 | `FENCES`, `GATES`, `isFence`, `isGate`, `isLow`, `lowName`, `gateFor`, `fenceBoxes`, `gateLeaf`, `GATE_AT` | Fences, railings, hedges and their gates (#55): their names, and the low boxes that Walk and Bird's-eye draw for them. |
| `src/core/variants.ts` | 56 | 4,078 | `VARIANTS`, `variantsOf`, `variantOf`, `repaint` | The colours and materials a few objects can have (#47): the lists, the look of one object, and drawing with other colours in a palette. The map, Walk and Bird's-eye all use it. |
| `src/core/map-link.ts` | 593 | 46,963 | `encodeMapLink`, `decodeMapLink`, `linkPlayerCopy`, `coveredPieces`, `withoutCovered`, `SEE_THROUGH`, `RESIZED`, `playerLighting`, `packMap`, `unpackMap`, `isMapLink`, `mapLinksSupported`, and the `MAP_LINK_` limits | The share link that carries a whole map (#81): its compact form, the players' copy, and the checks on a link from a stranger. |
| `src/core/search-words.ts` | 28 | 2,010 | `SEARCH_WORDS` | Words that a game master may type for a piece or a room whose name, tooltip and setting do not hold them (#46). The two searches of the library read it, and it is shown nowhere. |
| `src/core/open-rooms.ts` | 239 | 16,810 | `openShutRooms` | Moves furniture that closes off a room on a new map, or leaves it out. It draws no random number. |
| `src/core/shapes.ts` | 282 | 18,317 | `measureShape`, `fitsShape`, `shapePick`, `openWays`, `layoutOf`, `layoutOverlap` and others | Twelve maps by shape (#405): reads a finished level, says whether it has a shape, and chooses the maps to show. It changes nothing. |
| `src/core/types.ts`, `index.ts`, `nav.ts` | 117, 13, 49 | 10,480, 342, 3,141 | Types, re-exports, `buildNav` and `canStand` | The shared types, the door the tests normally use to reach the core, and the collision test. |
| `src/editor/editor.ts` (was `03-editor.js`) | 1,267 | 87,320 | `Bus`, `Editor`, `TOOLS` | Editor state, tools, pointer input, selection, clipboard, levels. |
| `src/editor/render2d.ts` (was `04-render2d.js`) | 3,412 | 321,198 | `Render2D` | Canvas 2D drawing: icons, floor patterns, four styles, creature figures. |
| `src/editor/raycaster.ts` (was `05-raycaster.js`) | 1,482 | 125,030 | `Raycaster` | First person: textures, doors, hazards, sound, movement. |
| `src/editor/sprites.ts` (R1.9 X4) | 903 | 86,246 | `SPRITES`, `pg` | The billboard sprites: the sprite colours `K`, the shading helpers, one drawing function per object type (with the `#96` and `#46` lane blocks), and the creature loop. It imports only `src/core/`, `fp-shared.ts`, `render2d.ts` and types, and touches no `document` or `window`. |
| `src/editor/fp-render.ts` (R1.9 X7) | 305 | 29,027 | `render`, `P`, `W`, `H` and the setters | `render()`, the door-animation and light helpers it calls, and the state they own. It imports only `src/core/`, `fp-shared.ts` and `render2d.ts`, and touches no `document` or `window`. |
| `src/editor/fp-shared.ts` (R1.9 X7) | 67 | 8,016 | Types and constants | The types (`Tex`, `TexSet`, `Prepared`, `Anim` and others) and constants (`T`, `WALL_H`, the edge codes, `DOOR_MS`, `RIPPLE_N` and others) that `raycaster.ts` and `fp-render.ts` share. Same import limits as `fp-render.ts`. |
| `src/editor/ui.ts` (was `07-ui.js`) | 2,781 | 255,684 | `UI` | Panels, dialogs, menus, shortcuts, the Bird's-eye bridge. |
| `src/editor/io.ts` (was `08-io.js`) | 1,083 | 82,114 | `IO`, `start()` | Save, load, export, autosave, standees, self-check, start-up. |
| `src/editor/print-map.ts` (issue #33) | 242 | 18,270 | `planPages`, `drawPrintPage` and others | True-scale print: splits a level into Letter or A4 pages at one inch a square and draws one page at 300 dots per inch. `pagesToPrint` leaves out the sheets that are empty or only repeat a neighbour's strip. |
| `src/editor/print-dialog.ts` (issue #33) | 299 | 23,183 | `openPrintDialog`, `showCopy`, `loneText` | The Print dialog: options, page preview, Print and Save pages as PNG. It imports no module that owns a dialog or a file, so its caller hands it those. |
| `src/editor/tv-mode.ts` (issue #39) | 318 | 24,912 | `openTvMode` and the arithmetic its tests read | TV mode: the card step, and one level at one square to one inch. It draws only what `playerView()` gives it, straight from `drawTile()`. A move keeps the picture and draws only the strips that came into view. It holds its own level and place, and its caller hands it the window, the question before it, the keys, full screen and the stored scale. |
| `src/editor/earlier-maps.ts` | 589 | 41,398 | `Keeper`, `createKeeper` | Which maps the browser keeps, and when the autosave slot may be given to another map. It touches no `document` or `window`, so Vitest runs it. |
| `src/editor/home-dialog.ts` | 170 | 12,616 | `openHome` | Home: the kept maps as picture cards with Remove, New map, Open a file and the sample maps. It replaces no map itself: `ui.ts` hands it every way to open one. |
| `src/editor/seeds.ts` | 41 | 2,573 | `randomSeed`, `wantsOpenRooms`, `OLD_SEED` | The random seed of a new map, and which seeds get open rooms. |
| `src/editor/shape-finder.ts` | 181 | 10,262 | `shapeFinder` | The view in the New map window that searches fresh random seeds in short slices and draws each picture with its mark. It keeps nothing. |
| `src/editor/area-tool.ts` | 350 | 25,315 | `createAreaTool`, `overhang`, `roomFor`, `nameList`, `squares` | The Select tool's Area half (#43): marks, moves, turns, copies, cuts, pastes and duplicates an area, each in one undo step. It touches no page element, so Vitest runs it. |
| `src/editor/dress-tool.ts` | 182 | 12,871 | `createDressTool` | Dress a room, Another arrangement and Scatter (#40): what a click, a stroke and R do, each in one undo step, and the messages. It touches no page element, so Vitest runs it. |
| `src/editor/dress-panel.ts` | 85 | 6,955 | `dressPanel`, `objectModes`, `picture`, `DRESS_HOW` | What the Objects panel shows for the two (#40): the row that chooses, the amount, and a card with a drawn picture for each theme and kind. `ui.ts` hands it the panel helpers. |
| `src/editor/my-prebuilts.ts` | 73 | 4,433 | `MyPrebuilts` | The DM's own prebuilts in the browser's storage (#43), and a level to draw one from. |
| `src/editor/prebuilts-dialog.ts` | 195 | 17,727 | `openSavePrebuilt`, `openRenamePrebuilt` and others | Save as prebuilt, Rename, Remove, and what the My prebuilts row shows (#43), and prebuilts to and from a file (#44). `ui.ts` hands it the dialog helpers. |
| `src/editor/main.ts` | 21 | 1,764 | `window.Gridwalk` | The last lines of the old `08-io.js`: the `window.Gridwalk` assignment and the call to `start()`. The `})();` that closed the old wrapper function was dropped. |
| `src/editor/types.ts` | 507 | 33,819 | Types | One interface per editor object, and the page's globals. |
| `src/platform/` | 993 in 10 files | - | `platform` | See [The platform layer](#the-platform-layer-stage-r17). |

The four **core files** are `src/core/model.ts` (was `01-model.js`), `library.ts` (`01b-library.js`), `history.ts` (`02-history.js`) and `generators.ts` (`06-generators.js`), with the three tables under `src/core/tables/`. They touch no page elements, which is why they can run outside a browser.

## 2. The data model

A map is one plain JSON object. [SCHEMA.md](SCHEMA.md) gives every field and every id. This section gives only what the rest of this document needs.

```
Map    { schemaVersion, id, name, settingId, gridFeetPerCell, seed, levels[] }
Level  { id, name, elevation, width, height, cells[y][x], edges[], objects[], lighting }
Cell   { terrainId, passable, difficult, note }        null means empty space
Edge   { x, y, side: "n" | "w", type, state, variant }
Object { id, typeId, x, y, rotation, w, h, props }
```

Six rules hold everywhere (high confidence, from `SCHEMA.md` and `src/core/model.ts`).

1. **Walls live on edges.** Edge `n` of square (x, y) is the line above it. Edge `w` is the line to its left. There is no south or east side.
2. **Doors are edges.** The catalog's door entries are stamps that write an edge. No door is ever stored as an object.
3. **Floor next to empty space counts as a wall** for sight, movement and 3D. With `lighting.openEdges`, sight and light pass over it instead, and only movement stays stopped. The flat map draws such an edge as a drop and not as a wall (`isDrop` in `render2d.ts`).
4. **Connectors link both ways** through `props.linkedLevelId` and `props.linkedObjectId`.
5. **The saved shape is canonical.** `canonical()` fixes the key order and sorts edges, so save, load, save gives the same bytes.
6. **Unknown ids are kept.** An unknown setting, floor or object type survives a load and a save. Renderers draw a placeholder for a floor or an object, and Dungeon's look for a setting. Read a setting with `getSetting(id)`, which gives that fallback; `SETTING_BY_ID[id]` is empty for an unknown one.

Setting data, catalog data and prebuilts are not stored in a map. A map stores ids, and the tables give them meaning.

## 3. The shared core

### `src/core/model.ts` (was `01-model.js`)

It exports its names on one `export` line at the bottom. A `Model` object gathers most of them, and `window.Gridwalk.Model` is that object. Names such as `makeEdge`, `objectLayer`, `DEFAULT_SIZE` and `DOOR_VARIANTS` are on the export line only.

| Group | Names |
|---|---|
| Constants | `SCHEMA_VERSION`, `GRID_FEET` (5), `DEFAULT_SIZE` (30), `MAX_SIZE` (200) |
| Content tables | `TERRAINS`, `SETTINGS`, `SETTING_GROUPS`, `CATALOG` (their rows live in `src/core/tables/terrains.ts`, `settings.ts` and `catalog.ts`, which `model.ts` imports and re-exports), `CATEGORIES`, and the `_BY_ID` lookups |
| Edge vocabulary | `DOOR_VARIANTS`, `WINDOW_VARIANTS`, `DOOR_STATES`, `COUNTERPART` (connector pairs) |
| Makers | `makeMap`, `makeLevel`, `makeCell`, `makeObject`, `makeEdge` |
| Queries | `getCell`, `getEdge`, `nearestEdge`, `objectAt`, `effSize`, `objectLayer`, `levelBelow`, `locateObject` |
| Sight and movement | `edgeBlocksSight`, `edgeBlocksMove`, `castRay` |
| Tools' data logic | `measureSquares`, `measureFeet`, `radiusCells`, `eraseTargets`, `eraseTargetAt`, `creatureLabel` |
| Save and load | `canonical`, `serialize`, `migrate`, `roundTripOk` (the `MIGRATIONS` table itself is private to `model.ts`) |
| Player copy | `playerView`, `loneSecrets`, `publicNumbers` |
| Light | `flicker`, a deterministic function with no clock and no random source |

Points worth knowing:

- **`TERRAINS` is append-only.** The first-person renderer seeds each floor texture by its position in the table.
- **A setting starts from another setting.** `add(id, name, blurb, group, from, overrides)` copies its `kin` and overrides what differs.
- **`canonical()` defines the one saved shape.** It fills defaults, drops invalid entries, clamps sizes and sorts edges. It keeps `props` keys it does not know.
- **`migrate()` upgrades one version at a time** through `MIGRATIONS[n]`, then runs `canonical()`. It refuses a file that is not a map, and a save from a newer schema.
- **The erase and measure functions are pure.** They report what to remove or how far, and never change the level.
- **`playerView()` returns a copy.** It drops `dmOnly` objects, creatures unless asked, labels and notes, and turns secret doors into walls. On an outline where no wall is drawn, it leaves the secret door out, because floor beside empty space is a wall already. `bareSecrets` decides this by following the outline of the door's own floor both ways. When neither way gives an answer, the door stays a wall in three cases only: the outline is drawn at both of its ends, by doors or windows too, a drawn wall of an outline touches it, or it would leave a gap in a line of drawn walls. A wall across the floor that only meets the door's end is not enough. `loneSecrets()` counts the secret doors between two floors that no drawn wall touches: these stay as a lone wall, and the picture and print windows say so. Where a fence or a gate is beside the door, `fencedSecrets` decides instead: a piece of that fence, a wall, or nothing. It looks at both ends of the door (`besideSecret`) and, where they do not settle it, at the other side of the same room (`facing`).
- **`publicNumbers()` and `creatureLabel()` go together.** The first numbers the creatures the DM named, each within its own type, and with them the creatures of that type that have no label. The second skips those numbers, so that a new creature never moves one.

### `src/core/library.ts` (was `01b-library.js`)

A prebuilt is one line of a small recipe language. Steps are separated by `;`. This block shows only the main forms. [SCHEMA.md](SCHEMA.md) lists all of them, including `L`, `N`, `S` and `X` for wall runs, windows, secret doors and gaps.

```
F x0 y0 x1 y1 terrain     fill floor
W x0 y0 x1 y1             walls round a rectangle
D x y side [variant]      a door
typeId x y [rot] [words]  an object
```

`Library.get(id, rot, ground)` parses and turns a recipe, and caches the result. `Library.validate()` reports an object off the floor, two standing objects in one square, a connector inside a prebuilt, or an edge outside it.

### `src/core/area.ts` and `src/core/personal.ts` (issue #43)

These two modules are the data half of [#43 (select an area, and save it as your own prebuilt)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/43) and of [#44 (share the library as a file)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/44). The editor's half is [described below](#the-editors-half-of-an-area). Both are pure: they call no browser, keep no state and change no map.

`area.ts` works on a **piece**, a rectangle of one level as plain data. It holds whole squares, edges and objects, because the recipe language has no window types, floor notes, resized objects or extra props.

| Function | What it gives |
|---|---|
| `cutArea(level, rect)` | `{ piece, ids, leftOut }`: a copy of the area, its right and bottom border too, the ids of its objects, and the stairs and ladders that are not in it. Null off the level. |
| `stampArea(map, level, piece, at, origin?)` | `{ ops, ids, removed, leftOut, renamed }`: the ops that lay a **copy** of the piece down, the ids of its objects on the level, what stood in the way, what would stick out past the level, and the labels that changed, as old and new. With `origin`, the ids of the piece's objects and of the level's list before a cut, it brings the **same objects** back. |
| `moveArea(map, level, rect, at, turns)` | The same four, for the area itself: the ops that **move or turn** it, with `at` as its new top-left square and `turns` in quarter turns clockwise. A rectangle that sticks out past the level is clipped first, and `at` is the new place of the clipped area's top-left square. `removed` also lists the stairs that the move takes away, and `leftOut` holds the objects as they are on the level. |
| `eraseArea(map, level, rect)` | The ops that empty the area. It takes stairs too, and frees the other end of each. |
| `turnPiece(piece)`, `pieceIsEmpty(piece)` | The piece a quarter turn clockwise, and whether it holds anything. |

- **The ops fit the map as it is when they are made.** Run one list before asking for the next, all in one transaction, so that one Undo takes all of it back.
- **Which call to use.**

| The DM | Call | Creatures |
|---|---|---|
| Moves or turns an area on its level | `moveArea`, once, when the DM lets go | Each keeps its label, its id and its place in the level's list. |
| Pastes what was cut, on any level | `stampArea` with the `origin`, while none of its objects is on the map | Each comes back with its id and its label. Only a label that another creature on that level has by then changes. On its own level each takes its old place in the list, so players see every number as before the cut. |
| Stamps, pastes a copy or duplicates | `stampArea` | A copy gets a new number when the level already has its label, or shows players that number for a creature the DM named. |
| Deletes or cuts | `eraseArea` | They are gone. |

- **Never move an area on its own level with `eraseArea` and then `stampArea`.** That is a cut and a paste of a copy. If "Goblin 1" is in the area and "Grik" stands outside it, players see Grik as Goblin 1 as soon as the area is erased. The stamp then calls the other one "Goblin 2", so the two trade numbers. Labels alone do not prevent this, because the number of a named creature also depends on the order of the level's list (`publicNumbers`). `moveArea` keeps both.
- **A creature that is gone still frees its number.** When a move deletes a creature that stood in the way, or one that would stick out past the level, a named creature can get another number. The same happens when the DM deletes a creature by hand. `removed` and `leftOut` say which creatures went.
- **An object belongs to an area when it covers one of its squares**, for all three functions. The Erase tool uses the object's top-left square instead. An object can therefore stick out past its piece.
- **An object that is larger than its level** counts as inside it when the loader of maps would leave it where it is (`clampObject`), so it survives a move in place.
- **Only the new floor clears objects.** A stamped object that sticks out past its piece can share a square with an object that is already there, and `removed` does not list it. This is a choice: the DM sees the piece's outline before the stamp, so nothing outside it should disappear.
- **Stamping follows `stampPrefab`**, with two additions. It clears old edges that the piece does not have, except a wall on its outline with other floor behind it. It also gives a creature of the copy a new number in the case the table above names.
- **A stamp in the area's own place, without an erase, changes no number.** An object that the stamp would delete and lay again stays, with its id, its label and its place in the list. So does a creature that the piece brings back to another square, unless another creature that stays has the same automatic label. `removed` does not list an object that stays.
- **Moving an area that holds stairs loses them**, because `cutArea` leaves them out and `moveArea` takes them away, as `eraseArea` does. The editor should look at the `leftOut` of `cutArea` first. An area that is put back where it was, without a turn, keeps them.

`personal.ts` gives a piece a name and a group, and keeps such prebuilts in a library, which is a plain value. `makePersonal` makes one. `addPersonal`, `renamePersonal` and `joinLibraries` give back a new library, or a sentence that says why not. `joinLibraries` adds what fits and counts the rest in `left`; it refuses only when nothing that should come fits. `removePersonal` and `removeUnread` always give back a new library. `listPersonal` gives the groups for the picker, and `findPrebuilt` looks an id up among the built-in prebuilts first and then in the library. `writeLibrary` and `readLibrary` turn a library into text and back. [SCHEMA.md](SCHEMA.md) describes that text.

- **A result of `findPrebuilt` with a `piece` must be stamped with `stampArea`.** Its `cells` hold floor ids for the previews only.
- **Pasted text becomes a piece through `readPiece` only.** Any text can come back from the clipboard, and `stampArea` and `turnPiece` trust the piece they are given. To copy, make a prebuilt with `makePersonal` and write it with `writeLibrary({ prebuilts: [prebuilt], unread: [] })`. To paste, call `readPiece(text)`, which never throws and gives a checked piece or a reason. This route takes areas of up to 100 by 100 squares; `makePersonal` refuses a larger one with a reason.
- **When `readLibrary` refuses the whole text, do not write an empty library over it.** The DM would lose prebuilts that a newer version can read.
- **A problem with `kept: false` is a prebuilt that the next write loses.** Tell the DM before you write.
- **Prebuilts that cannot be read count toward the limit.** `removeUnread(library, at)` lets go of one, where `at` is its place in `library.unread` from 0. The problems with `kept: true` are in the same order. Their `place` is something else: the place in the text, from 1. Ask the DM first, because a newer version may read it.
- **Read a file through `readLibraryFile` only.** It is `readLibrary` with a limit on the number of prebuilts, and it refuses a file that has none to give. `isLibraryText` says whether a text is a library, damaged or not, and never parses a text that is longer than a library may be. `IO.openChosen()` and `IO.openFile()` ask it before a text can become a map. Several files dropped at once go through `IO.openDropped()`, which adds all that hold prebuilts in one change.
- **Import a file through `joinLibraries` only.** It keeps the DM's own prebuilts, holds the library to its limit, and adds nothing when the same file comes twice, or when two DMs send their libraries back and forth. A number after a name, such as "Tavern (2)", does not make it another prebuilt. A prebuilt that the DM moved to another group, or changed, comes again.

### The editor's half of an area

`Editor.area` is the object that `createAreaTool()` in `src/editor/area-tool.ts` returns. `state.selectArea` says whether the Select tool marks an area, and the marked area is a `Selection` of the kind `area`. `Editor.rotate`, `nudge`, `deleteSelection`, `duplicateSelection`, `selectAll` and `paste` hand over to it, so the keys and buttons of an object work on an area too.

`Editor.dress` is the object that `createDressTool()` in `src/editor/dress-tool.ts` returns. `state.objectMode` says what a click of the Object tool does: `one`, `dress` or `scatter`. The tool remembers each dressing by the first op of its undo step, in a `WeakMap`. `History.newest()` gives the step that Undo would take back. Another arrangement is possible exactly when that step is a dressing of the level on screen, so Undo and Redo need no code of their own. Each dressing also carries the pieces, with their themes, of the dressings directly before it. So after several clicks on one room, Another arrangement takes away all of their pieces of that theme that lie in the room. `other()` tries up to 12 seeds, or 3 in the largest halls, and takes the first arrangement in which at least a quarter of the pieces moved, or else the one that differs most. A dressing also keeps `next`, a seed that is known to give another arrangement. Without one, the note does not offer R. The note about R is given to `UI.toast()` with a condition, `holds`. The page drops the note as soon as the condition is false, and a banner of this tool goes away with the next step on the map. The editor draws the seeds, and the core uses no `Math.random`.

- **A drag changes nothing until the button goes up.** Its two drag types, `mark` and `area`, are in the list of `stepHistory` whose drags Undo only calls off, and in `midDrag()` in `ui.ts`, which holds R, Delete, the arrows and Ctrl+D, X and V back.
- **A marked area floats** (`Run`). `moveArea` deletes what the area lands on, so ten presses of an arrow key would clear a path. Every step therefore starts again from the map before the first one: `follow()` joins the inverse of the earlier ops with the new ones, and drops what cancels out. Each step is still one undo step. Any other edit ends the run, which the count of applied ops shows. A tentative step of the History does not count.
- **Undo and Redo take the outline and its `Run` along**, so an area floats on after them and still gives back what it stands on. History hands `onApply` the same op object it recorded, so the tool finds the step by its first op. A step makes a new `Run` and never changes the old one. An Undo of some other edit does not bring a run back: that edit settled the area.
- **Pasted text goes through `readPiece()`** unless it is the text this tab copied itself.
- **A cut leaves its `Origin` with the clip**, in a `WeakMap` and never in the text. `originOf()` gives it to a paste only while none of the cut objects is on the map, so a second paste, and a paste after Undo brought them back, are copies.
- **A banner goes away when it is no longer true.** `warn()` gives `UI.toast()` the condition `holds`, as Dress a room does: the banner goes with the next step. One about the place where an area lies (`Run.news`, which `laidBy()` writes: what was left out, what is gone there by `missed()`, and which creatures got another number) stays while the area moves on and the news is the same, or a held arrow key would wipe it out at once. Every step works the news out again, because a pasted creature can need another number only when the area moves on. After an Undo or a Redo it is said again.
- **`MyPrebuilts.change()` is the only way to write the library.** It reads the stored text again first, because another tab may have written it, and takes the new library into memory only after the write succeeded. It never writes over a text that it could not read. A file import (#44) goes through it with `joinLibraries`, in `addPrebuilts()` of `prebuilts-dialog.ts`. What the last file brought is remembered with `MyPrebuilts.version()`, so **Take them out again** goes away with the next change of the library.

### `src/core/history.ts` (was `02-history.js`)

`createHistory()` returns the undo engine. The editor uses one shared instance, `History`.

There are seven op types. Each carries a before value `a` and an after value `b`, and `null` means absent.

```
{ t: "cell",   L, x, y, a, b }
{ t: "edge",   L, x, y, side, a, b }
{ t: "obj",    L, id, idx, a, b }
{ t: "prop",   L | null, key, a, b }     key may be dotted; L = null targets the map
{ t: "level",  id, idx, a, b }
{ t: "order",  a: [ids], b: [ids] }
{ t: "levels", a: [levels], b: [levels] }
```

- **One function applies and undoes.** `applyOp(map, op, forward)` writes `op.b` when going forward and `op.a` when going back.
- **Transactions group ops.** `begin(label)` opens one, `exec` and `record` add to it, and `commit()` pushes it as one undo step. `cancel()` rolls it back.
- **The listener.** After each op, the history calls `onApply(op)`. The editor uses it to know what to redraw.
- **The limit** is 400 undo steps. Older steps are dropped.
- **The newest step.** `newest()` gives the first op of the step that Undo would take back, or null. Dress a room uses it to know whether its last click is still the last change.
- **A step taken back.** `undone(op)` is true when Undo has taken back the step that starts with that op, and Redo has not put it back. Share uses it, so that it never offers a generated layout that was undone.
- **A step remembers the level on screen.** `onScreen()` gives the level before the step, and the editor's `changed()` reports the level after it with `shown(levelId)`. After an undo or redo, `leadsTo(map, current)` names the level to show, or null to stay. A step without these ids leads to the level it changed. The ids live in memory only and never reach the map.
- **A step can be tentative.** `tentative(map, change, read)` runs `change`, gives back what `read` says while the change counts, and then takes the change back. The map, Undo and Redo are what they were before, and `onApply` hears nothing of it, so whoever counts ops does not take it for an edit. It gives null when the change makes no step, and in the middle of a transaction. A save in the middle of typing uses it (section 8).

Ops are plain JSON. That is why the same log can drive a second renderer, and could later be sent over a network.

### `src/core/generators.ts` (was `06-generators.js`)

Section 7 covers it.

### `src/core/dress.ts`

The core of "Dress a room" and of the scatter brush (issue #40). `src/editor/dress-tool.ts` calls it, and `index.ts` re-exports it. `roomAt` flood-fills the floor around a square and stops at every edge, open archways included. A walled hall of up to 1,600 squares is taken whole. Open ground with more than 400 squares, such as a large cave or a street, ends about 10 squares from the click, and `cutOff` says so. What stands in the room already counts toward each theme's share, so dressing a room again soon adds nothing. The amount scales both the share and the most that a rule may place, but never below its minimum. Squares that nobody can walk on count as solid. `dressRoom` and `scatterDecor` take a map and a seed and return the objects to add. On a level with open edges, an edge of the floor where nothing is drawn counts as low, as a fence does, and `scatterDecor` hangs no cobweb on it. They do not change the map, so the caller can add the objects as one history step. The themes and scatter kinds are data in the same file. The temple also has `others`: lists with the same pieces and amounts in other places, from which the seed picks one, because the room alone fixes where an altar and its benches go. A solid piece is placed only where the squares beside it stay joined. That check uses the walls and solid squares of `buildNav`, with every door taken as openable. The seeded stream is a copy of the generators' own, so no generated map can change.

### `src/core/map-link.ts`

The share link that carries a whole map (issue #81). `encodeMapLink` and `decodeMapLink` are asynchronous, because they use the browser's `CompressionStream` and `DecompressionStream` with `deflate`, which is zlib with its checksum. Node has both, so the tests run them as they are, and no dependency is needed. `mapLinksSupported()` says whether this browser can do it. `linkPlayerCopy` builds the map of a players' link from known values only, and `coveredPieces` names the pieces that it leaves out because they lie under others, so that a dialog can say how many there are. The rule is inside `linkPlayerCopy`, so no caller has to apply it. `linkPlayerCopy` throws an `Error` with a plain sentence for a level that is not there, for a map that cannot be read and for a level with more than 500 secret doors, so a caller puts it in a `try`. `decodeMapLink` and `unpackMap` never throw: each refusal of a link from a stranger is a reason in plain words. The reader checks every size, count and number before it builds anything from it, it inflates the link a small piece at a time, so it stops soon after the limit, and it measures the finished map. The form and the limits are in [SCHEMA.md](SCHEMA.md), "Map links".

## 4. The editor

### The build

`npm run build` makes the editor with Vite into `dist/`: an `index.html` and its JavaScript in `assets/`, with relative paths. Since R1.7 L1 that is two files: the editor's own (`index-*.js`) and a small shared chunk (`platform-*.js`, about 5 KB) that holds the platform layer, which the Bird's-eye page imports too. `index.html` preloads it with a `modulepreload` link. The page loads its script as a module, so it needs the website or a local server and does not open from disk (`file:`).

The editor modules import one another directly (R1.5 S6 deleted the plugin `scripts/vite-sections.mjs` and the re-export file `src/editor/entry.js` that stood between them). `src/editor/raycaster.ts`, `src/editor/io.ts` and `src/editor/ui.ts` import `Bus`, `Editor`, `TOOLS`, `IO` and `UI` from the module that defines each, and use them only when a function runs, never while the page loads. That makes four import cycles, which ES modules allow: Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO. `npm run check:deps` sees them and allows exactly them (see "Import rules" in `docs/TESTING.md`). The page loads `src/editor/main.ts` (R1.5 S3), which imports `./io` first. The header comment of `main.ts` states the full order: `io.ts` enters `render2d.ts`, then `ui.ts`; `ui.ts` enters `render2d.ts`, then `editor.ts`, `io.ts` and `raycaster.ts`; and `editor.ts` enters `render2d.ts` and `raycaster.ts` before its own body runs. The order of its import lines, and of the import lines of `src/editor/io.ts`, `src/editor/ui.ts` and `src/editor/editor.ts`, makes the module bodies run in the old order: Render2D, Raycaster, Editor, UI, IO, then the lines of `main.ts`. In `ui.ts` the `./editor` line comes before `./raycaster`, and `editor.ts` enters `./raycaster` before its own body runs. `tests/index-html.test.ts` checks that order. The old one-file build (`build-legacy.sh`, `head.html`, `foot.html`) was deleted in R1.4 C1. `npm run check:size` measures `dist/` against `size-budget.json`.

### Modules, not one shared scope

Since R1.5 S5 no section is joined: every section is a module with its own scope, and a name reaches another module only through an `import`. The four core modules and the modules of `src/editor/` each end with one `export { ... }` line. The sections were one shared scope until then, and four modules still import one another in cycles (Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO) for names they use only when a function runs.

Eight public objects are made the same way. A section wraps its code in a function and returns the object. `src/editor/editor.ts` makes two of them, `Bus` and `Editor`.

```js
const Editor = (() => {
  const state = { ... };          // private
  function pickTool(id) { ... }   // private unless returned
  return { pickTool, init, ... }; // the section's public face
})();
```

The model and history sections are the exceptions. They declare their names directly at the top of their module.

A module refers to another by an imported name. Where two modules import each other, the name is used only from inside a function that runs after the page has loaded, never while the page loads. `Editor` calls `UI.toast(...)` and `Raycaster.noteOp(...)` that way.

### Start-up

`start()` in `src/editor/io.ts` runs once, last, called from `src/editor/main.ts`.

1. If the address carries a map link (`map=`), it first reads it with `decodeMapLink`, which is asynchronous. Nothing of the editor is set up until the answer is there, so meanwhile nothing can be edited, replaced or saved, and no window comes up. A link that arrives during the wait is held by the platform, and only the last one counts. A seed link is read at once.
2. It calls `UI.init()`, `Editor.init(canvas)` and `IO.init()`.
3. If the address carried a share link, it opens its map: a seed link generates it, and a map link carries it.
4. Otherwise, if a hosted viewer handed over a working map, it restores that map.
5. Otherwise it makes a blank dungeon map and opens the Pick a setting dialog.
6. It listens for a share link arriving later as a hash change. The question of an earlier link closes at once. A map link is read first, only the last link that arrived counts, and what to keep of the open map is decided after the read, so an edit made meanwhile is not lost. A link that the game master already chose to open is the one exception: while the browser is still keeping the open map, only a later link that reads well overtakes it.

The link text is treated as untrusted. Names and seeds from a link reach the page only as text, never as HTML.

### Who owns what

| Section | Owns |
|---|---|
| `Editor` | All editor state in one `state` object: the map, the current level, the tool, the selection, the view, the style and the display switches. |
| `Bus` | A tiny event channel: `on(event, fn)` and `emit(event, data)`. |
| `UI` | The page: panels, menus, dialogs, the key handler and the browser preferences. |
| `IO` | Files, autosave, export, printing and the self-check. |
| `Render2D` | Drawing a level and its overlay onto a canvas. It holds no editor state. |
| `Raycaster` | The walker's position, the first-person buffers and its own key handler while walking. |

`Editor` emits seven events on `Bus`: `change`, `hover`, `map`, `mode`, `selection`, `tool` and `view`. `UI` listens to all seven. `IO` listens to `change`, to schedule the autosave, and to `map`, to forget the place where the open map was saved when another map replaces it.

View-only state never enters the map. Zoom, style, grid, light, the Measure line and the turn arrow all live in `Editor.state`.

### The redraw loop

1. A tool builds an op and runs it through `History`.
2. `History.onApply(op)` marks a dirty rectangle for a cell, edge or object op. Any other op marks the whole level dirty.
3. `Editor.changed()` fixes the level index, validates the selection, and asks for a frame.
4. On the next animation frame, `Render2D` repaints the dirty part of its cached level. Then it draws the overlay on top.

While walking, step 2 also calls `Raycaster.noteOp(op)`, so the walker reloads its level when an edit touches it.

### The test hook

The last statements of `src/editor/main.ts` (they were the last of `08-io.js`) publish one global:

```js
window.Gridwalk = { Model, History, Editor, Render2D, Raycaster, Generators, UI, IO, Library };
```

Every browser script reaches the editor through it. The name keeps the working name Gridwalk on purpose.

## 5. The 2D renderer (`src/editor/render2d.ts`)

`Render2D` draws a level with Canvas 2D. Its public surface is `draw`, `drawBackground`, `renderLevel`, `drawOverlay`, `createCache`, `renderToCanvas`, `thumb`, `stamp`, `STYLES`, `ICONS` and a `kit` object of shared shading helpers.

### Two layers

- **The static level** is drawn once into an offscreen canvas and kept. A level up to 3,072 pixels on its long side is cached whole. A larger one caches only the part on screen.
- **The overlay** is drawn every frame on top: hover marks, ghosts, the selection, handles, the Measure line and labels.

An edit repaints only a rectangle of the cache. The rectangle is padded by 13 squares, the reach of the farthest light.

### Draw order of the static level

Medium confidence: read by a helper agent from the numbered comments in `renderLevel`.

1. The ground fill.
2. The ghost of the level below, when Below is on.
3. Floor fills, then soft blends between neighbouring floors.
4. Floor pattern marks, and the marks for impassable squares, difficult terrain and notes.
5. Depth strips along walls and drops into empty space.
6. The grid.
7. Parchment cross-hatching outside the walls.
8. Wall shadows on the floor.
9. Floor-level objects, then the light pass, then object shadows, then standing objects.
10. Walls, doors and windows.
11. Painted darkness.
12. Markers and creatures, on the top layer.
13. The level's frame.

On a level with `lighting.openEdges`, step 7 hatches no empty square that is beside a drop, beyond a fence, a railing, a hedge or a gate, or stands open to the sky (`skySquare`). The light pass of step 9 and the light holes of step 11 are clipped to the floor squares within each light's reach. At the start of step 10, before the fences, Print draws a thin line with ticks (`printDrops`) and Parchment draws tapered strokes (`hachureDrops`), in place of the outside wall.

### Styles

A style is a view setting chosen by `scene.styleId`. `STYLES` holds `tactical`, `parchment`, `painted` and `print`. Print is a beta look with white paper, pale floors and black walls, and with light pools off. The list below describes the first three. Every drawing helper reads a small set of pen variables that `usePen()` sets from the style and the setting's palette.

- **Tactical** draws flat colours, a device-pixel grid, feathered shadows and additive light pools.
- **Parchment** draws a paper tile, wobbled double-stroked ink, a dashed grid and cross-hatching. It draws no darkness.
- **Painted** draws generated 256-pixel textures, blurred shadows, and a darkness layer that lights cut holes in.

### Icons and the shading kit

- `ICONS` maps an icon name to a function that draws inside the object's footprint. Every icon is drawn in code.
- The **shading kit** is a set of shared helpers that shade a shape as if lit from the top left. `KIT_ICONS` lists the objects drawn with it.
- **The kit cache.** Each kit icon's look is drawn once into a small canvas and copied from there. The cache keeps up to 12,000,000 pixels. A creature's figure that is too big for one copy (160,000 pixels) is copied at a smaller scale, never under 0.35, and blitted up; where that scale is not small enough, the figure is drawn straight. A copy whose painter threw is not kept, and the kept picture of the level is then drawn whole again on the next frame, at most twice in a row.
- **Creature figures** are built from six body-shape functions in `FIGS`, with features from `FEATS`. The first-person renderer draws the same figures through a different painter.

### Light on the map

A light source casts 180 rays with `castRay` to find the polygon it can see. Its pool is a radial gradient clipped to that polygon. Painted instead fills a dark layer and punches each light's polygon out of it.

### Export

`renderToCanvas(map, level, pxPerCell, opts)` draws one level to a new canvas. PNG export and the first-person minimap both use it.

## 6. The first-person renderer (`src/editor/raycaster.ts`)

`Raycaster` is a software raycaster: it computes every pixel on the processor and copies the picture to a canvas. [FIRST-PERSON.md](FIRST-PERSON.md) is the full reference for its detail levels.

### How a frame is drawn

1. **Floor and ceiling**, one screen row at a time. Each row has one distance, and the world position is stepped across it.
2. **Walls**, one ray per screen column. The ray steps from square to square and tests the edge it crosses. It keeps up to five hits, so see-through edges layer correctly.
3. **Door leaves**, only while a door is swinging.
4. **Fences and gates**, only on a level that has them: the low boxes of `fenceBoxes()`, tested against the wall depth, which they then write.
5. **Objects** as flat pictures that face the viewer, sorted far to near. Each pixel is tested against the wall depth.

Flat objects such as rugs are not pictures. Their 2D icon is stamped onto the floor texture of their square.

Key constants (high confidence; since R1.9 X7 they are declared in `src/editor/fp-shared.ts`):

| Constant | Value | Meaning |
|---|---|---|
| `T` | 64 | The design grid that every texture and picture is drawn on. |
| `WALL_H`, `EYE` | 1.5, 0.92 | Wall height and eye height, in squares. |
| `FOV` | 72 degrees | Field of view. |
| `RADIUS` | 0.22 | The walker's collision radius, in squares. |
| `DOOR_MS` | 250 | How long a door takes to move. |
| `RIPPLE_N`, `RIPPLE_MS` | 6, 190 | Water ripple frames, and milliseconds per frame. |

### Preparing a level

Before walking, the renderer flattens the level into typed arrays: north edges, west edges, floor texture indexes and blocked squares. Each edge becomes a small code, such as wall, window, wood door or archway. Lookup tables indexed by that code say whether it blocks sight, blocks movement or swings.

Floor next to empty space gets a wall code where no edge was drawn, unless the level has open edges. Then `prepareAt` picks the texture of the rock below the floor (`Prepared.rim`).

### Detail levels

| | Normal | High |
|---|---|---|
| Texture size | 64 px | 128 px |
| Light samples per square | 2 | 4 |
| Row steps | 220, 300, 380, 460 | 220 up to 720, then the view's full height, capped at 1,440 |
| Starting rows | 380 | 460 |

A step controller lowers the row count when frames run slow, and raises it when there is room. High also measures a few frames on entry and jumps to the best step.

**Normal must stay pixel-identical.** Drawing code uses the design grid `T`, never the buffer size, so it draws correctly at both sizes. `npm run fp-ab` proves that Normal is unchanged.

### Textures and pictures

- Every texture is drawn in code onto a canvas, then read into a typed array. A seeded generator adds noise.
- `GEN` holds the texture generators. `GEN_OF` maps a setting's texture names to one. `FLOOR_OF` maps every floor type to one.
- `SPRITES` (in `src/editor/sprites.ts`, since R1.9 X4) holds one drawing function per object type.
- `FULLBRIGHT` lists objects that ignore light and fog, such as torches. `FLOAT` lists objects that hover, such as markers.

### Light, fog and motion

- Light is baked into a grid finer than the squares. Each light samples the squares in its radius, and a `castRay` rejects samples behind a wall. With open edges the empty squares are sampled too, because the rock and a wall across a gap read their light from the square in front of them.
- Flickering lights keep their samples apart, and each frame scales them by `flicker()`.
- Fog blends each pixel toward the fog colour by distance.
- Water ripples by switching between six prebuilt frames of the texture.
- Reduce motion holds the ripple, holds the flicker at its mean, and skips door motion.

### Movement

Movement is sub-stepped, and each axis is tested separately, so the walker slides along walls. `canStand()` tests a circle against blocking edges and blocked squares.

Opening a door runs a real `edge` op through `History`. That is why editor Undo reverses it.

### Sound

Sound is optional and off by default. Four noise-based beds are built with Web Audio and mixed by where the walker stands. There are no sound files.

### First person in a worker (R1.9 X7)

Plan section 5b bin 3 (amendment GO-10) is to move the drawing of first person into a Web Worker. The first step is to make that possible: `render()` and every helper it calls live in `src/editor/fp-render.ts`, and the types and constants they share with `raycaster.ts` live in `src/editor/fp-shared.ts`. `raycaster.ts` keeps the page side: the canvas, the HUD, input, the loop, sound, and the loading of a level. Two rules keep the two files worker-safe, and `npm run check:deps` enforces both.

- **Imports.** The dependency-cruiser rule `fp-render-worker-safe` (in `config/dependency-cruiser.cjs`) lets `fp-render.ts` and `fp-shared.ts` import only `src/core/`, each other and `render2d.ts`. It is an allowlist, so a new import of `./ui`, `./io` or `./editor` fails at once.
- **Globals.** The oxlint config `config/oxlintrc.worker.json` forbids `document`, `window`, `localStorage`, `sessionStorage`, `requestAnimationFrame`, `cancelAnimationFrame`, `Image`, `HTMLElement`, `HTMLCanvasElement`, `alert`, `devicePixelRatio`, `getComputedStyle`, `matchMedia`, `innerWidth`, `innerHeight` and `screen` in those two files. It also refuses the page-only names (`document`, `window`, the storage objects, `devicePixelRatio`, `getComputedStyle`, `matchMedia`, `alert`, `requestAnimationFrame`) reached as a property of `globalThis`, `self`, `window` or `frames`, and any `oxlint-disable` or `eslint-disable` comment that names those rules. Calls into `Render2D` are not checked, because a property rule would also refuse `rgbOf` and `mix`, which `render()` needs; the worker step should move `rgbOf` and `mix` into a small colour module so that this hole closes.

State that `render()` owns (`lv`, `ctx`, `W`, `H`, `fade`, `tNow`, `reduceMotion`, the pins and the door animations) is declared in `fp-render.ts`. An importing module cannot assign an imported binding, so `raycaster.ts` changes those values through setter functions (`setLv`, `setFade`, `setTNow` and so on). Reading them stays plain. `fp-render.ts` imports `render2d.ts` only for `rgbOf` and `mix`. Importing `render2d.ts` touches no `document` or `window` when it loads (they appear only inside functions that are called later), so the import is safe in a worker. A later step can move `rgbOf` and `mix` into a small colour module so the worker bundle does not carry the whole 2D renderer.

### Public surface

Main: `enter`, `exit`, `isActive`, `walked`, `goToLevel`, `noteOp`, `reconcile`, `use`, `interact`.

Settings: `setDetail`, `setSmooth`, `setReduceMotion`, `setAmbience`, `setMouseMode`, `releaseMouse`.

Test hooks: `debug`, `renderOnce`, `poke`, `canStand`, `doorAhead`, `hud`, `lightAt`, `doorAnims`, `pinRipple`, `pinClock`, and the pure step logic `stepper`, `legacyStepper`, `entryRung` and `ladderFor`.

Every browser script that screenshots first person first calls `setDetail('normal', { adapt: false, rows: 380 })`. Then it waits for `debug().fade === 0`.

## 7. Generators and share links (`src/core/generators.ts`, was `06-generators.js`)

### The number stream

- `hashStr(seed)` turns text into a 32-bit number with an FNV-1a hash.
- `stream(seedText)` is a small integer generator seeded by that hash. It gives `r()`, `int(lo, hi)`, `pick(list)`, `chance(p)`, `shuffle(list)` and `id(prefix)`.
- The stream's seed text is the setting id, the seed and the level count, joined by `|`. An empty seed becomes `"gridwalk"`.
- Ids come from the same stream, so two runs give the same bytes.

Generators never use `Math.random`, the clock or trigonometry. Noise comes from integer hashing, because trigonometric functions can differ between browsers in their last bits.

### The pipeline

`build()` runs four steps in order, then a fifth for the settings that ask for it. That step, `clearLandings`, runs after `repair`. It clears blocking objects off the route from the player start to each linked connector, and it draws no random number. The "Settings" section of [SCHEMA.md](SCHEMA.md) lists the settings that use it.

1. **The algorithm.** A setting names one of nine in `generator.algo`, with parameters in `generator.params`.
2. **`applyOptions`.** It applies the Objects and Hazards choices to the finished layout. At Normal for both, it returns without drawing a number.
3. **`ensureAllConnectors`.** Sample maps only.
4. **`repair`.** It changes a map only when the map breaks a rule: a missing level, a missing player start, or an object off the floor.

Step 2's early return is why seeds from before the options existed still give their old maps. Step 4 runs after every random draw, for the same reason.

The algorithms are `bsp_rooms`, `cellular_caves`, `roads_and_lots`, `districts_grid`, `noise_clearings`, `hull_template`, `wilds`, `tower` and `arena`. [FEATURES.md](FEATURES.md) section 10 says what each builds.

A shared `builder` wraps one level while it is drawn. It offers `fill`, `put`, `scatter`, `stamp` for prebuilts, and `reserve` so two features do not overlap. `connect()` places a linked pair of connectors on two levels.

### Share links

A seed link carries the generator's inputs, never the map. A map link carries the map itself (see `src/core/map-link.ts` in section 3).

```
v=3&s=dungeon&seed=old%20keep&w=30&h=30&l=1&d=normal&z=normal
```

| Function | What it does |
|---|---|
| `encodeLink(params)` | Returns the text, or `null` when a value is out of range. |
| `decodeLink(text)` | Returns the params and whether the version matches, or a plain-language reason. |
| `mapFromLink(params)` | Generates the map. |
| `recoverLink(map)` | Searches for params that reproduce an existing map. The ids give the level count. It tries the nine density and hazard pairs, and stops after the first map when the floor plan rules all of them out. |
| `linkReproduces(params, map)` | Checks a regenerated map against the given one. |

`decodeLink` ignores unknown keys, so an older build can read a newer link. It fails on a duplicate key, a missing key or bad encoding. A refused link is read again without the marks that an app put at its end, and that reading counts only when the value of `s`, `d` or `z` is then at the end. A link in the editor's own key order that stops short is reported as damaged or incomplete, and so is one with a broken percent code. With the keys in another order, a number that was cut short cannot be told from a whole one.

`openShutRooms` (`src/core/open-rooms.ts`) runs last, after every random draw, and only with the option `openRooms`. The editor asks for it for new maps; `src/editor/seeds.ts` says when. Such a link carries `v=4` (`OPEN_ROOMS_VERSION`), and every other link keeps `v=3`. Where the option changes nothing, `recoverLink` and `simplestParams` give the plain link. What the option makes of a seed is as frozen as the seed itself, because the link holds nothing else.

`GENERATOR_VERSION` rides in every plain link as `v`. Bump it only when an existing seed is meant to give a different map. A version 2 link warns only when the stranded-floor repair (#174) changed its map.

A second kind of link, `map=1....`, carries the map itself and not the generator's inputs. It is described under `src/core/map-link.ts` in section 3.

## 8. Saving, storage and the hosted viewer (`src/editor/io.ts`, `src/editor/ui.ts`)

- **Save** writes `JSON.stringify(serialize(map))` and then checks the round trip. It tries a hosted viewer's download route, then a browser download, then a dialog with the text to copy.
- **Autosave** writes to `localStorage` under `gridwalk.autosave.v1`, 900 milliseconds after the last change, and at the latest 2 seconds after the first change that is not saved yet. The first change after a pause of 900 milliseconds is saved at once, in a task of its own (`saveSoon()` in `io.ts`). A person often makes one last change and closes the tab, and Firefox may give the closing page no time to save. A drag counts as one change, which is saved as the drag ends. A change waits as usual when the last timed save took 10 milliseconds or more, when a new drag has begun, when a field is being typed in, when the page is hidden, and in the first 900 milliseconds after a map opens. So a burst of work costs one save more than before, at most, and steady work costs no more saves. It also runs at once when the page is hidden or closed (`leaving()` in `io.ts`, on `visibilitychange` and `pagehide`), if something is not saved. When the last timed save took more than 25 milliseconds, the next one waits for the end of a brush stroke or a drag, for at most 2 seconds more. It is restored only on request.
- **A field tells the map when it is left.** A save cannot wait for that, so it reads the field as well. `textNow()` in `io.ts` gives the map's text with the text in the field (`UI.typing()`). It lets the field tell the map (`UI.tell()`), reads the map, and takes the step back before anybody hears of it (`Bus.hush()` and `History.tentative()`). The autosave, Save, a map that is replaced and a page that closes all use it. Only Save takes in a number field. After that, every save takes it in until the next key, or the autosave would put the old number back. Nothing takes in a level's width or height before that field is left. A half-typed level size would cut the level: a 4 on the way to 40 did, and the cut map went into the file. An emptied field says nothing before it is left, because a new text may be on its way: a page closed at that moment keeps the old text.
- **A save in the middle of typing changes nothing on screen.** The map, Undo, Redo, the panel and the keyboard stay as they are, and the field tells the map its text when the DM leaves it, in one step. After Ctrl+S in a field, the status bar therefore says "Unsaved changes" again once the field is left, although the file has the same text. An earlier version left the step in the map and took it back when the typing went on. That lost numbers that were typed back, and it drew the panel again under the DM's hands.
- **A press on the map is read first, and then the field.** A level that is typed smaller or larger zooms the view. When the field spoke first, the press landed on another square. In Chromium, a field that goes away with the keyboard in it still tells the map. Firefox and WebKit say nothing, and that is what happens when the press selects something else. The field then tells the map when the press is over (`pressDropped()` in `ui.ts`). It does not do that for a level's width or height, nor for a field that was emptied (`speaksFor()`, the same rule as for a save). A 4 on the way to 40 would cut the level and remove creatures. So in Firefox and WebKit such a press leaves the level and the old text alone, and in Chromium the browser itself reports the field and the map takes it. A field that went away in any other way stays silent there, as before.
- **Earlier maps** are kept in IndexedDB, one record for each map. See [Earlier maps](#earlier-maps).
- **Preferences** go through one small `store` helper that prefixes keys with `gridwalk.` and stores JSON. Every storage call is wrapped, so a browser that blocks storage still works.
- **A hosted viewer.** The code checks for `window.claude` and `window.claude.hot`. When present, they provide downloads and carry the working map across a republish.
- **The self-check** runs 14 checks inside the page against the real tables and renderers.

[FEATURES.md](FEATURES.md) section 14 lists every storage key.

### The platform layer (stage R1.7)

Stage R1.7 (platform layer) gathers every place where the editor reaches the browser behind one interface, `Platform` in [src/platform/types.ts](../src/platform/types.ts). A web adapter will hold today's code, moved, and a desktop adapter can follow in Run 3 (the desktop app, not approved yet) without another change to the editor. The plan is section 2.2 and stage R1.7 of [the modernization plan](plans/2026-12-13-modernization-run.md).

**Where it stands.** Stage R1.7 is done: L0 to L4 are in. L0 added the interface, the start-up link router ([src/platform/startup-link.ts](../src/platform/startup-link.ts)) and the contract tests. L1 (done) moved the preferences, the autosave slot and the Bird's-eye hand-over slot behind the interface: the editor (`ui.ts`, `io.ts`) and the Bird's-eye page (`effects.ts`, `ink.ts`, `materials.ts`, `standees.ts`) now call `platform.prefs`, `platform.autosave` and `platform.birdseye.handoff` from [src/platform/index.ts](../src/platform/index.ts), which exports the web adapter's storage part ([src/platform/web-storage.ts](../src/platform/web-storage.ts)). That part reaches `window.localStorage` inside each call, never at import, so a browser with storage blocked still loads the page, and it reports a change from another window only for `localStorage`. L2 (done) moved Open, Save, the PNG export and drag and drop behind `platform.files`, in the editor (`io.ts`) and in the Bird's-eye page (`interface.ts` for its Open button and its drop, `photo.ts` for the handout photo). The web adapter's files part ([src/platform/web-files.ts](../src/platform/web-files.ts)) holds today's code, moved: the hidden file input (the page's own `#fileInput` or `#file`, or one it makes), the download link and its object address, the hosted viewer's `window.claude` download route (still dormant outside a hosted viewer, and looked up when the editor starts watching for drops, as `IO.init` did), the file reader, and the drop listeners. `save()` and `open()` start the download and the picker before they return and never reject. The web adapter remembers no place, so it returns no handles, and `takeHeld()` always gives `null` (a file held for `start()` is a desktop idea). The editor keeps the handle of the open map in `io.ts` (`mapHandle`, dropped on the `map` event, used by `save()` only while that map is open), takes a held file in `start()` right after the start-up link (the link wins), registers `watchArrivals` after that, and skips `markClean`, the notice and the autosave when another map replaced the saved one while `save()` waited. All of that is dormant on the web, and the Bird's-eye page's drop zone is the whole window: an id the page does not have (the page passes `"window"`) means `window`. The editor has no Save As yet, so nothing passes `saveAs`. L3 (done) completed the web adapter: it implements every member of `Platform` except the optional `library` and `signIn`, and `src/platform/index.ts` exports it as one object typed `Platform`. Two new files hold it. [src/platform/web-links.ts](../src/platform/web-links.ts) holds the start-up link (`location.hash` and `hashchange`, `createWebStartupLink()` for the tests), the share address (the logic of the old `shareBase()`, moved) and outside links (a new tab with its opener cleared, `false` for anything that is not an http or https address or that a pop-up blocker refuses). [src/platform/web-misc.ts](../src/platform/web-misc.ts) holds the clipboard (a missing or refused clipboard is a rejected promise, never a throw), the Bird's-eye window (`openWindow` is `window.open`, `canOpenViewer` is false for a `file:` page), the pointer-lock flag (true when `HTMLElement.prototype.requestPointerLock` exists, read when Walk asks, never at import) and the app facts (the version comes from `package.json` through a Vite `define` named `__APP_VERSION__` set in `vite.config.ts`, with `0.0.0` for a bundle made without it; `online` follows `navigator.onLine` and the window's `online` and `offline` events). The editor now calls `platform.clipboard.writeText` (Copy JSON, Copy link, Ctrl+C: each write still starts inside the click or the key, with no await first), `platform.share.base()`, `platform.birdseye.canOpenViewer()` and `openWindow()`, and the start-up link: `start()` reads `startupLink.pending()`, decodes the link with the same reasons as before (through `routeStartupLink`, with the map's keys as the one claimant), calls `take()`, and calls `take()` again, a no-op, just before it registers `onArrive`; a link pasted into the open tab reaches `onArrive`, is decoded, and the address is cleared with `clear()`. With no optional part, an unclaimed link is taken at once, so "Could not open that link" appears as before. Walk's `requestLock` and the Bird's-eye page's Walk (`input.ts`, `walk.ts`) ask `platform.pointerLock.supported` before they try; the calls themselves stay on the canvas. The Bird's-eye page reads the hand-over with `platform.birdseye.handoff.read()`. The web page's start-up link part begins on the first call to it, which is `start()`: a page that never asks cannot hear a pasted link. Nothing calls `links.openExternal` yet (no place in the editor or the Bird's-eye page opens a page outside the app), and nothing calls `app.version`, `app.target`, `app.online` or `onOnlineChange`. These stay where they are, direct, because no row of the interface covers them: the Bird's-eye page's view parameters on `location.search`, the messages between the editor and its frame, `window.claude.hot` (the hosted viewer's live reload, in `io.ts` and `main.ts`), `URL.createObjectURL` for the print sheet's picture preview, and `window.claude` where only the web adapter's files part needs it. L4 (done) added three things. First, the guard (below). Second, the desktop stub, [src/platform/desktop.ts](../src/platform/desktop.ts): it implements all of `Platform` with `target` `"desktop"` for the desktop app of Run 3 (not approved), and has no host behind it. Where a host would answer it says what the interface allows for "not available": a save resolves `unavailable` with `no-route`, `openWindow` and `openExternal` give `false`, the clipboard write rejects, and preferences, the autosave slot and the hand-over slot keep their text in memory. It touches no browser API, and its version string carries the marker `ffs-desktop-stub`, which the bundle search looks for. Third, the build-time choice in `src/platform/index.ts`: `__FFS_TARGET__` is a value Vite replaces while it builds, set by `vite.config.ts` from the environment variable `FFS_TARGET` (`desktop`, or `web` when unset), and the test against it lets the bundler drop the other adapter and the file only that adapter imports. The web bundle is byte for byte the one from before L4, and a search of `dist/` for the marker finds nothing; `FFS_TARGET=desktop npx vite build --outDir <folder>` makes a bundle that has it.

| Member of `Platform` | Row of the capability table | Calls | On a failure |
|---|---|---|---|
| `prefs` | Preferences (`gridwalk.<name>`) | Synchronous, plus `onChangedElsewhere` (a key, or `null` for a clear) | A full disk throws `QuotaExceededError` inside the call |
| `autosave` | Autosave slot (`gridwalk.autosave.v1`) | Synchronous | The same |
| `autosaveMark` | The note beside the slot (`gridwalk.autosave.kept.v1`): which kept map the slot's text belongs to, which writing of the slot it was, and, while a save is under way, the same about the text that comes next | Synchronous | The same |
| `keptMaps` | Earlier maps (IndexedDB `gridwalk-kept-maps` on the web) | `list`, `get`, `put`, `remove`: promises | The promise rejects; a full disk gives `QuotaExceededError` |
| `birdseye.handoff` | Open Bird's-eye: the hand-over (`gridwalk.handoff3d`) | Synchronous, plus a "changed in another window" subscription | The same |
| `birdseye.openWindow` | Open Bird's-eye: the separate tab | Starts before it returns; gives a boolean | `false` for a pop-up blocker |
| `files.open`, `files.save`, `files.watchArrivals`, `files.takeHeld` | Open, Save, Export a PNG, drag and drop | Promises; the picker and the download start before the call returns; `takeHeld` is synchronous | `save` resolves `unavailable` with a reason |
| `clipboard.writeText` | Clipboard | Starts before it returns; gives a promise | The promise rejects; it never throws |
| `share.base` | Public address for share links | Synchronous | - |
| `startupLink` | Start-up link | `initial`, `clear`, `pending`, `take`, `onArrive` | - |
| `links.openExternal` | Open an outside link | Starts before it returns | `false` |
| `pointerLock.supported` | Pointer lock in Walk | A flag | - |
| `fullScreen` | Full screen in TV mode | `enter` starts before it returns and gives a promise; `leave`; `onChange` | `enter` resolves `false`; the page then fills the window |
| `app` | App facts: version, target name, online state | Synchronous | - |
| `library?`, `signIn?` | The accounts plan (proposed): map library, sign-in | Promises; types only | No adapter implements them in Run 1 |

**The rules the interface keeps.**

- No browser type crosses it. Files cross as a name and text, pictures as PNG bytes in a `Uint8Array`, and the drop zone as an element id (`app`, the whole editor without its windows). `tests/platform-contract.test.ts` fails if `types.ts` names one.
- Preferences, the autosave slot and the hand-over are synchronous, and an adapter never swallows a failed write. The hand-over depends on it: it writes a padded copy to probe for space, falls back to a smaller copy when that throws, and shows "This map is too large to hand over directly" inside the click when the smaller copy throws too. Where the editor carries on after a failure (autosave, which shows a notice, and preferences, which do not), it keeps its own `try`/`catch`.
- Opening the Bird's-eye tab and writing to the clipboard begin inside the call, with no `await` first, because Safari refuses both otherwise. The interface holds the file picker and the download to the same rule: browsers refuse a file picker that starts after the click's activation has run out, and today's Save starts its download inside the click.
- Everything that waits on the person or the disk returns a promise. `files.save` resolves `saved`, `cancelled` or `unavailable` with one of three reasons, because the editor's copy-the-JSON dialog words each one differently.
- The hosted-viewer save route (`window.claude`) stays inside the web adapter, dormant. The share address keeps `shareBase()`'s exact logic on the web.
- A save knows which map it saves. `SaveRequest`, `OpenedFile` and a saved `SaveOutcome` carry an opaque `handle`. A save with no handle asks the person for a place (the web starts a download, which counts as asking). A save with a handle writes to the same place without asking, and `saveAs` asks again. A PNG save is never given a map handle and never returns one. The web adapter returns no handles, so it asks every time, as today. The editor drops the handle when New map, a link or a sample replaces the open map (L2's work), so "Save remembers the place; Save As asks again" cannot save one map over another. Two saves in flight each resolve with their own outcome.
- A file that arrives while no watcher exists ("Open with" on the desktop, before the page has loaded) is held, and `files.takeHeld()` gives it once, synchronously. It is never delivered to `arrive()`. `takeHeld` was chosen over delivering to the first watcher for two reasons. A delivery would reach the editor after `start()` had already chosen a map. And two watchers registered back to back could lose the file, because the second replaces the first before a delivery runs. `start()` takes the held file right after it decodes the start-up link and opens it like a link, and the link wins when both arrive (L2's work).
- A start-up link is routed by `routeStartupLink`, the one parser for both adapters. It gives the link to the first claimant that owns one of its keys, and it accepts a link whose keys nobody owns and reports them. An unclaimed link stays pending until something takes it: `startupLink.pending()` shows it and `take()` gives it once and takes it off the address, while `clear()` only takes it off the address. A part that loads later, such as share links in the accounts plan (proposed), takes it. With no optional part, as on the web today, the editor takes the link at start, shows "Could not open that link" and clears the address. A link that arrives while no `onArrive` handler exists is held, and the first handler gets it once. One handler at a time: a second replaces the first, as `watchArrivals` does.
- Preferences report a change made in another window: `prefs.onChangedElsewhere` gives the key, or `null` when the store was cleared. The Bird's-eye page needs it for Style and Reduce motion (below). The autosave slot and the hand-over slot do not reach it.

**Autosave on a full disk.** The editor tells the DM when autosave fails, whether the storage is full or blocked (issue #274, silent autosave failure). `autosave()` in `io.ts` catches the error the platform throws. While the map has unsaved changes, it shows one banner, and the status bar says "Unsaved changes, autosave is not working" until a write succeeds. The banner shows again only after autosave has worked in between. `flushAutosave()` returns false when the DM's changes are kept nowhere. Everything that replaces the open map goes through `IO.whenSafe()`, which uses that answer: a pasted share link, New map, Open, an earlier map, a sample map from Home, a dropped file and a pasted map (issue #296). It goes on at once when the answer is true. When a save is on its way it waits for it, at most 1.5 seconds. Otherwise `UI.askToReplace()` asks first, with the keyboard on Cancel. New map asks before its dialog opens, so nothing typed there is lost. `loadText()` and `openFile()` never ask: their callers do. A new way to replace the map must go through `whenSafe()` too. A preference that cannot be saved still shows nothing, because the choice takes effect for the visit and no work is lost.

#### Earlier maps

The browser keeps every map the DM works on (`src/editor/earlier-maps.ts`). Before this, the autosave slot held one map, so the first edit of a new map wrote over the earlier one. The rules are:

- **The slot is given to another map only when the map in it is safe.** Safe means that the store has confirmed the same text, or that the DM answered "go on" to `askToReplace()`. Until then the new map's autosave waits. If the wait passes 1.5 seconds, a banner and the status bar say so.
- **One slot for two maps is a trade.** While the store hangs or refuses, only the slot survives a closed page, and it holds one map. The first map stays in it, with its last edit, and a second map is lost when its page closes. Before the page saved as it closed (`leaving()`), an edit that was closed within 0.9 seconds never reached the slot. The second map could then take the slot, and that edit was lost instead, without a message. Only a second slot would keep both.
- **The store is asked again when a map leaves the screen.** Another tab may have removed the map, or the browser's data may have been cleared. A map the store no longer has is saved again, before the slot is given away.
- **What gets a record.** Any map does at its first edit. A starter layout, a share-link map and a pasted map get one at once, marked as untouched. A blank canvas, a sample and an opened file do not until they are edited. Only the newest 10 untouched maps stay. Nothing else is removed unless the DM asks.
- **A file with the text of a kept map is that map.** `knownFile()` looks for a record with the file's text when the file opens, and then does what opening from Home does. It writes nothing. The look compares whole texts, so a file that is older or newer than the record is a map of its own from its first edit. The file's map gets an id and a record of its own, as every file did before, when the store has not answered by the time the first edit is saved (it answered within about 0.1 s in WebKit, and an edit in the first 0.9 s after a file opens is saved 0.9 s after it is made, or at once with Ctrl+S), or when this tab still has something of that map to save. No later look joins the two. Two texts of one tab would then wait for the same record, and Home finds a map by its record: one card would open, and remove, the other text. The first save of a map that was joined names the revision that held the file's text. When another tab has saved since, it becomes a copy, as for every other save. The only text such a save can replace is the file's own. One limit: a tab that opened the file and a tab that already had the map share one record, as two tabs do that opened the same map from Home. With a store that refuses, a card of Home can then open the other tab's version, and Remove on that map takes the text in the slot as well. The one slot can also stay with the other tab's version, so an edit that got the slot before can now be one that is not autosaved. The editor had told the DM so in each such case that was found. A comparison of the old and the new rules with random steps found this only with a store that failed.
- **A tool that changes nothing is no edit.** `Bus` sends "change" after a tool only when an op was applied (`edit()` in `editor.ts`) or a step was made (`History.commit()` says so). A drag with the Select tool that ends where it began still counts as one, because the map did change on the way.
- **One record for each open map, with a revision.** A save names the revision it started from. When another tab has saved since, the save becomes a new record, so neither version is lost (`src/platform/kept-rule.ts`).
- **After a reload.** `autosaveMark` is the note beside the slot. It holds the record's id, its revision, a checksum of the slot's text, and an id for that one writing of the slot. A note whose checksum does not fit the slot's text counts for nothing. At start the slot's text is compared with the store, and a text the store does not have is copied into it. That covers an autosave from 0.7.1, and a page that closed before the store had its last text. A tab that finds a text without a note looks again after 150 milliseconds before it treats the text as a new map.
- **A page that is stopped while it closes.** When a tab closes, Firefox may stop the page's script at any function call, so also between two writes. A text with the note of the text before it looked like a second map, and Home then listed two. So one function, `writeSlot()`, gives the slot its text, in three writes:
  1. The present note once more, with a part named `next` in it. That says whose text the slot gets now, the revision, the id of this writing, and a quick look at the text.
  2. The text.
  3. The note for the new text, without `next`.

  Before the text is written, the slot fits the note's own checksum: the old text, and the last edit is lost. After it, the slot fits `next`: the new text, written after that revision (`readMark()`). The quick look (`glance()`) is a checksum of the length and of about 1,200 characters: 17 places spread evenly over the text, and the place where the new text begins to differ from the old one. Two versions of a map often have the same length and differ in one small place in the middle. That last place tells the new text from a text without that edit, such as one from an older tab. Nothing in this order asks for a loop over the whole text before the text is written.

  A slot that refuses the text gets its old note back. When there is room for the text but not for the note, the text goes in without one. When the slot holds that very text already, only the note is written, because one write cannot be cut in two. What the tab itself knows of the slot changes before the slot does. A closing page hears two events, and the second one may come after the first was stopped (`recover()`). Another tab that hears from the store in between leaves `next` in the note (`markSlot()`). One case is not covered: two tabs that save in the same moment, where one writes its whole save between two writes of the other, and the browser then stops the other one before its last note. That leaves one extra copy. A text that never reached the slot is lost. Nothing can prevent that, because the browser gives a closing page no other place to write to.
- **The slot can be older than the store.** That happens when the storage has no room for the newest text. A record then says so in `texts`: the checksum of its own text, and the checksum of the text the slot still holds with the id of that writing. A save looks at the slot only after `io.ts` has tried to write it, so an ordinary save, which the slot took, makes no such claim. When the note names the same writing, the record holds the newer text. `Keeper.newest()` gives that text to Continue. Continue waits for the store's answer, at most 1.5 seconds. After that it opens the slot's text and says where a newer one would be. When another tab has removed the map that the button names, Continue says so and opens nothing. The button then goes, or names the map that is in the slot now (`namedGone()`, `showEarlier()` in `ui.ts`).
- **The slot can be newer than the store, with a text the map had before.** Undo, or Escape during a drag, puts an earlier text back. The page may close, or the store may refuse or hang, before the store has it. The text alone looks old, but the writing is new. When the record still has the note's revision, the slot's text becomes its next revision. When a save was under way at the Undo, or at a further edit, the page may close before it hears that the store has it. The record is then one revision ahead of the note. So the note names the text that was on its way (`sent`, a checksum). When the record holds exactly that text, one revision after the note's, the slot's text is the newer one and becomes its next revision. When the record has moved on in any other way, another tab did that. The slot's text then becomes a map of its own, and Continue opens it. That can leave one extra copy (`findText()` and `check()`).
- **When the order of two texts is not clear, both are kept.** An extra copy is a small fault, and a lost edit is a large one. Every rule here gives way to that one.
- **When the note cannot be written.** Every note has the same length, 512 characters, padded with spaces, so a new note always fits in the place of the last one, with `next` or without it. The longest note there can be has 383 characters. The rest is kept for later, because a longer note would find no room in a browser that is already full. A note is missing only when the storage was already full before the first one, or when an older version wrote the slot. A slot text without a note is looked up by its checksum before anything is saved. A text that the store has adds nothing. A text that a record names as older may also have been put back by an Undo, and nobody can tell. So Continue opens the record's text, and the slot's text is kept beside it, once. A person who removes that extra copy finds it again at the next visit, for as long as the slot holds the text and has no note. A text that no record knows gets a record of its own. So in a full browser with no room for the note, an edit that is closed at once, before the store has it, adds one more copy of the map each time. Nothing is lost by that, as long as the text itself still fits in the slot (the next rule).
- **When the slot has no room for the newest text.** The store is then the only place left, and it answers a moment later. So an edit that makes the text longer is lost when the page is closed or reloaded at once. An Undo that brings back a longer text is lost in the same way, and Continue then opens the text that was undone. The browser offers no other place to write to while a page closes. The banner about the full storage shows after the first write that fails, so it cannot warn before that. When there is no note either, an Undo that is closed at once keeps both texts. Continue may then open the one that was undone, and Home lists the other.
- **Two tabs with the same map.** A tab that closes writes its text once more when the store has not confirmed it. A first tab with that map open then finds its own text in the slot with a new writing id. Its open map grew from that text, so it keeps the slot and takes over the id (`takenOver()`). Otherwise a store that refuses would stop the first tab's autosave for good. When the note's revision is newer than the first tab's, the second tab had stored an edit and taken it back. The first tab then also saves the text that was put back, as a map in the list. A tab whose open map is another one never takes the slot this way.
- **A text that was only found in the slot.** A second tab may read a text there that the store refused, and try to save it later. The first tab may have taken that text back with Undo by then. So the second tab looks at the slot again before it saves (`part()`). When the slot was written again and the note names the same map, the text is on no screen, and it is left out. In every other case the text becomes a map of its own. It never goes over the record it was found with.
- **An older text on screen.** Another tab may save the map that is open here. This tab still shows its own text, and Home still calls the map the open one. A look at Home changes nothing. (For a while it listed the newer text as a map of its own with a Remove button, and Remove then took the text on screen away as well.) The next edit here makes a map of its own, so neither text is lost (`kept-rule.ts`). A text the DM worked on is also kept when it is not edited again, because the other tab may have deleted what is still visible here. It becomes a map of its own when another map replaces it (`check()`). Closing the tab does not do that. A pasted, linked or generated map that nobody edited here goes into the slot when a shared link replaces it, but gets no new record. For its sake, a new map that nobody edited never pushes another map out of the slot when the page closes (`onItsWay()`).
- **One limit with a full `localStorage` and two tabs.** This is an exception to the rule that both texts are kept. One tab shows a map, and `localStorage` has no room left at all. A second tab changes the same map. Its newer text goes to the store only, because the slot has no room for it, and the slot keeps the first tab's text. When both tabs are closed and the editor is opened again, Continue opens the newer text. The next edit then writes over the slot, and the first tab's version is gone. Nothing records that the older text was still on another tab's screen. The owner accepted this limit.
- **A tab from 0.7.1 beside a new one** still adds a copy each time the new tab saves after the old one did. Two older tabs can have the same map open, and nothing in the text tells them apart. A rule that let one text replace the other could lose work, so there is none. `tests/earlier-maps.test.ts` checks that every such text is kept, also one that an Undo in the older tab put back. One limit stays: when the older tab has just written the slot, an edit in the new tab that is reloaded within about half a second can be lost, because the slot is not free yet.
- **A map saved to a file.** The slot may go to the next map while it still holds exactly the text that went to the file. One more edit takes that back. A reload forgets it.
- **When the store refuses.** `Keeper` lists the map from memory and tries again at the next autosave. `flushAutosave()` returns false, so the questions of issue #296 appear. A map nobody agreed to lose keeps the slot, even across a reload, and the next map is then not autosaved. The banner names the map in the slot and both ways out: save to a file, or remove that map. This also holds for a map the store confirmed before it stopped opening, because nobody can tell whether the store still has it. Remove then clears the slot only. A refused map opened from the list counts as unsaved.
- **Opening writes nothing.** A kept map opens through `migrate()`. A map from a newer version is not rewritten until the DM edits it.

**Home** (`src/editor/home-dialog.ts`) is where the DM sees these maps, with New map, Open a file and the sample maps. It draws one picture at a time, only for cards in view, and stops when it closes. The kept maps come first in that queue. A sample is generated only when its picture is drawn. `pictureCard()` makes both kinds of card, so another kind can join them. A choice made in Home that has to wait for a save is called off when Home closes: `ui.ts` hands `whenSafe()` and `openEarlier()` a `wanted` test for that.

**Double clicks.** For 0.7 seconds after any dialog closes, or after Home or a question that protects a map (`confirmBox()` with `loses`) opens, `ui.ts` ignores a press within 24 pixels of the last one. So the second click of a double click cannot answer the question, close the window or draw on the map that the first one brought up. A press anywhere else works at once and ends the wait, so presses close together on the map all count, and so does the keyboard. A held Enter presses a button in a dialog once: its repeats are dropped. A browser script that clicks the same spot again within that time, with no key in between, has to wait.

Stage R2.1 of the accounts plan (proposed) would take this store over.

**Who imports what.** `config/dependency-cruiser.cjs` holds three rules for the layer, and `npm run check:deps` (P7) runs them:

- `platform-is-a-leaf`: a file in `src/platform/` imports only other files in `src/platform/`. It imports no npm package and nothing from `src/core/`, `src/editor/` or `src/birdseye/`, so either adapter fits under any caller.
- `platform-adapters-private`: no file outside `src/platform/` imports an adapter (`web*` or `desktop*`). Callers import `index.ts` (from L4), `types.ts` or `startup-link.ts`, so the web bundle carries no desktop code.
- `core-not-to-platform`: `src/core/` never imports the layer. The core stays free of storage and windows, so generators stay deterministic and the tests reach it in Node.

`src/editor/` and `src/birdseye/` may import the layer, and so may the cloud code of the accounts plan (proposed).

**The guard.** `npm run check:deps` also runs oxlint, with `config/oxlintrc.platform.json`, over `src/` except `src/platform/`, and exits non-zero on any hit (stage R1.7 L4, rule 11 of the platform layer). It bans five bare globals (`localStorage`, `sessionStorage`, `FileReader`, `open`, `showOpenFilePicker`, with `no-restricted-globals`) and these members (with `no-restricted-properties`): `window.`, `globalThis.` and `self.` followed by `localStorage`, `sessionStorage` or `open`; `navigator.clipboard`; `onLine`; `location.hash`; `replaceState`; `pushState`; `requestFullscreen`, `exitFullscreen`, `fullscreenElement` and `onfullscreenchange`; `.download` (a download link); and, so that `window.navigator.clipboard`, `window.location.hash` and `window.history.pushState` cannot hide behind `window`, the members `window.navigator`, `window.location` and `window.history`. Each hit names the file, the line and the rule, and the run ends with the list of `platform` members to use instead. What stays allowed outside `src/platform/`, because no row of the interface covers it: the Bird's-eye page's view parameters (`location.search`, `location.origin`, written as the bare global), the messages between the editor and its frame (`postMessage` and the `message` listeners), `window.claude.hot`, the pointer-lock calls on the canvas, and `URL.createObjectURL` for the print sheet's picture preview. Nothing in `src/` needed an inline disable comment. Two text scans add `addEventListener` with `hashchange`, `online`, `offline` or `fullscreenchange` as a string literal, and `setAttribute` with `"download"`, and the guard reads any `oxlint-disable` or `eslint-disable` comment that names `no-restricted-globals`, `no-restricted-properties` or no rule as a failure: it allows no exemption outside `src/platform/`. The members above are also banned on `self`, `globalThis` and (for `location`) `document`, and `FileReader` and `showOpenFilePicker` on `window`, `self` and `globalThis`. What it cannot see: a copy of the object (`const w = window; w.open()`, `const n = navigator; n.clipboard`), a name reached through a string or a variable, `top.` and `parent.` roots, `location.assign('#x')` and `location.href = '#x'`, and `.download` reached through a key rather than a member (an object literal with a `download` key is not flagged). It also flags `window.location.search`, a false positive: write the bare `location.search`. Review still matters. `tests/proof-tool-deps.test.ts` plants each banned use outside and inside `src/platform/`, and each allowed use.

**Decision: the Bird's-eye page goes through the platform layer.** The `localStorage` rule has no exemption for `src/birdseye/`. The page's storage, its file input and drop, its handout download and its pointer lock move behind the interface like the editor's. Decided at L0 on 2026-12-21, for four reasons:

1. The hand-over is one protocol with two ends. The editor writes `gridwalk.handoff3d`, and the page reads it. With both ends on `birdseye.handoff`, a desktop adapter that hands the map to a second app window changes one place, not two.
2. L4's guard also bans download links, and the page's handout photo (`src/birdseye/photo.ts`) saves through one. Exempting only `localStorage` would not let the page pass the guard. Exempting the whole folder would leave the handout photo to a download link inside a desktop web view, where downloads are not handled the way a browser handles them (medium confidence; Run 3's trial confirms it), and no check would notice.
3. Section 2.1 of the plan already lists the platform interface as an allowed import of `src/birdseye/`.
4. One rule with no exemption list is easier to keep than a rule with one.

The cost is small. The Bird's-eye bundle gains the parts of the web adapter it uses, and three pull requests each touch `src/birdseye/` as well as the editor:

- L1 moves the page's preference reads and writes: `gridwalk.style` and `gridwalk.reduceMotion` (`ink.ts`, `materials.ts`) and its own `gridwalk.b3d.<name>` switches (`effects.ts`, `materials.ts`). It also moves the page's two `storage` listeners onto `prefs.onChangedElsewhere`: `src/birdseye/ink.ts:22` (Style) and `src/birdseye/standees.ts:13` (Reduce motion), which apply a change at once while the page is open.
- L2 moves the page's own file input and drop (`interface.ts`) and the handout PNG download (`photo.ts`).
- L3 moves the hand-over read (`page.ts`) and gives Walk's pointer lock its flag (`input.ts`, `walk.ts`). It adds a contract check for the read end of the hand-over (see the questions below).

Two things stay where they are. The first is the page's view parameters on `location.search` (`?from=editor`, `?embed=`, `?levels=`, `?lift=`, `?ink=`, `?postfx=`): they are not a row of the capability table, and the guard does not cover them. The second is the messages between the editor and its embedded frame. They pass between two documents inside one page, and a desktop web view runs that the same way.

**Questions the desktop adapter must settle.** These came out of the L0 challenge and the check of it. They need no change to the interface now. Run 3 (the desktop app, not approved yet) must answer each before its adapter claims to pass the contract.

- **The read end of the Bird's-eye hand-over (A9, low).** The contract pins only the editor's write end: `birdseye.handoff.write` and its full-disk throw. Nothing checks that the window `openWindow` opens can read the hand-over slot. `src/birdseye/page.ts:18` reads the slot once at load and turns any failure into `null` with no notice. A desktop second window that cannot see the first window's storage would show an empty viewer, and no test would say why. L3 moved the read onto `birdseye.handoff` and added the contract check `birdseye.handoff-read`; the web rig opens a real same-origin window (about:blank, which takes the opener's origin) and reads the slot from it, in each browser. That proves the web end only. The desktop adapter must pass the same check with its own second window.
- **A refusal that arrives late (A10, low).** `openWindow()` and `openExternal()` report a refusal at once, as a boolean. A desktop shell opens windows and the system browser through asynchronous messages, so its adapter may not know of a refusal until after the method has returned. The adapter must choose between returning `true` and reporting a late failure some other way, or doing a synchronous check first. The editor's "blocked the new tab" notice depends on the boolean arriving inside the click.
- **Storage failures (issue #274, silent autosave failure).** Autosave now shows a notice when a write fails. The preference helper still fails without one. A desktop adapter whose storage can also fail (a locked app-data folder) gets the same notice, as long as its write throws. The notice names a full disk only for an error named `QuotaExceededError`, and says "blocking storage" for any other error, so a desktop adapter may need its own wording.

**The Share window** (`openShare()` in `ui.ts`) holds one state for each link row: being made, ready with its address, or refused with a reason. Both links are made after the window is on screen, never on the click, because a browser lets a page write to the clipboard only inside the click. The players' row only ever holds what `linkPlayerCopy` built. A link that is ready after the window was closed changes nothing. The window closes when another map object arrives behind it (a file that was read slowly), because its links are the old map's.

## 9. The Bird's-eye bridge

The Bird's-eye viewer is `birdseye/index.html`, a second Vite page whose script is built from the modules in `src/birdseye/` and imports three.js 0.188 (`three`). The modules (31 on 2026-12-31) are TypeScript since R1.8 BE3: `src/birdseye/types.ts` holds the shared types, most parameters of the lifted code are typed `Loose` (an alias of `any`), and with the types stripped each file is the same program as before (`npm run check:types-only`). It makes no outside request.

**Walls and depth.** `src/birdseye/walls.ts` decides where each piece of wall ends at a joint, so that no two pieces share any space. Pieces that overlap have faces in exactly the same plane, and those flicker while the DM zooms, whatever the depth buffer does. The pieces of a level are one instanced mesh, and a small shader patch keeps the wall picture in the place it had before the pieces were cut. In the overview, `fitNear` in `src/birdseye/frame.ts` moves the camera's near plane out on every map, so that flat things a few thousandths of a cell apart stay in order at far zoom. In the stacked overview, `fitUnder` in `src/birdseye/standees.ts` scales a tall creature down so that it stays below a floor that shows above it.

**Surfaces and glow.** `src/birdseye/surfaces.ts` patches the materials of floors, walls, ceilings and door leaves. The shader works out for each pixel which stone or board it lies on, from its place on the level, so no picture repeats and no seam shows where two pieces of wall meet. Everything in it is softened to the size of a pixel, or it would crawl when the camera moves: joints, grain, and the line where two stones of different tone meet. `src/birdseye/glow.ts` draws the glow round flames and tells `buildAO` in `effects.ts` how brightly each square is lit, so that no soft shadow lies under a lamp. `LOOK.detailed` in `materials.ts` says which surfaces the levels on show were built with. Parchment is drawn from the plain pictures of `tex()`, because its ink outlines every bend. When the Style changes while the page is open, `frame.ts` calls `relook` in `build.ts`: it builds the levels again and keeps the view, the walker, open doors, the creatures and the Player copy. The player photo builds its levels with the same `buildLevel`, from the Player copy alone.

The page has an add-on seam, `src/birdseye/postfx.ts`, for three.js's post-processing passes. It is off by default: the frame loop makes the plain `renderer.render(scene, camera)` call, no `EffectComposer` exists, and nothing extra is downloaded. Turned on, the scene is drawn through an `EffectComposer` with a `RenderPass` and an `OutputPass`, loaded by a dynamic `import()` of `three/addons/postprocessing/` the first time, which Vite builds as separate chunks in `dist/assets/`. Turn it on with `Spike.postfx.set(true)` in a test or with `?postfx=1` on the page's address; it is never map data and never saved in localStorage. The Parchment ink pass and Photo mode draw without it. The `RenderPass` goes through `renderer.render`, so the page's `shadowMap.render` override runs inside it unchanged. With the seam on, `renderer.info.render` describes only the composer's last draw, so the on-screen draw and triangle counts are not meaningful then. `prototypes/spike3d/index.html` is a redirect to it that keeps the query string. The editor has opened `birdseye/index.html` itself since R1.9 X8 (moving the editor's Bird's-eye address), so only old links use the redirect.

### Handing over the map

1. The editor writes the map to `localStorage["gridwalk.handoff3d"]` as `{ at?, level, json, creatures?, player? }`. The optional `player` string is the map serialized with each level passed through `playerView` with creatures off. The editor checks the write with space for the next autosave and 512 Ki spare characters. If it will not fit, `player: null` tells the viewer to suggest Export. The editor first checks the ordinary hand-over fits, then writes the marker without a timestamp to leave room for a pending autosave. Editing or replacing the map retires the stored copy before autosave. An open viewer keeps its snapshot, but it takes no more photos from it (see "Photos and an older map" below).
2. It adds a frame over the map area, pointed at `birdseye/index.html?from=editor&embed=1` (R1.9 X8 changed it from the old `prototypes/spike3d/` address, which now only redirects).
3. The viewer takes one snapshot, validates the Player copy’s level IDs in order, takes out of it the NPC, Objective and Treasure markers that an older editor left there (`src/birdseye/old-copy.ts`), and builds the DM scene. On the first photo it builds the Player copy through the same level builder. It swaps in the player world for one drawing frame, copies the canvas and restores the DM world. A later map load disposes of the photo world’s instance buffers, private geometry, materials and baked light textures while preserving the shared scene resources.

This needs both pages on one origin. From a `file:` page the editor refuses and says why.

The address may also carry `levels=side`, and `lift=ox,oy,zoom` so the viewer can rise out of the plan.

### Messages

Both sides accept a message only from their own origin.

| Direction | Message | Meaning |
|---|---|---|
| Editor to viewer | `gridwalk:levels` | Stacked or side by side. |
| Editor to viewer | `gridwalk:level` | Which level the cutaway shows (`id`), and the number of this choice (`n`). It calls off a climb. A walker who is on that level already is not moved. An `id` that the page does not hold only calls off a climb. |
| Editor to viewer | `gridwalk:key` | The L, O or P key, when the editor holds the keyboard. |
| Editor to viewer | `gridwalk:leave` | Play the closing motion. Sent again with a new view, it re-aims the motion. The editor sends it again each time its own view moves while the leaving frame is still there. |
| Editor to viewer | `gridwalk:fly` | Toggle the flight over the current level. |
| Editor to viewer | `gridwalk:photo` | Request a PNG of this level’s Player copy. |
| Editor to viewer | `gridwalk:stop` | Stop the flight at its current pose. The lift keeps its usual behaviour. |
| Viewer to editor | `ffs-close-3d` | Esc was pressed while not walking. |
| Viewer to editor | `ffs-file-key` | Ctrl+S or Ctrl+O (`key`: `s` or `o`) with the keyboard in the 3D picture. The editor takes it only from the open view's own frame, and then does what the key does on the map. A page in its own tab sends nothing. |
| Viewer to editor | `ffs-level` | The walker took the stairs (`id`: the level's id; `n`: the number of the last choice that the page got). The editor takes it only from the open view's own frame, for a level that the page was handed, and drops it when `n` is older than its last choice. For a level that the map has since lost, the map goes nowhere and a message names Refresh. While a window, a menu or list, the side panel, a field or a press is in use, the map waits, and a level change made by hand in that time wins. It does not send the level back, it is no undo step, and the keyboard stays in the 3D picture. A page in its own tab sends nothing. |

An inline script in `birdseye/index.html` keeps the keys and messages that arrive before the 3D code (`window.early`). `page.ts` takes the messages and `input.ts` takes the keys once there is a map.

The editor gives the frame the keyboard once the page's own document is there. Until then the keyboard stays in the editor, so Esc closes the view. The 3D code may arrive later than that. Until it does, the editor listens in the frame itself for Ctrl+S, Ctrl+O and Backspace, so the browser does not answer them. This does not cover a click on the picture while a Refresh is still loading.

The viewer does not see edits. It shows the map as it was at the last Refresh.

**Photos and an older map.** A photo is for the players, so it must never show a door that has since become secret. `src/birdseye/photo.ts` therefore compares the hand-over slot with the snapshot the page loaded, through `platform.birdseye.handoff`. It looks when it hears that another window wrote the slot, and before each photo. If the map text or the Player copy differs, or the slot cannot be read, Photo refuses until the page is loaded again. The rule rests on two writes in `ui.ts`: `retirePlayerCopy` takes the Player copy out of the slot at the first edit or change of map, and `handoff3d` writes the new map. A change to either must keep them. The rule holds for the frame in the editor and for a tab of its own. It can refuse too often, for example after an edit that was undone, or when a second editor tab hands over another map, or only edits its own map: `retirePlayerCopy` takes the Player copy out of the slot whichever tab wrote it. The message therefore names another editor tab as well.

The viewer shares the editor's Reduce motion preference by reading the same storage key. It keeps its own three preferences under `gridwalk.b3d.`.

## 10. The shared core in `src/`

### How the core gets there

The four core files are TypeScript modules: `src/core/model.ts`, `library.ts`, `history.ts` and `generators.ts`. Each imports the names it needs from the others at its top and ends with one `export { ... }` line. `src/core/index.ts` re-exports the four modules, `area.ts`, `personal.ts`, `types.ts` and `nav.ts`; the tests import it as `../src/core`.

- `src/core/types.ts` holds the TypeScript form of the schema v2 contract (the map, the ops and the table rows).
- A new name that the tests use needs only the core module's `export` line, because `index.ts` re-exports each module whole. A new name that only the editor modules use needs the core module's `export` line and an `import` line in the editor module that uses it (`tests/index-html.test.ts` checks that every name an editor module imports from `../core/` is on that export line).

### The views

The React store and the PixiJS and React Three Fiber views were deleted in R1.3 F4.

- **`nav.ts`** is the collision test, ported from the raycaster as strict TypeScript.

### The town editor (a beta)

The town editor is a page of its own, `town/index.html`, which loads `src/town/main.ts`. Nothing links to it, and it is not on the website. It shares no file with the battle map editor's build. Its import rules are `town-keep-is-headless`, `town-interiors-is-headless`, `town-page-imports-town-only` and `nothing-imports-the-town` in `config/dependency-cruiser.cjs`.

- **The generator.** `src/town/generate/` turns a seed and a few choices into an ordinary town document. It uses only `src/town/core/`, never the drawing code, and runs without a page.
- **The New town window** is `src/town/ui/new-town.ts`. Making a town takes up to half a second in one piece, so a worker does it (`town-maker.ts`, a file of its own in the build). `maker.ts` is the queue in front of the worker. The page draws the pictures itself, about 10 milliseconds at a time (`picture.ts`), because not every browser can draw in a worker. Closing the window ends the worker.
- **Half-done work and double clicks.** Before another town opens, `leave` in `src/town/ui/towns.ts` finishes a road that is being laid, as the page does when it closes. `src/town/ui/dom.ts` drops the second click of a double click when the first one opened or closed a dialog, so that it never lands on the map behind.
- **Straight roads and water** are in `src/town/core/straight.ts`: where the sharp corners of a line are, and how the edges of a wide line meet there. A line without `straight: true` never enters that code, so an old town is drawn as it was.
- **The panels** are in `src/town/ui/panels.ts`. `shelves.ts` holds the two long lists that fold, Objects and Places. `scenes.ts` draws the pictures with more than one thing in them: the buildings, the roofs, the settings and the named places. It draws them at the size they have on the screen, because the pen lines of an Ink and wash roof are lost when a larger picture is made small. `thumbs.ts` draws a few pictures at a time and keeps them.
- **The battle map of a building** is made by `buildingMap` in `src/town/interiors/`. It turns a building's kind, id, size, floors and door into a schema v2 map: the outline in squares of 5 feet, a strip of ground outside, and one level for each floor. The same building always gives the same bytes: the choices come from its kind and its id, and not from its place, its name or the town, so moving or renaming anything changes no room. The other side of this is that two generated towns, which number their buildings alike, can have the same mill or the same inn. A stair is placed before the doors of the floor above, so that it ends on the landing and not in a bedroom. A part of a building that is wider and deeper than about 30 feet (40 in barns, granaries, sheds and towers) gets corridors. `mapName` in `name.ts` names the map of a building without a name by its kind, a number and its street, because the editor's list tells maps apart by their names. The folder may import `src/core/model.ts` and `types.ts`, which it does not change, and it uses no generator. `kinds.ts` holds what each kind of building has, `rooms.ts` divides a floor, `furnish.ts` places things, and `plan.ts` holds the rule that every free square stays within reach. The page loads this code with the first click.
- **The way to the battle map editor.** `src/town/keep/battle-maps.ts` adds the map to the store that the editor lists under Earlier maps (`gridwalk-kept-maps`), marked as unedited. It only adds. The text of a map that is there, the open map and the autosave stay as they are. A map that is asked for again and that nobody edited gets a new date (`renew` in `src/platform/web-battle-maps.ts`), so it is the first in the list and not the next to go. The game master opens the editor and picks the map by its name, because the editor has no link that opens a kept map. When the browser cannot keep the map, the window offers a `.battlemap.json` file instead. The editor keeps the ten newest unedited maps, and these maps count among them, so many building maps push out other maps that nobody edited. The window says so. Whether they should count is a question for the owner.
- **What is kept.** `src/town/keep/keeper.ts` keeps every town that somebody changed. A town from the New town window is kept at once and marked `untouched` in the store's record. The ten of those that were made or opened last stay (`openedAt` in the store's record). The store looks and deletes in one transaction (`prune` in `src/platform/web-towns.ts`), and a browser lock for each tab says which towns are open, so an open or edited town is never removed. A page that closes or is loaded again has no lock, so it leaves a note that keeps its town for a day. A browser without locks removes none. The word and the choices are not kept anywhere.

### Configuration

Vite uses no plugin (R1.5 S6 deleted the one that joined the sections). `vite.config.ts` sets `base: "./"`, so relative paths let the build work under any subpath, and builds two pages, `index.html` and `birdseye/index.html`. The town page is built in a pass of its own (`environments.town`) into the same `dist/`. It defines `__APP_VERSION__`, read from `package.json`, and `__FFS_TARGET__`, which picks the platform adapter: `web`, or `desktop` for a stub of an app that is not approved. TypeScript runs in strict mode and emits nothing: `npm run build` is `tsc --noEmit && vite build`.

## 11. Building and publishing

| Command | What it does |
|---|---|
| `npm run build` | Type-checks, then builds the editor and the Bird's-eye page with Vite into `dist/`. |
| `npm run check` | Type-check, unit tests, the build, the size check, the import-rule check and knip (since R1.11). Run before every commit. |
| `npm run build:site` | Runs the Vite build, then assembles `_site/`. |

`scripts/build-site.mjs` assembles `_site/` from the Vite build and a few copies. The editor becomes `index.html` and `assets/`, the Bird's-eye viewer becomes `birdseye/` (its script is in `assets/`, its sample maps in `birdseye/maps/`), and `next/` holds a short page that sends visitors to the editor. The Style Lab keeps its `prototypes/` path. `prototypes/spike3d/` keeps a redirect page to `birdseye/` (its old `vendor/` folder went in R1.8 BE4).

The site is published by `.github/workflows/pages.yml`, which runs only when started by hand. A merge to `main` does not update the site. [RELEASING.md](RELEASING.md) has the release steps.

## 12. Testing

[TESTING.md](TESTING.md) is the full guide. This table gives the layers.

| Layer | Command | What it proves |
|---|---|---|
| Unit tests | `npm test` | Schema, migration, history, generators, prebuilts, collision, erase, measure, creatures, the Player copy. |
| Generator fingerprints | Part of `npm test` | Every pinned seed still gives the same map. |
| Map sweep | Part of `npm test` | Thousands of generated maps keep the structural rules. |
| Share-link fuzzing | Part of `npm test` | The decoder never throws, and whatever it accepts round-trips. |
| In-app self-check | Help, Run self-check | The built editor's own tables and renderers agree. |
| Browser scripts | `npm run e2e` | Nothing crashes and the console stays clean, across the editor's features. |
| Screenshot comparison | Part of `npm run e2e`, on Linux | 18 stable views match their reference images. |
| First-person A/B | `npm run fp-ab` | Normal first person draws identical frames on `main` and on this checkout. |
| Generator A/B | `npm run gen-ab` | Every base setting generates the same maps on `origin/main` and on this checkout. |

### The guards that freeze behaviour

- **`FROZEN_SHA256`.** `tests/fingerprints.test.ts` holds a literal hash of the whole fingerprint file. The check runs before the snapshot comparison, so `vitest -u` cannot quietly rewrite the fingerprints.
- **`tests/content/base.json`.** It freezes the ids that existed on 2026-12-14. Each content table must start with that list, in order. Appending passes.
- **`tests/sweep/known-failures.txt`.** It lists the generated maps that break a soft rule. It holds only its header today. The test fails if the list grows or shrinks without an update.
- **The fuzzer's seed** is fixed in CI and new on each local run.

### Browser tests

`e2e/run-suite.cjs` builds the editor, then runs each script in its `SCRIPTS` list with one browser. It keeps going after a failure, so one run lists every failing script.

- Every editor script opens the editor over HTTP from the small local server `e2e/serve.cjs` (port 4791, or `FFS_E2E_PORT`). `e2e/browser.cjs` refuses every `file:` address: `FILE_EXCEPTIONS` is now empty. They serve the Vite build in `dist/`. The one-file copy is gone.
- Chromium uses Playwright's full Chromium, or the Chrome named by `CHROME_PATH`. The headless shell hangs in first person.
- `e2e/compare-screenshots.mjs` uses `pixelmatch`. It allows 0.05 percent of pixels to differ, and 0.5 percent for first-person views.
- References come only from the Linux CI runner. On Windows and macOS the comparison is skipped.

## 13. Continuous integration

| Workflow | Runs on | What it does |
|---|---|---|
| `ci.yml` | Every push to `main` and every pull request | Runs `npm run check` (which includes knip), then `npm run check:imports`, `node scripts/check-build-repro.mjs`, `node scripts/check-syntax.mjs` and `npm run build:site`. |
| `e2e.yml` | Pull requests that change more than docs, or by hand | Runs the editor scripts in Chromium, Firefox and WebKit, with Chromium and WebKit in three shards each and Firefox in two. A gather job compares the Chromium screenshots once, and a separate `fp-ab` job compares first person with the commit in `scripts/fp-ab.baseline` (it skips while the file says `main`, as it does now). Five Bird's-eye jobs run its checks and compare its 16 pictures. It uploads the screenshots. |
| `pages.yml` | By hand only | Runs the unit tests and `npm run build:site`, then deploys `_site/` to GitHub Pages. |
| `security.yml` | Every pull request, or by hand | Scans the pull request's commits for committed secrets with gitleaks, and fails on a high or critical npm advisory. It also fails on an installed package whose licence is not allowed. |

Dependabot proposes weekly updates for npm packages and for GitHub Actions, each grouped into one pull request. Its npm updates were paused while the modernization run changed the build, and resumed on 2026-12-21 after stage R1.6 (TypeScript).

## 14. The rules that constrain the code

These come from [AGENTS.md](../AGENTS.md). The right-hand column says what enforces each.

| Rule | Enforced by |
|---|---|
| No copyrighted or official D&D material. All art is drawn in code. | Review. |
| Saves stay loadable. A shape change needs a version bump and a new migration. | Migration tests and the round-trip check. |
| Generators are deterministic, and an existing generator's number use does not change. | The fingerprints and `FROZEN_SHA256`. |
| Walls live on `n` and `w` edges only. | `canonical()` and the map sweep. |
| Every edit is an op through the history. | Review. |
| Every object has a 2D icon and, unless it lies flat, a first-person picture. | The self-check and `npm test`. |
| Browser calls go through `src/platform/`. | `npm run check:deps` (the platform guard). |
| The editor stays under its size budget. | `npm run check:size` (the Vite bundle). |
| Normal first person stays pixel-identical. | `npm run fp-ab`. |
| New content does not change existing maps. | `npm run gen-ab` and the fingerprints. |

Three conventions protect byte-level checks.

- **Line endings are LF**, set in `.gitattributes`. The build-determinism check and the proof tools compare bytes.
- **No formatter or linter rewrites the moved editor files.** `npm run check:move` compared each moved file with its old text byte for byte, read from git at the freeze commit (the `legacy` folder was deleted in R1.5 S6), and its `--moved` mode proves that a split kept every line. The plain form needs a baseline that still has `legacy/`, so a new split uses `node scripts/check-move.mjs --moved <old file> <new file>...`.
- **New content rows go in marked blocks.** Each parallel work lane appends above its own end marker, so lanes merge without conflicts.

## 15. Names kept from the working name

The project was built as Gridwalk. These names stay on purpose, because renaming them would break something.

| Name | Why it stays |
|---|---|
| `gridwalk.*` storage keys | Renaming would orphan saved maps and preferences. |
| The default seed `"gridwalk"` | Renaming would change every default map. |
| `window.Gridwalk` | The browser scripts reach the editor through it. (`window.__gridwalk3d` belonged to the React app and went with it.) |
| `gridwalk-core.js` | Deleted in R1.6 T11. Scripts and documents now name `src/core/index.ts` or the module itself. |

## 16. Known weak spots

| Weak spot | Confidence | Detail |
|---|---|---|
| Four editor import cycles | High | Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO. The names are used only when a function runs. `npm run check:deps` allows exactly these and fails any other cycle. |
| First person runs on the main thread | High | `fp-render.ts` and `fp-shared.ts` are written to run in a Web Worker, and `check:deps` enforces it, but no worker exists yet. |
| The platform guard has blind spots | Medium | It cannot see a browser feature reached through a string, or one it does not list (see "The guard" in the platform layer section). |
| The editor shows no version | Medium | `RELEASING.md` says so. The build injects the version as `__APP_VERSION__`, but no screen shows it. |
| An unused turn key | High | In Walk, Q turns left. The code reads a matching right-turn flag, `e_turn`, that nothing sets. |
| No hands-on trial of agents' changes | High | The owner has tried and used the editor quite a bit (2026-12-19). A change an agent makes is checked by scripts only, until the owner tries it. Local Chromium runs use the PC's graphics card unless a script or `FFS_E2E_SOFTWARE=1` asks for software drawing. |
| Painted is slower than Tactical | Low | `HISTORY.md` records about 26 ms against 11 ms for a full repaint. The figure is old. |

## 17. What is proposed, and not approved

Run 1 of [the modernization plan](plans/2026-12-13-modernization-run.md) is done: the editor is typed modules in a Vite project, the React app is gone, and Bird's-eye runs on three.js from npm. The plan's section 1.7 replaced two rules in [AGENTS.md](../AGENTS.md): the rule that the editor gets no build step, and the wording of decision D4 (new features go into the editor first), because there is now one editor.

Two later pieces are proposals, and nothing in them is scheduled or approved. Run 3 would wrap the editor in a desktop app. The accounts plan (proposed) would add sign-in and cloud save behind switches. The only code that exists for either is the desktop adapter stub in `src/platform/desktop.ts`, which a build includes only when `FFS_TARGET=desktop` is set, and the platform contract that both adapters must pass.

## 18. What was checked, and what was not

**Checked on 2026-12-21 for this update (high confidence):**

- The list of files in the source table, on the tree at `712ca20`. Its line and byte counts were measured again on 2026-12-23 (see below).
- The versions in `package.json`, the scripts in it, `vite.config.ts`, `knip.json`, `size-budget.json` and the three workflows that existed at `712ca20` (`security.yml` was added later and is described from its own file).
- `npm test`: 774 tests in 32 files passed. `npm run build` and `node scripts/check-size.mjs` passed.

**Measured again on 2026-12-28 (high confidence):** the line and byte counts in the source table and in "Size and scale".

**Measured again on 2026-12-23 (high confidence):** the line and byte counts in the source table and in "Size and scale", with `wc`, on the tree that joins #329 and #330; the test count from `npm test`, the sizes from `npm run build` and `node scripts/check-size.mjs`, and the script count from `node e2e/run-suite.cjs --list`. The descriptions beside the counts were not re-read.

**Checked by reading the code or running it on 2026-12-14 (high confidence), and not re-read since:**

- The history engine, the editor's start-up, its state and redraw wiring, and the `Bus` events.
- The browser-test runner, the screenshot comparison settings and the site assembly.
- The first-person constants and public surface, the generator's number stream, and the storage keys.
- The Bird's-eye messages and its keys.

**Read by a helper agent and spot-checked (medium confidence):**

- The 2D draw order, the cache rules and the style differences.
- How a first-person frame is drawn, and how light is baked.
- What each generator algorithm does, and the pipeline order.
- What each unit test file and each browser script covers.

**Not checked:**

- `npm run e2e`, `npm run fp-ab` and `npm run gen-ab` were not run for this document. `npm test` and `npm run check` were, and both passed.
- The contents of the icon, picture and texture tables were not read row by row.
- `scripts/backlog-page.mjs` and `scripts/create-issues.sh` were not read in full.
- The viewer's own tests in `prototypes/spike3d/test/` were not read.
- Nothing was tried by a person for this document; the owner has tried and used the editor quite a bit (2026-12-19), but a change an agent makes has not been tried by a person until the owner tries it.
