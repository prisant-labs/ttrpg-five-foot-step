# R1.3 (the flip): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected at the go on 2026-12-19.** Rows GO-1 to GO-8 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.3](../../2026-12-13-modernization-run.md#r13-the-flip-vite-builds-the-editor). Shared rules: [README.md](README.md).

## Shape

First the go: two agents in parallel, then the orchestrator. Then Shape A, one pull request per invocation, in order F1, F2, F3, F4. Each depends on the one before.

This stage does not start without the owner's go, OD-12 (one-file copy) and OD-18 (content pause), each quoted in the state file. At the go, the scout re-measures the plan's starting table and runs the load-order audit with `--gate` on the current `main`. The reference checker tests the outlines of the stages that will run, as its brief in [r1-00-start-line.md](r1-00-start-line.md) describes. The orchestrator corrects each reported line and creates the sub-issues for those stages. If the gate lines differ from the golden file, stop for a re-plan.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 4 | One per pull request |
| Verifier | haiku | low | 4 | Re-run proofs |
| Reviewer | sonnet | medium | 1 | F1: does each proof tool's planted-defect test really fail without the tool's check? |
| Scout | haiku | low | 1 | At the go: re-measure the starting table and the load-order gate |
| Reference checker | sonnet | medium | 1 | At the go: test the outlines of the stages that will run against the code |

## Items

