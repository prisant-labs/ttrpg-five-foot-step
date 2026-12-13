---
name: add-content
description: Use when adding a floor, an object, a prebuilt room or scene, or a setting to the Five Foot Step phase 1 editor's library. Lists the exact tables to touch, the commands to run, the contact sheets to look at, and the content rules.
---

# Adding content to the phase 1 editor

All content is a data entry in `legacy/`. None of it changes the save format, so none of it needs a `SCHEMA_VERSION` bump. New features go into phase 1 first (decision D4), so work in `legacy/`, never in `src/`. `src/core/gridwalk-core.js` is generated: never edit it by hand.

## Rules that apply to every kind

1. No official or copyrighted D&D material: no official art, logos, stat blocks or text. Creature names must come from the System Reference Document or common folklore. Never use names it leaves out, such as beholder or mind flayer.
2. Add new ids. Never rename or change an existing id, because saved maps refer to them.
3. D11: all art is drawn in code. No image files, no bundled art packs. Texture and sprite drawing functions use the 64-unit design grid `T`, never the buffer size `TS`, so they draw correctly at both detail sizes.
4. D13: new content must not change existing maps. Do not add a new object to any existing setting's `objectPalette`, to any existing room theme in `ROOMS`, to `CAVE_DECOR`, or to any existing prebuilt recipe. `tests/fingerprints/generators.json` must not change in a content pull request. If it changes, you touched a generator by accident.
5. Every object needs a 2D icon in `ICONS` and, unless it lies flat, a first-person sprite in `SPRITES`. The in-app self-check and `npm test` fail otherwise.
6. Do not use `Math.random`, `Date` or `Math.sin`-style hashing in anything a generator calls.
7. Do not touch `legacy/05-raycaster.js` drawing code beyond adding a `SPRITES` or `FLOOR_OF` entry unless you also follow the first-person rule in `AGENTS.md` (run `npm run fp-ab` before and after; Normal detail must stay pixel-identical, apart from an art-only pull request as described in D12).

## A floor

1. Add an entry to `TERRAINS` in `legacy/01-model.js`. Copy the shape of a neighbour: `terrainId`, `name`, `passable`, `difficult`, `color`, `pattern`, `blend`.
2. In `legacy/04-render2d.js`, give the 2D view a pattern: either use an existing name from `PATTERNS`, or add a line in `PSPEC` (or `TEXNAME` when the floor reuses a named texture).
3. In `legacy/05-raycaster.js`, add a line for the floor in `FLOOR_OF` so first person has a floor texture.
4. A floor is only offered in a setting when that setting's `floorPalette` lists it. D13 says do not add it to an existing setting. A new setting may list it.

## An object

1. Add an entry to `CATALOG` in `legacy/01-model.js`, using the `entry(typeId, category, name, w, h, blocksMovement, blocksSight, sprite, settings, extra)` helper. The category must be one of the ids in `CATEGORIES`. Leaving `settings` unset means the object is offered in every setting's picker, which is allowed. Putting it in an existing setting's `objectPalette` is not (D13).
2. Draw the map icon in `ICONS` in `legacy/04-render2d.js`, keyed by the same `typeId`. It must look right in the Tactical, Parchment and Painted styles.
3. Draw the first-person sprite in `SPRITES` in `legacy/05-raycaster.js`, keyed by the same `typeId` (the `sprite3d.gen` name). Skip this only when the object lies flat, such as a rug or a floor hazard.
4. A new category also needs an entry in `CATEGORIES`.

## A prebuilt room or scene

1. Add a `P(id, name, group, w, h, ops)` line to `PREFABS` in `legacy/01b-library.js`. The group must be in the `GROUPS` list there.
2. The `ops` string uses the recipe language described at the top of that file: `F` for floor, `W` for walls round a rectangle, `L` for a run of wall, `D` for doors, `N` for windows, `S` for secret doors, then `typeId x y [rot] [words]` for objects. Every `typeId` must already exist in `CATALOG`.
3. Nothing else is needed. The self-check validates the recipe.

## A setting

1. Settings are data entries in `legacy/01-model.js`. Core settings sit in the `SETTINGS` array. Most newer ones are made with `add(id, name, blurb, group, from, overrides)` in the block after `SETTING_GROUPS`, which copies an existing setting (its kin) and overrides what differs.
2. Choose a `group` from `SETTING_GROUPS`. Fill in `defaultTerrain`, `floorPalette`, `wallPalette`, `canvas`, `objectPalette`, lighting and the 3D textures.
3. The `generator` field decides how maps are made. For a wilderness, use `wild({...})` (ground, patches, water, sites, flora, scatter, hazards). For a built or cave setting, use `bsp_rooms` or `cellular_caves`, with room themes from `ROOMS` or a dressing from `CAVE_DECOR` in `legacy/06-generators.js`.
4. A new setting's own `objectPalette` may list new objects. That is how new objects reach maps without changing old ones.
5. Do not change how an existing generator uses random numbers. Rule 3 in `AGENTS.md` applies.

## Commands, in order

Run these from the repository root.

1. Measure the size first: `npm run build-legacy`. Note the byte count of `dist-legacy/gridwalk.html`. The budget is 1,500,000 bytes (D15, raised on 2026-12-12).
2. Make the edits.
3. `npm run sync-core` whenever you edited `01-model.js`, `01b-library.js`, `02-history.js` or `06-generators.js`.
4. `npm run check`. This runs the type check, all tests, both builds and the size budget. It must pass before every commit.
5. `npm run e2e`. It needs Chromium (`npx playwright install chromium`) or the `CHROME_PATH` variable.
6. Open the contact sheets in `e2e/out/` and look at them: `x-icons-*.png` (one per style), `x-sprites.png`, `x-prefabs.png` and `x-settings-*.png`. Green tests do not prove the art looks right. Say in your report which images you looked at.
7. Run `npm run build-legacy` again and note the new size.

## Before the pull request

- Put the editor size before and after in the pull request description, in bytes, with the room left under 1,500,000 (D15). A pull request that adds more than 25 KB to the editor says why in its description.
- Confirm that `tests/fingerprints/generators.json` is unchanged (D13).
- Add a line under `## [Unreleased]` in `CHANGELOG.md`, in plain words for the DM, under `### Added`. Developer-only detail goes under `### For developers`.
- Work on a branch and open a pull request. Do not tag, release or publish the site.
- Say what you verified and what you did not. Nobody has yet tried the editor with a real mouse and GPU.

Sources: the "Adding content" table in `docs/ROADMAP.md`, `AGENTS.md`, `docs/SCHEMA.md`, `docs/TESTING.md`, and "Settled on 2026-12-12" in `docs/TRANSITION.md`.
