# R1.3 (the flip): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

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
| F1 | `chore/proof-tools` | Land `scripts/check-move.mjs`, `check-imports.mjs`, `check-types-only.mjs`, `check-size.mjs` and `check-deps.mjs`, hardened from the spike. Each has a unit test that plants the defect `proofs.md` names. Add the `check:*` scripts to `package.json`. Add `size-budget.json`, empty of budgets for now. Write the two allow-files, for M1 and for M3. The M1 file holds one entry: the move of IO's last lines into `src/editor/main.js` in S3. The M3 file is empty. Write this branch's merge base into `scripts/fp-ab.baseline`. That is the freeze: from here until R1.6's conversions are merged, `fp-ab` compares with that commit, and CI runs it. Behind `check:imports` runs oxlint, and behind `check:deps` runs dependency-cruiser. The spike's tool record found that each catches every planted case, so no hand-written fallback is needed ([the spike report](../../../research/2026-12-19-modernization-spike.md), S-B11 and S-B12). dependency-cruiser's `js-not-to-ts` rule stays off, or reports without failing, until R1.6's T11. (spike, 2026-12-19) |
| F2 | `feat/vite-builds-editor` | Root `index.html` is overwritten with a copy of `legacy/head.html` whose one script tag becomes a module script. `src/editor/main.js` imports the joined sections. `scripts/vite-sections.mjs` is a Vite plugin that joins the nine section files into one module in today's order. `vite.config.ts` builds the editor and no longer the React app. The browser tests take a target option: the old build or `dist/`. Both targets are served at the path `/`. The Chromium job runs the suite against both. Add `e2e/editor-fingerprints.cjs`. The spike's build trial A lists what this needs: five changes to `scripts/fp-ab.cjs` for a build served over HTTP, and an `FFS_E2E_ROOT` option in `e2e/serve.cjs` ([the spike report](../../../research/2026-12-19-modernization-spike.md), item 4 of "What the next stages must know"). Set `build.cssMinify: false`: S-B4 needed it to keep the built page's inline style block identical to `head.html`'s, byte for byte. It is the one exception to minification, and it covers CSS only. (spike, 2026-12-19) |
| F3 | `chore/vite-build-default` | The browser tests, `fp-ab`'s candidate and `scripts/build-site.mjs` use `dist/`. `npm run check` becomes type check, tests, build, `check:size`, `check:deps`, and still `build-legacy` until R1.4. Fill `size-budget.json` from a measurement plus 15 percent. Add `e2e/site-smoke.cjs`. Teach `scripts/fp-ab.cjs` to build a baseline commit with Vite, in a temporary worktree, when that commit has no `scripts/build-legacy.sh`. |
| F4 | `chore/retire-react-files` | Delete the seven files the plan's section 1.2 marks "Retire", and `e2e/app-smoke.cjs`. Remove `react`, `react-dom`, `@react-three/fiber`, `pixi.js`, `zustand` and their type packages. Remove the `jsx` option from `tsconfig.json`. Remove the `buildLevel` block from `tests/core.test.ts`. |

## Brief text

- WHY: After this stage the editor the DM uses is built by Vite. The section files do not change at all in this stage, which is what lets one CI run compare the two builds.
- RULES: Change no file under `legacy/`. The joined module must run the sections in one scope, exactly as the `cat` build does. Keep `base: "./"` so the site works under a subpath. Use `build.rolldownOptions`, not the deprecated `rollupOptions` alias. Fetch current Vite documentation through Context7 before using any option. Do not edit an allow-file after F1.
- RULES for F2:
  1. Add a test that fails when `index.html` and `legacy/head.html` differ in anything but the script tag.
  2. Compare the builds with each other, not only with the references. In one CI job, take the 18 screenshots from the old build and from the Vite build, and require each pair to be identical with no tolerance.
  3. `e2e/editor-fingerprints.cjs` computes the 104 generator fingerprints inside the built page, through `window.Gridwalk.Generators`, the way `tests/fingerprints.test.ts` computes them. It compares them with `tests/fingerprints/generators.json`. The unit tests import the source; the DM runs the minified bundle; this test is the one that covers the bundle.
  4. Run `npm run fp-ab` once more with High detail pinned, against the Vite build. Record the result.
- RULES for F3: `e2e/site-smoke.cjs` serves `_site/` under the path `/ttrpg-five-foot-step/` and checks the editor, the Bird's-eye page and the redirect pages. Show once that `fp-ab` builds a baseline from a commit that has no `scripts/build-legacy.sh`; use a scratch branch for the demonstration.
- RULES for F4: Open it only after F3 has merged. Only T11, the last pull request of stage R1.6, needs it merged, so do not wait for it.
- ALREADY RULED OUT: Converting any section to a real module here; that is R1.4 and R1.5. Moving the inline styles to a file. Turning JavaScript minification off to make outputs comparable; the fingerprint test and the build-against-build screenshots cover the bundle. Deleting the root `index.html`; F2 overwrites it.
- PROOFS: P1 to P7. For F2 and F3, P3 runs against both targets.

## Gates

- F2: in one CI run, both targets pass, the 18 pairs are identical, and the fingerprints match inside the built page.
- F3: `npm run fp-ab` with the Vite build as candidate prints `60 identical, 0 different`.
- The owner's go, OD-12 (one-file copy) and OD-18 (content pause) are quoted in the state file before F1 starts.
- If a screenshot differs between the two targets, stop after one retry. Do not refresh a reference.
- F4 will return `VERDICT: ask JP`, because it deletes files. Add it to "Waiting for the owner" and go on to stage R1.4. It does not hold the `package.json` slot while it waits. After the yes, rebase it, regenerate the lockfile with `npm install`, and run its proofs again before the merge.

## Budget

Eleven agents: two at the go, then nine across four invocations. Five to seven hours.
