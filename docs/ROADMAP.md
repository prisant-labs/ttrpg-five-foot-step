# Five Foot Step: status and roadmap

Last updated: December 30, 2026, with release 0.10.1. That is the latest release. It holds small repairs, most of them for phones and for Bird's-eye. Release 0.10.0, from December 28, brought the larger features. Four packs of pieces and rooms ([#46 (setting packs)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/46)), a link for any map ([#81 (share any map)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/81)), open drops at the edge of the floor ([#63 (open edges)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/63)), upright lettering on Parchment maps ([#181 (Parchment lettering)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/181)) and twelve maps to choose from by shape ([#405 (twelve maps)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/405)) came with it. Fences, railings, hedges and gates ([#55](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/55)) and your own prebuilts as a file ([#44](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/44)) came with 0.9.0. [CHANGELOG.md](../CHANGELOG.md) lists what each release holds. Sections that describe the editor's content date from the content expansion of November 30, 2026.

Five Foot Step is a desktop web tool for a D&D dungeon master: draw a battle map on a grid in many settings, then walk it in first person. All art is generated in code. No official D&D material is used: no official art, logos, stat blocks or text. Creature names from the D&D System Reference Document or common folklore serve as map labels. Names that the Document leaves out, such as beholder or mind flayer, are not used. Rule 1 of [AGENTS.md](../AGENTS.md) holds this rule.

## What exists

| Piece | What it is | State |
|---|---|---|
| Five Foot Step Map Editor | Phase 1. A static folder (`index.html` plus `assets/`) served over HTTP, built by Vite. 2D editor, first-person raycaster, generators, prebuilt library, save and load | Feature complete for milestones M1 to M5, plus the Painted style, door and hazard interaction, and the content expansion |
| Five Foot Step Style Lab | Prototype comparing six looks for the editor | Done; Painted Realism was taken into the editor |
| Bird's-eye (`src/birdseye/`, first built as the 3D Spike) | three.js viewer for the same save files: overview, cutaway, walk, doors, stairs between levels | Shipped in 0.6.0. Since 0.7.0 it runs on three.js from npm (0.188 now), bundled into the page. It is part of the editor build (`dist/birdseye/`) and of the website, and makes no request to another origin. It has models for all objects. Creatures show as standees |
| Town editor (`town/index.html`, `src/town/`) | A page for drawing a town, with a generator that makes towns to start from | A beta that waits for the owner to try it. Nothing links to it, and it is not on the website |
| Phase 2 app (`src/`) | Vite, React, TypeScript, PixiJS for 2D, React Three Fiber for 3D | Retired in R1.3 F4. The data core and `nav.ts` stay in `src/core/` |

## Content, in numbers

The "Base" column is the frozen base list in `tests/content/base.json` (the rows on main when the per-lane rules began, 2026-12-14). It never changes. Rows added after it are not totalled here: each lane pins its own additions in its own test file (creatures in `tests/creatures.test.ts`), so no number in this file needs editing when content is added.

| | Before | Base |
|---|---|---|
| Floor types | 8 | 25 |
| Objects in the catalog | 49 | 151 |
| Settings | 7 | 33 |
| Generator algorithms | 6 | 9 |
| Prebuilt rooms and scenes | 0 | 48 |
| Sample maps | 3 | 15 |

## Phase 1 editor: what it does

