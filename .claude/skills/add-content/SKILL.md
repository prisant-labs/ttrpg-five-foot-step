---
name: add-content
description: Use when adding a floor, object, prebuilt room or scene, or setting to the Five Foot Step editor. Lists the tables to touch, how to draw art with the shading kit, the checks to run and the content rules.
---

# Adding content to the editor

All content is a data entry in `src/core/`: the tables in `src/core/tables/` (`terrains.ts`, `settings.ts`, `catalog.ts`), the prebuilts in `library.ts` and the generators. None of it changes the save format, so none of it needs a `SCHEMA_VERSION` bump. There is one editor, so a new feature goes into it (decision D4, new features go into the editor first). `src/core/index.ts` re-exports each core module whole (the tests import `../src/core`): neither a new content row nor a new exported function needs a change there.

## Rules that apply to every kind

1. AGENTS.md rule 1: no official or copyrighted D&D material, so no official art, logos, stat blocks or text. Creature names come from the System Reference Document or common folklore only. Never use a name the document leaves out, such as beholder or mind flayer.
2. Add new ids. Never rename or change an existing id, because saved maps refer to them.
3. D11: all art is drawn in code. Add no image files, no bundled art packs and no external requests. Texture and sprite drawing functions use the 64-unit design grid `T`, never the buffer size `TS`.
4. D13: new content must not change existing maps. Do not add a new object to any existing setting's `objectPalette`, to any existing room theme in `ROOMS`, to `CAVE_DECOR`, or to any existing prebuilt recipe. Any content pull request leaves `tests/fingerprints/generators.json` and `tests/sweep/known-failures.txt` unchanged (`git diff --exit-code origin/main -- tests/fingerprints/generators.json tests/sweep/known-failures.txt` prints nothing); if either changes, you touched a generator by accident. A literal hash in `tests/fingerprints.test.ts` refuses a quiet `fingerprints:update`, and `npm run gen-ab` must print `0 different`.
5. Every object needs a 2D icon in `ICONS` and, unless it lies flat, a first-person sprite in `SPRITES` (`src/editor/sprites.ts`). The in-app self-check and `npm test` fail otherwise.
6. Use no `Math.random`, `Date` or `Math.sin`-style hashing in anything a generator calls or an icon draws.
7. Rows go in your lane's marked block, directly above its end marker, and never among the original rows. In `CATALOG` (`src/core/tables/catalog.ts`), `PREFABS` (`src/core/library.ts`), `ICONS` (`src/editor/render2d.ts`) and `SPRITES` (`src/editor/sprites.ts`) the blocks are `// ---- #96 new settings: append above the end marker` ... `// ---- end #96`, and the same for `#46` (objects and rooms for existing settings); creature rows (#37) stay at the very end of `CATALOG`. `KIT_ICONS`, `FULLBRIGHT` and `FLOAT` are single statements, so each has one comment line and one code line per lane (`[].forEach((id) => KIT_ICONS.add(id));`, `Object.assign(FLOAT, {});`) after the statement; edit only your own lane's line. `TERRAINS` is append-only (`textureSet()` seeds floor textures by position), and `SETTINGS` takes new settings after `island`. A new browser script goes on its own line in `SCRIPTS` in `e2e/run-suite.cjs`, above your lane's `// ---- end lane A`, `B` or `C` marker.
   `tests/content/base.json` freezes the original floor, object, prebuilt and setting ids. `tests/core.test.ts` checks each table starts with exactly that list and that ids are unique, and pins no total, so there is no count to raise. Pin your own additions in your own test file (creatures: `tests/creatures.test.ts`). Do not write a total into docs prose or a heading.
8. Change `src/editor/raycaster.ts` beyond a new `FLOOR_OF` entry (or a `SPRITES` entry in `src/editor/sprites.ts`) only under the first-person rule in `AGENTS.md`.

## A floor

