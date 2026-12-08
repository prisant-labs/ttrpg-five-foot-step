# Changelog

All notable changes to this project are recorded here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Version numbers will follow [Semantic Versioning](https://semver.org/) once there is a first release.

## [Unreleased]

### Added

- First person feels alive. Fire-like lights (torch, brazier, campfire, fireplace, bonfire, fire, candles, chandelier, forge) flicker smoothly, lava flickers gently, and the other lights hold steady. Doors now take a quarter of a second to open and close: a wood or iron door slides along its edge, a double door parts from the middle, and a portcullis rises. The door still opens or closes at once for movement and for Undo, and only the drawing is animated. The doors slide or rise rather than swing on a hinge, because a true swing needs a rotated wall segment in the ray loop. That is a possible follow-up.
- A **Reduce motion** checkbox in the Help panel (the `?` button) turns off flicker and door animation. It follows your system setting until you tick or untick it, and a "Follow system setting" button returns to that. The choice is saved on this device under `gridwalk.reduceMotion`.
- `Model.flicker(t, phase, amount)` in the shared core: a smooth, deterministic flicker multiplier (no random source and no clock). Test hooks `Gridwalk.Raycaster.setReduceMotion`, `lightAt` and `doorAnims`, and a browser check that is the first to use Playwright's fake clock.
- A **Player copy** option in the Export PNG dialog. It exports a map the DM can hand to players or put on a screen: secret doors are drawn as plain wall, and concealed traps (pit, spike trap, pressure plate, collapsing floor, bear trap, arrow trap, warding glyph, poison gas, falling rocks, quicksand), the monster spawn, boss and note pin markers, object labels and cell notes are left out. Visible hazards such as lava, deep water and a chasm stay, and so do locked doors. The file name gets a `-player` suffix before the size, and the Labels checkbox is disabled while it is ticked. Your map is not changed. Catalog entries can now carry a `dmOnly` flag, which is never saved, so there is no schema change.
- A **Share** button in the editor's top bar. It makes a link that opens the same generated map on the public site: the link carries the setting, seed and generator options (size, levels, object density, hazards), not the map. The dialog says what it can honestly promise. A map that still matches its seed gets a link and "Anyone who opens this link gets this exact map." An edited map gets a link to the original layout, with a note that edits are shared by saving the file. A hand-drawn map gets no link. Opening a link builds the map without the setting picker, warns when the link was made with an older generator, and leaves the autosave alone. Pasting a link into a tab that is already open asks before it replaces the map. Links from strangers are read as plain text only. Full-map links (the whole map compressed into the address) are not part of this change.
- `GENERATOR_VERSION` and the link functions `encodeLink`, `decodeLink`, `mapFromLink`, `recoverLink` and `linkReproduces` in the shared core, with `tests/share-link.test.ts`, a share-link self-check entry and browser checks. Bump `GENERATOR_VERSION` whenever an intended change alters what an existing seed generates.
- A **3D** button in the editor's top bar. On the website it shows the current map and level in the 3D Spike inside the editor, with Refresh, Open in new tab ↗ and Back to 2D buttons. Esc goes back to 2D.
- The handoff from the claude.ai build chat (29 November to 3 December 2026): the phase 1 single-file editor, the phase 2 Vite and React foundation, the Style Lab and 3D Spike prototypes, 15 sample maps, unit tests, browser tests and docs.
- Repo scaffolding: `AGENTS.md` with `CLAUDE.md` importing it, `.gitattributes`, `.editorconfig`, this changelog, and issue and pull request templates.
- The GitHub Pages site, live at https://projects.prisantlabs.com/ttrpg-five-foot-step/.
- `npm run build:site`, which assembles the GitHub Pages site into `_site/`. The phase 1 editor is at the site root and the phase 2 app is at `/next/`.

### Changed

- Natural caverns looks distinct in first person: warm lantern light on pale limestone, dripstone curtains that taper down the walls, and a rough rock ceiling dotted with stalactite bases. Before, it was a murky grey close to Dungeon.
- Fungal grotto looks distinct in first person: a dark, cool teal atmosphere, glowing shelf fungus on the walls and glowing spores on the ceiling. Wall and ceiling textures can now carry a glow layer that stays bright in the dark; textures without one render exactly as before.
- Dwarven landscape looks distinct in first person: warmer and brighter lamplit light, carved walls with a rune band and bronze inlay, and a ribbed vaulted ceiling. Before, it looked almost the same as Dungeon. Settings can now carry an optional light `tint`; settings without one render exactly as before.
- The top bar no longer squeezes its button groups until they overlap. The level tabs give way first and scroll, and the "battle map editor" subtitle hides below 1600 px.
- The setting picker uses a landscape layout on desktop: the settings fill the left and the map options stay in view on the right. On narrow or portrait windows it falls back to one column.
- A new map starts with a generated starter layout by default, so double-clicking a setting shows that setting instead of an empty grid. The editor remembers if you switch to blank maps.
- The Pages workflow now calls `npm run build:site` instead of assembling the site inline, and puts the phase 1 editor at the root instead of the phase 2 app.
- The CI job is named `build-and-test`.
- The product is renamed from the working name Gridwalk to Five Foot Step in page titles, app headers, the prototypes, the docs and the npm package name. Internal storage keys, the default seed and file names keep the old name, so existing saves and seeds still work.
