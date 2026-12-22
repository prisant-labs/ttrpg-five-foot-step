# Five Foot Step: technical architecture

**Snapshot:** `main` at commit `2eecc97`, read on 2026-12-14. That is release v0.5.1 plus the work listed under `[Unreleased]` in [CHANGELOG.md](../CHANGELOG.md). Stage R1.4 (core first, 2026-12-20) moved the four core files into `src/core/` as ES modules and deleted the one-file build, the generated core copy and `sync-core`. The build, core and command sections below were updated for it; the rest is still the snapshot, and R1.11 rewrites it in full.

This document says how Five Foot Step is built, for a reader who has not seen the code. The companion document, [FEATURES.md](FEATURES.md), says what it does.

## How to read this document

- **Part 1** is a summary that stands on its own.
- **Part 2** is the detailed breakdown, one section per part of the system.
- This document describes the code as it is. It does not repeat four documents that own their subjects. [SCHEMA.md](SCHEMA.md) owns the save format. [TESTING.md](TESTING.md) owns the test layers. [FIRST-PERSON.md](FIRST-PERSON.md) owns the first-person detail levels. [RELEASING.md](RELEASING.md) owns the release steps.
- The learning guide [Editor structure](learn/editor-structure/README.md) teaches the ideas behind this structure: modules, bundlers and load order. Its plan is superseded in part, and its header says how.
- Confidence marks: **high** means I read it in the code or ran it. **Medium** means a helper agent read it and I spot-checked it. The last section lists both.

---

# Part 1. Summary

Five Foot Step is two apps and one viewer that share one save format.

