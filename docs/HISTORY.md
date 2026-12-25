# How Five Foot Step got here

> The project was built under the working name Gridwalk, which this history uses throughout. The final name is Five Foot Step.

A record of what was built in the original Claude chat (late November 2026) and the reasoning behind choices that are not obvious from the code.

## Sequence

| Step | What was built |
|---|---|
| M1 | Single-file editor: grid, floor brush, room tool, walls on cell edges, doors, objects, undo and redo, JSON save and load |
| Polish pass | Icon set in one visual grammar, lighting, shadows, eased zoom, dirty-rectangle redraw cache |
| M2 | Multiple levels, connectors (stairs, ladders, trapdoors, hatches, portals) linked both ways. Schema v1 |
| M3 | First-person raycaster: thin walls, doors, windows, floor and ceiling, sprites, light map, fog, minimap |
| M4 | Parchment style drawn as ink (wobbly lines, hatching), not a colour filter |
| M5 | Seeded generators for the first seven settings, three sample maps. Schema v2 (`seed`, `openSky`) |
| Style Lab | Prototype of six looks. Painted Realism chosen to carry forward |
| 3D Spike | three.js viewer on the same saves: overview, cutaway, walk, hinged doors, travel between levels |
| Interaction | E opens doors and uses stairs in first person; hazards announce name and DC |
| Painted style | Third editor style: generated textures, soft shadows, darkness cut by light sources |
| Phase 2 foundation | Vite, React, TypeScript, PixiJS, React Three Fiber around the shared core |
| Content expansion | 25 floors, 148 objects, 33 settings, 48 prebuilts, 15 samples, generator options |

## Decisions and why

**Walls on edges, not in cells.** A battle map wall has no thickness in play: a 5 ft square is either floor or not. Putting walls on the lines between cells keeps rooms the size you drew them, lets a door sit in a wall without eating a square, and makes line of sight exact. The cost is that the raycaster had to be written for thin walls instead of the classic solid-block kind.

**Doors are edges; the catalog entries are stamps.** A door belongs to the wall it is in. Storing doors as objects would allow a door with no wall, or two doors on one edge.

**Floor beside empty space is a wall.** Caves, hulls and cliffs would otherwise need thousands of explicit wall edges. It also means the wilderness settings get their boundaries for free.

**Edits are before/after ops.** Undo and redo replay the same small patches, both renderers redraw from them, and a future multiplayer or sync layer could send the same patches over a wire.

**The save format has no renderer in it.** The same JSON drives Canvas 2D, the raycaster, PixiJS, three.js, and could drive Unreal or a VTT export. This was a requirement from the first prompt and has held.

**A software raycaster for first person.** It runs anywhere a canvas does, needs no GPU, and fits the single-file rule. Its limits (flat sprites, one level at a time) are why the three.js spike exists.

**Phase 1 stays one file with no dependencies.** It can be emailed, opened from disk, and will still work in ten years. The price is a large file and no modules, which is the reason for phase 2.

**Reversed on 2026-12-19: phase 1 no longer stays one file.** The owner answered open decision OD-12 (keep or stop the one-file copy) on 2026-12-19 by choosing to stop it. The build became a normal Vite build into `dist/`. Maintainability came first once the single-file goal was dropped. The owner had already said on 2026-12-13 that the single file no longer mattered. That is decision D17 (the single-file download is no longer a goal) in [TRANSITION.md](TRANSITION.md). The editor is now typed ES modules in `src/editor/` and `src/core/`, and the page does not open from disk: use the website, or serve `dist/` from a local server. The paragraph above stays as it was written, because it records the reasoning of the time.

**Phase 2 wraps the phase 1 core instead of rewriting it.** The model, history and generators were already free of DOM code, so they are concatenated into one ES module and given hand-written types. This kept behaviour identical on day one. The plan is to convert the files to TypeScript one at a time with the tests as a safety net. Status note, 2026-12-22: the phase 2 app was retired in R1.3 F4 (retire the React app). Stage R1.6 (TypeScript) then converted every module of the core and the editor, and the concatenated core file was deleted.

**Painted was Claude's choice, not the owner's.** The owner said "do it all" without picking a style from the Style Lab. Painted was built because it changed the most. On 2026-12-08 the owner chose Tactical as the default look, which the code already used.

**Content is data.** Floors, objects, settings and prebuilts are table entries. A new wilderness setting is about fifteen lines of parameters to one generator. Prebuilts are written in a small recipe language so a room is one readable line.

**Prebuilts are not stored in saves.** Stamping writes ordinary cells, edges and objects. Saves stay simple, and a stamped room can be edited like anything else.

**Generator options are applied after the layout.** Density and hazards thin out or add to a finished map. Left at "normal" they do nothing, so seeds from before the options existed still produce the same maps. This was checked: 36 of 36 old seeds matched.

**Noise from integer hashing, not `Math.sin`.** Trigonometric functions can differ in their last bits between browsers, which would break "same seed, same map" across machines.

## Things deliberately not done

- **Fences and railings as a wall type.** They are objects today. Doing it properly needs a new edge type, schema v3 and a migration. (Built later without either, as a kind of window edge: [SCHEMA.md](SCHEMA.md), rule 7.)
- **Object colour or material variants.** Needs a new field and a lot of art.
- **Saving your own prebuilts.** Needs a region-select tool first.
- **Tokens and fog of war.** That is a different product (a virtual tabletop); the owner decided on 2026-12-08 that it stays a map maker; see the decisions in `TRANSITION.md`.
- **Unreal Engine.** Discussed as a curiosity. The schema would import cleanly; nothing was built.

## Known weak spots

- At 20 by 20 cells the village and city generators could return fewer levels than asked, because no building fit. Fixed since: the generators now repair such a map ([#38 (small-map generator bugs the map sweep found)](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/38)), and `tests/small-maps.test.ts` covers it.
- Bird's-eye (built as the 3D Spike) had models for the original 43 object types only; newer ones were plain blocks. Mostly fixed since: it now has models for most object types. Creatures show as standees (#37 part 4), and since the wizard's tower pack ([#46](https://github.com/prisant-labs/ttrpg-five-foot-step/issues/46), unreleased, 2026-12-25) no object is left that shows as a plain block.
- Painted is slower than Tactical (about 26 ms against 11 ms for a full repaint in the last measurement, on software rendering). Hover is unaffected.
- Inside a Claude artifact frame, file downloads go through a special route that was never exercised on the published page.
