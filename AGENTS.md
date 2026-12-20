# Five Foot Step

This file is the canonical agent instructions for the repo. `CLAUDE.md` only imports it. The product is Five Foot Step (repo `ttrpg-five-foot-step`). It was built under the working name Gridwalk, and some internal names keep it on purpose: the `gridwalk.*` localStorage keys (renaming them would orphan saved maps), the default generator seed `"gridwalk"` (renaming it would change every default map), the `window.Gridwalk` and `window.__gridwalk3d` test hooks, and the file names `gridwalk-core.js` and `dist-legacy/gridwalk.html`. Use Five Foot Step in anything a person reads.

Battle map editor with a first-person walkthrough, for a tabletop game master. The owner is a D&D DM, not a full-time engineer: explain trade-offs plainly and keep changes small and verifiable.

## Two apps in one repo

- **Phase 1 editor** (`legacy/`): the finished tool. Nine plain-JS sections, built by Vite from the unchanged section files into `dist/` (an `index.html` and one JavaScript file in `assets/`, all relative paths). This is what gets used at the table, and what the website serves. It is no longer one self-contained file: the owner answered OD-12 on 2026-12-19 with "stop building the one-file copy", so nothing uses `dist-legacy/gridwalk.html` any more (see `npm run build-legacy` below). Do not add a framework or an external request to it, and no build step beyond the Vite build.
- **Phase 2 app** (`src/`): Vite, React, TypeScript, PixiJS (2D), React Three Fiber (3D). A working foundation, far from parity. See `docs/ROADMAP.md` for what is and is not ported.

Both share one data core. `src/core/gridwalk-core.js` is GENERATED from `legacy/01-model.js`, `01b-library.js`, `02-history.js` and `06-generators.js`. Never edit it by hand: edit the legacy file, then run `npm run sync-core`. CI fails if it is out of sync.

## Commands

```
npm install
npm run dev            # phase 2 app
npm test               # vitest: schema, migration, generators, prebuilts, history, collision, generator fingerprints, map sweep, share-link fuzzing, property tests, load order
npm run coverage       # the same tests with a coverage report in the terminal and in coverage/; it reports only, sets no threshold and is not part of check
npm run typecheck
npm run build          # the Vite build of the phase 1 editor into dist/ (index.html + assets/)
npm run build-legacy   # the old one-file copy into dist-legacy/gridwalk.html (1,500,000-byte budget). Nothing uses it any more; it stays in npm run check only until C1 (stage R1.4) deletes it
npm run check:size     # measures dist/ against size-budget.json (limits = a measurement plus 15 percent; a limit is raised on purpose, in a pull request that says why)
npm run check:deps     # the import rules of src/ (dependency-cruiser)
npm run sync-core      # regenerate src/core/gridwalk-core.js after editing legacy core files
npm run check          # typecheck + test + build + build-legacy + check:size + check:deps (build-legacy only until C1). Run before every commit.
npm run fingerprints:update  # rewrite tests/fingerprints/generators.json; only after an owner-requested generator change (rule 3), with a CHANGELOG line. A literal hash in the test (FROZEN_SHA256) refuses it otherwise: docs/TESTING.md has the steps
npm run sweep:update   # rewrite tests/sweep/known-failures.txt; only when a known generator bug was fixed, never to hide a new one
npm run build:site     # assemble the GitHub Pages site into _site/ (runs the Vite build first; the editor is dist/ at the site root)
npm run e2e            # browser checks of the phase 1 editor (the Vite build), opened over a local server (needs Chromium, see below); on Linux also compares 18 screenshots with e2e/reference/. FFS_E2E_TARGET=legacy tests the old one-file copy instead, until C1. Includes e2e/site-smoke.cjs, which builds _site/ and opens it under /ttrpg-five-foot-step/
npm run screenshots:fetch -- <PR number>  # download a PR's CI screenshots and list those that differ; add --accept to refresh just those references
npm run screenshots:accept -- <folder>  # refresh all 18 references from a downloaded e2e-screenshots artifact (never from Windows or macOS)
npm run fp-ab          # builds the baseline in scripts/fp-ab.baseline and this checkout (always with Vite, fresh); Normal first person must draw byte-identical frames (prints 60 identical, 0 different)
npm run gen-ab         # generates every base setting over the whole map-sweep matrix with origin/main's core and this checkout's, ids included; must print 0 different (an argument names another ref)
```

