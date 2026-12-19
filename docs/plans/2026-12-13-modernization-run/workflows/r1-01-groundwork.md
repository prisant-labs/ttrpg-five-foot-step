# R1.1 (groundwork): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win. The start-line reference check of 2026-12-18 corrected this outline further. Each line it changed carries the mark "(start line, 2026-12-18)", once per item.

Plan: [stage R1.1](../../2026-12-13-modernization-run.md#r11-groundwork-make-every-check-independent-of-how-the-editor-is-built). Shared rules: [README.md](README.md).

## Shape

Shape A. Ten pull requests in five invocations, in this order. Items in one invocation run at the same time, so they share no file. (start line, 2026-12-18)

| Invocation | Items | Why this grouping |
|---|---|---|
| 1 | G0 and G1 | They share no file. G0 merges first, because it shards the browser jobs that every later pull request runs on. G1 is then rebased onto the new `main` and its proofs run again, as rule 3 of the [README](README.md) says. |
| 2 | G6 and G2 | They share no file. G6 holds the first `package.json` turn. G2 adds its fixture outside `tests/fixtures/maps/`, the folder G6 creates. |
| 3 | G5 and G7 | They share no file. G5 holds the `package.json` turn, and G6 has merged by then. G7 edits existing browser scripts and must finish before G3 edits the same ones. |
| 4 | G3 and G8 | They share no file. G3 edits the scripts G7 changed, and it converts the one G2 added. G8 holds the `package.json` turn and edits nothing else. |
| 5 | G4 and G9 | They share no file. G4 goes last of the editor items, because it is the only one that changes the built editor. G9 holds the last `package.json` turn. |

**The `package.json` turn.** Only one open pull request at a time may change `package.json` and its lockfile. The order is G6, G5, G8, G9. Each of those four merges before the next one starts.

**Shared files, in the order their pull requests merge.**

- `.github/workflows/e2e.yml` is edited by G0, then G6, then G4.
- `e2e/run-suite.cjs` is edited by G0, then G2, then G3.

A pull request that comes later in either list is rebased onto `main` first, and its proofs run again. G6 in particular rebases onto G0's job names before it removes the Phase 2 step. (start line, 2026-12-18)

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 10 | One per pull request |
| Verifier | haiku | low | 10 | Re-run proofs; compare the sha256 with the merge base |
| Reviewer | sonnet | medium | 3 | G2: are the new tests real? G4: is the built-in hook equivalent to the injected one? G9: are the planted defects real, and does each property test what it says? |

The counts are those of the start-line reference check. (start line, 2026-12-18)

## Items

| Id | Branch | Specific to this item |
|---|---|---|
| G0 | `ci/shard-browser-jobs` | Split the Chromium and WebKit browser jobs of `.github/workflows/e2e.yml` into shards. `e2e/run-suite.cjs` takes a shard number and a shard count. With neither, it runs every script and compares the screenshots, as `npm run e2e` does today. A unit test proves that the shards together run every script exactly once. Each shard uploads its `e2e/out` under its own artifact name whether it passed or failed, with `overwrite: true`. A rerun with `gh run rerun --failed` uploads the same name again, and `upload-artifact` v4 and later refuse a duplicate name without that option. One gather job runs even when a shard failed. It puts every Chromium shard's `e2e/out` into one `e2e/out`, runs `e2e/compare-screenshots.mjs`, and uploads the result as `e2e-screenshots` with its `diff/` folder, because `scripts/fetch-screenshots.mjs` needs the workflow name "Browser tests", that artifact name and that folder. The step `npm run e2e:app` stays in the Chromium job until G6 removes it. G0 also adds `open-pull-requests-limit: 0` for npm in `.github/dependabot.yml`, which pauses Dependabot before the first `package.json` change. G0 changes the job names, so its pull request description lists the lines of `docs/TESTING.md` and `proofs.md` that this makes untrue. The documents pull request of stage R1.2 fixes them. The orchestrator confirms on GitHub that every shard and the gather job ran on the head commit and passed (rule 14 of the [README](README.md)). (start line, 2026-12-18) |
| G1 | `chore/foot-html` | Move the closing tags at the end of `legacy/08-io.js` into a new `legacy/foot.html`. Append it in `scripts/build-legacy.sh`. The built file must be byte-identical. |
| G2 | `test/seam-coverage` | Add `e2e/editor-seams.cjs` with the eight checks the plan lists, and one more browser test: the cold start. The test seeds `localStorage` with the values the released 0.6.0 editor writes, under `gridwalk.autosave.v1` and the preference keys. Then it starts the build under test cold, on the same origin. The restored map and the preferences must match before the build writes anything. The 0.6.0 values come from the tag `v0.6.0`, read with `git show v0.6.0:<path>`, and not from the current code. The fixture lives outside `tests/fixtures/maps/`, which G6 creates. Stage R1.7 (platform layer) runs this test on every pull request that touches storage. Add the script to `e2e/run-suite.cjs` on its own line. Change no file under `legacy/`. For each check, break the feature once on a scratch copy and record that the check fails. (start line, 2026-12-18) |
| G3 | `test/e2e-over-http` | Add `e2e/serve.cjs`, and a shared `openEditor(page)` helper that waits for `window.Gridwalk` and the first paint. Convert the editor scripts so that none loads a `file:` address, apart from the four exceptions below. The rules for G3 below hold the facts the server and the helper must meet. (start line, 2026-12-18) |
| G4 | `test/fp-ab-build-agnostic` | Add a small test hook to the object `Raycaster` returns in `legacy/05-raycaster.js`, doing what the text-injected `__abPrep` and `__abRows` do today. Add `scripts/fp-ab.baseline` holding the word `main`. Teach `scripts/fp-ab.cjs` to read it: `main` means compare with `main`, as today, and a commit means compare with that commit. Add `fp-ab` to `.github/workflows/e2e.yml` as its own CI job with `fetch-depth: 0`, not as a step of the Chromium job. The job runs only while the file names a commit. Show the commit mode once on a scratch branch. Do not freeze a commit here; F1 does that at the go. (start line, 2026-12-18) |
| G5 | `test/section-deps` | Add `tests/section-deps.test.ts`. It computes the four gate lines the way `docs/plans/2026-12-13-modernization-run/tools/loadtime-audit.mjs --gate` does, and fails when they differ from `loadtime-audit.golden.txt`. Teach the load-order audit three layouts, with a test for each: joined (today), partly peeled and fully modular (finding X-10). Add `rolldown` to `devDependencies` at the version already in the lockfile. (start line, 2026-12-18) |
| G6 | `chore/react-app-out-of-build` | Remove the `e2e:app` script and its CI step. Make `/next/` a redirect page in `scripts/build-site.mjs`. Move `public/maps/` to `tests/fixtures/maps/` with `git mv`, and fix the path in `tests/core.test.ts`. **Delete no file.** The React files, their packages and `e2e/app-smoke.cjs` stay, unused, until F4 in stage R1.3. G6 rebases onto G0 before it edits `e2e.yml`. |
| G7 | `test/printed-results-become-checks` | In `e2e/editor-regression.cjs`, and in any other script the search below finds, turn each printed result into a check that fails the script. Add one check that `Gridwalk.IO.selfCheck()` returns the number of entries recorded at stage R1.0, which is 13. (start line, 2026-12-18) |
| G8 | `chore/typescript-7-1` | Move TypeScript from 7.0.2 to 7.1 or later, and change nothing else. TypeScript 7.1.2 exists on npm. Only `package.json` and `package-lock.json` change. `npm run typecheck` must pass with no source change. If it does not, drop the pull request and report it: dependency-cruiser then waits. (start line, 2026-12-18) |
| G9 | `test/coverage-and-properties` | Add a coverage report with no threshold, and property tests. The one dependency this pull request may add is `@vitest/coverage-v8`, at the version that matches vitest 5.1.2. Record its MIT licence from its own licence file. `fast-check` is already a dev dependency. The properties: `migrate()` loads every version 1 fixture and changes nothing on a second pass; `canonical()` gives the same text whatever the key order, and after a save and a load; any series of edits followed by as many undos gives the starting map, and the same number of redos gives the end map. Each property prints the seed of a failure. Each has one planted defect that it must catch. (start line, 2026-12-18) |

## Brief text

- WHY: These pull requests change how the editor is checked, while the editor itself stays byte for byte the same. An unchanged built file is the proof that the new checks are safe to rely on later.
- RULES for every item but G4: `sha256sum dist-legacy/gridwalk.html` after `npm run build-legacy` on your branch must equal the value built from your branch's merge base, the `main` you started from. If it differs, you changed the product; undo that. Do not compare with an older commit. Nine of the ten pull requests are bound by this rule. (start line, 2026-12-18)
- RULES for G0: Run the shard test and `npm run e2e` with no shard argument, and show that both give the same list of scripts as before. Do not rename the workflow ("Browser tests"), the artifact `e2e-screenshots` or its `diff/` folder.
- RULES for G2: The 0.6.0 values come from the tag `v0.6.0`, read with `git show v0.6.0:<path>`. Do not copy them from the current code, which may have moved on. (start line, 2026-12-18)
- RULES for G3, from the amendments X-6, X-7, X-8 and X-9 and the start-line check. (start line, 2026-12-18)
  - **What there is today.** There are 23 editor scripts (24 with G2's). Three of them route a made-up host: `editor-birdseye-photo.cjs:12` and `editor-creatures.cjs:245` use `five.test`, and `editor-prebuilts-firstperson.cjs:219` uses `https://ffs.test/editor/`. Two start their own server: `editor-menu.cjs:28` and `editor-door-types.cjs:148`.
  - **The server serves the repository.** `e2e/serve.cjs` is a static server on `127.0.0.1`. It serves the built editor at `/` and every repository file at its own path. It must, because `editor-birdseye-photo.cjs` needs `/prototypes/spike3d/` and repository files, and `editor-menu.cjs` needs `/gridwalk.html` and the 3D page, for which it stubs `three.min.js`. The overrides `FP_MOTION_HTML`, `REPAINT_SEAM_HTML` and `FPD_BUILD` name other built files, which the server also serves. Its port comes from `FFS_E2E_PORT`, with a fixed default that CI uses. It fails loudly if the port is taken. Point the routes of the three made-up hosts, and the two scripts' own servers, at this one.
  - **The refusal.** The shared browser helper in `e2e/browser.cjs` refuses any address whose scheme is `file:`, however the address was built, including `pathToFileURL`. The refusal wraps `page.goto` for every page of every context. Today only WebKit is patched there, and `editor-birdseye-photo.cjs` uses `browser.newPage()`. A test proves the refusal, and a second test shows that the only addresses it lets through are the four exceptions.
  - **The four `file:` exceptions.** They are the checks at `editor-fp-modes.cjs:132-133`, `editor-prebuilts-firstperson.cjs:90` and `:91`, and `editor-fp-detail.cjs:207-214`. The exception applies to the page loads those checks use, not to whole scripts. In `editor-prebuilts-firstperson.cjs`, every page load goes through the constant `FILE` (line 55): the helper `open` (line 66) builds pages p1 to p8, and the autosave scenario loads at lines 251 and 258. Page p1 is the one the checks at lines 90 and 91 use, and `q1-share-dialog.png` is shot from it at line 93, so p1 stays a `file:` load. Pages p2 to p8 and the autosave scenario become HTTP loads, so `open` needs a way to choose. Leave the four checks as they are, and name them in the helper as the only ones that may open a `file:` address. Add a version of each for a page served over HTTP. F3 retires the four.
  - **Over HTTP the editor hands Bird's-eye to the 3D page.** It never did from `file:`. A script that never triggered the hand-off may now load that page. Check each converted script for it.
  - **Waits and order.** The fixed waits of 400 to 500 ms after a page load go; the helper replaces them. Scripts that call `page.clock.install()` or `addInitScript` before the load keep that order.
  - **Software drawing.** Add one option in the shared helper that starts the browser with software drawing (finding X-7). A local pixel comparison uses it. The reference screenshots are still compared on Linux CI only.
  - **No reference image changes in G3.** `q1-share-dialog.png` is shot from a `file:` page at `editor-prebuilts-firstperson.cjs:93`, and that page stays. If any reference image differs in G3, stop and report.
- RULES for G4: Run the old `fp-ab` once before you change it and keep its output. The pull request must show `60 identical, 0 different` from the old tool and from the new tool. The test hook is the one change to the built editor in this stage.
- RULES for G5: A "new load-time reference" means any difference from the golden file. Show the test failing once, by adding a load-time use of another application section's name, such as `Raycaster`, to a scratch copy of `legacy/04-render2d.js`. Show it passing once with a load-time use of a core name, such as `CATALOG`: the gate leaves that direction out, as the plan's section "The load-order measurement" explains. Each of the three layouts has its own test, with a planted case that fails.
- RULES for G6: `git diff --diff-filter=D --name-only` against your merge base must print nothing. `src/core/` is not touched.
- RULES for G7: Find the candidates with a search for `log(` calls whose value is a comparison, such as `redo-identical` and `file-roundtrip-identical`. A line that prints a measurement, not a verdict, stays as it is. For each new check, force its result to false once on a scratch copy and record that the script fails.
- RULES for G8: Nothing but the two package files changes. Do not edit a source file to make the type check pass.
- RULES for G9: The coverage report has no threshold, so it can never fail a build. The reviewer reads each planted defect and decides whether the property would catch a real fault of that kind.
- ALREADY RULED OUT: Splitting the large sections now. A cut inside a section's closure is not valid JavaScript on its own. Serving the tests through a routed fake host; a real local server is closer to the real site. Deleting the React files here; that would make this stage wait for the owner. Larger CI runners; standard ones are free for this public repository.
- PROOFS: P1 to P5 from `proofs.md`, and the sha256 rule above. G0 also has the shard test. G3 also has the refusal test.

## Gates

- After each invocation: the sha256 rule, and every proof.
- G3: if any reference image differs, stop and report. No reference is refreshed in this stage. (start line, 2026-12-18)
- No pull request in this stage asks the owner. If the merge check says `VERDICT: ask JP`, something was deleted that should not have been; stop and report.
- At the end of the stage, run `gh workflow run e2e.yml --ref main` and record the run id, the commit and the result in the state file, as rule 8 of the [README](README.md) says.

## Budget

Twenty-three agents across five invocations: ten implementers, ten verifiers and three reviewers. Seven to ten hours. (start line, 2026-12-18)

**Calibration.** At the end of this stage, read the spend with the session-report skill. Divide tokens by the ten pull requests. Write the re-forecast for the run into the state file.
