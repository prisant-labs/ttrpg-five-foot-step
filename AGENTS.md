# Five Foot Step

This file is the canonical agent instructions for the repo. `CLAUDE.md` only imports it. The product is Five Foot Step (repo `ttrpg-five-foot-step`). It was built under the working name Gridwalk, and some internal names keep it on purpose: the `gridwalk.*` localStorage keys and the IndexedDB database `gridwalk-kept-maps` (renaming them would orphan saved maps), the default generator seed `"gridwalk"` (renaming it would change every default map), and the `window.Gridwalk` test hook. Use Five Foot Step in anything a person reads.

Battle map editor with a first-person walkthrough, for a tabletop game master. The owner is a D&D DM, not a full-time engineer: explain trade-offs plainly and keep changes small and verifiable.

## One app in one repo

The repository holds one app: the Five Foot Step editor, which includes the Bird's-eye view. The React, PixiJS and React Three Fiber app was retired in R1.3 F4 (retire the React app), because nothing in it shipped.

- **The editor** is TypeScript modules in `src/core/` (the data core), `src/editor/` (the editor itself, where `main.ts` is the page's entry) and `src/platform/` (the one door to the browser). Vite builds them into `dist/`. The build holds the editor's `index.html`, its JavaScript in `assets/`, and the Bird's-eye page in `dist/birdseye/`, all with relative paths. The DM uses this build at the table, and the website serves it. The modules import one another directly, with no build plugin and no re-export file. The old `legacy` folder is gone (R1.5 S6).
- **Bird's-eye** is the 3D view of a map. Its modules are in `src/birdseye/`, its page is `birdseye/index.html`, and its sample maps are in `public/birdseye/maps/`. It runs on `three` from npm, bundled by Vite, and makes no request to another origin.
- **The owner answered OD-12 (the one-file copy) on 2026-12-19** with "stop building the one-file copy". There is no single-file build, so the editor is opened from the website. Do not add a framework to it, and do not add a request to another origin without a switch the owner has approved.

Both views share one data core: the TypeScript modules `src/core/model.ts`, `library.ts`, `history.ts` and `generators.ts`, with the tables `model.ts` imports in `src/core/tables/`. `src/core/index.ts` re-exports the four modules, `types.ts` and `nav.ts`. Tests normally reach the core through it, by importing `../src/core`.

## Sister app: Living Maps

Five Foot Step has a sister app, [Living Maps](https://github.com/prisant-labs/ttrpg-living-maps). Five Foot Step makes and measures a place. Living Maps stages it for the party and remembers what the party has learned. Neither app needs the other to run.

What not to break:

1. **Each app works alone.** Do not add a dependency on the sister app to the build, the tests or the running app.
2. **Change only this repository.** From here, read the sister repository and do not change it. Propose a change to it to the owner.
3. **No copying.** Copy no code or art between the two repositories without the owner's yes. Their licences differ.
4. **One shared agreement.** A link or file that joins the two apps is the one thing both must agree on. Change its format in both repositories in the same round, or not at all.
5. **One browser storage.** Both websites are on the same web address, so they share one browser storage. Do not write or clear a key or database that belongs to the sister app.

## Commands

```
npm install
npm run dev            # the editor, served by Vite
npm run preview        # serves the built dist/ with vite preview
npm test               # vitest: schema, migration, generators, prebuilts, history, collision, generator fingerprints, map sweep, share-link fuzzing, property tests, the platform contract, the proof tools. docs/TESTING.md has the current counts
npm run coverage       # the same tests with a coverage report in the terminal and in coverage/; it reports only, sets no threshold and is not part of check
npm run typecheck      # tsc --noEmit over every file
npm run build          # tsc --noEmit, then the Vite build into dist/ (the editor's index.html and assets/, and dist/birdseye/)
npm run check:size     # measures dist/ against size-budget.json (limits = a measurement plus 15 percent; a limit is raised on purpose, in a pull request that says why)
npm run check:deps     # the import rules of src/ (dependency-cruiser), the platform guard and the first-person worker guard (oxlint)
npm run check:imports  # oxlint: every name a module uses is declared, imported or a built-in. CI runs it; npm run check does not
npm run check:move     # proof M1, the plain form: it proved the R1.5 moves and needs a baseline that still has legacy/, so it fails on main. A new split uses node scripts/check-move.mjs --moved <old file> <new file>...; check:types-only is the matching proof for a conversion to TypeScript (M3)
npm run knip           # unused files, exports and dependencies, report only (--no-exit-code); the knip step inside npm run check fails on any finding
npm run check          # typecheck + test + build + check:size + check:deps + knip. Run before every commit.
npm run fingerprints:update  # rewrite tests/fingerprints/generators.json; only after an owner-requested generator change (rule 3), with a CHANGELOG line. A literal hash in the test (FROZEN_SHA256) refuses it otherwise: docs/TESTING.md has the steps
npm run fingerprints-new:update  # rewrite tests/fingerprints/settings-new.json, the pinned maps of the settings added later; the same care applies
npm run sweep:update   # rewrite tests/sweep/known-failures.txt; only when a known generator bug was fixed, never to hide a new one
npm run build:site     # assemble the GitHub Pages site into _site/ (runs the Vite build first; the editor is dist/ at the site root, Bird's-eye is under birdseye/)
npm run e2e            # browser checks of the editor (the Vite build), opened over a local server (needs Chromium, see below); on Linux also compares 18 screenshots with e2e/reference/. Includes e2e/site-smoke.cjs, which builds _site/ and opens it under /ttrpg-five-foot-step/
npm run e2e:firefox    # the behaviour checks in Firefox (CI job; no screenshots)
npm run e2e:webkit     # the behaviour checks in WebKit (CI jobs; no screenshots)
npm run e2e:birdseye   # the Bird's-eye browser checks in their own CI job, then 16 reference pictures compared with e2e/reference/birdseye/ (Linux only; references accepted from CI: docs/TESTING.md)
npm run screenshots:fetch -- <PR number>  # download a PR's CI screenshots and list those that differ; add --accept to refresh just those references
npm run screenshots:accept -- <folder>  # refresh all 18 references from a downloaded e2e-screenshots artifact (never from Windows or macOS)
npm run fp-ab          # builds the baseline in scripts/fp-ab.baseline and this checkout (always with Vite, fresh); Normal first person must draw byte-identical frames (prints 60 identical, 0 different)
npm run b3d-ab         # draws Bird's-eye's fixed camera shots with a baseline build and this checkout in software; every shot must be pixel-identical
npm run gen-ab         # generates every base setting over the whole map-sweep matrix with origin/main's core and this checkout's, ids included; must print 0 different (an argument names another ref)
npm run backlog:page   # rebuild the backlog page from docs/BACKLOG.md
```

CI also runs four commands that are not part of `npm run check`. They are `npm run build:site`, `npm run check:imports`, and `node scripts/check-build-repro.mjs` (two builds must give identical hashes). The fourth is `node scripts/check-syntax.mjs` (`node --check` on every file under `e2e/` and `scripts/`).

Browser tests use Playwright. Either `npx playwright install chromium` once, or set `CHROME_PATH` to an installed Chrome. They print results and write screenshots to `e2e/out/`; look at the screenshots when a change is visual. Every browser script opens the editor from a local server (`e2e/serve.cjs`, port 4791), which serves the Vite build in `dist/`. No script opens a `file:` page: `FILE_EXCEPTIONS` in `e2e/browser.cjs` is empty, and `e2e/editor-file-guard.cjs` proves every `file:` address is refused. Set `FFS_E2E_PORT` to give a script another port, so two different scripts can run at once. Set `FFS_E2E_SOFTWARE=1` to draw on the CPU for a local pixel comparison.

## Where things live

```
index.html               the editor page's HTML and CSS; it loads src/editor/main.ts, which imports the editor modules directly
birdseye/index.html      the Bird's-eye page; it loads src/birdseye/main.ts
src/core/model.ts        schema, migrate(); imports the tables below and re-exports them
src/core/tables/terrains.ts  floors (TERRAINS)
src/core/tables/settings.ts  settings (SETTINGS, SETTING_GROUPS) and the block that adds the newer ones
src/core/tables/catalog.ts   the object catalog: CATALOG and the helpers that write its rows (entry, bb, flat, cr, door)
src/core/library.ts      prebuilt rooms and scenes (PREFABS) and their recipe language
src/core/history.ts      undo and redo as before/after ops
src/core/generators.ts   seeded map generators and sample maps
src/core/index.ts        re-exports the core, types.ts and nav.ts: normally the tests' door
src/core/types.ts        the shared types of the data core; nav.ts holds buildNav and canStand
src/core/open-rooms.ts   moves furniture that closes off a room on a new map; maps from a v=4 link depend on it, so its result is frozen
src/core/shapes.ts       what shape a finished level has, and which maps Choose a shape shows (#405)
src/editor/editor.ts     tools, selection, clipboard, levels, prebuilt stamping  (was legacy/03-editor.js)
src/editor/render2d.ts   Canvas 2D: icons (ICONS), floor patterns, Tactical / Parchment / Painted styles
src/editor/raycaster.ts  first person: textures, doors, hazards, sound, input
src/editor/fp-render.ts  first person drawing: render() and its helpers, and the state they own (see below the block)
src/editor/fp-shared.ts  the types and constants that raycaster.ts and fp-render.ts share (T, the edge codes, the door and ripple constants)
src/editor/sprites.ts    the billboard sprites (SPRITES) and their drawing kit, with the lane blocks (R1.9 X4)
src/editor/ui.ts         panels, dialogs, shortcuts  (was legacy/07-ui.js)
src/editor/io.ts         save, load, export, autosave, the in-app self-check, start()  (was legacy/08-io.js)
src/editor/print-map.ts  true-scale print: the page planner and the drawing of one page (issue #33)
src/editor/print-dialog.ts  the Print at one inch a square dialog; its caller hands it the dialog and print helpers
src/editor/earlier-maps.ts  the rules for keeping earlier maps: which maps get a record, and when the autosave slot may be given to another map
src/editor/home-dialog.ts  Home: the kept maps as picture cards, New map, Open a file and the samples; ui.ts hands it every way to open a map
src/editor/shape-finder.ts  the twelve maps by shape in the New map window (#405)
src/editor/seeds.ts      the random seed of a new map, and which seeds get open rooms
src/editor/tv-mode.ts    TV mode: the bank-card step, and one level full screen at one square to one inch, always the Player copy (issue #39)
src/editor/types.ts      the shared types of the editor modules
src/editor/main.ts       the page's entry: window.Gridwalk and the call to start(), runs last
src/platform/            the one door to the browser: index.ts picks the adapter, types.ts is the interface, web-*.ts is the web adapter, desktop.ts is a stub for a desktop app that is not approved
src/birdseye/            Bird's-eye, in TypeScript on three from npm: main.ts is the entry; models, geometry, materials, effects, fly, walk, photo and the rest each hold one part
public/birdseye/maps/    the eight Bird's-eye sample maps, shipped at birdseye/maps/
prototypes/              Style Lab, and the redirect page and fixture scripts left from the 3D spike (reference only)
tests/                   vitest             e2e/            Playwright scripts
e2e/serve.cjs            the local server every browser script opens the editor from
scripts/                 the proof tools (check-*.mjs, fp-ab, b3d-ab, gen-ab), build-site.mjs and the CI helpers
scripts/fp-ab.baseline   the one word or commit id that npm run fp-ab compares with
config/                  dependency-cruiser and oxlint rules; size-budget.json and knip.json sit at the root
docs/                    FEATURES.md, ARCHITECTURE.md, SCHEMA.md, ROADMAP.md, TESTING.md, FIRST-PERSON.md, RELEASING.md, HISTORY.md, BACKLOG.md, TRANSITION.md, research/ (dated reports), plans/ (build plans, approved or marked proposed), learn/ (living learning guides)
```

`src/editor/fp-render.ts` imports only `src/core/`, `fp-shared.ts` and `render2d.ts`. It uses no `document` or `window`, also not through `globalThis` or `self`, because a worker must be able to run it. `npm run check:deps` enforces both rules. It does not check calls into Render2D, so the worker step should move `rgbOf` and `mix` into a small colour module.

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
- Say what you verified and what you did not. The owner has tried and used the editor quite a bit (2026-12-19). Every browser run an agent makes is scripted, headless and drawn in software. A change an agent makes has not been tried by a person until the owner tries it, so do not claim otherwise.
- **There is one editor, so new features go into it** (decision D4, new features go into the editor first, settled 2026-12-09 in `docs/TRANSITION.md`; section 1.7 of the modernization plan replaced its wording after the React app was retired). Put data logic in the shared core modules (`src/core/model.ts`, `library.ts`, `history.ts`, `generators.ts`), each of which exports the names other files use. UI and drawing code stays in the `src/editor/` modules. Browser features go through `src/platform/` (rule 7).
- Keep `docs/ROADMAP.md` and `docs/SCHEMA.md` current when status or vocabulary changes.
- **First person** (`docs/FIRST-PERSON.md`): every e2e script that screenshots first person pins detail first with `Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 })` and waits for `Gridwalk.Raycaster.debug().fade === 0` before the screenshot. Normal detail must stay pixel-identical: run `npm run fp-ab` before and after any first-person change. The one exception is an art-only pull request (decision D12 in `docs/TRANSITION.md`): it lists what it redrew and attaches before and after screenshots at Normal and High. Detail and smooth scaling are browser preferences (`gridwalk.fpDetail`, `gridwalk.fpSmooth`), never map data. Drawing functions for textures and sprites use the 64-unit design grid `T`, never the buffer size `TS`, so they draw correctly at both sizes.

## Repo conventions

- **`_local/` is gitignored and never committed.** `_local/README.md` maps its folders: session logs in `_local/_session-logs/`, prototype rounds in `_local/designs/`, CI screenshots in `_local/ci-shots/pr<NN>/`, release notes in `_local/release-notes/`, and saved command output in `_local/runs/<date>/`. Write nothing at its top level.
- **Line endings are LF** (`.gitattributes`). The build-determinism check and the byte comparisons of the proof tools read bytes, so do not let an editor rewrite line endings.
- **Do not add a formatter or linter that rewrites `src/editor/` or `src/core/`.** Review compares the built bundle byte for byte, and `node scripts/check-move.mjs --moved` compares split modules with their baseline line by line.
- **Work on a branch and open a pull request.** The owner added this repo to the solo-repo merge list on 2026-12-06, so merges go through the solo-repo merge check (`rules/solo-repo-merges.md` in the owner's global config). Adding a push trigger to `pages.yml` still needs the owner's yes. The owner made the repo public on 2026-12-18.
- **Record user-visible changes** under `## [Unreleased]` in `CHANGELOG.md`, in plain words for the DM. Developer-only details go under `### For developers`. Versions, tags, releases and site publishing follow [docs/RELEASING.md](docs/RELEASING.md); a tag, a GitHub release or a site publish needs the owner's yes.
- **The GitHub Pages site is live** at https://projects.prisantlabs.com/ttrpg-five-foot-step/ (public, like the repo). `npm run build:site` assembles `_site/`, and `.github/workflows/pages.yml` publishes it only when started by hand. It builds the editor from the latest GitHub release and adds `/labs/` (earlier versions, prototypes, work in progress) and `/history/` (how the project was built) from the `labs` branch. Never put an editor under `/labs/` without that branch's storage guard, because every page of the site shares one browser storage. Do not add a push trigger or change repo visibility without the owner's yes. The layout is in the README under "Website".
- **License: AGPL-3.0-or-later**, chosen by the owner on 2026-12-07 (`LICENSE`, and the `license` field in `package.json`). The owner confirmed the `-or-later` form over `-only` on 2026-12-08. The repo has been public since 2026-12-18. Do not add a dependency, vendored file or asset whose license is incompatible with the AGPL; MIT, ISC, BSD and Apache-2.0 are fine. Two build tools carry other licenses, which the owner approved on 2026-12-22 for build tools only: `lightningcss` (MPL-2.0) and `graceful-fs` (BlueOak-1.0.0), in any version while the license stays the same. `scripts/check-licences.allow.json` lists them, and the `licences` job on every pull request enforces this. Adding a package to that list needs the owner's yes. Do not edit the `LICENSE` text: GitHub detects the license only from the unmodified file.
