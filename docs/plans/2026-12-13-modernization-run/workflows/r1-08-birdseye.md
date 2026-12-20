# R1.8 (Bird's-eye): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected at the go on 2026-12-19.** Rows GO-14 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.8](../../2026-12-13-modernization-run.md#r18-birds-eye-into-vite-then-onto-current-threejs). Shared rules: [README.md](README.md).

Lane B. It starts when stage R1.3 (the flip) has merged, and runs beside lane A.

The pull requests are BE0 to BE4. B1 and B2 are proofs, defined in [proofs.md](../proofs.md).

## Shape

Shape A, one pull request per invocation, in order BE0 to BE4. A scout runs once before BE0. The taste stop sits between BE2 and BE3.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Scout | haiku | low | 1 | Inventory: what the page does today, and what #98 to #101 shipped |
| Implementer | sonnet | medium | 5 | One per pull request |
| Verifier | haiku | low | 5 | Proof B1 or proof B2, and the editor's proofs |
| Reserve | opus | high | 0 or 1 | Only if the BE2 re-tune fails its gate once |

## Brief text

**Scout.**
- GOAL: A current inventory of `prototypes/spike3d/index.html`.
- WHAT TO DO: Report the line count; the three.js version and how it is loaded; every use of `outputEncoding`, `.encoding`, `convertSRGBToLinear`, `shadowMap`, `PCFSoftShadowMap`, every light and its intensity; every feature toggle and its key. Search for moving water, lava, ink-outline, lift, photo mode and any post-processing, and say which exist. List the scripts in `prototypes/spike3d/test/` and what each asserts. List every file outside `prototypes/spike3d/` that names `prototypes/spike3d/` or `vendor/three.min.js`, excluding `.claude/worktrees/`. Repeat the search for files that name a path under `legacy/`. List every place that sets colour encoding and every render pass. (GO-14; X-4, files that name the old page; V-4, water, lava and ink)
- WHAT TO RETURN: Under 80 lines, with line numbers.

**BE0, harness on r128.** Branch `test/birdseye-harness`.
- GOAL: A way to prove that a Bird's-eye change did not alter the picture, before anything moves.
- WHAT TO DO: Choose about twelve fixed shots across three sample maps: orbit and walk, shadows on and off, particles on and off, and water, lava and the ink outline (V-4, the missing shots). Freeze time and seed anything random, so a shot is repeatable. Write `scripts/b3d-ab.cjs`: it draws every shot in two builds on this machine with software rendering and compares pixels. Move the checks worth keeping from `prototypes/spike3d/test/` to `e2e/birdseye-*.cjs`, including the draw-call limit. The page does not change. BE0 adds the `b3d-ab` script to `package.json` and holds the `package.json` slot.
- RULES: Move a test script with `git mv`. Do not delete one; a script that is not worth keeping stays where it is until BE4, and the pull request says why. Some scripts read `legacy/01-model.js` (`effects.cjs`, `every-object.cjs`, `every-object-sheets.cjs` and `make-every-object.cjs`) or `dist-legacy/gridwalk.html` (`make-photo.cjs` and `make-creatures.cjs`). C1 owns their path edits (X-10, readers of moved files). BE0 moves them with `git mv` and does not edit those paths. If BE0 runs before C1, the moved scripts keep the old paths until C1.
- PROOFS: `npm run b3d-ab` comparing the page with itself reports every shot identical, twice in a row.

