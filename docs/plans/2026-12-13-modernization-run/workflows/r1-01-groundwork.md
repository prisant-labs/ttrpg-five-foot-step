# R1.1 (groundwork): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Plan: [stage R1.1](../../2026-12-13-modernization-run.md#r11-groundwork-make-every-check-independent-of-how-the-editor-is-built). Shared rules: [README.md](README.md).

## Shape

Shape A. Five invocations, in this order. Items in one invocation run at the same time, so they share no file.

| Invocation | Items | Why this grouping |
|---|---|---|
| 1 | G1 and G6 | No file in common. |
| 2 | G2 and G5 | No file in common. G5 adds one line to `package.json`; G6 has merged by then. |
| 3 | G7 | It edits the existing browser scripts. |
| 4 | G3 | It edits the same scripts as G7, and converts the script G2 added. |
| 5 | G4 | Last, because it is the only one that changes the built editor. |

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 7 | One per pull request |
| Verifier | haiku | low | 7 | Re-run proofs; compare the sha256 with the merge base |
| Reviewer | sonnet | medium | 2 | G2: are the new tests real? G4: is the built-in hook equivalent to the injected one? |

## Items

| Id | Branch | Specific to this item |
|---|---|---|
| G1 | `chore/foot-html` | Move the closing tags at the end of `legacy/08-io.js` into a new `legacy/foot.html`. Append it in `scripts/build-legacy.sh`. The built file must be byte-identical. |
| G2 | `test/seam-coverage` | Add `e2e/editor-seams.cjs` with the eight checks the plan lists. Change no file under `legacy/`. For each check, break the feature once on a scratch copy and record that the check fails. |
| G3 | `test/e2e-over-http` | Add `e2e/serve.cjs`: a static server on `127.0.0.1` that serves the built editor at the path `/`, whichever file it was built as. Its port comes from `FFS_E2E_PORT`, with a fixed default that CI uses; it fails loudly if the port is taken. Add a shared `openEditor(page)` helper that waits for `window.Gridwalk` and the first paint. Convert every `e2e/editor-*.cjs` script that loads a `file://` address (all 13 at `66fbcdc`, plus the one G2 added). `e2e/editor-menu.cjs` also starts its own HTTP server; move it to the shared one. |
| G4 | `test/fp-ab-build-agnostic` | Add a small test hook to the object `Raycaster` returns in `legacy/05-raycaster.js`, doing what the text-injected `__abPrep` and `__abRows` do today. Add `scripts/fp-ab.baseline` holding the word `main`. Teach `scripts/fp-ab.cjs` to read it: `main` means compare with `main`, as today, and a commit means compare with that commit. Add `fp-ab` to the Chromium job with `fetch-depth: 0`, as a step that runs only while the file names a commit. Show the commit mode once on a scratch branch. Do not freeze a commit here; F1 does that at the go. |
| G5 | `test/section-deps` | Add `tests/section-deps.test.ts`. It computes the four gate lines the way `docs/plans/2026-12-13-modernization-run/tools/loadtime-audit.mjs --gate` does, and fails when they differ from `loadtime-audit.golden.txt`. Add `rolldown` to `devDependencies` at the version already in the lockfile. |
| G6 | `chore/react-app-out-of-build` | Remove the `e2e:app` script and its CI step. Make `/next/` a redirect page in `scripts/build-site.mjs`. Move `public/maps/` to `tests/fixtures/maps/` with `git mv`, and fix the path in `tests/core.test.ts`. **Delete no file.** The React files, their packages and `e2e/app-smoke.cjs` stay, unused, until F4 in stage R1.3. |
| G7 | `test/printed-results-become-checks` | In `e2e/editor-regression.cjs`, and in any other script the search below finds, turn each printed result into a check that fails the script. Add one check that `Gridwalk.IO.selfCheck()` returns the number of entries recorded at stage R1.0. |

## Brief text

- WHY: These pull requests change how the editor is checked, while the editor itself stays byte for byte the same. An unchanged built file is the proof that the new checks are safe to rely on later.
- RULES for every item but G4: `sha256sum dist-legacy/gridwalk.html` after `npm run build-legacy` on your branch must equal the value built from your branch's merge base, the `main` you started from. If it differs, you changed the product; undo that. Do not compare with an older commit.
- RULES for G3: The fixed waits of 400 to 500 ms after a page load go; the helper replaces them. Scripts that call `page.clock.install()` or `addInitScript` before the load keep that order. Change the check at `e2e/editor-fp-modes.cjs:132-133` to "every request is same-origin, `data:` or `blob:`". Update the Share dialog checks in `e2e/editor-prebuilts-firstperson.cjs` to the test address. Expect exactly one reference image to change: `q1-share-dialog.png`.
- RULES for G4: Run the old `fp-ab` once before you change it and keep its output. The pull request must show `60 identical, 0 different` from the old tool and from the new tool.
- RULES for G5: A "new load-time reference" means any difference from the golden file. Show the test failing once, by adding a load-time use of another application section's name, such as `Raycaster`, to a scratch copy of `legacy/04-render2d.js`. Show it passing once with a load-time use of a core name, such as `CATALOG`: the gate leaves that direction out, as the plan's section "The load-order measurement" explains.
- RULES for G6: `git diff --diff-filter=D --name-only` against your merge base must print nothing. `src/core/` is not touched.
- RULES for G7: Find the candidates with a search for `log(` calls whose value is a comparison, such as `redo-identical` and `file-roundtrip-identical`. A line that prints a measurement, not a verdict, stays as it is. For each new check, force its result to false once on a scratch copy and record that the script fails.
- ALREADY RULED OUT: Splitting the large sections now. A cut inside a section's closure is not valid JavaScript on its own. Serving the tests through a routed fake host; a real local server is closer to the real site. Deleting the React files here; that would make this stage wait for the owner.
- PROOFS: P1 to P5 from `proofs.md`, and the sha256 rule above.

## Gates

- After each invocation: the sha256 rule, and every proof.
- G3's reference refresh: the orchestrator looks at the difference picture for `q1-share-dialog.png` and confirms that only the address text changed, then runs `npm run screenshots:fetch -- <PR number> --accept`.
- No pull request in this stage asks the owner. If the merge check says `VERDICT: ask JP`, something was deleted that should not have been; stop and report.

## Budget

Sixteen agents across five invocations. Seven to ten hours.

**Calibration.** At the end of this stage, read the spend with the session-report skill. Divide tokens by the seven pull requests. Write the re-forecast for the run into the state file.
