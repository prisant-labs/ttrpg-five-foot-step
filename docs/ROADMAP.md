# Five Foot Step: status and roadmap

Last updated: November 30, 2026 (after the content expansion)

Five Foot Step is a desktop web tool for a D&D dungeon master: draw a battle map on a grid in many settings, then walk it in first person. All art is generated in code. No official D&D art, names or logos are used.

## What exists

| Piece | What it is | State |
|---|---|---|
| Five Foot Step Map Editor | Phase 1. A static folder (`index.html` plus `assets/`) served over HTTP, built by Vite; the old one-file copy is still built until C1 deletes it. 2D editor, first-person raycaster, generators, prebuilt library, save and load | Feature complete for milestones M1 to M5, plus the Painted style, door and hazard interaction, and the content expansion |
| Five Foot Step Style Lab | Prototype comparing six looks for the editor | Done; Painted Realism was taken into the editor |
| Five Foot Step 3D Spike | three.js viewer for the same save files: overview, cutaway, walk, doors, stairs between levels | Spike, shown on the website as the editor's Bird's-eye view. It has models for most object types; creatures show as standees, and the newest objects as plain blocks |
| Phase 2 app (`src/`) | Vite, React, TypeScript, PixiJS for 2D, React Three Fiber for 3D | Foundation. Installs, builds, and the repository's tests pass. Not at feature parity with phase 1 |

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

