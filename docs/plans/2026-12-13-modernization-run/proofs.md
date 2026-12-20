# The proofs

> **Amended on 2026-12-18.** Read [the amendments](workflows/amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Every stage of [the modernization run plan](../2026-12-13-modernization-run.md) names its proofs by the codes below. A verifying agent runs the command itself, from a clean checkout of the branch. It reports the output lines that show the result. It never accepts output pasted by the agent that wrote the change.

`<start-sha>` is the commit recorded at stage R1.0 (start line). `<baseline>` is the commit that F1 writes into `scripts/fp-ab.baseline` at the go, in stage R1.3 (the flip). Until then the file holds the word `main`. The merge base of a pull request is the commit of `main` its branch started from.

## Proofs that exist today

### P1 (unit tests and fingerprints)

- **Command.** `npm test`, then `git diff --exit-code <start-sha> -- tests/fingerprints/generators.json tests/fingerprints/settings-new.json tests/sweep/known-failures.txt tests/content/base.json`. The proof compares four files against the start commit. (start line, 2026-12-18)
- **Pass.** Every test passes. The diff prints nothing and exits 0.
- **What it proves.** The core gives the same 158 pinned maps (104 in `generators.json` and 54 in `settings-new.json`). The unit sweep of 3,354 maps finds no new failure. `gen-ab` covers the 2,526 maps of the base settings. Saves migrate as before. (start line, 2026-12-18)
- **What it cannot see.** Anything drawn. Anything in the editor's interface.

### P1a (generators, commit against commit)

- **Command.** `npm run gen-ab`. Give it a ref argument to compare another commit.
- **Pass.** The last line prints `0 different`.
- **What it proves.** Every base setting over the map-sweep matrix gives the same map, ids included, with the old core and with the new one.
- **What it cannot see.** Maps outside the sweep matrix, and anything that is not generated.
- **Note.** From C1 in stage R1.4 it builds the core at each commit before it compares (X-3). It stops with an error when either side fails to load or an export is missing.

### P2 (first person, frame by frame)

- **Command.** `npm run fp-ab`.
- **Pass.** The last line is `60 identical, 0 different`.
- **What it proves.** Normal first person draws the same pixels as the baseline in 60 fixed frames.
- **What it cannot see.** High detail. Bird's-eye. The 2D map. Any frame outside the 60.
- **Note.** Until the go, the tool compares `main` with the checkout, and a person or an agent runs it by hand. The CI job `fp-ab` has existed since G4, and it ends at once while `scripts/fp-ab.baseline` says `main`. From F1 in stage R1.3 until the conversions of R1.6 are merged, it compares the frozen `<baseline>` with the checkout, and CI runs it too. After that it compares `main` with the checkout again, by hand. From F3 in stage R1.3 the tool can build a baseline commit with Vite, so the baseline can still move after the old build script is deleted.
- **Exception.** D12 (art pull requests may change Normal first person) does not apply to any pull request in this run. No conversion pull request redraws art.

### P3 (browser tests and reference screenshots)

- **Command.** `npm run e2e` locally. On CI, the jobs `e2e (chromium 1/2)` and `e2e (chromium 2/2)` run the scripts, and the job `e2e (chromium screenshots)` runs the comparison. G0 replaced the job `e2e (chromium)` with them. The WebKit jobs are `e2e (webkit 1/2)` and `e2e (webkit 2/2)`, and the Firefox job is `e2e (firefox)`. (G0 merged on 2026-12-18)
- **Pass.** Every script exits 0. On Linux CI, the comparison reports no screenshot outside its tolerance.
- **What it proves.** The editor starts, the tools behave, and 18 fixed states look the same.
- **What it cannot see.** The comparison runs on Linux only, so a local pass says nothing about pixels. The 18 states do not open a file, export a PNG or restore an autosave. Stage R1.1 adds tests for those.
- **Refreshing a reference.** Only from the pull request's own CI run, with `npm run screenshots:fetch -- <PR number> --accept`, after looking at the difference. Never from Windows or macOS. Never to hide a difference nobody understands.
- **From G7 in stage R1.1.** Every verdict a script prints is a check that fails the script. Before G7, `e2e/editor-regression.cjs` printed its undo, redo and file round-trip verdicts and exited 0 whatever they said.
- **From F2 in stage R1.3.** `e2e/editor-fingerprints.cjs` computes the fingerprints of all 158 pinned maps inside the built page and compares them with `tests/fingerprints/generators.json` and `tests/fingerprints/settings-new.json`. P1 runs the source. This runs the bundle the DM gets.

### P4 (in-app self-check)

- **Command.** Part of P3. Six scripts call `Gridwalk.IO.selfCheck()`: contact-sheets, creatures, door-types, painted-doors, prebuilts-firstperson and regression. (start line, 2026-12-18)
- **Pass.** Every entry passes, and the number of entries equals the count recorded at stage R1.0. It returns 13 entries at the start commit. From G7 both are checks that fail the script.
- **What it proves.** Every object has an icon and a sprite, and the tables agree with each other.

### P5 (size)

- **Command.** `npm run build-legacy` until F3 in stage R1.3 (the flip). From F3, `npm run check:size`. The one-file build stops being used at F3 and is deleted at C1. (GO-7)
- **Pass.** Under the budget. The pull request states the size before and after.
- **Note.** Until R1.3 the budget is 1,500,000 bytes for the one file, as D15 (size budget) sets. From R1.3 the budget is per entry, in `size-budget.json`, set from a measurement plus 15 percent.

### P6 (type check)

- **Command.** `npm run typecheck`.
- **Pass.** No errors.
- **Note.** Before stage R1.6 (TypeScript) this covers little of the editor. After it, it covers every file.

## Proofs the run builds

Stage R1.2 (spike) tries each of these. Stage R1.3 lands them, each with a test that plants a defect and shows the proof catching it.

### P7 (dependency rules)

- **Command.** `npm run check:deps`.
- **Pass.** No folder imports what section 2.1 of the plan forbids. No import cycle exists outside the allowlist. From stage R1.7, no file outside `src/platform/` uses the listed browser features. That rule runs through oxlint's restricted-globals and restricted-properties rules inside `npm run check:deps`. (GO-13)
- **Planted defect.** An import from `src/core/` into `src/editor/`.

### M1 (move proof)

- **Command.** `npm run check:move -- <file>`.
- **Pass.** Remove the import lines at the top and the one export line at the bottom. What is left equals the legacy file at `<baseline>`, byte for byte. Any other difference must be listed in the allow-file with a reason. The allow-file is written in F1 and then frozen. It holds one entry: the move of IO's last lines in S3.
- **What it proves.** A moved file's body is unchanged.
- **What it cannot see.** Whether the imports are complete. M2 covers that.
- **Planted defect.** One changed character in the body.

### M2 (import completeness)

- **Command.** `npm run check:imports`.
- **Pass.** For every module, every free name is either imported or on the browser-globals list.
- **The rule that matters.** A name owned by any section is never accepted as a browser global. `History` is both a section and a browser global. Without this rule, a module that forgot to import `History` would pass and then call the browser's `History` at run time.
- **What it cannot see.** A name reached through a string, such as `window["Editor"]`. The inventory found none in the editor.
- **Planted defect.** The `History` import removed from one module.

### M3 (types-only proof)

- **Command.** `npm run check:types-only -- <file.ts>`.
- **Pass.** Strip the types from the `.ts` file with Node's `module.stripTypeScriptTypes`. Parse the result and the `.js` file it replaced. The two syntax trees are equal, ignoring positions.
- **What it proves.** The conversion added types and nothing else.
- **Why it can work.** `erasableSyntaxOnly` forbids the TypeScript features that produce code, such as `enum`. I checked on 2026-12-13 that Node 22.23.5 has `stripTypeScriptTypes` and that the installed parser reads TypeScript.
- **Allow-file.** Empty, written in F1 and then frozen. A conversion that needs an entry stops and reports. An entry is added only in a pull request of its own.
- **Planted defect.** One added `?? 0` in the body.

### B1 (Bird's-eye, shot by shot)

- **Command.** `npm run b3d-ab`.
- **Pass.** Every fixed camera shot is pixel-identical between two builds, drawn on the same machine in the same browser with software rendering.
- **What it proves.** A change to Bird's-eye that should not alter the picture did not.
- **What it cannot see.** How the picture looks on a real graphics card.

### B2 (Bird's-eye references)

- **Command.** `npm run e2e:birdseye`.
- **Pass.** Reference shots match on Linux CI within tolerance. Draw calls stay under the limit. No request goes to another origin.
- **Note.** The references are accepted only after the owner's taste stop in stage R1.8 (Bird's-eye).

## Which proofs each kind of change needs

| Change | Proofs |
|---|---|
| A harness change that must not alter the editor | P1 to P5, and a sha256 of the built file equal to the one built from the pull request's merge base |
| A section moved into a module | M1, M2, P1 to P7, and P1a when the section is a core file |
| A file converted to TypeScript | M3, P1 to P7, and P1a when the file is a core file |
| A split at a pure seam | The moved-lines check, P1 to P7 |
| A platform-layer move | The seam tests from R1.1, the contract tests, P1 to P7 |
| A Bird's-eye change that should not alter the picture | B1, and P1 to P7 for the editor |
| The three.js upgrade | The migration list, the drift report, the taste stop, then B2 |
