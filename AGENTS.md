# Five Foot Step

This file is the canonical agent instructions for the repo. `CLAUDE.md` only imports it. The product is Five Foot Step (repo `ttrpg-five-foot-step`). It was built under the working name Gridwalk, and some internal names keep it on purpose: the `gridwalk.*` localStorage keys (renaming them would orphan saved maps), the default generator seed `"gridwalk"` (renaming it would change every default map), and the `window.Gridwalk` and `window.__gridwalk3d` test hooks. Use Five Foot Step in anything a person reads.

Battle map editor with a first-person walkthrough, for a tabletop game master. The owner is a D&D DM, not a full-time engineer: explain trade-offs plainly and keep changes small and verifiable.

## Two apps in one repo

- **Phase 1 editor** (`src/editor/`, with the data core in `src/core/`): the finished tool. Four of its nine sections (the data core) are TypeScript modules in `src/core/`, the other five (`editor.ts`, `render2d.ts`, `raycaster.ts`, `io.ts`, `ui.ts`) are TypeScript modules in `src/editor/`, where `main.ts` is the page's entry. R1.6 converted all ten files from JavaScript, and the `.d.ts` stand-ins are gone. The modules import one another directly, with no build plugin and no re-export file, and the `legacy/` folder is gone (R1.5 S6). Vite builds them into `dist/` (an `index.html` and its JavaScript in `assets/`, all relative paths: the editor's own file and `platform-*.js`, the platform layer it shares with the Bird's-eye page). This is what gets used at the table, and what the website serves. It is no longer one self-contained file: the owner answered OD-12 on 2026-12-19 with "stop building the one-file copy", so the one-file build is gone. Do not add a framework or an external request to it, and no build step beyond the Vite build.
- **The TypeScript side** (`src/`): the data core's shared types (`src/core/types.ts`), `nav.ts`, and the editor's entry module. The React, PixiJS and React Three Fiber app was retired in R1.3 F4 (nothing in it shipped). `three` stays for Bird's-eye.

Both share one data core: the real TypeScript modules `src/core/model.ts`, `library.ts`, `history.ts` and `generators.ts`. The editor's modules import from them, and `src/core/index.ts` (it re-exports the four modules, `types.ts` and `nav.ts`) is the one door the tests reach them through: they import `../src/core`.

## Commands

```
npm install
npm run dev            # the editor, served by Vite
npm test               # vitest: schema, migration, generators, prebuilts, history, collision, generator fingerprints, map sweep, share-link fuzzing, property tests, load order
npm run coverage       # the same tests with a coverage report in the terminal and in coverage/; it reports only, sets no threshold and is not part of check
npm run typecheck
npm run build          # the Vite build of the phase 1 editor into dist/ (index.html + assets/)
npm run check:size     # measures dist/ against size-budget.json (limits = a measurement plus 15 percent; a limit is raised on purpose, in a pull request that says why)
npm run check:deps     # the import rules of src/ (dependency-cruiser)
npm run check          # typecheck + test + build + check:size + check:deps. Run before every commit.
npm run fingerprints:update  # rewrite tests/fingerprints/generators.json; only after an owner-requested generator change (rule 3), with a CHANGELOG line. A literal hash in the test (FROZEN_SHA256) refuses it otherwise: docs/TESTING.md has the steps
npm run sweep:update   # rewrite tests/sweep/known-failures.txt; only when a known generator bug was fixed, never to hide a new one
npm run build:site     # assemble the GitHub Pages site into _site/ (runs the Vite build first; the editor is dist/ at the site root)
npm run e2e:birdseye   # the Bird's-eye browser checks in their own CI job, then 16 reference pictures compared with e2e/reference/birdseye/ (Linux only; references accepted from CI: docs/TESTING.md)
npm run e2e            # browser checks of the phase 1 editor (the Vite build), opened over a local server (needs Chromium, see below); on Linux also compares 18 screenshots with e2e/reference/. Includes e2e/site-smoke.cjs, which builds _site/ and opens it under /ttrpg-five-foot-step/
npm run screenshots:fetch -- <PR number>  # download a PR's CI screenshots and list those that differ; add --accept to refresh just those references
npm run screenshots:accept -- <folder>  # refresh all 18 references from a downloaded e2e-screenshots artifact (never from Windows or macOS)
npm run fp-ab          # builds the baseline in scripts/fp-ab.baseline and this checkout (always with Vite, fresh); Normal first person must draw byte-identical frames (prints 60 identical, 0 different)
npm run gen-ab         # generates every base setting over the whole map-sweep matrix with origin/main's core and this checkout's, ids included; must print 0 different (an argument names another ref)
```

Browser tests use Playwright. Either `npx playwright install chromium` once, or set `CHROME_PATH` to an installed Chrome. They print results and write screenshots to `e2e/out/`; look at the screenshots when a change is visual. Every browser script opens the editor from a local server (`e2e/serve.cjs`, port 4791), which serves the Vite build in `dist/` (`FFS_E2E_TARGET=legacy` serves the old one-file copy until C1). No script opens a `file:` page: `FILE_EXCEPTIONS` in `e2e/browser.cjs` is empty, and `e2e/editor-file-guard.cjs` proves every `file:` address is refused. Set `FFS_E2E_PORT` to give a script another port, so two different scripts can run at once. Set `FFS_E2E_SOFTWARE=1` to draw on the CPU for a local pixel comparison.