Browser tests use Playwright. Either `npx playwright install chromium` once, or set `CHROME_PATH` to an installed Chrome. They print results and write screenshots to `e2e/out/`; look at the screenshots when a change is visual. Every browser script opens the editor from a local server (`e2e/serve.cjs`, port 4791), which serves the Vite build in `dist/` (`FFS_E2E_TARGET=legacy` serves the old one-file copy until C1). No script opens a `file:` page: `FILE_EXCEPTIONS` in `e2e/browser.cjs` is empty, and `e2e/editor-file-guard.cjs` proves every `file:` address is refused. Set `FFS_E2E_PORT` to give a script another port, so two different scripts can run at once. Set `FFS_E2E_SOFTWARE=1` to draw on the CPU for a local pixel comparison.

## Where things live

```
legacy/01-model.js       schema, floors (TERRAINS), settings (SETTINGS), objects (CATALOG), migrate()
legacy/01b-library.js    prebuilt rooms and scenes (PREFABS) and their recipe language
legacy/02-history.js     undo and redo as before/after ops
legacy/03-editor.js      tools, selection, clipboard, levels, prebuilt stamping
legacy/04-render2d.js    Canvas 2D: icons (ICONS), floor patterns, Tactical / Parchment / Painted styles
legacy/05-raycaster.js   first person: textures, sprites (SPRITES), doors, hazards
legacy/06-generators.js  seeded map generators and sample maps
legacy/07-ui.js          panels, dialogs, shortcuts
legacy/08-io.js          save, load, export, autosave, the in-app self-check
legacy/head.html, foot.html   the page's opening HTML and CSS (head) and its closing tags (foot), around the nine sections
src/core/                generated core + hand-written types (gridwalk-core.d.ts) + nav.ts
src/store.ts             zustand store; every edit goes through the op history
src/render2d/            PixiJS view        src/render3d/   React Three Fiber view
tests/                   vitest             e2e/            Playwright scripts
e2e/serve.cjs            the local server every phase 1 browser script opens the editor from
scripts/fp-ab.baseline   the one word or commit id that npm run fp-ab compares with
prototypes/              Style Lab and the three.js 3D spike (reference only)
docs/                    FEATURES.md, ARCHITECTURE.md, SCHEMA.md, ROADMAP.md, TESTING.md, FIRST-PERSON.md, RELEASING.md, HISTORY.md, BACKLOG.md, TRANSITION.md, research/ (dated reports), plans/ (approved build plans), learn/ (living learning guides)
```

## Rules that must hold

1. **No copyrighted or official D&D material.** No official art, logos, stat blocks or text. All art is generated in code. Creature names from the D&D System Reference Document or common folklore are fine as map labels; the owner accepted the current names on 2026-12-07. Do not add names the System Reference Document leaves out, such as beholder or mind flayer.
2. **Saves stay loadable.** The format is schema v2 (`docs/SCHEMA.md`). Adding a floor, object, setting or prebuilt is a new id and needs no version bump. Changing the shape of saved data needs a `SCHEMA_VERSION` bump, one new `MIGRATIONS` entry, an update to `canonical()` and `gridwalk-core.d.ts`, and a migration test. Never edit an old migration.
3. **Generators are deterministic.** Same setting, seed and options must give a byte-identical map. Use only the seeded stream (`g.r()`, `g.int`, `g.pick`); never `Math.random`, `Date` or `Math.sin`-style hashing. Do not change how an existing generator consumes random numbers unless asked: old seeds should keep their maps.
4. **Walls live on cell edges** (`n` and `w` sides only), doors are edges, and floor next to empty space counts as a wall. Read "Rules that are easy to get wrong" in `docs/SCHEMA.md` before touching geometry.
5. **Every edit is an op** through the history, so undo, redo and both renderers stay in step. Do not mutate the map directly from UI code.
6. **Every object needs both forms:** a 2D icon in `ICONS` and, unless it lies flat, a first-person sprite in `SPRITES`. The self-check and `npm test` fail otherwise.

## Adding content

New objects stay out of existing settings' object palettes, themes and prebuilt recipes, so existing maps do not change (decision D13 in `docs/TRANSITION.md`); `tests/fingerprints/generators.json` must not change in a content pull request. Object art stays drawn in code (D11). Each art or content pull request states the editor's size before and after (D15). A pull request that adds more than 25 KB to the editor says why in its description.

Rows go in your lane's marked block, directly above its end marker (`// ---- end #96`, `// ---- end #46`; creatures stay at the very end of `CATALOG`), and one-statement tables (`KIT_ICONS`, `FULLBRIGHT`, `FLOAT`) get one line per lane. `TERRAINS` is append-only. `tests/content/base.json` freezes the original ids, so counts are not pinned in `tests/core.test.ts`: pin your own additions in your own test file. A new browser script goes on its own line in `e2e/run-suite.cjs`. See "Adding content" in `docs/ROADMAP.md`.