**BE1, lift to modules, still on r128.** Branch `refactor/birdseye-modules`.
- GOAL: The page is built by Vite from ES modules under `src/birdseye/`, and draws the same pixels.
- WHAT TO DO: Add `three-r128` to `package.json` as an npm alias for `three@0.128.0` (MIT licence; confirm from the package). Replace the global `THREE` with imports from the alias. Split the inline script into modules; start with a shared context module, then data, renderer and lighting, geometry, materials, models, effects, walk, input, interface and the test hook. Add `birdseye/index.html` as a second Vite page. Leave a redirect page at `prototypes/spike3d/index.html` that keeps the query string. Move the eight sample maps to `public/birdseye/maps/`. Keep `window.Spike` as the test hook.
- RULES: No visual change of any kind. Keep the `gridwalk.handoff3d` key, the `?from=editor` route and the `ffs-close-3d` message. This is the one pull request that leaves lane B. Besides lane B's own files it edits exactly these: the page list in `vite.config.ts`; the `three-r128` alias in `package.json`; `size-budget.json`; and every file on the list that BE0's scout produced of files that name `prototypes/spike3d/`. That list includes `scripts/build-site.mjs`, `e2e/editor-menu.cjs`, `e2e/editor-door-types.cjs`, `e2e/editor-birdseye-photo.cjs`, `tests/viewer-parchment.test.ts` (through the C0 helper, X-2) and the add-content skill. It takes the `package.json` slot. Edit no other file outside lane B. The editor keeps opening `prototypes/spike3d/index.html`. The redirect page there carries the query string to the new page (V-2, first option). (GO-14)
- THE PATH CONSTANT: The change to `legacy/07-ui.js:1646`, by then `src/editor/ui.ts`, waits for a one-line pull request after the UI section is typed, with a test that the editor opens the new Bird's-eye page. R1.9 holds it as X8 (the Bird's-eye path change). The redirect page at `prototypes/spike3d/index.html` stays until then, and K4 keeps a redirect at `/prototypes/spike3d/` on the site.
- PROOFS: Proof B1 against the BE0 build: every shot identical. The page loads from `dist/` with the network off.

**BE2, the upgrade.** Branch `feat/birdseye-three-current`.
- GOAL: The page runs on the `three` version in `package.json`, tuned to look as close to r128 as it can.
- WHAT TO DO: Fetch the three.js migration guide through Context7 first. Work through the plan's migration items, and add an assert for each shader replacement (water, lava and any other) that fails when the replacement no longer applies (V-4). For the `shadowMap.render` override, measure draw calls and frame time with and without it, and keep, rewrite or drop it on the numbers. Produce a drift report: for each shot, the mean colour difference from r128. Build the prototype round: `_local/designs/<date>-birdseye-upgrade/round-1.html`, with before and after pairs drawn by the real renderer, a place for notes, and `<meta name="doc-kind" content="decision-walkthrough">` in its head.
- RULES: Keep the r128 alias, so the "before" pictures can still be drawn. Describe each choice in the round in plain words: what the DM sees today, and what they would see.
- PROOFS: Every migration item handled or recorded as not applicable. Draw calls within 25 percent of the BE0 measurement.

**BE3, TypeScript and the add-on seam.** Branch `feat/birdseye-types-seam`. It starts after the owner answers the round.
- GOAL: `src/birdseye/*.ts` type-checks. An effect composer is wired and bypassed by default. One import from `three/addons` is proven to build.
- PROOFS: Proof B1 with the seam present against the seam absent: identical. M3 does not apply here, because BE2 already changed the code.

**BE4, references and limits.** Branch `test/birdseye-references`.
- GOAL: `npm run e2e:birdseye` runs in its own job in `e2e.yml`, with accepted references. There is no single "Chromium job", and this is where the Bird's-eye tests join CI, not K3. BE4 adds the `e2e:birdseye` script and holds the `package.json` slot. The draw-call limit is `floor(measured × 1.25)`. BE4 removes the `three-r128` alias. It deletes `prototypes/spike3d/vendor/` and its copy line in `scripts/build-site.mjs`, and also `prototypes/spike3d/package.json`, its lockfile and any test script that was not moved. (GO-14)
- PROOFS: Proof B2. `npm ls three` shows one version. A browser test opens Bird's-eye from the editor, sees the map arrive and sees the close message return.

## The taste stop

1. After BE2 merges, send the short report with the round's path, and add the round to "Waiting for the owner".
2. Lanes A and C continue.
3. When the owner answers, record the answer in the state file, and start BE3.

## Gates

- BE1: proof B1 shows every shot identical. One retry, one tier up. Then stop lane B.
- BE2: if the re-tune misses the draw-call bound or the implementer reports it cannot match the look, retry once with the Opus reserve and the failure described.
- BE3 does not start without the owner's answer.
- BE4 will return `VERDICT: ask JP`, because it deletes files. Nothing waits for it.

## Budget

Eleven or twelve agents across five invocations. Ten to sixteen hours, plus the wait at the taste stop.