## Where things live

```
src/core/model.ts        schema, migrate(); imports the tables below and re-exports them
src/core/tables/terrains.ts floors (TERRAINS)
src/core/tables/settings.ts settings (SETTINGS, SETTING_GROUPS) and the block that adds the newer ones
src/core/tables/catalog.ts  the object catalog: CATALOG and the helpers that write its rows (entry, bb, flat, cr, door)
src/core/library.ts      prebuilt rooms and scenes (PREFABS) and their recipe language
src/core/history.ts      undo and redo as before/after ops
src/editor/editor.ts     tools, selection, clipboard, levels, prebuilt stamping  (was legacy/03-editor.js)
src/editor/render2d.ts   Canvas 2D: icons (ICONS), floor patterns, Tactical / Parchment / Painted styles
src/editor/raycaster.ts  first person: textures, doors, hazards, sound, input
src/editor/sprites.ts    the billboard sprites (SPRITES) and their drawing kit, with the lane blocks (R1.9 X4)
src/editor/fp-render.ts   first person drawing: render() and its helpers, and the state they own; imports only src/core/, fp-shared.ts and render2d.ts, and uses no document or window, also through globalThis or self (a worker must be able to run it; check:deps enforces both, but does not check calls into Render2D: the worker step should move rgbOf and mix into a small colour module)
src/editor/fp-shared.ts   the types and constants that raycaster.ts and fp-render.ts share (T, the edge codes, the door and ripple constants)
src/core/generators.ts   seeded map generators and sample maps
src/editor/ui.ts         panels, dialogs, shortcuts  (was legacy/07-ui.js)
src/editor/io.ts         save, load, export, autosave, the in-app self-check, start()  (was legacy/08-io.js)
src/editor/main.ts       the page's entry: window.Gridwalk and the call to start(), runs last
index.html              the page's HTML and CSS; it loads src/editor/main.ts, which imports the editor modules directly
src/core/                the four core modules + index.ts (re-exports, the tests' door) + types.ts (the shared types) + nav.ts
tests/                   vitest             e2e/            Playwright scripts
e2e/serve.cjs            the local server every phase 1 browser script opens the editor from
scripts/fp-ab.baseline   the one word or commit id that npm run fp-ab compares with
prototypes/              Style Lab and the three.js 3D spike (reference only)
docs/                    FEATURES.md, ARCHITECTURE.md, SCHEMA.md, ROADMAP.md, TESTING.md, FIRST-PERSON.md, RELEASING.md, HISTORY.md, BACKLOG.md, TRANSITION.md, research/ (dated reports), plans/ (approved build plans), learn/ (living learning guides)
```

## Rules that must hold

1. **No copyrighted or official D&D material.** No official art, logos, stat blocks or text. All art is generated in code. Creature names from the D&D System Reference Document or common folklore are fine as map labels; the owner accepted the current names on 2026-12-07. Do not add names the System Reference Document leaves out, such as beholder or mind flayer.
2. **Saves stay loadable.** The format is schema v2 (`docs/SCHEMA.md`). Adding a floor, object, setting or prebuilt is a new id and needs no version bump. Changing the shape of saved data needs a `SCHEMA_VERSION` bump, one new `MIGRATIONS` entry, an update to `canonical()` and the types in `src/core/types.ts`, and a migration test. Never edit an old migration.
3. **Generators are deterministic.** Same setting, seed and options must give a byte-identical map. Use only the seeded stream (`g.r()`, `g.int`, `g.pick`); never `Math.random`, `Date` or `Math.sin`-style hashing. Do not change how an existing generator consumes random numbers unless asked: old seeds should keep their maps.
4. **Walls live on cell edges** (`n` and `w` sides only), doors are edges, and floor next to empty space counts as a wall. Read "Rules that are easy to get wrong" in `docs/SCHEMA.md` before touching geometry.
5. **Every edit is an op** through the history, so undo, redo and both renderers stay in step. Do not mutate the map directly from UI code.
6. **Every object needs both forms:** a 2D icon in `ICONS` and, unless it lies flat, a first-person sprite in `SPRITES` (`src/editor/sprites.ts`). The self-check and `npm test` fail otherwise.
7. **Browser calls go through `src/platform/`.** Storage, the clipboard, windows, downloads, file reading, the address hash and the online state are reached only through the `platform` object (`src/platform/index.ts`); `npm run check:deps` fails on `localStorage`, `navigator.clipboard`, `window.open`, a download link, `location.hash` and the rest outside `src/platform/` (`docs/ARCHITECTURE.md`, "The guard").

## Adding content