- The rail layout ([plan](plans/2026-12-11-rail-layout.md)). A rail on the left holds Brush, Room, Wall, Door, Objects and Prebuilts, each opening its panel beside the rail, then Levels (the levels list, buttons for the current level and its fields), Setting (the setting picker) and Map (the map's name and the starter layout). Select, Measure and Erase sit on the map's top left, and a level button on its top right switches level. Grid, Light, Below and Style sit in the top bar, labelled with their names (the labels hide under 1460 px wide, where the bar keeps the icon-only squares), and the tool's keys run along the bottom. A selection's properties show at the top of the panel. In Walk and Bird's-eye a tool's panel shows the Levels panel instead. Whether the panel is open is a browser preference, `gridwalk.panel`. Multi-select, copy and paste, resize, rotate, undo and redo
- A library that follows the tool. The Object tool lists every object in three groups: the setting's picks, everything else the setting offers, and the objects usually found in other settings, with search across all three, recents above them, and groups that fold away. Inside the bigger groups each kind is a row with its name and count, folded until clicked, with no small pictures on the row (#82); Open all and Close all sit by the search box, and the opened rows are a browser preference, `gridwalk.libOpen`. The Prebuilt tool lists the rooms and scenes in five folding rows the same way, with previews inside an opened row and its own search. Each group heading has a small drawn shape in the heading's colour (a star, a grid and an arrow into a bar for the three object groups; a room, an arch, a house, a tent and a leaf for the five prebuilt groups), and the kind rows have none. The other tools show their floors, wall types and doors (as picture cards, with a note on the chosen wall type), or erase choices, and Select and Measure a short note. In Walk and Bird's-eye the tools dim, and a click on one goes back to the map with it
- Settings in five groups, floors, catalog entries (creatures among them, #37 creature tokens, all four parts: humanoids, beasts, snakes and blobs, flyers and dragons, a printable standee sheet from File, Print creature standees, and standees in Bird's-eye), a printable mat reference sheet from File, Print mat sheet, multi-level maps with linked stairs, ladders, ropes, trapdoors, hatches and portals
- 4 render styles: Tactical, Parchment (hand-drawn ink), Painted (generated textures, soft shadows, darkness that light sources cut through), Print, a beta (white paper and bold black walls, thinner on the outside)
- First person: thin walls on cell edges, doors, windows, floor and ceiling, billboards, lighting, fog, minimap. E opens and closes doors and uses stairs. F walks through doors, and G walks through walls and empty space. The line along the bottom shows Walk's keys (WASD, E, Esc, and ? for every key) and the mouse mode: Hold and drag (the default since 2026-12-11: drag on the view to look; the pointer is never captured) or Mouse lock (click the view, and M turns mouse look off and on without leaving first person). The mode is a browser preference, `gridwalk.fpMouse`. While mouse look is off, a prompt under the crosshair says how to look around. Picking a level with the level button or in the Levels panel takes the walker there. The walker knows its level by id: moving it in the list keeps it walked, and a level edit, undo or redo that removes it (or all its floor) ends Walk with a message. Fire-like lights flicker, and water, shallows and swamp ripple. Doors move over a quarter of a second: a wood, iron, double or barred door swings on its hinge away from the player and is not drawn once open, a portcullis rises, and a curtain draws aside. A Reduce motion setting in Preferences, the gear button in the top bar, turns all of this off. A First-person detail setting (High by default, or Normal, the original look) and a Smooth scaling choice sit beside it; High draws up to the view's full height and lowers itself to keep walking smooth, as [FIRST-PERSON.md](FIRST-PERSON.md) explains. High also uses 128 px textures and four light samples per square (stage 2 of the [quality plan](research/2026-12-08-first-person-quality-plan.md)); High-only detail for walls, floors, doors and windows is drawn ([#45](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/45) part 1, see FIRST-PERSON.md); the other textures and the ceilings are part 2. Standing on a hazard shows its name and DC
- Bird's-eye (on the website only): the current map in the three.js 3D Spike, shown inside the editor. The line along the bottom shows its keys (drag to turn, right-drag to pan, wheel to zoom) and holds Levels: Stacked or Side by side (a browser preference, `gridwalk.levels3d`), Fly through, Photo, Refresh and New tab. The level button picks the level it shows. Key L (or the Light button on the standalone page) turns the baked torchlight pools on the floors off and on (browser preference `gridwalk.b3d.light`). Creatures are drawn as standees: each creature's own picture, upright on a side-coloured base, turning to face the camera (#37 part 4, done; see `prototypes/README.md`). The bar drives the 3D page with `postMessage` (see `prototypes/README.md`). Fly through tours the DM's current level. Photo saves a miniature of its Player copy.
- Generators: one per setting, seeded; same seed, setting and options always give the same map. Options: levels, size, object density, hazards
- Save and load JSON (schema v2 with migration), PNG export, autosave
- Display controls in the top bar: Grid, Light and Below are buttons that light when on, and Style is a picture dropdown. They show their names as labels at 1460 px wide and wider, and as tooltips below that. In Walk and Bird's-eye they turn invisible but keep their place
- New map: the setting picker opens on start, from File (Pick a setting) and from the map's menu (New map from a setting), with a Blank canvas section and a Style dropdown on its category row
- Share: the Share dialog offers the link (when the map has one), File (.json) and Image (.png). The link regenerates a generated map from its setting, seed and options (`GENERATOR_VERSION`, `encodeLink`, `decodeLink`, `recoverLink` in the core). The phase 2 app gets the functions through `npm run sync-core` and has no Share button yet

Dragon's lair is available in the Underground picker. Its cave generator places a hoard on the first level when nine by seven free squares fit. The Dungeon prebuilt group holds its three rooms. Haunted manor, Pirate cove and Sky island are in the Buildings, Sea and shore and Wilderness groups of the setting picker. Each has three stampable scenes, in the Buildings, Outdoors and Nature prebuilt groups respectively. The manor's ground floor opens on a foyer with the grand stair, and on a map of several floors the stairs to the next floor stand beside it.

Giant's hall and Prison are in Buildings. The giant ground floor opens on a feast table and the upper floors open on a hearth. Prison starts at intake, with guard posts on later levels. Fey glade is in Wilderness, with glowing flower drifts and an optional cave beneath the glade. Their stampable scenes are in Rooms, Dungeon and Nature respectively.

Sea and shore includes Lighthouse and sea cliffs and Sunken ruins. The lighthouse puts a working lamp above the store room or in the store room on a one-floor map. The entrance hall has a marble rim around shallows. Larger pools have a deep-water square, and shallow corridors connect the other rooms in teal mist. The lighthouse scenes stamp from Buildings and the ruins scenes from Dungeon.

## Adding content

All of these are data entries; none changes the save format.

| To add | Where | Also needed |
|---|---|---|
| A floor type | `TERRAINS` in `01-model.js` | A pattern name in `PATTERNS` and a line in `PSPEC` or `TEXNAME` (`04-render2d.js`); a line in `FLOOR_OF` (`05-raycaster.js`) |
| An object | `CATALOG` in `01-model.js` | An icon in `ICONS` (`04-render2d.js`); a sprite in `SPRITES` (`05-raycaster.js`) unless it lies flat |
| A prebuilt | `PREFABS` in `01b-library.js` | No other table. The self-check validates it |
| A wilderness setting | `add(...)` with `wild({...})` in `01-model.js` | No other table. Pick ground, patches, water, sites, flora, scatter, hazards |
| A built or cave setting | `add(...)` with `bsp_rooms` or `cellular_caves` | Room themes from `ROOMS`, or a dressing from `CAVE_DECOR`, in `06-generators.js` |

A new setting also adds its Parchment paper and ink to the `PARCHMENT` table in `src/birdseye/ink.js`, because Bird's-eye draws its ink view from that table. `tests/viewer-parchment.test.ts` fails until the row is there.

### Where rows go: one block per lane

Three lanes add content at the same time (#37 creatures, #46 objects and rooms for existing settings, #96 new settings), so every shared table has a marked block per lane. A lane appends rows only directly above its own end marker, and never edits another lane's lines. That keeps each lane's change in its own lines, so git merges the lanes without conflicts.

- `CATALOG`, `PREFABS`, `ICONS` and `SPRITES` hold two blocks after the original rows: `// ---- #96 new settings: append above the end marker` ... `// ---- end #96`, then the same for `#46`. In `CATALOG`, the creature rows (#37) stay at the very end, below both blocks.
- `KIT_ICONS` (`04-render2d.js`), `FULLBRIGHT` and `FLOAT` (`05-raycaster.js`) are single statements. After each there is one comment line and one code line per lane (`[].forEach((id) => KIT_ICONS.add(id));`, `Object.assign(FLOAT, {});`). A lane edits only its own line.
- `TERRAINS` is append-only, because `textureSet()` seeds floor textures by position. `SETTINGS` is appended to by #96 only, after `island`.
- The Bird's-eye viewer's tables in `src/birdseye/` (`data.js`, `models.js`, `ink.js`) get the same blocks with #96 pull request 1.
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

## Phase 2 repo: what is ported and what is not

Ported and tested:
- The whole data core (model, prebuilt library, history, generators, migration) as one generated ES module with a hand-written TypeScript contract
- Grid collision as strict TypeScript (`src/core/nav.ts`)
- A PixiJS 2D view with floor, erase, wall, door and window tools, pan, zoom, undo and redo
- A React Three Fiber 3D view with overview and walk modes and working doors
- Open and save JSON, the 15 samples, every generator

Not ported yet (the phase 1 file remains the tool to use at the table):
- Object placement, selection, move, resize, rotate, copy and paste
- The prebuilt tool (the library data is there; the stamp tool is not)
- Level add, delete, resize; connector linking UI; stairs travel in 3D
- The icon set, lighting, and the Parchment and Painted styles in 2D
- Textures, sprites and hazards in 3D
- PNG export, autosave

## Suggested order of work

A scored list of 30 further ideas, with experiments and a "do not build" list, is in [research/2026-12-roadmap-research.md](research/2026-12-roadmap-research.md). It is only partly merged into this list and the backlog. Some items have become issues. [#39 (calibrated TV mode)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/39) came from research item Q3. [#49 (second window and fog reveal)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/49) came from N1 and N2. [#98 (Bird's-eye lighting)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/98) and [#99 (ink outline)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/99) came from the Track C visual techniques. [#100 (plan-to-3D lift)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/100) came from N5, [#101 (fly-through and photo)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/101) from N6, and [#102 (ambience)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/102) from X3.

1. **Try the content at the table.** Nothing here has been used by a person yet. Which settings and prebuilts earn their place, and which objects are missing, is the most useful thing to learn next.
2. **Your own prebuilts.** Save a selection as a prebuilt, keep a personal library, export and import it. This needs region select in the editor first.
3. **Port the 2D renderer to Pixi.** Move `legacy/04-render2d.js` onto Pixi: terrain textures as tiling sprites, icons as cached textures, light polygons as masks. This is the largest single piece and the one that makes phase 2 usable.
4. **Port the editor tools.** `legacy/03-editor.js` is already DOM-light; its selection, clipboard, prebuilt and level operations can become store actions that emit the same ops.
5. **Convert the core to TypeScript file by file**, starting with `01-model.js`. The tests hold the behaviour still while you do it. Delete `scripts/sync-core.mjs` when the last file is converted.
6. **Bring the 3D view up to the spike, then past it:** stairs travel, cutaway of upper levels, a model per catalog type, generated textures.

## Ideas held back from this pass

- **Low barriers as a wall type** (fences, railings, hedges you can see over but not cross). Today these are objects. Doing it properly is a new edge type, which means schema v3 and a migration.
- **Object variants** (colour and material choices per object). Needs a `props.variant` field: small schema change, large art cost. Now [issue #47 (object variants)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/47) in the [backlog](BACKLOG.md).
- **Biome blends** (forest into swamp on one map). The wilderness generator takes one parameter set per map today.

## Decisions

The owner settled the first four on 2026-12-08 and the last two on 2026-12-09. [TRANSITION.md](TRANSITION.md) has the full list. The owner settled one more on 2026-12-12 as D11: object art stays drawn in code. It was raised on 2026-12-10 for creature tokens ([issue #37](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/37)), and [TRANSITION.md](TRANSITION.md) records the decision. The [object art research report](research/2026-12-10-object-art-options.md) lays out the options that were weighed.

- **Tactical is the default look.** Painted was Claude's pick from the Style Lab; the owner chose Tactical.
- **First person is for the DM only.** No player version of the first-person view is needed.
- **The tool stays a map maker,** not a virtual tabletop. The owner's group uses no virtual tabletop, so export to one is not a priority.
- **The aim is best in class** for this kind of tool.
- **Phase 1 first (D4).** New features go into the phase 1 editor before the port continues, with their data logic in the shared core files so the port gets it for free. Phase 2 is paused: it still builds and is tested in CI, but its backlog rows wait.
- **Players see the map mostly on paper (D6):** a printed map or a hand-drawn wet-erase mat, with a TV as a second option. True-scale printing and a mat reference sheet therefore come before the TV mode in [BACKLOG.md](BACKLOG.md).
- Unreal Engine remains a curiosity track, not a plan. The schema is engine-neutral, so an importer could be written later without changing saves.

## Known gaps in testing

- The owner has tried and used the editor quite a bit (2026-12-19). All agent testing is scripted, in headless browsers with software rendering, and a change an agent makes has not been tried by a person until the owner tries it.
- The new icons, sprites and prebuilts were checked by eye on contact sheets, not one by one in play.
- The new generators were run 738 times across every setting, three sizes and every level count for crashes, determinism, a single player start and objects on floor. Whether each map plays well was not judged.
- Safari itself is untested. On a pull request, the phase 1 browser scripts run in Chromium, Firefox and WebKit (two scripts are Chromium only). WebKit only approximates Safari.
- Browser tests compare 18 screenshots with reference images, and only on Linux. The other screenshots are checked only by a person opening them. [TESTING.md](TESTING.md) says what each script does and does not prove.
- Save, export and mouse capture inside the Claude artifact frame are untested; a downloaded copy of the HTML file is the safer way to use the editor.
