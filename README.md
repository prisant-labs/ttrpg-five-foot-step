# Gridwalk

A battle map editor with a first-person walkthrough, for tabletop game masters. Draw a map on a grid in any of 33 settings, drop in prebuilt rooms, generate a layout from a seed, then walk it.

All art is generated in code. No official D&D art, names or logos are used.

New here? Read `docs/TRANSITION.md` first.

## What is in this repo

| Piece | Where | State |
|---|---|---|
| **Phase 1 editor** | `legacy/` | The finished tool: one self-contained HTML file with a 2D editor, first-person view, generators and a prebuilt library |
| **Phase 2 app** | `src/` | A working foundation on Vite, React, TypeScript, PixiJS and React Three Fiber. Not at feature parity; see `docs/ROADMAP.md` |
| **Prototypes** | `prototypes/` | The Style Lab (six looks compared) and the three.js 3D Spike. Reference only |

Both apps share one data core and one save format (`docs/SCHEMA.md`).

## Run it

```
npm install
npm run check          # type-check, 16 unit tests, both builds
npm run dev            # phase 2 app; open the URL it prints
npm run build-legacy   # phase 1 editor into dist-legacy/gridwalk.html; open it in a desktop browser
```

Built and tested with Node 22, Vite 8, React 19, TypeScript 7, PixiJS 8, three 0.187, React Three Fiber 9, Vitest 5, Playwright 1.65.

Browser tests (optional):

```
npx playwright install chromium     # or set CHROME_PATH to an installed Chrome
npm run e2e                         # phase 1 editor
npm run e2e:app                     # phase 2 app
```

They print results and write screenshots, including contact sheets of every icon, sprite, prebuilt and setting, to `e2e/out/`.

## Layout

```
legacy/                Phase 1 sources, nine sections plus head.html
  01-model.js            schema, floors, settings, object catalog, migration
  01b-library.js         prebuilt rooms and scenes
  02-history.js          undo and redo
  03-editor.js           tools, selection, levels, prebuilt stamping
  04-render2d.js         Canvas 2D renderer: icons and the three styles
  05-raycaster.js        first-person renderer
  06-generators.js       seeded generators and sample maps
  07-ui.js  08-io.js     panels and dialogs; save, load, export, self-check
src/core/              The renderer-independent heart
  gridwalk-core.js       GENERATED from legacy/ (model, library, history, generators). Do not edit.
  gridwalk-core.d.ts     Hand-written TypeScript contract for the schema and the core API
  nav.ts                 Grid collision, strict TypeScript
src/store.ts           One zustand store; every edit goes through the op history
src/render2d/          PixiJS editor view
src/render3d/          React Three Fiber view (buildLevel.ts is pure data, Scene3D.tsx is the view)
tests/                 Vitest
e2e/                   Playwright scripts for both apps
public/maps/           The 15 sample maps as JSON
prototypes/            style-lab/ and spike3d/
scripts/               sync-core.mjs, build-legacy.sh, create-issues.sh
docs/                  TRANSITION, ROADMAP, SCHEMA, HISTORY, BACKLOG
CLAUDE.md              Instructions Claude Code loads every session
```

## How the pieces fit

The map is one plain JSON object. Views never change it directly. They call an action, the action builds a small before/after op, the history applies it, and the views redraw. Undo and redo replay the same ops. Because of that, opening a door in a 3D view shows up in 2D and can be undone.

Content is data: a floor, an object, a setting or a prebuilt is a table entry, and none of them changes the save format. The "Adding content" table in `docs/ROADMAP.md` says which tables to touch.

After editing `legacy/01-model.js`, `01b-library.js`, `02-history.js` or `06-generators.js`, run `npm run sync-core` so the phase 2 app sees the change.

## Controls

Phase 1 editor: V select, B brush, M room, W wall, D door, O object, P prebuilt, R rotate, Tab first person, ? for the full list. In first person: WASD, mouse to look, E for doors and stairs.

Phase 2 app: drag paints with the chosen tool; Shift+drag or right drag pans; wheel zooms; Ctrl+Z and Ctrl+Shift+Z undo and redo. In 3D walk: click to capture the mouse, WASD, Shift to run, E for doors.

## License

None yet. Until one is added, all rights are reserved by the owner.