1. Add an entry to `TERRAINS` in `src/core/tables/terrains.ts`. Copy the shape of a neighbour: `terrainId`, `name`, `passable`, `difficult`, `color`, `pattern`, `blend`.
2. In `src/editor/render2d.ts`, give the 2D view a pattern: either use an existing name from `PATTERNS`, or add a line in `PSPEC` (or `TEXNAME` when the floor reuses a named texture).
3. In `src/editor/raycaster.ts`, add a line for the floor in `FLOOR_OF` so first person has a floor texture.
4. A floor is offered in a setting only when that setting's `floorPalette` lists it. D13 says do not add it to an existing setting. A new setting may list it.

## An object

1. Add an entry to `CATALOG` in `src/core/tables/catalog.ts` with `entry(typeId, category, name, w, h, blocksMovement, blocksSight, sprite, settings, extra)`. `sprite` is `bb(height)` for an object that stands up, or `flat()` for one that lies on the floor (a decal). The category must be an id in `CATEGORIES`; a new category also needs an entry there. Leaving `settings` unset offers the object in every setting's picker, which is allowed. Adding it to an existing setting's `objectPalette` is not (D13).
2. Draw the map icon in `ICONS` in `src/editor/render2d.ts`, keyed by the `typeId`. It must look right in the Tactical, Parchment and Painted styles. Use the shading kit (next section) unless the object is a decal.
3. Draw the first-person sprite in `SPRITES` in `src/editor/sprites.ts`, keyed by the `typeId` (the `sprite3d.gen` name), with the kit's sprite helpers. A `flat()` object gets no sprite: first person stamps its map icon on the floor with `Render2D.stamp`.
4. Optional: a Bird's-eye model (last section). Without one, Bird's-eye draws the object as a plain box or a flat plate.

## Drawing an object with the shading kit (Look A, chosen by the owner on 2026-12-12)

The kit lights every part from one soft lamp: from the top left on the map, and from above and a little left in first person (`kCyl` from the left). Each part gets a light fill from a five-tone ramp, a soft shadow edge away from the lamp, a rim toward it and an outline. Icons and sprites share the ramp rule through `Render2D.kit`. Draw each part as a plain silhouette and let the light round it.

| Where | Helpers | Arguments |
|---|---|---|
| Map icon, `ICONS` in `src/editor/render2d.ts` | `kBlock(c, x, y, w, h, m, r, f)`, `kDisc(c, x, y, r, m, f)`, `kPoly(c, p, m, f)` | Drop-ins for `block`, `disc` and `poly`, with the same coordinates in cells. `m` is a `MAT` entry such as `MAT.wood`, or a one-off pair such as the basin water's `[0, "#8fc8ea"]`; only `m[1]`, the base, is read. `r` is the corner radius (default 0.05). |
| Sprite, `SPRITES` in `src/editor/sprites.ts` | `kBox(c, x, y, w, h, k, f)`, `kCyl(c, x, y, w, h, k)`, `kOrb(c, x, y, r, k, f)`, `kPg(c, k, p, f)`, then `kGround(c)` last | Drop-ins for `box`, `orb` and `pg`, on the 64-unit grid `T`. `k` is a base colour, normally from the sprite table `K` (`K.wood`, `K.woodD`, `K.stone`, `K.iron`, `K.gold`, `K.red`, `K.cloth`, `K.clay`). `kGround(c)` darkens the bottom so a standing object meets the floor; leave it out for a hanging or floating one. |

| Form `f` | Shading | Use it for |
|---|---|---|
| 0 | flat face | box fronts; a table or stool top seen from above |
| 1 | ball | the default for `kDisc` and `kOrb`. Pass 0 for a flat round top: the #123 review caught the stool and round table drawn as domes |
| 2 | curved across the short side | a rounded lid (the chest, coffin and sarcophagus sprites), the hay bale |
| 3 | upright cylinder | set by `kCyl`; `kOrb(c, x, y, r, k, 3)` for a round pot |
| add 4 | sunk: the light reverses | the inside of a barrel or a basin |
| add 8, 16, 32 | map only: a contact shadow on the part beneath; no outline; the plain ink outline in Painted | `kPoly` always adds 32 |