- The **phase 1 editor** is the product. It is ES modules in `src/core/` and `src/editor/` that Vite builds into `dist/`: an `index.html` and its JavaScript in `assets/` (the editor's own file, and `platform-*.js`, the platform layer it shares with the Bird's-eye page, since R1.7 L1). It has no dependencies at run time beyond those files, and makes no network requests. (The one-file build was retired in R1.4 C1, the owner's OD-12 answer on 2026-12-19.)
- The **React phase 2 app** was retired in R1.3 F4. The core modules, their types and `nav.ts` stay in `src/`.
- The **Bird's-eye viewer** is a separate three.js page. The editor shows it in a frame on the website.

All three read the same map: one plain JSON object with no renderer in it. Four of the nine phase 1 files hold the data logic and touch no page elements. Those four are ES modules in `src/core/`, which the editor and the unit tests import.

## The shape of the system

```mermaid
flowchart TB
    editor["<b>src/editor/</b><br/>five editor modules<br/>and the page entry"]
    core["<b>src/core/</b><br/>model, library, history and<br/>generators modules"]
    tests["<b>tests/</b><br/>Vitest"]
    src["<b>src/</b><br/>core types and nav.ts"]
    dist["<b>dist/</b><br/>the phase 1 editor,<br/>built by Vite"]
    protos["<b>prototypes/</b><br/>Bird's-eye viewer<br/>and Style Lab"]
    site["<b>_site/</b><br/>the website"]

    editor -- "vite build<br/>bundles them" --> dist
    core -- "imported by<br/>the editor modules" --> dist
    core --> tests
    core --> src
    dist -- "build-site" --> site
    protos -- "build-site" --> site
```

The website puts each part at its own address:

| Address | What it serves |
|---|---|
| `/` | The phase 1 editor |
| `/next/` | A short page that sends visitors to the editor. The phase 2 app is not published |
| `/birdseye/` | The Bird's-eye viewer, built by Vite from `src/birdseye/`, with three.js 0.187 inside its script |
| `/prototypes/spike3d/` | A redirect to `/birdseye/` that keeps the query string |
| `/prototypes/style-lab/` | The Style Lab |

## How an edit flows through the phase 1 editor

```mermaid
flowchart TB
    pointer(["Pointer on the map"])
    panel(["Panel, menu or shortcut"])
    door(["Opening a door in Walk"])
    ui["UI (07)"]
    editor["Editor (03)"]
    history["History (02)"]
    map[("The map<br/>a plain object")]
    listener["The Editor's listener<br/>marks what to repaint"]
    changed["Editor.changed()"]
    render["Render2D (04)<br/>repaints the marked part,<br/>then draws the overlay"]
    ray["Raycaster (05)<br/>reloads the walked level<br/>if the op touched it"]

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
| Floor next to empty space counts as a wall. | Caves, hulls and cliffs need no drawn walls. | Every view must apply the same rule. |
| Every edit is a before-and-after op. | Undo, redo and both renderers use one log. | UI code must never change the map directly. |
| The save format holds no renderer data. | The same file drives 2D, first person and 3D. | Each view rebuilds its own drawing data from the map. |
| Content is data. | A floor, object, setting or prebuilt is a table row, and adding one does not change the save format. | Several tables must stay in step. Tests and the self-check enforce that. |
| Generators use one seeded number stream. | The same seed gives a byte-identical map on any machine. | Changing how a generator draws numbers changes old maps, so it is frozen by a test. |
| First person is a software raycaster. | It runs wherever a canvas does and needs no graphics card. | Objects are flat pictures, and one level shows at a time. |
| Phase 1 is one file with no dependencies. Superseded by OD-12 (owner, 2026-12-19): the editor is now a static folder, `index.html` plus `assets/`, served over HTTP. | It could be opened from disk and emailed. That no longer works, because the page loads its script as a module. | The source has no modules, so nothing declares what depends on what. |
| Phase 2 wraps the phase 1 core. | Behaviour was identical on day one. | A generated copy must be kept in sync, and CI checks it. |

The reasons come from [HISTORY.md](HISTORY.md).

## Technology

| Part | Technology | Version in `package.json` |
|---|---|---|
| Phase 1 editor | Plain JavaScript, Canvas 2D, Web Audio. No libraries. | Not applicable |
| Bird's-eye on the current three.js | three | `^0.187.0` |
| Build | Vite, TypeScript, a shell script | `^8.4.1`, `^7.1.2` |
| Unit tests | Vitest, fast-check | `^5.1.2`, `^4.11.0` |
| Browser tests | Playwright, pixelmatch, pngjs | `^1.65.2`, `^8.0.0`, `^7.0.0` |
| Runtime for tools | Node 22 (`.nvmrc`); `engines` allows 20.19 or later | Not applicable |
| License | AGPL-3.0-or-later | Not applicable |

## Three version numbers

| Number | Where | Value | Changes when |
|---|---|---|---|
| App version | `package.json` | 0.5.1 | A release is cut. |
| `SCHEMA_VERSION` | `src/core/model.ts` | 2 | The shape of saved data changes. |
| `GENERATOR_VERSION` | `src/core/generators.ts` | 2 | An existing seed is meant to give a different map. |

The editor does not display its version yet.

## Size and scale on 2026-12-14

| Measure | Value |
|---|---|
| Phase 1 source | 9,861 lines in ten files |
| Built editor | 843,448 bytes, against a budget of 1,500,000 |
| Phase 2 hand-written source | About 700 lines in ten files |
| Generated core | 2,394 lines |
| Bird's-eye viewer | 1,696 lines in one file |
| Unit tests | 238 tests in 16 files, all passing |
| Browser scripts | 20 for phase 1, 1 for phase 2 |
| Compared screenshots | 18 |

## The main weaknesses

- The phase 1 source is one shared scope. Any file can use any name from any other file, and no tool checks it.
- The shared core exists twice: the four source files, and a generated copy.
- Bird's-eye is a shipped feature that lives in `prototypes/`, outside `npm run check`.
- The owner has tried and used the editor quite a bit (2026-12-19), but a change an agent makes has not been tried by a person until the owner tries it.

Section 16 lists these in full. Section 17 describes a proposed plan that would change the first three.

---

# Part 2. Detailed breakdown

## 1. Repository map

| Path | What it holds |
|---|---|
| `src/core/` | The four core modules, `index.ts` (their re-exports, with `types.ts` and `nav.ts`), `types.ts` (the shared types) and `nav.ts`. |
| `src/platform/` | The platform interface (`types.ts`), the start-up link router (`startup-link.ts`), the web adapter (`web-storage.ts`, `web-files.ts`, `web-links.ts`, `web-misc.ts`), the desktop stub (`desktop.ts`) and `index.ts`, which picks one at build time, stage R1.7. See [The platform layer](#the-platform-layer-stage-r17). |
| `tests/` | Vitest unit tests, with pinned fingerprints, the map sweep and the frozen content list. |
| `e2e/` | Playwright scripts, and `reference/` screenshots. |
| `scripts/` | Build, sync, site assembly and comparison helpers. |
| `prototypes/spike3d/` | `index.html`, the redirect to `/birdseye/` that the editor still opens, and three fixture scripts in `test/` that the Bird's-eye checks run (`make-creatures.cjs`, `make-every-object.cjs`, `make-photo.cjs`). The vendored three.js r128 and the folder's own `package.json` were deleted in R1.8 BE4. |
| `prototypes/style-lab/` | The Style Lab, one self-contained page. |
| `tests/fixtures/maps/` | The sample maps as JSON, read by `tests/core.test.ts`. |
| `docs/` | Reference documents, plans, research and learning guides. |
| `.github/workflows/` | `ci.yml`, `e2e.yml` and `pages.yml`. |
| `_local/` | Gitignored working notes. Never committed. |
| `dist/`, `_site/` | Build output. Gitignored. |

### The phase 1 source files

The page shell is `index.html` at the repository root. The nine sections run in the order below, and every one is a module: four in `src/core/`, and five in `src/editor/` (`03-editor.js` became `src/editor/editor.ts`, `04-render2d.js` became `render2d.ts`, `05-raycaster.js` became `raycaster.ts`, `07-ui.js` became `ui.ts`, and `08-io.js` became `io.ts`; R1.6 later renamed `editor.js` to `editor.ts` and converted each file to TypeScript). The `legacy/` folder is gone (deleted in R1.5 S6). The page loads `src/editor/main.ts`, which holds the last lines of the old `08-io.js` and runs after every module. The bodies run in the order Render2D, Raycaster, Editor, UI, IO, then `main.ts`. Line and byte counts of the five rows in `src/editor/` were measured with `wc -lc` on 2026-12-20, at the commit of the pull request that moved the last of them (R1.5 S5), so each of those rows counts the file as it is now, including its import lines and its export line. The other rows (the four core files) are from 2026-12-14, before their move. The first column names each file as it is today, with its old section name in brackets, and the numbers are the old sections as measured on those dates, not the TypeScript files as they are now. `head.html` and `foot.html` no longer exist (their content is in `index.html`).

| File | Lines | Bytes | Public object | Role |
|---|---|---|---|---|
| `head.html` | 650 | 59,035 | None | The page's HTML and CSS, and the opening of the script wrapper. |
| `src/core/model.ts` (was `01-model.js`) | 1,178 | 93,431 | Top-level names, and `Model` | Schema, floors, settings, catalog, edges, sight, migration. |
| `src/core/library.ts` (was `01b-library.js`) | 154 | 18,630 | `Library` | Prebuilt rooms and scenes, and their recipe language. |
| `src/core/history.ts` (was `02-history.js`) | 109 | 4,441 | `createHistory`, `History` | Undo and redo as ops. |
| `src/editor/editor.ts` (was `03-editor.js`) | 965 | 58,593 | `Bus`, `Editor`, `TOOLS` | Editor state, tools, pointer input, selection, clipboard, levels. |
| `src/editor/render2d.ts` (was `04-render2d.js`) | 2,361 | 210,052 | `Render2D` | Canvas 2D drawing: icons, floor patterns, four styles, creature figures. |
| `src/editor/raycaster.ts` (was `05-raycaster.js`) | 1,352 | 111,951 | `Raycaster` | First person: textures, doors, hazards, sound, movement. Counted on 2026-12-21, after R1.9 X4 took the billboard sprites out. |
| `src/editor/sprites.ts` (R1.9 X4) | 428 | 40,925 | `SPRITES`, `pg` | The billboard sprites: the sprite colours `K`, the shading helpers, one drawing function per object type (with the `#96` and `#46` lane blocks), and the creature loop. It imports only `src/core/`, `fp-shared.ts`, `render2d.ts` and types, and touches no `document` or `window`. |
| `src/editor/fp-render.ts` (R1.9 X7) | 214 | 17,826 | `render`, `P`, `W`, `H` and the setters | `render()`, the door-animation and light helpers it calls, and the state they own. It imports only `src/core/`, `fp-shared.ts` and `render2d.ts`, and touches no `document` or `window`. |
| `src/editor/fp-shared.ts` (R1.9 X7) | 50 | 5,429 | Types and constants | The types (`Tex`, `TexSet`, `Prepared`, `Anim` and others) and constants (`T`, `WALL_H`, the edge codes, `DOOR_MS`, `RIPPLE_N` and others) that `raycaster.ts` and `fp-render.ts` share. Same import limits as `fp-render.ts`. |
| `src/core/generators.ts` (was `06-generators.js`) | 946 | 91,489 | `Generators` | Seeded generators, sample maps, share links. |
| `src/editor/ui.ts` (was `07-ui.js`) | 1,950 | 161,130 | `UI` | Panels, dialogs, menus, shortcuts, the Bird's-eye bridge. |
| `src/editor/io.ts` (was `08-io.js`) | 739 | 48,832 | `IO`, `start()` | Save, load, export, autosave, standees, self-check, start-up. Its last lines (the `window.Gridwalk` assignment and the block that calls `start`) moved unchanged into `src/editor/main.ts`, and the `})();` that closed the old wrapper function was dropped. |
| `foot.html` | 3 | 26 | None | The closing `</script>`, `</body>` and `</html>`. Counted on 2026-12-19. |

The four **core files** are `src/core/model.ts` (was `01-model.js`), `library.ts` (`01b-library.js`), `history.ts` (`02-history.js`) and `generators.ts` (`06-generators.js`). They touch no page elements, which is why they can run outside a browser.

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
3. **Floor next to empty space counts as a wall** for sight, movement and 3D.
4. **Connectors link both ways** through `props.linkedLevelId` and `props.linkedObjectId`.
5. **The saved shape is canonical.** `canonical()` fixes the key order and sorts edges, so save, load, save gives the same bytes.
6. **Unknown ids are kept.** An unknown floor or object type survives a load, and renderers draw a placeholder.

Setting data, catalog data and prebuilts are not stored in a map. A map stores ids, and the tables give them meaning.

## 3. The shared core

### `src/core/model.ts` (was `01-model.js`)

It declares its names at the top level of the shared scope, and also gathers them in a `Model` object.

| Group | Names |
|---|---|
| Constants | `SCHEMA_VERSION`, `GRID_FEET` (5), `DEFAULT_SIZE` (30), `MAX_SIZE` (200) |
| Content tables | `TERRAINS`, `SETTINGS`, `SETTING_GROUPS`, `CATALOG` (their rows live in `src/core/tables/terrains.ts`, `settings.ts` and `catalog.ts`, which `model.ts` imports and re-exports), `CATEGORIES`, and the `_BY_ID` lookups |
| Edge vocabulary | `DOOR_VARIANTS`, `WINDOW_VARIANTS`, `DOOR_STATES`, `COUNTERPART` (connector pairs) |
| Makers | `makeMap`, `makeLevel`, `makeCell`, `makeObject`, `makeEdge` |
| Queries | `getCell`, `getEdge`, `nearestEdge`, `objectAt`, `effSize`, `objectLayer`, `levelBelow`, `locateObject` |
| Sight and movement | `edgeBlocksSight`, `edgeBlocksMove`, `castRay` |
| Tools' data logic | `measureSquares`, `measureFeet`, `radiusCells`, `eraseTargets`, `eraseTargetAt`, `creatureLabel` |
| Save and load | `canonical`, `serialize`, `migrate`, `MIGRATIONS`, `roundTripOk` |
| Player copy | `playerView` |
| Light | `flicker`, a deterministic function with no clock and no random source |

Points worth knowing:

- **`TERRAINS` is append-only.** The first-person renderer seeds each floor texture by its position in the table.
- **A setting starts from another setting.** `add(id, name, blurb, group, from, overrides)` copies its `kin` and overrides what differs.
- **`canonical()` defines the one saved shape.** It fills defaults, drops invalid entries, clamps sizes and sorts edges. It keeps `props` keys it does not know.
- **`migrate()` upgrades one version at a time** through `MIGRATIONS[n]`, then runs `canonical()`. It refuses a file that is not a map, and a save from a newer schema.
- **The erase and measure functions are pure.** They report what to remove or how far, and never change the level.
- **`playerView()` returns a copy.** It drops `dmOnly` objects, creatures unless asked, labels and notes, and turns secret doors into walls.

### `src/core/library.ts` (was `01b-library.js`)

A prebuilt is one line of a small recipe language. Steps are separated by `;`.

```
F x0 y0 x1 y1 terrain     fill floor
W x0 y0 x1 y1             walls round a rectangle
D x y side [variant]      a door
typeId x y [rot] [words]  an object
```

`Library.get(id, rot, ground)` parses and turns a recipe, and caches the result. `Library.validate()` reports an object off the floor, two standing objects in one square, a connector inside a prebuilt, or an edge outside it.

### `src/core/history.ts` (was `02-history.js`)

`createHistory()` returns the undo engine. The phase 1 editor uses one shared instance, `History`.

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

Ops are plain JSON. That is why the same log can drive a second renderer, and could later be sent over a network.

### `src/core/generators.ts` (was `06-generators.js`)

Section 7 covers it.

## 4. The phase 1 editor

### The build

`npm run build` makes the editor with Vite into `dist/`: an `index.html` and its JavaScript in `assets/`, with relative paths. Since R1.7 L1 that is two files: the editor's own (`index-*.js`) and a small shared chunk (`platform-*.js`, about 3 KB since R1.7 L2) that holds the platform layer, which the Bird's-eye page imports too. `index.html` preloads it with a `modulepreload` link. The page loads its script as a module, so it needs the website or a local server and does not open from disk (`file:`).

The editor modules import one another directly (R1.5 S6 deleted the plugin `scripts/vite-sections.mjs` and the re-export file `src/editor/entry.js` that stood between them). `src/editor/raycaster.ts`, `src/editor/io.ts` and `src/editor/ui.ts` import `Bus`, `Editor`, `TOOLS`, `IO` and `UI` from the module that defines each, and use them only when a function runs, never while the page loads. That makes four import cycles, which ES modules allow: Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO. `npm run check:deps` sees them and allows exactly them (see "Import rules" in `docs/TESTING.md`). The page loads `src/editor/main.ts` (R1.5 S3), which imports `./io` first. The header comment of `main.ts` states the full order: `io.ts` enters `render2d.ts`, then `ui.ts`; `ui.ts` enters `render2d.ts`, then `editor.ts`, `io.ts` and `raycaster.ts`; and `editor.ts` enters `render2d.ts` and `raycaster.ts` before its own body runs. The order of its import lines, and of the import lines of `src/editor/io.ts`, `src/editor/ui.ts` and `src/editor/editor.ts`, makes the module bodies run in the old order: Render2D, Raycaster, Editor, UI, IO, then the lines of `main.ts`. In `ui.ts` the `./editor` line comes before `./raycaster`, and `editor.ts` enters `./raycaster` before its own body runs. `tests/index-html.test.ts` checks that order. The old one-file build (`build-legacy.sh`, `head.html`, `foot.html`) was deleted in R1.4 C1. `npm run check:size` measures `dist/` against `size-budget.json`.

### One shared scope

Since R1.5 S5 no section is joined: every section is a module with its own scope, and a name reaches another module only through an `import`. The four core modules and the five modules of `src/editor/` each end with one `export { ... }` line. The sections were one shared scope until then, and the five modules still import one another in four cycles (Editor and Raycaster, Editor and UI, UI and IO, Raycaster and IO) for names they use only when a function runs.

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

1. It calls `UI.init()`, `Editor.init(canvas)` and `IO.init()`.
2. If the address carries a share link, it decodes the link and generates that map.
3. Otherwise, if a hosted viewer handed over a working map, it restores that map.
4. Otherwise it makes a blank dungeon map and opens the Pick a setting dialog.
5. It listens for a share link arriving later as a hash change.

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

`Editor` emits seven events on `Bus`: `change`, `hover`, `map`, `mode`, `selection`, `tool` and `view`. `UI` listens to all seven. `IO` listens to `change`, to schedule the autosave.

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

### Styles

A style is a view setting chosen by `scene.styleId`. `STYLES` holds `tactical`, `parchment` and `painted`. Every drawing helper reads a small set of pen variables that `usePen()` sets from the style and the setting's palette.

- **Tactical** draws flat colours, a device-pixel grid, feathered shadows and additive light pools.
- **Parchment** draws a paper tile, wobbled double-stroked ink, a dashed grid and cross-hatching. It draws no darkness.
- **Painted** draws generated 256-pixel textures, blurred shadows, and a darkness layer that lights cut holes in.

### Icons and the shading kit

- `ICONS` maps an icon name to a function that draws inside the object's footprint. Every icon is drawn in code.
- The **shading kit** is a set of shared helpers that shade a shape as if lit from the top left. `KIT_ICONS` lists the objects drawn with it.
- **The kit cache.** Each kit icon's look is drawn once into a small canvas and copied from there. The cache keeps up to 12,000,000 pixels.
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
4. **Objects** as flat pictures that face the viewer, sorted far to near. Each pixel is tested against the wall depth.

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

Floor next to empty space gets a wall code where no edge was drawn.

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

- Light is baked into a grid finer than the squares. Each light samples the squares in its radius, and a `castRay` rejects samples behind a wall.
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

`build()` runs four steps in order.

1. **The algorithm.** A setting names one of nine in `generator.algo`, with parameters in `generator.params`.
2. **`applyOptions`.** It applies the Objects and Hazards choices to the finished layout. At Normal for both, it returns without drawing a number.
3. **`ensureAllConnectors`.** Sample maps only.
4. **`repair`.** It changes a map only when the map breaks a rule: a missing level, a missing player start, or an object off the floor.

Step 2's early return is why seeds from before the options existed still give their old maps. Step 4 runs after every random draw, for the same reason.

The algorithms are `bsp_rooms`, `cellular_caves`, `roads_and_lots`, `districts_grid`, `noise_clearings`, `hull_template`, `wilds`, `tower` and `arena`. [FEATURES.md](FEATURES.md) section 10 says what each builds.

A shared `builder` wraps one level while it is drawn. It offers `fill`, `put`, `scatter`, `stamp` for prebuilts, and `reserve` so two features do not overlap. `connect()` places a linked pair of connectors on two levels.

### Share links

A link carries the generator's inputs, never the map.

```
v=2&s=dungeon&seed=old%20keep&w=30&h=30&l=1&d=normal&z=normal
```

| Function | What it does |
|---|---|
| `encodeLink(params)` | Returns the text, or `null` when a value is out of range. |
| `decodeLink(text)` | Returns the params and whether the version matches, or a plain-language reason. |
| `mapFromLink(params)` | Generates the map. |
| `recoverLink(map)` | Searches for params that reproduce an existing map. |
| `linkReproduces(params, map)` | Checks a regenerated map against the given one. |

`decodeLink` ignores unknown keys, so an older build can read a newer link. It fails on a duplicate key, a missing key or bad encoding.

`GENERATOR_VERSION` rides in every link as `v`. Bump it only when an existing seed is meant to give a different map.

## 8. Saving, storage and the hosted viewer (`src/editor/io.ts`, `src/editor/ui.ts`)

- **Save** writes `JSON.stringify(serialize(map))` and then checks the round trip. It tries a hosted viewer's download route, then a browser download, then a dialog with the text to copy.
- **Autosave** writes to `localStorage` under `gridwalk.autosave.v1`, 900 milliseconds after the last change. It is restored only on request.
- **Preferences** go through one small `store` helper that prefixes keys with `gridwalk.` and stores JSON. Every storage call is wrapped, so a browser that blocks storage still works.
- **A hosted viewer.** The code checks for `window.claude` and `window.claude.hot`. When present, they provide downloads and carry the working map across a republish.
- **The self-check** runs 13 checks inside the page against the real tables and renderers.

[FEATURES.md](FEATURES.md) section 14 lists every storage key.

### The platform layer (stage R1.7)

Stage R1.7 (platform layer) gathers every place where the editor reaches the browser behind one interface, `Platform` in [src/platform/types.ts](../src/platform/types.ts). A web adapter will hold today's code, moved, and a desktop adapter can follow in Run 3 (the desktop app, not approved yet) without another change to the editor. The plan is section 2.2 and stage R1.7 of [the modernization plan](plans/2026-12-13-modernization-run.md).

**Where it stands.** Stage R1.7 is done: L0 to L4 are in. L0 added the interface, the start-up link router ([src/platform/startup-link.ts](../src/platform/startup-link.ts)) and the contract tests. L1 (done) moved the preferences, the autosave slot and the Bird's-eye hand-over slot behind the interface: the editor (`ui.ts`, `io.ts`) and the Bird's-eye page (`effects.ts`, `ink.ts`, `materials.ts`, `standees.ts`) now call `platform.prefs`, `platform.autosave` and `platform.birdseye.handoff` from [src/platform/index.ts](../src/platform/index.ts), which exports the web adapter's storage part ([src/platform/web-storage.ts](../src/platform/web-storage.ts)). That part reaches `window.localStorage` inside each call, never at import, so a browser with storage blocked still loads the page, and it reports a change from another window only for `localStorage`. L2 (done) moved Open, Save, the PNG export and drag and drop behind `platform.files`, in the editor (`io.ts`) and in the Bird's-eye page (`interface.ts` for its Open button and its drop, `photo.ts` for the handout photo). The web adapter's files part ([src/platform/web-files.ts](../src/platform/web-files.ts)) holds today's code, moved: the hidden file input (the page's own `#fileInput` or `#file`, or one it makes), the download link and its object address, the hosted viewer's `window.claude` download route (still dormant outside a hosted viewer, and looked up when the editor starts watching for drops, as `IO.init` did), the file reader, and the drop listeners. `save()` and `open()` start the download and the picker before they return and never reject. The web adapter remembers no place, so it returns no handles, and `takeHeld()` always gives `null` (a file held for `start()` is a desktop idea). The editor keeps the handle of the open map in `io.ts` (`mapHandle`, dropped on the `map` event, used by `save()` only while that map is open), takes a held file in `start()` right after the start-up link (the link wins), registers `watchArrivals` after that, and skips `markClean`, the notice and the autosave when another map replaced the saved one while `save()` waited. All of that is dormant on the web, and the Bird's-eye page's drop zone is the whole window: an id the page does not have (the page passes `"window"`) means `window`. The editor has no Save As yet, so nothing passes `saveAs`. L3 (done) completed the web adapter: it implements every member of `Platform` except the optional `library` and `signIn`, and `src/platform/index.ts` exports it as one object typed `Platform`. Two new files hold it. [src/platform/web-links.ts](../src/platform/web-links.ts) holds the start-up link (`location.hash` and `hashchange`, `createWebStartupLink()` for the tests), the share address (the logic of the old `shareBase()`, moved) and outside links (a new tab with its opener cleared, `false` for anything that is not an http or https address or that a pop-up blocker refuses). [src/platform/web-misc.ts](../src/platform/web-misc.ts) holds the clipboard (a missing or refused clipboard is a rejected promise, never a throw), the Bird's-eye window (`openWindow` is `window.open`, `canOpenViewer` is false for a `file:` page), the pointer-lock flag (true when `HTMLElement.prototype.requestPointerLock` exists, read when Walk asks, never at import) and the app facts (the version comes from `package.json` through a Vite `define` named `__APP_VERSION__` set in `vite.config.ts`, with `0.0.0` for a bundle made without it; `online` follows `navigator.onLine` and the window's `online` and `offline` events). The editor now calls `platform.clipboard.writeText` (Copy JSON, Copy link, Ctrl+C: each write still starts inside the click or the key, with no await first), `platform.share.base()`, `platform.birdseye.canOpenViewer()` and `openWindow()`, and the start-up link: `start()` reads `startupLink.pending()`, decodes the link with the same reasons as before (through `routeStartupLink`, with the map's keys as the one claimant), calls `take()`, and calls `take()` again, a no-op, just before it registers `onArrive`; a link pasted into the open tab reaches `onArrive`, is decoded, and the address is cleared with `clear()`. With no optional part, an unclaimed link is taken at once, so "Could not open that link" appears as before. Walk's `requestLock` and the Bird's-eye page's Walk (`input.ts`, `walk.ts`) ask `platform.pointerLock.supported` before they try; the calls themselves stay on the canvas. The Bird's-eye page reads the hand-over with `platform.birdseye.handoff.read()`. The web page's start-up link part begins on the first call to it, which is `start()`: a page that never asks cannot hear a pasted link. Nothing calls `links.openExternal` yet (no place in the editor or the Bird's-eye page opens a page outside the app), and nothing calls `app.version`, `app.target`, `app.online` or `onOnlineChange`. These stay where they are, direct, because no row of the interface covers them: the Bird's-eye page's view parameters on `location.search`, the messages between the editor and its frame, `window.claude.hot` (the hosted viewer's live reload, in `io.ts` and `main.ts`), `URL.createObjectURL` for the print sheet's picture preview, and `window.claude` where only the web adapter's files part needs it. L4 (done) added three things. First, the guard (below). Second, the desktop stub, [src/platform/desktop.ts](../src/platform/desktop.ts): it implements all of `Platform` with `target` `"desktop"` for the desktop app of Run 3 (not approved), and has no host behind it. Where a host would answer it says what the interface allows for "not available": a save resolves `unavailable` with `no-route`, `openWindow` and `openExternal` give `false`, the clipboard write rejects, and preferences, the autosave slot and the hand-over slot keep their text in memory. It touches no browser API, and its version string carries the marker `ffs-desktop-stub`, which the bundle search looks for. Third, the build-time choice in `src/platform/index.ts`: `__FFS_TARGET__` is a value Vite replaces while it builds, set by `vite.config.ts` from the environment variable `FFS_TARGET` (`desktop`, or `web` when unset), and the test against it lets the bundler drop the other adapter and the file only that adapter imports. The web bundle is byte for byte the one from before L4, and a search of `dist/` for the marker finds nothing; `FFS_TARGET=desktop npx vite build --outDir <folder>` makes a bundle that has it.

| Member of `Platform` | Row of the capability table | Calls | On a failure |
|---|---|---|---|
| `prefs` | Preferences (`gridwalk.<name>`) | Synchronous, plus `onChangedElsewhere` (a key, or `null` for a clear) | A full disk throws `QuotaExceededError` inside the call |
| `autosave` | Autosave slot (`gridwalk.autosave.v1`) | Synchronous | The same |
| `birdseye.handoff` | Open Bird's-eye: the hand-over (`gridwalk.handoff3d`) | Synchronous, plus a "changed in another window" subscription | The same |
| `birdseye.openWindow` | Open Bird's-eye: the separate tab | Starts before it returns; gives a boolean | `false` for a pop-up blocker |
| `files.open`, `files.save`, `files.watchArrivals`, `files.takeHeld` | Open, Save, Export a PNG, drag and drop | Promises; the picker and the download start before the call returns; `takeHeld` is synchronous | `save` resolves `unavailable` with a reason |
| `clipboard.writeText` | Clipboard | Starts before it returns; gives a promise | The promise rejects; it never throws |
| `share.base` | Public address for share links | Synchronous | - |
| `startupLink` | Start-up link | `initial`, `clear`, `pending`, `take`, `onArrive` | - |
| `links.openExternal` | Open an outside link | Starts before it returns | `false` |
| `pointerLock.supported` | Pointer lock in Walk | A flag | - |
| `app` | App facts: version, target name, online state | Synchronous | - |
| `library?`, `signIn?` | The accounts plan (proposed): map library, sign-in | Promises; types only | No adapter implements them in Run 1 |

**The rules the interface keeps.**

- No browser type crosses it. Files cross as a name and text, pictures as PNG bytes in a `Uint8Array`, and the drop zone as an element id. `tests/platform-contract.test.ts` fails if `types.ts` names one.
- Preferences, the autosave slot and the hand-over are synchronous, and an adapter never swallows a failed write. The hand-over depends on it: it writes a padded copy to probe for space, falls back to a smaller copy when that throws, and shows "This map is too large to hand over directly" inside the click when the smaller copy throws too. Where today's editor ignores a failure (autosave and preferences), it keeps its own `try`/`catch`.
- Opening the Bird's-eye tab and writing to the clipboard begin inside the call, with no `await` first, because Safari refuses both otherwise. The interface holds the file picker and the download to the same rule: browsers refuse a file picker that starts after the click's activation has run out, and today's Save starts its download inside the click.
- Everything that waits on the person or the disk returns a promise. `files.save` resolves `saved`, `cancelled` or `unavailable` with one of three reasons, because the editor's copy-the-JSON dialog words each one differently.
- The hosted-viewer save route (`window.claude`) stays inside the web adapter, dormant. The share address keeps `shareBase()`'s exact logic on the web.
- A save knows which map it saves. `SaveRequest`, `OpenedFile` and a saved `SaveOutcome` carry an opaque `handle`. A save with no handle asks the person for a place (the web starts a download, which counts as asking). A save with a handle writes to the same place without asking, and `saveAs` asks again. A PNG save is never given a map handle and never returns one. The web adapter returns no handles, so it asks every time, as today. The editor drops the handle when New map, a link or a sample replaces the open map (L2's work), so "Save remembers the place; Save As asks again" cannot save one map over another. Two saves in flight each resolve with their own outcome.
- A file that arrives while no watcher exists ("Open with" on the desktop, before the page has loaded) is held, and `files.takeHeld()` gives it once, synchronously. It is never delivered to `arrive()`. `takeHeld` was chosen over delivering to the first watcher for two reasons. A delivery would reach the editor after `start()` had already chosen a map. And two watchers registered back to back could lose the file, because the second replaces the first before a delivery runs. `start()` takes the held file right after it decodes the start-up link and opens it like a link, and the link wins when both arrive (L2's work).
- A start-up link is routed by `routeStartupLink`, the one parser for both adapters. It gives the link to the first claimant that owns one of its keys, and it accepts a link whose keys nobody owns and reports them. An unclaimed link stays pending until something takes it: `startupLink.pending()` shows it and `take()` gives it once and takes it off the address, while `clear()` only takes it off the address. A part that loads later, such as share links in the accounts plan (proposed), takes it. With no optional part, as on the web today, the editor takes the link at start, shows "Could not open that link" and clears the address. A link that arrives while no `onArrive` handler exists is held, and the first handler gets it once. One handler at a time: a second replaces the first, as `watchArrivals` does.
- Preferences report a change made in another window: `prefs.onChangedElsewhere` gives the key, or `null` when the store was cleared. The Bird's-eye page needs it for Style and Reduce motion (below). The autosave slot and the hand-over slot do not reach it.

**Autosave on a full disk.** Section 2.2 of the plan says the editor shows a notice when `localStorage` is full. That holds for the Bird's-eye hand-over only. Autosave and the preferences show nothing: `autosave()` in `io.ts` (line 107) and the `store` helper in `ui.ts` catch the error and carry on, and the map stays marked unsaved. Acceptance criterion 7's notice therefore applies to the Bird's-eye hand-over, and nowhere else. The contract pins today's behaviour as it is. Showing a notice for autosave and preferences is a change of behaviour, tracked as issue #274 for the owner to decide, and not part of this stage.

**Who imports what.** `config/dependency-cruiser.cjs` holds three rules for the layer, and `npm run check:deps` (P7) runs them:

- `platform-is-a-leaf`: a file in `src/platform/` imports only other files in `src/platform/`. It imports no npm package and nothing from `src/core/`, `src/editor/` or `src/birdseye/`, so either adapter fits under any caller.
- `platform-adapters-private`: no file outside `src/platform/` imports an adapter (`web*` or `desktop*`). Callers import `index.ts` (from L4), `types.ts` or `startup-link.ts`, so the web bundle carries no desktop code.
- `core-not-to-platform`: `src/core/` never imports the layer. The core stays free of storage and windows, so generators stay deterministic and the tests reach it in Node.

`src/editor/` and `src/birdseye/` may import the layer, and so may the cloud code of the accounts plan (proposed).

**The guard.** `npm run check:deps` also runs oxlint, with `config/oxlintrc.platform.json`, over `src/` except `src/platform/`, and exits non-zero on any hit (stage R1.7 L4, rule 11 of the platform layer). It bans five bare globals (`localStorage`, `sessionStorage`, `FileReader`, `open`, `showOpenFilePicker`, with `no-restricted-globals`) and these members (with `no-restricted-properties`): `window.`, `globalThis.` and `self.` followed by `localStorage`, `sessionStorage` or `open`; `navigator.clipboard`; `onLine`; `location.hash`; `replaceState`; `pushState`; `.download` (a download link); and, so that `window.navigator.clipboard`, `window.location.hash` and `window.history.pushState` cannot hide behind `window`, the members `window.navigator`, `window.location` and `window.history`. Each hit names the file, the line and the rule, and the run ends with the list of `platform` members to use instead. What stays allowed outside `src/platform/`, because no row of the interface covers it: the Bird's-eye page's view parameters (`location.search`, `location.origin`, written as the bare global), the messages between the editor and its frame (`postMessage` and the `message` listeners), `window.claude.hot`, the pointer-lock calls on the canvas, and `URL.createObjectURL` for the print sheet's picture preview. Nothing in `src/` needed an inline disable comment. Two text scans add `addEventListener` with `hashchange`, `online` or `offline` as a string literal, and `setAttribute` with `"download"`, and the guard reads any `oxlint-disable` or `eslint-disable` comment that names `no-restricted-globals`, `no-restricted-properties` or no rule as a failure: it allows no exemption outside `src/platform/`. The members above are also banned on `self`, `globalThis` and (for `location`) `document`, and `FileReader` and `showOpenFilePicker` on `window`, `self` and `globalThis`. What it cannot see: a copy of the object (`const w = window; w.open()`, `const n = navigator; n.clipboard`), a name reached through a string or a variable, `top.` and `parent.` roots, `location.assign('#x')` and `location.href = '#x'`, and `.download` reached through a key rather than a member (an object literal with a `download` key is not flagged). It also flags `window.location.search`, a false positive: write the bare `location.search`. Review still matters. `tests/proof-tool-deps.test.ts` plants each banned use outside and inside `src/platform/`, and each allowed use.

**Decision: the Bird's-eye page goes through the platform layer.** The `localStorage` rule has no exemption for `src/birdseye/`. The page's storage, its file input and drop, its handout download and its pointer lock move behind the interface like the editor's. Decided at L0 on 2026-12-21, for four reasons:

1. The hand-over is one protocol with two ends. The editor writes `gridwalk.handoff3d`, and the page reads it. With both ends on `birdseye.handoff`, a desktop adapter that hands the map to a second app window changes one place, not two.
2. L4's guard also bans download links, and the page's handout photo (`src/birdseye/photo.ts`) saves through one. Exempting only `localStorage` would not let the page pass the guard. Exempting the whole folder would leave the handout photo to a download link inside a desktop web view, where downloads are not handled the way a browser handles them (medium confidence; Run 3's trial confirms it), and no check would notice.
3. Section 2.1 of the plan already lists the platform interface as an allowed import of `src/birdseye/`.
4. One rule with no exemption list is easier to keep than a rule with one.

The cost is small. The Bird's-eye bundle gains the parts of the web adapter it uses, and three pull requests each touch `src/birdseye/` as well as the editor:

- L1 moves the page's preference reads and writes: `gridwalk.style` and `gridwalk.reduceMotion` (`ink.ts`, `materials.ts`) and its own `gridwalk.b3d.<name>` switches (`effects.ts`, `materials.ts`). It also moves the page's two `storage` listeners onto `prefs.onChangedElsewhere`: `src/birdseye/ink.ts:20` (Style) and `src/birdseye/standees.ts:12` (Reduce motion), which apply a change at once while the page is open.
- L2 moves the page's own file input and drop (`interface.ts`) and the handout PNG download (`photo.ts`).
- L3 moves the hand-over read (`page.ts`) and gives Walk's pointer lock its flag (`input.ts`, `walk.ts`). It adds a contract check for the read end of the hand-over (see the questions below).

Two things stay where they are. The first is the page's view parameters on `location.search` (`?from=editor`, `?embed=`, `?levels=`, `?lift=`, `?ink=`, `?postfx=`): they are not a row of the capability table, and the guard does not cover them. The second is the messages between the editor and its embedded frame. They pass between two documents inside one page, and a desktop web view runs that the same way.

**Questions the desktop adapter must settle.** These came out of the L0 challenge and the check of it. They need no change to the interface now. Run 3 (the desktop app, not approved yet) must answer each before its adapter claims to pass the contract.

- **The read end of the Bird's-eye hand-over (A9, low).** The contract pins only the editor's write end: `birdseye.handoff.write` and its full-disk throw. Nothing checks that the window `openWindow` opens can read the hand-over slot. `src/birdseye/page.ts:17` reads the slot once at load and turns any failure into `null` with no notice. A desktop second window that cannot see the first window's storage would show an empty viewer, and no test would say why. L3 moved the read onto `birdseye.handoff` and added the contract check `birdseye.handoff-read`; the web rig opens a real same-origin window (about:blank, which takes the opener's origin) and reads the slot from it, in each browser. That proves the web end only. The desktop adapter must pass the same check with its own second window.
- **A refusal that arrives late (A10, low).** `openWindow()` and `openExternal()` report a refusal at once, as a boolean. A desktop shell opens windows and the system browser through asynchronous messages, so its adapter may not know of a refusal until after the method has returned. The adapter must choose between returning `true` and reporting a late failure some other way, or doing a synchronous check first. The editor's "blocked the new tab" notice depends on the boolean arriving inside the click.
- **Silent storage failures (issue #274).** Autosave and the preference helper fail without a notice when storage is full. R1.7 pins today's behaviour, and the change is issue #274. A desktop adapter whose storage can also fail (a locked app-data folder) inherits whatever #274 decides.

## 9. The Bird's-eye bridge

The Bird's-eye viewer is `birdseye/index.html`, a second Vite page whose script is built from the modules in `src/birdseye/` and imports three.js 0.187 (`three`). The 21 modules are TypeScript since R1.8 BE3: `src/birdseye/types.ts` holds the shared types, most parameters of the lifted code are typed `Loose` (an alias of `any`), and with the types stripped each file is the same program as before (`npm run check:types-only`). It makes no outside request.

The page has an add-on seam, `src/birdseye/postfx.ts`, for three.js's post-processing passes. It is off by default: the frame loop makes the plain `renderer.render(scene, camera)` call, no `EffectComposer` exists, and nothing extra is downloaded. Turned on, the scene is drawn through an `EffectComposer` with a `RenderPass` and an `OutputPass`, loaded by a dynamic `import()` of `three/addons/postprocessing/` the first time, which Vite builds as separate chunks in `dist/assets/`. Turn it on with `Spike.postfx.set(true)` in a test or with `?postfx=1` on the page's address; it is never map data and never saved in localStorage. The Parchment ink pass and Photo mode draw without it. The `RenderPass` goes through `renderer.render`, so the page's `shadowMap.render` override runs inside it unchanged. With the seam on, `renderer.info.render` describes only the composer's last draw, so the on-screen draw and triangle counts are not meaningful then. `prototypes/spike3d/index.html` is a redirect to it that keeps the query string, and the editor still opens that address.

### Handing over the map

1. The editor writes the map to `localStorage["gridwalk.handoff3d"]` as `{ at?, level, json, creatures?, player? }`. The optional `player` string is the map serialized with each level passed through `playerView` with creatures off. The editor checks the write with space for the next autosave and 512 Ki spare characters. If it will not fit, `player: null` tells the viewer to suggest Export. The editor first checks the ordinary hand-over fits, then writes the marker without a timestamp to leave room for a pending autosave. Editing or replacing the map retires the stored copy before autosave. An open viewer retains its snapshot.
2. It adds a frame over the map area, pointed at `prototypes/spike3d/?from=editor&embed=1`.
3. The viewer takes one snapshot, validates the Player copy’s level IDs in order, and builds the DM scene. On the first photo it builds the Player copy through the same level builder. It swaps in the player world for one drawing frame, copies the canvas and restores the DM world. A later map load disposes of the photo world’s instance buffers, private geometry, materials and baked light textures while preserving the shared scene resources.

This needs both pages on one origin. From a `file:` page the editor refuses and says why.

The address may also carry `levels=side`, and `lift=ox,oy,zoom` so the viewer can rise out of the plan.

### Messages

Both sides accept a message only from their own origin.

| Direction | Message | Meaning |
|---|---|---|
| Editor to viewer | `gridwalk:levels` | Stacked or side by side. |
| Editor to viewer | `gridwalk:level` | Which level the cutaway shows. |
| Editor to viewer | `gridwalk:key` | The L key, when the editor holds the keyboard. |
| Editor to viewer | `gridwalk:leave` | Play the closing motion. |
| Editor to viewer | `gridwalk:fly` | Toggle the flight over the current level. |
| Editor to viewer | `gridwalk:photo` | Request a PNG of this level’s Player copy. |
| Editor to viewer | `gridwalk:stop` | Stop the flight at its current pose. The lift keeps its usual behaviour. |
| Viewer to editor | `ffs-close-3d` | Esc was pressed while not walking. |

The viewer does not see edits. It shows the map as it was at the last Refresh.

The viewer shares the editor's Reduce motion preference by reading the same storage key. It keeps its own three preferences under `gridwalk.b3d.`.

## 10. The shared core in `src/`

### How the core gets there

The four core files are TypeScript modules: `src/core/model.ts`, `library.ts`, `history.ts` and `generators.ts`. Each imports the names it needs from the others at its top and ends with one `export { ... }` line. `src/core/index.ts` re-exports the four modules, `types.ts` and `nav.ts`; the tests import it as `../src/core`.

- `src/core/types.ts` holds the TypeScript form of the schema v2 contract (the map, the ops and the table rows).
- A new name that the tests use needs only the core module's `export` line, because `index.ts` re-exports each module whole. A new name that only the editor modules use needs the core module's `export` line and an `import` line in the editor module that uses it (`tests/index-html.test.ts` checks that every name an editor module imports from `../core/` is on that export line).

### The views

The React store and the PixiJS and React Three Fiber views were deleted in R1.3 F4.

- **`nav.ts`** is the collision test, ported from the phase 1 raycaster as strict TypeScript.

### Configuration

Vite uses one plugin, `editorSections()`, and `base: "./"`. Relative paths let the build work under any subpath. TypeScript runs in strict mode and emits nothing: `npm run build` is `tsc --noEmit && vite build`.

## 11. Building and publishing

| Command | What it does |
|---|---|
| `npm run build` | Type-checks, then builds the phase 1 editor with Vite into `dist/`. |
| `npm run check` | Type-check, unit tests, the build, the size check and the import-rule check. Run before every commit. |
| `npm run build:site` | Runs the Vite build, then assembles `_site/`. |

`scripts/build-site.mjs` assembles `_site/` from the Vite build and a few copies. The editor becomes `index.html` and `assets/`, the Bird's-eye viewer becomes `birdseye/` (its script is in `assets/`, its sample maps in `birdseye/maps/`), and `next/` holds a short page that sends visitors to the editor. The Style Lab keeps its `prototypes/` path. `prototypes/spike3d/` keeps a redirect page to `birdseye/` (and, until R1.8 BE4, its old `vendor/` folder).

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

- Every phase 1 script opens the editor over HTTP from the small local server `e2e/serve.cjs` (port 4791, or `FFS_E2E_PORT`). `e2e/browser.cjs` refuses every `file:` address: `FILE_EXCEPTIONS` is now empty. They serve the Vite build in `dist/`; The one-file copy is gone.
- Chromium uses Playwright's full Chromium, or the Chrome named by `CHROME_PATH`. The headless shell hangs in first person.
- `e2e/compare-screenshots.mjs` uses `pixelmatch`. It allows 0.05 percent of pixels to differ, and 0.5 percent for first-person views.
- References come only from the Linux CI runner. On Windows and macOS the comparison is skipped.

## 13. Continuous integration

| Workflow | Runs on | What it does |
|---|---|---|
| `ci.yml` | Every push to `main` and every pull request | Runs `npm run check`. |
| `e2e.yml` | Pull requests that change more than docs, or by hand | Runs the phase 1 scripts in Chromium, Firefox and WebKit, with Chromium and WebKit in two shards each. A gather job compares the Chromium screenshots once, and a separate `fp-ab` job compares first person with the frozen commit. It uploads the screenshots. |
| `pages.yml` | By hand only | Runs the unit tests and `npm run build:site`, then deploys `_site/` to GitHub Pages. |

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
| The editor stays under its size budget. | `npm run check:size` (the Vite bundle). |
| Normal first person stays pixel-identical. | `npm run fp-ab`. |
| New content does not change existing maps. | `npm run gen-ab` and the fingerprints. |

Three conventions protect byte-level checks.

- **Line endings are LF**, set in `.gitattributes`. The drift check compares bytes.
- **No formatter or linter rewrites the moved editor files.** `npm run check:move` compares each moved file with its old `legacy/` text byte for byte, read from git at the freeze commit. The `legacy/` folder itself is gone since R1.5 S6.
- **New content rows go in marked blocks.** Each parallel work lane appends above its own end marker, so lanes merge without conflicts.

## 15. Names kept from the working name

The project was built as Gridwalk. These names stay on purpose, because renaming them would break something.

| Name | Why it stays |
|---|---|
| `gridwalk.*` storage keys | Renaming would orphan saved maps and preferences. |
| The default seed `"gridwalk"` | Renaming would change every default map. |
| `window.Gridwalk`, `window.__gridwalk3d` | The browser scripts reach the apps through them. |
| `gridwalk-core.js` | Deleted in R1.6 T11. Scripts and documents now name `src/core/index.ts` or the module itself. |

## 16. Known weak spots

| Weak spot | Confidence | Detail |
|---|---|---|
| One shared scope | High | No file declares what it uses. A misspelled cross-file name fails only when the code runs. |
| The core exists twice | High | The four source files and the generated copy. CI catches drift, but only after a push. |
| Bird's-eye lives in `prototypes/` | High | It ships on the website, yet `npm run check` does not cover it. Its browser checks are `npm run e2e:birdseye` (the three `e2e (birdseye ...)` jobs, with 16 reference pictures in `e2e/reference/birdseye/`, R1.8 BE4), and its code is in `src/birdseye/`. |
| Two three.js versions | Low | Closed. The viewer uses 0.187 (R1.8 BE2), and R1.8 BE4 removed the `three-r128` alias and the vendored r128 copy, so `npm ls three` shows one version. `b3d-ab` can no longer build a baseline from a ref that imports the alias. |
| The editor shows no version | Medium | `RELEASING.md` says so, and the build injects none. |
| An unused turn key | High | In Walk, Q turns left. The code reads a matching right-turn flag, `e_turn`, that nothing sets. |
| No real-hardware trial | High | Every check is scripted. Local runs use software drawing. |
| Painted is slower than Tactical | Low | `HISTORY.md` records about 26 ms against 11 ms for a full repaint. The figure is old. |

## 17. Proposed direction, not yet approved

A plan to modernize the editor is written and waits for the owner's approval: [plans/2026-12-13-modernization-run.md](plans/2026-12-13-modernization-run.md). Nothing in it is scheduled, and no product code was written for it.

The plan would turn the phase 1 editor into typed modules in the Vite project and retire most of the phase 2 code. It would also move Bird's-eye onto the current three.js. That would address the first five weak spots above.

**Two sources disagree here, and the reader should know which is newer.**

- [AGENTS.md](../AGENTS.md) says the phase 1 editor gets no build step, and that new features go into phase 1 first.
- The plan records seven owner decisions from 2026-12-13 and proposes the numbers D17 to D23 for them. D17 (single file no longer a goal) reverses the no-build-step rule. D18 (modernize phase 1 in place, retire phase 2) removes the later port that D4 (phase 1 first) was waiting for.

The plan is the newer source. Its decisions are not yet written into [TRANSITION.md](TRANSITION.md) or `AGENTS.md`. Until they are, this document describes the code as built, and `AGENTS.md` remains the working rule.

## 18. What was checked, and what was not

**Checked by reading the code or running it on 2026-12-14 (high confidence):**

- The build script, the history engine, the editor's start-up, its state and redraw wiring, and the `Bus` events.
- The three workflows, the browser-test runner, the screenshot comparison settings and the site assembly.
- The first-person constants and public surface, the generator's number stream, and the storage keys.
- The Bird's-eye messages, its keys and its three.js revision.
- `npm test`: 238 tests in 16 files passed.
- Line and byte counts, and the count of exported core names.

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
