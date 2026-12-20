# R1.4 (core first): workflow outline

> **Amended on 2026-12-18.** Read [the amendments](amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

> **Corrected after the spike on 2026-12-19.** Spike criteria S-B9 and S-B10 tried this stage's route on a throwaway branch. Imports with no file extension resolved, and `npm run typecheck` and `npm test` passed with `allowJs` off and `gridwalk-core.d.ts` unchanged. Step 4 below is corrected. The move forces edits to `tests/pack-sewers.test.ts` (row X-1 of the amendments) and to `tests/section-deps.test.ts` (row X-10, which names it as the test G5 built on the load-order audit), so C1 lists both among its files. The results are in [the spike report](../../../research/2026-12-19-modernization-spike.md).

> **Corrected at the go on 2026-12-19.** Rows GO-9, GO-18 and GO-19 of [the amendments](amendments-2026-12-18.md) changed this file. Where they differ from the text below, they win.

Plan: [stage R1.4](../../2026-12-13-modernization-run.md#r14-core-first-the-four-core-files-become-real-modules). Shared rules: [README.md](README.md).

## Shape

Shape A, two invocations: C0, then C1.

## Agents

| Role | Model | Effort | Count | Job |
|---|---|---|---|---|
| Implementer | sonnet | medium | 2 | One per pull request |
| Verifier | haiku | low | 2 | Re-run proofs |
| Reviewer | sonnet | medium | 1 | C1: re-run the export comparison independently and read its result |

## Items

| Id | Branch | Specific to this item |
|---|---|---|
| C0 | `test/core-single-door` | `tests/door-window-types.test.ts` imports from `../src/core`, not from `../src/core/gridwalk-core`. C0 also adds one test helper that reads a section's source by its current path, and points `tests/pack-sewers.test.ts` at it (X-1, the sewers test reads a moved file). X-2 (the parchment test) and X-10 (other readers of `legacy/` paths) reuse the same helper. (GO-9, C0 and C1) |
| C1 | `refactor/core-first` | See below. |

## Brief text for C1

- GOAL: The four core files are real ES modules under `src/core/`, imported by the editor and by the tests. The generated copy's content, its sync script and the `cat` build are gone.
- WHY: Today a script copies four `legacy/` files into `src/core/gridwalk-core.js`, and CI fails when the copy is stale. One set of files, imported by both, removes the copy and the check.
- HOW THE CORE IS REACHED, and why. `src/core/index.ts` is the one entry today. It reads `export * from "./gridwalk-core.js"; export * from "./nav";`. `src/core/nav.ts` imports from `./gridwalk-core.js` too. The types come from `src/core/gridwalk-core.d.ts`, which sits beside that file. Keep all three as they are. Replace only the content of `gridwalk-core.js`: it becomes a four-line hand-written file that re-exports the four modules. The type check and vitest then reach the core through the same file, `nav`'s exports survive, and no `allowJs` is needed yet.
- WHAT TO DO:
  1. `git mv legacy/01-model.js src/core/model.js`, `legacy/01b-library.js src/core/library.js`, `legacy/02-history.js src/core/history.js`, `legacy/06-generators.js src/core/generators.js`.
  1a. Shorten `STILL_JOINED` in `tests/section-deps.test.ts` by the four core roles (Model, Library, History and Generators). The list names all nine roles today, so the test fails both ways until it shrinks. Confirm that `tests/pack-sewers.test.ts` reads the moved file through the helper C0 added.
  2. In each, add import lines at the top for the names it uses from the other three, and one `export { ... }` line at the bottom. Export every name another file uses, in the core or in the editor's sections. Write each import path with no file extension: `./model`, not `./model.js`. Change nothing in between.
  3. **Before you replace anything**, write and run a one-time comparison of the generated `src/core/gridwalk-core.js` with the new modules. Every name the generated file exports must still be exported, with identical `toString()` for every function and equal JSON for every table. Extra exports are expected; list them. Paste the result into the pull request.
  4. Replace the content of `src/core/gridwalk-core.js` with four `export { ... } from` lines, one for each module, and a one-line comment that says the file is hand-written and goes away in T11. Each line names exactly the names that the generated file exported from that module. Do not write `export *`. The modules also export names that only the editor's sections use, and `export *` would pass those names out through `src/core/index.ts`. Run the comparison of step 3 once more against the new file: it must export exactly the generated file's names, no more and no fewer. (spike, 2026-12-19: S-B10)
  4a. X-3 (`gen-ab` and the new core): teach `scripts/gen-ab.mjs` to build the core at each commit with the bundler before it compares. It loads `src/core/gridwalk-core.js` at each commit: the generated file before C1, the re-export file after it. It stops with an error when either side fails to load or an export is missing. `gen-ab` must print `0 different` against the commit before C1.
  5. Teach `scripts/vite-sections.mjs` to join only the five remaining sections, and to import the core's names at the top of the joined module.
  6. Delete `scripts/sync-core.mjs`, `scripts/build-legacy.sh`, `legacy/head.html`, `legacy/foot.html`, the `sync-core` and `build-legacy` scripts, the old-build target of the browser tests, the test that compared `index.html` with `head.html`, and the step "Generated core is in sync with legacy/" in `.github/workflows/ci.yml`.
  6a. X-10 (readers of moved files): C1 edits every reader of a file it moves or deletes, wherever that reader sits. These are the four scripts in `prototypes/spike3d/test/` that read `legacy/01-model.js` (`effects.cjs`, `every-object.cjs`, `every-object-sheets.cjs` and `make-every-object.cjs`), and `make-photo.cjs` and `make-creatures.cjs`, which read `dist-legacy/gridwalk.html` and move to the Vite build. If BE0 has moved them by then, C1 edits them at their new paths.
  7. Under the plan's rule that a pull request which removes a command fixes the documents that name it, fix every live instruction that names `sync-core` or `build-legacy`: `AGENTS.md` (remove `npm run sync-core` and `npm run build-legacy` from the commands, and the sentence that says never to edit the generated core by hand), `README.md`, `docs/TESTING.md`, `docs/ARCHITECTURE.md`, `docs/TRANSITION.md`, `docs/ROADMAP.md`, `docs/BACKLOG.md`, `.github/pull_request_template.md` and `.claude/skills/add-content/SKILL.md`, including its `legacy/` paths for the four moved files. `docs/RELEASING.md` names no command, but its version table names `legacy/01-model.js` and `legacy/06-generators.js`, which C1 moves, so C1 fixes those two paths. History records stay as they are: the released entries of `CHANGELOG.md`, `docs/research/` and `docs/releases/`. R1.11 is the full sweep.
- RULES: Keep the CI job id `build-and-test`; branch protection names it. Do not create `src/core/index.js` or `src/core/index.d.ts`; `index.ts` already exists. Do not edit `src/core/index.ts`, `src/core/nav.ts` or `src/core/gridwalk-core.d.ts`. `scripts/fp-ab.cjs` must still build the baseline from git history; F3 gave it the means. Do not edit an allow-file.
- ALREADY RULED OUT: Two pull requests for the move and the deletions. `sync-core.mjs` and the `cat` build both read the four files, so moving them breaks both at once. Requiring the new modules' export lists to equal the generated core's (step 3 expects extras), because the editor's sections use names the generated core never exported. Only the hand-written `src/core/gridwalk-core.js` must match the generated file's names exactly (step 4). Turning `allowJs` on here; it arrives with T0.
- PROOFS: M1 for each of the four files. M2 for every module. P1 to P7. P1 carries the weight: the fingerprints and the map sweep run on the new modules. P6 matters here too: `npm run typecheck` must pass with the tests still typed by `gridwalk-core.d.ts`.

## Gates

- A name the generated core exported is missing or differs: stop the stage.
- `npm run typecheck` and `npm test` both pass, and both reach the core through `src/core/index.ts`.
- C1 will return `VERDICT: ask JP`. It deletes four files and removes about 3,070 generated lines. Add it to "Waiting for the owner", and say in the short report that **lane A is idle until the answer comes**. Stage R1.5 builds on C1 and cannot start. Lane B's stage R1.8 (Bird's-eye) and lane C continue. C1 does not hold the `package.json` slot while it waits; after the yes it is rebased, its lockfile is regenerated, and its proofs are run again.

## Budget

Five agents. Two to three hours, plus the wait for the owner's yes.