| Id | Branch | Specific to this item |
|---|---|---|
| F1 | `chore/proof-tools` | Land `scripts/check-move.mjs`, `check-imports.mjs`, `check-types-only.mjs`, `check-size.mjs` and `check-deps.mjs`, hardened from the spike. Each has a unit test that plants the defect `proofs.md` names. Add the `check:*` scripts to `package.json`. Add `size-budget.json`, empty of budgets for now. Write the two allow-files, for M1 and for M3. The M1 file holds one entry: the move of IO's last lines into `src/editor/main.js` in S3. The M3 file is empty. Write this branch's merge base into `scripts/fp-ab.baseline`. That is the freeze: from here until R1.6's conversions are merged, `fp-ab` compares with that commit, and CI runs it. Behind `check:imports` runs oxlint, and behind `check:deps` runs dependency-cruiser. The spike's tool record found that each catches every planted case, so no hand-written fallback is needed ([the spike report](../../../research/2026-12-19-modernization-spike.md), S-B11 and S-B12). dependency-cruiser's `js-not-to-ts` rule stays off, or reports without failing, until R1.6's T11. (spike, 2026-12-19) F1 may add three dependencies: oxlint 1.98.0 (MIT), dependency-cruiser 18.9.1 (MIT) and knip. It reads each licence from the package's own licence file. knip is a report that fails nothing. On `main` no section is a module yet. So F1 shows a clean oxlint run, and the planted `History` failure, on the spike branches' modules in scratch worktrees. Those are the four core modules and the five application modules in `src/spike-modules/`, all on `spike/modernization-build-a`. F1 pastes the output into the pull request. The first clean run on `main`'s own modules is C1's proof M2 (import completeness). A test asserts that the oxlint globals list names no section-owned name. (GO-6, F1's dependencies) |
| F2 | `feat/vite-builds-editor` | Root `index.html` is overwritten. It holds everything in `legacy/head.html` above its last three lines (`<script>`, `(() => {` and `"use strict";`), then one module script tag, then the two closing tags `</body>` and `</html>`. (GO-2, the `index.html` layout) `src/editor/main.js` imports the joined sections. `scripts/vite-sections.mjs` is a Vite plugin that joins the nine section files into one module in today's order. `vite.config.ts` builds the editor and no longer the React app. The browser tests take a target option: the old build or `dist/`. Both targets are served at the path `/`. The Vite target runs in its own Chromium shard jobs in `e2e.yml`, beside the old build's shards. The gather job compares each of the 18 screenshot pairs, old build against Vite build, with no tolerance, as well as each against its reference. `fp-ab` keeps its own job. (GO-1, the CI layout) Add `e2e/editor-fingerprints.cjs`. The spike's build trial A lists what this needs: five changes to `scripts/fp-ab.cjs` for a build served over HTTP, and an `FFS_E2E_ROOT` option in `e2e/serve.cjs` ([the spike report](../../../research/2026-12-19-modernization-spike.md), item 4 of "What the next stages must know"). Set `build.cssMinify: false`: S-B4 needed it to keep the built page's inline style block identical to `head.html`'s, byte for byte. It is the one exception to minification, and it covers CSS only. (spike, 2026-12-19) |
| F3 | `chore/vite-build-default` | From F3 nothing uses the one-file build, because the owner answered OD-12 (one-file copy) "without" on 2026-12-19. The browser tests, `fp-ab`'s candidate and `scripts/build-site.mjs` use `dist/`. `npm run check` becomes type check, tests, build, `check:size`, `check:deps`, and `build-legacy` stays in it only until C1 in R1.4 deletes it. F3 retires the four `file:` checks of X-8 and X-9 (the `file:` exceptions and High-texture parity), after F2's texture-parity hook passes. `FILE_EXCEPTIONS` in `e2e/browser.cjs` becomes empty, and `e2e/editor-file-guard.cjs` expects every `file:` address to be refused. The first step of `e2e/run-suite.cjs` builds with Vite. Every `e2e/*.cjs` header that says to run `npm run build-legacy` first says what to run now. F3 lists `AGENTS.md` and changes, in the same pull request, the lines F3 makes false (V-1, `AGENTS.md` against the code): the phase 1 editor as one self-contained file with no build step, the `build-legacy` command line, and the sentence about four `file:` exceptions. (GO-7, the end of the one-file build) Fill `size-budget.json` from a measurement plus 15 percent. Add `e2e/site-smoke.cjs`. Teach `scripts/fp-ab.cjs` to build a baseline commit with Vite, in a temporary worktree, when that commit has no `scripts/build-legacy.sh`. |
| F4 | `chore/retire-react-files` | Delete the seven files the plan's section 1.2 marks "Retire", and `e2e/app-smoke.cjs`. Remove `react`, `react-dom`, `@react-three/fiber`, `pixi.js`, `zustand`, `@vitejs/plugin-react` and their type packages, and the import of the plugin in `vite.config.ts` if F2 left one. `three` and `@types/three` stay, because Bird's-eye needs them. (GO-8, F4's removals) Remove the `jsx` option from `tsconfig.json`. Remove the `buildLevel` block from `tests/core.test.ts`. |

## Brief text

- WHY: After this stage the editor the DM uses is built by Vite. The section files do not change at all in this stage, which is what lets one CI run compare the two builds.
- RULES: Change no file under `legacy/`, with one exception. F2 adds the texture-parity hook of X-9 (High-texture parity) to `legacy/05-raycaster.js`, the way G4 added `__abPrep`: test-only members of the object the section returns, which draw nothing. A minified bundle has no text anchors to patch, so the hook must be in the source. Both builds then carry it, so build-against-build comparisons still hold, and `npm run fp-ab` against the freeze must still print 60 identical. The joined module must run the sections in one scope, exactly as the `cat` build does. Keep `base: "./"` so the site works under a subpath. Use `build.rolldownOptions`, not the deprecated `rollupOptions` alias. Fetch current Vite documentation through Context7 before using any option. Do not edit an allow-file after F1.
- RULES for F2:
  1. Add a test that compares everything in `index.html` above its module script tag with everything in `legacy/head.html` above its last three lines, byte for byte. It fails on any other difference.
  2. Compare the builds with each other, not only with the references. The Vite target runs in its own Chromium shard jobs in `e2e.yml`, beside the old build's shards. The gather job compares each of the 18 screenshot pairs, old build against Vite build, with no tolerance, as well as each against its reference. `fp-ab` keeps its own job.
  3. `e2e/editor-fingerprints.cjs` computes all 158 pinned maps inside the built page, through `window.Gridwalk.Generators`, the way `tests/fingerprints.test.ts` and `tests/fingerprints-new.test.ts` compute them. It compares them with both files: `tests/fingerprints/generators.json` (104) and `tests/fingerprints/settings-new.json` (54). The unit tests import the source; the DM runs the minified bundle; this test is the one that covers the bundle.
  4. `scripts/fp-ab.cjs` pins Normal detail only. F2 adds a `--detail high` option to it, and runs it once with High detail against the Vite build. Record the result. Normal stays the gate (P2, first person frame by frame).
  5. X-7 (software drawing): locally, the build-against-build screenshots run with `FFS_E2E_SOFTWARE=1`. Reference images are compared on Linux CI only.
  6. X-9 (texture parity) and V-6 (the hook before F3): a texture-parity test hook in the source replaces the text patch of `e2e/editor-fp-detail.cjs`. A planted texture change must fail against the Vite build. `fp-ab` finds its hooks in the Vite build or fails loudly. The spike's item 4 already lists this.
  7. `e2e/run-suite.cjs` takes the target option, and `tests/run-suite-shards.test.ts` still proves that every script runs once per target.
  8. With `FFS_E2E_ROOT` set, `e2e/serve.cjs` still serves every repository file at its own path (SL-3, the local server), because `editor-menu.cjs` and `editor-birdseye-photo.cjs` load `/prototypes/spike3d/`. (GO-5, what F2 must also carry)
- RULES for F3: `e2e/site-smoke.cjs` serves `_site/` under the path `/ttrpg-five-foot-step/` and checks the editor, the Bird's-eye page and the redirect pages. Show once that `fp-ab` builds a baseline from a commit that has no `scripts/build-legacy.sh`; use a scratch branch for the demonstration.
- RULES for F4: Open it only after F3 has merged. Only T11, the last pull request of stage R1.6, needs it merged, so do not wait for it.
- ALREADY RULED OUT: Converting any section to a real module here; that is R1.4 and R1.5. Moving the inline styles to a file. Turning JavaScript minification off to make outputs comparable; the fingerprint test and the build-against-build screenshots cover the bundle. Deleting the root `index.html`; F2 overwrites it.
- PROOFS: P1 to P7. For F2 and F3, P3 runs against both targets.

## Gates

- F2: in one CI run, both targets pass, the 18 pairs are identical, and the fingerprints match inside the built page.
- F3: `npm run fp-ab` with the Vite build as candidate prints `60 identical, 0 different`, and F2's planted texture change failed against the Vite build (V-6, texture parity before F3).
- The owner's go, OD-12 (one-file copy) and OD-18 (content pause) are quoted in the state file before F1 starts.
- If a screenshot differs between the two targets, stop after one retry. Do not refresh a reference.
- F4 will return `VERDICT: ask JP`, because it deletes files. Add it to "Waiting for the owner" and go on to stage R1.4. It does not hold the `package.json` slot while it waits. After the yes, rebase it, regenerate the lockfile with `npm install`, and run its proofs again before the merge.

## Budget

Eleven agents: two at the go, then nine across four invocations. Five to seven hours.