New objects stay out of existing settings' object palettes, themes and prebuilt recipes, so existing maps do not change (decision D13 in `docs/TRANSITION.md`); `tests/fingerprints/generators.json` must not change in a content pull request. Object art stays drawn in code (D11). Each art or content pull request states the editor's size before and after (D15). A pull request that adds more than 25 KB to the editor says why in its description.

Rows go in your lane's marked block, directly above its end marker (`// ---- end #96`, `// ---- end #46`; creatures stay at the very end of `CATALOG`, which lives in `src/core/tables/catalog.ts`), and one-statement tables (`KIT_ICONS`, `FULLBRIGHT`, `FLOAT`) get one line per lane. `TERRAINS` is append-only. `tests/content/base.json` freezes the original ids, so counts are not pinned in `tests/core.test.ts`: pin your own additions in your own test file. A new browser script goes on its own line in `e2e/run-suite.cjs`. See "Adding content" in `docs/ROADMAP.md`.

The table in `docs/ROADMAP.md` ("Adding content") lists exactly which tables to touch for a floor, object, prebuilt or setting. After adding: `npm run check`, then `npm run e2e` and look at `e2e/out/x-icons-*.png`, `x-sprites.png`, `x-prefabs.png` and `x-settings-*.png`.

## Working agreements

- Before calling something done: `npm run check` passes, and for anything visible you have looked at a screenshot. `docs/TESTING.md` says which command to run when, and what a green run does and does not prove.
- Say what you verified and what you did not. The owner has tried and used the editor quite a bit (2026-12-19), but every browser run an agent makes is scripted, headless and drawn in software, and a change an agent makes has not been tried by a person until the owner tries it; do not claim otherwise.
- Prefer porting behaviour from the phase 1 editor (`src/editor/` and `src/core/`) over inventing new behaviour elsewhere in `src/`. The phase 1 editor is the reference.
- **New features go into phase 1 first** (decision D4, settled 2026-12-09 in `docs/TRANSITION.md`). Put their data logic in the shared core modules (`src/core/model.ts`, `library.ts`, `history.ts`, `generators.ts`), so the port gets it for free. Each exports the names other files use on its last line. UI and drawing code stays in the `src/editor/` modules. The React phase 2 app is gone; its backlog rows are closed or changed in scope.
- Keep `docs/ROADMAP.md` and `docs/SCHEMA.md` current when status or vocabulary changes.
- **First person** (`docs/FIRST-PERSON.md`): every e2e script that screenshots first person pins detail first with `Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 })` and waits for `Gridwalk.Raycaster.debug().fade === 0` before the screenshot. Normal detail must stay pixel-identical: run `npm run fp-ab` before and after any first-person change. The one exception is an art-only pull request (decision D12 in `docs/TRANSITION.md`): it lists what it redrew and attaches before and after screenshots at Normal and High. Detail and smooth scaling are browser preferences (`gridwalk.fpDetail`, `gridwalk.fpSmooth`), never map data. Drawing functions for textures and sprites use the 64-unit design grid `T`, never the buffer size `TS`, so they draw correctly at both sizes.

## Repo conventions

- **`_local/` is gitignored and never committed.** `_local/README.md` maps its folders: session logs in `_local/_session-logs/`, prototype rounds in `_local/designs/`, CI screenshots in `_local/ci-shots/pr<NN>/`, release notes in `_local/release-notes/`, and saved command output in `_local/runs/<date>/`. Write nothing at its top level.
- **Line endings are LF** (`.gitattributes`). The generated-core drift check compares bytes, so do not let an editor rewrite line endings.
- **Do not add a formatter or linter that rewrites `src/editor/` or `src/core/`.** Review compares the built bundle byte for byte, and `npm run check:move` compares moved modules with the frozen sections.
- **Work on a branch and open a pull request.** The owner added this repo to the solo-repo merge list on 2026-12-06, so merges go through the solo-repo merge check (`rules/solo-repo-merges.md` in the owner's global config). Adding a push trigger to `pages.yml` still needs the owner's yes. The owner made the repo public on 2026-12-18.
- **Record user-visible changes** under `## [Unreleased]` in `CHANGELOG.md`, in plain words for the DM. Developer-only details go under `### For developers`. Versions, tags, releases and site publishing follow [docs/RELEASING.md](docs/RELEASING.md); a tag, a GitHub release or a site publish needs the owner's yes.
- **The GitHub Pages site is live** at https://projects.prisantlabs.com/ttrpg-five-foot-step/ (public, like the repo). `npm run build:site` assembles `_site/`, and `.github/workflows/pages.yml` publishes it only when started by hand. Do not add a push trigger or change repo visibility without the owner's yes. The layout is in the README under "Website".
- **License: AGPL-3.0-or-later**, chosen by the owner on 2026-12-07 (`LICENSE`, and the `license` field in `package.json`). The owner confirmed the `-or-later` form over `-only` on 2026-12-08. The repo has been public since 2026-12-18. Do not add a dependency, vendored file or asset whose license is incompatible with the AGPL; MIT, ISC, BSD and Apache-2.0 are fine. Do not edit the `LICENSE` text: GitHub detects the license only from the unmodified file.