- New in 0.8.0: Print at one inch a square and TV mode, both from File; Home, with every map the browser keeps; Area on Select, with My prebuilts; Dress a room and Scatter in the Objects panel; and, in Bird's-eye, pins over hidden markers and a sign where the party begins. [FEATURES.md](FEATURES.md) describes each
- New in 0.9.0: fences, railings, hedges and gates between two squares (Wall, then Fence; a gate is under Door), and saving your own prebuilts to a file and adding them from one
- New in 0.10.0: sewer, desert ruins, deep cave and winter packs, each with eight pieces and three rooms that join; a link for any map, for players or for another game master; **Floor edges** in Levels, where Open drop leaves out the wall at the end of a floor; object names on Parchment maps in upright Georgia; the level name after stairs in Bird's-eye; longer seeds for new maps; and twelve Dungeon maps to choose from by shape. [FEATURES.md](FEATURES.md) describes each
- The rail layout ([plan](plans/2026-12-11-rail-layout.md)). A rail on the left holds Brush, Room, Wall, Door, Objects and Prebuilts, each opening its panel beside the rail, then Levels (the levels list, buttons for the current level and its fields), Setting (the setting picker) and Map (the map's name and the starter layout). Select, Measure and Erase sit on the map's top left, and a level button on its top right switches level. Grid, Light, Below and Style sit in the top bar, labelled with their names (the labels hide under 1460 px wide, where the bar keeps the icon-only squares), and the tool's keys run along the bottom. A selection's properties show at the top of the panel. In Walk and Bird's-eye a tool's panel shows the Levels panel instead. Whether the panel is open is a browser preference, `gridwalk.panel`. Multi-select, copy and paste, resize, rotate, undo and redo
- A library that follows the tool. The Object tool lists every object in three groups: the setting's picks, everything else the setting offers, and the objects usually found in other settings, with search across all three, recents above them, and groups that fold away. Inside the bigger groups each kind is a row with its name and count, folded until clicked, with no small pictures on the row (#82); Open all and Close all sit by the search box, and the opened rows are a browser preference, `gridwalk.libOpen`. The Prebuilt tool lists the rooms and scenes in five folding rows the same way, with previews inside an opened row and its own search. Each group heading has a small drawn shape in the heading's colour (a star, a grid and an arrow into a bar for the three object groups; a room, an arch, a house, a tent and a leaf for the five prebuilt groups), and the kind rows have none. The other tools show their floors, wall types and doors (as picture cards, with a note on the chosen wall type), or erase choices, and Select and Measure a short note. In Walk and Bird's-eye the tools dim, and a click on one goes back to the map with it
- Settings in five groups, floors, catalog entries (creatures among them, #37 creature tokens, all four parts: humanoids, beasts, snakes and blobs, flyers and dragons, a printable standee sheet from File, Print creature standees, and standees in Bird's-eye), a printable mat reference sheet from File, Print mat sheet, multi-level maps with linked stairs, ladders, ropes, trapdoors, hatches and portals
- 4 render styles: Tactical, Parchment (hand-drawn ink), Painted (generated textures, soft shadows, darkness that light sources cut through), Print, a beta (white paper and bold black walls, thinner on the outside)
- First person: thin walls on cell edges, doors, windows, floor and ceiling, billboards, lighting, fog, minimap. E opens and closes doors and uses stairs. F walks through doors, and G walks through walls and empty space. The line along the bottom shows Walk's keys (WASD, E, Esc, and ? for every key) and the mouse mode: Hold and drag (the default since 2026-12-11: drag on the view to look; the pointer is never captured) or Mouse lock (click the view, and M turns mouse look off and on without leaving first person). The mode is a browser preference, `gridwalk.fpMouse`. While mouse look is off, a prompt under the crosshair says how to look around. Picking a level with the level button or in the Levels panel takes the walker there. The walker knows its level by id: moving it in the list keeps it walked, and a level edit, undo or redo that removes it (or all its floor) ends Walk with a message. Fire-like lights flicker, and water, shallows and swamp ripple. Doors move over a quarter of a second: a wood, iron, double or barred door swings on its hinge away from the player and is not drawn once open, a portcullis rises, and a curtain draws aside. A Reduce motion setting in Preferences, the gear button in the top bar, turns all of this off. A First-person detail setting (High by default, or Normal, the original look) and a Smooth scaling choice sit beside it; High draws up to the view's full height and lowers itself to keep walking smooth, as [FIRST-PERSON.md](FIRST-PERSON.md) explains. High also uses 128 px textures and four light samples per square (stage 2 of the [quality plan](research/2026-12-08-first-person-quality-plan.md)); High-only detail for walls, floors, ceilings, doors and windows is drawn ([#45](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/45), both parts, see FIRST-PERSON.md). Standing on a hazard shows its name and DC
- Bird's-eye (on the website, or on any copy served over HTTP): the current map in the three.js viewer, shown inside the editor. The line along the bottom shows its keys (drag to turn, right-drag to pan, wheel to zoom) and holds Levels: Stacked or Side by side (a browser preference, `gridwalk.levels3d`), Fly through, Photo, Refresh and New tab. The level button picks the level it shows. Key L (or the Light button on the standalone page) turns the baked torchlight pools on the floors off and on (browser preference `gridwalk.b3d.light`). Creatures are drawn as standees: each creature's own picture, upright on a side-coloured base, turning to face the camera (#37 part 4, done; see `prototypes/README.md`). The bar drives the 3D page with `postMessage` (see `prototypes/README.md`). Fly through tours the DM's current level. Photo saves a miniature of its Player copy.
- Generators: one per setting, seeded; same seed, setting and options always give the same map. Options: levels, size, object density, hazards
- Save and load JSON (schema v2 with migration), PNG export, autosave
- Display controls in the top bar: Grid, Light and Below are buttons that light when on, and Style is a picture dropdown. They show their names as labels at 1460 px wide and wider, and as tooltips below that. In Walk and Bird's-eye they turn invisible but keep their place
- New map: the setting picker opens on start, from File (Pick a setting) and from the map's menu (New map from a setting), with a Blank canvas section and a Style dropdown on its category row
- Home, from File: the maps this browser keeps and the sample maps as pictures, with New map and Open a file
- Share: the Share window offers a link for players, a link for another game master, File (.json) and Image (.png). A seed link regenerates a generated map from its setting, seed and options (`GENERATOR_VERSION`, `OPEN_ROOMS_VERSION`, `encodeLink`, `decodeLink`, `recoverLink` in the core). A map link carries the map itself (`src/core/map-link.ts`).

Dragon's lair is available in the Underground picker. Its cave generator places a hoard on the first level when nine by seven free squares fit. The Dungeon prebuilt group holds its three rooms. Haunted manor, Pirate cove and Sky island are in the Buildings, Sea and shore and Wilderness groups of the setting picker. Each has three stampable scenes, in the Buildings, Outdoors and Nature prebuilt groups respectively. The manor's ground floor opens on a foyer with the grand stair, and on a map of several floors the stairs to the next floor stand beside it.

Giant's hall and Prison are in Buildings. The giant ground floor opens on a feast table and the upper floors open on a hearth. Prison starts at intake, with guard posts on later levels. Fey glade is in Wilderness, with glowing flower drifts and an optional cave beneath the glade. Their stampable scenes are in Rooms, Dungeon and Nature respectively.

Sea and shore includes Lighthouse and sea cliffs and Sunken ruins. The lighthouse puts a working lamp above the store room or in the store room on a one-floor map. The entrance hall has a marble rim around shallows. Larger pools have a deep-water square, and shallow corridors connect the other rooms in teal mist. The lighthouse scenes stamp from Buildings and the ruins scenes from Dungeon.

## Adding content

All of these are data entries; none changes the save format.

| To add | Where | Also needed |
|---|---|---|
| A floor type | `TERRAINS` in `src/core/tables/terrains.ts` | A pattern name in `PATTERNS` and a line in `PSPEC` or `TEXNAME` (`src/editor/render2d.ts`); a line in `FLOOR_OF` (`src/editor/raycaster.ts`) |
| An object | `CATALOG` in `src/core/tables/catalog.ts` | An icon in `ICONS` (`src/editor/render2d.ts`); a sprite in `SPRITES` (`src/editor/sprites.ts`) unless it lies flat |
| A choice of colour or material for an object | One row in `VARIANTS` in `src/core/variants.ts`: the object's id, the heading and the list of looks | No other table, if the object's icon, sprite and Bird's-eye model are drawn with the named colours that the row changes (`MAT`, `K` and `C`). Look at all three. `tests/variants.test.ts` pins which objects have a choice |
| A prebuilt | `PREFABS` in `src/core/library.ts` | No other table. The self-check validates it |
| A wilderness setting | `add(...)` with `wild({...})` in `src/core/tables/settings.ts` | No other table. Pick ground, patches, water, sites, flora, scatter, hazards |
| A built or cave setting | `add(...)` with `bsp_rooms` or `cellular_caves` | Room themes from `ROOMS`, or a dressing from `CAVE_DECOR`, in `src/core/generators.ts` |

A new setting also adds its Parchment paper and ink to the `PARCHMENT` table in `src/birdseye/ink.ts`, because Bird's-eye draws its ink view from that table. `tests/viewer-parchment.test.ts` fails until the row is there.

A new object or creature needs an entry in `RESIZED` or a place in `scripts/measure-resized.kinds.json`, or a test fails. Until a new object is in `SHOWS_ROUND_SMALL`, torches, candles, levers or lanterns on all its squares hide it on players' mat sheets and Photos.

A coast-like setting also sets `ambience: ["sea"]` in its own row, so Walk plays the sea everywhere in it, also under a ceiling. No shared code changes. A setting copied from Coast or Pirate cove inherits the field; set `ambience: []` to leave the sea out. Add `"dry"` when its levels under a ceiling are rooms and not caves, as in Lighthouse: Walk then plays no drips there.

### Where rows go: one block per lane

Three lanes add content at the same time (#37 creatures, #46 objects and rooms for existing settings, #96 new settings), so every shared table has a marked block per lane. A lane appends rows only directly above its own end marker, and never edits another lane's lines. That keeps each lane's change in its own lines, so git merges the lanes without conflicts.

- `CATALOG`, `PREFABS`, `ICONS` and `SPRITES` (`src/editor/sprites.ts`) hold two blocks after the original rows: `// ---- #96 new settings: append above the end marker` ... `// ---- end #96`, then the same for `#46`. In `CATALOG`, the creature rows (#37) stay at the very end, below both blocks.
- `KIT_ICONS` (`src/editor/render2d.ts`), `FULLBRIGHT` and `FLOAT` (`src/editor/raycaster.ts`) are single statements. After each there is one comment line and one code line per lane (`[].forEach((id) => KIT_ICONS.add(id));`, `Object.assign(FLOAT, {});`). A lane edits only its own line.
- `TERRAINS` is append-only, because `textureSet()` seeds floor textures by position. `SETTINGS` is appended to by #96 only, after `island`.
- The Bird's-eye viewer's tables in `src/birdseye/` (`data.ts`, `models.ts`, `ink.ts`) get the same blocks with #96 pull request 1.
- A new browser script goes on its own line in the `SCRIPTS` list in `e2e/run-suite.cjs`, which `npm run e2e` runs, above its lane's end marker (`// ---- end lane A`, `B` or `C`), so two lanes never add at the same place.

### The base list, and where counts are checked

`tests/content/base.json` holds, in order, the floor, object, prebuilt and setting ids that existed on main on 2026-12-14. `tests/core.test.ts` checks that each table starts with exactly that list and that every id is unique. It does not pin a total, so adding content never edits that file. Each lane pins its own additions in its own test file (creatures in `tests/creatures.test.ts`). Do not write a total into prose or a heading: say "every object" or "the settings".

### Checks for every content pull request

- `git diff --exit-code origin/main -- tests/fingerprints/generators.json tests/sweep/known-failures.txt` prints nothing. A literal hash in `tests/fingerprints.test.ts` freezes the first file, so `npm run fingerprints:update` cannot rewrite it by accident (D13).
- `npm run gen-ab` prints `0 different`: every base setting generates the same maps as main over the whole map-sweep matrix, ids included.
- `npm run fp-ab` prints `60 identical, 0 different`.
- The three compared contact sheets (`x-icons-tactical.png`, `x-sprites.png`, `x-prefabs.png`) stop at the last base row, `player_start`, and the last base prebuilt, `dock`. Everything added later appears on the growing sheets `x-icons-new-<style>.png`, `x-sprites-new.png` and `x-prefabs-new.png`, which are not compared. Look at them: the icon sheet slots each icon by its footprint and repeats the icons at 13.5 px a cell.

The `add-content` skill (`.claude/skills/add-content/SKILL.md`) has the full steps, including how to draw an object with the shading kit.

The self-check in the editor (and `npm test` in the repo) fails if an object lacks an icon or a first-person form, if a setting names an unknown floor or object, or if a prebuilt is malformed.

## Phase 2 repo: retired

The React, PixiJS and React Three Fiber app was deleted in R1.3 F4. Its port list and the work-order steps for it (port the 2D renderer to Pixi, port the editor tools, bring the 3D view up to the spike) no longer apply. What remains in `src/` is the data core's four modules and their types (with `nav.ts`), the editor's modules, the platform layer and, since R1.8 BE1, the Bird's-eye modules. Decision D18 in the modernization plan records why.

Stage R1.6 (TypeScript) is done: every module of `src/core/` and `src/editor/` is a `.ts` file. T11 (the last conversion step) deleted `src/core/gridwalk-core.js` and `gridwalk-core.d.ts` and turned `allowJs` off, so the tests reach the core through `src/core/index.ts`.

## Ideas held back from this pass

- **Object variants** (colour and material choices per object). Built for tables, banners and statues, and released in v0.9.0, in [issue #47 (object variants)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/47). The choices are other colours in the same drawing, so they cost no new art, and the format stays at version 2. No other object has a choice yet.
- **Biome blends** (forest into swamp on one map). The wilderness generator takes one parameter set per map today.

## Decisions

The owner settled the first four on 2026-12-08 and the last two on 2026-12-09. [TRANSITION.md](TRANSITION.md) has the full list. The owner settled one more on 2026-12-12 as D11: object art stays drawn in code. It was raised on 2026-12-10 for creature tokens ([issue #37](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37)), and [TRANSITION.md](TRANSITION.md) records the decision. The [object art research report](research/2026-12-10-object-art-options.md) lays out the options that were weighed.

- **Tactical is the default look.** Painted was Claude's pick from the Style Lab; the owner chose Tactical.
- **First person is for the DM only.** No player version of the first-person view is needed.
- **The tool stays a map maker,** not a virtual tabletop. The owner's group uses no virtual tabletop, so export to one is not a priority.
- **The aim is best in class** for this kind of tool.
- **Phase 1 first (D4).** New features go into the phase 1 editor before the port continues, with their data logic in the shared core files so the port gets it for free. The phase 2 app has since been retired (R1.3 F4).
- **Players see the map mostly on paper (D6):** a printed map or a hand-drawn wet-erase mat, with a TV as a second option. True-scale printing and a mat reference sheet therefore come before the TV mode in [BACKLOG.md](BACKLOG.md).
- Unreal Engine remains a curiosity track, not a plan. The schema is engine-neutral, so an importer could be written later without changing saves.

## Known gaps in testing

- The owner has tried and used the editor quite a bit (2026-12-19). All agent testing is scripted, in headless browsers with software rendering, and a change an agent makes has not been tried by a person until the owner tries it.
- The new icons, sprites and prebuilts were checked by eye on contact sheets, not one by one in play.
- `tests/map-sweep.test.ts` generates every setting at every level count it offers, at ten sizes and with three seeds, and checks each map for crashes, a single player start and objects on floor. The fingerprint files pin chosen seeds to the same map. Whether each map plays well has not been judged.
- Safari itself is untested. On a pull request, the phase 1 browser scripts run in Chromium, Firefox and WebKit (two scripts are Chromium only, and so are a few checks in other scripts). WebKit only approximates Safari.
- Browser tests compare 18 screenshots of the editor and 16 pictures of Bird's-eye with reference images, and only on Linux. The other screenshots are checked only by a person opening them. [TESTING.md](TESTING.md) says what each script does and does not prove.
- Save, export and mouse capture inside the Claude artifact frame are untested. There is no one-file copy to use instead, because the owner stopped building it on 2026-12-19.