The table in `docs/ROADMAP.md` ("Adding content") lists exactly which tables to touch for a floor, object, prebuilt or setting. After adding: `npm run sync-core && npm run check`, then `npm run e2e` and look at `e2e/out/x-icons-*.png`, `x-sprites.png`, `x-prefabs.png` and `x-settings-*.png`.

## Working agreements

- Before calling something done: `npm run check` passes, and for anything visible you have looked at a screenshot. `docs/TESTING.md` says which command to run when, and what a green run does and does not prove.
- Say what you verified and what you did not. The owner has tried and used the editor quite a bit (2026-12-19), but every browser run an agent makes is scripted, headless and drawn in software, and a change an agent makes has not been tried by a person until the owner tries it; do not claim otherwise.
- Prefer porting behaviour from `legacy/` over inventing new behaviour in `src/`. The phase 1 file is the reference.
- **New features go into phase 1 first** (decision D4, settled 2026-12-09 in `docs/TRANSITION.md`). Put their data logic in the shared core files (`legacy/01-model.js`, `01b-library.js`, `02-history.js`, `06-generators.js`) and run `npm run sync-core`, so the port gets it for free. UI and drawing code stays in the other `legacy/` files. Phase 2 is paused: keep it building and passing its tests, but do not start phase 2 backlog rows unless the owner asks.
- Keep `docs/ROADMAP.md` and `docs/SCHEMA.md` current when status or vocabulary changes.
- **First person** (`docs/FIRST-PERSON.md`): every e2e script that screenshots first person pins detail first with `Gridwalk.Raycaster.setDetail('normal', { adapt: false, rows: 380 })` and waits for `Gridwalk.Raycaster.debug().fade === 0` before the screenshot. Normal detail must stay pixel-identical: run `npm run fp-ab` before and after any first-person change. The one exception is an art-only pull request (decision D12 in `docs/TRANSITION.md`): it lists what it redrew and attaches before and after screenshots at Normal and High. Detail and smooth scaling are browser preferences (`gridwalk.fpDetail`, `gridwalk.fpSmooth`), never map data. Drawing functions for textures and sprites use the 64-unit design grid `T`, never the buffer size `TS`, so they draw correctly at both sizes.

## Repo conventions

- **`_local/` is gitignored and never committed.** `_local/README.md` maps its folders: session logs in `_local/_session-logs/`, prototype rounds in `_local/designs/`, CI screenshots in `_local/ci-shots/pr<NN>/`, release notes in `_local/release-notes/`, and saved command output in `_local/runs/<date>/`. Write nothing at its top level.
- **Line endings are LF** (`.gitattributes`). The generated-core drift check compares bytes, so do not let an editor rewrite line endings.
- **Do not add a formatter or linter that rewrites `legacy/`.** The phase 1 editor is built by concatenation, and its output is checked byte for byte in review.
- **Work on a branch and open a pull request.** The owner added this repo to the solo-repo merge list on 2026-12-06, so merges go through the solo-repo merge check (`rules/solo-repo-merges.md` in the owner's global config). Adding a push trigger to `pages.yml` still needs the owner's yes. The owner made the repo public on 2026-12-18.
- **Record user-visible changes** under `## [Unreleased]` in `CHANGELOG.md`, in plain words for the DM. Developer-only details go under `### For developers`. Versions, tags, releases and site publishing follow [docs/RELEASING.md](docs/RELEASING.md); a tag, a GitHub release or a site publish needs the owner's yes.
- **The GitHub Pages site is live** at https://projects.prisantlabs.com/ttrpg-five-foot-step/ (public, like the repo). `npm run build:site` assembles `_site/`, and `.github/workflows/pages.yml` publishes it only when started by hand. Do not add a push trigger or change repo visibility without the owner's yes. The layout is in the README under "Website".
- **License: AGPL-3.0-or-later**, chosen by the owner on 2026-12-07 (`LICENSE`, and the `license` field in `package.json`). The owner confirmed the `-or-later` form over `-only` on 2026-12-08. The repo has been public since 2026-12-18. Do not add a dependency, vendored file or asset whose license is incompatible with the AGPL; MIT, ISC, BSD and Apache-2.0 are fine. Do not edit the `LICENSE` text: GitHub detects the license only from the unmodified file.
