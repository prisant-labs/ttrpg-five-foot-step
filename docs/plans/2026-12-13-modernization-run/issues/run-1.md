# Draft sub-issues: Run 1 (web modernization)

> **Amended on 2026-12-18.** Read [the amendments](../workflows/amendments-2026-12-18.md) before this file. Every row there that names this stage, or one of its pull requests, applies. Where the two differ, the amendments win.

Not created. Stage R1.0 (start line) of [the plan](../../2026-12-13-modernization-run.md) creates the first three after the owner approves the first slice. The rest are created at a go. Each is a sub-issue of [the tracking issue](tracking.md). Every body ends with the same line: "Plan section: `docs/plans/2026-12-13-modernization-run.md`, stage `<id>`."

Labels for all twelve: `area: infra` and `run: modernization-2026-12`. Stage R1.0 creates the second label. R1.8 (Bird's-eye) also takes `area: prototypes`.

---

## R1.0 (start line)

**Title:** Modernization R1.0: confirm the starting state and record the decisions

- Record the owner's decisions of 2026-12-13 in `docs/TRANSITION.md`, with the next free numbers.
- Add the backlog rows and update the four Phase 2 issues and the map-sharing issue.
- Re-measure the plan's starting table. Run the load-order audit with `--gate`.
- **Done when** `npm run check`, `npm run e2e` and `npm run fp-ab` pass on the untouched start commit, and the audit's four gate lines equal the golden file.

## R1.1 (groundwork)

**Title:** Modernization R1.1: make every check independent of how the editor is built

- Ten pull requests while the build is still `cat`: the browser jobs in shards, with Dependabot paused (G0); closing tags into `legacy/foot.html` (G1); tests for the untested paths, including a cold start on data the released 0.6.0 editor wrote (G2); browser tests over HTTP (G3); `fp-ab` independent of the build and in its own CI job (G4); the load-order measurement as a test (G5); the React app taken out of the checks and the site (G6); printed results turned into checks (G7); TypeScript 7.1 or later (G8); a coverage report and property tests (G9).
- **Done when** the built editor's sha256 equals its merge base's in the nine pull requests that must not change it (every one but G4), no browser test opens a `file:` address apart from four named checks of the one-file build, and `fp-ab` prints `60 identical, 0 different` the old way and the new way. G3 changes no reference image.
- **Owner's yes needed:** none. The React files are deleted in R1.3.

## R1.2 (spike)

**Title:** Modernization R1.2: throwaway trial of the Vite build and a desktop shell

- A branch that is never merged. Nineteen pass criteria in R1.2, twelve for the build and seven for the shell. Two of the build criteria try the check-only tools (Biome or oxlint, and dependency-cruiser) that may replace hand-written proofs later.
- **Done when** the report records a result for every criterion, and the six gating criteria pass: the Vite build, one section as a real module, the types-only proof, the import-completeness proof, and the two that test how modules import each other and how the core is typed.
- **Owner's five minutes:** try Walk in the Mac build that CI produces.
- **Then stop.** The run writes the go or no-go report and waits for the owner. Nothing past this stage starts without the answer.

## R1.3 (the flip)

**Title:** Modernization R1.3: Vite builds the editor

- The proof tools land. Vite builds the editor from the unchanged section files. The old build stays for this one stage. The React files are deleted last.
- **Done when** one CI job passes the browser tests against both builds, the two builds' screenshots are identical to each other, the generator fingerprints match inside the built page, and the new size budget is in place.
- **Decisions needed first:** OD-19 (go or no-go), OD-12 (one-file copy) and OD-18 (content pause).
- **Owner's yes needed:** the last pull request deletes the React files. Only the last pull request of R1.6 waits for it.

## R1.4 (core first)

**Title:** Modernization R1.4: the four core files become real modules

- The editor and the tests import the same four modules. The generated core becomes a four-line re-export. `sync-core` and the `cat` build are deleted.
- **Done when** every name the old generated core exported is still exported with the same function text and tables, and the fingerprints are unchanged.
- **Owner's yes needed:** the pull request deletes files. The editor lane waits for this answer.

## R1.5 (peel sections)

**Title:** Modernization R1.5: each application section becomes a module

- One pull request per section: Render2D, Raycaster, IO, UI, then Editor last. Then `legacy/` is deleted.
- **Done when** `git ls-files legacy` prints nothing, and every pull request passed the move proof and the import-completeness proof.
- **Owner's yes needed:** the last pull request deletes a file.

## R1.6 (TypeScript)

**Title:** Modernization R1.6: convert every file to TypeScript, types only

- Shared types first, then one pull request per file. No file's behaviour changes.
- **Done when** no `.js` file remains under `src/`, every conversion passed the types-only proof, and the types ledger is totalled.
- Closes #53 (convert 01-model.js to TypeScript).
- **Owner's yes needed:** the last pull request deletes the hand-written type file and the four-line re-export.

## R1.7 (platform layer)

**Title:** Modernization R1.7: the editor reaches the browser only through the platform layer

- An interface, a web adapter that reproduces today's behaviour, contract tests and a guard.
- **Done when** the seam tests from R1.1 pass unchanged, and the dependency check fails on a direct use of the listed browser features outside `src/platform/`.

## R1.8 (Bird's-eye)

**Title:** Modernization R1.8: Bird's-eye into Vite, then onto current three.js

- A harness on r128; a lift to modules that changes no pixel; the upgrade; TypeScript and the add-on seam; references in CI.
- **Taste stop:** one prototype round after the upgrade, with before and after pictures.
- **Owner's yes needed:** the last pull request deletes the old page's own `package.json` and lockfile. Nothing waits for it.
- **Done when** Bird's-eye runs on one npm three.js with no outside request, and its reference shots are accepted after the owner's look.

## R1.9 (splits)

**Title:** Modernization R1.9: cut the largest modules at pure seams

- Optional and bounded: at most six pull requests. Tables first.
- **Done when** each cut passed the moved-lines check, and each skipped seam is a backlog note.

## R1.10 (CI guards)

**Title:** Modernization R1.10: CI covers what Run 1 built

- A secret scan, a dependency audit, a licence allowlist, the size and dependency checks, a build-determinism check, and the site workflow for the new layout.
- **Done when** a planted fake secret fails CI, and `pages.yml` still starts only by hand.

## R1.11 (documents and release)

**Title:** Modernization R1.11: update the documents and prepare the release

- Fifteen documents, the release document and the session report.
- **Done when** every item of the plan's Run 1 outcome list is checked off with its command output.
- **Then stop.** The tag, the release and the site publish each need the owner's yes.