- **Ramps.** `ramp(k)` in `src/editor/render2d.ts`, which a sprite calls as `KIT.ramp(k)`, returns `[highlight, lit, base, shade, deep]` from one base colour. Choose the base and let the kit derive the rest. When a part needs the lit tone itself, take it from the ramp, as the basin sprite does with `KIT.ramp(K.stone)[1]`.
- **Light.** `drawObject` turns `LX` and `LY` with the object, so the lamp stays top left on screen at every rotation. Never hard-code a light direction. The older `bar`, `ring`, `block` and `disc` helpers do hard-code a highlight in the object's own frame, so beside kit parts that highlight turns with the object while the kit's lamp does not: use `kBar` and `kRing` (the same strokes, with the highlight on the lamp's side) in place of `bar` and `ring`. A faceted shape picks each facet's tone from the light, as `boulder` does with `MAT.stone[LY > 0 ? 0 : 2]`.
- **What stays plain.** Fire, glow and dark openings are never shaded. Keep `fire`, `fireDisc`, `flame`, `circ`, `line` and `rect` for them and for seams, straps and ropes. A pale opening, such as a geyser vent of water, is drawn sunk (form 4 added) like a basin's water, and its steam stays plain. A `FULLBRIGHT` sprite shades only its solid parts.
- **Detail.** Put fine marks inside `if (DETAIL)` and thin their lines with `thin(c, k, fn)`.
- **Variation.** For irregular detail use `hash(x, y, s)` with fixed arguments. A kit icon must not vary with the object's position or `SEED`: the cache key leaves position out. In Parchment the key does include `SEED` modulo 8 (the pen wobble), so Parchment keeps up to eight copies of a look and builds more of them than the other styles.
- **Redrawing an existing sprite.** Keep its average brightness within 8 grey levels of the old one at 64 and 128 px. "Shaded sprites" in `docs/FIRST-PERSON.md` lists the sprites that needed a gentler form, a colour outside `K` or no `kGround` to hold that; add yours.

Worked example, the chest (`src/editor/render2d.ts`, then `src/editor/sprites.ts`). It shows a body, two straps with no outline (16), a lid curved across its short side (2) and a latch with a contact shadow (8):

```js
chest(c, w, h) {
  kBlock(c, 0.13, 0.2, w - 0.26, h - 0.4, MAT.wood, 0.05);
  if (DETAIL) thin(c, 0.5, () => { kBlock(c, 0.23, 0.225, 0.07, h - 0.45, MAT.iron, 0, 16); kBlock(c, w - 0.3, 0.225, 0.07, h - 0.45, MAT.iron, 0, 16); line(c, [0.15, h / 2 - 0.03, w - 0.15, h / 2 - 0.03], MAT.wood[2]); });
  thin(c, 0.6, () => kBlock(c, w / 2 - 0.07, h / 2 - 0.11, 0.14, 0.17, MAT.gold, 0.02, 8));
},
chest(c) { kBox(c, 6, 20, 52, 44, K.wood); kBox(c, 6, 20, 52, 14, K.woodL, 2); kBox(c, 14, 20, 5, 44, K.iron); kBox(c, 45, 20, 5, 44, K.iron); kBox(c, 28, 30, 8, 10, K.gold); kGround(c); },
```

- **Add the icon's id to `KIT_ICONS`**, the `new Set([...])` just above `KIT_PAD` in `src/editor/render2d.ts`. The id is the entry's `icon2d`, which is the `typeId` unless the entry says otherwise. `drawKitIcon` then draws each look (style, size, turn, zoom) once into a small canvas and reuses it, so a crowded map stays fast and a look is always the same pixels (#131). Add only icons that you redrew with the kit: an unshaded icon that joins the set still changes its Parchment pixels (the wobble takes one of eight settings), which is why the reeds, ladder and stairs_up, whose map icons batch 2 left as they were, stay out of it. An icon outside the set still draws correctly, straight onto the map, but more slowly.
- **Stay inside the box.** The cached copy has a margin of `KIT_PAD` (0.2 cell) plus 2 pixels round the object's box. Today's icons reach at most 0.05 cell plus 2 pixels past it. Ink past the margin is cropped, and `e2e/editor-kit-cache.cjs` fails. That check covers 2 zooms; the margin was measured at 28 zooms from 5 to 320 pixels a cell, in 3 styles, 4 turns and all 8 Parchment settings, at the object's own size and at 3 by 3 cells. Repeat that probe when an icon reaches near the margin. `KIT_CAP` (12,000,000 pixels, about 48 MB) has about a third of its room left with 85 kit objects (the densest measured screen held 8.4 million with 88), so raise it again only after measuring a pan and with the owner's yes, because it is memory.
- **Decals stay flat.** An entry whose sprite is `flat()` (35 today, such as the rug, bloodstain, pit, web, glyph and bedroll) has no height to light. Draw it with `rect`, `poly`, `line` and `circ`, and keep it out of `KIT_ICONS`.

## A creature (#37)

A creature is one row at the end of `CATALOG` in `src/core/tables/catalog.ts`, written with the `cr()` helper: `cr(typeId, name, size, shape, skin, garb, feat, hf, wf)`. The row costs about 72 bytes. Read `docs/plans/2026-12-14-creature-tokens.md` first, and `docs/plans/2026-12-14-creature-tokens/creature-kit.md` for what each shape and feature draws.

1. Pick a new lower-case id (it is saved in maps and is never renamed), a name from the System Reference Document 5.1 (rule 1), a size letter from `T` to `G`, a shape (a key of `Render2D.kit.FIGS`), two colours above about grey 35, and one feature from `FEATS[shape]` or `""`. `hf` (height factor) and `wf` (width factor) are optional, for a creature that stands taller or lower, or draws wider, than its shape.
2. A creature is never added to an `objectPalette`, a room theme, `CAVE_DECOR` or a prebuilt recipe (D13). `tests/fingerprints/generators.json` must not change.
3. A new feature is one function in `FEATS[shape]` in `src/editor/render2d.ts`. It is called three times, with `front` at -1 (before anything is drawn, and it may reshape the dimensions object `d`), 0 (after the torso) and 1 (after everything), and it draws only through the painter `P`: `box`, `cyl`, `orb`, `pg`, `bar`, `dot`. Never touch a canvas, and use no `Math.random`. A feature cannot draw past the billboard's top, so height belongs to the row. The shapes so far: the humanoid (front on); the beast (in profile, facing the viewer's left; its `d` holds the body, leg and head sizes); the snake (front on: three coils and a raised neck; features `worm` and `naga`); the blob (a front-on dome; the features `cube` and `chest` set `d.skip` in phase -1 and draw the whole body themselves, as the spider does on the beast); the flyer (front on, wings raised in a V; it hovers, so it skips `kGround`; its `d` holds the head, body and wing sizes); and the dragon (in profile facing the viewer's left, wings raised behind it; features `horns`, `crest`, `frill`, `spikes` and `stinger`, which drops the front legs). Their half-width budgets are `32 * SHAPE_W`: 28.8, 51.2, 32, 41.6, 51.2 and 57.6 drawing units.
4. The figure must stay within `32 * wf` units of the centre line (see `docs/FIRST-PERSON.md`, "Creature sprites"). `e2e/editor-creatures.cjs` fails a figure that reaches the sprite's edge at 64 or 128 px, and the in-app self-check fails a row with a wrong shape or feature, or a figure that throws.
5. Raise the creature count (and the count of its shape) in `tests/creatures.test.ts`, the only place a total is pinned, and add the id to the creature list in `docs/SCHEMA.md`; write no totals into `docs/ROADMAP.md` or `docs/TESTING.md`. `e2e/editor-menu.cjs` and the creature kit-cache pass read the catalog, so they need no edit. Look at the new creature on `e2e/out/x-creatures-all-<style>.png` and `x-creature-sprites-all.png` (three styles at 40 and 64 px a cell, and in first person at Normal and High). The fixed sheets `x-creatures-tactical.png` and `x-creature-sprites.png` list their ids in `e2e/editor-contact-sheets.cjs` and do not change when a creature is added.
6. Measure what section 5 of the design marks for the pull request: cold draw, one-edit repaint, view-mode pan and kit cache peak against a furniture fixture of the same size, and the first-person frame.
7. A new creature row needs nothing for printing: the standee sheet (File, Print creature standees, in `src/editor/io.ts` and `src/editor/ui.ts`) lists every creature on the level and sizes its panels from `sprite3d.w` and `sprite3d.height`, so a row with a good first-person picture prints well. `e2e/editor-standees.cjs` checks the sheet.

## A prebuilt room or scene

1. Add a `P(id, name, group, w, h, ops)` line to `PREFABS` in `src/core/library.ts`. The group must be in the `GROUPS` list there.
2. The `ops` string uses the recipe language described at the top of that file: `F` for floor, `W` for walls round a rectangle, `L` for a run of wall, `D` for doors, `N` for windows, `S` for secret doors, then `typeId x y [rot] [words]` for objects. Every `typeId` must already exist in `CATALOG`.
3. Raise `Library.PREFABS.length` in `tests/core.test.ts` (rule 7). Nothing else is needed: the self-check validates the recipe.

## A setting

1. Settings are data entries in `src/core/tables/settings.ts`. Core settings sit in the `SETTINGS` array. Most newer ones are made with `add(id, name, blurb, group, from, o)` in the block after `SETTING_GROUPS`, which copies the setting `from` (its kin) and applies the overrides in `o`.
2. Choose a `group` from `SETTING_GROUPS`. Fill in `defaultTerrain`, `floorPalette`, `wallPalette`, `canvas`, `objectPalette`, lighting and the 3D textures.
3. The `generator` field decides how maps are made. For a wilderness, use `wild({...})` (ground, patches, water, sites, flora, scatter, hazards). For a built or cave setting, use `bsp_rooms` or `cellular_caves`, with room themes from `ROOMS` or a dressing from `CAVE_DECOR` in `src/core/generators.ts`.
4. A new setting's own `objectPalette` may list new objects. That is how new objects reach maps without changing old ones.
5. The frozen fingerprint matrix covers the base settings only, so a new setting adds no line to `tests/fingerprints/generators.json`, and that file must not change. Run `npm run fingerprints-new:update` to add six hashes to `tests/fingerprints/settings-new.json`. Check that its diff contains only additions. The map sweep covers a new setting automatically: it must add no line to `tests/sweep/known-failures.txt`.
6. Do not change how an existing generator uses random numbers. Rule 3 in `AGENTS.md` applies.

## Checks, in order

Run these from the repository root. Measure first: `npm run build` and then `npm run check:size` print the raw and gzip size of the Vite bundle (D15). Note both numbers, make the edits, then:

| Command | When | What it proves | What it does not prove |
|---|---|---|---|
| `npm run check` | Every change, before every commit | The type check, every unit test (the frozen base list and unique ids, the self-check rules, generator fingerprints, map sweep), the build, the size limit, the import and platform rules and knip pass: the data is valid, every object has both forms, old maps are unchanged and the editor fits | That the art looks right |
| `npm run e2e` | Anything visible. It needs Playwright's Chromium (`npx playwright install chromium`) or `CHROME_PATH`; never start Microsoft Edge | Nothing throws in a browser; it writes the contact sheets, runs the kit cache check and, on Linux only, compares the screenshots with `e2e/reference/` (`npm run e2e` runs the list in `e2e/run-suite.cjs`) | The look. The compare is skipped on Windows and macOS |
| Open `e2e/out/x-icons-new-tactical.png`, `x-icons-new-parchment.png`, `x-icons-new-painted.png`, `x-sprites-new.png`, `x-prefabs-new.png` and `x-settings-*.png` | Anything visible | Only your own eyes check the art. Name the sheets you opened in your report | The growing sheets (`*-new*`) show every non-creature row and prebuilt added after the base list, and are drawn only when there is something to show. The icon sheet slots each icon by its footprint and repeats the icons at 13.5 px a cell, magnified: judge a small icon there. The sprite sheet draws each at its true billboard size. They are not compared by CI. The three compared sheets (`x-icons-tactical`, `x-sprites`, `x-prefabs`) stop at the last base row (`player_start`) and the last base prebuilt (`dock`), so they must not change; an older object you redraw shows there, but look at it in the editor too. The sheets also skip the first 37 icons, 34 sprites and 7 settings |
| `node e2e/editor-kit-cache.cjs` | An icon in `KIT_ICONS`. `npm run e2e` runs it too; alone, run `npm run build` first | Every `KIT_ICONS` id draws the same pixels from the cache as with the cache bypassed (3 styles, 2 zooms, 4 turns), no copy is cropped, the cache stays within 600 looks and 12,000,000 pixels, and a pan zoomed far in on the forest builds at most 6 copies a frame. Each new id adds looks: if the pan fails, measure the screen's peak cache pixels (`Render2D.kit.cache.stats().pixels`) before raising `KIT_CAP` | Chromium only; Firefox and WebKit skip it |
| `npm run gen-ab` | Any change to a generator or to anything a generator calls (`src/core/generators.ts`, the object tables it reads) | It generates every base setting over the whole map-sweep matrix with `origin/main`'s core and this checkout's, and compares the full saved text, ids included. It must print `0 different`. It catches a shifted object id or an extra random draw that no pinned fingerprint exercises | Settings added after the base list, and first-person pictures |
| `node scripts/fp-ab.cjs` (`npm run fp-ab`) | Any change to what first person draws | It builds main and this checkout and compares 60 Normal frames. A renderer change must print `60 identical, 0 different`. Under D12, an art-only pull request may end with some frames different, as long as it lists the objects it redrew and attaches before and after screenshots at Normal and High | High detail, walking and doors |
| `npm run screenshots:fetch -- <PR number>` | After CI's browser tests ran on the pull request | It downloads CI's Linux screenshots to `_local/ci-shots/pr<NN>/` and lists those that differ, each with a diff image. Look at every one, then run the same command with `--accept`. Never accept screenshots from Windows or macOS | |

**The lesson from #123: look at the sheets yourself.** CI compares only `x-icons-tactical`, `x-sprites` and `x-prefabs` among the contact sheets; the Parchment and Painted icon sheets are never compared. The compare uses pixelmatch, which detects and ignores anti-aliased pixels (`includeAA` is false by default). A change made only of thin ink lines is mostly anti-aliased pixels, so it can pass CI unnoticed.

## Before the pull request

- Run `npm run build` and `npm run check:size` again. Put the Vite bundle's raw and gzip size before and after in the description, in bytes, as `check:size` prints them (D15). A pull request that adds more than 25 KB (25,600 bytes) says why. For scale, #123 redrew 42 objects with the kit for 1,609 bytes, about 38 per object.
- Speed, 2D: for a redraw of existing objects, time the first draw at a new zoom (an empty kit cache) in all three styles, on the forest sample and on the busiest level, as well as warm redraws. `createCache().present` redraws the whole level at every new zoom step, so a cold kit cache is what a DM pays at each settled zoom. Batch 2 was within 15 percent warm but +20 to +23 percent cold in Parchment on the forest sample (about 7 ms a step). The cause is the Parchment ink wash (a clip and a second stroke on every kit part), drawn once for each look, and Parchment keeps up to eight looks of an object where the other styles keep one. So an object that stands many times on a map, such as a tree or a bush, costs most there: count each extra kit part on such an object.
- Confirm that `git diff --exit-code origin/main -- tests/fingerprints/generators.json tests/sweep/known-failures.txt` prints nothing, and that `npm run gen-ab` prints `0 different` (D13).
- Add a line under `## [Unreleased]` in `CHANGELOG.md`, in plain words for the DM, under `### Added` (a redraw of existing objects goes under `### Changed`). Developer-only detail goes under `### For developers`.
- Work on a branch and open a pull request. Do not tag, release or publish the site.
- Say what you verified and what you did not. The owner has tried and used the editor quite a bit (2026-12-19), but agents' browser runs are scripted, headless and drawn in software, and a change an agent makes has not been tried by a person until the owner tries it.

## Optional: a Bird's-eye model

The Bird's-eye viewer, built from `src/birdseye/` (the page is `birdseye/index.html`), draws an object that has no model as a plain box or a flat plate, so a model is never required. The viewer is outside the editor and its size limit.

1. Add `typeId(k, w, h) { ... }` to `PROPS`. `k` comes from `kit(g)`: `k.box(x, y, z, sx, sy, sz, col, o)`, `k.cyl(x, y, z, r, h, col, o)`, `k.ball(x, y, z, r, col, o)`, `k.rod` and `k.spike` (from one point to another), `k.cone`, `k.lathe(x, y, z, pts, col, o)`, `k.mesh(geo, col, x, y, z, sx, sy, sz, o)` and `k.flame(x, y, z, s)`. Units are cells, y is up and the front is +z. Take colours from the object's icon and sprite, through `C` and `RAMP`. Reuse a shape from `GEO` or `lathe(pts, n)` before you build new geometry.
2. Options in `o`, read by `kit(g)` and `mat(color, o)`: `{ small: true }` casts no sun shadow, which halves a detail's draw calls, so use it on every small detail. `{ low: true }` picks cheaper geometry for `cyl`, `ball` and `rod`. `{ thin: true }` makes a spike four-sided. `{ flat: true }` turns off the shadow of a `box` or `mesh` that lies flat. `{ seg: n }` turns a lathe with n sides instead of 18. `{ ds: true }` draws both faces. An `emissive` number, as in `{ emissive: 0.5 }`, makes a part glow.
3. Flat parts: take each flat part's height from the `LAYER` table in `src/birdseye/data.ts`. Add a new name there, at least 0.002 from every other flat part that can share a cell, instead of typing a number into `PROPS`. Never change an existing value: older maps draw at those heights. Two flat parts at one height in the same cell flicker, as the web on deep water did until #130. A 0.002 gap holds only up to about 34 units of camera distance with the default near plane. So a flat part that lies on or under other flat parts also goes into the `STACKING` set (in `src/birdseye/frame.ts`), which makes the overview move its near plane out (`fitNear`) on any map that holds one. A flat layer kept out of `STACKING`, such as moving water or lava, needs a gap of at least 0.006 instead.
4. Draw calls: from the repository root, run `node e2e/birdseye-effects.cjs`. Its batching guard fails when the every-object map, which holds one of each object, draws in more than `BATCHED_CALLS * 1.25` calls. A part with an odd colour or shape cannot share a draw call. When a model adds calls, set `BATCHED_CALLS` to the new measured count and add a comment line above it saying why.
5. Speed: the rule of the model batches (#125 to #130) is that a real map's overview frame may be at most 10 percent slower than main and 20 percent slower than `cb852c1` (main before the first model batch). Those pull requests measured interleaved A/B ratios in headless Chromium on SwiftShader, three runs per map; no committed script runs that comparison or enforces the rule. `node e2e/birdseye-effects.cjs --frames` (from the repository root) prints one checkout's frame times for the showcase and the largest and busiest sample maps, so run it on both checkouts and compare the ratios. Software rendering gives ratios, not real speeds.

Sources: the "Adding content" table in `docs/ROADMAP.md`, `AGENTS.md`, `docs/SCHEMA.md`, `docs/TESTING.md`, "Shaded sprites" in `docs/FIRST-PERSON.md`, "Settled on 2026-12-12" in `docs/TRANSITION.md` and `docs/plans/2026-12-12-art-content-run.md`.
